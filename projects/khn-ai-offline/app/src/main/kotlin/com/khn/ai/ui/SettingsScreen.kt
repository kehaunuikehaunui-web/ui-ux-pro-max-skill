package com.khn.ai.ui

import android.os.Build
import androidx.compose.foundation.border
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.khn.ai.AppContainer
import com.khn.ai.BuildConfig
import com.khn.ai.R
import com.khn.ai.data.settings.AppSettings
import com.khn.ai.data.settings.MotionLevel
import com.khn.ai.data.settings.SettingsRepository
import com.khn.ai.data.settings.ThemeMode
import com.khn.ai.designsystem.KhnAccents
import com.khn.ai.designsystem.KhnCard
import com.khn.ai.designsystem.KhnLogo
import com.khn.ai.designsystem.SectionTitle
import com.khn.ai.engine.model.ModelRuntimeConfig
import com.khn.ai.engine.model.SupportedArchitectures
import com.khn.ai.security.AppLockManager
import com.khn.ai.security.Biometrics
import com.khn.ai.security.PinResult
import com.khn.ai.security.SecurityEventType
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.text.DateFormat
import java.util.Date
import java.util.Locale

private enum class PinMode { SET, CHANGE, REMOVE, ENABLE_BIOMETRIC }

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SettingsScreen(container: AppContainer, onOpenLog: () -> Unit, onRestart: () -> Unit) {
    val settings by container.settings.settings.collectAsStateWithLifecycle(initialValue = null)
    val s = settings ?: return
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val pinEnabled by container.pinEnabled.collectAsStateWithLifecycle()
    val biometricEnabled by container.biometricEnabled.collectAsStateWithLifecycle()
    val export = rememberExporter(container) { null }
    var pinMode by remember { mutableStateOf<PinMode?>(null) }
    var confirmDeleteChats by remember { mutableStateOf(false) }
    var confirmWipe by remember { mutableStateOf(false) }
    var autoLock by remember { mutableStateOf(container.lock.autoLockDelayMs) }
    val device = remember { container.models.device() }
    fun update(t: (AppSettings) -> AppSettings) = scope.launch { container.settings.update(t) }

    Column(
        Modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 16.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.widthIn(max = 720.dp).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(stringResource(R.string.settings_title), style = MaterialTheme.typography.headlineMedium)

            // ------------------------------------------------------------- appearance
            SectionTitle(stringResource(R.string.settings_appearance))
            KhnCard {
                Text(stringResource(R.string.settings_theme), style = MaterialTheme.typography.titleSmall)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(ThemeMode.SYSTEM to R.string.theme_system, ThemeMode.LIGHT to R.string.theme_light, ThemeMode.DARK to R.string.theme_dark)
                        .forEach { (mode, label) ->
                            FilterChip(selected = s.themeMode == mode, onClick = { update { it.copy(themeMode = mode) } }, label = { Text(stringResource(label)) })
                        }
                }
                Text(stringResource(R.string.settings_accent), style = MaterialTheme.typography.titleSmall)
                val accentNames = listOf(R.string.accent_cyan, R.string.accent_violet, R.string.accent_emerald, R.string.accent_amber, R.string.accent_rose)
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    KhnAccents.all.forEachIndexed { i, accent ->
                        val selected = s.accentIndex == i && !s.dynamicColor
                        val name = stringResource(accentNames[i])
                        Box(
                            Modifier
                                .size(40.dp)
                                .clip(CircleShape)
                                .background(accent.dark)
                                .border(3.dp, if (selected) MaterialTheme.colorScheme.onSurface else Color.Transparent, CircleShape)
                                .clickable { update { it.copy(accentIndex = i, dynamicColor = false) } }
                                .semantics {
                                    contentDescription = name
                                    role = Role.RadioButton
                                    this.selected = selected
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            if (selected) Icon(Icons.Filled.Check, contentDescription = null, tint = Color(0xFF04111A))
                        }
                    }
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    SwitchRow(stringResource(R.string.settings_dynamic), s.dynamicColor) { v -> update { it.copy(dynamicColor = v) } }
                }
                Text(stringResource(R.string.settings_text_size, (s.textScale * 100).toInt()), style = MaterialTheme.typography.titleSmall)
                Slider(
                    value = s.textScale,
                    onValueChange = { v -> update { it.copy(textScale = (Math.round(v * 20) / 20f)) } },
                    valueRange = SettingsRepository.MIN_TEXT_SCALE..SettingsRepository.MAX_TEXT_SCALE,
                )
                Text(stringResource(R.string.settings_motion), style = MaterialTheme.typography.titleSmall)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(MotionLevel.FULL to R.string.motion_full, MotionLevel.REDUCED to R.string.motion_reduced, MotionLevel.OFF to R.string.motion_off)
                        .forEach { (m, label) ->
                            FilterChip(selected = s.motion == m, onClick = { update { it.copy(motion = m) } }, label = { Text(stringResource(label)) })
                        }
                }
            }

            SectionTitle(stringResource(R.string.settings_language))
            KhnCard { LanguageChips() }

            // ------------------------------------------------------------- security
            SectionTitle(stringResource(R.string.settings_security))
            KhnCard {
                Text(stringResource(R.string.settings_pin), style = MaterialTheme.typography.titleSmall)
                Text(
                    stringResource(if (pinEnabled) R.string.settings_pin_on else R.string.settings_pin_off),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (!pinEnabled) {
                        Button(onClick = { pinMode = PinMode.SET }) { Text(stringResource(R.string.settings_pin_set)) }
                    } else {
                        OutlinedButton(onClick = { pinMode = PinMode.CHANGE }) { Text(stringResource(R.string.settings_pin_change)) }
                        TextButton(onClick = { pinMode = PinMode.REMOVE }) { Text(stringResource(R.string.settings_pin_remove)) }
                    }
                }
                val bioAvailable = remember { Biometrics.availability(context) == Biometrics.Availability.AVAILABLE }
                SwitchRow(
                    title = stringResource(R.string.settings_biometric),
                    checked = biometricEnabled,
                    enabled = pinEnabled && bioAvailable,
                    subtitle = when {
                        !bioAvailable -> stringResource(R.string.settings_biometric_unavailable)
                        !pinEnabled -> stringResource(R.string.settings_biometric_needs_pin)
                        else -> null
                    },
                ) { on ->
                    if (on) pinMode = PinMode.ENABLE_BIOMETRIC else scope.launch { container.disableBiometric() }
                }
                if (pinEnabled) {
                    Text(stringResource(R.string.settings_autolock), style = MaterialTheme.typography.titleSmall)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        AppLockManager.AUTO_LOCK_CHOICES.forEach { ms ->
                            val label = when {
                                ms == 0L -> stringResource(R.string.autolock_immediate)
                                ms < 0 -> stringResource(R.string.autolock_never)
                                ms < 60_000 -> stringResource(R.string.autolock_seconds, (ms / 1000).toInt())
                                else -> stringResource(R.string.autolock_minutes, (ms / 60_000).toInt())
                            }
                            FilterChip(selected = autoLock == ms, onClick = { container.lock.autoLockDelayMs = ms; autoLock = ms }, label = { Text(label) })
                        }
                    }
                }
                TextButton(onClick = onOpenLog) { Text(stringResource(R.string.settings_access_log)) }
                Text(stringResource(R.string.settings_access_log_hint), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }

            // ------------------------------------------------------------- model
            SectionTitle(stringResource(R.string.settings_model))
            KhnCard {
                val rt = if (s.runtimeCustomized) s.runtime else ModelRuntimeConfig.defaultsFor(device.tier)
                fun updateRt(t: (ModelRuntimeConfig) -> ModelRuntimeConfig) = update { it.copy(runtime = t(rt).sanitized(), runtimeCustomized = true) }
                Text(stringResource(R.string.settings_context, rt.contextSize), style = MaterialTheme.typography.titleSmall)
                Text(stringResource(R.string.settings_context_hint), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    ModelRuntimeConfig.CONTEXT_CHOICES.forEach { n ->
                        FilterChip(selected = rt.contextSize == n, onClick = { updateRt { it.copy(contextSize = n) } }, label = { Text(n.toString()) })
                    }
                }
                Text(stringResource(R.string.settings_max_tokens, rt.maxTokens), style = MaterialTheme.typography.titleSmall)
                Slider(
                    value = rt.maxTokens.toFloat(),
                    onValueChange = { v -> updateRt { it.copy(maxTokens = (Math.round(v / 64f) * 64).coerceIn(64, 2048)) } },
                    valueRange = 64f..2048f,
                )
                Text(stringResource(R.string.settings_temperature, String.format(Locale.ROOT, "%.1f", rt.sampling.temperature)), style = MaterialTheme.typography.titleSmall)
                Slider(
                    value = rt.sampling.temperature,
                    onValueChange = { v -> updateRt { it.copy(sampling = it.sampling.copy(temperature = Math.round(v * 10) / 10f)) } },
                    valueRange = 0f..1.5f,
                )
                val auto = device.recommendedThreads()
                Text(
                    stringResource(R.string.settings_threads, if (rt.threads == 0) stringResource(R.string.threads_auto, auto) else rt.threads.toString()),
                    style = MaterialTheme.typography.titleSmall,
                )
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    (listOf(0) + listOf(2, 3, 4, 6, 8).filter { it <= device.cpuCores }).forEach { n ->
                        FilterChip(
                            selected = rt.threads == n,
                            onClick = { updateRt { it.copy(threads = n) } },
                            label = { Text(if (n == 0) stringResource(R.string.threads_auto, auto) else n.toString()) },
                        )
                    }
                }
                SwitchRow(stringResource(R.string.settings_thinking_default), rt.enableThinking, subtitle = stringResource(R.string.chat_thinking_hint)) { v ->
                    updateRt { it.copy(enableThinking = v) }
                }
                Text(stringResource(R.string.settings_model_apply_hint), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = { scope.launch { container.models.loadActiveModel() } }) { Text(stringResource(R.string.models_reload)) }
                    TextButton(onClick = { update { it.copy(runtime = ModelRuntimeConfig.defaultsFor(device.tier), runtimeCustomized = true) } }) {
                        Text(stringResource(R.string.settings_reset_defaults))
                    }
                }
            }

            // ------------------------------------------------------------- internet
            SectionTitle(stringResource(R.string.settings_internet))
            KhnCard {
                SwitchRow(stringResource(R.string.settings_internet), s.internetAllowed, subtitle = stringResource(R.string.settings_internet_hint)) { v ->
                    update { it.copy(internetAllowed = v) }
                }
            }

            // ------------------------------------------------------------- data
            SectionTitle(stringResource(R.string.settings_data))
            KhnCard {
                OutlinedButton(onClick = { export(ExportFormat.JSON) }, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.chats_export_json)) }
                OutlinedButton(onClick = { export(ExportFormat.MARKDOWN) }, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.chats_export_md)) }
                TextButton(onClick = { confirmDeleteChats = true }) { Text(stringResource(R.string.settings_delete_chats), color = MaterialTheme.colorScheme.error) }
                TextButton(onClick = { confirmWipe = true }) { Text(stringResource(R.string.settings_wipe), color = MaterialTheme.colorScheme.error) }
            }

            // ------------------------------------------------------------- about
            SectionTitle(stringResource(R.string.settings_about))
            KhnCard {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    KhnLogo(size = 40.dp, animated = false)
                    Column {
                        Text(stringResource(R.string.app_name), style = MaterialTheme.typography.titleMedium)
                        Text(stringResource(R.string.about_version, BuildConfig.VERSION_NAME), style = MaterialTheme.typography.bodySmall)
                    }
                }
                Text(stringResource(R.string.about_engine, SupportedArchitectures.LLAMA_CPP_TAG), style = MaterialTheme.typography.bodySmall)
                Text(stringResource(R.string.about_disclaimer), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(stringResource(R.string.about_roadmap), style = MaterialTheme.typography.titleSmall)
                Text(stringResource(R.string.about_roadmap_body), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(stringResource(R.string.about_licenses), style = MaterialTheme.typography.titleSmall)
                Text(LICENSES, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }

    pinMode?.let { mode -> PinDialog(container, mode) { pinMode = null } }
    if (confirmDeleteChats) {
        ConfirmDialog(
            title = stringResource(R.string.settings_delete_chats),
            text = stringResource(R.string.settings_delete_chats_body),
            confirmLabel = stringResource(R.string.action_delete),
            destructive = true,
            onConfirm = { scope.launch { container.deleteAllConversations() } },
            onDismiss = { confirmDeleteChats = false },
        )
    }
    if (confirmWipe) {
        ConfirmDialog(
            title = stringResource(R.string.settings_wipe),
            text = stringResource(R.string.settings_wipe_body),
            confirmLabel = stringResource(R.string.action_erase_everything),
            destructive = true,
            onConfirm = { scope.launch { container.wipeEverything(); onRestart() } },
            onDismiss = { confirmWipe = false },
        )
    }
}

private const val LICENSES = "llama.cpp / ggml — MIT\n" +
    "Qwen3.5 (models) — Apache-2.0\n" +
    "SQLCipher for Android — BSD-style (Zetetic)\n" +
    "AndroidX, Jetpack Compose, Material 3 — Apache-2.0\n" +
    "Kotlin, kotlinx.coroutines, kotlinx.serialization — Apache-2.0\n" +
    "nlohmann/json — MIT · Material Icons — Apache-2.0"

@Composable
private fun SwitchRow(
    title: String,
    checked: Boolean,
    enabled: Boolean = true,
    subtitle: String? = null,
    onChange: (Boolean) -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(enabled = enabled, role = Role.Switch) { onChange(!checked) },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f).padding(end = 12.dp)) {
            Text(title, style = MaterialTheme.typography.titleSmall)
            subtitle?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
        Switch(checked = checked, onCheckedChange = null, enabled = enabled)
    }
}

