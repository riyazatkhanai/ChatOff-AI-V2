package com.chatoff.ai.export

import com.chatoff.ai.ui.components.DetectedTextDirection
import com.chatoff.ai.ui.components.TextDirectionUtils
import com.chatoff.ai.ui.components.formatLatexMath
import com.chatoff.ai.visuals.AiResponseVisualSanitizer
import com.chatoff.ai.visuals.EducationalVisualParser
import com.chatoff.ai.visuals.EducationalVisualSpec
import com.chatoff.ai.visuals.VisualParseResult

enum class DocPageSize(
    val label: String,
    val pdfWidthPt: Int,
    val pdfHeightPt: Int,
    val docxWidthTwips: Int,
    val docxHeightTwips: Int
) {
    A4("A4", 595, 842, 11906, 16838),
    LETTER("US Letter", 612, 792, 12240, 15840)
}

enum class DocTableAlign {
    AUTO,
    LEFT,
    CENTER,
    RIGHT
}

data class InlineRun(
    val text: String,
    val bold: Boolean = false,
    val italic: Boolean = false,
    val underline: Boolean = false,
    val code: Boolean = false,
    val strikethrough: Boolean = false,
    val latex: String? = null
)

sealed interface DocBlock {
    data class Heading(
        val level: Int,
        val runs: List<InlineRun>,
        val direction: DetectedTextDirection
    ) : DocBlock

    data class Paragraph(
        val runs: List<InlineRun>,
        val direction: DetectedTextDirection
    ) : DocBlock

    data class BulletList(
        val items: List<Pair<List<InlineRun>, DetectedTextDirection>>
    ) : DocBlock

    data class NumberedList(
        val items: List<Pair<List<InlineRun>, DetectedTextDirection>>
    ) : DocBlock

    data class Table(
        val headers: List<String>,
        val rows: List<List<String>>,
        val direction: DetectedTextDirection,
        val alignments: List<DocTableAlign> = emptyList()
    ) : DocBlock

    data class MathBlock(val expression: String, val latex: String? = null) : DocBlock

    data class CodeBlock(val language: String, val code: String) : DocBlock

    data class QuoteBlock(
        val runs: List<InlineRun>,
        val direction: DetectedTextDirection
    ) : DocBlock

    data class Callout(
        val label: String,
        val variant: String,
        val runs: List<InlineRun>,
        val direction: DetectedTextDirection
    ) : DocBlock

    data class Visual(
        val spec: EducationalVisualSpec
    ) : DocBlock

    data object PageBreak : DocBlock
}

data class StructuredDocument(
    val title: String,
    val subtitle: String,
    val pageSize: DocPageSize = DocPageSize.A4,
    val blocks: List<DocBlock>,
    val generatedAtMillis: Long = System.currentTimeMillis()
)

/**
 * Shared structured document parser feeding BOTH [DocxGenerator] and [PdfGenerator]
 * so Word and PDF exports always share identical hierarchy, callouts, tables, equations,
 * inline educational visuals, and RTL/LTR direction.
 */
object DocumentMarkdownParser {

    private val headingRegex = Regex("""^(#{1,6})\s+(.+?)\s*#*$""")
    private val calloutRegex = Regex(
        """^(?:\*\*|__)?(Definition|Key Definition|Important|Note|Key Point|Remember|Tip|Study Tip|Hint|Warning|Common Mistake|Caution|Summary|Key Takeaways?|Conclusion)(?:\*\*|__)?\s*[:—–-]\s*(?:\*\*|__)?\s*(.+)$""",
        RegexOption.IGNORE_CASE
    )

