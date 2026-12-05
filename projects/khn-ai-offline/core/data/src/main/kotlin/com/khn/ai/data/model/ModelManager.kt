package com.khn.ai.data.model

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Log
import com.khn.ai.core.common.DeviceProfile
import com.khn.ai.data.DeviceInfoReader
import com.khn.ai.data.db.InstalledModelEntity
import com.khn.ai.data.db.InstalledModelEntity.Companion.SLOT_ACTIVE
import com.khn.ai.data.db.InstalledModelEntity.Companion.SLOT_INACTIVE
import com.khn.ai.data.db.InstalledModelEntity.Companion.SLOT_PREVIOUS
import com.khn.ai.data.db.ModelDao
import com.khn.ai.data.settings.SettingsRepository
import com.khn.ai.engine.ChatRole
import com.khn.ai.engine.ChatTurn
import com.khn.ai.engine.GenerationEvent
import com.khn.ai.engine.GenerationRequest
import com.khn.ai.engine.LlmEngine
import com.khn.ai.engine.LoadedModelInfo
import com.khn.ai.engine.ModelLoadConfig
import com.khn.ai.engine.SamplingConfig
import com.khn.ai.engine.catalog.CatalogModel
import com.khn.ai.engine.catalog.ModelCatalog
import com.khn.ai.engine.gguf.GgufMetadata
import com.khn.ai.engine.gguf.GgufReader
import com.khn.ai.engine.model.CompatibilityChecker
import com.khn.ai.engine.model.CompatibilityReport
import com.khn.ai.engine.model.ModelRuntimeConfig
import com.khn.ai.engine.model.Verdict
import com.khn.ai.security.SecurityEventType
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * Installs, checks, activates and removes the main language model.
 *
 * Rules enforced here:
 * - one ACTIVE model at a time, plus at most one PREVIOUS model kept for rollback;
 * - a model is activated only after a real load + one generated token (otherwise the previous
 *   model is reloaded and the new copy removed);
 * - every file is identified by its SHA-256, computed while copying;
 * - nothing is downloaded unless the Internet mode was enabled by the user.
 */
