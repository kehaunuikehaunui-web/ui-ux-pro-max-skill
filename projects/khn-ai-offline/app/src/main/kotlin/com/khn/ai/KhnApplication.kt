package com.khn.ai

import android.app.Application
import android.util.Log
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import com.khn.ai.data.ChatRepository
import com.khn.ai.data.SecurityLogRepository
import com.khn.ai.data.db.KhnDatabase
import com.khn.ai.data.model.ModelManager
import com.khn.ai.data.settings.SettingsRepository
import com.khn.ai.engine.LlmEngine
import com.khn.ai.llama.LlamaEngine
import com.khn.ai.security.AppLockManager
import com.khn.ai.security.PinResult
import com.khn.ai.security.PinVerifier
import com.khn.ai.security.PreferencesLockStore
import com.khn.ai.security.SecureVault
import com.khn.ai.security.SecurityEventType
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import javax.crypto.Cipher

class KhnApplication : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
        ProcessLifecycleOwner.get().lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onStop(owner: LifecycleOwner) = container.lock.onAppBackground()
            override fun onStart(owner: LifecycleOwner) = container.lock.onAppForeground(container.pinEnabled.value)
        })
        container.start()
    }
}

sealed interface DataState {
    data object Loading : DataState
    data object NeedsSetup : DataState
    data object Locked : DataState
    data object Ready : DataState
    data class Failed(val message: String) : DataState
}

/** Manual dependency container: one instance per process, created by [KhnApplication]. */
class AppContainer(private val app: Application) {
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    val settings = SettingsRepository(app)
    private val vault = SecureVault(app)
    val lock = AppLockManager(PreferencesLockStore(app), PinVerifier { pin -> vault.openWithPin(pin) })
    val engine: LlmEngine = LlamaEngine(app)

    private val _data = MutableStateFlow<DataState>(DataState.Loading)
    val data: StateFlow<DataState> = _data.asStateFlow()
    private val _pinEnabled = MutableStateFlow(false)
    val pinEnabled: StateFlow<Boolean> = _pinEnabled.asStateFlow()
    private val _biometricEnabled = MutableStateFlow(false)
    val biometricEnabled: StateFlow<Boolean> = _biometricEnabled.asStateFlow()

    /** Screen to open once the main UI is shown (e.g. "models" at the end of onboarding). */
    val pendingRoute = MutableStateFlow<String?>(null)

    @Volatile
    private var database: KhnDatabase? = null

    // Available once [data] is Ready (the UI is gated on that state).
    lateinit var chat: ChatRepository
        private set
    lateinit var securityLog: SecurityLogRepository
        private set
    lateinit var models: ModelManager
        private set

    fun start() {
        scope.launch(Dispatchers.IO) {
            refreshFlags()
            when {
                !vault.isInitialized -> _data.value = DataState.NeedsSetup
                vault.hasPin -> _data.value = DataState.Locked
                else -> openWithoutPin()
            }
        }
    }

    fun retryStart() {
        _data.value = DataState.Loading
        start()
    }

    private suspend fun openWithoutPin() {
        runCatching { open(vault.openWithoutPin()) }
            .onSuccess { lock.unlockWithoutPin() }
            .onFailure { fail(it) }
    }

    /** First launch: creates the keys and the encrypted database. */
    suspend fun setUpVault() = withContext(Dispatchers.IO) {
        if (database != null) return@withContext
        runCatching {
            val key = if (vault.isInitialized) vault.openWithoutPin() else vault.initialize()
            open(key)
            lock.unlockWithoutPin()
        }.onFailure { fail(it) }
        Unit
    }

    suspend fun unlockWithPin(pin: CharArray): PinResult = withContext(Dispatchers.IO) {
        val result = lock.tryPin(pin)
        if (result is PinResult.Success) {
            if (database == null) runCatching { open(result.key) }.onFailure { fail(it) }
            result.key.fill(0)
        }
        result
    }

    /** @return false when the key could not be released (the PIN is then required). */
    suspend fun unlockWithBiometric(cipher: Cipher): Boolean = withContext(Dispatchers.IO) {
        val key = vault.openWithBiometric(cipher) ?: return@withContext false
        lock.onBiometricUnlock()
        if (database == null) runCatching { open(key) }.onFailure { fail(it) }
        key.fill(0)
        true
    }