    fun parse(
        title: String,
        subtitle: String,
        markdown: String,
        pageSize: DocPageSize = DocPageSize.A4
    ): StructuredDocument {
        val cleanTitle = title.trim().ifBlank { "Study Notes" }
        val cleanSubtitle = subtitle.trim()
        val sanitizedMarkdown = AiResponseVisualSanitizer.sanitize(markdown, isStreaming = false)
        val lines = sanitizedMarkdown.replace("\r\n", "\n").split("\n")
        val blocks = mutableListOf<DocBlock>()
        val paraBuffer = mutableListOf<String>()

        fun flushParagraph() {
            if (paraBuffer.isEmpty()) return
            val grouped = TextDirectionUtils.splitLinesByDirection(paraBuffer.toList())
            grouped.forEach { (dir, content) ->
                val cleaned = content.trim()
                if (cleaned.isNotEmpty()) {
                    blocks += DocBlock.Paragraph(parseInlineRuns(cleaned), dir)
                }
            }
            paraBuffer.clear()
        }

        var i = 0
        while (i < lines.size) {
            val rawLine = lines[i]
            val trimmed = rawLine.trim()

            // Explicit page break marker
            if (trimmed == "\\pagebreak" || trimmed == "---pagebreak---") {
                flushParagraph()
                blocks += DocBlock.PageBreak
                i++
                continue
            }

            // Fenced code OR inline educational visual block
            if (trimmed.startsWith("```")) {
                flushParagraph()
                val lang = trimmed.removePrefix("```").trim()
                val codeLines = mutableListOf<String>()
                i++
                while (i < lines.size && !lines[i].trim().startsWith("```")) {
                    codeLines += lines[i]
                    i++
                }
                if (i < lines.size) i++ // consume closing ```
                val rawFenceContent = codeLines.joinToString("\n")
                if (EducationalVisualParser.isVisualFenceLanguage(lang)) {
                    when (val parsed = EducationalVisualParser.parse(rawFenceContent)) {
                        is VisualParseResult.Valid -> {
                            blocks += DocBlock.Visual(parsed.spec)
                        }
                        is VisualParseResult.Invalid -> {
                            val hint = parsed.titleHint.ifBlank { "Educational Diagram" }
                            blocks += DocBlock.Callout(
                                label = "Diagram Note",
                                variant = "NOTE",
                                runs = listOf(InlineRun("$hint — ${parsed.reason}")),
                                direction = DetectedTextDirection.LTR
                            )
                        }
                    }
                } else {
                    blocks += DocBlock.CodeBlock(lang, rawFenceContent)
                }
                continue
            }

            // Display math block ($$...$$ or \[...\])
            if (trimmed.startsWith("$$") || trimmed.startsWith("\\[")) {
                flushParagraph()
                val isDoubleDollar = trimmed.startsWith("$$")
                val openDelim = if (isDoubleDollar) "$$" else "\\["
                val closeDelim = if (isDoubleDollar) "$$" else "\\]"
                val afterOpen = trimmed.removePrefix(openDelim)
                val sameLineClose = afterOpen.indexOf(closeDelim)
                val mathContent = if (sameLineClose >= 0) {
                    afterOpen.substring(0, sameLineClose).trim()
                } else {
                    val mathLines = mutableListOf<String>()
                    val firstRem = afterOpen.trim()
                    if (firstRem.isNotEmpty()) mathLines += firstRem
                    i++
                    while (i < lines.size && !lines[i].contains(closeDelim)) {
                        mathLines += lines[i]
                        i++
                    }
                    if (i < lines.size) {
                        val closeIdx = lines[i].indexOf(closeDelim)
                        val beforeClose = if (closeIdx >= 0) lines[i].substring(0, closeIdx).trim() else ""
                        if (beforeClose.isNotEmpty()) mathLines += beforeClose
                    }
                    mathLines.joinToString("\n").trim()
                }
                if (mathContent.isNotEmpty()) {
                    blocks += DocBlock.MathBlock(
                        expression = formatLatexMath(mathContent),
                        latex = mathContent
                    )
                }
                i++
                continue
            }

            // Markdown table with optional column alignment
            if (isTableHeaderAt(lines, i)) {
                flushParagraph()
                val headers = splitTableRow(lines[i])
                val alignments = parseTableAlignments(lines[i + 1])
                i += 2 // skip header + separator
                val rows = mutableListOf<List<String>>()
                while (i < lines.size && lines[i].trim().contains("|") && !lines[i].trim().startsWith("#")) {
                    val cells = splitTableRow(lines[i])
                    if (cells.isNotEmpty()) rows += cells
                    i++
                }
                val combinedText = (headers + rows.flatten()).joinToString(" ")
                val dir = TextDirectionUtils.detectDirection(combinedText)
                blocks += DocBlock.Table(
                    headers = headers.map { normalizeInlineMathForTable(it) },
                    rows = rows.map { row -> row.map { normalizeInlineMathForTable(it) } },
                    direction = dir,
                    alignments = alignments
                )
                continue
            }

            // Heading (# .. ####)
            val headingMatch = headingRegex.matchEntire(trimmed)
            if (headingMatch != null) {
                flushParagraph()
                val level = headingMatch.groupValues[1].length.coerceIn(1, 4)
                val hText = headingMatch.groupValues[2].trim()
                blocks += DocBlock.Heading(
                    level = level,
                    runs = parseInlineRuns(hText),
                    direction = TextDirectionUtils.detectDirection(hText)
                )
                i++
                continue
            }

            // Blockquote
            if (trimmed.startsWith(">")) {
                flushParagraph()
                val quoteLines = mutableListOf<String>()
                while (i < lines.size && lines[i].trim().startsWith(">")) {
                    quoteLines += lines[i].trim().removePrefix(">").trim()
                    i++
                }
                val quoteText = quoteLines.joinToString("\n").trim()
                if (quoteText.isNotEmpty()) {
                    val calloutMatch = calloutRegex.matchEntire(quoteLines.firstOrNull().orEmpty())
                    if (calloutMatch != null) {
                        val label = calloutMatch.groupValues[1].trim()
                        val body = listOf(calloutMatch.groupValues[2].trim())
                            .plus(quoteLines.drop(1))
                            .filter { it.isNotBlank() }
                            .joinToString("\n")
                        blocks += DocBlock.Callout(
                            label = label,
                            variant = classifyCalloutVariant(label),
                            runs = parseInlineRuns(body),
                            direction = TextDirectionUtils.detectDirection(body)
                        )
                    } else {
                        blocks += DocBlock.QuoteBlock(
                            runs = parseInlineRuns(quoteText),
                            direction = TextDirectionUtils.detectDirection(quoteText)
                        )
                    }
                }
                continue
            }

            // Semantic educational callout / definition line
            val calloutMatch = calloutRegex.matchEntire(trimmed)
            if (calloutMatch != null) {
                flushParagraph()
                val label = calloutMatch.groupValues[1].trim()
                val body = calloutMatch.groupValues[2].trim()
                blocks += DocBlock.Callout(
                    label = label,
                    variant = classifyCalloutVariant(label),
                    runs = parseInlineRuns(body),
                    direction = TextDirectionUtils.detectDirection(body)
                )
                i++
                continue
            }

            // Bullet list
            if (isBulletLine(trimmed)) {
                flushParagraph()
                val items = mutableListOf<Pair<List<InlineRun>, DetectedTextDirection>>()
                while (i < lines.size && isBulletLine(lines[i].trim())) {
                    val itemText = stripBulletPrefix(lines[i].trim())
                    if (itemText.isNotEmpty()) {
                        items += parseInlineRuns(itemText) to TextDirectionUtils.detectDirection(itemText)
                    }
                    i++
                }
                if (items.isNotEmpty()) blocks += DocBlock.BulletList(items)
                continue
            }

            // Numbered list
            if (isNumberedLine(trimmed)) {
                flushParagraph()
                val items = mutableListOf<Pair<List<InlineRun>, DetectedTextDirection>>()
                while (i < lines.size && isNumberedLine(lines[i].trim())) {
                    val itemText = stripNumberedPrefix(lines[i].trim())
                    if (itemText.isNotEmpty()) {
                        items += parseInlineRuns(itemText) to TextDirectionUtils.detectDirection(itemText)
                    }
                    i++
                }
                if (items.isNotEmpty()) blocks += DocBlock.NumberedList(items)
                continue
            }

            // Blank line or horizontal rule
            if (trimmed.isEmpty() || Regex("^(-{3,}|\\*{3,}|_{3,})$").matches(trimmed)) {
                flushParagraph()
                i++
                continue
            }

            paraBuffer += rawLine
            i++
        }

        flushParagraph()
        if (blocks.isEmpty()) {
            val fallbackText = markdown.trim().ifBlank { "No content available." }
            blocks += DocBlock.Paragraph(
                runs = listOf(InlineRun(fallbackText)),
                direction = TextDirectionUtils.detectDirection(fallbackText)
            )
        }

        return StructuredDocument(
            title = cleanTitle,
            subtitle = cleanSubtitle,
            pageSize = pageSize,
            blocks = blocks
        )
    }

