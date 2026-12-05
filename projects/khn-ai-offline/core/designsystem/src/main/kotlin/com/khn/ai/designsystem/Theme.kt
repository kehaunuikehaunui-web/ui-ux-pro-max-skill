package com.khn.ai.designsystem

import android.os.Build
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Accent presets selectable in the settings (index stored in preferences). */
@Immutable
data class KhnAccent(val key: String, val dark: Color, val light: Color, val secondDark: Color, val secondLight: Color)

object KhnAccents {
    val all = listOf(
        KhnAccent("cyan", Color(0xFF22D3EE), Color(0xFF0E7490), Color(0xFF818CF8), Color(0xFF4F46E5)),
        KhnAccent("violet", Color(0xFFA78BFA), Color(0xFF6D28D9), Color(0xFF22D3EE), Color(0xFF0E7490)),
        KhnAccent("emerald", Color(0xFF34D399), Color(0xFF047857), Color(0xFF38BDF8), Color(0xFF0369A1)),
        KhnAccent("amber", Color(0xFFFBBF24), Color(0xFFB45309), Color(0xFFF472B6), Color(0xFFBE185D)),
        KhnAccent("rose", Color(0xFFFB7185), Color(0xFFBE123C), Color(0xFFA78BFA), Color(0xFF6D28D9)),
    )

    fun get(index: Int) = all[index.coerceIn(0, all.lastIndex)]
}

/** Animation preferences: [enabled] false removes non-essential motion, [scale] shortens durations. */
@Immutable
data class KhnMotion(val enabled: Boolean = true, val scale: Float = 1f) {
    fun duration(ms: Int): Int = if (!enabled) 0 else (ms * scale).toInt()
}

val LocalKhnMotion = staticCompositionLocalOf { KhnMotion() }

/** Second accent colour (gradients of the logo and highlights). */
val LocalKhnSecondAccent = staticCompositionLocalOf { Color(0xFF818CF8) }

private fun darkScheme(accent: KhnAccent): ColorScheme = darkColorScheme(
    primary = accent.dark,
    onPrimary = Color(0xFF04111A),
    primaryContainer = accent.dark.copy(alpha = 0.18f).compositeOver(Color(0xFF0D1424)),
    onPrimaryContainer = Color(0xFFE6F6FF),
    secondary = accent.secondDark,
    onSecondary = Color(0xFF0B1020),
    secondaryContainer = Color(0xFF1B2540),
    onSecondaryContainer = Color(0xFFDCE3F5),
    tertiary = Color(0xFF94A3B8),
    background = Color(0xFF070B14),
    onBackground = Color(0xFFE5EAF3),
    surface = Color(0xFF0B1220),
    onSurface = Color(0xFFE5EAF3),
    surfaceVariant = Color(0xFF162036),
    onSurfaceVariant = Color(0xFF9FB0C8),
    surfaceContainerLowest = Color(0xFF060A12),
    surfaceContainerLow = Color(0xFF0D1526),
    surfaceContainer = Color(0xFF111A2E),
    surfaceContainerHigh = Color(0xFF162036),
    surfaceContainerHighest = Color(0xFF1C2842),
    outline = Color(0xFF33415C),
    outlineVariant = Color(0xFF223049),
    error = Color(0xFFF87171),
    onError = Color(0xFF2A0707),
    errorContainer = Color(0xFF3B1218),
    onErrorContainer = Color(0xFFFFDADA),
)

private fun lightScheme(accent: KhnAccent): ColorScheme = lightColorScheme(
    primary = accent.light,
    onPrimary = Color.White,
    primaryContainer = accent.light.copy(alpha = 0.12f).compositeOver(Color.White),
    onPrimaryContainer = Color(0xFF07202B),
    secondary = accent.secondLight,
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFE6EAF8),
    onSecondaryContainer = Color(0xFF151B33),
    tertiary = Color(0xFF475569),
    background = Color(0xFFF5F7FB),
    onBackground = Color(0xFF0F172A),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF0F172A),
    surfaceVariant = Color(0xFFE8EDF5),
    onSurfaceVariant = Color(0xFF475569),
    surfaceContainerLowest = Color.White,
    surfaceContainerLow = Color(0xFFF8FAFD),
    surfaceContainer = Color(0xFFF1F4F9),
    surfaceContainerHigh = Color(0xFFEAEFF6),
    surfaceContainerHighest = Color(0xFFE2E8F1),
    outline = Color(0xFF94A3B8),
    outlineVariant = Color(0xFFCBD5E1),
    error = Color(0xFFB91C1C),
    onError = Color.White,
    errorContainer = Color(0xFFFDE2E2),
    onErrorContainer = Color(0xFF450A0A),
)

private fun Color.compositeOver(background: Color): Color {
    val a = alpha
    return Color(
        red = red * a + background.red * (1 - a),
        green = green * a + background.green * (1 - a),
        blue = blue * a + background.blue * (1 - a),
        alpha = 1f,
    )
}

private val KhnTypography = Typography().let { t ->
    t.copy(
        displaySmall = t.displaySmall.copy(fontWeight = FontWeight.SemiBold, letterSpacing = (-0.5).sp),
        headlineMedium = t.headlineMedium.copy(fontWeight = FontWeight.SemiBold, letterSpacing = (-0.25).sp),
        headlineSmall = t.headlineSmall.copy(fontWeight = FontWeight.SemiBold),
        titleLarge = t.titleLarge.copy(fontWeight = FontWeight.SemiBold),
        titleMedium = t.titleMedium.copy(fontWeight = FontWeight.SemiBold),
        labelLarge = t.labelLarge.copy(fontWeight = FontWeight.SemiBold, letterSpacing = 0.2.sp),
        bodyLarge = t.bodyLarge.copy(lineHeight = 24.sp),
    )
}

private val KhnShapes = Shapes(
    extraSmall = RoundedCornerShape(6.dp),
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(22.dp),
    extraLarge = RoundedCornerShape(28.dp),
)

/** Monospace style for code blocks in answers. */
val CodeTextStyle = TextStyle(fontFamily = androidx.compose.ui.text.font.FontFamily.Monospace, fontSize = 13.sp, lineHeight = 19.sp)

/**
 * @param textScale multiplies the system font scale (accessibility setting of the app).
 */
@Composable
fun KhnTheme(
    dark: Boolean,
    accentIndex: Int = 0,
    dynamicColor: Boolean = false,
    textScale: Float = 1f,
    motion: KhnMotion = KhnMotion(),
    content: @Composable () -> Unit,
) {
    val accent = KhnAccents.get(accentIndex)
    val context = LocalContext.current
    val scheme = when {
        dynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ->
            if (dark) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
        dark -> darkScheme(accent)
        else -> lightScheme(accent)
    }
    val density = LocalDensity.current
    CompositionLocalProvider(
        LocalDensity provides Density(density.density, density.fontScale * textScale),
        LocalKhnMotion provides motion,
        LocalKhnSecondAccent provides if (dynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) scheme.tertiary else if (dark) accent.secondDark else accent.secondLight,
    ) {
        MaterialTheme(colorScheme = scheme, typography = KhnTypography, shapes = KhnShapes, content = content)
    }
}