    private suspend fun open(key: ByteArray) {
        val db = KhnDatabase.openEncrypted(app, key)
        key.fill(0)
        database = db
        chat = ChatRepository(db.chatDao())
        securityLog = SecurityLogRepository(db.securityEventDao())
        models = ModelManager(app, db.modelDao(), engine, settings, ::recordEvent)
        chat.closeInterrupted()
        models.cleanStaging()
        securityLog.add(lock.drainEvents())
        _data.value = DataState.Ready
        scope.launch { models.loadActiveModel() }
    }

    private fun fail(e: Throwable) {
        Log.e(TAG, "cannot open the encrypted data", e)
        _data.value = DataState.Failed(e.message ?: e.javaClass.simpleName)
    }

    /** Records an access-history event (buffered until the database is open). */
    fun recordEvent(type: SecurityEventType, detail: String = "") {
        lock.record(type, detail)
        if (database != null) {
            scope.launch(Dispatchers.IO) { runCatching { securityLog.add(lock.drainEvents()) } }
        }
    }

    private fun refreshFlags() {
        _pinEnabled.value = vault.hasPin
        _biometricEnabled.value = vault.biometricEnabled
    }

    // ------------------------------------------------------------------ PIN & fingerprint

    /** Sets the first PIN (no PIN yet). */
    suspend fun setFirstPin(pin: CharArray) = withContext(Dispatchers.IO) {
        val key = vault.openWithoutPin()
        try {
            vault.setPin(key, pin)
        } finally {
            key.fill(0)
        }
        recordEvent(SecurityEventType.PIN_SET)
        refreshFlags()
    }

    /** @return null on success, or the failed [PinResult] when the current PIN is not accepted. */
    suspend fun changePin(current: CharArray, newPin: CharArray): PinResult? = withContext(Dispatchers.IO) {
        when (val r = lock.verifyPin(current)) {
            is PinResult.Success -> {
                try {
                    vault.setPin(r.key, newPin)
                } finally {
                    r.key.fill(0)
                }
                // The fingerprint copy of the key stays valid: it wraps the same database key.
                recordEvent(SecurityEventType.PIN_CHANGED)
                refreshFlags()
                null
            }
            else -> r
        }
    }

    suspend fun removePin(current: CharArray): PinResult? = withContext(Dispatchers.IO) {
        when (val r = lock.verifyPin(current)) {
            is PinResult.Success -> {
                try {
                    vault.removePin(r.key)
                } finally {
                    r.key.fill(0)
                }
                recordEvent(SecurityEventType.PIN_REMOVED)
                refreshFlags()
                null
            }
            else -> r
        }
    }

    fun biometricEnrollCipher(): Cipher = vault.biometricEnrollCipher()

    suspend fun enableBiometric(currentPin: CharArray, authenticatedCipher: Cipher): PinResult? = withContext(Dispatchers.IO) {
        when (val r = lock.verifyPin(currentPin)) {
            is PinResult.Success -> {
                try {
                    vault.enableBiometric(r.key, authenticatedCipher)
                } finally {
                    r.key.fill(0)
                }
                recordEvent(SecurityEventType.BIOMETRIC_ENABLED)
                refreshFlags()
                null
            }
            else -> r
        }
    }

    suspend fun disableBiometric() = withContext(Dispatchers.IO) {
        vault.disableBiometric()
        recordEvent(SecurityEventType.BIOMETRIC_DISABLED)
        refreshFlags()
    }

    /** Null when fingerprint unlock is off or was invalidated by a new enrolment. */
    fun biometricUnlockCipher(): Cipher? {
        val wasEnabled = vault.biometricEnabled
        val cipher = vault.biometricUnlockCipher()
        if (cipher == null && wasEnabled && !vault.biometricEnabled) {
            recordEvent(SecurityEventType.BIOMETRIC_INVALIDATED)
            refreshFlags()
        }
        return cipher
    }

    // ------------------------------------------------------------------ data deletion

    suspend fun deleteAllConversations() = withContext(Dispatchers.IO) {
        chat.deleteAll()
        recordEvent(SecurityEventType.CONVERSATIONS_DELETED)
    }

    /** Destroys every piece of local data and key. The app returns to its first-launch state. */
    suspend fun wipeEverything() = withContext(Dispatchers.IO) {
        runCatching { engine.unload() }
        runCatching { if (database != null) models.deleteAllFiles() }
        database?.close()
        database = null
        KhnDatabase.deleteFiles(app)
        vault.destroy()
        lock.reset()
        settings.clear()
        File(app.filesDir, "models").deleteRecursively()
        app.cacheDir.listFiles()?.forEach { it.deleteRecursively() }
        lock.lock()
        refreshFlags()
        _data.value = DataState.NeedsSetup
    }

    private companion object {
        const val TAG = "KhnContainer"
    }
}
