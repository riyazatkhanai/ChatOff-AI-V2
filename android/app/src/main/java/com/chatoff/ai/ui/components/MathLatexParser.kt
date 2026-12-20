package com.chatoff.ai.ui.components

/**
 * Pure-Kotlin LaTeX segment parser and security sanitizer for CHATOFF AI native Android chat.
 *
 * Responsibilities:
 * 1. Parse inline mathematics (`\( ... \)` and unambiguous `$ ... $`) and display mathematics
 *    (`\[ ... \]` and `$$ ... $$`) while keeping fenced code blocks and inline code spans literal.
 * 2. Handle incomplete / unclosed LaTeX delimiters safely during token streaming without crashing
 *    or dispatching malformed equations to MathJax.
 * 3. Validate and sanitize LaTeX expressions before passing them to the offline MathJax WebView.
 * 4. Strip LaTeX commands before directional script detection so Urdu/Arabic RTL paragraphs
 *    containing inline math remain properly right-aligned.
 */
internal sealed interface InlineMathSegment {
    data class Text(val value: String) : InlineMathSegment
    data class Math(val latex: String, val isDisplay: Boolean = false) : InlineMathSegment
}

internal sealed interface LineMathPart {
    data class Text(val value: String) : LineMathPart
    data class DisplayMath(val latex: String) : LineMathPart
}

internal object MathLatexParser {

    const val MAX_LATEX_LENGTH = 4096
    const val MAX_BRACE_DEPTH = 48

    private val CONTROL_CHAR_REGEX = Regex("[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F]")

    // Block HTML/JS/extension macros that should never be executed by MathJax.
    private val DANGEROUS_MACRO_REGEX = Regex(
        """\\(?:href|url|class|style|cssId|require|unicode|mmlToken)\b""",
        RegexOption.IGNORE_CASE
    )

    private val DANGEROUS_SCHEME_REGEX = Regex(
        """(?:javascript|vbscript|data)\s*:""",
        RegexOption.IGNORE_CASE
    )

    private val HTML_TAG_INJECTION_REGEX = Regex(
        """<\s*/?\s*(?:script|iframe|object|embed|svg|img|style|link|meta)\b""",
        RegexOption.IGNORE_CASE
    )

    private val STRIP_INLINE_MATH_FOR_BIDI_REGEX = Regex(
        """\\\(.+?\\\)|\\\[.+?\\\]|\$\$.+?\$\$|\$(?!\s)[^$\n]+?(?<!\s)\$""",
        setOf(RegexOption.DOT_MATCHES_ALL)
    )

    /**
     * Validates and sanitizes a LaTeX expression before sending it to the local MathJax engine.
     * Returns null if the expression is empty, oversized, unbalanced, or unsafe so the caller
     * falls back cleanly to plain/Unicode rendering.
     */
    fun sanitizeForMathJax(rawLatex: String): String? {
        if (rawLatex.isBlank()) return null
        val stripped = CONTROL_CHAR_REGEX.replace(rawLatex, "").trim()
        if (stripped.isEmpty() || stripped.length > MAX_LATEX_LENGTH) return null
        if (HTML_TAG_INJECTION_REGEX.containsMatchIn(stripped)) return null
        if (DANGEROUS_SCHEME_REGEX.containsMatchIn(stripped)) return null
        if (DANGEROUS_MACRO_REGEX.containsMatchIn(stripped)) return null
        if (!hasBalancedBracesAndEnvironments(stripped)) return null
        return stripped
    }

