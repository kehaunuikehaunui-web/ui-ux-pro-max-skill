package com.khn.ai.ui

import android.content.Context
import android.content.ContextWrapper
import androidx.appcompat.app.AppCompatDelegate
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.os.LocaleListCompat
import androidx.fragment.app.FragmentActivity
import com.khn.ai.AppContainer
import com.khn.ai.R
import com.khn.ai.core.common.DeviceProfile
import com.khn.ai.data.model.ModelManager
import com.khn.ai.designsystem.KhnCard
import com.khn.ai.designsystem.KhnIcons
import com.khn.ai.designsystem.KhnLogo
import com.khn.ai.designsystem.LocalKhnMotion
import com.khn.ai.engine.catalog.ModelCatalog
import com.khn.ai.engine.model.Verdict
import com.khn.ai.security.Biometrics
import com.khn.ai.security.PinResult
import kotlinx.coroutines.launch

fun Context.findActivity(): FragmentActivity? {
    var c: Context? = this
    while (c is ContextWrapper) {
        if (c is FragmentActivity) return c
        c = c.baseContext
    }
    return null
}

/** Language choice shared by onboarding and settings: "" follows the device. */
@Composable
fun LanguageChips() {
    val current = AppCompatDelegate.getApplicationLocales().toLanguageTags().substringBefore('-')
    val options = listOf("" to stringResource(R.string.language_system), "fr" to "Français", "en" to "English", "es" to "Español")
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally)) {
        options.forEach { (tag, label) ->
            FilterChip(
                selected = current == tag,
                onClick = {
                    AppCompatDelegate.setApplicationLocales(
                        if (tag.isEmpty()) LocaleListCompat.getEmptyLocaleList() else LocaleListCompat.forLanguageTags(tag),
                    )
                },
                label = { Text(label, maxLines = 1) },
            )
        }
    }
}

@Composable
fun OnboardingScreen(container: AppContainer, resume: Boolean) {
    val scope = rememberCoroutineScope()
    val pinEnabled by container.pinEnabled.collectAsState()
    var step by rememberSaveable { mutableStateOf(if (resume) (if (pinEnabled) 3 else 2) else 0) }
    var busy by remember { mutableStateOf(false) }
    val motion = LocalKhnMotion.current

    fun finish(openModels: Boolean) {
        scope.launch {
            if (openModels) container.pendingRoute.value = "models"
            container.settings.update { it.copy(onboardingDone = true) }
        }
    }

    Column(
        Modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp, vertical = 16.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Spacer(Modifier.height(12.dp))
        KhnLogo(size = if (step == 0) 120.dp else 64.dp, contentDescription = stringResource(R.string.cd_logo))
        AnimatedContent(
            targetState = step,
            transitionSpec = { fadeIn(tween(motion.duration(300))) togetherWith fadeOut(tween(motion.duration(200))) },
            label = "onboarding",
        ) { s ->
            Column(
                Modifier.widthIn(max = 560.dp).fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                when (s) {
                    0 -> {
                        Text(stringResource(R.string.onb_welcome_title), style = MaterialTheme.typography.headlineMedium, textAlign = TextAlign.Center)
                        Text(stringResource(R.string.onb_welcome_body), textAlign = TextAlign.Center, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(stringResource(R.string.onb_language), style = MaterialTheme.typography.titleSmall)
                        LanguageChips()
                        Button(onClick = { step = 1 }, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.action_continue)) }
                    }
                    1 -> {
                        Text(stringResource(R.string.onb_privacy_title), style = MaterialTheme.typography.headlineSmall, textAlign = TextAlign.Center)
                        KhnCard {
                            listOf(R.string.onb_privacy_1, R.string.onb_privacy_2, R.string.onb_privacy_3, R.string.onb_privacy_4).forEach {
                                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                    Icon(KhnIcons.Shield, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(20.dp))
                                    Text(stringResource(it), style = MaterialTheme.typography.bodyMedium)
                                }
                            }
                        }
                        Button(
                            onClick = {
                                busy = true
                                scope.launch {
                                    container.setUpVault()
                                    busy = false
                                    step = 2
                                }
                            },
                            enabled = !busy,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            if (busy) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp) else Text(stringResource(R.string.action_continue))
                        }
                    }
                    2 -> {
                        Text(stringResource(R.string.onb_pin_title), style = MaterialTheme.typography.headlineSmall, textAlign = TextAlign.Center)
                        Text(stringResource(R.string.onb_pin_body), textAlign = TextAlign.Center, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        NewPinFlow(onDone = { pin ->
                            scope.launch {
                                container.setFirstPin(pin)
                                pin.fill('0')
                                step = 3
                            }
                        })
                        TextButton(onClick = { step = 3 }) { Text(stringResource(R.string.action_later)) }
                    }
                    else -> ModelStep(container, onFinish = ::finish)
                }
            }
        }
    }
}

