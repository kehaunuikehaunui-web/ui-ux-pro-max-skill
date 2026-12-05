package com.khn.ai

import android.graphics.Color
import android.os.Bundle
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.khn.ai.data.settings.MotionLevel
import com.khn.ai.data.settings.ThemeMode
import com.khn.ai.designsystem.KhnBackground
import com.khn.ai.designsystem.KhnLogo
import com.khn.ai.designsystem.KhnMotion
import com.khn.ai.designsystem.KhnTheme
import com.khn.ai.ui.ConfirmDialog
import com.khn.ai.ui.LockScreen
import com.khn.ai.ui.MainScaffold
import com.khn.ai.ui.OnboardingScreen
import kotlinx.coroutines.launch

class MainActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val container = (application as KhnApplication).container
        setContent {
            val settings by container.settings.settings.collectAsStateWithLifecycle(initialValue = null)
            val s = settings ?: return@setContent
            val dark = when (s.themeMode) {
                ThemeMode.SYSTEM -> isSystemInDarkTheme()
                ThemeMode.LIGHT -> false
                ThemeMode.DARK -> true
            }
            LaunchedEffect(dark) {
                val style = if (dark) SystemBarStyle.dark(Color.TRANSPARENT) else SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
                enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
            }
            val motion = when (s.motion) {
                MotionLevel.FULL -> KhnMotion(true, 1f)
                MotionLevel.REDUCED -> KhnMotion(true, 0.5f)
                MotionLevel.OFF -> KhnMotion(false, 0f)
            }
            KhnTheme(dark = dark, accentIndex = s.accentIndex, dynamicColor = s.dynamicColor, textScale = s.textScale, motion = motion) {
                KhnBackground {
                    KhnRoot(container, onboardingDone = s.onboardingDone, onRestart = ::restart)
                }
            }
        }
    }

    /** Starts a fresh activity (new ViewModels) after all data was erased. */
    fun restart() {
        val intent = packageManager.getLaunchIntentForPackage(packageName) ?: return
        finishAffinity()
        startActivity(intent)
    }
}

@Composable
private fun KhnRoot(container: AppContainer, onboardingDone: Boolean, onRestart: () -> Unit) {
    val data by container.data.collectAsStateWithLifecycle()
    val locked by container.lock.locked.collectAsStateWithLifecycle()
    val pinEnabled by container.pinEnabled.collectAsStateWithLifecycle()
    when (val d = data) {
        DataState.Loading -> Splash()
        DataState.NeedsSetup -> OnboardingScreen(container, resume = false)
        is DataState.Failed -> StartupError(container, d.message, onRestart)
        DataState.Locked -> LockScreen(container)
        DataState.Ready -> when {
            pinEnabled && locked -> LockScreen(container)
            !onboardingDone -> OnboardingScreen(container, resume = true)
            else -> MainScaffold(container, onRestart)
        }
    }
}

@Composable
private fun Splash() {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        KhnLogo(size = 96.dp, contentDescription = stringResource(R.string.cd_logo))
    }
}

@Composable
private fun StartupError(container: AppContainer, message: String, onRestart: () -> Unit) {
    val scope = rememberCoroutineScope()
    var confirm by remember { mutableStateOf(false) }
    Column(
        Modifier.fillMaxSize().safeDrawingPadding().padding(28.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        KhnLogo(size = 72.dp, animated = false)
        Text(stringResource(R.string.startup_error_title), style = MaterialTheme.typography.headlineSmall, textAlign = TextAlign.Center)
        Text(stringResource(R.string.startup_error_body, message), textAlign = TextAlign.Center)
        Button(onClick = { container.retryStart() }) { Text(stringResource(R.string.action_retry)) }
        OutlinedButton(onClick = { confirm = true }) {
            Text(stringResource(R.string.action_erase_everything), color = MaterialTheme.colorScheme.error)
        }
    }
    if (confirm) {
        ConfirmDialog(
            title = stringResource(R.string.settings_wipe),
            text = stringResource(R.string.settings_wipe_body),
            confirmLabel = stringResource(R.string.action_erase_everything),
            destructive = true,
            onConfirm = { scope.launch { container.wipeEverything(); onRestart() } },
            onDismiss = { confirm = false },
        )
    }
}
