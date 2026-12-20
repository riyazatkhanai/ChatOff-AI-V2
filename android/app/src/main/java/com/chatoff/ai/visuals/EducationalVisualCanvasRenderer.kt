package com.chatoff.ai.visuals

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import java.io.ByteArrayOutputStream
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

data class VisualThemePalette(
    val background: Int,
    val surface: Int,
    val grid: Int,
    val axis: Int,
    val textPrimary: Int,
    val textSecondary: Int,
    val primary: Int,
    val secondary: Int,
    val accentAmber: Int,
    val accentRose: Int,
    val accentViolet: Int,
    val accentTeal: Int,
    val softFillPrimary: Int,
    val softFillBlue: Int,
    val softFillAmber: Int,
    val softFillRose: Int,
    val border: Int
) {
    val seriesColors: List<Int>
        get() = listOf(primary, secondary, accentAmber, accentRose, accentViolet, accentTeal)

    companion object {
        val Light = VisualThemePalette(
            background = Color.parseColor("#FFFFFF"),
            surface = Color.parseColor("#F8FAFC"),
            grid = Color.parseColor("#E2E8F0"),
            axis = Color.parseColor("#334155"),
            textPrimary = Color.parseColor("#0F172A"),
            textSecondary = Color.parseColor("#475569"),
            primary = Color.parseColor("#059669"),
            secondary = Color.parseColor("#2563EB"),
            accentAmber = Color.parseColor("#D97706"),
            accentRose = Color.parseColor("#E11D48"),
            accentViolet = Color.parseColor("#7C3AED"),
            accentTeal = Color.parseColor("#0D9488"),
            softFillPrimary = Color.parseColor("#DCFCE7"),
            softFillBlue = Color.parseColor("#DBEAFE"),
            softFillAmber = Color.parseColor("#FEF3C7"),
            softFillRose = Color.parseColor("#FFE4E6"),
            border = Color.parseColor("#CBD5E1")
        )

        val Dark = VisualThemePalette(
            background = Color.parseColor("#0F172A"),
            surface = Color.parseColor("#1E293B"),
            grid = Color.parseColor("#293548"),
            axis = Color.parseColor("#CBD5E1"),
            textPrimary = Color.parseColor("#F1F5F9"),
            textSecondary = Color.parseColor("#94A3B8"),
            primary = Color.parseColor("#34D399"),
            secondary = Color.parseColor("#60A5FA"),
            accentAmber = Color.parseColor("#FBBF24"),
            accentRose = Color.parseColor("#FB7185"),
            accentViolet = Color.parseColor("#A78BFA"),
            accentTeal = Color.parseColor("#2DD4BF"),
            softFillPrimary = Color.parseColor("#0F3328"),
            softFillBlue = Color.parseColor("#172554"),
            softFillAmber = Color.parseColor("#422006"),
            softFillRose = Color.parseColor("#4C0519"),
            border = Color.parseColor("#334155")
        )
    }
}

/**
 * Single-source-of-truth native Android Canvas drawing engine for CHATOFF AI's Inline Visual
 * Learning Engine.
 *
 * Used identically across:
 * 1. Live Jetpack Compose chat messages (`EducationalVisualCard`)
 * 2. Fullscreen zoomable visual dialog
 * 3. Vector PDF exports (`PdfGenerator`)
 * 4. Embedded PNG Word exports (`DocxGenerator`)
 *
 * 100% offline, deterministic, zero WebViews, zero external dependencies.
 */
object EducationalVisualCanvasRenderer {

    fun draw(
        canvas: Canvas,
        spec: EducationalVisualSpec,
        width: Float,
        height: Float,
        palette: VisualThemePalette = VisualThemePalette.Light,
        fontScale: Float = 1.0f
    ) {
        if (width <= 20f || height <= 20f) return
        val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = palette.background
            style = Paint.Style.FILL
        }
        canvas.drawRect(0f, 0f, width, height, bgPaint)

        val scale = (min(width, height) / 300f).coerceIn(0.65f, 2.5f)
        val textScale = scale * fontScale.coerceIn(0.85f, 1.3f)

