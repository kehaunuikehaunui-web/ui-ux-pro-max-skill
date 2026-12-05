package com.khn.ai.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.background
import com.khn.ai.AppContainer
import com.khn.ai.KhnApplication
import com.khn.ai.R
import com.khn.ai.core.common.DeviceTier
import com.khn.ai.core.common.Formatters
import com.khn.ai.designsystem.KhnColors
import com.khn.ai.designsystem.KhnIcons
import com.khn.ai.designsystem.StatusPill
import com.khn.ai.engine.EngineState
import com.khn.ai.engine.model.CompatibilityIssue
import com.khn.ai.engine.model.SupportedArchitectures
import com.khn.ai.engine.model.Verdict
import com.khn.ai.security.PinKdf
import kotlinx.coroutines.delay
import java.util.Locale

@Composable
fun rememberContainer(): AppContainer {
    val context = LocalContext.current
    return remember { (context.applicationContext as KhnApplication).container }
}

@Composable
fun currentLocale(): Locale = LocalConfiguration.current.locales[0] ?: Locale.getDefault()

@Composable
fun formatBytes(bytes: Long): String = Formatters.bytes(bytes, currentLocale())

@Composable
fun tierLabel(tier: DeviceTier): String = stringResource(
    when (tier) {
        DeviceTier.MODEST -> R.string.tier_modest
        DeviceTier.INTERMEDIATE -> R.string.tier_intermediate
        DeviceTier.POWERFUL -> R.string.tier_powerful
    },
)

@Composable
fun EngineStatusPill(state: EngineState, modifier: Modifier = Modifier) {
    when (state) {
        is EngineState.Ready -> StatusPill(stringResource(R.string.engine_ready), KhnColors.ok, modifier)
        is EngineState.Generating -> StatusPill(stringResource(R.string.engine_generating), MaterialTheme.colorScheme.primary, modifier)
        is EngineState.Loading -> StatusPill(stringResource(R.string.engine_loading), KhnColors.warn, modifier)
        is EngineState.Failed -> StatusPill(stringResource(R.string.engine_failed, state.message), KhnColors.danger, modifier)
        EngineState.Idle -> StatusPill(stringResource(R.string.engine_idle), KhnColors.idle, modifier)
    }
}

@Composable
fun verdictLabel(verdict: Verdict): String = stringResource(
    when (verdict) {
        Verdict.COMPATIBLE -> R.string.verdict_compatible
        Verdict.RISKY -> R.string.verdict_risky
        Verdict.INCOMPATIBLE -> R.string.verdict_incompatible
    },
)

@Composable
fun issueText(issue: CompatibilityIssue): String = when (issue) {
    CompatibilityIssue.NotGguf -> stringResource(R.string.issue_not_gguf)
    CompatibilityIssue.Arm64Required -> stringResource(R.string.issue_arm64)
    is CompatibilityIssue.UnknownArchitecture ->
        stringResource(R.string.issue_unknown_arch, issue.architecture, SupportedArchitectures.LLAMA_CPP_TAG)
    is CompatibilityIssue.NotAChatModel -> stringResource(R.string.issue_not_chat, issue.architecture)
    is CompatibilityIssue.NotEnoughMemory -> stringResource(R.string.issue_memory, formatBytes(issue.requiredBytes), formatBytes(issue.budgetBytes))
    is CompatibilityIssue.TightMemory -> stringResource(R.string.issue_tight_memory, formatBytes(issue.requiredBytes), formatBytes(issue.budgetBytes))
    is CompatibilityIssue.NotEnoughStorage -> stringResource(R.string.issue_storage, formatBytes(issue.requiredBytes), formatBytes(issue.freeBytes))
    is CompatibilityIssue.SlowOnThisDevice -> stringResource(R.string.issue_slow, issue.parameterLabel)
    CompatibilityIssue.NoChatTemplate -> stringResource(R.string.issue_no_template)
}

@Composable
fun durationText(ms: Long): String {
    val s = ((ms + 999) / 1000).toInt()
    return if (s < 60) stringResource(R.string.duration_seconds, s) else stringResource(R.string.duration_minutes, (s + 59) / 60)
}

@Composable
fun ConfirmDialog(
    title: String,
    text: String,
    confirmLabel: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
    destructive: Boolean = false,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = { Text(text) },
        confirmButton = {
            TextButton(onClick = { onConfirm(); onDismiss() }) {
                Text(confirmLabel, color = if (destructive) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.action_cancel)) } },
    )
}