    private fun classifyCalloutVariant(label: String): String {
        val lower = label.lowercase()
        return when {
            lower.contains("warning") || lower.contains("mistake") || lower.contains("caution") -> "WARNING"
            lower.contains("tip") || lower.contains("hint") -> "TIP"
            lower.contains("summary") || lower.contains("takeaway") || lower.contains("conclusion") -> "SUMMARY"
            lower.contains("definition") -> "DEFINITION"
            else -> "IMPORTANT"
        }
    }

    internal fun isTableHeaderAt(lines: List<String>, index: Int): Boolean {
        if (index + 1 >= lines.size) return false
        val header = lines[index].trim()
        val sep = lines[index + 1].trim()
        if (!header.contains("|") || !sep.contains("|")) return false
        val sepCells = splitTableRow(sep)
        if (sepCells.isEmpty()) return false
        return sepCells.all { cell -> Regex("^:?-{2,}:?$").matches(cell.trim()) }
    }

    internal fun parseTableAlignments(sepLine: String): List<DocTableAlign> {
        return splitTableRow(sepLine).map { cell ->
            val t = cell.trim()
            val left = t.startsWith(":")
            val right = t.endsWith(":")
            when {
                left && right -> DocTableAlign.CENTER
                right -> DocTableAlign.RIGHT
                left -> DocTableAlign.LEFT
                else -> DocTableAlign.AUTO
            }
        }
    }