/** Full-screen PIN flows: set, change, remove, and confirm before enabling the fingerprint. */
@Composable
private fun PinDialog(container: AppContainer, mode: PinMode, onClose: () -> Unit) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var current by remember { mutableStateOf<CharArray?>(null) }
    var value by remember { mutableStateOf("") }
    var message by remember { mutableStateOf<String?>(null) }
    var lockoutMs by remember { mutableStateOf(container.lock.remainingLockoutMs()) }
    val wrongTemplate = stringResource(R.string.pin_wrong)
    val wrongSimple = stringResource(R.string.pin_wrong_simple)
    val title = stringResource(R.string.biometric_enroll_title)
    val subtitle = stringResource(R.string.biometric_prompt_subtitle)
    val cancel = stringResource(R.string.action_cancel)

    fun handle(r: PinResult?) {
        when (r) {
            null, is PinResult.Success -> Unit
            is PinResult.Wrong -> {
                message = if (r.attemptsBeforeDelay > 0) String.format(wrongTemplate, r.attemptsBeforeDelay) else wrongSimple
                if (r.delayMs > 0) lockoutMs = r.delayMs
            }
            is PinResult.LockedOut -> lockoutMs = r.remainingMs
        }
    }

    fun close() {
        current?.fill('0')
        onClose()
    }

    Dialog(onDismissRequest = ::close, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            Column(
                Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
            ) {
                KhnLogo(size = 56.dp, animated = false)
                if (lockoutMs > 0) LockoutCountdown(lockoutMs) { lockoutMs = 0 }
                message?.let { Text(it, color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center) }
                val needsCurrent = mode != PinMode.SET && current == null
                when {
                    needsCurrent -> {
                        Text(stringResource(R.string.pin_current), style = MaterialTheme.typography.titleMedium)
                        PinPad(value = value, onValueChange = { value = it }, enabled = lockoutMs == 0L, onSubmit = {
                            val pin = value.toCharArray()
                            value = ""
                            scope.launch {
                                val r = withContext(Dispatchers.IO) { container.lock.verifyPin(pin) }
                                if (r is PinResult.Success) {
                                    r.key.fill(0)
                                    message = null
                                    when (mode) {
                                        PinMode.REMOVE -> { handle(container.removePin(pin)); pin.fill('0'); close() }
                                        PinMode.ENABLE_BIOMETRIC -> {
                                            val activity = context.findActivity()
                                            val outcome = activity?.let {
                                                Biometrics.authenticate(it, container.biometricEnrollCipher(), title, subtitle, cancel)
                                            }
                                            if (outcome is Biometrics.Outcome.Success) handle(container.enableBiometric(pin, outcome.cipher))
                                            else if (outcome is Biometrics.Outcome.Error && !outcome.cancelled) message = outcome.message
                                            pin.fill('0')
                                            if (message == null) close()
                                        }
                                        else -> current = pin
                                    }
                                } else {
                                    pin.fill('0')
                                    handle(r)
                                }
                            }
                        })
                    }
                    else -> NewPinFlow(onDone = { newPin ->
                        scope.launch {
                            if (mode == PinMode.SET) {
                                container.setFirstPin(newPin)
                            } else {
                                handle(container.changePin(current!!, newPin))
                            }
                            newPin.fill('0')
                            close()
                        }
                    })
                }
                TextButton(onClick = ::close) { Text(stringResource(R.string.action_cancel)) }
            }
        }
    }
}

