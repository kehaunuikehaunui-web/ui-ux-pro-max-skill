package com.khn.ai.ui

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.khn.ai.AppContainer
import com.khn.ai.R
import com.khn.ai.core.common.DeviceProfile
import com.khn.ai.data.db.InstalledModelEntity
import com.khn.ai.data.model.ModelManager
import com.khn.ai.designsystem.KhnCard
import com.khn.ai.designsystem.KhnColors
import com.khn.ai.designsystem.KhnIcons
import com.khn.ai.designsystem.SectionTitle
import com.khn.ai.designsystem.StatusPill
import com.khn.ai.engine.EngineState
import com.khn.ai.engine.catalog.CatalogModel
import com.khn.ai.engine.catalog.ModelCatalog
import com.khn.ai.engine.model.Verdict
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

class ModelsViewModel(private val c: AppContainer) : ViewModel() {
    val models = c.models.models
    val engine = c.engine.state

    sealed interface Task {
        data object None : Task
        data class Working(val progress: ModelManager.Progress?, val activating: Boolean) : Task
        data class Review(val candidate: ModelManager.Candidate, val removal: List<InstalledModelEntity>) : Task
        data class Message(val text: String, val error: Boolean) : Task
    }

    private val _task = MutableStateFlow<Task>(Task.None)
    val task = _task.asStateFlow()
    private val _device = MutableStateFlow(c.models.device())
    val device = _device.asStateFlow()
    private var job: Job? = null

    fun refreshDevice() {
        _device.value = c.models.device()
    }

    private fun stage(block: suspend ((ModelManager.Progress) -> Unit) -> ModelManager.Candidate?) {
        if (job?.isActive == true) return
        job = viewModelScope.launch {
            _task.value = Task.Working(null, false)
            runCatching { block { p -> _task.value = Task.Working(p, false) } }
                .onSuccess { cand ->
                    _task.value = if (cand == null) Task.None else Task.Review(cand, c.models.removalPreview(cand.sha256))
                }
                .onFailure { e ->
                    _task.value = if (e is kotlinx.coroutines.CancellationException) Task.None else Task.Message(e.message ?: e.javaClass.simpleName, true)
                }
            refreshDevice()
        }
    }

    fun importUri(uri: Uri) = stage { p -> c.models.stageFromUri(uri, p) }
    fun installBundled() = stage { p -> c.models.stageBundled(p) }
    fun download(model: CatalogModel) = stage { p -> c.models.stageDownload(model, p) }

    fun cancelTask() {
        job?.cancel()
        _task.value = Task.None
    }

    fun discard(candidate: ModelManager.Candidate) {
        c.models.discard(candidate)
        _task.value = Task.None
    }

    fun confirm(candidate: ModelManager.Candidate, okText: (String) -> String, failText: (String) -> String) {
        job = viewModelScope.launch {
            _task.value = Task.Working(null, true)
            c.models.installAndActivate(candidate)
                .onSuccess { _task.value = Task.Message(okText(candidate.displayName), false) }
                .onFailure { _task.value = Task.Message(failText(it.message ?: ""), true) }
            refreshDevice()
        }
    }

    fun activate(model: InstalledModelEntity, okText: (String) -> String, failText: (String) -> String) = run(okText(model.displayName), failText) {
        c.models.activate(model.sha256)
    }

    fun rollback(okText: (String) -> String, failText: (String) -> String) = run(null, failText) { c.models.rollback() }

    fun reload(failText: (String) -> String) = run(null, failText) { c.models.loadActiveModel() ?: Result.success(Unit) }

    fun delete(model: InstalledModelEntity) {
        viewModelScope.launch {
            c.models.delete(model.sha256)
            refreshDevice()
        }
    }

    fun dismissMessage() {
        _task.value = Task.None
    }

    private fun run(ok: String?, failText: (String) -> String, block: suspend () -> Result<*>) {
        if (job?.isActive == true) return
        job = viewModelScope.launch {
            _task.value = Task.Working(null, true)
            block()
                .onSuccess { _task.value = if (ok != null) Task.Message(ok, false) else Task.None }
                .onFailure { _task.value = Task.Message(failText(it.message ?: ""), true) }
        }
    }
}