    internal fun splitTableRow(line: String): List<String> {
        val trimmed = line.trim().removePrefix("|").removeSuffix("|")
        return trimmed.split(Regex("(?<!\\\\)\\|")).map {
            it.replace("\\|", "|").trim()
        }
    }

    private fun isBulletLine(trimmed: String): Boolean =
        trimmed.startsWith("- ") || trimmed.startsWith("* ") || trimmed.startsWith("• ")

    private fun stripBulletPrefix(trimmed: String): String = when {
        trimmed.startsWith("- ") -> trimmed.removePrefix("- ").trim()
        trimmed.startsWith("* ") -> trimmed.removePrefix("* ").trim()
        trimmed.startsWith("• ") -> trimmed.removePrefix("• ").trim()
        else -> trimmed
    }

    private fun isNumberedLine(trimmed: String): Boolean =
        Regex("^\\d+[.)]\\s+.+$").matches(trimmed)

    private fun stripNumberedPrefix(trimmed: String): String =
        trimmed.replaceFirst(Regex("^\\d+[.)]\\s+"), "").trim()

    private fun normalizeInlineMathForTable(cell: String): String {
        val cleaned = normalizeInlineMath(cell)
        return cleaned
            .replace(Regex("""\[([^\]]+)\]\([^)]+\)"""), "$1")
            .replace("***", "")
            .replace("**", "")
            .replace("__", "")
            .replace("~~", "")
            .replace("`", "")
            .trim()
    }