@Composable
private fun ModelStep(container: AppContainer, onFinish: (Boolean) -> Unit) {
    val scope = rememberCoroutineScope()
    val device = remember { container.models.device() }
    val bundled = remember { container.models.hasBundledModel() }
    var progress by remember { mutableStateOf<ModelManager.Progress?>(null) }
    var activating by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<String?>(null) }
    var done by remember { mutableStateOf(false) }

    Text(stringResource(R.string.onb_model_title), style = MaterialTheme.typography.headlineSmall)
    DeviceLine(device)
    val default = ModelCatalog.DEFAULT
    if (bundled) {
        Text(
            stringResource(R.string.onb_model_bundled, default.displayName, formatBytes(default.sizeBytes)),
            textAlign = TextAlign.Center,
        )
        when {
            done -> Button(onClick = { onFinish(false) }, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.onb_done)) }
            activating || progress != null -> InstallProgress(progress, activating)
            else -> Button(
                onClick = {
                    failure = null
                    scope.launch {
                        runCatching {
                            val candidate = container.models.stageBundled { progress = it } ?: error("no bundled model")
                            progress = null
                            activating = true
                            if (candidate.report.verdict == Verdict.INCOMPATIBLE) {
                                container.models.discard(candidate)
                                error("incompatible")
                            }
                            container.models.installAndActivate(candidate).getOrThrow()
                        }.onSuccess { done = true }
                            .onFailure { failure = it.message ?: it.javaClass.simpleName }
                        progress = null
                        activating = false
                    }
                },
                modifier = Modifier.fillMaxWidth(),
            ) { Text(stringResource(R.string.onb_install_bundled)) }
        }
    } else {
        Text(stringResource(R.string.onb_model_none), textAlign = TextAlign.Center)
        Button(onClick = { onFinish(true) }, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.onb_open_models)) }
    }
    failure?.let {
        Text(stringResource(R.string.models_operation_failed, it), color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center)
    }
    if (!done && !activating && progress == null) {
        TextButton(onClick = { onFinish(false) }) { Text(stringResource(R.string.action_later)) }
    }
}

@Composable
fun DeviceLine(device: DeviceProfile) {
    Text(
        stringResource(R.string.onb_device, device.model, formatBytes(device.totalRamBytes), tierLabel(device.tier)),
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        textAlign = TextAlign.Center,
    )
}

@Composable
fun InstallProgress(progress: ModelManager.Progress?, activating: Boolean) {
    Column(
        Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        when {
            activating -> {
                Text(stringResource(R.string.models_activating))
                LinearProgressIndicator(Modifier.fillMaxWidth())
            }
            progress is ModelManager.Progress.Copying || progress is ModelManager.Progress.Downloading -> {
                val (done, total) = when (progress) {
                    is ModelManager.Progress.Copying -> progress.done to progress.total
                    is ModelManager.Progress.Downloading -> progress.done to progress.total
                    else -> 0L to 0L
                }
                val label = if (progress is ModelManager.Progress.Copying) R.string.models_copying else R.string.models_downloading
                Text(stringResource(label, formatBytes(done), if (total > 0) formatBytes(total) else "?"))
                if (total > 0) {
                    LinearProgressIndicator(progress = { (done.toFloat() / total).coerceIn(0f, 1f) }, modifier = Modifier.fillMaxWidth())
                } else {
                    LinearProgressIndicator(Modifier.fillMaxWidth())
                }
            }
            else -> {
                Text(stringResource(R.string.models_verifying))
                LinearProgressIndicator(Modifier.fillMaxWidth())
            }
        }
    }
}

// ------------------------------------------------------------------------------------- lock screen

@Composable
fun LockScreen(container: AppContainer) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val biometricEnabled by container.biometricEnabled.collectAsState()
    var pin by remember { mutableStateOf("") }
    var message by remember { mutableStateOf<String?>(null) }
    var lockoutMs by remember { mutableStateOf(container.lock.remainingLockoutMs()) }
    var busy by remember { mutableStateOf(false) }
    val wrongSimple = stringResource(R.string.pin_wrong_simple)
    val invalidated = stringResource(R.string.biometric_invalidated)
    val promptTitle = stringResource(R.string.biometric_prompt_title)
    val promptSubtitle = stringResource(R.string.biometric_prompt_subtitle)
    val cancel = stringResource(R.string.action_cancel)
    val wrongTemplate = stringResource(R.string.pin_wrong)

    fun biometric() {
        val activity = context.findActivity() ?: return
        val cipher = container.biometricUnlockCipher()
        if (cipher == null) {
            message = invalidated
            return
        }
        scope.launch {
            when (val r = Biometrics.authenticate(activity, cipher, promptTitle, promptSubtitle, cancel)) {
                is Biometrics.Outcome.Success -> if (!container.unlockWithBiometric(r.cipher)) message = invalidated
                is Biometrics.Outcome.Error -> if (!r.cancelled) message = r.message
            }
        }
    }

    LaunchedEffect(Unit) {
        if (biometricEnabled && lockoutMs == 0L) biometric()
    }

    Column(
        Modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
    ) {
        KhnLogo(size = 72.dp, contentDescription = stringResource(R.string.cd_logo))
        Text(stringResource(R.string.lock_title), style = MaterialTheme.typography.headlineSmall)
        Text(stringResource(R.string.pin_enter), color = MaterialTheme.colorScheme.onSurfaceVariant)
        if (lockoutMs > 0) {
            LockoutCountdown(lockoutMs) { lockoutMs = 0 }
        } else {
            message?.let {
                Text(it, color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive })
            }
        }
        PinPad(
            value = pin,
            onValueChange = { pin = it },
            enabled = !busy && lockoutMs == 0L,
            onSubmit = {
                busy = true
                val chars = pin.toCharArray()
                pin = ""
                scope.launch {
                    when (val r = container.unlockWithPin(chars)) {
                        is PinResult.Success -> message = null
                        is PinResult.Wrong -> {
                            message = if (r.attemptsBeforeDelay > 0) String.format(wrongTemplate, r.attemptsBeforeDelay) else wrongSimple
                            if (r.delayMs > 0) lockoutMs = r.delayMs
                        }
                        is PinResult.LockedOut -> lockoutMs = r.remainingMs
                    }
                    chars.fill('0')
                    busy = false
                }
            },
            extraKey = if (biometricEnabled) {
                {
                    IconButton(onClick = { biometric() }, enabled = lockoutMs == 0L) {
                        Icon(KhnIcons.Fingerprint, contentDescription = stringResource(R.string.lock_biometric), modifier = Modifier.size(36.dp))
                    }
                }
            } else null,
        )
    }
}
