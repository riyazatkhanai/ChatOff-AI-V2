package com.chatoff.ai.export

import com.chatoff.ai.documents.DocxParser
import com.chatoff.ai.ui.components.DetectedTextDirection
import com.chatoff.ai.ui.components.TextDirectionUtils
import com.chatoff.ai.visuals.EducationalVisualCanvasRenderer
import com.chatoff.ai.visuals.EducationalVisualSpec
import com.chatoff.ai.visuals.VisualPayload
import java.io.File
import java.io.FileOutputStream
import java.nio.charset.StandardCharsets
import java.util.zip.ZipEntry
import java.util.zip.ZipFile
import java.util.zip.ZipOutputStream

data class DocumentValidationResult(
    val isValid: Boolean,
    val errorMessage: String? = null
)

private data class EmbeddedVisualAsset(
    val relId: String,
    val zipPath: String,
    val targetPath: String,
    val pngBytes: ByteArray,
    val widthEmu: Long,
    val heightEmu: Long,
    val docPrId: Int
)

/**
 * Pure-Kotlin OOXML (.docx) generator producing genuine, editable Microsoft Word files:
 * - Strict XML 1.0 compliant prologs (zero leading whitespace before `<?xml ...?>`).
 * - Configurable A4 / Letter page dimensions & clean 1-inch margins.
 * - Professional Title, optional Subtitle, Heading 1–4 hierarchy, bold/italic/underline/strike/code runs.
 * - True Word numbered & bulleted lists (word/numbering.xml).
 * - Styled tables with emerald header shading, repeating headers, column alignment, borders, and cell margins.
 * - Shaded mathematical equation, code, and educational callout boxes.
 * - Embedded high-resolution PNG educational visuals (`word/media/visual_N.png`) with structured fallback.
 * - Running header and dynamic Word page-numbering footer ("Page X of Y").
 * - Native Urdu/Arabic RTL support (<w:bidi/> + <w:rtl/> + right alignment) alongside English LTR.
 * - Mandatory post-generation validation via [validateDocx].
 */
object DocxGenerator {

    private const val XML_PROLOG = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>"
    private const val COLOR_PRIMARY = "059669"
    private const val COLOR_NAVY = "0F172A"
    private const val COLOR_MUTED = "475569"
    private const val COLOR_BORDER = "CBD5E1"
    private const val COLOR_MINT_BG = "ECF7F1"
    private const val COLOR_CODE_BG = "F1F5F9"
    private const val COLOR_AMBER_BG = "FFFBEB"
    private const val COLOR_AMBER_ACCENT = "B45309"
    private const val COLOR_BLUE_BG = "F0F9FF"
    private const val COLOR_BLUE_ACCENT = "0369A1"
    private const val COLOR_INDIGO_BG = "F5F7FF"
    private const val COLOR_INDIGO_ACCENT = "4338CA"
    private const val MARGIN_TWIPS = 1440 // 1 inch

    fun generate(document: StructuredDocument, outputFile: File): File {
        outputFile.parentFile?.mkdirs()

        val embeddedVisuals = mutableListOf<EmbeddedVisualAsset>()
        val visualAssetByIndex = mutableMapOf<Int, EmbeddedVisualAsset>()
        var nextImgNum = 1

        document.blocks.forEachIndexed { blockIdx, block ->
            if (block is DocBlock.Visual) {
                val png = EducationalVisualCanvasRenderer.renderToPngBytes(
                    spec = block.spec,
                    widthPx = 1120,
                    heightPx = 680
                )
                if (png != null && png.size > 64) {
                    val relId = "rIdImg$nextImgNum"
                    val fileName = "visual_$nextImgNum.png"
                    val asset = EmbeddedVisualAsset(
                        relId = relId,
                        zipPath = "word/media/$fileName",
                        targetPath = "media/$fileName",
                        pngBytes = png,
                        // 5.8 inches wide x 3.52 inches tall in EMU (914400 EMU = 1 inch)
                        widthEmu = 5_303_520L,
                        heightEmu = 3_218_688L,
                        docPrId = 100 + nextImgNum
                    )
                    embeddedVisuals += asset
                    visualAssetByIndex[blockIdx] = asset
                    nextImgNum++
                }
            }
        }

        ZipOutputStream(FileOutputStream(outputFile)).use { zos ->
            writeXmlEntry(zos, "[Content_Types].xml", buildContentTypesXml(hasPngMedia = embeddedVisuals.isNotEmpty()))
            writeXmlEntry(zos, "_rels/.rels", buildRootRelsXml())
            writeXmlEntry(zos, "word/_rels/document.xml.rels", buildDocumentRelsXml(embeddedVisuals))
            writeXmlEntry(zos, "word/styles.xml", buildStylesXml())
            writeXmlEntry(zos, "word/numbering.xml", buildNumberingXml())
            writeXmlEntry(zos, "word/header1.xml", buildHeaderXml(document.title))
            writeXmlEntry(zos, "word/footer1.xml", buildFooterXml())
            embeddedVisuals.forEach { asset ->
                writeBinaryEntry(zos, asset.zipPath, asset.pngBytes)
            }
            writeXmlEntry(zos, "word/document.xml", buildDocumentXml(document, visualAssetByIndex))
        }

        val validation = validateDocx(outputFile)
        if (!validation.isValid) {
            outputFile.delete()
            throw IllegalStateException(
                validation.errorMessage ?: "Generated Word document failed integrity validation."
            )
        }
        return outputFile
    }