    internal fun parseInlineRuns(raw: String): List<InlineRun> {
        val text = raw
        val runs = mutableListOf<InlineRun>()
        var idx = 0

        while (idx < text.length) {
            when {
                // Inline math \( ... \)
                text.startsWith("\\(", idx) -> {
                    val close = text.indexOf("\\)", idx + 2)
                    if (close != -1) {
                        val inner = text.substring(idx + 2, close).trim()
                        if (inner.isNotEmpty()) {
                            runs += InlineRun(text = formatLatexMath(inner), latex = inner)
                            idx = close + 2
                        } else {
                            runs += InlineRun("\\(")
                            idx += 2
                        }
                    } else {
                        runs += InlineRun("\\(")
                        idx += 2
                    }
                }
                // Inline display math \[ ... \]
                text.startsWith("\\[", idx) -> {
                    val close = text.indexOf("\\]", idx + 2)
                    if (close != -1) {
                        val inner = text.substring(idx + 2, close).trim()
                        if (inner.isNotEmpty()) {
                            runs += InlineRun(text = formatLatexMath(inner), latex = inner)
                            idx = close + 2
                        } else {
                            runs += InlineRun("\\[")
                            idx += 2
                        }
                    } else {
                        runs += InlineRun("\\[")
                        idx += 2
                    }
                }
                // Inline single-dollar math $...$ (avoid currency like "$5 and $10")
                text[idx] == '$' && idx + 1 < text.length && text[idx + 1] != '$' && !text[idx + 1].isWhitespace() -> {
                    val close = text.indexOf('$', idx + 1)
                    val nextIsDigitOrDollar = close != -1 && close + 1 < text.length && (text[close + 1] == '$' || text[close + 1].isDigit())
                    val rawInner = if (close != -1 && close > idx + 1) text.substring(idx + 1, close) else ""
                    val trailingSpaceAllowed = close != -1 && (!text[close - 1].isWhitespace() || Regex("""[\\^_={}]""").containsMatchIn(rawInner))
                    if (close != -1 && close > idx + 1 && !nextIsDigitOrDollar && trailingSpaceAllowed && !rawInner.contains('\n')) {
                        val inner = rawInner.trim()
                        val isCurrency = Regex("""^\d+(?:[.,]\d+)?\s+[A-Za-z]{2,}""").containsMatchIn(inner)
                        if (inner.isNotEmpty() && !isCurrency) {
                            runs += InlineRun(text = formatLatexMath(inner), latex = inner)
                            idx = close + 1
                        } else {
                            runs += InlineRun("$")
                            idx++
                        }
                    } else {
                        runs += InlineRun("$")
                        idx++
                    }
                }
                text[idx] == '\\' && idx + 1 < text.length && text[idx + 1] in "\\*_#~`$[]()" -> {
                    runs += InlineRun(text[idx + 1].toString())
                    idx += 2
                }
                text[idx] == '[' -> {
                    val closeBracket = text.indexOf(']', idx + 1)
                    if (closeBracket != -1 && closeBracket + 1 < text.length && text[closeBracket + 1] == '(') {
                        val closeParen = text.indexOf(')', closeBracket + 2)
                        if (closeParen != -1) {
                            val label = text.substring(idx + 1, closeBracket).trim()
                            if (label.isNotEmpty()) {
                                runs += InlineRun(label, underline = true)
                            }
                            idx = closeParen + 1
                        } else {
                            runs += InlineRun("[")
                            idx++
                        }
                    } else {
                        runs += InlineRun("[")
                        idx++
                    }
                }
                text.startsWith("***", idx) || text.startsWith("___", idx) -> {
                    val delim = text.substring(idx, idx + 3)
                    val end = text.indexOf(delim, idx + 3)
                    if (end != -1 && end > idx + 3) {
                        runs += InlineRun(text.substring(idx + 3, end), bold = true, italic = true)
                        idx = end + 3
                    } else {
                        runs += InlineRun(delim)
                        idx += 3
                    }
                }
                text.startsWith("**", idx) || text.startsWith("__", idx) -> {
                    val delim = text.substring(idx, idx + 2)
                    val prevWord = idx > 0 && text[idx - 1].isLetterOrDigit()
                    val end = text.indexOf(delim, idx + 2)
                    if (end != -1 && end > idx + 2 && !(delim == "__" && prevWord)) {
                        runs += InlineRun(text.substring(idx + 2, end), bold = true)
                        idx = end + 2
                    } else {
                        runs += InlineRun(delim)
                        idx += 2
                    }
                }
                text.startsWith("~~", idx) -> {
                    val end = text.indexOf("~~", idx + 2)
                    if (end != -1 && end > idx + 2) {
                        runs += InlineRun(text.substring(idx + 2, end), strikethrough = true)
                        idx = end + 2
                    } else {
                        runs += InlineRun("~~")
                        idx += 2
                    }
                }
                text.startsWith("<u>", idx, ignoreCase = true) -> {
                    val end = text.indexOf("</u>", idx + 3, ignoreCase = true)
                    if (end != -1) {
                        runs += InlineRun(text.substring(idx + 3, end), underline = true)
                        idx = end + 4
                    } else {
                        runs += InlineRun("<u>")
                        idx += 3
                    }
                }
                text[idx] == '`' -> {
                    val end = text.indexOf('`', idx + 1)
                    if (end != -1 && end > idx + 1) {
                        runs += InlineRun(text.substring(idx + 1, end), code = true)
                        idx = end + 1
                    } else {
                        runs += InlineRun("`")
                        idx++
                    }
                }
                text[idx] == '*' && idx + 1 < text.length && !text[idx + 1].isWhitespace() -> {
                    val end = text.indexOf('*', idx + 1)
                    if (end != -1 && end > idx + 1 && !text[end - 1].isWhitespace()) {
                        runs += InlineRun(text.substring(idx + 1, end), italic = true)
                        idx = end + 1
                    } else {
                        runs += InlineRun("*")
                        idx++
                    }
                }
                text[idx] == '_' && idx + 1 < text.length && !text[idx + 1].isWhitespace() -> {
                    val prevWord = idx > 0 && (text[idx - 1].isLetterOrDigit() || text[idx - 1] == '_')
                    val end = if (!prevWord) findUnderscoreClose(text, idx + 1) else -1
                    if (end != -1 && end > idx + 1) {
                        runs += InlineRun(text.substring(idx + 1, end), italic = true)
                        idx = end + 1
                    } else {
                        runs += InlineRun("_")
                        idx++
                    }
                }
                else -> {
                    val nextSpecial = findNextSpecialIndex(text, idx + 1)
                    runs += InlineRun(text.substring(idx, nextSpecial))
                    idx = nextSpecial
                }
            }
        }
        return runs.ifEmpty { listOf(InlineRun(text)) }
    }

    private fun findUnderscoreClose(text: String, start: Int): Int {
        var i = start
        while (i < text.length) {
            if (text[i] == '_' && !text[i - 1].isWhitespace()) {
                val nextWord = i + 1 < text.length && (text[i + 1].isLetterOrDigit() || text[i + 1] == '_')
                if (!nextWord) return i
            }
            i++
        }
        return -1
    }

    private fun findNextSpecialIndex(text: String, start: Int): Int {
        var i = start
        while (i < text.length) {
            val c = text[i]
            if (c == '*' || c == '_' || c == '~' || c == '`' || c == '[' || c == '\\' || c == '$' ||
                (c == '<' && text.startsWith("<u>", i, ignoreCase = true))
            ) {
                return i
            }
            i++
        }
        return text.length
    }

    private fun normalizeInlineMath(text: String): String {
        var result = text
        result = Regex("""\\\((.+?)\\\)""").replace(result) { formatLatexMath(it.groupValues[1]) }
        result = Regex("""\\\[(.+?)\\\]""").replace(result) { formatLatexMath(it.groupValues[1]) }
        result = Regex("""\$([^$\n]+?)\$""").replace(result) { formatLatexMath(it.groupValues[1]) }
        return result
    }
}