// ------------------------------------------------------------------------------------ access log

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SecurityLogScreen(container: AppContainer, onBack: () -> Unit) {
    val events by container.securityLog.recent().collectAsStateWithLifecycle(initialValue = emptyList())
    val scope = rememberCoroutineScope()
    var confirm by remember { mutableStateOf(false) }
    val locale = currentLocale()
    val format = remember(locale) { DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.MEDIUM, locale) }
    Scaffold(
        containerColor = Color.Transparent,
        topBar = {
            TopAppBar(
                colors = TopAppBarDefaults.topAppBarColors(containerColor = Color.Transparent),
                title = { Text(stringResource(R.string.settings_access_log)) },
                navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, stringResource(R.string.action_back)) } },
                actions = {
                    if (events.isNotEmpty()) TextButton(onClick = { confirm = true }) { Text(stringResource(R.string.log_clear)) }
                },
            )
        },
    ) { padding ->
        if (events.isEmpty()) {
            Box(Modifier.padding(padding).fillMaxSize(), contentAlignment = Alignment.Center) {
                Text(stringResource(R.string.log_empty), color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        } else {
            LazyColumn(
                Modifier.padding(padding).fillMaxSize(),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 20.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                items(events, key = { it.id }) { e ->
                    Column(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
                        Text(eventLabel(e.type), style = MaterialTheme.typography.bodyLarge)
                        Text(
                            format.format(Date(e.timestamp)) + if (e.detail.isNotBlank()) " · ${e.detail}" else "",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
    }
    if (confirm) {
        ConfirmDialog(
            title = stringResource(R.string.log_clear),
            text = stringResource(R.string.settings_access_log_hint),
            confirmLabel = stringResource(R.string.action_delete),
            destructive = true,
            onConfirm = { scope.launch { container.securityLog.clear() } },
            onDismiss = { confirm = false },
        )
    }
}

@Composable
private fun eventLabel(type: String): String {
    val t = runCatching { SecurityEventType.valueOf(type) }.getOrNull() ?: return type
    return stringResource(
        when (t) {
            SecurityEventType.UNLOCK_PIN -> R.string.event_UNLOCK_PIN
            SecurityEventType.UNLOCK_BIOMETRIC -> R.string.event_UNLOCK_BIOMETRIC
            SecurityEventType.UNLOCK_FAILED -> R.string.event_UNLOCK_FAILED
            SecurityEventType.LOCKOUT -> R.string.event_LOCKOUT
            SecurityEventType.PIN_SET -> R.string.event_PIN_SET
            SecurityEventType.PIN_CHANGED -> R.string.event_PIN_CHANGED
            SecurityEventType.PIN_REMOVED -> R.string.event_PIN_REMOVED
            SecurityEventType.BIOMETRIC_ENABLED -> R.string.event_BIOMETRIC_ENABLED
            SecurityEventType.BIOMETRIC_DISABLED -> R.string.event_BIOMETRIC_DISABLED
            SecurityEventType.BIOMETRIC_INVALIDATED -> R.string.event_BIOMETRIC_INVALIDATED
            SecurityEventType.DATA_EXPORTED -> R.string.event_DATA_EXPORTED
            SecurityEventType.CONVERSATIONS_DELETED -> R.string.event_CONVERSATIONS_DELETED
            SecurityEventType.ALL_DATA_DELETED -> R.string.event_ALL_DATA_DELETED
            SecurityEventType.MODEL_IMPORTED -> R.string.event_MODEL_IMPORTED
            SecurityEventType.MODEL_ACTIVATED -> R.string.event_MODEL_ACTIVATED
            SecurityEventType.MODEL_ROLLED_BACK -> R.string.event_MODEL_ROLLED_BACK
            SecurityEventType.MODEL_DELETED -> R.string.event_MODEL_DELETED
            SecurityEventType.MODEL_DOWNLOADED -> R.string.event_MODEL_DOWNLOADED
        },
    )
}
