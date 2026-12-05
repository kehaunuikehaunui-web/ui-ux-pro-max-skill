package com.khn.ai.data.settings

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.floatPreferencesKey
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.khn.ai.engine.model.ModelRuntimeConfig
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.serialization.json.Json

enum class ThemeMode { SYSTEM, LIGHT, DARK }

enum class MotionLevel { FULL, REDUCED, OFF }

/** Appearance and behaviour preferences. Nothing secret is stored here (no PIN, no keys, no messages). */
data class AppSettings(
    val themeMode: ThemeMode = ThemeMode.DARK,
    val accentIndex: Int = 0,
    val dynamicColor: Boolean = false,
    val textScale: Float = 1f,
    val motion: MotionLevel = MotionLevel.FULL,
    val onboardingDone: Boolean = false,
    val internetAllowed: Boolean = false,
    val runtime: ModelRuntimeConfig = ModelRuntimeConfig(),
    val runtimeCustomized: Boolean = false,
)

private val Context.dataStore: DataStore<Preferences> by preferencesDataStore(name = "settings")

class SettingsRepository(context: Context) {
    private val store = context.applicationContext.dataStore
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    val settings: Flow<AppSettings> = store.data.map { p ->
        readFrom(p).let { it.copy(textScale = it.textScale.coerceIn(MIN_TEXT_SCALE, MAX_TEXT_SCALE), runtime = it.runtime.sanitized()) }
    }

    suspend fun current(): AppSettings = settings.first()

    suspend fun update(transform: (AppSettings) -> AppSettings) {
        store.edit { p ->
            val old = readFrom(p)
            val new = transform(old)
            p[THEME] = new.themeMode.name
            p[ACCENT] = new.accentIndex
            p[DYNAMIC] = new.dynamicColor
            p[TEXT_SCALE] = new.textScale.coerceIn(MIN_TEXT_SCALE, MAX_TEXT_SCALE)
            p[MOTION] = new.motion.name
            p[ONBOARDING] = new.onboardingDone
            p[INTERNET] = new.internetAllowed
            if (new.runtimeCustomized || new.runtime != old.runtime) {
                p[RUNTIME] = json.encodeToString(ModelRuntimeConfig.serializer(), new.runtime.sanitized())
            }
        }
    }

    /** Erases every preference ("delete all data"). */
    suspend fun clear() {
        store.edit { it.clear() }
    }

    private fun readFrom(p: Preferences) = AppSettings(
        themeMode = p[THEME]?.let { runCatching { ThemeMode.valueOf(it) }.getOrNull() } ?: ThemeMode.DARK,
        accentIndex = p[ACCENT] ?: 0,
        dynamicColor = p[DYNAMIC] ?: false,
        textScale = p[TEXT_SCALE] ?: 1f,
        motion = p[MOTION]?.let { runCatching { MotionLevel.valueOf(it) }.getOrNull() } ?: MotionLevel.FULL,
        onboardingDone = p[ONBOARDING] ?: false,
        internetAllowed = p[INTERNET] ?: false,
        runtime = p[RUNTIME]?.let { runCatching { json.decodeFromString<ModelRuntimeConfig>(it) }.getOrNull() }
            ?: ModelRuntimeConfig(),
        runtimeCustomized = p[RUNTIME] != null,
    )

    companion object {
        const val MIN_TEXT_SCALE = 0.85f
        const val MAX_TEXT_SCALE = 1.6f
        private val THEME = stringPreferencesKey("theme")
        private val ACCENT = intPreferencesKey("accent")
        private val DYNAMIC = booleanPreferencesKey("dynamic_color")
        private val TEXT_SCALE = floatPreferencesKey("text_scale")
        private val MOTION = stringPreferencesKey("motion")
        private val ONBOARDING = booleanPreferencesKey("onboarding_done")
        private val INTERNET = booleanPreferencesKey("internet_allowed")
        private val RUNTIME = stringPreferencesKey("runtime_config")
    }
}
