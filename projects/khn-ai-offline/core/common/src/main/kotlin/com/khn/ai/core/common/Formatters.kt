package com.khn.ai.core.common

import java.util.Locale
import kotlin.math.abs

object Formatters {
    /** Human readable size using binary units (what file managers show). */
    fun bytes(value: Long, locale: Locale = Locale.getDefault()): String {
        val v = abs(value.toDouble())
        val sign = if (value < 0) "-" else ""
        val units = if (locale.language == "fr") listOf("o", "Ko", "Mo", "Go", "To") else listOf("B", "KB", "MB", "GB", "TB")
        var unit = 0
        var scaled = v
        while (scaled >= 1024 && unit < units.lastIndex) {
            scaled /= 1024
            unit++
        }
        val pattern = if (unit == 0 || scaled >= 100) "%.0f" else "%.1f"
        return sign + String.format(locale, pattern, scaled) + " " + units[unit]
    }

    /** "1.9 B" / "752 M" parameters. */
    fun parameters(count: Long, locale: Locale = Locale.getDefault()): String = when {
        count >= 1_000_000_000L -> String.format(locale, "%.1f B", count / 1e9)
        count >= 1_000_000L -> String.format(locale, "%.0f M", count / 1e6)
        else -> count.toString()
    }

    fun tokensPerSecond(tokens: Int, millis: Double, locale: Locale = Locale.getDefault()): String =
        if (millis <= 0.0) "-" else String.format(locale, "%.1f tok/s", tokens * 1000.0 / millis)
}
