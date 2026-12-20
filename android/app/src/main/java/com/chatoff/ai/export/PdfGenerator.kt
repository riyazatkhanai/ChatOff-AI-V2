package com.chatoff.ai.export

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.text.Layout
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.StaticLayout
import android.text.TextDirectionHeuristics
import android.text.TextPaint
import android.text.style.StrikethroughSpan
import android.text.style.StyleSpan
import android.text.style.TypefaceSpan
import android.text.style.UnderlineSpan
import com.chatoff.ai.documents.DocumentSecurityGuard
import com.chatoff.ai.ui.components.DetectedTextDirection
import com.chatoff.ai.ui.components.TextDirectionUtils
import com.chatoff.ai.visuals.EducationalVisualCanvasRenderer
import com.chatoff.ai.visuals.VisualThemePalette
import java.io.File
import java.io.FileOutputStream
import java.nio.charset.StandardCharsets

/**
 * Professional printable PDF generator built on Android's native [PdfDocument] & [StaticLayout].
 * Uses Android's built-in HarfBuzz/ICU shaping engine for accurate Urdu RTL ligatures, English LTR,
 * mixed Bidi text, styled tables, callouts, math boxes, razor-sharp vector educational visuals,
 * running headers, and "Page X of Y" footers.
 */
object PdfGenerator {

    private const val MARGIN_LEFT = 46f
    private const val MARGIN_RIGHT = 46f
    private const val MARGIN_TOP = 56f
    private const val MARGIN_BOTTOM = 54f

    private val COLOR_PRIMARY = Color.parseColor("#059669")
    private val COLOR_NAVY = Color.parseColor("#0F172A")
    private val COLOR_MUTED = Color.parseColor("#475569")
    private val COLOR_BORDER = Color.parseColor("#CBD5E1")
    private val COLOR_MINT_BG = Color.parseColor("#ECF7F1")
    private val COLOR_CODE_BG = Color.parseColor("#F1F5F9")
    private val COLOR_ROW_ALT = Color.parseColor("#F8FAFC")
    private val COLOR_AMBER_BG = Color.parseColor("#FFFBEB")
    private val COLOR_AMBER_ACCENT = Color.parseColor("#B45309")
    private val COLOR_BLUE_BG = Color.parseColor("#F0F9FF")
    private val COLOR_BLUE_ACCENT = Color.parseColor("#0369A1")
    private val COLOR_INDIGO_BG = Color.parseColor("#F5F7FF")
    private val COLOR_INDIGO_ACCENT = Color.parseColor("#4338CA")

