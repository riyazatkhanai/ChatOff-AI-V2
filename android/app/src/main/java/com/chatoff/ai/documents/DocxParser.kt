package com.chatoff.ai.documents

import android.util.Xml
import org.xmlpull.v1.XmlPullParser
import org.xmlpull.v1.XmlPullParserFactory
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.util.Locale
import java.util.zip.ZipInputStream

data class DocxEmbeddedImage(
    val name: String,
    val mimeType: String,
    val bytes: ByteArray
)

data class DocxSection(
    val title: String,
    val content: String,
    val approximatePage: Int
)

data class ParsedDocxDocument(
    val extractedMarkdown: String,
    val headers: List<String>,
    val footers: List<String>,
    val tablesCount: Int,
    val mathExpressionsCount: Int,
    val embeddedImages: List<DocxEmbeddedImage>,
    val sections: List<DocxSection>,
    val estimatedPageCount: Int
)

/**
 * Pure-Kotlin OOXML (.docx) parser with zero heavy third-party dependencies.
 * Reads headings, paragraphs, bold/italic cues, numbered/bulleted lists, tables,
 * OMML math equations, safe hyperlinks, headers/footers, and embedded images.
 * Enforces XXE, Zip Slip, Zip Bomb, and macro restrictions via [DocumentSecurityGuard].
 */
object DocxParser {

    private const val MAX_EMBEDDED_IMAGES = 4
    private const val MAX_EMBEDDED_IMAGE_BYTES = 2 * 1024 * 1024

    fun parse(docxBytes: ByteArray): ParsedDocxDocument {
        DocumentSecurityGuard.validateDocxArchiveSafety(docxBytes)

        var documentXml: ByteArray? = null
        var relsXml: ByteArray? = null
        var numberingXml: ByteArray? = null
        val headerXmls = mutableListOf<Pair<String, ByteArray>>()
        val footerXmls = mutableListOf<Pair<String, ByteArray>>()
        val embeddedImages = mutableListOf<DocxEmbeddedImage>()

        ZipInputStream(ByteArrayInputStream(docxBytes)).use { zis ->
            while (true) {
                val entry = zis.nextEntry ?: break
                val name = entry.name
                val lower = name.lowercase(Locale.ROOT)
                when {
                    name == "word/document.xml" -> documentXml = readEntryBounded(zis)
                    name == "word/_rels/document.xml.rels" -> relsXml = readEntryBounded(zis)
                    name == "word/numbering.xml" -> numberingXml = readEntryBounded(zis)
                    lower.startsWith("word/header") && lower.endsWith(".xml") -> {
                        headerXmls += name to readEntryBounded(zis)
                    }
                    lower.startsWith("word/footer") && lower.endsWith(".xml") -> {
                        footerXmls += name to readEntryBounded(zis)
                    }
                    lower.startsWith("word/media/") && embeddedImages.size < MAX_EMBEDDED_IMAGES -> {
                        val mime = imageMimeFromPath(lower)
                        if (mime != null) {
                            val imgBytes = readEntryBounded(zis, MAX_EMBEDDED_IMAGE_BYTES.toLong())
                            if (imgBytes.isNotEmpty() && imgBytes.size <= MAX_EMBEDDED_IMAGE_BYTES) {
                                embeddedImages += DocxEmbeddedImage(
                                    name = name.substringAfterLast('/'),
                                    mimeType = mime,
                                    bytes = imgBytes
                                )
                            }
                        }
                    }
                }
                zis.closeEntry()
            }
        }

        val docBytes = documentXml
            ?: throw UnsafeDocumentException("Invalid Word (.docx) file: word/document.xml not found.")

        val hyperlinkMap = relsXml?.let { parseRelationships(it) }.orEmpty()
        val orderedNumIds = numberingXml?.let { parseOrderedNumberingIds(it) }.orEmpty()

        val headers = headerXmls.sortedBy { it.first }
            .mapNotNull { extractSimpleXmlText(it.second).takeIf { txt -> txt.isNotBlank() } }
        val footers = footerXmls.sortedBy { it.first }
            .mapNotNull { extractSimpleXmlText(it.second).takeIf { txt -> txt.isNotBlank() } }

        val bodyResult = parseDocumentBody(docBytes, hyperlinkMap, orderedNumIds)

        val fullBuilder = StringBuilder()
        if (headers.isNotEmpty()) {
            fullBuilder.appendLine("[Document Header: ${headers.joinToString(" | ")}]")
            fullBuilder.appendLine()
        }
        fullBuilder.append(bodyResult.markdown.trim())
        if (footers.isNotEmpty()) {
            fullBuilder.appendLine()
            fullBuilder.appendLine()
            fullBuilder.append("[Document Footer: ${footers.joinToString(" | ")}]")
        }

        val finalMarkdown = fullBuilder.toString().trim()
        val estimatedPages = maxOf(1, (finalMarkdown.length / 2200) + 1)
        val sections = buildSections(bodyResult.blocks, estimatedPages)

        return ParsedDocxDocument(
            extractedMarkdown = finalMarkdown,
            headers = headers,
            footers = footers,
            tablesCount = bodyResult.tablesCount,
            mathExpressionsCount = bodyResult.mathCount,
            embeddedImages = embeddedImages,
            sections = sections,
            estimatedPageCount = estimatedPages
        )
    }

