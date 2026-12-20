package com.chatoff.ai.visuals

import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.asin
import kotlin.math.atan
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.log10
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tan

/**
 * Pure-Kotlin safe recursive-descent mathematical expression evaluator for offline Cartesian plotting.
 * Supports: +, -, *, /, ^, parentheses, unary minus, implicit multiplication (2x, 3(x+1), x^2),
 * constants (pi, e), and functions (sin, cos, tan, asin, acos, atan, sqrt, abs, ln, log, exp).
 * Uses zero scripting engines or eval().
 */
object MathExpressionEvaluator {

    fun normalizeExpression(raw: String): String {
        var s = raw.trim()
        // Strip leading "y =" or "f(x) ="
        s = s.replace(Regex("""^(?:[a-zA-Z]\s*\(\s*x\s*\)|y)\s*=\s*"""), "")
        // Normalize Unicode math operators & superscripts
        s = s.replace("−", "-")
            .replace("–", "-")
            .replace("×", "*")
            .replace("·", "*")
            .replace("÷", "/")
            .replace("²", "^2")
            .replace("³", "^3")
            .replace("π", "pi")
            .replace(" ", "")
        return s
    }

    fun evaluate(rawExpression: String, xValue: Double): Double? {
        val expr = normalizeExpression(rawExpression)
        if (expr.isEmpty() || expr.length > 160) return null
        return runCatching {
            val parser = ExprParser(expr, xValue)
            val result = parser.parseExpression()
            if (!parser.isAtEnd() || !result.isFinite()) null else result
        }.getOrNull()
    }

    fun isValidExpression(rawExpression: String): Boolean {
        val sampleXs = listOf(-2.0, -1.0, 0.0, 0.5, 1.0, 2.0)
        return sampleXs.any { x -> evaluate(rawExpression, x) != null }
    }

    private class ExprParser(
        private val s: String,
        private val xVal: Double
    ) {
        private var pos = 0

        fun isAtEnd(): Boolean = pos >= s.length

        fun parseExpression(): Double {
            var left = parseTerm()
            while (pos < s.length) {
                when (s[pos]) {
                    '+' -> { pos++; left += parseTerm() }
                    '-' -> { pos++; left -= parseTerm() }
                    else -> break
                }
            }
            return left
        }

        private fun parseTerm(): Double {
            var left = parsePower()
            while (pos < s.length) {
                when {
                    s[pos] == '*' -> { pos++; left *= parsePower() }
                    s[pos] == '/' -> {
                        pos++
                        val right = parsePower()
                        if (abs(right) < 1e-12) return Double.NaN
                        left /= right
                    }
                    // Implicit multiplication: 2x, 2(x+1), (x+1)(x-1), 2sin(x)
                    s[pos] == '(' || s[pos].isLetter() -> {
                        left *= parsePower()
                    }
                    else -> break
                }
            }
            return left
        }

        private fun parsePower(): Double {
            val base = parseUnary()
            return if (pos < s.length && s[pos] == '^') {
                pos++
                val exponent = parsePower() // right-associative
                base.pow(exponent)
            } else {
                base
            }
        }

        private fun parseUnary(): Double {
            return when {
                pos < s.length && s[pos] == '+' -> { pos++; parseUnary() }
                pos < s.length && s[pos] == '-' -> { pos++; -parseUnary() }
                else -> parsePrimary()
            }
        }

        private fun parsePrimary(): Double {
            if (pos >= s.length) throw IllegalArgumentException("Unexpected end of expression")
            val ch = s[pos]
            if (ch == '(') {
                pos++
                val value = parseExpression()
                if (pos >= s.length || s[pos] != ')') throw IllegalArgumentException("Missing closing parenthesis")
                pos++
                return value
            }
            if (ch.isDigit() || ch == '.') {
                val start = pos
                while (pos < s.length && (s[pos].isDigit() || s[pos] == '.')) pos++
                return s.substring(start, pos).toDouble()
            }
            if (ch.isLetter()) {
                val start = pos
                while (pos < s.length && s[pos].isLetter()) pos++
                val ident = s.substring(start, pos).lowercase()
                if (ident == "x") return xVal
                if (ident == "pi") return PI
                if (ident == "e") return kotlin.math.E
                // Check function call e.g. sin(x)
                val arg = if (pos < s.length && s[pos] == '(') {
                    pos++
                    val inner = parseExpression()
                    if (pos >= s.length || s[pos] != ')') throw IllegalArgumentException("Missing )")
                    pos++
                    inner
                } else {
                    parseUnary()
                }
                return when (ident) {
                    "sin" -> sin(arg)
                    "cos" -> cos(arg)
                    "tan" -> tan(arg)
                    "asin" -> asin(arg)
                    "acos" -> acos(arg)
                    "atan" -> atan(arg)
                    "sqrt" -> if (arg < 0) Double.NaN else sqrt(arg)
                    "abs" -> abs(arg)
                    "ln" -> if (arg <= 0) Double.NaN else ln(arg)
                    "log" -> if (arg <= 0) Double.NaN else log10(arg)
                    "exp" -> exp(arg)
                    else -> throw IllegalArgumentException("Unknown identifier: $ident")
                }
            }
            throw IllegalArgumentException("Unexpected character: $ch")
        }
    }
}