// ---------------------------------------------------------------------------------------- PIN pad

/** Dots + numeric keypad. Digits are kept in a CharArray-friendly string only while typing. */
@Composable
fun PinPad(
    value: String,
    onValueChange: (String) -> Unit,
    onSubmit: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    extraKey: (@Composable () -> Unit)? = null,
) {
    val progress = stringResource(R.string.cd_pin_progress, value.length)
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(18.dp)) {
        Row(
            Modifier
                .height(18.dp)
                .semantics { contentDescription = progress; liveRegion = LiveRegionMode.Polite },
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            val shown = maxOf(4, value.length)
            repeat(shown) { i ->
                val filled = i < value.length
                Box(
                    Modifier
                        .size(14.dp)
                        .clip(CircleShape)
                        .background(if (filled) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant),
                )
            }
        }
        val rows = listOf(listOf("1", "2", "3"), listOf("4", "5", "6"), listOf("7", "8", "9"))
        rows.forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                row.forEach { d -> PinKey(d, enabled) { if (value.length < 12) onValueChange(value + d) } }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(20.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(72.dp), contentAlignment = Alignment.Center) {
                if (extraKey != null) extraKey() else {
                    IconButton(onClick = { if (value.isNotEmpty()) onValueChange(value.dropLast(1)) }, enabled = enabled) {
                        Icon(KhnIcons.Backspace, contentDescription = stringResource(R.string.cd_delete_digit))
                    }
                }
            }
            PinKey("0", enabled) { if (value.length < 12) onValueChange(value + "0") }
            Box(Modifier.size(72.dp), contentAlignment = Alignment.Center) {
                FilledTonalButton(
                    onClick = onSubmit,
                    enabled = enabled && value.length >= 4,
                    modifier = Modifier.size(64.dp),
                    shape = CircleShape,
                    contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp),
                ) {
                    Icon(Icons.Filled.Check, contentDescription = stringResource(R.string.action_confirm))
                }
            }
        }
        if (extraKey != null) {
            TextButton(onClick = { if (value.isNotEmpty()) onValueChange(value.dropLast(1)) }, enabled = enabled && value.isNotEmpty()) {
                Icon(KhnIcons.Backspace, contentDescription = null)
                Spacer(Modifier.width(8.dp))
                Text(stringResource(R.string.cd_delete_digit))
            }
        }
    }
}

@Composable
private fun PinKey(digit: String, enabled: Boolean, onClick: () -> Unit) {
    FilledTonalButton(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.size(72.dp),
        shape = CircleShape,
        contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp),
    ) {
        Text(digit, style = MaterialTheme.typography.headlineSmall)
    }
}

/**
 * Two-step "new PIN" entry (choose + confirm). [onDone] receives the PIN; the dialog clears its
 * state afterwards.
 */
@Composable
fun NewPinFlow(onDone: (CharArray) -> Unit, modifier: Modifier = Modifier) {
    var first by rememberSaveable { mutableStateOf<String?>(null) }
    var value by rememberSaveable { mutableStateOf("") }
    var error by remember { mutableStateOf<Int?>(null) }
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(
            stringResource(if (first == null) R.string.pin_new else R.string.pin_confirm),
            style = MaterialTheme.typography.titleMedium,
            textAlign = TextAlign.Center,
        )
        Text(
            error?.let { stringResource(it) } ?: stringResource(R.string.pin_invalid),
            color = if (error != null) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
            style = MaterialTheme.typography.bodySmall,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
        PinPad(value = value, onValueChange = { value = it; error = null }, onSubmit = {
            val f = first
            when {
                !PinKdf.isValidPin(value.toCharArray()) -> error = R.string.pin_invalid
                f == null -> { first = value; value = "" }
                f != value -> { first = null; value = ""; error = R.string.pin_mismatch }
                else -> {
                    val pin = value.toCharArray()
                    first = null
                    value = ""
                    onDone(pin)
                }
            }
        })
    }
}

/** Shows a short-lived countdown text for a lockout. */
@Composable
fun LockoutCountdown(remainingMs: Long, onFinished: () -> Unit) {
    var left by remember(remainingMs) { mutableStateOf(remainingMs) }
    LaunchedEffect(remainingMs) {
        while (left > 0) {
            delay(1000)
            left -= 1000
        }
        onFinished()
    }
    Text(
        stringResource(R.string.pin_locked_out, durationText(left.coerceAtLeast(0))),
        color = MaterialTheme.colorScheme.error,
        textAlign = TextAlign.Center,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp),
    )
}