    fun generate(document: StructuredDocument, outputFile: File): File {
        outputFile.parentFile?.mkdirs()

        val pageWidth = document.pageSize.pdfWidthPt
        val pageHeight = document.pageSize.pdfHeightPt
        val contentWidth = (pageWidth - MARGIN_LEFT - MARGIN_RIGHT).toInt()
        val usableBottom = pageHeight - MARGIN_BOTTOM

        val pdf = PdfDocument()
        val drawCommandsByPage = mutableListOf<MutableList<(Canvas) -> Unit>>()
        var currentCommands = mutableListOf<(Canvas) -> Unit>()
        drawCommandsByPage += currentCommands
        var cursorY = MARGIN_TOP

        fun startNewPage() {
            currentCommands = mutableListOf()
            drawCommandsByPage += currentCommands
            cursorY = MARGIN_TOP
        }

        fun ensureSpace(neededHeight: Float) {
            if (cursorY + neededHeight > usableBottom && cursorY > MARGIN_TOP + 4f) {
                startNewPage()
            }
        }

        val titlePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = COLOR_NAVY
            textSize = 20f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
        }
        val subtitlePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = COLOR_MUTED
            textSize = 10f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.NORMAL)
        }
        val h1Paint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = COLOR_PRIMARY
            textSize = 15.5f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
        }
        val h2Paint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = COLOR_NAVY
            textSize = 13f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
        }
        val h3Paint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = COLOR_MUTED
            textSize = 11.5f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
        }
        val h4Paint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = COLOR_NAVY
            textSize = 11f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
        }
        val bodyPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = COLOR_NAVY
            textSize = 11f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.NORMAL)
        }
        val captionPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = COLOR_MUTED
            textSize = 9.5f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.ITALIC)
        }
        val mathPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = COLOR_NAVY
            textSize = 12f
            typeface = Typeface.create(Typeface.SERIF, Typeface.BOLD)
        }
        val codePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = COLOR_NAVY
            textSize = 9.5f
            typeface = Typeface.MONOSPACE
        }
        val tableHeaderPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            textSize = 10f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
        }
        val tableCellPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = COLOR_NAVY
            textSize = 9.8f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.NORMAL)
        }

        // Document Title Banner (optional subtitle for clean answer-only exports)
        val titleDir = TextDirectionUtils.detectDirection(document.title)
        val titleLayout = buildStaticLayout(document.title, titlePaint, contentWidth, titleDir)
        val subLayout = if (document.subtitle.isNotBlank()) {
            buildStaticLayout(document.subtitle, subtitlePaint, contentWidth, titleDir)
        } else {
            null
        }
        val bannerTop = cursorY
        val subBlockHeight = if (subLayout != null) subLayout.height + 4f else 0f
        currentCommands += { canvas ->
            drawLayoutAt(canvas, titleLayout, MARGIN_LEFT, bannerTop)
            if (subLayout != null) {
                drawLayoutAt(canvas, subLayout, MARGIN_LEFT, bannerTop + titleLayout.height + 4f)
            }
            val lineY = bannerTop + titleLayout.height + subBlockHeight + 10f
            val rulePaint = Paint().apply { color = COLOR_PRIMARY; strokeWidth = 2f }
            canvas.drawLine(MARGIN_LEFT, lineY, pageWidth - MARGIN_RIGHT, lineY, rulePaint)
        }
        cursorY += titleLayout.height + subBlockHeight + 22f

        // Render structured blocks
        for (block in document.blocks) {
            when (block) {
                DocBlock.PageBreak -> {
                    if (cursorY > MARGIN_TOP + 10f) startNewPage()
                }

                is DocBlock.Heading -> {
                    val paint = when (block.level) {
                        1 -> h1Paint
                        2 -> h2Paint
                        3 -> h3Paint
                        else -> h4Paint
                    }
                    val layout = buildStaticLayout(buildSpannable(block.runs), paint, contentWidth, block.direction)
                    ensureSpace(layout.height + 28f)
                    cursorY += if (block.level == 1) 10f else 6f
                    val drawY = cursorY
                    currentCommands += { canvas -> drawLayoutAt(canvas, layout, MARGIN_LEFT, drawY) }
                    cursorY += layout.height + 6f
                }

                is DocBlock.Paragraph -> {
                    val layout = buildStaticLayout(buildSpannable(block.runs), bodyPaint, contentWidth, block.direction)
                    ensureSpace(layout.height + 8f)
                    val drawY = cursorY
                    currentCommands += { canvas -> drawLayoutAt(canvas, layout, MARGIN_LEFT, drawY) }
                    cursorY += layout.height + 8f
                }

                is DocBlock.BulletList -> {
                    block.items.forEach { (runs, dir) ->
                        val isRtl = dir == DetectedTextDirection.RTL
                        val spanned = SpannableStringBuilder().apply {
                            append("•  ")
                            append(buildSpannable(runs))
                        }
                        val layout = buildStaticLayout(spanned, bodyPaint, contentWidth - 14, dir)
                        ensureSpace(layout.height + 6f)
                        val drawY = cursorY
                        val x = if (isRtl) MARGIN_LEFT else MARGIN_LEFT + 14f
                        currentCommands += { canvas -> drawLayoutAt(canvas, layout, x, drawY) }
                        cursorY += layout.height + 5f
                    }
                    cursorY += 4f
                }

                is DocBlock.NumberedList -> {
                    block.items.forEachIndexed { idx, (runs, dir) ->
                        val isRtl = dir == DetectedTextDirection.RTL
                        val spanned = SpannableStringBuilder().apply {
                            append("${idx + 1}.  ")
                            append(buildSpannable(runs))
                        }
                        val layout = buildStaticLayout(spanned, bodyPaint, contentWidth - 16, dir)
                        ensureSpace(layout.height + 6f)
                        val drawY = cursorY
                        val x = if (isRtl) MARGIN_LEFT else MARGIN_LEFT + 16f
                        currentCommands += { canvas -> drawLayoutAt(canvas, layout, x, drawY) }
                        cursorY += layout.height + 5f
                    }
                    cursorY += 4f
                }

                is DocBlock.QuoteBlock -> {
                    val pad = 10f
                    val layout = buildStaticLayout(
                        buildSpannable(block.runs),
                        bodyPaint,
                        (contentWidth - 26).coerceAtLeast(100),
                        block.direction
                    )
                    val boxH = layout.height + pad * 2
                    ensureSpace(boxH + 8f)
                    val topY = cursorY
                    currentCommands += { canvas ->
                        val bgPaint = Paint().apply { color = COLOR_MINT_BG; style = Paint.Style.FILL }
                        val barPaint = Paint().apply { color = COLOR_PRIMARY; style = Paint.Style.FILL }
                        canvas.drawRoundRect(
                            RectF(MARGIN_LEFT, topY, MARGIN_LEFT + contentWidth, topY + boxH),
                            6f, 6f, bgPaint
                        )
                        canvas.drawRect(MARGIN_LEFT, topY, MARGIN_LEFT + 4f, topY + boxH, barPaint)
                        drawLayoutAt(canvas, layout, MARGIN_LEFT + 14f, topY + pad)
                    }
                    cursorY += boxH + 10f
                }

                is DocBlock.Callout -> {
                    val pad = 10f
                    val (bg, accent) = when (block.variant) {
                        "WARNING" -> COLOR_AMBER_BG to COLOR_AMBER_ACCENT
                        "TIP" -> COLOR_BLUE_BG to COLOR_BLUE_ACCENT
                        "SUMMARY" -> COLOR_INDIGO_BG to COLOR_INDIGO_ACCENT
                        else -> COLOR_MINT_BG to COLOR_PRIMARY
                    }
                    val labelPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
                        color = accent
                        textSize = 9.5f
                        typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
                    }
                    val innerW = (contentWidth - 26).coerceAtLeast(100)
                    val labelLayout = buildStaticLayout(block.label.uppercase(), labelPaint, innerW, block.direction)
                    val bodyLayout = buildStaticLayout(buildSpannable(block.runs), bodyPaint, innerW, block.direction)
                    val boxH = labelLayout.height + 4f + bodyLayout.height + pad * 2
                    ensureSpace(boxH + 10f)
                    val topY = cursorY
                    currentCommands += { canvas ->
                        val bgPaint = Paint().apply { color = bg; style = Paint.Style.FILL }
                        val barPaint = Paint().apply { color = accent; style = Paint.Style.FILL }
                        val borderPaint = Paint().apply {
                            color = COLOR_BORDER; style = Paint.Style.STROKE; strokeWidth = 0.8f
                        }
                        val rect = RectF(MARGIN_LEFT, topY, MARGIN_LEFT + contentWidth, topY + boxH)
                        canvas.drawRoundRect(rect, 6f, 6f, bgPaint)
                        canvas.drawRoundRect(rect, 6f, 6f, borderPaint)
                        canvas.drawRect(MARGIN_LEFT, topY, MARGIN_LEFT + 4f, topY + boxH, barPaint)
                        drawLayoutAt(canvas, labelLayout, MARGIN_LEFT + 14f, topY + pad)
                        drawLayoutAt(canvas, bodyLayout, MARGIN_LEFT + 14f, topY + pad + labelLayout.height + 4f)
                    }
                    cursorY += boxH + 10f
                }

                is DocBlock.MathBlock -> {
                    val pad = 10f
                    val layout = buildStaticLayout(
                        block.expression,
                        mathPaint,
                        (contentWidth - 24).coerceAtLeast(100),
                        DetectedTextDirection.LTR
                    )
                    val boxH = layout.height + pad * 2
                    ensureSpace(boxH + 10f)
                    val topY = cursorY
                    currentCommands += { canvas ->
                        val bgPaint = Paint().apply { color = COLOR_MINT_BG; style = Paint.Style.FILL }
                        val borderPaint = Paint().apply {
                            color = COLOR_BORDER; style = Paint.Style.STROKE; strokeWidth = 1f
                        }
                        val barPaint = Paint().apply { color = COLOR_PRIMARY; style = Paint.Style.FILL }
                        val rect = RectF(MARGIN_LEFT, topY, MARGIN_LEFT + contentWidth, topY + boxH)
                        canvas.drawRoundRect(rect, 6f, 6f, bgPaint)
                        canvas.drawRoundRect(rect, 6f, 6f, borderPaint)
                        canvas.drawRect(MARGIN_LEFT, topY, MARGIN_LEFT + 4f, topY + boxH, barPaint)
                        drawLayoutAt(canvas, layout, MARGIN_LEFT + 14f, topY + pad)
                    }
                    cursorY += boxH + 10f
                }

                is DocBlock.CodeBlock -> {
                    val pad = 10f
                    val layout = buildStaticLayout(
                        block.code,
                        codePaint,
                        (contentWidth - 20).coerceAtLeast(100),
                        DetectedTextDirection.LTR
                    )
                    val boxH = layout.height + pad * 2
                    ensureSpace(boxH + 10f)
                    val topY = cursorY
                    currentCommands += { canvas ->
                        val bgPaint = Paint().apply { color = COLOR_CODE_BG; style = Paint.Style.FILL }
                        canvas.drawRoundRect(
                            RectF(MARGIN_LEFT, topY, MARGIN_LEFT + contentWidth, topY + boxH),
                            6f, 6f, bgPaint
                        )
                        drawLayoutAt(canvas, layout, MARGIN_LEFT + 10f, topY + pad)
                    }
                    cursorY += boxH + 10f
                }

                is DocBlock.Table -> {
                    val colCount = maxOf(
                        block.headers.size,
                        block.rows.maxOfOrNull { it.size } ?: 0
                    ).coerceAtLeast(1)
                    val colWidth = contentWidth.toFloat() / colCount
                    val cellPadX = 6f
                    val cellPadY = 6f
                    val innerCellW = (colWidth - cellPadX * 2).toInt().coerceAtLeast(24)

                    fun alignmentForCol(colIdx: Int): Layout.Alignment = when (block.alignments.getOrNull(colIdx)) {
                        DocTableAlign.CENTER -> Layout.Alignment.ALIGN_CENTER
                        DocTableAlign.RIGHT -> Layout.Alignment.ALIGN_OPPOSITE
                        else -> Layout.Alignment.ALIGN_NORMAL
                    }

                    fun drawTableRow(cells: List<String>, isHeader: Boolean, altRow: Boolean) {
                        val paint = if (isHeader) tableHeaderPaint else tableCellPaint
                        val layouts = (0 until colCount).map { c ->
                            val txt = cells.getOrNull(c).orEmpty()
                            val dir = TextDirectionUtils.detectDirection(txt)
                            buildStaticLayout(txt, paint, innerCellW, dir, alignmentForCol(c))
                        }
                        val rowHeight = (layouts.maxOfOrNull { it.height } ?: 14) + cellPadY * 2
                        ensureSpace(rowHeight + 4f)
                        val rowTop = cursorY
                        currentCommands += { canvas ->
                            val fillPaint = Paint().apply {
                                style = Paint.Style.FILL
                                color = when {
                                    isHeader -> COLOR_PRIMARY
                                    altRow -> COLOR_ROW_ALT
                                    else -> Color.WHITE
                                }
                            }
                            val strokePaint = Paint().apply {
                                style = Paint.Style.STROKE
                                color = COLOR_BORDER
                                strokeWidth = 0.8f
                            }
                            canvas.drawRect(
                                MARGIN_LEFT,
                                rowTop,
                                MARGIN_LEFT + contentWidth,
                                rowTop + rowHeight,
                                fillPaint
                            )
                            for (c in 0 until colCount) {
                                val cellLeft = MARGIN_LEFT + c * colWidth
                                canvas.drawRect(
                                    cellLeft,
                                    rowTop,
                                    cellLeft + colWidth,
                                    rowTop + rowHeight,
                                    strokePaint
                                )
                                drawLayoutAt(canvas, layouts[c], cellLeft + cellPadX, rowTop + cellPadY)
                            }
                        }
                        cursorY += rowHeight
                    }

                    if (block.headers.isNotEmpty()) {
                        drawTableRow(block.headers, isHeader = true, altRow = false)
                    }
                    block.rows.forEachIndexed { idx, row ->
                        drawTableRow(row, isHeader = false, altRow = idx % 2 == 1)
                    }
                    cursorY += 10f
                }

                is DocBlock.Visual -> {
                    val spec = block.spec
                    val innerW = (contentWidth - 20).coerceAtLeast(180)
                    val figTitleLayout = buildStaticLayout(
                        "${spec.category.displayLabel.uppercase()}  ·  ${spec.title}",
                        h4Paint,
                        innerW,
                        DetectedTextDirection.LTR
                    )
                    val figCaptionLayout = if (spec.description.isNotBlank()) {
                        buildStaticLayout(spec.description, captionPaint, innerW, DetectedTextDirection.LTR)
                    } else {
                        null
                    }
                    val visualDrawW = innerW.toFloat()
                    val visualDrawH = (visualDrawW * 0.56f).coerceIn(170f, 240f)
                    val captionBlockH = if (figCaptionLayout != null) figCaptionLayout.height + 8f else 0f
                    val cardHeight = 10f + figTitleLayout.height + 8f + visualDrawH + captionBlockH + 10f

                    ensureSpace(cardHeight + 12f)
                    val topY = cursorY
                    currentCommands += { canvas ->
                        val cardRect = RectF(MARGIN_LEFT, topY, MARGIN_LEFT + contentWidth, topY + cardHeight)
                        val cardBg = Paint().apply { color = Color.WHITE; style = Paint.Style.FILL }
                        val cardBorder = Paint().apply {
                            color = COLOR_BORDER; style = Paint.Style.STROKE; strokeWidth = 1f
                        }
                        canvas.drawRoundRect(cardRect, 8f, 8f, cardBg)
                        canvas.drawRoundRect(cardRect, 8f, 8f, cardBorder)

                        drawLayoutAt(canvas, figTitleLayout, MARGIN_LEFT + 10f, topY + 10f)

                        val canvasTop = topY + 10f + figTitleLayout.height + 8f
                        canvas.save()
                        canvas.translate(MARGIN_LEFT + 10f, canvasTop)
                        canvas.clipRect(0f, 0f, visualDrawW, visualDrawH)
                        EducationalVisualCanvasRenderer.draw(
                            canvas = canvas,
                            spec = spec,
                            width = visualDrawW,
                            height = visualDrawH,
                            palette = VisualThemePalette.Light,
                            fontScale = 0.85f
                        )
                        canvas.restore()

                        if (figCaptionLayout != null) {
                            drawLayoutAt(
                                canvas,
                                figCaptionLayout,
                                MARGIN_LEFT + 10f,
                                canvasTop + visualDrawH + 6f
                            )
                        }
                    }
                    cursorY += cardHeight + 12f
                }
            }
        }

        // Write pages with consistent running header and "Page X of Y" footer
        val totalPages = drawCommandsByPage.size.coerceAtLeast(1)
        val headerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = COLOR_MUTED
            textSize = 8.5f
            textAlign = Paint.Align.RIGHT
        }
        val footerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = COLOR_MUTED
            textSize = 8.5f
            textAlign = Paint.Align.CENTER
        }

        drawCommandsByPage.forEachIndexed { index, commands ->
            val pageNum = index + 1
            val pageInfo = PdfDocument.PageInfo.Builder(pageWidth, pageHeight, pageNum).create()
            val page = pdf.startPage(pageInfo)
            val canvas = page.canvas
            canvas.drawColor(Color.WHITE)

            if (pageNum > 1) {
                canvas.drawText(
                    document.title.take(68),
                    pageWidth - MARGIN_RIGHT,
                    32f,
                    headerPaint
                )
            }

            commands.forEach { cmd -> cmd(canvas) }

            canvas.drawText(
                "Page $pageNum of $totalPages",
                pageWidth / 2f,
                pageHeight - 24f,
                footerPaint
            )
            pdf.finishPage(page)
        }

        try {
            FileOutputStream(outputFile).use { fos -> pdf.writeTo(fos) }
        } finally {
            pdf.close()
        }

        val validation = validatePdf(outputFile)
        if (!validation.isValid) {
            outputFile.delete()
            throw IllegalStateException(
                validation.errorMessage ?: "Generated PDF file failed integrity validation."
            )
        }
        return outputFile
    }

    fun validatePdf(file: File): DocumentValidationResult {
        if (!file.exists() || file.length() < 200L) {
            return DocumentValidationResult(false, "Generated PDF file is missing or empty.")
        }
        val bytes = file.readBytes()
        if (!DocumentSecurityGuard.isPdf(bytes)) {
            return DocumentValidationResult(false, "Generated file does not have a valid %PDF header.")
        }
        val tail = String(
            bytes,
            (bytes.size - minOf(bytes.size, 512)).coerceAtLeast(0),
            minOf(bytes.size, 512),
            StandardCharsets.ISO_8859_1
        )
        if (!tail.contains("%%EOF")) {
            return DocumentValidationResult(false, "Generated PDF is truncated (missing %%EOF marker).")
        }
        return DocumentValidationResult(true)
    }

    private fun buildSpannable(runs: List<InlineRun>): CharSequence {
        val ssb = SpannableStringBuilder()
        for (run in runs) {
            val start = ssb.length
            ssb.append(run.text)
            val end = ssb.length
            if (end <= start) continue
            when {
                run.bold && run.italic -> ssb.setSpan(StyleSpan(Typeface.BOLD_ITALIC), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                run.bold -> ssb.setSpan(StyleSpan(Typeface.BOLD), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
                run.italic -> ssb.setSpan(StyleSpan(Typeface.ITALIC), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
            if (run.underline) {
                ssb.setSpan(UnderlineSpan(), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
            if (run.strikethrough) {
                ssb.setSpan(StrikethroughSpan(), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
            if (run.code) {
                ssb.setSpan(TypefaceSpan("monospace"), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
        }
        return ssb
    }

    private fun buildStaticLayout(
        text: CharSequence,
        paint: TextPaint,
        width: Int,
        direction: DetectedTextDirection,
        alignment: Layout.Alignment = Layout.Alignment.ALIGN_NORMAL
    ): StaticLayout {
        val safeWidth = width.coerceAtLeast(32)
        val isRtl = direction == DetectedTextDirection.RTL
        val heuristic = if (isRtl) TextDirectionHeuristics.RTL else TextDirectionHeuristics.FIRSTSTRONG_LTR
        return StaticLayout.Builder.obtain(text, 0, text.length, paint, safeWidth)
            .setAlignment(alignment)
            .setTextDirection(heuristic)
            .setLineSpacing(2f, if (isRtl) 1.22f else 1.12f)
            .setIncludePad(false)
            .build()
    }

    private fun drawLayoutAt(canvas: Canvas, layout: StaticLayout, x: Float, y: Float) {
        canvas.save()
        canvas.translate(x, y)
        layout.draw(canvas)
        canvas.restore()
    }
}