/**
 * Parses and strictly validates structured `chatoff-visual` JSON payloads emitted inline
 * inside assistant Markdown responses.
 *
 * Guarantees:
 * - Size-bounded parsing (max 32 KB).
 * - Finite numeric bounds and max collection caps (never OOMs or hangs main thread).
 * - Never leaks raw JSON or crashes on malformed/streaming input.
 */
object EducationalVisualParser {

    private const val MAX_JSON_CHARS = 32_768
    private const val MAX_SERIES = 6
    private const val MAX_ITEMS = 24

    val VISUAL_FENCE_LANGUAGES = setOf("chatoff-visual", "visual", "diagram", "chatoff_visual")

    fun isVisualFenceLanguage(language: String): Boolean =
        language.trim().lowercase() in VISUAL_FENCE_LANGUAGES

    fun parse(rawJson: String, fallbackId: String = "vis_${rawJson.hashCode().toUInt()}"): VisualParseResult {
        val trimmed = rawJson.trim()
        if (trimmed.isEmpty()) {
            return VisualParseResult.Invalid("Educational Visual", "Visual specification is empty.")
        }
        if (trimmed.length > MAX_JSON_CHARS) {
            return VisualParseResult.Invalid("Educational Visual", "Visual payload exceeds safe size limits.")
        }

        val root = runCatching { JSONObject(trimmed) }.getOrElse {
            return VisualParseResult.Invalid(
                titleHint = extractTitleHint(trimmed),
                reason = "The diagram data could not be parsed cleanly."
            )
        }

        val visualType = (root.optString("visualType").ifBlank { root.optString("type") })
            .trim()
            .lowercase()
            .replace("-", "_")
            .replace(" ", "_")

        val title = root.optString("title").trim().ifBlank { formatFallbackTitle(visualType) }
        val description = root.optString("description").trim()
            .ifBlank { root.optString("caption").trim() }
        val visualId = root.optString("visualId").trim().ifBlank { fallbackId }
        val dataObj = root.optJSONObject("structuredData") ?: root.optJSONObject("data") ?: root
        val configObj = root.optJSONObject("renderingConfiguration") ?: root.optJSONObject("config")
        val labels = readStringList(root.optJSONArray("labels"))
        val accessibility = root.optString("accessibilityDescription").trim()
            .ifBlank { buildString { append(title); if (description.isNotBlank()) append(". ").append(description) } }

        val config = VisualRenderConfig(
            aspectRatio = configObj?.optDouble("aspectRatio", 1.48)?.toFloat()?.coerceIn(0.85f, 2.2f) ?: 1.48f,
            showGrid = configObj?.optBoolean("showGrid", true) ?: true,
            showLegend = configObj?.optBoolean("showLegend", false) ?: false,
            allowExpand = configObj?.optBoolean("allowExpand", true) ?: true
        )

        val (category, payload) = when (visualType) {
            // ── Mathematical Graphs ──
            "linear_graph", "quadratic_graph", "polynomial_graph", "function_graph",
            "cartesian_plane", "coordinate_graph", "function_comparison", "graph" -> {
                val p = parseFunctionGraph(dataObj, root)
                    ?: return VisualParseResult.Invalid(title, "Valid mathematical equation or plotted points are required.")
                VisualCategory.MATH_GRAPH to p
            }

            "bar_chart", "histogram" -> {
                val p = parseBarChart(dataObj, isHistogram = visualType == "histogram")
                    ?: return VisualParseResult.Invalid(title, "At least one labeled numeric bar value is required.")
                VisualCategory.MATH_GRAPH to p
            }

            "line_chart", "statistical_plot", "data_graph" -> {
                val p = parseLineChart(dataObj)
                    ?: return VisualParseResult.Invalid(title, "At least two numeric data points are required for a line chart.")
                VisualCategory.MATH_GRAPH to p
            }

            "pie_chart" -> {
                val p = parsePieChart(dataObj)
                    ?: return VisualParseResult.Invalid(title, "Positive numeric slice values are required for a pie chart.")
                VisualCategory.MATH_GRAPH to p
            }

            "number_line" -> {
                val p = parseNumberLine(dataObj)
                    ?: return VisualParseResult.Invalid(title, "Valid numeric bounds are required for a number line.")
                VisualCategory.MATH_GRAPH to p
            }

            // ── Geometry Figures ──
            "geometry", "triangle", "right_triangle", "right_angle_triangle", "pythagoras",
            "pythagoras_theorem", "equilateral_triangle", "isosceles_triangle", "scalene_triangle",
            "square", "rectangle", "circle", "semicircle", "circle_chord_tangent", "polygon",
            "quadrilateral", "parallelogram", "trapezium", "rhombus", "parallel_lines",
            "parallel_transversal", "perpendicular_lines", "angle", "angle_bisector",
            "coordinate_geometry", "congruent_triangles", "similar_triangles",
            "cube", "cuboid", "cylinder", "cone", "sphere", "3d_shape" -> {
                val p = parseGeometry(visualType, dataObj)
                    ?: return VisualParseResult.Invalid(title, "Valid geometric dimensions or vertices are required.")
                VisualCategory.GEOMETRY to p
            }

            // ── Science Diagrams ──
            "science_diagram", "physics_diagram", "chemistry_diagram", "biology_diagram",
            "reflection_refraction", "electric_circuit", "force_diagram", "motion_diagram",
            "light_rays", "simple_machine", "energy_transformation", "magnetic_field",
            "atomic_structure", "molecule", "chemical_bonding", "chemical_reaction",
            "periodic_excerpt", "lab_apparatus",
            "plant_cell", "animal_cell", "human_heart", "digestive_system", "respiratory_system",
            "circulatory_system", "photosynthesis", "plant_anatomy", "food_chain", "ecosystem" -> {
                val p = parseScienceDiagram(visualType, dataObj)
                VisualCategory.SCIENCE_DIAGRAM to p
            }

            // ── Educational Illustrations ──
            "flowchart" -> {
                val p = parseFlowchart(dataObj)
                    ?: return VisualParseResult.Invalid(title, "At least two flowchart steps are required.")
                VisualCategory.ILLUSTRATION to p
            }

            "timeline" -> {
                val p = parseTimeline(dataObj)
                    ?: return VisualParseResult.Invalid(title, "At least two timeline events are required.")
                VisualCategory.ILLUSTRATION to p
            }

            "classification_chart", "mind_map", "hierarchy" -> {
                val p = parseHierarchy(dataObj, title)
                    ?: return VisualParseResult.Invalid(title, "At least one branch is required for a classification chart.")
                VisualCategory.ILLUSTRATION to p
            }

            "process_diagram", "step_visual", "cycle_diagram", "concept_illustration" -> {
                val p = parseProcessDiagram(dataObj, cyclic = visualType == "cycle_diagram")
                    ?: return VisualParseResult.Invalid(title, "At least two process stages are required.")
                VisualCategory.ILLUSTRATION to p
            }

            else -> {
                // Attempt intelligent inference if AI wrote a generic type with a known payload
                val inferred = inferPayloadFromFields(dataObj, root, title)
                    ?: return VisualParseResult.Invalid(title, "Unsupported visual type '$visualType'.")
                inferred
            }
        }

        val showLegend = config.showLegend || when (payload) {
            is VisualPayload.FunctionGraphPayload -> payload.functions.size > 1
            is VisualPayload.LineChartPayload -> payload.series.size > 1
            is VisualPayload.PieChartPayload -> true
            else -> false
        }

        return VisualParseResult.Valid(
            EducationalVisualSpec(
                visualId = visualId,
                visualType = visualType.ifBlank { category.name.lowercase() },
                category = category,
                title = title,
                description = description,
                accessibilityDescription = accessibility,
                labels = labels,
                structuredData = payload,
                renderConfig = config.copy(showLegend = showLegend)
            )
        )
    }