    /**
     * Checks that `{ ... }` braces and `\begin{env} ... \end{env}` pairs are balanced and
     * within safe nesting limits, preventing incomplete streaming chunks or brace bombs from
     * reaching MathJax.
     */
    fun hasBalancedBracesAndEnvironments(latex: String): Boolean {
        var braceDepth = 0
        var i = 0
        while (i < latex.length) {
            val ch = latex[i]
            if (ch == '\\') {
                // Skip escaped character (e.g. \{, \}, \\)
                i += 2
                continue
            }
            if (ch == '{') {
                braceDepth++
                if (braceDepth > MAX_BRACE_DEPTH) return false
            } else if (ch == '}') {
                braceDepth--
                if (braceDepth < 0) return false
            }
            i++
        }
        if (braceDepth != 0) return false

        val envStack = ArrayDeque<String>()
        val envRegex = Regex("""\\(begin|end)\{([A-Za-z*]+)\}""")
        for (match in envRegex.findAll(latex)) {
            val kind = match.groupValues[1]
            val envName = match.groupValues[2]
            if (kind == "begin") {
                if (envStack.size >= 16) return false
                envStack.addLast(envName)
            } else {
                if (envStack.isEmpty() || envStack.removeLast() != envName) return false
            }
        }
        return envStack.isEmpty()
    }

    /**
     * Detects the dominant paragraph direction (Urdu/Arabic RTL vs English/Hindi LTR) while
     * ignoring LaTeX command names inside math delimiters so an Urdu sentence containing
     * `\frac{...}{...}` stays properly RTL-aligned.
     */
    fun detectDirectionIgnoringMath(text: String): DetectedTextDirection {
        val withoutMath = STRIP_INLINE_MATH_FOR_BIDI_REGEX.replace(text, " ")
        return if (withoutMath.isBlank()) {
            DetectedTextDirection.LTR
        } else {
            TextDirectionUtils.detectDirection(withoutMath)
        }
    }

