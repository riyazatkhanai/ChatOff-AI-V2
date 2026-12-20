package com.chatoff.ai.data.local.preferences

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.chatoff.ai.BuildConfig
import com.chatoff.ai.domain.model.TextScaleOption
import com.chatoff.ai.domain.model.ThemeMode
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.dataStore: DataStore<Preferences> by preferencesDataStore(name = "chatoff_preferences")

data class UserPreferences(
    val themeMode: ThemeMode = ThemeMode.SYSTEM,
    val textScale: TextScaleOption = TextScaleOption.STANDARD,
    val backendUrl: String = BuildConfig.GEMINI_BACKEND_URL
)

class UserPreferencesRepository(private val context: Context) {

    private object Keys {
        val THEME_MODE = stringPreferencesKey("theme_mode")
        val TEXT_SCALE = stringPreferencesKey("text_scale")
        val BACKEND_URL = stringPreferencesKey("gemini_backend_url")
    }

    val preferencesFlow: Flow<UserPreferences> = context.dataStore.data.map { prefs ->
        UserPreferences(
            themeMode = prefs[Keys.THEME_MODE]?.let { runCatching { ThemeMode.valueOf(it) }.getOrNull() }
                ?: ThemeMode.SYSTEM,
            textScale = prefs[Keys.TEXT_SCALE]?.let { runCatching { TextScaleOption.valueOf(it) }.getOrNull() }
                ?: TextScaleOption.STANDARD,
            backendUrl = prefs[Keys.BACKEND_URL]
                ?.trim()
                ?.takeIf { isAllowedProductionBackendUrl(it) }
                ?: BuildConfig.GEMINI_BACKEND_URL
        )
    }

    private fun isAllowedProductionBackendUrl(url: String): Boolean {
        val lower = url.lowercase()
        if (!lower.startsWith("https://")) return false
        if (
            lower.contains("localhost") ||
            lower.contains("127.0.0.1") ||
            lower.contains("10.0.2.2") ||
            lower.contains("ais-dev-") ||
            lower.contains("ais-pre-")
        ) {
            return false
        }
        return true
    }

    suspend fun setThemeMode(mode: ThemeMode) {
        context.dataStore.edit { it[Keys.THEME_MODE] = mode.name }
    }

    suspend fun setTextScale(scale: TextScaleOption) {
        context.dataStore.edit { it[Keys.TEXT_SCALE] = scale.name }
    }

    suspend fun setBackendUrl(url: String) {
        val normalized = url.trim().trimEnd('/')
        context.dataStore.edit {
            if (normalized.isEmpty()) {
                it.remove(Keys.BACKEND_URL)
            } else {
                it[Keys.BACKEND_URL] = normalized
            }
        }
    }
}