@Composable
fun ModelsScreen(container: AppContainer, onOpenSettings: () -> Unit) {
    val vm: ModelsViewModel = viewModel { ModelsViewModel(container) }
    val models by vm.models.collectAsStateWithLifecycle(initialValue = emptyList())
    val engine by vm.engine.collectAsStateWithLifecycle()
    val task by vm.task.collectAsStateWithLifecycle()
    val device by vm.device.collectAsStateWithLifecycle()
    val settings by container.settings.settings.collectAsStateWithLifecycle(initialValue = null)
    val bundled = remember { container.models.hasBundledModel() }
    val activatedText = stringResource(R.string.models_activated)
    val failedText = stringResource(R.string.models_activation_failed)
    val opFailedText = stringResource(R.string.models_operation_failed)
    val okText: (String) -> String = { String.format(activatedText, it) }
    val failText: (String) -> String = { String.format(failedText, it) }
    val opFail: (String) -> String = { String.format(opFailedText, it) }
    var deleting by remember { mutableStateOf<InstalledModelEntity?>(null) }
    var downloading by remember { mutableStateOf<CatalogModel?>(null) }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri -> uri?.let(vm::importUri) }
    val active = models.firstOrNull { it.slot == InstalledModelEntity.SLOT_ACTIVE }
    val previous = models.firstOrNull { it.slot == InstalledModelEntity.SLOT_PREVIOUS }
    val busy = task is ModelsViewModel.Task.Working

    Column(
        Modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 16.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.widthIn(max = 720.dp).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(stringResource(R.string.models_title), style = MaterialTheme.typography.headlineMedium)

            SectionTitle(stringResource(R.string.models_device))
            KhnCard { DeviceSummary(device) }

            SectionTitle(stringResource(R.string.models_active))
            KhnCard(highlighted = active != null) {
                if (active == null) {
                    Text(stringResource(R.string.models_none_active), color = MaterialTheme.colorScheme.onSurfaceVariant)
                } else {
                    ModelHeader(active)
                    EngineStatusPill(engine)
                    (engine as? EngineState.Ready)?.info?.let {
                        Text(stringResource(R.string.models_info, it.contextSize, it.threads), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = { vm.reload(opFail) }, enabled = !busy && engine !is EngineState.Generating) {
                            Text(stringResource(R.string.models_reload))
                        }
                        if (previous != null) {
                            OutlinedButton(onClick = { vm.rollback(okText, failText) }, enabled = !busy && engine !is EngineState.Generating) {
                                Text(stringResource(R.string.models_rollback))
                            }
                        }
                    }
                }
            }

            when (val t = task) {
                is ModelsViewModel.Task.Working -> KhnCard {
                    InstallProgress(t.progress, t.activating)
                    if (!t.activating) TextButton(onClick = vm::cancelTask) { Text(stringResource(R.string.action_cancel)) }
                }
                is ModelsViewModel.Task.Message -> KhnCard {
                    Text(t.text, color = if (t.error) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface)
                    TextButton(onClick = vm::dismissMessage) { Text(stringResource(R.string.action_close)) }
                }
                else -> Unit
            }

            if (models.isNotEmpty()) {
                SectionTitle(stringResource(R.string.models_installed))
                models.forEach { m ->
                    KhnCard {
                        ModelHeader(m)
                        val (label, color) = when (m.slot) {
                            InstalledModelEntity.SLOT_ACTIVE -> stringResource(R.string.models_slot_active) to KhnColors.ok
                            InstalledModelEntity.SLOT_PREVIOUS -> stringResource(R.string.models_slot_previous) to KhnColors.warn
                            else -> stringResource(R.string.models_slot_inactive) to KhnColors.idle
                        }
                        StatusPill(label, color)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (m.slot != InstalledModelEntity.SLOT_ACTIVE) {
                                Button(onClick = { vm.activate(m, okText, failText) }, enabled = !busy && engine !is EngineState.Generating) {
                                    Text(stringResource(R.string.models_activate))
                                }
                            }
                            TextButton(onClick = { deleting = m }, enabled = !busy) {
                                Text(stringResource(R.string.action_delete), color = MaterialTheme.colorScheme.error)
                            }
                        }
                    }
                }
            }

            SectionTitle(stringResource(R.string.models_add))
            KhnCard {
                Text(stringResource(R.string.models_import_hint), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Button(onClick = { picker.launch(arrayOf("*/*")) }, enabled = !busy) {
                    Icon(KhnIcons.Upload, contentDescription = null)
                    Spacer(Modifier.size(8.dp))
                    Text(stringResource(R.string.models_import))
                }
                if (bundled && models.none { it.source == InstalledModelEntity.SOURCE_BUNDLED }) {
                    OutlinedButton(onClick = vm::installBundled, enabled = !busy) { Text(stringResource(R.string.onb_install_bundled)) }
                }
            }

            KhnCard {
                Text(stringResource(R.string.models_catalog), style = MaterialTheme.typography.titleSmall)
                Text(stringResource(R.string.models_catalog_hint), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                val internet = settings?.internetAllowed == true
                if (!internet) {
                    Text(stringResource(R.string.models_internet_off), color = KhnColors.warn, style = MaterialTheme.typography.bodySmall)
                    OutlinedButton(onClick = onOpenSettings) { Text(stringResource(R.string.nav_settings)) }
                }
                ModelCatalog.all.forEach { cm ->
                    HorizontalDivider()
                    val installed = models.any { it.sha256.equals(cm.sha256, ignoreCase = true) }
                    val fits = cm.sizeBytes * 13 / 10 < device.modelMemoryBudgetBytes
                    Text(cm.displayName, style = MaterialTheme.typography.titleSmall)
                    Text(
                        "${cm.parameterLabel} · ${cm.quantization} · ${formatBytes(cm.sizeBytes)} · ${cm.license}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    when {
                        cm == ModelCatalog.recommendedFor(device.tier) && fits -> StatusPill(stringResource(R.string.models_recommended), KhnColors.ok)
                        !fits -> StatusPill(stringResource(R.string.models_too_heavy), KhnColors.danger)
                    }
                    if (!installed) {
                        OutlinedButton(onClick = { downloading = cm }, enabled = internet && !busy && fits) {
                            Icon(KhnIcons.Download, contentDescription = null)
                            Spacer(Modifier.size(8.dp))
                            Text(stringResource(R.string.models_download))
                        }
                    }
                }
            }
        }
    }

    (task as? ModelsViewModel.Task.Review)?.let { review ->
        ReviewDialog(
            review = review,
            onConfirm = { vm.confirm(review.candidate, okText, failText) },
            onDismiss = { vm.discard(review.candidate) },
        )
    }
    deleting?.let { m ->
        ConfirmDialog(
            title = stringResource(R.string.models_delete_title, m.displayName),
            text = stringResource(R.string.models_delete_body, formatBytes(m.sizeBytes)),
            confirmLabel = stringResource(R.string.action_delete),
            destructive = true,
            onConfirm = { vm.delete(m) },
            onDismiss = { deleting = null },
        )
    }
    downloading?.let { cm ->
        ConfirmDialog(
            title = stringResource(R.string.models_download_confirm_title, cm.displayName),
            text = stringResource(R.string.models_download_confirm_body, formatBytes(cm.sizeBytes)),
            confirmLabel = stringResource(R.string.models_download),
            onConfirm = { vm.download(cm) },
            onDismiss = { downloading = null },
        )
    }
}