    /**
     * Groups multi-line paragraph text into contiguous same-direction blocks while ignoring
     * LaTeX command names inside math delimiters so Urdu/Arabic lines with inline math
     * stay grouped as RTL.
     */
    fun splitLinesByDirectionIgnoringMath(lines: List<String>): List<Pair<DetectedTextDirection, String>> {
        if (lines.isEmpty()) return emptyList()
        val result = mutableListOf<Pair<DetectedTextDirection, String>>()
        var currentDir: DetectedTextDirection? = null
        val buffer = mutableListOf<String>()

        for (line in lines) {
            val cleaned = STRIP_INLINE_MATH_FOR_BIDI_REGEX.replace(line, " ")
            var hasStrong = false
            var ci = 0
            while (ci < cleaned.length) {
                val cp = cleaned.codePointAt(ci)
                ci += Character.charCount(cp)
                if (TextDirectionUtils.isRtlCodePoint(cp) || TextDirectionUtils.isLtrCodePoint(cp)) {
                    hasStrong = true
                    break
                }
            }
            val lineDir = if (hasStrong) {
                TextDirectionUtils.detectDirection(cleaned)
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

    /**
     * Quick check for whether a string may contain any math delimiters outside code spans.
     */
    fun containsPotentialMath(text: String): Boolean {
        return text.contains("""\(""") ||
            text.contains("""\[""") ||
            text.contains("$$") ||
            text.contains('$')
    }

    /**
     * Splits a single line into plain/inline-math [LineMathPart.Text] parts and promoted
     * display-math [LineMathPart.DisplayMath] parts (`\[ ... \]` or `$$ ... $$`) while
     * keeping inline backtick code spans verbatim.
     */
    fun splitLineDisplayMath(line: String): List<LineMathPart> {
        if (line.isEmpty() || (!line.contains("""\[""") && !line.contains("$$"))) {
            return listOf(LineMathPart.Text(line))
        }

        val parts = mutableListOf<LineMathPart>()
        val textBuffer = StringBuilder()

        fun flushText() {
            if (textBuffer.isNotEmpty()) {
                parts.add(LineMathPart.Text(textBuffer.toString()))
                textBuffer.setLength(0)
            }
        }

        var i = 0
        val n = line.length
        while (i < n) {
            val ch = line[i]

            // Preserve inline backtick code spans verbatim so `$$x^2$$` is never promoted to display math
            if (ch == '`') {
                var tickCount = 1
                while (i + tickCount < n && line[i + tickCount] == '`') {
                    tickCount++
                }
                val delimiter = "`".repeat(tickCount)
                val closeIdx = line.indexOf(delimiter, i + tickCount)
                if (closeIdx != -1) {
                    textBuffer.append(line, i, closeIdx + tickCount)
                    i = closeIdx + tickCount
                    continue
                } else {
                    textBuffer.append(line, i, n)
                    break
                }
            }

            // Completed display math `\[ ... \]`
            if (ch == '\\' && i + 1 < n && line[i + 1] == '[') {
                val closeIdx = findClosingEscapedDelimiter(line, i + 2, ']')
                if (closeIdx != -1) {
                    val inner = line.substring(i + 2, closeIdx).trim()
                    if (inner.isNotEmpty()) {
                        flushText()
                        parts.add(LineMathPart.DisplayMath(inner))
                        i = closeIdx + 2
                        continue
                    }
                }
            }

            // Completed display math `$$ ... $$`
            if (ch == '$' && i + 1 < n && line[i + 1] == '$') {
                val closeIdx = findClosingDoubleDollar(line, i + 2)
                if (closeIdx != -1) {
                    val inner = line.substring(i + 2, closeIdx).trim()
                    if (inner.isNotEmpty()) {
                        flushText()
                        parts.add(LineMathPart.DisplayMath(inner))
                        i = closeIdx + 2
                        continue
                    }
                }
            }

            textBuffer.append(ch)
            i++
        }

        flushText()
        return if (parts.isEmpty()) listOf(LineMathPart.Text(line)) else parts
    }

    /**
     * Splits inline paragraph/heading/blockquote/cell text into literal [InlineMathSegment.Text]
     * and completed [InlineMathSegment.Math] segments.
     *
     * Rules:
     * - Inline backtick code spans (`` `...` ``) are preserved verbatim as Text (never parsed as math).
     * - Completed `\( ... \)`, `\[ ... \]`, `$$ ... $$`, and unambiguous `$ ... $` become Math segments.
     * - Unclosed delimiters (e.g. mid-stream `\(\frac{1}{2`) stay as Text so streaming never breaks.
     * - Currency like `$5 and $10` is preserved as Text.
     */
    fun parseInlineSegments(text: String): List<InlineMathSegment> {
        if (text.isEmpty() || !containsPotentialMath(text)) {
            return listOf(InlineMathSegment.Text(text))
        }

        val segments = mutableListOf<InlineMathSegment>()
        val textBuffer = StringBuilder()

        fun flushText() {
            if (textBuffer.isNotEmpty()) {
                segments.add(InlineMathSegment.Text(textBuffer.toString()))
                textBuffer.setLength(0)
            }
        }

        var i = 0
        val n = text.length
        while (i < n) {
            val ch = text[i]

            // 1. Preserve inline code spans verbatim (`...`)
            if (ch == '`') {
                var tickCount = 1
                while (i + tickCount < n && text[i + tickCount] == '`') {
                    tickCount++
                }
                val delimiter = "`".repeat(tickCount)
                val closeIdx = text.indexOf(delimiter, i + tickCount)
                if (closeIdx != -1) {
                    textBuffer.append(text, i, closeIdx + tickCount)
                    i = closeIdx + tickCount
                    continue
                } else {
                    // Unclosed inline code span during streaming: keep literal to end
                    textBuffer.append(text, i, n)
                    break
                }
            }

            // 2. Escaped dollar sign `\$`
            if (ch == '\\' && i + 1 < n && text[i + 1] == '$') {
                textBuffer.append("$")
                i += 2
                continue
            }

            // 3. Inline LaTeX `\( ... \)`
            if (ch == '\\' && i + 1 < n && text[i + 1] == '(') {
                val closeIdx = findClosingEscapedDelimiter(text, i + 2, ')')
                if (closeIdx != -1) {
                    val inner = text.substring(i + 2, closeIdx).trim()
                    if (inner.isNotEmpty()) {
                        flushText()
                        segments.add(InlineMathSegment.Math(inner, isDisplay = false))
                        i = closeIdx + 2
                        continue
                    }
                }
                // Unclosed `\( ...` (streaming) — keep literal text
                textBuffer.append(ch)
                i++
                continue
            }

            // 4. Display LaTeX `\[ ... \]` embedded inline
            if (ch == '\\' && i + 1 < n && text[i + 1] == '[') {
                val closeIdx = findClosingEscapedDelimiter(text, i + 2, ']')
                if (closeIdx != -1) {
                    val inner = text.substring(i + 2, closeIdx).trim()
                    if (inner.isNotEmpty()) {
                        flushText()
                        segments.add(InlineMathSegment.Math(inner, isDisplay = true))
                        i = closeIdx + 2
                        continue
                    }
                }
                textBuffer.append(ch)
                i++
                continue
            }

            // 5. Display LaTeX `$$ ... $$` embedded inline
            if (ch == '$' && i + 1 < n && text[i + 1] == '$') {
                val closeIdx = findClosingDoubleDollar(text, i + 2)
                if (closeIdx != -1) {
                    val inner = text.substring(i + 2, closeIdx).trim()
                    if (inner.isNotEmpty()) {
                        flushText()
                        segments.add(InlineMathSegment.Math(inner, isDisplay = true))
                        i = closeIdx + 2
                        continue
                    }
                }
                textBuffer.append("$$")
                i += 2
                continue
            }

            // 6. Unambiguous single-dollar inline math `$ ... $`
            // Avoids false positives on currency such as "$5 and $10".
            if (ch == '$') {
                val closeIdx = findClosingSingleDollar(text, i + 1)
                if (closeIdx != -1) {
                    val inner = text.substring(i + 1, closeIdx)
                    if (looksLikeInlineDollarMath(inner)) {
                        flushText()
                        segments.add(InlineMathSegment.Math(inner.trim(), isDisplay = false))
                        i = closeIdx + 1
                        continue
                    }
                }
                textBuffer.append(ch)
                i++
                continue
            }

            textBuffer.append(ch)
            i++
        }

        flushText()
        return if (segments.isEmpty()) listOf(InlineMathSegment.Text(text)) else segments
    }

    private fun findClosingEscapedDelimiter(text: String, start: Int, closingChar: Char): Int {
        var idx = start
        while (idx + 1 < text.length) {
            if (text[idx] == '\\' && text[idx + 1] == closingChar) {
                // Ensure the backslash itself is not escaped (e.g., `\\)`)
                var slashCount = 0
                var back = idx
                while (back >= start && text[back] == '\\') {
                    slashCount++
                    back--
                }
                if (slashCount % 2 == 1) {
                    return idx
                }
            }
            idx++
        }
        return -1
    }

    private fun findClosingDoubleDollar(text: String, start: Int): Int {
        var idx = start
        while (idx + 1 < text.length) {
            if (text[idx] == '\\') {
                idx += 2
                continue
            }
            if (text[idx] == '$' && text[idx + 1] == '$') {
                return idx
            }
            idx++
        }
        return -1
    }

    private fun findClosingSingleDollar(text: String, start: Int): Int {
        if (start >= text.length) return -1
        // Opening `$` followed immediately by whitespace or `$` is not inline math
        if (text[start].isWhitespace() || text[start] == '$') return -1

        var idx = start
        while (idx < text.length) {
            val c = text[idx]
            if (c == '\n') return -1
            if (c == '\\') {
                idx += 2
                continue
            }
            if (c == '$') {
                // Closing `$` preceded by whitespace or followed by another `$` or digit (e.g. "$5 and $10")
                if (idx == start || text[idx - 1].isWhitespace()) return -1
                if (idx + 1 < text.length && (text[idx + 1] == '$' || text[idx + 1].isDigit())) return -1
                return idx
            }
            idx++
        }
        return -1
    }

    private fun looksLikeInlineDollarMath(inner: String): Boolean {
        val trimmed = inner.trim()
        if (trimmed.isEmpty()) return false
        // Pure currency prose like "5 and " or "10.00 only" should never be treated as math
        if (Regex("""^\d+(?:[.,]\d+)?\s+[A-Za-z]{2,}""").containsMatchIn(trimmed)) {
            return false
        }
        return true
    }
}