    /**
     * Extracts a human-readable title hint while a visual JSON block is still streaming.
     */
    fun extractTitleHint(partialJson: String): String {
        val m = Regex(""""title"\s*:\s*"([^"\n]{2,64})"""").find(partialJson)
        return m?.groupValues?.getOrNull(1)?.trim().orEmpty().ifBlank { "Educational Visual" }
    }

    private fun parseFunctionGraph(data: JSONObject, root: JSONObject): VisualPayload.FunctionGraphPayload? {
        val functions = mutableListOf<VisualPayload.GraphFunctionSeries>()

        // Support array: "functions": [{"expression":"2x+3","label":"y = 2x + 3"}] or ["2x+3"]
        val fnArray = data.optJSONArray("functions") ?: data.optJSONArray("equations")
        if (fnArray != null) {
            for (i in 0 until minOf(fnArray.length(), MAX_SERIES)) {
                val item = fnArray.opt(i)
                when (item) {
                    is JSONObject -> {
                        val expr = item.optString("expression").ifBlank { item.optString("equation") }.trim()
                        if (expr.isNotEmpty() && MathExpressionEvaluator.isValidExpression(expr)) {
                            val lbl = item.optString("label").trim().ifBlank {
                                if (expr.contains("=")) expr else "y = $expr"
                            }
                            functions += VisualPayload.GraphFunctionSeries(
                                expression = expr,
                                label = lbl,
                                colorHex = item.optString("color").takeIf { it.isNotBlank() }
                            )
                        }
                    }
                    is String -> {
                        val expr = item.trim()
                        if (expr.isNotEmpty() && MathExpressionEvaluator.isValidExpression(expr)) {
                            functions += VisualPayload.GraphFunctionSeries(
                                expression = expr,
                                label = if (expr.contains("=")) expr else "y = $expr"
                            )
                        }
                    }
                }
            }
        }

        // Support single "equation" or "expression"
        if (functions.isEmpty()) {
            val singleExpr = data.optString("equation")
                .ifBlank { data.optString("expression") }
                .ifBlank { root.optString("equation") }
                .trim()
            if (singleExpr.isNotEmpty() && MathExpressionEvaluator.isValidExpression(singleExpr)) {
                functions += VisualPayload.GraphFunctionSeries(
                    expression = singleExpr,
                    label = if (singleExpr.contains("=")) singleExpr else "y = $singleExpr"
                )
            }
        }

        val points = parsePoints(data.optJSONArray("points"))
        if (functions.isEmpty() && points.isEmpty()) return null

        val xMin = readFiniteDouble(data, "xMin", -6.0)
        val xMax = readFiniteDouble(data, "xMax", 6.0)
        val yMin = readFiniteDouble(data, "yMin", -6.0)
        val yMax = readFiniteDouble(data, "yMax", 6.0)
        if (xMax <= xMin || yMax <= yMin) return null

        return VisualPayload.FunctionGraphPayload(
            functions = functions,
            xMin = xMin.coerceIn(-1000.0, 1000.0),
            xMax = xMax.coerceIn(-1000.0, 1000.0),
            yMin = yMin.coerceIn(-1000.0, 1000.0),
            yMax = yMax.coerceIn(-1000.0, 1000.0),
            xLabel = data.optString("xLabel").trim().ifBlank { "x" },
            yLabel = data.optString("yLabel").trim().ifBlank { "y" },
            points = points
        )
    }

    private fun parseBarChart(data: JSONObject, isHistogram: Boolean): VisualPayload.BarChartPayload? {
        val items = mutableListOf<VisualPayload.BarItem>()
        val arr = data.optJSONArray("items") ?: data.optJSONArray("bars") ?: data.optJSONArray("data")
        if (arr != null) {
            for (i in 0 until minOf(arr.length(), MAX_ITEMS)) {
                val obj = arr.optJSONObject(i) ?: continue
                val label = obj.optString("label").ifBlank { obj.optString("category") }.ifBlank { obj.optString("bin") }.trim()
                val value = obj.optDouble("value", Double.NaN)
                if (label.isNotEmpty() && value.isFinite()) {
                    items += VisualPayload.BarItem(
                        label = label,
                        value = value,
                        colorHex = obj.optString("color").takeIf { it.isNotBlank() }
                    )
                }
            }
        } else {
            val labelsArr = data.optJSONArray("categories") ?: data.optJSONArray("labels")
            val valuesArr = data.optJSONArray("values")
            if (labelsArr != null && valuesArr != null) {
                val count = minOf(labelsArr.length(), valuesArr.length(), MAX_ITEMS)
                for (i in 0 until count) {
                    val label = labelsArr.optString(i).trim()
                    val value = valuesArr.optDouble(i, Double.NaN)
                    if (label.isNotEmpty() && value.isFinite()) {
                        items += VisualPayload.BarItem(label = label, value = value)
                    }
                }
            }
        }
        if (items.isEmpty()) return null
        return VisualPayload.BarChartPayload(
            items = items,
            xLabel = data.optString("xLabel").trim(),
            yLabel = data.optString("yLabel").trim().ifBlank { if (isHistogram) "Frequency" else "Value" },
            isHistogram = isHistogram || data.optBoolean("isHistogram", false)
        )
    }

    private fun parseLineChart(data: JSONObject): VisualPayload.LineChartPayload? {
        val seriesList = mutableListOf<VisualPayload.LineSeries>()
        val seriesArr = data.optJSONArray("series")
        if (seriesArr != null) {
            for (i in 0 until minOf(seriesArr.length(), MAX_SERIES)) {
                val obj = seriesArr.optJSONObject(i) ?: continue
                val pts = parsePoints(obj.optJSONArray("points"))
                if (pts.size >= 2) {
                    seriesList += VisualPayload.LineSeries(
                        name = obj.optString("name").trim().ifBlank { "Series ${i + 1}" },
                        points = pts,
                        colorHex = obj.optString("color").takeIf { it.isNotBlank() }
                    )
                }
            }
        } else {
            val pts = parsePoints(data.optJSONArray("points"))
            if (pts.size >= 2) {
                seriesList += VisualPayload.LineSeries(
                    name = data.optString("seriesName").trim().ifBlank { "Data" },
                    points = pts
                )
            }
        }
        if (seriesList.isEmpty()) return null
        return VisualPayload.LineChartPayload(
            series = seriesList,
            xLabel = data.optString("xLabel").trim().ifBlank { "x" },
            yLabel = data.optString("yLabel").trim().ifBlank { "y" }
        )
    }

    private fun parsePieChart(data: JSONObject): VisualPayload.PieChartPayload? {
        val slices = mutableListOf<VisualPayload.PieSlice>()
        val arr = data.optJSONArray("slices") ?: data.optJSONArray("items") ?: data.optJSONArray("data")
        if (arr != null) {
            for (i in 0 until minOf(arr.length(), MAX_ITEMS)) {
                val obj = arr.optJSONObject(i) ?: continue
                val label = obj.optString("label").ifBlank { obj.optString("name") }.trim()
                val value = obj.optDouble("value", Double.NaN)
                if (label.isNotEmpty() && value.isFinite() && value > 0.0) {
                    slices += VisualPayload.PieSlice(
                        label = label,
                        value = value,
                        colorHex = obj.optString("color").takeIf { it.isNotBlank() }
                    )
                }
            }
        }
        if (slices.isEmpty()) return null
        return VisualPayload.PieChartPayload(slices = slices)
    }

    private fun parseNumberLine(data: JSONObject): VisualPayload.NumberLinePayload? {
        val min = readFiniteDouble(data, "min", -5.0)
        val max = readFiniteDouble(data, "max", 5.0)
        if (max <= min) return null
        val step = readFiniteDouble(data, "step", 1.0).let { if (it <= 0.0) 1.0 else it }

        val markers = mutableListOf<VisualPayload.NumberLineMarker>()
        val mArr = data.optJSONArray("markers") ?: data.optJSONArray("points")
        if (mArr != null) {
            for (i in 0 until minOf(mArr.length(), MAX_ITEMS)) {
                val item = mArr.opt(i)
                when (item) {
                    is JSONObject -> {
                        val v = item.optDouble("value", Double.NaN)
                        if (v.isFinite()) {
                            markers += VisualPayload.NumberLineMarker(
                                value = v,
                                label = item.optString("label").trim(),
                                filled = item.optBoolean("filled", true)
                            )
                        }
                    }
                    is Number -> {
                        val v = item.toDouble()
                        if (v.isFinite()) markers += VisualPayload.NumberLineMarker(value = v)
                    }
                }
            }
        }

        val intervals = mutableListOf<VisualPayload.NumberLineInterval>()
        val iArr = data.optJSONArray("intervals")
        if (iArr != null) {
            for (i in 0 until minOf(iArr.length(), 4)) {
                val obj = iArr.optJSONObject(i) ?: continue
                val s = if (obj.isNull("start")) null else obj.optDouble("start", Double.NaN).takeIf { it.isFinite() }
                val e = if (obj.isNull("end")) null else obj.optDouble("end", Double.NaN).takeIf { it.isFinite() }
                if (s != null || e != null) {
                    intervals += VisualPayload.NumberLineInterval(
                        start = s,
                        end = e,
                        startInclusive = obj.optBoolean("startInclusive", true),
                        endInclusive = obj.optBoolean("endInclusive", true)
                    )
                }
            }
        }

        return VisualPayload.NumberLinePayload(
            min = min,
            max = max,
            step = step,
            markers = markers,
            intervals = intervals
        )
    }

    private fun parseGeometry(visualType: String, data: JSONObject): VisualPayload.GeometryPayload? {
        val rawFigure = data.optString("figureType")
            .ifBlank { data.optString("shape") }
            .ifBlank { visualType }
            .trim()
            .lowercase()
            .replace("-", "_")
            .replace(" ", "_")

        val points = mutableListOf<VisualPayload.GeoPoint>()
        val pArr = data.optJSONArray("points")
        if (pArr != null) {
            for (i in 0 until minOf(pArr.length(), MAX_ITEMS)) {
                val obj = pArr.optJSONObject(i) ?: continue
                val x = obj.optDouble("x", Double.NaN)
                val y = obj.optDouble("y", Double.NaN)
                val name = obj.optString("name").ifBlank { obj.optString("label") }.trim()
                if (x.isFinite() && y.isFinite()) {
                    points += VisualPayload.GeoPoint(name = name, x = x, y = y)
                }
            }
        }

        val segments = mutableListOf<VisualPayload.GeoSegment>()
        val sArr = data.optJSONArray("segments")
        if (sArr != null) {
            for (i in 0 until minOf(sArr.length(), MAX_ITEMS)) {
                val obj = sArr.optJSONObject(i) ?: continue
                val from = obj.optString("from").trim()
                val to = obj.optString("to").trim()
                if (from.isNotEmpty() && to.isNotEmpty()) {
                    segments += VisualPayload.GeoSegment(
                        from = from,
                        to = to,
                        label = obj.optString("label").trim(),
                        dashed = obj.optBoolean("dashed", false),
                        arrow = obj.optBoolean("arrow", false)
                    )
                }
            }
        }

        val circles = mutableListOf<VisualPayload.GeoCircle>()
        val cArr = data.optJSONArray("circles")
        if (cArr != null) {
            for (i in 0 until minOf(cArr.length(), 8)) {
                val obj = cArr.optJSONObject(i) ?: continue
                val cx = obj.optDouble("cx", 0.0)
                val cy = obj.optDouble("cy", 0.0)
                val r = obj.optDouble("radius", Double.NaN)
                if (cx.isFinite() && cy.isFinite() && r.isFinite() && r > 0.0) {
                    circles += VisualPayload.GeoCircle(cx, cy, r, obj.optString("label").trim())
                }
            }
        }

        val angles = mutableListOf<VisualPayload.GeoAngleMarker>()
        val aArr = data.optJSONArray("angles")
        if (aArr != null) {
            for (i in 0 until minOf(aArr.length(), 8)) {
                val obj = aArr.optJSONObject(i) ?: continue
                val v = obj.optString("vertex").trim()
                val lbl = obj.optString("label").trim()
                if (v.isNotEmpty()) {
                    angles += VisualPayload.GeoAngleMarker(
                        vertex = v,
                        label = lbl,
                        isRightAngle = obj.optBoolean("isRightAngle", lbl == "90°")
                    )
                }
            }
        }

        return VisualPayload.GeometryPayload(
            figureType = rawFigure,
            sideA = readOptionalPositiveDouble(data, "sideA") ?: readOptionalPositiveDouble(data, "a") ?: readOptionalPositiveDouble(data, "base"),
            sideB = readOptionalPositiveDouble(data, "sideB") ?: readOptionalPositiveDouble(data, "b"),
            sideC = readOptionalPositiveDouble(data, "sideC") ?: readOptionalPositiveDouble(data, "c"),
            radius = readOptionalPositiveDouble(data, "radius") ?: readOptionalPositiveDouble(data, "r"),
            height = readOptionalPositiveDouble(data, "height") ?: readOptionalPositiveDouble(data, "h"),
            width = readOptionalPositiveDouble(data, "width") ?: readOptionalPositiveDouble(data, "w") ?: readOptionalPositiveDouble(data, "length"),
            depth = readOptionalPositiveDouble(data, "depth") ?: readOptionalPositiveDouble(data, "d"),
            angleDegrees = readOptionalPositiveDouble(data, "angleDegrees") ?: readOptionalPositiveDouble(data, "angle"),
            sideCount = data.optInt("sideCount", 0).takeIf { it in 3..12 },
            unit = data.optString("unit").trim(),
            vertexLabels = readStringList(data.optJSONArray("vertexLabels")),
            sideLabels = readStringList(data.optJSONArray("sideLabels")),
            angleLabels = readStringList(data.optJSONArray("angleLabels")),
            points = points,
            segments = segments,
            circles = circles,
            angles = angles,
            showAreaSquares = data.optBoolean("showAreaSquares", rawFigure == "pythagoras" || rawFigure == "pythagoras_theorem"),
            showCoordinates = data.optBoolean("showCoordinates", rawFigure == "coordinate_geometry")
        )
    }

    private fun parseScienceDiagram(visualType: String, data: JSONObject): VisualPayload.ScienceDiagramPayload {
        val diagramKey = data.optString("diagramKey")
            .ifBlank { data.optString("diagram") }
            .ifBlank { visualType }
            .trim()
            .lowercase()
            .replace("-", "_")
            .replace(" ", "_")

        val customLabels = mutableMapOf<String, String>()
        val lblObj = data.optJSONObject("customLabels")
        if (lblObj != null) {
            val keys = lblObj.keys()
            while (keys.hasNext()) {
                val k = keys.next()
                val v = lblObj.optString(k).trim()
                if (v.isNotEmpty()) customLabels[k] = v
            }
        }

        val nodes = mutableListOf<VisualPayload.DiagramNode>()
        val nArr = data.optJSONArray("nodes")
        if (nArr != null) {
            for (i in 0 until minOf(nArr.length(), MAX_ITEMS)) {
                val obj = nArr.optJSONObject(i) ?: continue
                val id = obj.optString("id").trim().ifBlank { "n$i" }
                val label = obj.optString("label").trim()
                if (label.isNotEmpty()) {
                    nodes += VisualPayload.DiagramNode(
                        id = id,
                        label = label,
                        xFrac = obj.optDouble("x", 0.5).toFloat().coerceIn(0.08f, 0.92f),
                        yFrac = obj.optDouble("y", 0.5).toFloat().coerceIn(0.10f, 0.90f),
                        subtitle = obj.optString("subtitle").trim()
                    )
                }
            }
        }

        val connections = mutableListOf<VisualPayload.DiagramConnection>()
        val cArr = data.optJSONArray("connections") ?: data.optJSONArray("edges")
        if (cArr != null) {
            for (i in 0 until minOf(cArr.length(), MAX_ITEMS)) {
                val obj = cArr.optJSONObject(i) ?: continue
                val from = obj.optString("from").trim()
                val to = obj.optString("to").trim()
                if (from.isNotEmpty() && to.isNotEmpty()) {
                    connections += VisualPayload.DiagramConnection(
                        fromId = from,
                        toId = to,
                        label = obj.optString("label").trim(),
                        directed = obj.optBoolean("directed", true)
                    )
                }
            }
        }

        val discipline = data.optString("discipline").trim().lowercase().ifBlank {
            when (diagramKey) {
                "reflection_refraction", "electric_circuit", "force_diagram", "motion_diagram",
                "light_rays", "simple_machine", "energy_transformation", "magnetic_field" -> "physics"
                "atomic_structure", "molecule", "chemical_bonding", "chemical_reaction",
                "periodic_excerpt", "lab_apparatus" -> "chemistry"
                else -> "biology"
            }
        }

        return VisualPayload.ScienceDiagramPayload(
            diagramKey = diagramKey,
            discipline = discipline,
            customLabels = customLabels,
            nodes = nodes,
            connections = connections,
            annotations = readStringList(data.optJSONArray("annotations"))
        )
    }

    private fun parseFlowchart(data: JSONObject): VisualPayload.FlowchartPayload? {
        val nodes = mutableListOf<VisualPayload.FlowNode>()
        val nArr = data.optJSONArray("nodes") ?: data.optJSONArray("steps")
        if (nArr != null) {
            for (i in 0 until minOf(nArr.length(), 12)) {
                val item = nArr.opt(i)
                when (item) {
                    is JSONObject -> {
                        val label = item.optString("label").ifBlank { item.optString("text") }.trim()
                        if (label.isNotEmpty()) {
                            nodes += VisualPayload.FlowNode(
                                id = item.optString("id").trim().ifBlank { "step_${i + 1}" },
                                label = label,
                                shape = item.optString("shape").trim().lowercase().ifBlank { "process" }
                            )
                        }
                    }
                    is String -> {
                        if (item.isNotBlank()) {
                            nodes += VisualPayload.FlowNode(id = "step_${i + 1}", label = item.trim())
                        }
                    }
                }
            }
        }
        if (nodes.size < 2) return null

        val edges = mutableListOf<VisualPayload.FlowEdge>()
        val eArr = data.optJSONArray("edges")
        if (eArr != null) {
            for (i in 0 until minOf(eArr.length(), 20)) {
                val obj = eArr.optJSONObject(i) ?: continue
                val from = obj.optString("from").trim()
                val to = obj.optString("to").trim()
                if (from.isNotEmpty() && to.isNotEmpty()) {
                    edges += VisualPayload.FlowEdge(from, to, obj.optString("label").trim())
                }
            }
        } else {
            for (i in 0 until nodes.lastIndex) {
                edges += VisualPayload.FlowEdge(nodes[i].id, nodes[i + 1].id)
            }
        }
        return VisualPayload.FlowchartPayload(nodes = nodes, edges = edges)
    }

    private fun parseTimeline(data: JSONObject): VisualPayload.TimelinePayload? {
        val events = mutableListOf<VisualPayload.TimelineEvent>()
        val arr = data.optJSONArray("events") ?: data.optJSONArray("items")
        if (arr != null) {
            for (i in 0 until minOf(arr.length(), 10)) {
                val obj = arr.optJSONObject(i) ?: continue
                val title = obj.optString("title").ifBlank { obj.optString("label") }.trim()
                val date = obj.optString("date").ifBlank { obj.optString("step") }.trim()
                if (title.isNotEmpty()) {
                    events += VisualPayload.TimelineEvent(
                        dateOrStep = date.ifBlank { "${i + 1}" },
                        title = title,
                        detail = obj.optString("detail").ifBlank { obj.optString("description") }.trim()
                    )
                }
            }
        }
        if (events.size < 2) return null
        return VisualPayload.TimelinePayload(events = events)
    }

    private fun parseHierarchy(data: JSONObject, defaultRoot: String): VisualPayload.HierarchyPayload? {
        val rootLabel = data.optString("root").trim().ifBlank { defaultRoot }
        val branches = mutableListOf<VisualPayload.HierarchyBranch>()
        val arr = data.optJSONArray("branches") ?: data.optJSONArray("categories")
        if (arr != null) {
            for (i in 0 until minOf(arr.length(), 6)) {
                val obj = arr.optJSONObject(i) ?: continue
                val title = obj.optString("title").ifBlank { obj.optString("name") }.trim()
                if (title.isNotEmpty()) {
                    branches += VisualPayload.HierarchyBranch(
                        title = title,
                        children = readStringList(obj.optJSONArray("children") ?: obj.optJSONArray("items")).take(6)
                    )
                }
            }
        }
        if (branches.isEmpty()) return null
        return VisualPayload.HierarchyPayload(root = rootLabel, branches = branches)
    }

    private fun parseProcessDiagram(data: JSONObject, cyclic: Boolean): VisualPayload.ProcessDiagramPayload? {
        val steps = mutableListOf<VisualPayload.ProcessStep>()
        val arr = data.optJSONArray("steps") ?: data.optJSONArray("stages")
        if (arr != null) {
            for (i in 0 until minOf(arr.length(), 8)) {
                val item = arr.opt(i)
                when (item) {
                    is JSONObject -> {
                        val title = item.optString("title").ifBlank { item.optString("label") }.trim()
                        if (title.isNotEmpty()) {
                            steps += VisualPayload.ProcessStep(
                                stepTitle = title,
                                detail = item.optString("detail").ifBlank { item.optString("description") }.trim()
                            )
                        }
                    }
                    is String -> if (item.isNotBlank()) steps += VisualPayload.ProcessStep(item.trim())
                }
            }
        }
        if (steps.size < 2) return null
        return VisualPayload.ProcessDiagramPayload(
            steps = steps,
            cyclic = cyclic || data.optBoolean("cyclic", false)
        )
    }

    private fun inferPayloadFromFields(
        data: JSONObject,
        root: JSONObject,
        title: String
    ): Pair<VisualCategory, VisualPayload>? {
        if (data.has("equation") || data.has("expression") || data.has("functions")) {
            parseFunctionGraph(data, root)?.let { return VisualCategory.MATH_GRAPH to it }
        }
        if (data.has("slices")) {
            parsePieChart(data)?.let { return VisualCategory.MATH_GRAPH to it }
        }
        if (data.has("bars") || data.has("categories")) {
            parseBarChart(data, isHistogram = false)?.let { return VisualCategory.MATH_GRAPH to it }
        }
        if (data.has("events")) {
            parseTimeline(data)?.let { return VisualCategory.ILLUSTRATION to it }
        }
        if (data.has("branches")) {
            parseHierarchy(data, title)?.let { return VisualCategory.ILLUSTRATION to it }
        }
        if (data.has("figureType") || data.has("shape")) {
            parseGeometry(data.optString("figureType"), data)?.let { return VisualCategory.GEOMETRY to it }
        }
        if (data.has("diagramKey")) {
            return VisualCategory.SCIENCE_DIAGRAM to parseScienceDiagram(data.optString("diagramKey"), data)
        }
        return null
    }

    private fun parsePoints(arr: JSONArray?): List<VisualPayload.PlottedPoint> {
        if (arr == null) return emptyList()
        val out = mutableListOf<VisualPayload.PlottedPoint>()
        for (i in 0 until minOf(arr.length(), MAX_ITEMS)) {
            val obj = arr.optJSONObject(i) ?: continue
            val x = obj.optDouble("x", Double.NaN)
            val y = obj.optDouble("y", Double.NaN)
            if (x.isFinite() && y.isFinite()) {
                out += VisualPayload.PlottedPoint(x, y, obj.optString("label").trim())
            }
        }
        return out
    }

    private fun readStringList(arr: JSONArray?): List<String> {
        if (arr == null) return emptyList()
        val out = mutableListOf<String>()
        for (i in 0 until minOf(arr.length(), MAX_ITEMS)) {
            val s = arr.optString(i).trim()
            if (s.isNotEmpty()) out += s
        }
        return out
    }

    private fun readFiniteDouble(obj: JSONObject, key: String, fallback: Double): Double {
        if (!obj.has(key) || obj.isNull(key)) return fallback
        val v = obj.optDouble(key, fallback)
        return if (v.isFinite()) v else fallback
    }

    private fun readOptionalPositiveDouble(obj: JSONObject, key: String): Double? {
        if (!obj.has(key) || obj.isNull(key)) return null
        val v = obj.optDouble(key, Double.NaN)
        return if (v.isFinite() && v > 0.0) v else null
    }

    private fun formatFallbackTitle(visualType: String): String {
        if (visualType.isBlank()) return "Educational Visual"
        return visualType.split("_")
            .filter { it.isNotBlank() }
            .joinToString(" ") { word -> word.replaceFirstChar { it.uppercase() } }
    }
}