@Composable
private fun DeviceSummary(device: DeviceProfile) {
    Text("${device.manufacturer} ${device.model}".trim(), style = MaterialTheme.typography.titleSmall)
    Text(
        stringResource(R.string.models_device_line, formatBytes(device.totalRamBytes), formatBytes(device.freeStorageBytes), tierLabel(device.tier)),
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

@Composable
private fun ModelHeader(m: InstalledModelEntity) {
    Text(m.displayName, style = MaterialTheme.typography.titleMedium)
    Text(
        listOf(m.architecture, m.sizeLabel, m.quantization, formatBytes(m.sizeBytes)).filter { it.isNotBlank() }.joinToString(" · "),
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
    if (m.license.isNotBlank()) {
        Text(stringResource(R.string.models_license, m.license), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.tertiary)
    }
}

@Composable
private fun ReviewDialog(review: ModelsViewModel.Task.Review, onConfirm: () -> Unit, onDismiss: () -> Unit) {
    val c = review.candidate
    val r = c.report
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.models_review_title)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(c.displayName, style = MaterialTheme.typography.titleMedium)
                c.metadata?.let { m ->
                    Text(
                        listOfNotNull(m.architecture, m.sizeLabel, m.quantization, formatBytes(c.sizeBytes)).joinToString(" · "),
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
                val color = when (r.verdict) {
                    Verdict.COMPATIBLE -> KhnColors.ok
                    Verdict.RISKY -> KhnColors.warn
                    Verdict.INCOMPATIBLE -> KhnColors.danger
                }
                StatusPill(verdictLabel(r.verdict), color)
                if (r.estimatedMemoryBytes > 0) {
                    Text(stringResource(R.string.models_estimated_memory, formatBytes(r.estimatedMemoryBytes), formatBytes(r.memoryBudgetBytes)), style = MaterialTheme.typography.bodySmall)
                }
                r.issues.forEach { Text("• " + issueText(it), style = MaterialTheme.typography.bodySmall) }
                if (c.alreadyInstalled) Text(stringResource(R.string.models_already_installed), style = MaterialTheme.typography.bodySmall)
                if (r.verdict != Verdict.INCOMPATIBLE) {
                    review.removal.forEach {
                        Text(stringResource(R.string.models_will_remove, it.displayName), color = KhnColors.warn, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        },
        confirmButton = {
            if (r.verdict != Verdict.INCOMPATIBLE) {
                TextButton(onClick = onConfirm) { Text(stringResource(R.string.models_activate)) }
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(if (r.verdict == Verdict.INCOMPATIBLE) R.string.action_close else R.string.action_cancel)) } },
    )
}