    private fun readEntryBounded(
        input: InputStream,
        maxBytes: Long = DocumentSecurityGuard.MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES
    ): ByteArray {
        val out = ByteArrayOutputStream()
        val buf = ByteArray(8192)
        var total = 0L
        while (true) {
            val read = input.read(buf)
            if (read <= 0) break
            total += read
            if (total > maxBytes) {
                throw UnsafeDocumentException("DOCX entry exceeds maximum safe size.")
            }
            out.write(buf, 0, read)
        }
        return out.toByteArray()
    }

    private fun imageMimeFromPath(lowerPath: String): String? = when {
        lowerPath.endsWith(".png") -> "image/png"
        lowerPath.endsWith(".jpg") || lowerPath.endsWith(".jpeg") -> "image/jpeg"
        lowerPath.endsWith(".webp") -> "image/webp"
        else -> null
    }

    private fun createSecurePullParser(bytes: ByteArray): XmlPullParser {
        val parser = runCatching {
            val factory = XmlPullParserFactory.newInstance()
            factory.isNamespaceAware = true
            factory.setFeature(XmlPullParser.FEATURE_PROCESS_DOCDECL, false)
            factory.newPullParser()
        }.getOrElse {
            Xml.newPullParser().apply {
                setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, true)
                runCatching { setFeature(XmlPullParser.FEATURE_PROCESS_DOCDECL, false) }
            }
        }
        parser.setInput(ByteArrayInputStream(bytes), "UTF-8")
        return parser
    }

    private fun parseRelationships(relsBytes: ByteArray): Map<String, String> {
        val result = mutableMapOf<String, String>()
        runCatching {
            val parser = createSecurePullParser(relsBytes)
            var event = parser.eventType
            while (event != XmlPullParser.END_DOCUMENT) {
                if (event == XmlPullParser.START_TAG && parser.name == "Relationship") {
                    val id = parser.getAttributeValue(null, "Id")
                    val target = parser.getAttributeValue(null, "Target")
                    val targetMode = parser.getAttributeValue(null, "TargetMode")
                    if (!id.isNullOrBlank() && targetMode == "External" && DocumentSecurityGuard.isSafeHyperlink(target)) {
                        result[id] = target.trim()
                    }
                }
                event = parser.next()
            }
        }
        return result
    }

    private fun parseOrderedNumberingIds(numberingBytes: ByteArray): Set<String> {
        val abstractOrdered = mutableSetOf<String>()
        val numIdOrdered = mutableSetOf<String>()
        runCatching {
            val parser = createSecurePullParser(numberingBytes)
            var currentAbstractId: String? = null
            var currentNumId: String? = null
            var event = parser.eventType
            while (event != XmlPullParser.END_DOCUMENT) {
                when (event) {
                    XmlPullParser.START_TAG -> when (parser.name) {
                        "abstractNum" -> currentAbstractId = attrByLocalName(parser, "abstractNumId")
                        "numFmt" -> {
                            val fmt = attrByLocalName(parser, "val").orEmpty().lowercase(Locale.ROOT)
                            if (currentAbstractId != null && fmt != "bullet" && fmt != "none" && fmt.isNotEmpty()) {
                                abstractOrdered += currentAbstractId
                            }
                        }
                        "num" -> currentNumId = attrByLocalName(parser, "numId")
                        "abstractNumId" -> {
                            val ref = attrByLocalName(parser, "val")
                            if (currentNumId != null && ref != null && ref in abstractOrdered) {
                                numIdOrdered += currentNumId
                            }
                        }
                    }
                    XmlPullParser.END_TAG -> when (parser.name) {
                        "abstractNum" -> currentAbstractId = null
                        "num" -> currentNumId = null
                    }
                }
                event = parser.next()
            }
        }
        return numIdOrdered
    }

    private fun extractSimpleXmlText(xmlBytes: ByteArray): String {
        val sb = StringBuilder()
        runCatching {
            val parser = createSecurePullParser(xmlBytes)
            var event = parser.eventType
            while (event != XmlPullParser.END_DOCUMENT) {
                if (event == XmlPullParser.START_TAG && parser.name == "t") {
                    sb.append(parser.nextText())
                } else if (event == XmlPullParser.END_TAG && parser.name == "p") {
                    if (sb.isNotEmpty() && !sb.endsWith(" ")) sb.append(' ')
                }
                event = parser.next()
            }
        }
        return sb.toString().replace(Regex("\\s+"), " ").trim()
    }

    private data class BodyBlock(val heading: String?, val text: String)

    private data class ParsedBodyResult(
        val markdown: String,
        val tablesCount: Int,
        val mathCount: Int,
        val blocks: List<BodyBlock>
    )

    private fun parseDocumentBody(
        docBytes: ByteArray,
        hyperlinks: Map<String, String>,
        orderedNumIds: Set<String>
    ): ParsedBodyResult {
        val parser = createSecurePullParser(docBytes)
        val outBlocks = mutableListOf<BodyBlock>()
        val markdownLines = mutableListOf<String>()
        var tablesCount = 0
        var mathCount = 0
        val listCounters = mutableMapOf<String, Int>()

        var event = parser.eventType
        while (event != XmlPullParser.END_DOCUMENT) {
            if (event == XmlPullParser.START_TAG && parser.name == "body") {
                var bodyEvent = parser.next()
                while (bodyEvent != XmlPullParser.END_DOCUMENT) {
                    if (bodyEvent == XmlPullParser.END_TAG && parser.name == "body") break
                    if (bodyEvent == XmlPullParser.START_TAG) {
                        when (parser.name) {
                            "p" -> {
                                val parsedP = readParagraph(parser, hyperlinks, orderedNumIds, listCounters)
                                mathCount += parsedP.mathCount
                                if (parsedP.text.isNotBlank()) {
                                    markdownLines += parsedP.text
                                    outBlocks += BodyBlock(parsedP.headingTitle, parsedP.text)
                                }
                            }
                            "tbl" -> {
                                val tableResult = readTable(parser, hyperlinks)
                                mathCount += tableResult.mathCount
                                if (tableResult.markdown.isNotBlank()) {
                                    tablesCount++
                                    markdownLines += tableResult.markdown
                                    outBlocks += BodyBlock(null, tableResult.markdown)
                                }
                            }
                        }
                    }
                    bodyEvent = parser.next()
                }
            }
            event = parser.next()
        }

        return ParsedBodyResult(
            markdown = markdownLines.joinToString("\n\n"),
            tablesCount = tablesCount,
            mathCount = mathCount,
            blocks = outBlocks
        )
    }

    private data class ParagraphResult(
        val text: String,
        val headingTitle: String?,
        val mathCount: Int
    )

    private fun readParagraph(
        parser: XmlPullParser,
        hyperlinks: Map<String, String>,
        orderedNumIds: Set<String>,
        listCounters: MutableMap<String, Int>
    ): ParagraphResult {
        val sb = StringBuilder()
        var styleName = ""
        var numId: String? = null
        var ilvl = 0
        var mathCount = 0

        var inRun = false
        var runBold = false
        var runItalic = false
        val runBuffer = StringBuilder()

        var activeHyperlinkUrl: String? = null
        val hyperlinkTextBuffer = StringBuilder()

        fun flushRun() {
            val txt = runBuffer.toString()
            runBuffer.clear()
            if (txt.isEmpty()) return
            val formatted = when {
                runBold && runItalic && txt.isNotBlank() -> "***$txt***"
                runBold && txt.isNotBlank() -> "**$txt**"
                runItalic && txt.isNotBlank() -> "*$txt*"
                else -> txt
            }
            if (activeHyperlinkUrl != null) {
                hyperlinkTextBuffer.append(formatted)
            } else {
                sb.append(formatted)
            }
        }

        var depth = 1
        while (depth > 0) {
            val event = parser.next()
            if (event == XmlPullParser.END_DOCUMENT) break
            when (event) {
                XmlPullParser.START_TAG -> {
                    depth++
                    when (parser.name) {
                        "pStyle" -> styleName = attrByLocalName(parser, "val").orEmpty()
                        "numId" -> numId = attrByLocalName(parser, "val")
                        "ilvl" -> ilvl = attrByLocalName(parser, "val")?.toIntOrNull() ?: 0
                        "hyperlink" -> {
                            val relId = attrByLocalName(parser, "id")
                            activeHyperlinkUrl = relId?.let { hyperlinks[it] }
                            hyperlinkTextBuffer.clear()
                        }
                        "r" -> {
                            inRun = true
                            runBold = false
                            runItalic = false
                            runBuffer.clear()
                        }
                        "b" -> if (inRun) {
                            val v = attrByLocalName(parser, "val")
                            runBold = v != "0" && !v.equals("false", ignoreCase = true)
                        }
                        "i" -> if (inRun) {
                            val v = attrByLocalName(parser, "val")
                            runItalic = v != "0" && !v.equals("false", ignoreCase = true)
                        }
                        "t" -> if (inRun) {
                            runBuffer.append(parser.nextText())
                            depth-- // nextText() consumed END_TAG
                        }
                        "tab" -> if (inRun) runBuffer.append("  ")
                        "br" -> if (inRun) runBuffer.append("\n")
                        "oMath", "oMathPara" -> {
                            flushRun()
                            val mathExpr = readOmmlMath(parser)
                            depth-- // readOmmlMath consumed END_TAG
                            if (mathExpr.isNotBlank()) {
                                mathCount++
                                if (activeHyperlinkUrl != null) {
                                    hyperlinkTextBuffer.append(" $$mathExpr$ ")
                                } else {
                                    sb.append(" $$mathExpr$ ")
                                }
                            }
                        }
                    }
                }
                XmlPullParser.END_TAG -> {
                    when (parser.name) {
                        "r" -> {
                            flushRun()
                            inRun = false
                        }
                        "hyperlink" -> {
                            val linkText = hyperlinkTextBuffer.toString().trim()
                            val url = activeHyperlinkUrl
                            if (linkText.isNotEmpty() && !url.isNullOrBlank()) {
                                sb.append("[$linkText]($url)")
                            } else if (linkText.isNotEmpty()) {
                                sb.append(linkText)
                            }
                            activeHyperlinkUrl = null
                            hyperlinkTextBuffer.clear()
                        }
                    }
                    depth--
                }
            }
        }

        val rawText = sb.toString().trim()
        if (rawText.isEmpty()) return ParagraphResult("", null, mathCount)

        val lowerStyle = styleName.lowercase(Locale.ROOT)
        val headingLevel = when {
            lowerStyle == "title" || lowerStyle == "heading1" || lowerStyle == "heading 1" -> 1
            lowerStyle == "subtitle" || lowerStyle == "heading2" || lowerStyle == "heading 2" -> 2
            lowerStyle.startsWith("heading") -> 3
            else -> 0
        }

        if (headingLevel > 0) {
            val cleanHeading = rawText.replace("**", "").trim()
            val prefix = "#".repeat(headingLevel)
            return ParagraphResult("$prefix $cleanHeading", cleanHeading, mathCount)
        }

        if (!numId.isNullOrBlank() && numId != "0") {
            val indent = "  ".repeat(ilvl.coerceIn(0, 3))
            return if (numId in orderedNumIds) {
                val counterKey = "$numId:$ilvl"
                val nextNum = (listCounters[counterKey] ?: 0) + 1
                listCounters[counterKey] = nextNum
                ParagraphResult("$indent$nextNum. $rawText", null, mathCount)
            } else {
                ParagraphResult("$indent- $rawText", null, mathCount)
            }
        }

        return ParagraphResult(rawText, null, mathCount)
    }

    private data class TableResult(val markdown: String, val mathCount: Int)

    private fun readTable(
        parser: XmlPullParser,
        hyperlinks: Map<String, String>
    ): TableResult {
        val rows = mutableListOf<List<String>>()
        var currentRow = mutableListOf<String>()
        var currentCellLines = mutableListOf<String>()
        var mathCount = 0
        val dummyCounters = mutableMapOf<String, Int>()

        var depth = 1
        while (depth > 0) {
            val event = parser.next()
            if (event == XmlPullParser.END_DOCUMENT) break
            when (event) {
                XmlPullParser.START_TAG -> {
                    depth++
                    when (parser.name) {
                        "tr" -> currentRow = mutableListOf()
                        "tc" -> currentCellLines = mutableListOf()
                        "p" -> {
                            val p = readParagraph(parser, hyperlinks, emptySet(), dummyCounters)
                            depth-- // readParagraph consumed </p>
                            mathCount += p.mathCount
                            val cleaned = p.text.replace("\n", " ").replace("|", "\\|").trim()
                            if (cleaned.isNotEmpty()) currentCellLines += cleaned
                        }
                    }
                }
                XmlPullParser.END_TAG -> {
                    when (parser.name) {
                        "tc" -> currentRow += currentCellLines.joinToString(" ")
                        "tr" -> if (currentRow.isNotEmpty()) rows += currentRow
                    }
                    depth--
                }
            }
        }

        if (rows.isEmpty()) return TableResult("", mathCount)
        val colCount = rows.maxOf { it.size }.coerceAtLeast(1)
        val md = StringBuilder()
        rows.forEachIndexed { idx, row ->
            val padded = (0 until colCount).map { i -> row.getOrNull(i).orEmpty() }
            md.append("| ").append(padded.joinToString(" | ")).appendLine(" |")
            if (idx == 0) {
                md.append("| ").append((0 until colCount).joinToString(" | ") { "---" }).appendLine(" |")
            }
        }
        return TableResult(md.toString().trim(), mathCount)
    }

    /**
     * Converts Office Math Markup Language (OMML) elements into clean mathematical expressions.
     */
    private fun readOmmlMath(parser: XmlPullParser): String {
        val sb = StringBuilder()
        var depth = 1
        while (depth > 0) {
            val event = parser.next()
            if (event == XmlPullParser.END_DOCUMENT) break
            when (event) {
                XmlPullParser.START_TAG -> {
                    depth++
                    when (parser.name) {
                        "t" -> {
                            sb.append(parser.nextText())
                            depth--
                        }
                        "f" -> {
                            sb.append(readOmmlFraction(parser))
                            depth--
                        }
                        "rad" -> {
                            sb.append(readOmmlRadical(parser))
                            depth--
                        }
                        "sSup" -> {
                            sb.append(readOmmlScript(parser, isSuper = true))
                            depth--
                        }
                        "sSub" -> {
                            sb.append(readOmmlScript(parser, isSuper = false))
                            depth--
                        }
                    }
                }
                XmlPullParser.END_TAG -> depth--
            }
        }
        return sb.toString().replace(Regex("\\s+"), " ").trim()
    }

    private fun readOmmlFraction(parser: XmlPullParser): String {
        var num = ""
        var den = ""
        var depth = 1
        while (depth > 0) {
            val event = parser.next()
            if (event == XmlPullParser.END_DOCUMENT) break
            when (event) {
                XmlPullParser.START_TAG -> {
                    depth++
                    when (parser.name) {
                        "num" -> { num = readOmmlMath(parser); depth-- }
                        "den" -> { den = readOmmlMath(parser); depth-- }
                    }
                }
                XmlPullParser.END_TAG -> depth--
            }
        }
        return if (num.isNotEmpty() || den.isNotEmpty()) "($num)/($den)" else ""
    }

    private fun readOmmlRadical(parser: XmlPullParser): String {
        var deg = ""
        var expr = ""
        var depth = 1
        while (depth > 0) {
            val event = parser.next()
            if (event == XmlPullParser.END_DOCUMENT) break
            when (event) {
                XmlPullParser.START_TAG -> {
                    depth++
                    when (parser.name) {
                        "deg" -> { deg = readOmmlMath(parser); depth-- }
                        "e" -> { expr = readOmmlMath(parser); depth-- }
                    }
                }
                XmlPullParser.END_TAG -> depth--
            }
        }
        return if (deg.isNotBlank()) "($expr)^(1/$deg)" else "√($expr)"
    }

    private fun readOmmlScript(parser: XmlPullParser, isSuper: Boolean): String {
        var base = ""
        var script = ""
        var depth = 1
        while (depth > 0) {
            val event = parser.next()
            if (event == XmlPullParser.END_DOCUMENT) break
            when (event) {
                XmlPullParser.START_TAG -> {
                    depth++
                    when (parser.name) {
                        "e" -> { base = readOmmlMath(parser); depth-- }
                        "sup", "sub" -> { script = readOmmlMath(parser); depth-- }
                    }
                }
                XmlPullParser.END_TAG -> depth--
            }
        }
        val op = if (isSuper) "^" else "_"
        return if (script.isNotBlank()) "$base$op($script)" else base
    }

    private fun buildSections(blocks: List<BodyBlock>, estimatedPages: Int): List<DocxSection> {
        if (blocks.isEmpty()) return emptyList()
        val sections = mutableListOf<DocxSection>()
        var currentHeading = "Introduction"
        val currentBuf = StringBuilder()
        var charOffset = 0
        val totalChars = blocks.sumOf { it.text.length }.coerceAtLeast(1)

        fun flush() {
            val txt = currentBuf.toString().trim()
            if (txt.isNotEmpty()) {
                val approxPage = ((charOffset.toDouble() / totalChars.toDouble()) * estimatedPages)
                    .toInt()
                    .coerceIn(1, estimatedPages)
                sections += DocxSection(
                    title = currentHeading,
                    content = txt,
                    approximatePage = approxPage
                )
            }
            currentBuf.clear()
        }

        for (block in blocks) {
            if (block.heading != null && currentBuf.length > 200) {
                flush()
                currentHeading = block.heading
            } else if (block.heading != null && currentBuf.isEmpty()) {
                currentHeading = block.heading
            }

            if (currentBuf.length + block.text.length > 1600 && currentBuf.isNotEmpty()) {
                flush()
            }
            if (currentBuf.isNotEmpty()) currentBuf.append("\n\n")
            currentBuf.append(block.text)
            charOffset += block.text.length
        }
        flush()
        return sections
    }

    private fun attrByLocalName(parser: XmlPullParser, localName: String): String? {
        for (i in 0 until parser.attributeCount) {
            if (parser.getAttributeName(i) == localName) {
                return parser.getAttributeValue(i)
            }
        }
        return null
    }
}
