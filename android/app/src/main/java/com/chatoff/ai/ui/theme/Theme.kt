package com.chatoff.ai.ui.theme

import android.app.Activity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat
import com.chatoff.ai.domain.model.TextScaleOption
import com.chatoff.ai.domain.model.ThemeMode

val LocalChatoffDarkTheme = staticCompositionLocalOf { false }

private val LightColorScheme = lightColorScheme(
    primary = EmeraldPrimary,
    onPrimary = Color.White,
    primaryContainer = SoftMintSurfaceVariant,
    onPrimaryContainer = EmeraldPrimaryDark,
    background = MintCanvasLight,
    onBackground = DarkNavyText,
    surface = PureWhiteSurface,
    onSurface = DarkNavyText,
    surfaceVariant = SoftMintSurfaceVariant,
    onSurfaceVariant = MutedSlateText,
    outline = HairlineLight,
    error = ErrorCrimson
)

private val DarkColorScheme = darkColorScheme(
    primary = EmeraldDarkAccent,
    onPrimary = Color(0xFF042F21),
    primaryContainer = Color(0xFF10372B),
    onPrimaryContainer = Color(0xFFA7F3D0),
    background = DeepCanvasDark,
    onBackground = CrispLightText,
    surface = ElevatedSurfaceDark,
    onSurface = CrispLightText,
    surfaceVariant = SurfaceVariantDark,
    onSurfaceVariant = MutedLightText,
    outline = HairlineDark,
    error = ErrorCrimsonDark
)

@Composable
fun ChatoffTheme(
    themeMode: ThemeMode,
    textScale: TextScaleOption,
    content: @Composable () -> Unit
) {
    val useDarkTheme = when (themeMode) {
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
    }

    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as? Activity)?.window
            if (window != null) {
                val controller = WindowCompat.getInsetsController(window, view)
                controller.isAppearanceLightStatusBars = !useDarkTheme
                controller.isAppearanceLightNavigationBars = !useDarkTheme
            }
        }
    }

    val educationalTypography = remember(textScale.multiplier) {
        chatoffEducationalTypography(textScale.multiplier)
    }

    CompositionLocalProvider(
        LocalChatoffDarkTheme provides useDarkTheme,
        LocalEducationalTypography provides educationalTypography
    ) {
        MaterialTheme(
            colorScheme = if (useDarkTheme) DarkColorScheme else LightColorScheme,
            typography = chatoffTypography(textScale.multiplier),
            content = content
        )
    }
}