    fun validateDocx(file: File): DocumentValidationResult {
        if (!file.exists() || file.length() < 400L) {
            return DocumentValidationResult(false, "Generated DOCX file is missing or empty.")
        }
        return try {
            // Verify critical OOXML zip entries exist and start cleanly with `<?xml` (zero leading whitespace)
            ZipFile(file).use { zip ->
                val requiredXml = listOf(
                    "[Content_Types].xml",
                    "_rels/.rels",
                    "word/_rels/document.xml.rels",
                    "word/document.xml",
                    "word/styles.xml"
                )
                for (entryPath in requiredXml) {
                    val entry = zip.getEntry(entryPath)
                        ?: return DocumentValidationResult(false, "Generated DOCX missing required part: $entryPath")
                    val text = zip.getInputStream(entry).bufferedReader(StandardCharsets.UTF_8).use { it.readText() }
                    if (!text.startsWith("<?xml")) {
                        return DocumentValidationResult(
                            false,
                            "Generated DOCX XML part $entryPath has invalid prolog."
                        )
                    }
                }
            }

            val parsed = DocxParser.parse(file.readBytes())
            if (parsed.extractedMarkdown.isBlank()) {
                DocumentValidationResult(false, "Generated DOCX document contains no readable text.")
            } else {
                DocumentValidationResult(true)
            }
        } catch (t: Throwable) {
            DocumentValidationResult(false, "Generated DOCX failed XML validation: ${t.message}")
        }
    }

    private fun writeXmlEntry(zos: ZipOutputStream, path: String, content: String) {
        val cleanContent = content.trimStart()
        val entry = ZipEntry(path)
        zos.putNextEntry(entry)
        zos.write(cleanContent.toByteArray(StandardCharsets.UTF_8))
        zos.closeEntry()
    }

    private fun writeBinaryEntry(zos: ZipOutputStream, path: String, bytes: ByteArray) {
        val entry = ZipEntry(path)
        zos.putNextEntry(entry)
        zos.write(bytes)
        zos.closeEntry()
    }

    private fun buildContentTypesXml(hasPngMedia: Boolean): String {
        val sb = StringBuilder()
        sb.appendLine(XML_PROLOG)
        sb.appendLine("<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\">")
        sb.appendLine("  <Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/>")
        sb.appendLine("  <Default Extension=\"xml\" ContentType=\"application/xml\"/>")
        if (hasPngMedia) {
            sb.appendLine("  <Default Extension=\"png\" ContentType=\"image/png\"/>")
        }
        sb.appendLine("  <Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/>")
        sb.appendLine("  <Override PartName=\"/word/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml\"/>")
        sb.appendLine("  <Override PartName=\"/word/numbering.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml\"/>")
        sb.appendLine("  <Override PartName=\"/word/header1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml\"/>")
        sb.appendLine("  <Override PartName=\"/word/footer1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml\"/>")
        sb.append("</Types>")
        return sb.toString()
    }