class ModelManager(
    context: Context,
    private val dao: ModelDao,
    private val engine: LlmEngine,
    private val settings: SettingsRepository,
    private val recordEvent: (SecurityEventType, String) -> Unit,
    private val now: () -> Long = System::currentTimeMillis,
) {
    private val appContext = context.applicationContext
    private val modelsDir = File(appContext.filesDir, "models").apply { mkdirs() }
    private val stagingDir = File(modelsDir, "staging").apply { mkdirs() }
    private val mutex = Mutex()

    val models: Flow<List<InstalledModelEntity>> = dao.observeAll()

    sealed interface Progress {
        data class Copying(val done: Long, val total: Long) : Progress
        data class Downloading(val done: Long, val total: Long) : Progress
        data object Verifying : Progress
    }

    /** A file copied into private storage and analysed, waiting for the user's decision. */
    data class Candidate(
        val file: File,
        val sha256: String,
        val sizeBytes: Long,
        val originalName: String,
        val metadata: GgufMetadata?,
        val report: CompatibilityReport,
        val catalog: CatalogModel?,
        val source: String,
        val alreadyInstalled: Boolean,
    ) {
        val displayName: String
            get() = catalog?.displayName ?: metadata?.name?.takeIf { it.isNotBlank() } ?: originalName.removeSuffix(".gguf")
    }

    fun device(): DeviceProfile = DeviceInfoReader.read(appContext)

    /** Settings chosen by the user, or the defaults of the device tier. */
    suspend fun runtimeConfig(): ModelRuntimeConfig {
        val s = settings.current()
        return if (s.runtimeCustomized) s.runtime else ModelRuntimeConfig.defaultsFor(device().tier)
    }

    fun fileOf(model: InstalledModelEntity) = File(modelsDir, model.fileName)

    fun hasBundledModel(): Boolean = bundledAssetName() != null

    private fun bundledAssetName(): String? =
        runCatching { appContext.assets.list(ASSET_DIR)?.firstOrNull { it.endsWith(".gguf") } }.getOrNull()

    /** Removes copies left by an import that was interrupted (app killed, crash). */
    fun cleanStaging() {
        stagingDir.listFiles()?.forEach { it.delete() }
    }

    // ------------------------------------------------------------------ staging

    suspend fun stageFromUri(uri: Uri, onProgress: (Progress) -> Unit): Candidate = withContext(Dispatchers.IO) {
        val resolver = appContext.contentResolver
        var name = "model.gguf"
        var size = -1L
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
            if (c.moveToFirst()) {
                if (!c.isNull(0)) name = c.getString(0)
                if (!c.isNull(1)) size = c.getLong(1)
            }
        }
        ensureSpace(size)
        val tmp = newStagingFile()
        try {
            val input = resolver.openInputStream(uri) ?: throw IOException("cannot open $name")
            val sha = input.use { copyHashing(it, tmp, size) { d, t -> onProgress(Progress.Copying(d, t)) } }
            onProgress(Progress.Verifying)
            candidate(tmp, sha, name, InstalledModelEntity.SOURCE_IMPORTED)
        } catch (e: Throwable) {
            tmp.delete()
            throw e
        }
    }

    /** "full" build: the default model is shipped inside the APK and copied once. */
    suspend fun stageBundled(onProgress: (Progress) -> Unit): Candidate? = withContext(Dispatchers.IO) {
        val name = bundledAssetName() ?: return@withContext null
        val path = "$ASSET_DIR/$name"
        val size = runCatching { appContext.assets.openFd(path).use { it.length } }.getOrDefault(-1L)
        ensureSpace(size)
        val tmp = newStagingFile()
        try {
            val sha = appContext.assets.open(path).use { copyHashing(it, tmp, size) { d, t -> onProgress(Progress.Copying(d, t)) } }
            onProgress(Progress.Verifying)
            candidate(tmp, sha, name, InstalledModelEntity.SOURCE_BUNDLED)
        } catch (e: Throwable) {
            tmp.delete()
            throw e
        }
    }

    /** Downloads a catalogue model over HTTPS (Internet mode only) and checks its SHA-256. */
    suspend fun stageDownload(model: CatalogModel, onProgress: (Progress) -> Unit): Candidate = withContext(Dispatchers.IO) {
        check(settings.current().internetAllowed) { "Internet mode is disabled" }
        ensureSpace(model.sizeBytes)
        val tmp = newStagingFile()
        val conn = URL(model.downloadUrl).openConnection() as HttpURLConnection
        try {
            conn.connectTimeout = 20_000
            conn.readTimeout = 60_000
            conn.instanceFollowRedirects = true
            conn.setRequestProperty("User-Agent", "KHN-AI-Offline")
            val code = conn.responseCode
            if (code !in 200..299) throw IOException("HTTP $code")
            val total = conn.contentLengthLong.takeIf { it > 0 } ?: model.sizeBytes
            val sha = conn.inputStream.use { copyHashing(it, tmp, total) { d, t -> onProgress(Progress.Downloading(d, t)) } }
            onProgress(Progress.Verifying)
            if (!sha.equals(model.sha256, ignoreCase = true)) throw IOException("checksum mismatch")
            recordEvent(SecurityEventType.MODEL_DOWNLOADED, model.displayName)
            candidate(tmp, sha, model.fileName, InstalledModelEntity.SOURCE_DOWNLOADED)
        } catch (e: Throwable) {
            tmp.delete()
            throw e
        } finally {
            conn.disconnect()
        }
    }

    fun discard(candidate: Candidate) {
        if (candidate.file.parentFile == stagingDir) candidate.file.delete()
    }

    /** Model that would be removed if [sha256] became active (the current rollback copy). */
    suspend fun removalPreview(sha256: String): List<InstalledModelEntity> {
        val all = dao.all()
        val active = all.firstOrNull { it.slot == SLOT_ACTIVE }
        val keep = setOfNotNull(sha256, active?.sha256)
        return all.filter { it.sha256 !in keep }
    }

    // ------------------------------------------------------------------ activation

    suspend fun installAndActivate(candidate: Candidate): Result<LoadedModelInfo> = mutex.withLock {
        val meta = candidate.metadata
        if (meta == null || candidate.report.verdict == Verdict.INCOMPATIBLE) {
            discard(candidate)
            return Result.failure(IllegalStateException("incompatible model"))
        }
        val fileName = candidate.sha256.take(24) + ".gguf"
        val dest = File(modelsDir, fileName)
        val existed = dao.get(candidate.sha256) != null && dest.isFile
        if (existed) {
            discard(candidate)
        } else {
            withContext(Dispatchers.IO) {
                if (!candidate.file.renameTo(dest)) {
                    candidate.file.copyTo(dest, overwrite = true)
                    candidate.file.delete()
                }
            }
            dao.upsert(
                InstalledModelEntity(
                    sha256 = candidate.sha256,
                    displayName = candidate.displayName,
                    fileName = fileName,
                    sizeBytes = dest.length(),
                    architecture = meta.architecture,
                    quantization = meta.quantization ?: candidate.catalog?.quantization.orEmpty(),
                    sizeLabel = meta.sizeLabel ?: candidate.catalog?.parameterLabel.orEmpty(),
                    license = meta.license ?: candidate.catalog?.license.orEmpty(),
                    source = candidate.source,
                    installedAt = now(),
                    slot = SLOT_INACTIVE,
                    catalogId = candidate.catalog?.id.orEmpty(),
                ),
            )
            recordEvent(SecurityEventType.MODEL_IMPORTED, candidate.displayName)
        }
        val result = activateLocked(candidate.sha256)
        if (result.isFailure && !existed) {
            // Our private copy is removed; the user's original file was never modified.
            dest.delete()
            dao.delete(candidate.sha256)
        }
        result
    }

    suspend fun activate(sha256: String): Result<LoadedModelInfo> = mutex.withLock { activateLocked(sha256) }

    /** Swaps back to the PREVIOUS model. */
    suspend fun rollback(): Result<LoadedModelInfo> = mutex.withLock {
        val previous = dao.bySlot(SLOT_PREVIOUS) ?: return Result.failure(IllegalStateException("no previous model"))
        activateLocked(previous.sha256).onSuccess {
            recordEvent(SecurityEventType.MODEL_ROLLED_BACK, previous.displayName)
        }
    }

    private suspend fun activateLocked(sha256: String): Result<LoadedModelInfo> {
        val target = dao.get(sha256) ?: return Result.failure(IllegalStateException("unknown model"))
        if (!fileOf(target).isFile) return Result.failure(IOException("model file missing"))
        val active = dao.bySlot(SLOT_ACTIVE)
        val backup = dao.bySlot(SLOT_PREVIOUS)
        val result = loadAndTest(target)
        if (result.isFailure) {
            Log.w(TAG, "activation failed", result.exceptionOrNull())
            if (active != null && active.sha256 != sha256) loadAndTest(active) else engine.unload()
            return result
        }
        val newPrevious = when {
            active != null && active.sha256 != sha256 -> active.sha256
            backup != null && backup.sha256 != sha256 -> backup.sha256
            else -> null
        }
        dao.assignSlots(sha256, newPrevious)
        // Only one main model plus one rollback copy are kept (the user confirmed this before).
        for (m in dao.all()) {
            if (m.slot == SLOT_INACTIVE) {
                fileOf(m).delete()
                dao.delete(m.sha256)
                recordEvent(SecurityEventType.MODEL_DELETED, m.displayName)
            }
        }
        recordEvent(SecurityEventType.MODEL_ACTIVATED, target.displayName)
        return result
    }

    /** Loads the active model at startup (no test generation, to start faster). */
    suspend fun loadActiveModel(): Result<LoadedModelInfo>? = mutex.withLock {
        val active = dao.bySlot(SLOT_ACTIVE) ?: return null
        if (!fileOf(active).isFile) return Result.failure(IOException("model file missing"))
        load(active)
    }

    suspend fun delete(sha256: String) = mutex.withLock {
        val model = dao.get(sha256) ?: return@withLock
        if (model.slot == SLOT_ACTIVE) engine.unload()
        withContext(Dispatchers.IO) { fileOf(model).delete() }
        dao.delete(sha256)
        recordEvent(SecurityEventType.MODEL_DELETED, model.displayName)
    }

    /** Removes every model file ("delete all data"). */
    suspend fun deleteAllFiles() = mutex.withLock {
        engine.unload()
        withContext(Dispatchers.IO) { modelsDir.deleteRecursively(); modelsDir.mkdirs(); stagingDir.mkdirs() }
    }

    private suspend fun load(model: InstalledModelEntity): Result<LoadedModelInfo> {
        val cfg = runtimeConfig()
        val dev = device()
        return engine.load(
            ModelLoadConfig(
                path = fileOf(model).absolutePath,
                displayName = model.displayName,
                contextSize = cfg.contextSize,
                threads = cfg.resolvedThreads(dev),
                batchThreads = maxOf(cfg.resolvedThreads(dev), dev.recommendedBatchThreads()),
            ),
        )
    }

    private suspend fun loadAndTest(model: InstalledModelEntity): Result<LoadedModelInfo> {
        val info = load(model).getOrElse { return Result.failure(it) }
        var error: String? = null
        val probe = GenerationRequest(
            messages = listOf(ChatTurn(ChatRole.USER, "Hi")),
            maxTokens = 1,
            sampling = SamplingConfig(temperature = 0f),
        )
        engine.generate(probe).collect { event ->
            when (event) {
                is GenerationEvent.Failed -> error = event.message
                is GenerationEvent.Completed -> if (!event.result.ok) error = event.result.error
                is GenerationEvent.Piece -> Unit
            }
        }
        engine.resetCache()
        error?.let {
            engine.unload()
            return Result.failure(IllegalStateException(it))
        }
        return Result.success(info)
    }

    // ------------------------------------------------------------------ helpers

    private fun newStagingFile(): File = File.createTempFile("import-", ".part", stagingDir)

    private fun ensureSpace(size: Long) {
        if (size <= 0) return
        val free = device().freeStorageBytes
        if (free < size + STORAGE_MARGIN) throw IOException("not enough storage")
    }

    private suspend fun copyHashing(input: InputStream, dest: File, total: Long, progress: (Long, Long) -> Unit): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(1 shl 20)
        var done = 0L
        var reported = 0L
        val ctx = currentCoroutineContext()
        FileOutputStream(dest).use { out ->
            while (true) {
                ctx.ensureActive()
                val n = input.read(buffer)
                if (n < 0) break
                out.write(buffer, 0, n)
                digest.update(buffer, 0, n)
                done += n
                if (done - reported >= REPORT_STEP) {
                    progress(done, total)
                    reported = done
                }
            }
            out.fd.sync()
        }
        progress(done, total)
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private suspend fun candidate(file: File, sha: String, name: String, source: String): Candidate {
        val meta = runCatching { file.inputStream().buffered(1 shl 16).use { GgufReader.read(it) } }.getOrNull()
        val report = CompatibilityChecker.check(meta, file.length(), device(), runtimeConfig().contextSize, needsStorageCopy = false)
        return Candidate(
            file = file, sha256 = sha, sizeBytes = file.length(), originalName = name, metadata = meta, report = report,
            catalog = ModelCatalog.findBySha256(sha), source = source, alreadyInstalled = dao.get(sha) != null,
        )
    }

    companion object {
        private const val TAG = "KhnModelManager"
        const val ASSET_DIR = "models"
        private const val STORAGE_MARGIN = 200L * 1024 * 1024
        private const val REPORT_STEP = 4L * 1024 * 1024
    }
}