        when (val payload = spec.structuredData) {
            is VisualPayload.FunctionGraphPayload ->
                drawFunctionGraph(canvas, payload, spec.renderConfig, width, height, palette, scale, textScale)

            is VisualPayload.BarChartPayload ->
                drawBarChart(canvas, payload, width, height, palette, scale, textScale)

            is VisualPayload.LineChartPayload ->
                drawLineChart(canvas, payload, width, height, palette, scale, textScale)

            is VisualPayload.PieChartPayload ->
                drawPieChart(canvas, payload, width, height, palette, scale, textScale)

            is VisualPayload.NumberLinePayload ->
                drawNumberLine(canvas, payload, width, height, palette, scale, textScale)

            is VisualPayload.GeometryPayload ->
                drawGeometry(canvas, payload, width, height, palette, scale, textScale)

            is VisualPayload.ScienceDiagramPayload ->
                drawScienceDiagram(canvas, payload, width, height, palette, scale, textScale)

            is VisualPayload.FlowchartPayload ->
                drawFlowchart(canvas, payload, width, height, palette, scale, textScale)

            is VisualPayload.TimelinePayload ->
                drawTimeline(canvas, payload, width, height, palette, scale, textScale)

            is VisualPayload.HierarchyPayload ->
                drawHierarchy(canvas, payload, width, height, palette, scale, textScale)

            is VisualPayload.ProcessDiagramPayload ->
                drawProcessDiagram(canvas, payload, width, height, palette, scale, textScale)
        }
    }

    /**
     * Renders any visual specification to crisp high-resolution PNG bytes for embedding in DOCX.
     * Returns null safely if Android Bitmap graphics are unavailable in a headless JVM test runner.
     */
    fun renderToPngBytes(
        spec: EducationalVisualSpec,
        widthPx: Int = 960,
        heightPx: Int = 640
    ): ByteArray? = runCatching {
        val bitmap = Bitmap.createBitmap(widthPx, heightPx, Bitmap.Config.ARGB_8888)
        try {
            val canvas = Canvas(bitmap)
            draw(canvas, spec, widthPx.toFloat(), heightPx.toFloat(), VisualThemePalette.Light, fontScale = 1.0f)
            val out = ByteArrayOutputStream()
            val ok = bitmap.compress(Bitmap.CompressFormat.PNG, 95, out)
            if (ok && out.size() > 64) out.toByteArray() else null
        } finally {
            bitmap.recycle()
        }
    }.getOrNull()

    // ═══════════════════════════════════════════════════════════════════════════
    // A. MATHEMATICAL GRAPHS
    // ═══════════════════════════════════════════════════════════════════════════

    private fun drawFunctionGraph(
        canvas: Canvas,
        data: VisualPayload.FunctionGraphPayload,
        config: VisualRenderConfig,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float
    ) {
        val padL = 44f * s
        val padR = 20f * s
        val padT = if (config.showLegend && data.functions.isNotEmpty()) 34f * s else 20f * s
        val padB = 34f * s
        val plot = RectF(padL, padT, w - padR, h - padB)
        if (plot.width() <= 10f || plot.height() <= 10f) return

        fun toX(x: Double): Float = plot.left + ((x - data.xMin) / (data.xMax - data.xMin)).toFloat() * plot.width()
        fun toY(y: Double): Float = plot.bottom - ((y - data.yMin) / (data.yMax - data.yMin)).toFloat() * plot.height()

        val gridPaint = strokePaint(p.grid, 1f * s)
        val axisPaint = strokePaint(p.axis, 1.8f * s)
        val tickText = textPaint(p.textSecondary, 10f * ts, Paint.Align.CENTER)
        val tickTextRight = textPaint(p.textSecondary, 10f * ts, Paint.Align.RIGHT)

        val xStep = niceStep(data.xMax - data.xMin, 6)
        val yStep = niceStep(data.yMax - data.yMin, 6)

        // Grid lines & ticks
        var gx = ceil(data.xMin / xStep) * xStep
        while (gx <= data.xMax + xStep * 0.01) {
            val px = toX(gx)
            if (px in plot.left..plot.right) {
                if (config.showGrid) canvas.drawLine(px, plot.top, px, plot.bottom, gridPaint)
                val axisY = toY(0.0).coerceIn(plot.top, plot.bottom)
                canvas.drawLine(px, axisY - 3f * s, px, axisY + 3f * s, axisPaint)
                if (abs(gx) > xStep * 0.05 || (0.0 !in data.yMin..data.yMax)) {
                    val lblY = if (axisY > plot.bottom - 18f * s) plot.bottom + 14f * ts else axisY + 14f * ts
                    canvas.drawText(formatNumber(gx), px, lblY, tickText)
                }
            }
            gx += xStep
        }

        var gy = ceil(data.yMin / yStep) * yStep
        while (gy <= data.yMax + yStep * 0.01) {
            val py = toY(gy)
            if (py in plot.top..plot.bottom) {
                if (config.showGrid) canvas.drawLine(plot.left, py, plot.right, py, gridPaint)
                val axisX = toX(0.0).coerceIn(plot.left, plot.right)
                canvas.drawLine(axisX - 3f * s, py, axisX + 3f * s, py, axisPaint)
                if (abs(gy) > yStep * 0.05) {
                    val lblX = if (axisX < plot.left + 26f * s) plot.left - 6f * s else axisX - 6f * s
                    canvas.drawText(formatNumber(gy), lblX, py + 3.5f * ts, tickTextRight)
                }
            }
            gy += yStep
        }

        // Plot border
        canvas.drawRect(plot, strokePaint(p.border, 1f * s))

        // Main X and Y Axes with arrows & labels
        val yAxisX = toX(0.0).coerceIn(plot.left, plot.right)
        val xAxisY = toY(0.0).coerceIn(plot.top, plot.bottom)
        drawArrowLine(canvas, plot.left, xAxisY, plot.right, xAxisY, axisPaint, 6f * s)
        drawArrowLine(canvas, yAxisX, plot.bottom, yAxisX, plot.top, axisPaint, 6f * s)

        val axisLabelPaint = textPaint(p.textPrimary, 11.5f * ts, Paint.Align.LEFT, bold = true)
        canvas.drawText(data.xLabel, plot.right - 12f * s, xAxisY - 6f * s, axisLabelPaint)
        canvas.drawText(data.yLabel, yAxisX + 7f * s, plot.top + 12f * ts, axisLabelPaint)

        // Plot curves clipped to plot rect
        canvas.save()
        canvas.clipRect(plot)
        val samples = 220
        val dx = (data.xMax - data.xMin) / samples

        data.functions.forEachIndexed { idx, fn ->
            val color = parseColorOrDefault(fn.colorHex, p.seriesColors[idx % p.seriesColors.size])
            val curvePaint = strokePaint(color, 2.4f * s)
            val path = Path()
            var hasMove = false
            var prevY: Double? = null
            val ySpan = data.yMax - data.yMin

            for (step in 0..samples) {
                val xv = data.xMin + step * dx
                val yv = MathExpressionEvaluator.evaluate(fn.expression, xv)
                if (yv == null || !yv.isFinite() || abs(yv) > ySpan * 6.0) {
                    hasMove = false
                    prevY = null
                    continue
                }
                if (prevY != null && abs(yv - prevY) > ySpan * 1.4) {
                    hasMove = false
                }
                val px = toX(xv)
                val py = toY(yv)
                if (!hasMove) {
                    path.moveTo(px, py)
                    hasMove = true
                } else {
                    path.lineTo(px, py)
                }
                prevY = yv
            }
            canvas.drawPath(path, curvePaint)
        }

        // Plotted highlighted points (intercepts, vertices, key coordinates)
        val dotFill = fillPaint(p.accentRose)
        val dotStroke = strokePaint(p.background, 1.5f * s)
        val ptLabelPaint = textPaint(p.textPrimary, 10f * ts, Paint.Align.LEFT, bold = true)
        data.points.forEach { pt ->
            val px = toX(pt.x)
            val py = toY(pt.y)
            canvas.drawCircle(px, py, 4.2f * s, dotFill)
            canvas.drawCircle(px, py, 4.2f * s, dotStroke)
            val lbl = pt.label.ifBlank { "(${formatNumber(pt.x)}, ${formatNumber(pt.y)})" }
            val textX = if (px > plot.right - 64f * s) px - 58f * s else px + 7f * s
            val textY = if (py < plot.top + 18f * s) py + 14f * ts else py - 7f * s
            canvas.drawText(lbl, textX, textY, ptLabelPaint)
        }
        canvas.restore()

        // Legend bar at top
        if (config.showLegend && data.functions.isNotEmpty()) {
            var lx = plot.left
            val ly = 18f * s
            val legPaint = textPaint(p.textPrimary, 10.5f * ts, Paint.Align.LEFT, bold = true)
            data.functions.forEachIndexed { idx, fn ->
                val col = parseColorOrDefault(fn.colorHex, p.seriesColors[idx % p.seriesColors.size])
                canvas.drawLine(lx, ly - 3f * s, lx + 14f * s, ly - 3f * s, strokePaint(col, 2.8f * s))
                canvas.drawText(fn.label, lx + 18f * s, ly, legPaint)
                lx += 28f * s + legPaint.measureText(fn.label)
            }
        }
    }

    private fun drawBarChart(
        canvas: Canvas,
        data: VisualPayload.BarChartPayload,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float
    ) {
        val padL = 48f * s
        val padR = 18f * s
        val padT = 24f * s
        val padB = if (data.xLabel.isNotBlank()) 50f * s else 36f * s
        val plot = RectF(padL, padT, w - padR, h - padB)
        if (plot.width() <= 10f || plot.height() <= 10f) return

        val maxVal = max(data.items.maxOf { max(it.value, 0.0) }, 1.0)
        val yStep = niceStep(maxVal, 5)
        val yTop = ceil(maxVal / yStep) * yStep

        val gridPaint = strokePaint(p.grid, 1f * s)
        val axisPaint = strokePaint(p.axis, 1.6f * s)
        val tickPaint = textPaint(p.textSecondary, 10f * ts, Paint.Align.RIGHT)

        var yv = 0.0
        while (yv <= yTop + yStep * 0.01) {
            val py = plot.bottom - (yv / yTop).toFloat() * plot.height()
            canvas.drawLine(plot.left, py, plot.right, py, gridPaint)
            canvas.drawText(formatNumber(yv), plot.left - 6f * s, py + 3.5f * ts, tickPaint)
            yv += yStep
        }

        canvas.drawLine(plot.left, plot.top, plot.left, plot.bottom, axisPaint)
        canvas.drawLine(plot.left, plot.bottom, plot.right, plot.bottom, axisPaint)

        val n = data.items.size
        val slotW = plot.width() / n
        val barW = if (data.isHistogram) slotW * 0.94f else slotW * 0.62f
        val valPaint = textPaint(p.textPrimary, 10f * ts, Paint.Align.CENTER, bold = true)
        val catPaint = textPaint(p.textSecondary, 10f * ts, Paint.Align.CENTER)

        data.items.forEachIndexed { idx, item ->
            val cx = plot.left + (idx + 0.5f) * slotW
            val barH = ((item.value.coerceAtLeast(0.0) / yTop).toFloat() * plot.height())
            val rect = RectF(cx - barW / 2f, plot.bottom - barH, cx + barW / 2f, plot.bottom)
            val color = parseColorOrDefault(item.colorHex, p.seriesColors[idx % p.seriesColors.size])
            val radius = if (data.isHistogram) 2f * s else 5f * s
            canvas.drawRoundRect(rect, radius, radius, fillPaint(color))
            if (data.isHistogram) {
                canvas.drawRect(rect, strokePaint(p.background, 1f * s))
            }
            canvas.drawText(formatNumber(item.value), cx, rect.top - 5f * s, valPaint)
            canvas.drawText(truncateLabel(item.label, 12), cx, plot.bottom + 14f * ts, catPaint)
        }

        if (data.yLabel.isNotBlank()) {
            canvas.save()
            canvas.rotate(-90f, 14f * s, plot.centerY())
            canvas.drawText(data.yLabel, 14f * s, plot.centerY(), textPaint(p.textPrimary, 10.5f * ts, Paint.Align.CENTER, bold = true))
            canvas.restore()
        }
        if (data.xLabel.isNotBlank()) {
            canvas.drawText(data.xLabel, plot.centerX(), h - 8f * s, textPaint(p.textPrimary, 10.5f * ts, Paint.Align.CENTER, bold = true))
        }
    }

    private fun drawLineChart(
        canvas: Canvas,
        data: VisualPayload.LineChartPayload,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float
    ) {
        val allPts = data.series.flatMap { it.points }
        val minX = allPts.minOf { it.x }
        val maxX = max(allPts.maxOf { it.x }, minX + 1.0)
        val rawMinY = allPts.minOf { it.y }
        val rawMaxY = allPts.maxOf { it.y }
        val padYRange = max((rawMaxY - rawMinY) * 0.15, 1.0)
        val minY = floor(rawMinY - padYRange * 0.4)
        val maxY = ceil(rawMaxY + padYRange * 0.6)

        val padL = 46f * s
        val padR = 20f * s
        val padT = if (data.series.size > 1) 32f * s else 20f * s
        val padB = 38f * s
        val plot = RectF(padL, padT, w - padR, h - padB)
        if (plot.width() <= 10f || plot.height() <= 10f) return

        fun toX(x: Double) = plot.left + ((x - minX) / (maxX - minX)).toFloat() * plot.width()
        fun toY(y: Double) = plot.bottom - ((y - minY) / (maxY - minY)).toFloat() * plot.height()

        val gridPaint = strokePaint(p.grid, 1f * s)
        val axisPaint = strokePaint(p.axis, 1.6f * s)
        val tickR = textPaint(p.textSecondary, 10f * ts, Paint.Align.RIGHT)
        val tickC = textPaint(p.textSecondary, 10f * ts, Paint.Align.CENTER)

        val yStep = niceStep(maxY - minY, 5)
        var gy = ceil(minY / yStep) * yStep
        while (gy <= maxY + yStep * 0.01) {
            val py = toY(gy)
            canvas.drawLine(plot.left, py, plot.right, py, gridPaint)
            canvas.drawText(formatNumber(gy), plot.left - 6f * s, py + 3.5f * ts, tickR)
            gy += yStep
        }

        val xStep = niceStep(maxX - minX, 5)
        var gx = ceil(minX / xStep) * xStep
        while (gx <= maxX + xStep * 0.01) {
            val px = toX(gx)
            canvas.drawLine(px, plot.top, px, plot.bottom, gridPaint)
            canvas.drawText(formatNumber(gx), px, plot.bottom + 14f * ts, tickC)
            gx += xStep
        }

        canvas.drawLine(plot.left, plot.top, plot.left, plot.bottom, axisPaint)
        canvas.drawLine(plot.left, plot.bottom, plot.right, plot.bottom, axisPaint)

        data.series.forEachIndexed { idx, series ->
            val col = parseColorOrDefault(series.colorHex, p.seriesColors[idx % p.seriesColors.size])
            val linePaint = strokePaint(col, 2.3f * s)
            val dotFill = fillPaint(col)
            val dotRim = strokePaint(p.background, 1.4f * s)
            val sorted = series.points.sortedBy { it.x }
            val path = Path()
            sorted.forEachIndexed { pIdx, pt ->
                val px = toX(pt.x)
                val py = toY(pt.y)
                if (pIdx == 0) path.moveTo(px, py) else path.lineTo(px, py)
            }
            canvas.drawPath(path, linePaint)
            sorted.forEach { pt ->
                val px = toX(pt.x)
                val py = toY(pt.y)
                canvas.drawCircle(px, py, 3.8f * s, dotFill)
                canvas.drawCircle(px, py, 3.8f * s, dotRim)
            }
        }

        if (data.series.size > 1) {
            var lx = plot.left
            val legPaint = textPaint(p.textPrimary, 10f * ts, Paint.Align.LEFT, bold = true)
            data.series.forEachIndexed { idx, series ->
                val col = parseColorOrDefault(series.colorHex, p.seriesColors[idx % p.seriesColors.size])
                canvas.drawCircle(lx + 4f * s, 14f * s, 4f * s, fillPaint(col))
                canvas.drawText(series.name, lx + 12f * s, 17f * s, legPaint)
                lx += 22f * s + legPaint.measureText(series.name)
            }
        }

        canvas.drawText(data.xLabel, plot.centerX(), h - 6f * s, textPaint(p.textPrimary, 10.5f * ts, Paint.Align.CENTER, bold = true))
    }

    private fun drawPieChart(
        canvas: Canvas,
        data: VisualPayload.PieChartPayload,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float
    ) {
        val total = data.slices.sumOf { it.value }.coerceAtLeast(1e-6)
        val radius = min(w * 0.28f, h * 0.37f)
        val cx = w * 0.33f
        val cy = h * 0.50f
        val oval = RectF(cx - radius, cy - radius, cx + radius, cy + radius)

        var startAngle = -90f
        val borderPaint = strokePaint(p.background, 2f * s)
        val pctPaint = textPaint(Color.WHITE, 10f * ts, Paint.Align.CENTER, bold = true)

        data.slices.forEachIndexed { idx, slice ->
            val sweep = ((slice.value / total) * 360.0).toFloat()
            val col = parseColorOrDefault(slice.colorHex, p.seriesColors[idx % p.seriesColors.size])
            canvas.drawArc(oval, startAngle, sweep, true, fillPaint(col))
            canvas.drawArc(oval, startAngle, sweep, true, borderPaint)

            if (sweep >= 26f) {
                val midRad = Math.toRadians((startAngle + sweep / 2f).toDouble())
                val tx = cx + (radius * 0.62f * cos(midRad)).toFloat()
                val ty = cy + (radius * 0.62f * sin(midRad)).toFloat() + 3.5f * ts
                val pct = ((slice.value / total) * 100.0).roundToInt()
                canvas.drawText("$pct%", tx, ty, pctPaint)
            }
            startAngle += sweep
        }

        // Right-side Legend
        val legX = cx + radius + 24f * s
        val rowH = (h * 0.78f / max(data.slices.size, 1)).coerceIn(18f * s, 28f * s)
        val startY = cy - (data.slices.size * rowH) / 2f + rowH * 0.5f
        val legLabelPaint = textPaint(p.textPrimary, 10.5f * ts, Paint.Align.LEFT)

        data.slices.forEachIndexed { idx, slice ->
            val col = parseColorOrDefault(slice.colorHex, p.seriesColors[idx % p.seriesColors.size])
            val y = startY + idx * rowH
            canvas.drawRoundRect(
                RectF(legX, y - 5f * s, legX + 10f * s, y + 5f * s),
                2.5f * s, 2.5f * s, fillPaint(col)
            )
            val pct = ((slice.value / total) * 100.0).roundToInt()
            canvas.drawText("${truncateLabel(slice.label, 14)} ($pct%)", legX + 15f * s, y + 3.5f * ts, legLabelPaint)
        }
    }

    private fun drawNumberLine(
        canvas: Canvas,
        data: VisualPayload.NumberLinePayload,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float
    ) {
        val left = 32f * s
        val right = w - 32f * s
        val cy = h * 0.54f
        fun toX(v: Double): Float = left + ((v - data.min) / (data.max - data.min)).toFloat() * (right - left)

        val axisPaint = strokePaint(p.axis, 2f * s)
        drawArrowLine(canvas, right, cy, left - 10f * s, cy, axisPaint, 6f * s)
        drawArrowLine(canvas, left, cy, right + 10f * s, cy, axisPaint, 6f * s)

        val tickPaint = textPaint(p.textSecondary, 10.5f * ts, Paint.Align.CENTER)
        var v = data.min
        var guard = 0
        while (v <= data.max + data.step * 0.01 && guard < 40) {
            val px = toX(v)
            canvas.drawLine(px, cy - 6f * s, px, cy + 6f * s, axisPaint)
            canvas.drawText(formatNumber(v), px, cy + 20f * ts, tickPaint)
            v += data.step
            guard++
        }

        // Intervals / rays
        val rayPaint = strokePaint(p.primary, 4.2f * s)
        data.intervals.forEach { iv ->
            val sx = iv.start?.let { toX(it).coerceIn(left, right) } ?: (left - 6f * s)
            val ex = iv.end?.let { toX(it).coerceIn(left, right) } ?: (right + 6f * s)
            canvas.drawLine(sx, cy, ex, cy, rayPaint)
            if (iv.start != null) {
                drawNumberLineDot(canvas, sx, cy, iv.startInclusive, p.primary, p.background, s)
            }
            if (iv.end != null) {
                drawNumberLineDot(canvas, ex, cy, iv.endInclusive, p.primary, p.background, s)
            }
        }

        // Markers
        val lblPaint = textPaint(p.textPrimary, 11f * ts, Paint.Align.CENTER, bold = true)
        data.markers.forEach { m ->
            val px = toX(m.value).coerceIn(left, right)
            drawNumberLineDot(canvas, px, cy, m.filled, p.secondary, p.background, s)
            val txt = m.label.ifBlank { formatNumber(m.value) }
            canvas.drawText(txt, px, cy - 14f * s, lblPaint)
        }
    }

    private fun drawNumberLineDot(canvas: Canvas, x: Float, y: Float, filled: Boolean, color: Int, bg: Int, s: Float) {
        canvas.drawCircle(x, y, 5.5f * s, fillPaint(if (filled) color else bg))
        canvas.drawCircle(x, y, 5.5f * s, strokePaint(color, 2.2f * s))
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // B. GEOMETRY FIGURES (MATHEMATICALLY PROPORTIONED)
    // ═══════════════════════════════════════════════════════════════════════════

    private fun drawGeometry(
        canvas: Canvas,
        g: VisualPayload.GeometryPayload,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float
    ) {
        // Custom coordinate / point-segment geometry if explicit vertices were provided
        if (g.points.size >= 2 && (g.figureType == "coordinate_geometry" || g.segments.isNotEmpty() || g.figureType == "geometry")) {
            drawCustomCoordinateGeometry(canvas, g, w, h, p, s, ts)
            return
        }

        when (g.figureType) {
            "right_triangle", "right_angle_triangle", "pythagoras", "pythagoras_theorem" ->
                drawRightTriangleAndPythagoras(canvas, g, w, h, p, s, ts)

            "equilateral_triangle", "isosceles_triangle", "scalene_triangle", "triangle" ->
                drawGeneralTriangle(canvas, g, w, h, p, s, ts)

            "square", "rectangle", "parallelogram", "trapezium", "rhombus", "quadrilateral" ->
                drawQuadrilateral(canvas, g, w, h, p, s, ts)

            "circle", "semicircle", "circle_chord_tangent" ->
                drawCircleFigure(canvas, g, w, h, p, s, ts)

            "polygon" ->
                drawRegularPolygon(canvas, g, w, h, p, s, ts)

            "parallel_lines", "parallel_transversal", "perpendicular_lines", "angle", "angle_bisector" ->
                drawLinesAndAngles(canvas, g, w, h, p, s, ts)

            "congruent_triangles", "similar_triangles" ->
                drawTriangleComparison(canvas, g, w, h, p, s, ts)

            "cube", "cuboid", "cylinder", "cone", "sphere", "3d_shape" ->
                draw3DShape(canvas, g, w, h, p, s, ts)

            else -> drawRightTriangleAndPythagoras(canvas, g, w, h, p, s, ts)
        }
    }

    private fun drawRightTriangleAndPythagoras(
        canvas: Canvas,
        g: VisualPayload.GeometryPayload,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float
    ) {
        val aVal = g.sideA ?: 3.0
        val bVal = g.sideB ?: 4.0
        val cVal = g.sideC ?: hypot(aVal, bVal)
        val unit = if (g.unit.isNotBlank()) " ${g.unit}" else ""
        val showSq = g.showAreaSquares

        val maxSide = max(aVal, bVal)
        val drawScale = if (showSq) {
            (min(w * 0.34f, h * 0.34f) / maxSide.toFloat())
        } else {
            (min(w * 0.58f, h * 0.56f) / maxSide.toFloat())
        }

        val basePx = (bVal * drawScale).toFloat()
        val heightPx = (aVal * drawScale).toFloat()

        // Right angle at C (bottom-left), B (bottom-right), A (top-left)
        val cx = if (showSq) w * 0.40f else (w - basePx) / 2f
        val cy = if (showSq) h * 0.62f else (h + heightPx) / 2f
        val bx = cx + basePx
        val by = cy
        val ax = cx
        val ay = cy - heightPx

        // Optional Pythagoras area squares a², b², c²
        if (showSq) {
            // Square on vertical leg a (left)
            val sqA = RectF(cx - heightPx, ay, cx, cy)
            canvas.drawRect(sqA, fillPaint(p.softFillBlue))
            canvas.drawRect(sqA, strokePaint(p.secondary, 1.5f * s))
            canvas.drawText("a²", sqA.centerX(), sqA.centerY() + 4f * ts, textPaint(p.secondary, 11.5f * ts, Paint.Align.CENTER, bold = true))

            // Square on base leg b (bottom)
            val sqB = RectF(cx, cy, bx, cy + basePx * 0.55f)
            canvas.drawRect(sqB, fillPaint(p.softFillAmber))
            canvas.drawRect(sqB, strokePaint(p.accentAmber, 1.5f * s))
            canvas.drawText("b²", sqB.centerX(), sqB.centerY() + 4f * ts, textPaint(p.accentAmber, 11.5f * ts, Paint.Align.CENTER, bold = true))
        }

        // Triangle fill & outline
        val triPath = Path().apply {
            moveTo(cx, cy); lineTo(bx, by); lineTo(ax, ay); close()
        }
        canvas.drawPath(triPath, fillPaint(p.softFillPrimary))
        canvas.drawPath(triPath, strokePaint(p.primary, 2.4f * s))

        // True 90° right-angle square marker
        val sqSize = min(16f * s, min(basePx, heightPx) * 0.24f)
        val raPath = Path().apply {
            moveTo(cx + sqSize, cy)
            lineTo(cx + sqSize, cy - sqSize)
            lineTo(cx, cy - sqSize)
        }
        canvas.drawPath(raPath, strokePaint(p.accentRose, 1.8f * s))
        canvas.drawText("90°", cx + sqSize + 14f * s, cy - sqSize * 0.4f, textPaint(p.accentRose, 9.5f * ts, Paint.Align.LEFT, bold = true))

        // Vertex labels
        val vA = g.vertexLabels.getOrNull(0) ?: "A"
        val vB = g.vertexLabels.getOrNull(1) ?: "B"
        val vC = g.vertexLabels.getOrNull(2) ?: "C"
        val vPaint = textPaint(p.textPrimary, 12f * ts, Paint.Align.CENTER, bold = true)
        canvas.drawText(vA, ax - 10f * s, ay - 6f * s, vPaint)
        canvas.drawText(vB, bx + 12f * s, by + 4f * ts, vPaint)
        canvas.drawText(vC, cx - 12f * s, cy + 12f * ts, vPaint)

        // Side labels
        val lblA = g.sideLabels.getOrNull(0) ?: "a = ${formatNumber(aVal)}$unit"
        val lblB = g.sideLabels.getOrNull(1) ?: "b = ${formatNumber(bVal)}$unit"
        val lblC = g.sideLabels.getOrNull(2) ?: "c = ${formatNumber(cVal)}$unit"
        val sPaint = textPaint(p.textPrimary, 11f * ts, Paint.Align.CENTER, bold = true)
        if (!showSq) {
            canvas.drawText(lblA, cx - 34f * s, (ay + cy) / 2f + 4f * ts, sPaint)
            canvas.drawText(lblB, (cx + bx) / 2f, cy + 20f * ts, sPaint)
        }
        // Hypotenuse label offset outward perpendicular to AB
        val midHx = (ax + bx) / 2f
        val midHy = (ay + by) / 2f
        canvas.drawText(lblC, midHx + 28f * s, midHy - 10f * s, textPaint(p.primary, 11.5f * ts, Paint.Align.LEFT, bold = true))

        if (showSq) {
            canvas.drawText(
                "a² + b² = c²",
                w * 0.74f,
                h * 0.22f,
                textPaint(p.primary, 13f * ts, Paint.Align.CENTER, bold = true)
            )
        }
    }

    private fun drawGeneralTriangle(
        canvas: Canvas,
        g: VisualPayload.GeometryPayload,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float
    ) {
        val basePx = w * 0.54f
        val heightPx = when (g.figureType) {
            "equilateral_triangle" -> basePx * (sqrt(3.0) / 2.0).toFloat()
            "isosceles_triangle" -> h * 0.58f
            else -> h * 0.50f
        }.coerceAtMost(h * 0.62f)

        val bx = (w - basePx) / 2f
        val by = (h + heightPx) / 2f
        val cx = bx + basePx
        val cy = by
        val ax = when (g.figureType) {
            "scalene_triangle" -> bx + basePx * 0.32f
            else -> w / 2f
        }
        val ay = by - heightPx

        val path = Path().apply { moveTo(ax, ay); lineTo(bx, by); lineTo(cx, cy); close() }
        canvas.drawPath(path, fillPaint(p.softFillPrimary))
        canvas.drawPath(path, strokePaint(p.primary, 2.3f * s))

        val vA = g.vertexLabels.getOrNull(0) ?: "A"
        val vB = g.vertexLabels.getOrNull(1) ?: "B"
        val vC = g.vertexLabels.getOrNull(2) ?: "C"
        val vPaint = textPaint(p.textPrimary, 12f * ts, Paint.Align.CENTER, bold = true)
        canvas.drawText(vA, ax, ay - 10f * s, vPaint)
        canvas.drawText(vB, bx - 12f * s, by + 12f * ts, vPaint)
        canvas.drawText(vC, cx + 12f * s, cy + 12f * ts, vPaint)

        val sPaint = textPaint(p.textSecondary, 10.5f * ts, Paint.Align.CENTER, bold = true)
        val unit = if (g.unit.isNotBlank()) " ${g.unit}" else ""
        val sideLeft = g.sideLabels.getOrNull(0) ?: g.sideA?.let { "${formatNumber(it)}$unit" }.orEmpty()
        val sideRight = g.sideLabels.getOrNull(1) ?: g.sideB?.let { "${formatNumber(it)}$unit" }.orEmpty()
        val sideBottom = g.sideLabels.getOrNull(2) ?: g.sideC?.let { "${formatNumber(it)}$unit" }.orEmpty()

        if (sideLeft.isNotBlank()) canvas.drawText(sideLeft, (ax + bx) / 2f - 24f * s, (ay + by) / 2f, sPaint)
        if (sideRight.isNotBlank()) canvas.drawText(sideRight, (ax + cx) / 2f + 24f * s, (ay + cy) / 2f, sPaint)
        if (sideBottom.isNotBlank()) canvas.drawText(sideBottom, (bx + cx) / 2f, by + 20f * ts, sPaint)

        if (g.figureType == "equilateral_triangle") {
            val aPaint = textPaint(p.accentRose, 10f * ts, Paint.Align.CENTER, bold = true)
            canvas.drawText("60°", ax, ay + 24f * ts, aPaint)
            canvas.drawText("60°", bx + 26f * s, by - 8f * s, aPaint)
            canvas.drawText("60°", cx - 26f * s, cy - 8f * s, aPaint)
        }
    }

    private fun drawQuadrilateral(
        canvas: Canvas,
        g: VisualPayload.GeometryPayload,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float
    ) {
        val rw = when (g.figureType) {
            "square", "rhombus" -> min(w * 0.44f, h * 0.54f)
            else -> w * 0.56f
        }
        val rh = when (g.figureType) {
            "square", "rhombus" -> rw
            else -> h * 0.44f
        }
        val l = (w - rw) / 2f
        val t = (h - rh) / 2f
        val r = l + rw
        val b = t + rh

        val pts = when (g.figureType) {
            "parallelogram" -> listOf(l + 28f * s to t, r + 14f * s to t, r - 14f * s to b, l - 14f * s to b)
            "trapezium" -> listOf(l + 32f * s to t, r - 32f * s to t, r to b, l to b)
            "rhombus" -> listOf(w / 2f to t, r to h / 2f, w / 2f to b, l to h / 2f)
            else -> listOf(l to t, r to t, r to b, l to b)
        }

        val path = Path().apply {
            pts.forEachIndexed { idx, (px, py) -> if (idx == 0) moveTo(px, py) else lineTo(px, py) }
            close()
        }
        canvas.drawPath(path, fillPaint(p.softFillBlue))
        canvas.drawPath(path, strokePaint(p.secondary, 2.3f * s))

        val unit = if (g.unit.isNotBlank()) " ${g.unit}" else ""
        val wLbl = g.sideLabels.getOrNull(0) ?: g.width?.let { "${formatNumber(it)}$unit" } ?: g.sideA?.let { "${formatNumber(it)}$unit" }.orEmpty()
        val hLbl = g.sideLabels.getOrNull(1) ?: g.height?.let { "${formatNumber(it)}$unit" } ?: g.sideB?.let { "${formatNumber(it)}$unit" }.orEmpty()
        val sPaint = textPaint(p.textPrimary, 11f * ts, Paint.Align.CENTER, bold = true)
        if (wLbl.isNotBlank()) canvas.drawText(wLbl, w / 2f, b + 20f * ts, sPaint)
        if (hLbl.isNotBlank()) canvas.drawText(hLbl, r + 24f * s, h / 2f + 4f * ts, sPaint)

        // Vertex labels
        val defaultVerts = listOf("A", "B", "C", "D")
        val vPaint = textPaint(p.textPrimary, 11.5f * ts, Paint.Align.CENTER, bold = true)
        pts.forEachIndexed { idx, (px, py) ->
            val v = g.vertexLabels.getOrNull(idx) ?: defaultVerts[idx]
            val oy = if (py <= h / 2f) -9f * s else 15f * ts
            canvas.drawText(v, px, py + oy, vPaint)
        }
    }

    private fun drawCircleFigure(
        canvas: Canvas,
        g: VisualPayload.GeometryPayload,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float
    ) {
        val rad = min(w, h) * 0.32f
        val cx = w * 0.50f
        val cy = if (g.figureType == "semicircle") h * 0.62f else h * 0.50f
        val oval = RectF(cx - rad, cy - rad, cx + rad, cy + rad)

        if (g.figureType == "semicircle") {
            canvas.drawArc(oval, 180f, 180f, true, fillPaint(p.softFillPrimary))
            canvas.drawArc(oval, 180f, 180f, true, strokePaint(p.primary, 2.3f * s))
        } else {
            canvas.drawCircle(cx, cy, rad, fillPaint(p.softFillPrimary))
            canvas.drawCircle(cx, cy, rad, strokePaint(p.primary, 2.3f * s))
        }

        // Center point O
        canvas.drawCircle(cx, cy, 3.5f * s, fillPaint(p.textPrimary))
        canvas.drawText("O", cx - 10f * s, cy - 8f * s, textPaint(p.textPrimary, 11f * ts, Paint.Align.CENTER, bold = true))

        val unit = if (g.unit.isNotBlank()) " ${g.unit}" else ""
        val rText = g.radius?.let { "r = ${formatNumber(it)}$unit" } ?: "r"
        val dText = g.radius?.let { "d = ${formatNumber(it * 2)}$unit" } ?: "d = 2r"

        // Diameter line (horizontal dashed)
        val dashPaint = strokePaint(p.secondary, 1.8f * s, dashed = true)
        canvas.drawLine(cx - rad, cy, cx + rad, cy, dashPaint)
        canvas.drawText(dText, cx, cy + 16f * ts, textPaint(p.secondary, 10.5f * ts, Paint.Align.CENTER, bold = true))

        // Radius line (angled 38 deg up-right)
        val rx = cx + rad * cos(Math.toRadians(-38.0)).toFloat()
        val ry = cy + rad * sin(Math.toRadians(-38.0)).toFloat()
        canvas.drawLine(cx, cy, rx, ry, strokePaint(p.accentRose, 2.2f * s))
        canvas.drawText(rText, (cx + rx) / 2f + 10f * s, (cy + ry) / 2f - 6f * s, textPaint(p.accentRose, 10.5f * ts, Paint.Align.LEFT, bold = true))

        // Chord & Tangent when requested
        if (g.figureType == "circle_chord_tangent") {
            val chY = cy - rad * 0.55f
            val halfCh = sqrt((rad * rad - (rad * 0.55f) * (rad * 0.55f)).toDouble()).toFloat()
            canvas.drawLine(cx - halfCh, chY, cx + halfCh, chY, strokePaint(p.accentAmber, 2f * s))
            canvas.drawText("Chord", cx, chY - 6f * s, textPaint(p.accentAmber, 10f * ts, Paint.Align.CENTER, bold = true))

            // Tangent at right-most point (cx + rad, cy)
            val tx = cx + rad
            canvas.drawLine(tx, cy - rad * 0.85f, tx, cy + rad * 0.85f, strokePaint(p.accentViolet, 2f * s))
            canvas.drawText("Tangent", tx + 8f * s, cy - rad * 0.55f, textPaint(p.accentViolet, 10f * ts, Paint.Align.LEFT, bold = true))
        }
    }

    private fun drawRegularPolygon(
        canvas: Canvas,
        g: VisualPayload.GeometryPayload,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float
    ) {
        val n = (g.sideCount ?: 6).coerceIn(3, 10)
        val rad = min(w, h) * 0.34f
        val cx = w / 2f
        val cy = h / 2f
        val path = Path()
        for (i in 0 until n) {
            val ang = -PI / 2.0 + 2.0 * PI * i / n
            val px = cx + (rad * cos(ang)).toFloat()
            val py = cy + (rad * sin(ang)).toFloat()
            if (i == 0) path.moveTo(px, py) else path.lineTo(px, py)
        }
        path.close()
        canvas.drawPath(path, fillPaint(p.softFillPrimary))
        canvas.drawPath(path, strokePaint(p.primary, 2.3f * s))
        val interior = ((n - 2) * 180.0 / n)
        canvas.drawText("$n-sided Polygon", cx, cy - 4f * s, textPaint(p.textPrimary, 11.5f * ts, Paint.Align.CENTER, bold = true))
        canvas.drawText("Each angle = ${formatNumber(interior)}°", cx, cy + 14f * ts, textPaint(p.textSecondary, 10f * ts, Paint.Align.CENTER))
    }

    private fun drawLinesAndAngles(
        canvas: Canvas,
        g: VisualPayload.GeometryPayload,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float
    ) {
        when (g.figureType) {
            "parallel_lines", "parallel_transversal" -> {
                val y1 = h * 0.34f
                val y2 = h * 0.68f
                val l = w * 0.14f
                val r = w * 0.86f
                val lineP = strokePaint(p.primary, 2.2f * s)
                drawArrowLine(canvas, l, y1, r, y1, lineP, 6f * s)
                drawArrowLine(canvas, l, y2, r, y2, lineP, 6f * s)
                // Transversal line
                canvas.drawLine(w * 0.34f, h * 0.14f, w * 0.66f, h * 0.88f, strokePaint(p.secondary, 2.2f * s))
                val lblP = textPaint(p.textPrimary, 10.5f * ts, Paint.Align.LEFT, bold = true)
                canvas.drawText("Line l₁ ∥ l₂", l, y1 - 10f * s, lblP)
                canvas.drawText("Transversal", w * 0.67f, h * 0.86f, textPaint(p.secondary, 10f * ts, Paint.Align.LEFT, bold = true))
                canvas.drawText("θ", w * 0.48f, y1 - 8f * s, textPaint(p.accentRose, 11.5f * ts, Paint.Align.CENTER, bold = true))
                canvas.drawText("θ", w * 0.61f, y2 - 8f * s, textPaint(p.accentRose, 11.5f * ts, Paint.Align.CENTER, bold = true))
            }

            "perpendicular_lines" -> {
                val cx = w * 0.50f
                val cy = h * 0.66f
                val lineP = strokePaint(p.primary, 2.3f * s)
                drawArrowLine(canvas, w * 0.16f, cy, w * 0.84f, cy, lineP, 6f * s)
                drawArrowLine(canvas, cx, cy, cx, h * 0.18f, strokePaint(p.secondary, 2.3f * s), 6f * s)
                val sq = 16f * s
                canvas.drawLine(cx + sq, cy, cx + sq, cy - sq, strokePaint(p.accentRose, 1.8f * s))
                canvas.drawLine(cx, cy - sq, cx + sq, cy - sq, strokePaint(p.accentRose, 1.8f * s))
                canvas.drawText("90° (AB ⊥ CD)", cx + 22f * s, cy - 22f * s, textPaint(p.accentRose, 11f * ts, Paint.Align.LEFT, bold = true))
            }

            else -> {
                // Angle or Angle Bisector
                val deg = (g.angleDegrees ?: 60.0).coerceIn(15.0, 165.0)
                val vx = w * 0.26f
                val vy = h * 0.72f
                val armLen = min(w * 0.56f, h * 0.56f)
                val rayP = strokePaint(p.primary, 2.3f * s)
                drawArrowLine(canvas, vx, vy, vx + armLen, vy, rayP, 6f * s)
                val rad = Math.toRadians(-deg)
                drawArrowLine(canvas, vx, vy, vx + (armLen * cos(rad)).toFloat(), vy + (armLen * sin(rad)).toFloat(), rayP, 6f * s)

                val arcR = armLen * 0.28f
                canvas.drawArc(
                    RectF(vx - arcR, vy - arcR, vx + arcR, vy + arcR),
                    0f, (-deg).toFloat(), false, strokePaint(p.accentRose, 2f * s)
                )
                val midRad = Math.toRadians(-deg / 2.0)
                canvas.drawText(
                    "${formatNumber(deg)}°",
                    vx + (arcR * 1.45f * cos(midRad)).toFloat(),
                    vy + (arcR * 1.45f * sin(midRad)).toFloat(),
                    textPaint(p.accentRose, 11f * ts, Paint.Align.LEFT, bold = true)
                )

                if (g.figureType == "angle_bisector") {
                    drawArrowLine(
                        canvas,
                        vx, vy,
                        vx + (armLen * 0.92f * cos(midRad)).toFloat(),
                        vy + (armLen * 0.92f * sin(midRad)).toFloat(),
                        strokePaint(p.secondary, 1.8f * s, dashed = true),
                        6f * s
                    )
                    canvas.drawText("Angle Bisector", vx + armLen * 0.58f, vy - armLen * 0.42f, textPaint(p.secondary, 10f * ts, Paint.Align.LEFT, bold = true))
                }
            }
        }
    }

    private fun drawTriangleComparison(
        canvas: Canvas,
        g: VisualPayload.GeometryPayload,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float
    ) {
        val isSimilar = g.figureType == "similar_triangles"
        val t1Base = w * 0.28f
        val t1H = h * 0.42f
        val t2Base = if (isSimilar) t1Base * 1.35f else t1Base
        val t2H = if (isSimilar) t1H * 1.35f else t1H

        fun drawTri(lx: Float, by: Float, bw: Float, bh: Float, labels: List<String>, col: Int, fill: Int) {
            val path = Path().apply {
                moveTo(lx + bw * 0.35f, by - bh)
                lineTo(lx, by)
                lineTo(lx + bw, by)
                close()
            }
            canvas.drawPath(path, fillPaint(fill))
            canvas.drawPath(path, strokePaint(col, 2.2f * s))
            val vp = textPaint(p.textPrimary, 11f * ts, Paint.Align.CENTER, bold = true)
            canvas.drawText(labels[0], lx + bw * 0.35f, by - bh - 7f * s, vp)
            canvas.drawText(labels[1], lx - 9f * s, by + 11f * ts, vp)
            canvas.drawText(labels[2], lx + bw + 9f * s, by + 11f * ts, vp)
        }

        drawTri(w * 0.10f, h * 0.74f, t1Base, t1H, listOf("A", "B", "C"), p.primary, p.softFillPrimary)
        drawTri(w * 0.52f, h * 0.74f, t2Base, t2H, listOf("D", "E", "F"), p.secondary, p.softFillBlue)
        val sym = if (isSimilar) "△ABC ∼ △DEF" else "△ABC ≅ △DEF"
        canvas.drawText(sym, w * 0.50f, h * 0.90f, textPaint(p.textPrimary, 12f * ts, Paint.Align.CENTER, bold = true))
    }

    private fun draw3DShape(
        canvas: Canvas,
        g: VisualPayload.GeometryPayload,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float
    ) {
        val solidP = strokePaint(p.primary, 2.2f * s)
        val hiddenP = strokePaint(p.primary, 1.4f * s, dashed = true)
        val lblP = textPaint(p.textPrimary, 10.5f * ts, Paint.Align.CENTER, bold = true)
        val unit = if (g.unit.isNotBlank()) " ${g.unit}" else ""

        when (g.figureType) {
            "cube", "cuboid" -> {
                val bw = if (g.figureType == "cube") min(w * 0.32f, h * 0.42f) else w * 0.40f
                val bh = if (g.figureType == "cube") bw else h * 0.34f
                val dx = bw * 0.32f
                val dy = bh * 0.28f
                val fx = (w - bw - dx) / 2f
                val fy = (h - bh + dy) / 2f
                val front = RectF(fx, fy, fx + bw, fy + bh)
                val back = RectF(fx + dx, fy - dy, fx + bw + dx, fy + bh - dy)

                canvas.drawRect(front, fillPaint(p.softFillPrimary))
                canvas.drawRect(front, solidP)
                // Visible top & right faces
                canvas.drawLine(front.left, front.top, back.left, back.top, solidP)
                canvas.drawLine(front.right, front.top, back.right, back.top, solidP)
                canvas.drawLine(front.right, front.bottom, back.right, back.bottom, solidP)
                canvas.drawLine(back.left, back.top, back.right, back.top, solidP)
                canvas.drawLine(back.right, back.top, back.right, back.bottom, solidP)
                // Dashed hidden edges
                canvas.drawLine(back.left, back.top, back.left, back.bottom, hiddenP)
                canvas.drawLine(back.left, back.bottom, back.right, back.bottom, hiddenP)
                canvas.drawLine(front.left, front.bottom, back.left, back.bottom, hiddenP)

                val lLbl = g.width?.let { "l = ${formatNumber(it)}$unit" } ?: "l"
                val hLbl = g.height?.let { "h = ${formatNumber(it)}$unit" } ?: "h"
                canvas.drawText(lLbl, front.centerX(), front.bottom + 18f * ts, lblP)
                canvas.drawText(hLbl, front.left - 18f * s, front.centerY(), lblP)
            }

            "cylinder" -> {
                val rx = w * 0.22f
                val ry = h * 0.08f
                val cx = w * 0.50f
                val topY = h * 0.24f
                val botY = h * 0.74f
                val topOval = RectF(cx - rx, topY - ry, cx + rx, topY + ry)
                val botOval = RectF(cx - rx, botY - ry, cx + rx, botY + ry)

                canvas.drawRect(cx - rx, topY, cx + rx, botY, fillPaint(p.softFillBlue))
                canvas.drawOval(topOval, fillPaint(p.softFillPrimary))
                canvas.drawOval(topOval, solidP)
                canvas.drawLine(cx - rx, topY, cx - rx, botY, solidP)
                canvas.drawLine(cx + rx, topY, cx + rx, botY, solidP)
                canvas.drawArc(botOval, 0f, 180f, false, solidP)
                canvas.drawArc(botOval, 180f, 180f, false, hiddenP)
                // Radius & height markers
                canvas.drawLine(cx, topY, cx + rx, topY, strokePaint(p.accentRose, 1.8f * s))
                canvas.drawText(g.radius?.let { "r = ${formatNumber(it)}$unit" } ?: "r", cx + rx * 0.45f, topY - 12f * s, textPaint(p.accentRose, 10.5f * ts, Paint.Align.CENTER, bold = true))
                canvas.drawText(g.height?.let { "h = ${formatNumber(it)}$unit" } ?: "h", cx + rx + 24f * s, (topY + botY) / 2f, lblP)
            }

            "cone" -> {
                val rx = w * 0.24f
                val ry = h * 0.08f
                val cx = w * 0.50f
                val apexY = h * 0.18f
                val baseY = h * 0.76f
                val baseOval = RectF(cx - rx, baseY - ry, cx + rx, baseY + ry)
                val conePath = Path().apply { moveTo(cx, apexY); lineTo(cx - rx, baseY); lineTo(cx + rx, baseY); close() }
                canvas.drawPath(conePath, fillPaint(p.softFillAmber))
                canvas.drawLine(cx, apexY, cx - rx, baseY, solidP)
                canvas.drawLine(cx, apexY, cx + rx, baseY, solidP)
                canvas.drawArc(baseOval, 0f, 180f, false, solidP)
                canvas.drawArc(baseOval, 180f, 180f, false, hiddenP)
                canvas.drawLine(cx, apexY, cx, baseY, hiddenP)
                canvas.drawLine(cx, baseY, cx + rx, baseY, strokePaint(p.accentRose, 1.8f * s))
                canvas.drawText("h", cx - 12f * s, (apexY + baseY) / 2f, lblP)
                canvas.drawText("r", cx + rx * 0.5f, baseY - 6f * s, textPaint(p.accentRose, 10.5f * ts, Paint.Align.CENTER, bold = true))
            }

            else -> {
                // Sphere
                val rad = min(w, h) * 0.34f
                val cx = w * 0.50f
                val cy = h * 0.50f
                canvas.drawCircle(cx, cy, rad, fillPaint(p.softFillBlue))
                canvas.drawCircle(cx, cy, rad, solidP)
                val eq = RectF(cx - rad, cy - rad * 0.30f, cx + rad, cy + rad * 0.30f)
                canvas.drawArc(eq, 0f, 180f, false, strokePaint(p.secondary, 1.5f * s))
                canvas.drawArc(eq, 180f, 180f, false, hiddenP)
                canvas.drawLine(cx, cy, cx + rad, cy, strokePaint(p.accentRose, 2f * s))
                canvas.drawText(g.radius?.let { "r = ${formatNumber(it)}$unit" } ?: "r", cx + rad * 0.5f, cy - 8f * s, textPaint(p.accentRose, 11f * ts, Paint.Align.CENTER, bold = true))
            }
        }
    }

    private fun drawCustomCoordinateGeometry(
        canvas: Canvas,
        g: VisualPayload.GeometryPayload,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float
    ) {
        val xs = g.points.map { it.x } + g.circles.flatMap { listOf(it.cx - it.radius, it.cx + it.radius) }
        val ys = g.points.map { it.y } + g.circles.flatMap { listOf(it.cy - it.radius, it.cy + it.radius) }
        val minX = floor((xs.minOrNull() ?: -4.0) - 1.5)
        val maxX = ceil((xs.maxOrNull() ?: 4.0) + 1.5)
        val minY = floor((ys.minOrNull() ?: -4.0) - 1.5)
        val maxY = ceil((ys.maxOrNull() ?: 4.0) + 1.5)

        val pad = 34f * s
        val plot = RectF(pad, pad * 0.7f, w - pad * 0.7f, h - pad)
        val span = max(maxX - minX, maxY - minY).coerceAtLeast(2.0)
        val cxWorld = (minX + maxX) / 2.0
        val cyWorld = (minY + maxY) / 2.0
        val unitPx = (min(plot.width(), plot.height()) / span).toFloat()

        fun toX(x: Double) = plot.centerX() + ((x - cxWorld) * unitPx).toFloat()
        fun toY(y: Double) = plot.centerY() - ((y - cyWorld) * unitPx).toFloat()

        if (g.showCoordinates) {
            val gridP = strokePaint(p.grid, 1f * s)
            val axisP = strokePaint(p.axis, 1.5f * s)
            for (gx in floor(cxWorld - span / 2).toInt()..ceil(cxWorld + span / 2).toInt()) {
                val px = toX(gx.toDouble())
                if (px in plot.left..plot.right) canvas.drawLine(px, plot.top, px, plot.bottom, gridP)
            }
            for (gy in floor(cyWorld - span / 2).toInt()..ceil(cyWorld + span / 2).toInt()) {
                val py = toY(gy.toDouble())
                if (py in plot.top..plot.bottom) canvas.drawLine(plot.left, py, plot.right, py, gridP)
            }
            val ox = toX(0.0).coerceIn(plot.left, plot.right)
            val oy = toY(0.0).coerceIn(plot.top, plot.bottom)
            drawArrowLine(canvas, plot.left, oy, plot.right, oy, axisP, 5f * s)
            drawArrowLine(canvas, ox, plot.bottom, ox, plot.top, axisP, 5f * s)
        }

        // Circles
        g.circles.forEach { c ->
            canvas.drawCircle(toX(c.cx), toY(c.cy), (c.radius * unitPx).toFloat(), fillPaint(p.softFillBlue))
            canvas.drawCircle(toX(c.cx), toY(c.cy), (c.radius * unitPx).toFloat(), strokePaint(p.secondary, 2f * s))
        }

        val ptMap = g.points.associateBy { it.name }
        if (g.segments.isNotEmpty()) {
            g.segments.forEach { seg ->
                val p1 = ptMap[seg.from] ?: return@forEach
                val p2 = ptMap[seg.to] ?: return@forEach
                val paint = strokePaint(p.primary, 2.2f * s, dashed = seg.dashed)
                if (seg.arrow) {
                    drawArrowLine(canvas, toX(p1.x), toY(p1.y), toX(p2.x), toY(p2.y), paint, 6f * s)
                } else {
                    canvas.drawLine(toX(p1.x), toY(p1.y), toX(p2.x), toY(p2.y), paint)
                }
                if (seg.label.isNotBlank()) {
                    canvas.drawText(
                        seg.label,
                        (toX(p1.x) + toX(p2.x)) / 2f,
                        (toY(p1.y) + toY(p2.y)) / 2f - 6f * s,
                        textPaint(p.textSecondary, 10f * ts, Paint.Align.CENTER, bold = true)
                    )
                }
            }
        } else if (g.points.size >= 3) {
            val poly = Path()
            g.points.forEachIndexed { idx, pt ->
                if (idx == 0) poly.moveTo(toX(pt.x), toY(pt.y)) else poly.lineTo(toX(pt.x), toY(pt.y))
            }
            poly.close()
            canvas.drawPath(poly, fillPaint(p.softFillPrimary))
            canvas.drawPath(poly, strokePaint(p.primary, 2.2f * s))
        }

        val lblP = textPaint(p.textPrimary, 10.5f * ts, Paint.Align.LEFT, bold = true)
        g.points.forEach { pt ->
            val px = toX(pt.x)
            val py = toY(pt.y)
            canvas.drawCircle(px, py, 4f * s, fillPaint(p.accentRose))
            val txt = if (g.showCoordinates) "${pt.name}(${formatNumber(pt.x)}, ${formatNumber(pt.y)})" else pt.name
            canvas.drawText(txt, px + 6f * s, py - 6f * s, lblP)
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // C. SCIENCE DIAGRAMS (BUILT-IN OFFLINE BIOLOGY, PHYSICS, CHEMISTRY)
    // ═══════════════════════════════════════════════════════════════════════════

    private fun drawScienceDiagram(
        canvas: Canvas,
        d: VisualPayload.ScienceDiagramPayload,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float
    ) {
        if (d.nodes.size >= 2) {
            drawGenericScienceNodes(canvas, d, w, h, p, s, ts)
            return
        }

        when (d.diagramKey) {
            "plant_cell" -> drawPlantCell(canvas, w, h, p, s, ts)
            "animal_cell" -> drawAnimalCell(canvas, w, h, p, s, ts)
            "human_heart" -> drawHumanHeart(canvas, w, h, p, s, ts)
            "photosynthesis" -> drawPhotosynthesis(canvas, w, h, p, s, ts)
            "electric_circuit" -> drawElectricCircuit(canvas, w, h, p, s, ts)
            "reflection_refraction", "light_rays" -> drawReflectionRefraction(canvas, w, h, p, s, ts)
            "force_diagram", "motion_diagram" -> drawForceDiagram(canvas, w, h, p, s, ts)
            "atomic_structure" -> drawAtomicStructure(canvas, w, h, p, s, ts)
            "molecule", "chemical_bonding" -> drawWaterMolecule(canvas, w, h, p, s, ts)
            "magnetic_field" -> drawMagneticField(canvas, w, h, p, s, ts)
            "digestive_system" -> drawLinearSystemDiagram(
                canvas, w, h, p, s, ts,
                listOf("Mouth", "Esophagus", "Stomach", "Small Intestine", "Large Intestine"),
                "Digestion Pathway"
            )
            "respiratory_system" -> drawLinearSystemDiagram(
                canvas, w, h, p, s, ts,
                listOf("Nose / Nasal Cavity", "Trachea", "Bronchi", "Lungs & Alveoli", "O₂ ↔ CO₂ Exchange"),
                "Human Respiratory Pathway"
            )
            "circulatory_system" -> drawLinearSystemDiagram(
                canvas, w, h, p, s, ts,
                listOf("Lungs (O₂ Rich)", "Left Heart", "Body Tissues", "Right Heart", "Back to Lungs"),
                "Double Circulation Loop"
            )
            "food_chain", "ecosystem" -> drawLinearSystemDiagram(
                canvas, w, h, p, s, ts,
                listOf("Sun (Energy)", "Producers (Plants)", "Primary Consumers", "Secondary Consumers", "Decomposers"),
                "Ecosystem Energy Flow"
            )
            "plant_anatomy" -> drawPlantAnatomy(canvas, w, h, p, s, ts)
            "simple_machine" -> drawSimpleMachineLever(canvas, w, h, p, s, ts)
            "energy_transformation" -> drawLinearSystemDiagram(
                canvas, w, h, p, s, ts,
                listOf("Solar Energy", "Electrical Energy", "Light & Heat Energy"),
                "Energy Transformation"
            )
            "chemical_reaction" -> drawLinearSystemDiagram(
                canvas, w, h, p, s, ts,
                listOf("Reactants (2H₂ + O₂)", "Activation Energy", "Products (2H₂O)"),
                "Chemical Reaction"
            )
            "periodic_excerpt" -> drawPeriodicExcerpt(canvas, w, h, p, s, ts)
            "lab_apparatus" -> drawLabApparatus(canvas, w, h, p, s, ts)
            else -> drawLinearSystemDiagram(
                canvas, w, h, p, s, ts,
                d.annotations.ifEmpty { listOf("Input", "Process", "Observation", "Result") },
                d.diagramKey.replace("_", " ").replaceFirstChar { it.uppercase() }
            )
        }
    }

    private fun drawPlantCell(canvas: Canvas, w: Float, h: Float, p: VisualThemePalette, s: Float, ts: Float) {
        val cell = RectF(w * 0.24f, h * 0.14f, w * 0.76f, h * 0.86f)
        // Cell wall (outer rigid box)
        canvas.drawRoundRect(cell, 20f * s, 20f * s, fillPaint(p.softFillPrimary))
        canvas.drawRoundRect(cell, 20f * s, 20f * s, strokePaint(p.primary, 4f * s))
        // Cell membrane (inner boundary)
        val mem = RectF(cell.left + 7f * s, cell.top + 7f * s, cell.right - 7f * s, cell.bottom - 7f * s)
        canvas.drawRoundRect(mem, 14f * s, 14f * s, strokePaint(p.accentTeal, 1.5f * s))

        // Large central vacuole
        val vac = RectF(cell.left + cell.width() * 0.34f, cell.top + cell.height() * 0.22f, cell.right - cell.width() * 0.12f, cell.bottom - cell.height() * 0.20f)
        canvas.drawRoundRect(vac, 16f * s, 16f * s, fillPaint(p.softFillBlue))
        canvas.drawRoundRect(vac, 16f * s, 16f * s, strokePaint(p.secondary, 1.8f * s))

        // Nucleus
        val nucX = cell.left + cell.width() * 0.22f
        val nucY = cell.top + cell.height() * 0.38f
        val nucR = min(cell.width(), cell.height()) * 0.14f
        canvas.drawCircle(nucX, nucY, nucR, fillPaint(p.softFillRose))
        canvas.drawCircle(nucX, nucY, nucR, strokePaint(p.accentViolet, 2f * s))
        canvas.drawCircle(nucX, nucY, nucR * 0.35f, fillPaint(p.accentViolet))

        // Chloroplasts (green ovals)
        val ch1 = RectF(cell.left + cell.width() * 0.12f, cell.bottom - cell.height() * 0.26f, cell.left + cell.width() * 0.28f, cell.bottom - cell.height() * 0.16f)
        val ch2 = RectF(cell.right - cell.width() * 0.32f, cell.top + cell.height() * 0.08f, cell.right - cell.width() * 0.16f, cell.top + cell.height() * 0.18f)
        canvas.drawOval(ch1, fillPaint(p.primary))
        canvas.drawOval(ch2, fillPaint(p.primary))

        // Mitochondrion (amber bean)
        val mito = RectF(cell.left + cell.width() * 0.14f, cell.top + cell.height() * 0.62f, cell.left + cell.width() * 0.27f, cell.top + cell.height() * 0.70f)
        canvas.drawOval(mito, fillPaint(p.accentAmber))

        // Callout labels with leader lines
        drawCalloutLabel(canvas, cell.left, cell.top + 22f * s, w * 0.04f, h * 0.18f, "Cell Wall", p, s, ts, alignRight = false)
        drawCalloutLabel(canvas, nucX - nucR, nucY, w * 0.04f, h * 0.42f, "Nucleus", p, s, ts, alignRight = false)
        drawCalloutLabel(canvas, ch1.left, ch1.centerY(), w * 0.04f, h * 0.78f, "Chloroplast", p, s, ts, alignRight = false)
        drawCalloutLabel(canvas, mem.right, mem.top + 18f * s, w * 0.96f, h * 0.18f, "Cell Membrane", p, s, ts, alignRight = true)
        drawCalloutLabel(canvas, vac.right, vac.centerY(), w * 0.96f, h * 0.50f, "Central Vacuole", p, s, ts, alignRight = true)
        drawCalloutLabel(canvas, mito.right, mito.centerY(), w * 0.96f, h * 0.80f, "Mitochondria", p, s, ts, alignRight = true)
    }

    private fun drawAnimalCell(canvas: Canvas, w: Float, h: Float, p: VisualThemePalette, s: Float, ts: Float) {
        val cx = w * 0.50f
        val cy = h * 0.50f
        val rx = w * 0.25f
        val ry = h * 0.35f
        val cellOval = RectF(cx - rx, cy - ry, cx + rx, cy + ry)
        canvas.drawOval(cellOval, fillPaint(p.softFillAmber))
        canvas.drawOval(cellOval, strokePaint(p.accentAmber, 2.5f * s))

        // Nucleus
        val nucR = min(rx, ry) * 0.34f
        canvas.drawCircle(cx, cy - 6f * s, nucR, fillPaint(p.softFillRose))
        canvas.drawCircle(cx, cy - 6f * s, nucR, strokePaint(p.accentViolet, 2.2f * s))
        canvas.drawCircle(cx, cy - 6f * s, nucR * 0.35f, fillPaint(p.accentViolet))

        // Mitochondria
        val mito = RectF(cx - rx * 0.62f, cy + ry * 0.22f, cx - rx * 0.26f, cy + ry * 0.44f)
        canvas.drawOval(mito, fillPaint(p.accentRose))

        // Small vacuole
        canvas.drawCircle(cx + rx * 0.48f, cy + ry * 0.25f, 10f * s, fillPaint(p.softFillBlue))
        canvas.drawCircle(cx + rx * 0.48f, cy + ry * 0.25f, 10f * s, strokePaint(p.secondary, 1.5f * s))

        drawCalloutLabel(canvas, cx - rx * 0.85f, cy - ry * 0.50f, w * 0.04f, h * 0.22f, "Cell Membrane", p, s, ts, false)
        drawCalloutLabel(canvas, mito.left, mito.centerY(), w * 0.04f, h * 0.72f, "Mitochondrion", p, s, ts, false)
        drawCalloutLabel(canvas, cx + nucR, cy - 6f * s, w * 0.96f, h * 0.32f, "Nucleus", p, s, ts, true)
        drawCalloutLabel(canvas, cx + rx * 0.55f, cy + ry * 0.25f, w * 0.96f, h * 0.68f, "Cytoplasm & Vacuole", p, s, ts, true)
    }

    private fun drawHumanHeart(canvas: Canvas, w: Float, h: Float, p: VisualThemePalette, s: Float, ts: Float) {
        val cx = w * 0.50f
        val top = h * 0.22f
        val bot = h * 0.84f
        val halfW = w * 0.18f

        // Right side (deoxygenated — soft blue) & Left side (oxygenated — soft rose)
        val rightAtrium = RectF(cx - halfW, top + 12f * s, cx - 2f * s, h * 0.48f)
        val rightVentricle = RectF(cx - halfW * 0.92f, h * 0.50f, cx - 2f * s, bot - 8f * s)
        val leftAtrium = RectF(cx + 2f * s, top + 12f * s, cx + halfW, h * 0.48f)
        val leftVentricle = RectF(cx + 2f * s, h * 0.50f, cx + halfW * 0.96f, bot)

        canvas.drawRoundRect(rightAtrium, 14f * s, 14f * s, fillPaint(p.softFillBlue))
        canvas.drawRoundRect(rightAtrium, 14f * s, 14f * s, strokePaint(p.secondary, 2f * s))
        canvas.drawRoundRect(rightVentricle, 16f * s, 16f * s, fillPaint(p.softFillBlue))
        canvas.drawRoundRect(rightVentricle, 16f * s, 16f * s, strokePaint(p.secondary, 2f * s))

        canvas.drawRoundRect(leftAtrium, 14f * s, 14f * s, fillPaint(p.softFillRose))
        canvas.drawRoundRect(leftAtrium, 14f * s, 14f * s, strokePaint(p.accentRose, 2f * s))
        canvas.drawRoundRect(leftVentricle, 16f * s, 16f * s, fillPaint(p.softFillRose))
        canvas.drawRoundRect(leftVentricle, 16f * s, 16f * s, strokePaint(p.accentRose, 2f * s))

        // Septum divider
        canvas.drawLine(cx, top + 14f * s, cx, bot - 4f * s, strokePaint(p.axis, 2.5f * s))

        // Aorta arch & Pulmonary artery
        val aorta = RectF(cx - 10f * s, h * 0.08f, cx + halfW * 0.7f, top + 24f * s)
        canvas.drawArc(aorta, 180f, 180f, false, strokePaint(p.accentRose, 4.5f * s))
        drawArrowLine(canvas, cx - halfW * 0.45f, top + 12f * s, cx - halfW * 0.45f, h * 0.08f, strokePaint(p.secondary, 3f * s), 5f * s)

        // Chamber internal labels
        val chP = textPaint(p.textPrimary, 9.5f * ts, Paint.Align.CENTER, bold = true)
        canvas.drawText("RA", rightAtrium.centerX(), rightAtrium.centerY() + 3f * ts, chP)
        canvas.drawText("RV", rightVentricle.centerX(), rightVentricle.centerY() + 3f * ts, chP)
        canvas.drawText("LA", leftAtrium.centerX(), leftAtrium.centerY() + 3f * ts, chP)
        canvas.drawText("LV", leftVentricle.centerX(), leftVentricle.centerY() + 3f * ts, chP)

        // Flow arrows between atria and ventricles
        drawArrowLine(canvas, rightAtrium.centerX(), rightAtrium.bottom - 4f * s, rightVentricle.centerX(), rightVentricle.top + 10f * s, strokePaint(p.secondary, 2f * s), 5f * s)
        drawArrowLine(canvas, leftAtrium.centerX(), leftAtrium.bottom - 4f * s, leftVentricle.centerX(), leftVentricle.top + 10f * s, strokePaint(p.accentRose, 2f * s), 5f * s)

        // Callouts
        drawCalloutLabel(canvas, cx - halfW * 0.45f, h * 0.14f, w * 0.03f, h * 0.14f, "Vena Cava / Pulm. Artery", p, s, ts, false)
        drawCalloutLabel(canvas, rightAtrium.left, rightAtrium.centerY(), w * 0.03f, h * 0.40f, "Right Atrium (Deoxy.)", p, s, ts, false)
        drawCalloutLabel(canvas, rightVentricle.left, rightVentricle.centerY(), w * 0.03f, h * 0.72f, "Right Ventricle", p, s, ts, false)
        drawCalloutLabel(canvas, cx + halfW * 0.5f, h * 0.12f, w * 0.97f, h * 0.14f, "Aorta (To Body)", p, s, ts, true)
        drawCalloutLabel(canvas, leftAtrium.right, leftAtrium.centerY(), w * 0.97f, h * 0.40f, "Left Atrium (O₂ Rich)", p, s, ts, true)
        drawCalloutLabel(canvas, leftVentricle.right, leftVentricle.centerY(), w * 0.97f, h * 0.72f, "Left Ventricle", p, s, ts, true)
    }

    private fun drawPhotosynthesis(canvas: Canvas, w: Float, h: Float, p: VisualThemePalette, s: Float, ts: Float) {
        // Sun top-left
        val sunX = w * 0.16f
        val sunY = h * 0.20f
        canvas.drawCircle(sunX, sunY, 18f * s, fillPaint(p.accentAmber))
        canvas.drawText("Sunlight", sunX, sunY + 30f * ts, textPaint(p.accentAmber, 10f * ts, Paint.Align.CENTER, bold = true))

        // Central green leaf
        val leaf = RectF(w * 0.34f, h * 0.28f, w * 0.66f, h * 0.72f)
        canvas.drawOval(leaf, fillPaint(p.softFillPrimary))
        canvas.drawOval(leaf, strokePaint(p.primary, 2.5f * s))
        canvas.drawLine(leaf.left + 12f * s, leaf.centerY(), leaf.right - 12f * s, leaf.centerY(), strokePaint(p.primary, 1.5f * s))
        canvas.drawText("Leaf", leaf.centerX(), leaf.centerY() - 6f * s, textPaint(p.primary, 12f * ts, Paint.Align.CENTER, bold = true))
        canvas.drawText("(Chlorophyll)", leaf.centerX(), leaf.centerY() + 12f * ts, textPaint(p.textSecondary, 9.5f * ts, Paint.Align.CENTER))

        // Arrows into leaf
        drawArrowLine(canvas, sunX + 18f * s, sunY + 8f * s, leaf.left + 14f * s, leaf.top + 20f * s, strokePaint(p.accentAmber, 2f * s), 6f * s)
        drawArrowLine(canvas, w * 0.10f, h * 0.56f, leaf.left - 4f * s, leaf.centerY() + 10f * s, strokePaint(p.secondary, 2f * s), 6f * s)
        canvas.drawText("CO₂ (Air)", w * 0.14f, h * 0.50f, textPaint(p.secondary, 10f * ts, Paint.Align.CENTER, bold = true))

        drawArrowLine(canvas, leaf.centerX(), h * 0.88f, leaf.centerX(), leaf.bottom + 4f * s, strokePaint(p.accentTeal, 2f * s), 6f * s)
        canvas.drawText("H₂O (Roots)", leaf.centerX(), h * 0.95f, textPaint(p.accentTeal, 10f * ts, Paint.Align.CENTER, bold = true))

        // Outputs right
        drawArrowLine(canvas, leaf.right + 4f * s, leaf.centerY() - 14f * s, w * 0.84f, h * 0.34f, strokePaint(p.primary, 2.2f * s), 6f * s)
        canvas.drawText("O₂ Released", w * 0.86f, h * 0.28f, textPaint(p.primary, 10f * ts, Paint.Align.CENTER, bold = true))
        drawArrowLine(canvas, leaf.right + 4f * s, leaf.centerY() + 14f * s, w * 0.84f, h * 0.66f, strokePaint(p.accentRose, 2.2f * s), 6f * s)
        canvas.drawText("Glucose (Food)", w * 0.86f, h * 0.74f, textPaint(p.accentRose, 10f * ts, Paint.Align.CENTER, bold = true))
    }

    private fun drawElectricCircuit(canvas: Canvas, w: Float, h: Float, p: VisualThemePalette, s: Float, ts: Float) {
        val l = w * 0.20f
        val r = w * 0.80f
        val t = h * 0.24f
        val b = h * 0.76f
        val wireP = strokePaint(p.axis, 2.2f * s)

        // Rectangular circuit loop
        canvas.drawRect(l, t, r, b, wireP)

        // Battery on left wire (erase segment + draw + and - plates)
        val midY = (t + b) / 2f
        canvas.drawRect(l - 12f * s, midY - 12f * s, l + 12f * s, midY + 12f * s, fillPaint(p.background))
        canvas.drawLine(l - 14f * s, midY - 5f * s, l + 14f * s, midY - 5f * s, strokePaint(p.accentRose, 2.6f * s))
        canvas.drawLine(l - 8f * s, midY + 5f * s, l + 8f * s, midY + 5f * s, strokePaint(p.secondary, 3.4f * s))
        canvas.drawText("+", l - 18f * s, midY - 10f * s, textPaint(p.accentRose, 11f * ts, Paint.Align.CENTER, bold = true))
        canvas.drawText("Battery (V)", l - 4f * s, midY + 34f * ts, textPaint(p.textPrimary, 10f * ts, Paint.Align.CENTER, bold = true))

        // Bulb / Resistor on top wire
        val midX = (l + r) / 2f
        canvas.drawCircle(midX, t, 16f * s, fillPaint(p.softFillAmber))
        canvas.drawCircle(midX, t, 16f * s, strokePaint(p.accentAmber, 2.2f * s))
        canvas.drawLine(midX - 8f * s, t - 8f * s, midX + 8f * s, t + 8f * s, strokePaint(p.accentAmber, 1.8f * s))
        canvas.drawLine(midX + 8f * s, t - 8f * s, midX - 8f * s, t + 8f * s, strokePaint(p.accentAmber, 1.8f * s))
        canvas.drawText("Bulb / Resistor (R)", midX, t - 22f * s, textPaint(p.textPrimary, 10.5f * ts, Paint.Align.CENTER, bold = true))

        // Ammeter on right wire
        canvas.drawCircle(r, midY, 15f * s, fillPaint(p.softFillBlue))
        canvas.drawCircle(r, midY, 15f * s, strokePaint(p.secondary, 2f * s))
        canvas.drawText("A", r, midY + 4f * ts, textPaint(p.secondary, 11.5f * ts, Paint.Align.CENTER, bold = true))
        canvas.drawText("Ammeter", r, midY + 28f * ts, textPaint(p.textSecondary, 9.5f * ts, Paint.Align.CENTER))

        // Switch on bottom wire
        canvas.drawRect(midX - 18f * s, b - 8f * s, midX + 18f * s, b + 8f * s, fillPaint(p.background))
        canvas.drawCircle(midX - 16f * s, b, 3.5f * s, fillPaint(p.primary))
        canvas.drawCircle(midX + 16f * s, b, 3.5f * s, fillPaint(p.primary))
        canvas.drawLine(midX - 16f * s, b, midX + 14f * s, b - 10f * s, strokePaint(p.primary, 2.4f * s))
        canvas.drawText("Switch", midX, b + 20f * ts, textPaint(p.textPrimary, 10f * ts, Paint.Align.CENTER, bold = true))

        // Current arrow I
        drawArrowLine(canvas, l + 24f * s, t - 8f * s, l + 58f * s, t - 8f * s, strokePaint(p.primary, 2f * s), 5f * s)
        canvas.drawText("Current (I)", l + 40f * s, t - 14f * s, textPaint(p.primary, 9.5f * ts, Paint.Align.CENTER, bold = true))
    }

    private fun drawReflectionRefraction(canvas: Canvas, w: Float, h: Float, p: VisualThemePalette, s: Float, ts: Float) {
        val midY = h * 0.50f
        val cx = w * 0.50f
        // Lower denser medium (glass/water)
        canvas.drawRect(w * 0.08f, midY, w * 0.92f, h * 0.88f, fillPaint(p.softFillBlue))
        canvas.drawLine(w * 0.08f, midY, w * 0.92f, midY, strokePaint(p.axis, 2f * s))
        // Normal line (dashed vertical)
        canvas.drawLine(cx, h * 0.12f, cx, h * 0.88f, strokePaint(p.textSecondary, 1.5f * s, dashed = true))

        // Incident ray, Reflected ray, Refracted ray
        drawArrowLine(canvas, w * 0.18f, h * 0.18f, cx, midY, strokePaint(p.accentAmber, 2.5f * s), 7f * s)
        drawArrowLine(canvas, cx, midY, w * 0.82f, h * 0.18f, strokePaint(p.accentRose, 2.2f * s), 7f * s)
        drawArrowLine(canvas, cx, midY, w * 0.68f, h * 0.86f, strokePaint(p.primary, 2.5f * s), 7f * s)

        canvas.drawText("Normal", cx + 6f * s, h * 0.16f, textPaint(p.textSecondary, 9.5f * ts, Paint.Align.LEFT))
        canvas.drawText("Incident Ray (i)", w * 0.24f, h * 0.15f, textPaint(p.accentAmber, 10f * ts, Paint.Align.CENTER, bold = true))
        canvas.drawText("Reflected Ray (r)", w * 0.78f, h * 0.15f, textPaint(p.accentRose, 10f * ts, Paint.Align.CENTER, bold = true))
        canvas.drawText("Refracted Ray", w * 0.76f, h * 0.76f, textPaint(p.primary, 10f * ts, Paint.Align.CENTER, bold = true))
        canvas.drawText("Air (n₁)", w * 0.14f, midY - 8f * s, textPaint(p.textSecondary, 9.5f * ts, Paint.Align.LEFT))
        canvas.drawText("Glass / Water (n₂)", w * 0.14f, midY + 16f * ts, textPaint(p.secondary, 9.5f * ts, Paint.Align.LEFT, bold = true))
    }

    private fun drawForceDiagram(canvas: Canvas, w: Float, h: Float, p: VisualThemePalette, s: Float, ts: Float) {
        val cx = w * 0.50f
        val cy = h * 0.52f
        val box = RectF(cx - 34f * s, cy - 26f * s, cx + 34f * s, cy + 26f * s)
        // Surface line
        canvas.drawLine(w * 0.12f, box.bottom, w * 0.88f, box.bottom, strokePaint(p.axis, 2f * s))
        canvas.drawRoundRect(box, 6f * s, 6f * s, fillPaint(p.softFillBlue))
        canvas.drawRoundRect(box, 6f * s, 6f * s, strokePaint(p.secondary, 2.2f * s))
        canvas.drawText("m", cx, cy + 4f * ts, textPaint(p.textPrimary, 12f * ts, Paint.Align.CENTER, bold = true))

        // Four force vectors
        drawArrowLine(canvas, cx, box.top, cx, h * 0.14f, strokePaint(p.primary, 2.5f * s), 7f * s)
        drawArrowLine(canvas, cx, box.bottom, cx, h * 0.90f, strokePaint(p.accentRose, 2.5f * s), 7f * s)
        drawArrowLine(canvas, box.right, cy, w * 0.84f, cy, strokePaint(p.secondary, 2.5f * s), 7f * s)
        drawArrowLine(canvas, box.left, cy, w * 0.22f, cy, strokePaint(p.accentAmber, 2.5f * s), 7f * s)

        canvas.drawText("Normal Force (N)", cx + 8f * s, h * 0.18f, textPaint(p.primary, 10f * ts, Paint.Align.LEFT, bold = true))
        canvas.drawText("Weight (W = mg)", cx + 8f * s, h * 0.88f, textPaint(p.accentRose, 10f * ts, Paint.Align.LEFT, bold = true))
        canvas.drawText("Applied Force (F)", w * 0.78f, cy - 10f * s, textPaint(p.secondary, 10f * ts, Paint.Align.CENTER, bold = true))
        canvas.drawText("Friction (f)", w * 0.24f, cy - 10f * s, textPaint(p.accentAmber, 10f * ts, Paint.Align.CENTER, bold = true))
    }

    private fun drawAtomicStructure(canvas: Canvas, w: Float, h: Float, p: VisualThemePalette, s: Float, ts: Float) {
        val cx = w * 0.46f
        val cy = h * 0.50f
        val r1 = min(w, h) * 0.19f
        val r2 = min(w, h) * 0.34f

        canvas.drawCircle(cx, cy, r1, strokePaint(p.border, 1.6f * s))
        canvas.drawCircle(cx, cy, r2, strokePaint(p.border, 1.6f * s))

        // Nucleus
        canvas.drawCircle(cx, cy, 16f * s, fillPaint(p.softFillRose))
        canvas.drawCircle(cx, cy, 16f * s, strokePaint(p.accentRose, 2f * s))
        canvas.drawText("p⁺ n⁰", cx, cy + 4f * ts, textPaint(p.accentRose, 9.5f * ts, Paint.Align.CENTER, bold = true))

        // Electrons (Carbon example: 2 inner, 4 outer)
        val eFill = fillPaint(p.secondary)
        listOf(0.0, PI).forEach { a ->
            canvas.drawCircle(cx + (r1 * cos(a)).toFloat(), cy + (r1 * sin(a)).toFloat(), 5f * s, eFill)
        }
        listOf(PI / 4, 3 * PI / 4, 5 * PI / 4, 7 * PI / 4).forEach { a ->
            canvas.drawCircle(cx + (r2 * cos(a)).toFloat(), cy + (r2 * sin(a)).toFloat(), 5f * s, eFill)
        }

        drawCalloutLabel(canvas, cx + 16f * s, cy, w * 0.96f, h * 0.24f, "Nucleus (Protons + Neutrons)", p, s, ts, true)
        drawCalloutLabel(canvas, cx + r1, cy, w * 0.96f, h * 0.50f, "Inner Electron Shell (K)", p, s, ts, true)
        drawCalloutLabel(canvas, cx + (r2 * cos(PI / 4)).toFloat(), cy + (r2 * sin(PI / 4)).toFloat(), w * 0.96f, h * 0.78f, "Valence Electrons (e⁻)", p, s, ts, true)
    }

    private fun drawWaterMolecule(canvas: Canvas, w: Float, h: Float, p: VisualThemePalette, s: Float, ts: Float) {
        val ox = w * 0.50f
        val oy = h * 0.38f
        val bondLen = min(w, h) * 0.30f
        val halfAngle = Math.toRadians(52.25) // 104.5° bond angle
        val h1x = ox - (bondLen * sin(halfAngle)).toFloat()
        val h1y = oy + (bondLen * cos(halfAngle)).toFloat()
        val h2x = ox + (bondLen * sin(halfAngle)).toFloat()
        val h2y = oy + (bondLen * cos(halfAngle)).toFloat()

        canvas.drawLine(ox, oy, h1x, h1y, strokePaint(p.axis, 4f * s))
        canvas.drawLine(ox, oy, h2x, h2y, strokePaint(p.axis, 4f * s))

        canvas.drawCircle(ox, oy, 24f * s, fillPaint(p.accentRose))
        canvas.drawText("O", ox, oy + 5f * ts, textPaint(Color.WHITE, 14f * ts, Paint.Align.CENTER, bold = true))

        canvas.drawCircle(h1x, h1y, 17f * s, fillPaint(p.secondary))
        canvas.drawText("H", h1x, h1y + 4.5f * ts, textPaint(Color.WHITE, 12f * ts, Paint.Align.CENTER, bold = true))

        canvas.drawCircle(h2x, h2y, 17f * s, fillPaint(p.secondary))
        canvas.drawText("H", h2x, h2y + 4.5f * ts, textPaint(Color.WHITE, 12f * ts, Paint.Align.CENTER, bold = true))

        canvas.drawText("104.5°", ox, oy + 44f * ts, textPaint(p.textSecondary, 10.5f * ts, Paint.Align.CENTER, bold = true))
        canvas.drawText("Covalent Bonds (H₂O)", ox, h * 0.88f, textPaint(p.textPrimary, 11f * ts, Paint.Align.CENTER, bold = true))
    }

    private fun drawMagneticField(canvas: Canvas, w: Float, h: Float, p: VisualThemePalette, s: Float, ts: Float) {
        val cx = w * 0.50f
        val cy = h * 0.50f
        val mw = w * 0.34f
        val mh = h * 0.18f

        // Curved field loops N -> S
        val fieldP = strokePaint(p.primary, 1.6f * s)
        listOf(1.5f, 2.4f).forEach { mult ->
            val topOval = RectF(cx - mw * 0.65f, cy - mh * mult, cx + mw * 0.65f, cy + mh * mult)
            canvas.drawOval(topOval, fieldP)
        }

        // Bar magnet N (rose) / S (blue)
        val north = RectF(cx - mw / 2f, cy - mh / 2f, cx, cy + mh / 2f)
        val south = RectF(cx, cy - mh / 2f, cx + mw / 2f, cy + mh / 2f)
        canvas.drawRect(north, fillPaint(p.accentRose))
        canvas.drawRect(south, fillPaint(p.secondary))
        canvas.drawRect(north.left, north.top, south.right, south.bottom, strokePaint(p.axis, 1.8f * s))

        val poleP = textPaint(Color.WHITE, 13f * ts, Paint.Align.CENTER, bold = true)
        canvas.drawText("N", north.centerX(), north.centerY() + 4.5f * ts, poleP)
        canvas.drawText("S", south.centerX(), south.centerY() + 4.5f * ts, poleP)
        canvas.drawText("Field Lines: N → S", cx, h * 0.90f, textPaint(p.textPrimary, 10.5f * ts, Paint.Align.CENTER, bold = true))
    }

    private fun drawPlantAnatomy(canvas: Canvas, w: Float, h: Float, p: VisualThemePalette, s: Float, ts: Float) {
        val cx = w * 0.48f
        val groundY = h * 0.66f
        canvas.drawLine(w * 0.14f, groundY, w * 0.86f, groundY, strokePaint(p.accentAmber, 2f * s))
        // Stem
        canvas.drawLine(cx, h * 0.22f, cx, groundY, strokePaint(p.primary, 4f * s))
        // Flower
        canvas.drawCircle(cx, h * 0.18f, 16f * s, fillPaint(p.accentRose))
        canvas.drawCircle(cx, h * 0.18f, 7f * s, fillPaint(p.accentAmber))
        // Leaves
        canvas.drawOval(RectF(cx - 42f * s, h * 0.36f, cx - 2f * s, h * 0.46f), fillPaint(p.primary))
        canvas.drawOval(RectF(cx + 2f * s, h * 0.44f, cx + 44f * s, h * 0.54f), fillPaint(p.primary))
        // Roots
        val rootP = strokePaint(p.accentAmber, 2.2f * s)
        canvas.drawLine(cx, groundY, cx, h * 0.88f, rootP)
        canvas.drawLine(cx, groundY + 12f * s, cx - 28f * s, h * 0.86f, rootP)
        canvas.drawLine(cx, groundY + 14f * s, cx + 28f * s, h * 0.86f, rootP)

        drawCalloutLabel(canvas, cx + 16f * s, h * 0.18f, w * 0.94f, h * 0.18f, "Flower (Reproduction)", p, s, ts, true)
        drawCalloutLabel(canvas, cx - 42f * s, h * 0.41f, w * 0.06f, h * 0.41f, "Leaf (Photosynthesis)", p, s, ts, false)
        drawCalloutLabel(canvas, cx + 4f * s, h * 0.58f, w * 0.94f, h * 0.56f, "Stem (Transport)", p, s, ts, true)
        drawCalloutLabel(canvas, cx + 24f * s, h * 0.82f, w * 0.94f, h * 0.82f, "Roots (Water Absorption)", p, s, ts, true)
    }

    private fun drawSimpleMachineLever(canvas: Canvas, w: Float, h: Float, p: VisualThemePalette, s: Float, ts: Float) {
        val fx = w * 0.44f
        val fy = h * 0.62f
        // Fulcrum triangle
        val ful = Path().apply { moveTo(fx, fy); lineTo(fx - 18f * s, h * 0.78f); lineTo(fx + 18f * s, h * 0.78f); close() }
        canvas.drawPath(ful, fillPaint(p.accentAmber))
        // Lever bar
        canvas.drawLine(w * 0.16f, fy - 12f * s, w * 0.84f, fy + 16f * s, strokePaint(p.axis, 4.5f * s))
        // Load box on left
        val load = RectF(w * 0.18f, fy - 42f * s, w * 0.30f, fy - 12f * s)
        canvas.drawRoundRect(load, 4f * s, 4f * s, fillPaint(p.softFillBlue))
        canvas.drawRoundRect(load, 4f * s, 4f * s, strokePaint(p.secondary, 2f * s))
        canvas.drawText("Load", load.centerX(), load.centerY() + 4f * ts, textPaint(p.secondary, 10f * ts, Paint.Align.CENTER, bold = true))
        // Effort arrow on right
        drawArrowLine(canvas, w * 0.80f, fy - 34f * s, w * 0.80f, fy + 10f * s, strokePaint(p.primary, 2.6f * s), 7f * s)
        canvas.drawText("Effort", w * 0.80f, fy - 40f * s, textPaint(p.primary, 10.5f * ts, Paint.Align.CENTER, bold = true))
        canvas.drawText("Fulcrum", fx, h * 0.88f, textPaint(p.accentAmber, 10.5f * ts, Paint.Align.CENTER, bold = true))
    }

    private fun drawPeriodicExcerpt(canvas: Canvas, w: Float, h: Float, p: VisualThemePalette, s: Float, ts: Float) {
        val elements = listOf(
            Triple("1", "H", "Hydrogen"), Triple("2", "He", "Helium"),
            Triple("6", "C", "Carbon"), Triple("7", "N", "Nitrogen"),
            Triple("8", "O", "Oxygen"), Triple("11", "Na", "Sodium"),
            Triple("17", "Cl", "Chlorine"), Triple("26", "Fe", "Iron")
        )
        val cols = 4
        val rows = 2
        val pad = 16f * s
        val cellW = (w - pad * 2 - 24f * s) / cols
        val cellH = (h - pad * 2 - 16f * s) / rows
        elements.forEachIndexed { idx, (num, sym, name) ->
            val r = idx / cols
            val c = idx % cols
            val x = pad + c * (cellW + 8f * s)
            val y = pad + r * (cellH + 10f * s)
            val rect = RectF(x, y, x + cellW, y + cellH)
            canvas.drawRoundRect(rect, 8f * s, 8f * s, fillPaint(p.surface))
            canvas.drawRoundRect(rect, 8f * s, 8f * s, strokePaint(p.primary, 1.6f * s))
            canvas.drawText(num, x + 7f * s, y + 14f * ts, textPaint(p.textSecondary, 9f * ts, Paint.Align.LEFT))
            canvas.drawText(sym, rect.centerX(), rect.centerY() + 5f * ts, textPaint(p.primary, 15f * ts, Paint.Align.CENTER, bold = true))
            canvas.drawText(name, rect.centerX(), rect.bottom - 8f * s, textPaint(p.textPrimary, 9f * ts, Paint.Align.CENTER))
        }
    }

    private fun drawLabApparatus(canvas: Canvas, w: Float, h: Float, p: VisualThemePalette, s: Float, ts: Float) {
        // Beaker on left
        val bx = w * 0.28f
        val beaker = RectF(bx - 28f * s, h * 0.34f, bx + 28f * s, h * 0.76f)
        canvas.drawRect(beaker.left + 2f * s, h * 0.54f, beaker.right - 2f * s, beaker.bottom - 2f * s, fillPaint(p.softFillBlue))
        canvas.drawLine(beaker.left, beaker.top, beaker.left, beaker.bottom, strokePaint(p.axis, 2.2f * s))
        canvas.drawLine(beaker.right, beaker.top, beaker.right, beaker.bottom, strokePaint(p.axis, 2.2f * s))
        canvas.drawLine(beaker.left, beaker.bottom, beaker.right, beaker.bottom, strokePaint(p.axis, 2.2f * s))
        canvas.drawText("Beaker", bx, h * 0.88f, textPaint(p.textPrimary, 10.5f * ts, Paint.Align.CENTER, bold = true))

        // Conical Flask on right
        val fx = w * 0.70f
        val flaskPath = Path().apply {
            moveTo(fx - 10f * s, h * 0.24f)
            lineTo(fx - 10f * s, h * 0.42f)
            lineTo(fx - 34f * s, h * 0.76f)
            lineTo(fx + 34f * s, h * 0.76f)
            lineTo(fx + 10f * s, h * 0.42f)
            lineTo(fx + 10f * s, h * 0.24f)
        }
        canvas.drawPath(flaskPath, fillPaint(p.softFillPrimary))
        canvas.drawPath(flaskPath, strokePaint(p.axis, 2.2f * s))
        canvas.drawText("Conical Flask", fx, h * 0.88f, textPaint(p.textPrimary, 10.5f * ts, Paint.Align.CENTER, bold = true))
    }

    private fun drawGenericScienceNodes(
        canvas: Canvas,
        d: VisualPayload.ScienceDiagramPayload,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float
    ) {
        val nodeMap = d.nodes.associateBy { it.id }
        val connP = strokePaint(p.secondary, 1.8f * s)
        d.connections.forEach { conn ->
            val from = nodeMap[conn.fromId] ?: return@forEach
            val to = nodeMap[conn.toId] ?: return@forEach
            val x1 = from.xFrac * w
            val y1 = from.yFrac * h
            val x2 = to.xFrac * w
            val y2 = to.yFrac * h
            if (conn.directed) {
                drawArrowLine(canvas, x1, y1, x2, y2, connP, 6f * s)
            } else {
                canvas.drawLine(x1, y1, x2, y2, connP)
            }
            if (conn.label.isNotBlank()) {
                canvas.drawText(conn.label, (x1 + x2) / 2f, (y1 + y2) / 2f - 5f * s, textPaint(p.textSecondary, 9.5f * ts, Paint.Align.CENTER))
            }
        }

        val lblP = textPaint(p.textPrimary, 10.5f * ts, Paint.Align.CENTER, bold = true)
        d.nodes.forEachIndexed { idx, node ->
            val cx = node.xFrac * w
            val cy = node.yFrac * h
            val tw = max(lblP.measureText(node.label) + 22f * s, 68f * s)
            val rect = RectF(cx - tw / 2f, cy - 16f * s, cx + tw / 2f, cy + 16f * s)
            val accent = p.seriesColors[idx % p.seriesColors.size]
            canvas.drawRoundRect(rect, 10f * s, 10f * s, fillPaint(p.surface))
            canvas.drawRoundRect(rect, 10f * s, 10f * s, strokePaint(accent, 2f * s))
            canvas.drawText(node.label, cx, cy + 4f * ts, lblP)
        }
    }

    private fun drawLinearSystemDiagram(
        canvas: Canvas,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float,
        stages: List<String>,
        subtitle: String
    ) {
        val count = stages.size.coerceIn(1, 6)
        val padX = 16f * s
        val gap = 18f * s
        val boxW = ((w - padX * 2 - gap * (count - 1)) / count).coerceAtLeast(48f * s)
        val boxH = 48f * s
        val cy = h * 0.50f
        val lblP = textPaint(p.textPrimary, 9.8f * ts, Paint.Align.CENTER, bold = true)

        stages.take(count).forEachIndexed { idx, stage ->
            val x = padX + idx * (boxW + gap)
            val rect = RectF(x, cy - boxH / 2f, x + boxW, cy + boxH / 2f)
            val col = p.seriesColors[idx % p.seriesColors.size]
            canvas.drawRoundRect(rect, 10f * s, 10f * s, fillPaint(p.surface))
            canvas.drawRoundRect(rect, 10f * s, 10f * s, strokePaint(col, 2f * s))
            drawWrappedCenteredText(canvas, stage, rect.centerX(), rect.centerY(), boxW - 8f * s, lblP)
            if (idx < count - 1) {
                drawArrowLine(canvas, rect.right + 2f * s, cy, rect.right + gap - 2f * s, cy, strokePaint(p.axis, 1.8f * s), 5f * s)
            }
        }
        canvas.drawText(subtitle, w / 2f, h * 0.86f, textPaint(p.textSecondary, 10.5f * ts, Paint.Align.CENTER, bold = true))
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // D. EDUCATIONAL ILLUSTRATIONS (FLOWCHARTS, TIMELINES, HIERARCHIES, PROCESSES)
    // ═══════════════════════════════════════════════════════════════════════════

    private fun drawFlowchart(
        canvas: Canvas,
        f: VisualPayload.FlowchartPayload,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float
    ) {
        val nodes = f.nodes.take(6)
        val n = nodes.size
        val stepH = (h - 28f * s) / n
        val boxW = min(w * 0.56f, 220f * s)
        val boxH = min(stepH * 0.64f, 38f * s)
        val cx = w / 2f
        val lblP = textPaint(p.textPrimary, 10.5f * ts, Paint.Align.CENTER, bold = true)

        nodes.forEachIndexed { idx, node ->
            val cy = 14f * s + (idx + 0.5f) * stepH
            val rect = RectF(cx - boxW / 2f, cy - boxH / 2f, cx + boxW / 2f, cy + boxH / 2f)
            when (node.shape) {
                "start_end" -> {
                    canvas.drawRoundRect(rect, boxH / 2f, boxH / 2f, fillPaint(p.softFillPrimary))
                    canvas.drawRoundRect(rect, boxH / 2f, boxH / 2f, strokePaint(p.primary, 2f * s))
                }
                "decision" -> {
                    val diamond = Path().apply {
                        moveTo(cx, rect.top - 3f * s)
                        lineTo(rect.right, cy)
                        lineTo(cx, rect.bottom + 3f * s)
                        lineTo(rect.left, cy)
                        close()
                    }
                    canvas.drawPath(diamond, fillPaint(p.softFillAmber))
                    canvas.drawPath(diamond, strokePaint(p.accentAmber, 2f * s))
                }
                else -> {
                    canvas.drawRoundRect(rect, 8f * s, 8f * s, fillPaint(p.surface))
                    canvas.drawRoundRect(rect, 8f * s, 8f * s, strokePaint(p.secondary, 1.8f * s))
                }
            }
            canvas.drawText(truncateLabel(node.label, 28), cx, cy + 3.5f * ts, lblP)

            if (idx < n - 1) {
                val nextCy = 14f * s + (idx + 1.5f) * stepH
                drawArrowLine(canvas, cx, rect.bottom + 2f * s, cx, nextCy - boxH / 2f - 2f * s, strokePaint(p.axis, 1.8f * s), 5f * s)
                val edge = f.edges.firstOrNull { it.from == node.id && it.to == nodes[idx + 1].id }
                if (!edge?.label.isNullOrBlank()) {
                    canvas.drawText(edge!!.label, cx + 10f * s, (rect.bottom + nextCy - boxH / 2f) / 2f + 3f * ts, textPaint(p.textSecondary, 9.5f * ts, Paint.Align.LEFT))
                }
            }
        }
    }

    private fun drawTimeline(
        canvas: Canvas,
        t: VisualPayload.TimelinePayload,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float
    ) {
        val events = t.events.take(6)
        val left = 26f * s
        val right = w - 26f * s
        val lineY = h * 0.50f
        canvas.drawLine(left, lineY, right, lineY, strokePaint(p.primary, 2.6f * s))

        val stepX = if (events.size > 1) (right - left) / (events.size - 1) else 0f
        val dateP = textPaint(p.primary, 10f * ts, Paint.Align.CENTER, bold = true)
        val titleP = textPaint(p.textPrimary, 10f * ts, Paint.Align.CENTER, bold = true)
        val detailP = textPaint(p.textSecondary, 8.8f * ts, Paint.Align.CENTER)

        events.forEachIndexed { idx, ev ->
            val x = if (events.size == 1) w / 2f else left + idx * stepX
            canvas.drawCircle(x, lineY, 6f * s, fillPaint(p.primary))
            canvas.drawCircle(x, lineY, 6f * s, strokePaint(p.background, 2f * s))
            val above = idx % 2 == 0
            val yDate = if (above) lineY - 16f * s else lineY + 20f * ts
            val yTitle = if (above) lineY - 32f * s else lineY + 36f * ts
            val yDetail = if (above) lineY - 46f * s else lineY + 50f * ts
            canvas.drawText(truncateLabel(ev.dateOrStep, 12), x, yDate, dateP)
            canvas.drawText(truncateLabel(ev.title, 16), x, yTitle, titleP)
            if (ev.detail.isNotBlank()) canvas.drawText(truncateLabel(ev.detail, 18), x, yDetail, detailP)
        }
    }

    private fun drawHierarchy(
        canvas: Canvas,
        hier: VisualPayload.HierarchyPayload,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float
    ) {
        val rootRect = RectF(w * 0.28f, h * 0.08f, w * 0.72f, h * 0.24f)
        canvas.drawRoundRect(rootRect, 10f * s, 10f * s, fillPaint(p.primary))
        canvas.drawText(truncateLabel(hier.root, 24), rootRect.centerX(), rootRect.centerY() + 4f * ts, textPaint(Color.WHITE, 11.5f * ts, Paint.Align.CENTER, bold = true))

        val branches = hier.branches.take(4)
        val count = branches.size
        val padX = 14f * s
        val gap = 10f * s
        val colW = (w - padX * 2 - gap * (count - 1)) / count
        val branchTop = h * 0.36f
        val branchH = 30f * s

        branches.forEachIndexed { idx, br ->
            val bx = padX + idx * (colW + gap)
            val bRect = RectF(bx, branchTop, bx + colW, branchTop + branchH)
            val col = p.seriesColors[(idx + 1) % p.seriesColors.size]
            canvas.drawLine(rootRect.centerX(), rootRect.bottom, bRect.centerX(), bRect.top, strokePaint(p.border, 1.6f * s))
            canvas.drawRoundRect(bRect, 8f * s, 8f * s, fillPaint(p.surface))
            canvas.drawRoundRect(bRect, 8f * s, 8f * s, strokePaint(col, 2f * s))
            canvas.drawText(truncateLabel(br.title, 14), bRect.centerX(), bRect.centerY() + 3.5f * ts, textPaint(p.textPrimary, 10f * ts, Paint.Align.CENTER, bold = true))

            val childP = textPaint(p.textSecondary, 9.2f * ts, Paint.Align.CENTER)
            br.children.take(4).forEachIndexed { cIdx, child ->
                val cy = bRect.bottom + 18f * ts + cIdx * 18f * ts
                if (cy < h - 8f * s) {
                    canvas.drawText("• ${truncateLabel(child, 15)}", bRect.centerX(), cy, childP)
                }
            }
        }
    }

    private fun drawProcessDiagram(
        canvas: Canvas,
        proc: VisualPayload.ProcessDiagramPayload,
        w: Float,
        h: Float,
        p: VisualThemePalette,
        s: Float,
        ts: Float
    ) {
        drawLinearSystemDiagram(
            canvas = canvas,
            w = w,
            h = h,
            p = p,
            s = s,
            ts = ts,
            stages = proc.steps.map { it.stepTitle },
            subtitle = if (proc.cyclic) "Continuous Cycle" else "Step-by-Step Process"
        )
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // SHARED DRAWING PRIMITIVES
    // ═══════════════════════════════════════════════════════════════════════════

    private fun drawCalloutLabel(
        canvas: Canvas,
        targetX: Float,
        targetY: Float,
        labelX: Float,
        labelY: Float,
        text: String,
        p: VisualThemePalette,
        s: Float,
        ts: Float,
        alignRight: Boolean
    ) {
        val align = if (alignRight) Paint.Align.RIGHT else Paint.Align.LEFT
        val tp = textPaint(p.textPrimary, 9.5f * ts, align, bold = true)
        val anchorX = if (alignRight) labelX - tp.measureText(text) - 4f * s else labelX + tp.measureText(text) + 4f * s
        canvas.drawLine(targetX, targetY, anchorX.coerceIn(10f, canvas.width - 10f), labelY - 3f * s, strokePaint(p.border, 1.2f * s))
        canvas.drawCircle(targetX, targetY, 2.5f * s, fillPaint(p.primary))
        canvas.drawText(text, labelX, labelY, tp)
    }

    private fun drawArrowLine(
        canvas: Canvas,
        x1: Float,
        y1: Float,
        x2: Float,
        y2: Float,
        paint: Paint,
        headSize: Float
    ) {
        canvas.drawLine(x1, y1, x2, y2, paint)
        val angle = atan2((y2 - y1).toDouble(), (x2 - x1).toDouble())
        val a1 = angle - PI * 0.82
        val a2 = angle + PI * 0.82
        val head = Path().apply {
            moveTo(x2, y2)
            lineTo(x2 + (headSize * cos(a1)).toFloat(), y2 + (headSize * sin(a1)).toFloat())
            moveTo(x2, y2)
            lineTo(x2 + (headSize * cos(a2)).toFloat(), y2 + (headSize * sin(a2)).toFloat())
        }
        canvas.drawPath(head, paint)
    }

    private fun drawWrappedCenteredText(
        canvas: Canvas,
        text: String,
        cx: Float,
        cy: Float,
        maxWidth: Float,
        paint: Paint
    ) {
        val words = text.split(" ")
        val lines = mutableListOf<String>()
        var current = ""
        for (word in words) {
            val test = if (current.isEmpty()) word else "$current $word"
            if (paint.measureText(test) <= maxWidth || current.isEmpty()) {
                current = test
            } else {
                lines += current
                current = word
            }
        }
        if (current.isNotEmpty()) lines += current
        val limited = lines.take(2)
        val lineH = paint.textSize * 1.25f
        val startY = cy - ((limited.size - 1) * lineH) / 2f + paint.textSize * 0.35f
        limited.forEachIndexed { idx, line ->
            canvas.drawText(line, cx, startY + idx * lineH, paint)
        }
    }

    private fun fillPaint(colorInt: Int) = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = colorInt
        style = Paint.Style.FILL
    }

    private fun strokePaint(colorInt: Int, widthPx: Float, dashed: Boolean = false) =
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = colorInt
            style = Paint.Style.STROKE
            strokeWidth = widthPx
            strokeCap = Paint.Cap.ROUND
            strokeJoin = Paint.Join.ROUND
            if (dashed) {
                pathEffect = DashPathEffect(floatArrayOf(widthPx * 3.5f, widthPx * 2.5f), 0f)
            }
        }

    private fun textPaint(
        colorInt: Int,
        sizePx: Float,
        align: Paint.Align,
        bold: Boolean = false
    ) = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = colorInt
        textSize = sizePx
        textAlign = align
        typeface = Typeface.create(Typeface.SANS_SERIF, if (bold) Typeface.BOLD else Typeface.NORMAL)
    }

    private fun parseColorOrDefault(hex: String?, fallback: Int): Int {
        if (hex.isNullOrBlank()) return fallback
        return runCatching { Color.parseColor(hex.trim()) }.getOrDefault(fallback)
    }

    private fun niceStep(range: Double, targetTicks: Int): Double {
        if (range <= 0.0 || !range.isFinite()) return 1.0
        val rough = range / targetTicks.coerceAtLeast(2)
        val mag = 10.0.pow(floor(log10(rough)))
        val norm = rough / mag
        val nice = when {
            norm <= 1.5 -> 1.0
            norm <= 3.0 -> 2.0
            norm <= 7.0 -> 5.0
            else -> 10.0
        }
        return nice * mag
    }

    private fun formatNumber(value: Double): String {
        if (!value.isFinite()) return "0"
        val rounded = (value * 100.0).roundToInt() / 100.0
        return if (abs(rounded - rounded.roundToInt()) < 1e-6) {
            rounded.roundToInt().toString()
        } else {
            rounded.toString()
        }
    }

    private fun truncateLabel(text: String, maxChars: Int): String =
        if (text.length <= maxChars) text else "${text.take(maxChars - 1)}…"
}