    private fun buildRootRelsXml(): String = buildString {
        appendLine(XML_PROLOG)
        appendLine("<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">")
        appendLine("  <Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"word/document.xml\"/>")
        append("</Relationships>")
    }

    private fun buildDocumentRelsXml(visuals: List<EmbeddedVisualAsset>): String = buildString {
        appendLine(XML_PROLOG)
        appendLine("<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">")
        appendLine("  <Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles\" Target=\"styles.xml\"/>")
        appendLine("  <Relationship Id=\"rId2\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering\" Target=\"numbering.xml\"/>")
        appendLine("  <Relationship Id=\"rId3\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/header\" Target=\"header1.xml\"/>")
        appendLine("  <Relationship Id=\"rId4\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer\" Target=\"footer1.xml\"/>")
        visuals.forEach { asset ->
            appendLine("  <Relationship Id=\"${asset.relId}\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/image\" Target=\"${asset.targetPath}\"/>")
        }
        append("</Relationships>")
    }

    private fun buildStylesXml(): String = buildString {
        appendLine(XML_PROLOG)
        appendLine("<w:styles xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\">")
        appendLine("  <w:docDefaults>")
        appendLine("    <w:rPrDefault><w:rPr><w:rFonts w:ascii=\"Calibri\" w:hAnsi=\"Calibri\" w:cs=\"Noto Naskh Arabic\"/><w:color w:val=\"$COLOR_NAVY\"/><w:sz w:val=\"22\"/><w:szCs w:val=\"24\"/></w:rPr></w:rPrDefault>")
        appendLine("    <w:pPrDefault><w:pPr><w:spacing w:after=\"140\" w:line=\"276\" w:lineRule=\"auto\"/></w:pPr></w:pPrDefault>")
        appendLine("  </w:docDefaults>")
        appendLine("  <w:style w:type=\"paragraph\" w:default=\"1\" w:styleId=\"Normal\"><w:name w:val=\"Normal\"/></w:style>")
        appendLine("  <w:style w:type=\"paragraph\" w:styleId=\"Title\"><w:name w:val=\"Title\"/><w:pPr><w:spacing w:before=\"0\" w:after=\"80\"/></w:pPr><w:rPr><w:b/><w:color w:val=\"$COLOR_NAVY\"/><w:sz w:val=\"40\"/><w:szCs w:val=\"40\"/></w:rPr></w:style>")
        appendLine("  <w:style w:type=\"paragraph\" w:styleId=\"Heading1\"><w:name w:val=\"heading 1\"/><w:pPr><w:keepNext/><w:spacing w:before=\"240\" w:after=\"100\"/></w:pPr><w:rPr><w:b/><w:color w:val=\"$COLOR_PRIMARY\"/><w:sz w:val=\"32\"/><w:szCs w:val=\"32\"/></w:rPr></w:style>")
        appendLine("  <w:style w:type=\"paragraph\" w:styleId=\"Heading2\"><w:name w:val=\"heading 2\"/><w:pPr><w:keepNext/><w:spacing w:before=\"200\" w:after=\"80\"/></w:pPr><w:rPr><w:b/><w:color w:val=\"$COLOR_NAVY\"/><w:sz w:val=\"26\"/><w:szCs w:val=\"26\"/></w:rPr></w:style>")
        appendLine("  <w:style w:type=\"paragraph\" w:styleId=\"Heading3\"><w:name w:val=\"heading 3\"/><w:pPr><w:keepNext/><w:spacing w:before=\"160\" w:after=\"60\"/></w:pPr><w:rPr><w:b/><w:color w:val=\"$COLOR_MUTED\"/><w:sz w:val=\"24\"/><w:szCs w:val=\"24\"/></w:rPr></w:style>")
        appendLine("  <w:style w:type=\"paragraph\" w:styleId=\"Heading4\"><w:name w:val=\"heading 4\"/><w:pPr><w:keepNext/><w:spacing w:before=\"120\" w:after=\"40\"/></w:pPr><w:rPr><w:b/><w:color w:val=\"$COLOR_NAVY\"/><w:sz w:val=\"22\"/><w:szCs w:val=\"22\"/></w:rPr></w:style>")
        append("</w:styles>")
    }

    private fun buildNumberingXml(): String = buildString {
        appendLine(XML_PROLOG)
        appendLine("<w:numbering xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\">")
        appendLine("  <w:abstractNum w:abstractNumId=\"1\"><w:lvl w:ilvl=\"0\"><w:start w:val=\"1\"/><w:numFmt w:val=\"bullet\"/><w:lvlText w:val=\"•\"/><w:lvlJc w:val=\"left\"/><w:pPr><w:ind w:left=\"540\" w:hanging=\"270\"/></w:pPr></w:lvl></w:abstractNum>")
        appendLine("  <w:abstractNum w:abstractNumId=\"2\"><w:lvl w:ilvl=\"0\"><w:start w:val=\"1\"/><w:numFmt w:val=\"decimal\"/><w:lvlText w:val=\"%1.\"/><w:lvlJc w:val=\"left\"/><w:pPr><w:ind w:left=\"540\" w:hanging=\"270\"/></w:pPr></w:lvl></w:abstractNum>")
        appendLine("  <w:num w:numId=\"1\"><w:abstractNumId w:val=\"1\"/></w:num>")
        appendLine("  <w:num w:numId=\"2\"><w:abstractNumId w:val=\"2\"/></w:num>")
        append("</w:numbering>")
    }

    private fun buildHeaderXml(title: String): String = buildString {
        appendLine(XML_PROLOG)
        appendLine("<w:hdr xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\">")
        append("  <w:p><w:pPr><w:jc w:val=\"right\"/></w:pPr><w:r><w:rPr><w:color w:val=\"$COLOR_MUTED\"/><w:sz w:val=\"18\"/></w:rPr>")
        append("<w:t xml:space=\"preserve\">${escapeXml(title.take(72))}</w:t></w:r></w:p>\n")
        append("</w:hdr>")
    }

    private fun buildFooterXml(): String = buildString {
        appendLine(XML_PROLOG)
        appendLine("<w:ftr xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\">")
        appendLine("  <w:p><w:pPr><w:jc w:val=\"center\"/></w:pPr>")
        appendLine("    <w:r><w:rPr><w:color w:val=\"$COLOR_MUTED\"/><w:sz w:val=\"18\"/></w:rPr><w:t xml:space=\"preserve\">Page </w:t></w:r>")
        appendLine("    <w:r><w:fldChar w:fldCharType=\"begin\"/></w:r><w:r><w:instrText xml:space=\"preserve\"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType=\"separate\"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType=\"end\"/></w:r>")
        appendLine("    <w:r><w:rPr><w:color w:val=\"$COLOR_MUTED\"/><w:sz w:val=\"18\"/></w:rPr><w:t xml:space=\"preserve\"> of </w:t></w:r>")
        appendLine("    <w:r><w:fldChar w:fldCharType=\"begin\"/></w:r><w:r><w:instrText xml:space=\"preserve\"> NUMPAGES </w:instrText></w:r><w:r><w:fldChar w:fldCharType=\"separate\"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType=\"end\"/></w:r>")
        appendLine("  </w:p>")
        append("</w:ftr>")
    }

    private fun buildDocumentXml(
        document: StructuredDocument,
        visualAssets: Map<Int, EmbeddedVisualAsset>
    ): String {
        val body = StringBuilder()
        val titleDir = TextDirectionUtils.detectDirection(document.title)
        val contentWidthTwips = document.pageSize.docxWidthTwips - (MARGIN_TWIPS * 2)

        // Document Title
        val isTitleRtl = titleDir == DetectedTextDirection.RTL
        if (document.subtitle.isBlank()) {
            // Put the clean emerald accent border right beneath the title when no subtitle is needed
            body.append("<w:p><w:pPr><w:pStyle w:val=\"Title\"/>")
            if (isTitleRtl) body.append("<w:bidi/><w:jc w:val=\"right\"/>")
            body.append("<w:pBdr><w:bottom w:val=\"single\" w:sz=\"12\" w:space=\"6\" w:color=\"$COLOR_PRIMARY\"/></w:pBdr>")
            body.append("<w:spacing w:after=\"220\"/></w:pPr>")
            body.append(renderRunXml(InlineRun(document.title, bold = true), isTitleRtl))
            body.append("</w:p>")
        } else {
            body.append(
                renderParagraphXml(
                    runs = listOf(InlineRun(document.title, bold = true)),
                    direction = titleDir,
                    styleId = "Title"
                )
            )
            body.append("<w:p><w:pPr>")
            if (isTitleRtl) body.append("<w:bidi/><w:jc w:val=\"right\"/>")
            body.append("<w:pBdr><w:bottom w:val=\"single\" w:sz=\"12\" w:space=\"6\" w:color=\"$COLOR_PRIMARY\"/></w:pBdr>")
            body.append("<w:spacing w:after=\"220\"/></w:pPr>")
            body.append("<w:r><w:rPr><w:color w:val=\"$COLOR_MUTED\"/><w:sz w:val=\"20\"/></w:rPr>")
            body.append("<w:t xml:space=\"preserve\">${escapeXml(document.subtitle)}</w:t></w:r></w:p>")
        }

        document.blocks.forEachIndexed { blockIdx, block ->
            when (block) {
                is DocBlock.Heading -> {
                    val style = when (block.level) {
                        1 -> "Heading1"
                        2 -> "Heading2"
                        3 -> "Heading3"
                        else -> "Heading4"
                    }
                    body.append(renderParagraphXml(block.runs, block.direction, styleId = style))
                }

                is DocBlock.Paragraph -> {
                    body.append(renderParagraphXml(block.runs, block.direction))
                }

                is DocBlock.BulletList -> {
                    block.items.forEach { (runs, dir) ->
                        body.append(renderParagraphXml(runs, dir, numId = 1))
                    }
                }

                is DocBlock.NumberedList -> {
                    block.items.forEach { (runs, dir) ->
                        body.append(renderParagraphXml(runs, dir, numId = 2))
                    }
                }

                is DocBlock.QuoteBlock -> {
                    val isRtl = block.direction == DetectedTextDirection.RTL
                    body.append("<w:p><w:pPr>")
                    if (isRtl) body.append("<w:bidi/><w:jc w:val=\"right\"/>")
                    body.append("<w:ind w:left=\"360\" w:right=\"240\"/>")
                    body.append("<w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"$COLOR_MINT_BG\"/>")
                    body.append("<w:pBdr><w:left w:val=\"single\" w:sz=\"18\" w:space=\"8\" w:color=\"$COLOR_PRIMARY\"/></w:pBdr>")
                    body.append("</w:pPr>")
                    block.runs.forEach { run ->
                        body.append(renderRunXml(run.copy(italic = true), isRtl))
                    }
                    body.append("</w:p>")
                }

                is DocBlock.Callout -> {
                    val isRtl = block.direction == DetectedTextDirection.RTL
                    val (bg, accent) = when (block.variant) {
                        "WARNING" -> COLOR_AMBER_BG to COLOR_AMBER_ACCENT
                        "TIP" -> COLOR_BLUE_BG to COLOR_BLUE_ACCENT
                        "SUMMARY" -> COLOR_INDIGO_BG to COLOR_INDIGO_ACCENT
                        else -> COLOR_MINT_BG to COLOR_PRIMARY
                    }
                    body.append("<w:p><w:pPr>")
                    if (isRtl) body.append("<w:bidi/><w:jc w:val=\"right\"/>")
                    body.append("<w:ind w:left=\"220\" w:right=\"180\"/>")
                    body.append("<w:spacing w:before=\"100\" w:after=\"140\"/>")
                    body.append("<w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"$bg\"/>")
                    body.append("<w:pBdr><w:left w:val=\"single\" w:sz=\"18\" w:space=\"8\" w:color=\"$accent\"/></w:pBdr>")
                    body.append("</w:pPr>")
                    body.append("<w:r><w:rPr><w:b/><w:bCs/><w:color w:val=\"$accent\"/></w:rPr><w:t xml:space=\"preserve\">${escapeXml(block.label.uppercase())}: </w:t></w:r>")
                    block.runs.forEach { run ->
                        body.append(renderRunXml(run, isRtl))
                    }
                    body.append("</w:p>")
                }

                is DocBlock.MathBlock -> {
                    val sourceLatex = (block.latex ?: block.expression).trim()
                    val omml = LatexToOmmlConverter.convert(sourceLatex, display = true)
                    body.append("<w:p><w:pPr>")
                    body.append("<w:keepLines/>")
                    body.append("<w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"$COLOR_MINT_BG\"/>")
                    body.append("<w:pBdr>")
                    body.append("<w:top w:val=\"single\" w:sz=\"4\" w:space=\"6\" w:color=\"$COLOR_BORDER\"/>")
                    body.append("<w:bottom w:val=\"single\" w:sz=\"4\" w:space=\"6\" w:color=\"$COLOR_BORDER\"/>")
                    body.append("<w:left w:val=\"single\" w:sz=\"16\" w:space=\"8\" w:color=\"$COLOR_PRIMARY\"/>")
                    body.append("<w:right w:val=\"single\" w:sz=\"4\" w:space=\"6\" w:color=\"$COLOR_BORDER\"/>")
                    body.append("</w:pBdr>")
                    body.append("<w:spacing w:before=\"120\" w:after=\"160\"/>")
                    body.append("<w:ind w:left=\"200\" w:right=\"200\"/>")
                    body.append("<w:jc w:val=\"center\"/>")
                    body.append("</w:pPr>")
                    body.append(omml)
                    body.append("</w:p>")
                }

                is DocBlock.CodeBlock -> {
                    val codeLines = block.code.split("\n")
                    body.append("<w:p><w:pPr>")
                    body.append("<w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"$COLOR_CODE_BG\"/>")
                    body.append("<w:spacing w:before=\"100\" w:after=\"140\" w:line=\"240\" w:lineRule=\"auto\"/>")
                    body.append("<w:ind w:left=\"180\" w:right=\"180\"/>")
                    body.append("</w:pPr>")
                    codeLines.forEachIndexed { idx, line ->
                        body.append(
                            "<w:r><w:rPr><w:rFonts w:ascii=\"Courier New\" w:hAnsi=\"Courier New\"/><w:sz w:val=\"19\"/></w:rPr>" +
                                "<w:t xml:space=\"preserve\">${escapeXml(line)}</w:t></w:r>"
                        )
                        if (idx < codeLines.lastIndex) {
                            body.append("<w:r><w:br/></w:r>")
                        }
                    }
                    body.append("</w:p>")
                }

                is DocBlock.Table -> {
                    body.append(renderTableXml(block, contentWidthTwips))
                }

                is DocBlock.Visual -> {
                    val asset = visualAssets[blockIdx]
                    body.append(renderVisualXml(block.spec, asset))
                }

                DocBlock.PageBreak -> {
                    body.append("<w:p><w:r><w:br w:type=\"page\"/></w:r></w:p>")
                }
            }
        }

        val pgW = document.pageSize.docxWidthTwips
        val pgH = document.pageSize.docxHeightTwips

        // Construct document.xml starting STRICTLY at column 0 with XML_PROLOG
        return buildString {
            appendLine(XML_PROLOG)
            append("<w:document xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\" ")
            append("xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\" ")
            append("xmlns:m=\"http://schemas.openxmlformats.org/officeDocument/2006/math\" ")
            append("xmlns:wp=\"http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing\" ")
            append("xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" ")
            appendLine("xmlns:pic=\"http://schemas.openxmlformats.org/drawingml/2006/picture\">")
            appendLine("  <w:body>")
            append(body)
            appendLine()
            appendLine("    <w:sectPr>")
            appendLine("      <w:headerReference w:type=\"default\" r:id=\"rId3\"/>")
            appendLine("      <w:footerReference w:type=\"default\" r:id=\"rId4\"/>")
            appendLine("      <w:pgSz w:w=\"$pgW\" w:h=\"$pgH\"/>")
            appendLine("      <w:pgMar w:top=\"$MARGIN_TWIPS\" w:right=\"$MARGIN_TWIPS\" w:bottom=\"$MARGIN_TWIPS\" w:left=\"$MARGIN_TWIPS\" w:header=\"720\" w:footer=\"720\" w:gutter=\"0\"/>")
            appendLine("    </w:sectPr>")
            appendLine("  </w:body>")
            append("</w:document>")
        }
    }

    private fun renderVisualXml(spec: EducationalVisualSpec, asset: EmbeddedVisualAsset?): String {
        val sb = StringBuilder()
        // Figure heading
        sb.append("<w:p><w:pPr><w:keepNext/><w:spacing w:before=\"160\" w:after=\"60\"/></w:pPr>")
        sb.append("<w:r><w:rPr><w:b/><w:color w:val=\"$COLOR_PRIMARY\"/><w:sz w:val=\"20\"/></w:rPr>")
        sb.append("<w:t xml:space=\"preserve\">${escapeXml(spec.category.displayLabel.uppercase())}: </w:t></w:r>")
        sb.append("<w:r><w:rPr><w:b/><w:color w:val=\"$COLOR_NAVY\"/><w:sz w:val=\"22\"/></w:rPr>")
        sb.append("<w:t xml:space=\"preserve\">${escapeXml(spec.title)}</w:t></w:r></w:p>")

        if (asset != null) {
            val cx = asset.widthEmu
            val cy = asset.heightEmu
            val id = asset.docPrId
            sb.append("<w:p><w:pPr><w:jc w:val=\"center\"/><w:keepNext/><w:spacing w:before=\"40\" w:after=\"80\"/></w:pPr><w:r><w:drawing>")
            sb.append("<wp:inline distT=\"0\" distB=\"0\" distL=\"0\" distR=\"0\">")
            sb.append("<wp:extent cx=\"$cx\" cy=\"$cy\"/>")
            sb.append("<wp:docPr id=\"$id\" name=\"${escapeXml(spec.title.take(40))}\" descr=\"${escapeXml(spec.accessibilityDescription)}\"/>")
            sb.append("<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect=\"1\"/></wp:cNvGraphicFramePr>")
            sb.append("<a:graphic><a:graphicData uri=\"http://schemas.openxmlformats.org/drawingml/2006/picture\">")
            sb.append("<pic:pic>")
            sb.append("<pic:nvPicPr><pic:cNvPr id=\"$id\" name=\"visual_$id.png\"/><pic:cNvPicPr/></pic:nvPicPr>")
            sb.append("<pic:blipFill><a:blip r:embed=\"${asset.relId}\"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>")
            sb.append("<pic:spPr><a:xfrm><a:off x=\"0\" y=\"0\"/><a:ext cx=\"$cx\" cy=\"$cy\"/></a:xfrm><a:prstGeom prst=\"rect\"><a:avLst/></a:prstGeom></pic:spPr>")
            sb.append("</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>")
        } else {
            val summary = summarizeVisualPayload(spec)
            sb.append("<w:p><w:pPr><w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"$COLOR_MINT_BG\"/>")
            sb.append("<w:pBdr><w:top w:val=\"single\" w:sz=\"4\" w:space=\"6\" w:color=\"$COLOR_BORDER\"/>")
            sb.append("<w:bottom w:val=\"single\" w:sz=\"4\" w:space=\"6\" w:color=\"$COLOR_BORDER\"/>")
            sb.append("<w:left w:val=\"single\" w:sz=\"12\" w:space=\"8\" w:color=\"$COLOR_PRIMARY\"/>")
            sb.append("<w:right w:val=\"single\" w:sz=\"4\" w:space=\"6\" w:color=\"$COLOR_BORDER\"/></w:pBdr>")
            sb.append("<w:spacing w:before=\"60\" w:after=\"80\"/><w:ind w:left=\"180\" w:right=\"180\"/></w:pPr>")
            sb.append("<w:r><w:rPr><w:color w:val=\"$COLOR_NAVY\"/><w:sz w:val=\"20\"/></w:rPr>")
            sb.append("<w:t xml:space=\"preserve\">${escapeXml(summary)}</w:t></w:r></w:p>")
        }

        if (spec.description.isNotBlank()) {
            sb.append("<w:p><w:pPr><w:jc w:val=\"center\"/><w:spacing w:before=\"0\" w:after=\"160\"/></w:pPr>")
            sb.append("<w:r><w:rPr><w:i/><w:color w:val=\"$COLOR_MUTED\"/><w:sz w:val=\"19\"/></w:rPr>")
            sb.append("<w:t xml:space=\"preserve\">${escapeXml(spec.description)}</w:t></w:r></w:p>")
        }
        return sb.toString()
    }

    private fun summarizeVisualPayload(spec: EducationalVisualSpec): String = when (val p = spec.structuredData) {
        is VisualPayload.FunctionGraphPayload -> "Graph: ${p.functions.joinToString(", ") { it.label.ifBlank { "y = ${it.expression}" } }}"
        is VisualPayload.BarChartPayload -> "${if (p.isHistogram) "Histogram" else "Bar Chart"}: ${p.items.joinToString(", ") { "${it.label}: ${it.value}" }}"
        is VisualPayload.LineChartPayload -> "Line Chart: ${p.series.joinToString(", ") { it.name }}"
        is VisualPayload.PieChartPayload -> "Pie Chart: ${p.slices.joinToString(", ") { "${it.label}: ${it.value}" }}"
        is VisualPayload.NumberLinePayload -> "Number Line [${p.min} to ${p.max}]"
        is VisualPayload.GeometryPayload -> "Geometry Figure (${p.figureType})"
        is VisualPayload.ScienceDiagramPayload -> "Science Diagram (${p.discipline} · ${p.diagramKey})"
        is VisualPayload.FlowchartPayload -> "Flowchart: ${p.nodes.joinToString(" -> ") { it.label }}"
        is VisualPayload.TimelinePayload -> "Timeline: ${p.events.joinToString(" -> ") { "${it.dateOrStep}: ${it.title}" }}"
        is VisualPayload.HierarchyPayload -> "Classification (${p.root}): ${p.branches.joinToString(", ") { it.title }}"
        is VisualPayload.ProcessDiagramPayload -> "Process: ${p.steps.joinToString(" -> ") { it.stepTitle }}"
    }

    private fun renderParagraphXml(
        runs: List<InlineRun>,
        direction: DetectedTextDirection,
        styleId: String? = null,
        numId: Int? = null
    ): String {
        val isRtl = direction == DetectedTextDirection.RTL
        val sb = StringBuilder("<w:p><w:pPr>")
        if (styleId != null) sb.append("<w:pStyle w:val=\"$styleId\"/>")
        if (numId != null) {
            sb.append("<w:numPr><w:ilvl w:val=\"0\"/><w:numId w:val=\"$numId\"/></w:numPr>")
        }
        if (isRtl) {
            sb.append("<w:bidi/><w:jc w:val=\"right\"/>")
        }
        sb.append("</w:pPr>")
        runs.forEach { run ->
            val parts = run.text.split("\n")
            parts.forEachIndexed { idx, part ->
                sb.append(renderRunXml(run.copy(text = part), isRtl))
                if (idx < parts.lastIndex) {
                    sb.append("<w:r><w:br/></w:r>")
                }
            }
        }
        sb.append("</w:p>")
        return sb.toString()
    }

    private fun renderRunXml(run: InlineRun, isRtl: Boolean): String {
        val rawLatex = run.latex?.trim()
        if (!rawLatex.isNullOrEmpty()) {
            return LatexToOmmlConverter.convert(rawLatex, display = false)
        }
        val rPr = StringBuilder("<w:rPr>")
        if (run.bold) rPr.append("<w:b/><w:bCs/>")
        if (run.italic) rPr.append("<w:i/><w:iCs/>")
        if (run.underline) rPr.append("<w:u w:val=\"single\"/>")
        if (run.strikethrough) rPr.append("<w:strike/>")
        if (run.code) {
            rPr.append("<w:rFonts w:ascii=\"Courier New\" w:hAnsi=\"Courier New\"/>")
            rPr.append("<w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"$COLOR_CODE_BG\"/>")
        }
        if (isRtl) {
            rPr.append("<w:rtl/>")
        }
        rPr.append("</w:rPr>")
        return "<w:r>$rPr<w:t xml:space=\"preserve\">${escapeXml(run.text)}</w:t></w:r>"
    }

    private fun renderTableXml(table: DocBlock.Table, contentWidthTwips: Int): String {
        val colCount = maxOf(
            table.headers.size,
            table.rows.maxOfOrNull { it.size } ?: 0
        ).coerceAtLeast(1)
        val colWidth = (contentWidthTwips / colCount).coerceAtLeast(1000)
        val isRtlTable = table.direction == DetectedTextDirection.RTL

        fun jcForColumn(colIdx: Int, cellRtl: Boolean): String? = when (table.alignments.getOrNull(colIdx)) {
            DocTableAlign.CENTER -> "center"
            DocTableAlign.RIGHT -> "right"
            DocTableAlign.LEFT -> "left"
            else -> if (cellRtl) "right" else null
        }

        val sb = StringBuilder()
        sb.append("<w:tbl><w:tblPr>")
        sb.append("<w:tblW w:w=\"$contentWidthTwips\" w:type=\"dxa\"/>")
        if (isRtlTable) sb.append("<w:bidiVisual/>")
        sb.append("<w:tblBorders>")
        sb.append("<w:top w:val=\"single\" w:sz=\"6\" w:space=\"0\" w:color=\"$COLOR_BORDER\"/>")
        sb.append("<w:left w:val=\"single\" w:sz=\"6\" w:space=\"0\" w:color=\"$COLOR_BORDER\"/>")
        sb.append("<w:bottom w:val=\"single\" w:sz=\"6\" w:space=\"0\" w:color=\"$COLOR_BORDER\"/>")
        sb.append("<w:right w:val=\"single\" w:sz=\"6\" w:space=\"0\" w:color=\"$COLOR_BORDER\"/>")
        sb.append("<w:insideH w:val=\"single\" w:sz=\"4\" w:space=\"0\" w:color=\"$COLOR_BORDER\"/>")
        sb.append("<w:insideV w:val=\"single\" w:sz=\"4\" w:space=\"0\" w:color=\"$COLOR_BORDER\"/>")
        sb.append("</w:tblBorders>")
        sb.append("<w:tblCellMar>")
        sb.append("<w:top w:w=\"90\" w:type=\"dxa\"/><w:left w:w=\"120\" w:type=\"dxa\"/>")
        sb.append("<w:bottom w:w=\"90\" w:type=\"dxa\"/><w:right w:w=\"120\" w:type=\"dxa\"/>")
        sb.append("</w:tblCellMar></w:tblPr>")

        sb.append("<w:tblGrid>")
        repeat(colCount) { sb.append("<w:gridCol w:w=\"$colWidth\"/>") }
        sb.append("</w:tblGrid>")

        if (table.headers.isNotEmpty()) {
            sb.append("<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>")
            for (c in 0 until colCount) {
                val cellText = table.headers.getOrNull(c).orEmpty()
                val cellRtl = TextDirectionUtils.detectDirection(cellText) == DetectedTextDirection.RTL
                val jc = jcForColumn(c, cellRtl)
                sb.append("<w:tc><w:tcPr><w:tcW w:w=\"$colWidth\" w:type=\"dxa\"/>")
                sb.append("<w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"$COLOR_PRIMARY\"/>")
                sb.append("</w:tcPr><w:p><w:pPr>")
                if (cellRtl) sb.append("<w:bidi/>")
                if (jc != null) sb.append("<w:jc w:val=\"$jc\"/>")
                sb.append("<w:spacing w:after=\"0\"/></w:pPr><w:r><w:rPr><w:b/><w:bCs/><w:color w:val=\"FFFFFF\"/>")
                if (cellRtl) sb.append("<w:rtl/>")
                sb.append("</w:rPr><w:t xml:space=\"preserve\">${escapeXml(cellText)}</w:t></w:r></w:p></w:tc>")
            }
            sb.append("</w:tr>")
        }

        table.rows.forEachIndexed { rowIdx, row ->
            val bgFill = if (rowIdx % 2 == 1) "F8FAFC" else "FFFFFF"
            sb.append("<w:tr><w:trPr><w:cantSplit/></w:trPr>")
            for (c in 0 until colCount) {
                val cellText = row.getOrNull(c).orEmpty()
                val cellRtl = TextDirectionUtils.detectDirection(cellText) == DetectedTextDirection.RTL
                val jc = jcForColumn(c, cellRtl)
                sb.append("<w:tc><w:tcPr><w:tcW w:w=\"$colWidth\" w:type=\"dxa\"/>")
                sb.append("<w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"$bgFill\"/>")
                sb.append("</w:tcPr><w:p><w:pPr>")
                if (cellRtl) sb.append("<w:bidi/>")
                if (jc != null) sb.append("<w:jc w:val=\"$jc\"/>")
                sb.append("<w:spacing w:after=\"0\"/></w:pPr><w:r><w:rPr><w:color w:val=\"$COLOR_NAVY\"/>")
                if (cellRtl) sb.append("<w:rtl/>")
                sb.append("</w:rPr><w:t xml:space=\"preserve\">${escapeXml(cellText)}</w:t></w:r></w:p></w:tc>")
            }
            sb.append("</w:tr>")
        }
        sb.append("</w:tbl><w:p><w:pPr><w:spacing w:after=\"100\"/></w:pPr></w:p>")
        return sb.toString()
    }

    private fun escapeXml(input: String): String {
        val sb = StringBuilder(input.length + 16)
        for (ch in input) {
            when (ch) {
                '&' -> sb.append("&amp;")
                '<' -> sb.append("&lt;")
                '>' -> sb.append("&gt;")
                '"' -> sb.append("&quot;")
                '\'' -> sb.append("&apos;")
                else -> {
                    val code = ch.code
                    if (code == 0x9 || code == 0xA || code == 0xD || code >= 0x20) {
                        sb.append(ch)
                    }
                }
            }
        }
        return sb.toString()
    }
}
