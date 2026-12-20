package com.chatoff.ai.ui.components

import androidx.compose.ui.unit.LayoutDirection

enum class DetectedTextDirection {
    LTR,
    RTL;

    fun toLayoutDirection(): LayoutDirection =
        if (this == RTL) LayoutDirection.Rtl else LayoutDirection.Ltr
}

/**
 * Automatic per-paragraph and per-message multilingual text direction detection:
 * - Urdu (Arabic script + Urdu extensions) -> RTL
 * - Arabic (and Hebrew/Syriac/Thaana) -> RTL
 * - English / Latin -> LTR
 * - Hindi / Devanagari (and other Indic LTR scripts) -> LTR
 * - Mixed Urdu-English -> chooses dominant paragraph direction while preserving Unicode Bidi.
 */
object TextDirectionUtils {

    fun isRtlCodePoint(cp: Int): Boolean = when (cp) {
        in 0x0590..0x05FF, // Hebrew
        in 0x0600..0x06FF, // Arabic & Urdu (includes پ چ ژ گ ٹ ڈ ڑ ں ہ ھ ی ے)
        in 0x0700..0x074F, // Syriac
        in 0x0750..0x077F, // Arabic Supplement
        in 0x0780..0x07BF, // Thaana
        in 0x07C0..0x07FF, // NKo
        in 0x0870..0x089F, // Arabic Extended-B
        in 0x08A0..0x08FF, // Arabic Extended-A
        in 0xFB50..0xFDFF, // Arabic Presentation Forms-A
        in 0xFE70..0xFEFF  // Arabic Presentation Forms-B
        -> true
        else -> false
    }

    fun isLtrCodePoint(cp: Int): Boolean = when (cp) {
        in 0x0041..0x005A, // Latin A-Z
        in 0x0061..0x007A, // Latin a-z
        in 0x00C0..0x024F, // Latin Extended
        in 0x0370..0x03FF, // Greek
        in 0x0400..0x04FF, // Cyrillic
        in 0x0900..0x097F, // Devanagari (Hindi, Marathi, Sanskrit)
        in 0x0980..0x0DFF, // Bengali, Gurmukhi, Gujarati, Oriya, Tamil, Telugu, Kannada, Malayalam, Sinhala
        in 0x1E00..0x1EFF, // Latin Extended Additional
        in 0x4E00..0x9FFF  // CJK Unified Ideographs
        -> true
        else -> false
    }

    fun detectDirection(rawText: String): DetectedTextDirection {
        if (rawText.isBlank()) return DetectedTextDirection.LTR

        // Strip common Markdown syntax tokens and list prefixes before inspecting script direction
        val cleaned = rawText
            .replace(Regex("""^\s*(?:#{1,6}\s+|[-*•]\s+|\d+[.)]\s+|[۰-۹]+[.)]\s+)"""), "")
            .replace(Regex("""`[^`]*`"""), " ")

        var rtlCount = 0
        var ltrCount = 0
        var firstStrong: DetectedTextDirection? = null

        var i = 0
        while (i < cleaned.length) {
            val cp = cleaned.codePointAt(i)
            i += Character.charCount(cp)

            when {
                isRtlCodePoint(cp) -> {
                    rtlCount++
                    if (firstStrong == null) firstStrong = DetectedTextDirection.RTL
                }
                isLtrCodePoint(cp) -> {
                    ltrCount++
                    if (firstStrong == null) firstStrong = DetectedTextDirection.LTR
                }
            }
        }

        if (rtlCount == 0) return DetectedTextDirection.LTR
        if (ltrCount == 0) return DetectedTextDirection.RTL
        if (firstStrong == DetectedTextDirection.RTL && rtlCount * 2 >= ltrCount) {
            return DetectedTextDirection.RTL
        }
        if (rtlCount >= ltrCount) {
            return DetectedTextDirection.RTL
        }
        return DetectedTextDirection.LTR
    }

    /**
     * Splits a multi-line paragraph into contiguous groups that share the same detected direction,
     * so mixed Urdu + English responses display each paragraph/line with accurate alignment.
     */
    fun splitLinesByDirection(lines: List<String>): List<Pair<DetectedTextDirection, String>> {
        if (lines.isEmpty()) return emptyList()
        val result = mutableListOf<Pair<DetectedTextDirection, String>>()
        var currentDir: DetectedTextDirection? = null
        val buffer = mutableListOf<String>()

        for (line in lines) {
            val hasStrongChars = lineHasStrongDirectionalChars(line)
            val lineDir = if (hasStrongChars) {
                detectDirection(line)
            } else {
                currentDir ?: DetectedTextDirection.LTR
            }

            if (currentDir == null) {
                currentDir = lineDir
                buffer.add(line)
            } else if (lineDir == currentDir) {
                buffer.add(line)
            } else {
                result.add(currentDir to buffer.joinToString("\n"))
                buffer.clear()
                currentDir = lineDir
                buffer.add(line)
            }
        }

        if (buffer.isNotEmpty() && currentDir != null) {
            result.add(currentDir to buffer.joinToString("\n"))
        }
        return result
    }

    private fun lineHasStrongDirectionalChars(line: String): Boolean {
        var i = 0
        while (i < line.length) {
            val cp = line.codePointAt(i)
            i += Character.charCount(cp)
            if (isRtlCodePoint(cp) || isLtrCodePoint(cp)) return true
        }
        return false
    }
}
