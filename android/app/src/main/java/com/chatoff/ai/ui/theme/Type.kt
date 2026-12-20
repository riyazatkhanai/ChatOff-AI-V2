package com.chatoff.ai.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

/**
 * Centralized Phase 10 educational response typography hierarchy for CHATOFF AI.
 *
 * All sizes scale proportionally with the user's Reading Text Size setting
 * (`TextScaleOption`: Small 0.9x, Standard 1.0x, Large 1.15x):
 * - H1: 27sp bold (topic title)
 * - H2: 22sp bold (major section)
 * - H3: 19sp semibold (subsection)
 * - H4: 17sp semibold (minor heading)
 * - Paragraph: 16sp normal with 27sp line-height (~1.69x LTR) and 30sp (~1.88x RTL)
 */
@Immutable
data class EducationalTypography(
    val h1: TextStyle,
    val h2: TextStyle,
    val h3: TextStyle,
    val h4: TextStyle,
    val paragraph: TextStyle,
    val paragraphRtl: TextStyle,
    val calloutLabel: TextStyle,
    val calloutBody: TextStyle,
    val tableHeader: TextStyle,
    val tableCell: TextStyle,
    val code: TextStyle,
    val scale: Float
)

fun chatoffEducationalTypography(scale: Float = 1.0f): EducationalTypography = EducationalTypography(
    h1 = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = (27f * scale).sp,
        lineHeight = (34f * scale).sp,
        letterSpacing = (-0.35f).sp
    ),
    h2 = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = (22f * scale).sp,
        lineHeight = (29f * scale).sp,
        letterSpacing = (-0.2f).sp
    ),
    h3 = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = (19f * scale).sp,
        lineHeight = (26f * scale).sp,
        letterSpacing = (-0.1f).sp
    ),
    h4 = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = (17f * scale).sp,
        lineHeight = (24f * scale).sp,
        letterSpacing = 0.sp
    ),
    paragraph = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = (16f * scale).sp,
        lineHeight = (27f * scale).sp,
        letterSpacing = 0.sp
    ),
    paragraphRtl = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = (16f * scale).sp,
        lineHeight = (30f * scale).sp,
        letterSpacing = 0.sp
    ),
    calloutLabel = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = (12.5f * scale).sp,
        lineHeight = (17f * scale).sp,
        letterSpacing = 0.25f.sp
    ),
    calloutBody = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = (15.5f * scale).sp,
        lineHeight = (26f * scale).sp
    ),
    tableHeader = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = (14f * scale).sp,
        lineHeight = (20f * scale).sp,
        fontFeatureSettings = "tnum"
    ),
    tableCell = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = (14.5f * scale).sp,
        lineHeight = (23f * scale).sp,
        fontFeatureSettings = "tnum"
    ),
    code = TextStyle(
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.Normal,
        fontSize = (13.5f * scale).sp,
        lineHeight = (21f * scale).sp,
        fontFeatureSettings = "tnum"
    ),
    scale = scale
)

val LocalEducationalTypography = staticCompositionLocalOf { chatoffEducationalTypography(1.0f) }

fun chatoffTypography(scale: Float = 1.0f): Typography = Typography(
    headlineMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = (24 * scale).sp,
        lineHeight = (31 * scale).sp,
        letterSpacing = (-0.3).sp
    ),
    titleLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = (19 * scale).sp,
        lineHeight = (25 * scale).sp
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = (16 * scale).sp,
        lineHeight = (22 * scale).sp
    ),
    bodyLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = (15 * scale).sp,
        lineHeight = (23 * scale).sp
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = (14 * scale).sp,
        lineHeight = (21 * scale).sp
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = (12 * scale).sp,
        lineHeight = (16 * scale).sp
    )
)
