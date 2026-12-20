package com.chatoff.ai.visuals

import com.chatoff.ai.brand.ChatoffErrorMapper
import org.json.JSONArray
import org.json.JSONObject

/**
 * Protects students from leaked internal tool-call JSON (e.g. `dalle.text2im`, `action_input`,
 * `tool_code`, `image_gen`) and deceptive placeholders (e.g. "The graph is generated above.").
 *
 * When a leaked tool call or placeholder references chart/graph data (for example
 * `A = 20, B = 35, C = 25, D = 40, E = 30`), this sanitizer automatically converts it into a
 * valid inline ```chatoff-visual block so the native Android Canvas renderer draws the real
 * graph inline with title, axes, scale, labels, and values.
 *
 * If no valid visual can be recovered, raw tool JSON is stripped and deceptive success
 * placeholders are replaced with an honest CHATOFF AI fallback notice.
 */
object AiResponseVisualSanitizer {

    private val TOOL_LEAK_SIGNATURE = Regex(
        """(?i)(?:dalle\.text2im|text2im|"action_input"|"action"\s*:\s*"[^"]*(?:dalle|image|chart|graph|plot|draw)[^"]*"|"tool_code"|"tool_name"\s*:\s*"[^"]*(?:dalle|image|graph|chart)|"image_gen"|"chart_gen")"""
    )

    private val FAKE_PLACEHOLDER_LINE = Regex(
        """(?i)^\s*(?:>\s*)?(?:\*{1,2})?(?:the\s+(?:bar\s+|line\s+|pie\s+|coordinate\s+|histogram\s+)?(?:graph|chart|diagram|figure|plot|image|visual)\s+(?:is|has\s+been|was)\s+(?:generated|created|drawn|shown|displayed)\s+(?:above|below)|here\s+is\s+the\s+(?:generated\s+)?(?:graph|chart|image|diagram)\s+above|\[(?:bar\s+|line\s+|pie\s+)?(?:graph|chart|image|diagram)\s+(?:generated|shown|inserted)[^\]]*\]|!\[[^\]]*\]\(\s*(?:sandbox:|attachment:|generated:|about:blank|#)[^)]*\))\.?(?:\*{1,2})?\s*$"""
    )

    private val STREAMING_TOOL_PREFIX = Regex(
        """(?s)\{\s*"(?:action|tool|tool_name|prompt|size)"\s*:\s*"[^"]*(?:dalle|text2im|image|graph|chart|bar\s+graph|line\s+graph|pie\s+chart)?.*$"""
    )

    private val FENCED_BLOCK_REGEX = Regex("""(?s)```([^\n`]*)\n(.*?)(?:\n```|$)""")

    private val KEY_VALUE_PAIR_REGEX = Regex(
        """(?m)(?:^|[\s,;(|•\-*])([A-Za-z][A-Za-z0-9 _/-]{0,22}?)\s*(?:=|:)\s*(-?\d+(?:\.\d+)?)\b"""
    )

    private val TABLE_ROW_REGEX = Regex(
        """(?m)^\s*\|\s*([^|\n]+?)\s*\|\s*(-?\d+(?:\.\d+)?)\s*\|?\s*$"""
    )

    private val RESERVED_JSON_KEYS = setOf(
        "action", "action_input", "prompt", "size", "width", "height", "n",
        "xmin", "xmax", "ymin", "ymax", "step", "min", "max", "type", "visualtype",
        "title", "description", "caption", "xlabel", "ylabel", "color", "value", "label"
    )

    /**
     * Sanitizes an assistant response (both during live streaming and after completion).
     * Never modifies normal educational prose, MathJax blocks, valid ```chatoff-visual blocks,
     * or normal programming code blocks.
     */
    fun sanitize(rawMarkdown: String, isStreaming: Boolean = false): String {
        if (rawMarkdown.isBlank()) return rawMarkdown

        val hasExistingVisual = rawMarkdown.contains("```chatoff-visual", ignoreCase = true) ||
            rawMarkdown.contains("```visual\n", ignoreCase = true) ||
            rawMarkdown.contains("```diagram\n", ignoreCase = true)

        val hasToolLeak = TOOL_LEAK_SIGNATURE.containsMatchIn(rawMarkdown) ||
            (isStreaming && looksLikePartialToolLeak(rawMarkdown))
        val hasFakePlaceholder = rawMarkdown.lines().any { FAKE_PLACEHOLDER_LINE.matches(it) }

        if (!hasToolLeak && !hasFakePlaceholder) {
            return rawMarkdown
        }

        var working = rawMarkdown
        var recoveredVisualBlock: String? = null

        // 1. Inspect fenced code blocks first — replace any fenced block containing leaked tool-call JSON
        working = FENCED_BLOCK_REGEX.replace(working) { match ->
            val lang = match.groupValues[1].trim()
            val body = match.groupValues[2]
            if (EducationalVisualParser.isVisualFenceLanguage(lang)) {
                match.value
            } else if (TOOL_LEAK_SIGNATURE.containsMatchIn(body) || looksLikeUnlabeledVisualJson(body)) {
                val recovered = tryBuildVisualBlockFromText(body, rawMarkdown)
                if (recovered != null) {
                    recoveredVisualBlock = recovered
                    recovered
                } else if (isStreaming && !match.value.endsWith("```")) {
                    "```chatoff-visual\n{\"title\":\"Educational Visual\""
                } else {
                    ""
                }
            } else {
                match.value
            }
        }

        // 2. Strip/convert any unfenced top-level JSON objects containing leaked tool calls
        working = replaceUnfencedToolJsonObjects(working, rawMarkdown, isStreaming) { recovered ->
            if (recoveredVisualBlock == null) recoveredVisualBlock = recovered
        }

        // 3. Strip inline function-call leaks such as `dalle.text2im(...)` or `tool_code: ...`
        working = working.replace(
            Regex("""(?im)^\s*(?:dalle\.text2im|tool_code|image_gen)\s*[:(][^\n]*\)?\s*$"""),
            ""
        )

        // 4. If streaming and trailing partial tool-call JSON is arriving, swap to an unclosed
        //    chatoff-visual fence so MarkdownText displays StreamingVisualPlaceholderCard
        if (isStreaming && looksLikePartialToolLeak(working)) {
            working = STREAMING_TOOL_PREFIX.replace(working) {
                "```chatoff-visual\n{\"title\":\"Graph\""
            }
        }

        // 5. Handle deceptive placeholders like "The graph is generated above."
        val nowHasVisual = hasExistingVisual || recoveredVisualBlock != null ||
            working.contains("```chatoff-visual", ignoreCase = true)

        if (working.lines().any { FAKE_PLACEHOLDER_LINE.matches(it) }) {
            var visualInjected = nowHasVisual
            val outLines = mutableListOf<String>()
            for (line in working.lines()) {
                if (FAKE_PLACEHOLDER_LINE.matches(line)) {
                    if (!visualInjected) {
                        val recovered = tryBuildVisualBlockFromText(rawMarkdown, rawMarkdown)
                        if (recovered != null) {
                            outLines += recovered
                            visualInjected = true
                        } else if (!isStreaming) {
                            outLines += "> **Note:** ${ChatoffErrorMapper.VISUAL_GENERATION_FAILED}"
                        }
                    }
                    // If visual was already emitted/injected above, drop the redundant placeholder sentence cleanly
                } else {
                    outLines += line
                }
            }
            working = outLines.joinToString("\n")
        }

        // 6. Collapse excessive blank lines left by removed tool blocks
        return working.replace(Regex("""\n{3,}"""), "\n\n").trim()
    }

    private fun looksLikePartialToolLeak(text: String): Boolean {
        val tail = text.takeLast(500)
        return Regex("""\{\s*"(?:action|action_input|tool_name|tool_code)"\s*:""").containsMatchIn(tail) ||
            tail.contains("dalle.text2im", ignoreCase = true)
    }

    private fun looksLikeUnlabeledVisualJson(body: String): Boolean {
        val trimmed = body.trim()
        if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return false
        return trimmed.contains("\"visualType\"") ||
            (trimmed.contains("\"bar_chart\"") || trimmed.contains("\"line_chart\"") || trimmed.contains("\"pie_chart\""))
    }

    private fun replaceUnfencedToolJsonObjects(
        input: String,
        fullContext: String,
        isStreaming: Boolean,
        onRecovered: (String) -> Unit
    ): String {
        val out = StringBuilder(input.length)
        var i = 0
        val n = input.length
        while (i < n) {
            // Skip valid fenced blocks untouched
            if (input.startsWith("```", i)) {
                val close = input.indexOf("```", i + 3)
                if (close != -1) {
                    out.append(input, i, close + 3)
                    i = close + 3
                    continue
                }
            }
            if (input[i] == '{') {
                val endIdx = findBalancedJsonEnd(input, i)
                if (endIdx != -1) {
                    val candidate = input.substring(i, endIdx + 1)
                    if (TOOL_LEAK_SIGNATURE.containsMatchIn(candidate) || looksLikeUnlabeledVisualJson(candidate)) {
                        val recovered = tryBuildVisualBlockFromText(candidate, fullContext)
                        if (recovered != null) {
                            onRecovered(recovered)
                            if (out.isNotEmpty() && !out.endsWith("\n\n")) out.append("\n\n")
                            out.append(recovered)
                            out.append("\n\n")
                        }
                        i = endIdx + 1
                        continue
                    }
                } else if (isStreaming && looksLikePartialToolLeak(input.substring(i))) {
                    if (out.isNotEmpty() && !out.endsWith("\n\n")) out.append("\n\n")
                    out.append("```chatoff-visual\n{\"title\":\"Graph\"")
                    break
                }
            }
            out.append(input[i])
            i++
        }
        return out.toString()
    }

    private fun findBalancedJsonEnd(src: String, startIndex: Int): Int {
        var depth = 0
        var inString = false
        var escaped = false
        var i = startIndex
        val limit = (startIndex + 16_000).coerceAtMost(src.length)
        while (i < limit) {
            val ch = src[i]
            if (inString) {
                if (escaped) {
                    escaped = false
                } else if (ch == '\\') {
                    escaped = true
                } else if (ch == '"') {
                    inString = false
                }
            } else {
                when (ch) {
                    '"' -> inString = true
                    '{' -> depth++
                    '}' -> {
                        depth--
                        if (depth == 0) return i
                    }
                }
            }
            i++
        }
        return -1
    }

    /**
     * Attempts to recover a structured ```chatoff-visual block from a leaked tool payload or
     * surrounding educational response text (e.g. bar/line/pie chart values like A=20, B=35, ...).
     */
    internal fun tryBuildVisualBlockFromText(primaryText: String, fallbackContext: String): String? {
        // Case 1: Primary text is already a valid visual spec JSON
        if (primaryText.trim().startsWith("{")) {
            val direct = EducationalVisualParser.parse(primaryText)
            if (direct is VisualParseResult.Valid) {
                return wrapFence(primaryText.trim())
            }
        }

        // Case 2: Extract inner prompt string from {"action":"dalle.text2im","action_input":"{\"prompt\":\"...\"}"}
        val unpackedPrompt = unpackToolPrompt(primaryText)
        val combined = listOf(unpackedPrompt, primaryText, fallbackContext)
            .filter { it.isNotBlank() }
            .joinToString("\n")
        val lower = combined.lowercase()

        // Extract pairs first from unpacked prompt, then from full context
        val pairs = extractDataPairs(unpackedPrompt).ifEmpty {
            extractDataPairs(fallbackContext)
        }

        if (pairs.size >= 2) {
            val isPie = lower.contains("pie chart") || lower.contains("pie graph")
            val isLine = !isPie && (lower.contains("line graph") || lower.contains("line chart"))
            val isHistogram = !isPie && !isLine && lower.contains("histogram")
            val title = inferChartTitle(
                unpackedPrompt.ifBlank { fallbackContext },
                when {
                    isPie -> "Pie Chart"
                    isLine -> "Line Graph"
                    isHistogram -> "Histogram"
                    else -> "Bar Graph"
                }
            )

            val specJson = when {
                isPie -> JSONObject().apply {
                    put("visualType", "pie_chart")
                    put("title", title)
                    put("data", JSONObject().apply {
                        val slices = JSONArray()
                        pairs.forEach { (label, value) ->
                            slices.put(JSONObject().apply {
                                put("label", label)
                                put("value", value)
                            })
                        }
                        put("slices", slices)
                    })
                }

                isLine && pairs.all { it.first.toDoubleOrNull() != null } -> JSONObject().apply {
                    put("visualType", "line_chart")
                    put("title", title)
                    put("data", JSONObject().apply {
                        put("xLabel", "X")
                        put("yLabel", "Value")
                        val pts = JSONArray()
                        pairs.forEach { (label, value) ->
                            pts.put(JSONObject().apply {
                                put("x", label.toDouble())
                                put("y", value)
                            })
                        }
                        put("series", JSONArray().put(JSONObject().apply {
                            put("name", title)
                            put("points", pts)
                        }))
                    })
                }

                else -> JSONObject().apply {
                    put("visualType", if (isHistogram) "histogram" else "bar_chart")
                    put("title", title)
                    put("data", JSONObject().apply {
                        put("xLabel", "Category")
                        put("yLabel", "Value")
                        val items = JSONArray()
                        pairs.forEach { (label, value) ->
                            items.put(JSONObject().apply {
                                put("label", label)
                                put("value", value)
                            })
                        }
                        put("items", items)
                    })
                }
            }

            val serialized = specJson.toString()
            if (EducationalVisualParser.parse(serialized) is VisualParseResult.Valid) {
                return wrapFence(serialized)
            }
        }

        // Case 3: Equation graph recovery (e.g. "plot y = 2x + 1" or "graph of y = x^2 - 4")
        val eqMatch = Regex("""(?i)\by\s*=\s*([0-9xX+\-*/^().\s]{2,36})""").find(unpackedPrompt.ifBlank { primaryText })
        if (eqMatch != null) {
            val expr = eqMatch.groupValues[1].trim().trimEnd('.', ',', ';')
            if (MathExpressionEvaluator.evaluate(expr, 1.0) != null) {
                val isQuad = expr.contains("^2") || expr.contains("²")
                val specJson = JSONObject().apply {
                    put("visualType", if (isQuad) "quadratic_graph" else "function_graph")
                    put("title", "Graph of y = $expr")
                    put("data", JSONObject().apply {
                        put("xMin", -6.0)
                        put("xMax", 6.0)
                        put("yMin", -6.0)
                        put("yMax", 10.0)
                        put("functions", JSONArray().put(JSONObject().apply {
                            put("expression", expr)
                            put("label", "y = $expr")
                        }))
                    })
                }
                val serialized = specJson.toString()
                if (EducationalVisualParser.parse(serialized) is VisualParseResult.Valid) {
                    return wrapFence(serialized)
                }
            }
        }

        return null
    }

    private fun unpackToolPrompt(raw: String): String {
        val trimmed = raw.trim()
        if (!trimmed.startsWith("{")) return raw
        val obj = runCatching { JSONObject(trimmed) }.getOrNull() ?: return raw
        val actionInput = obj.opt("action_input")
        val nested = when (actionInput) {
            is JSONObject -> actionInput.optString("prompt").ifBlank { actionInput.toString() }
            is String -> {
                val inner = runCatching { JSONObject(actionInput) }.getOrNull()
                inner?.optString("prompt")?.ifBlank { actionInput } ?: actionInput
            }
            else -> ""
        }
        return nested.ifBlank { obj.optString("prompt").ifBlank { raw } }
    }

    internal fun extractDataPairs(text: String): List<Pair<String, Double>> {
        if (text.isBlank()) return emptyList()
        val seen = LinkedHashMap<String, Double>()

        // 1. Markdown table rows: | A | 20 |
        for (m in TABLE_ROW_REGEX.findAll(text)) {
            val label = m.groupValues[1].trim().replace("**", "")
            val num = m.groupValues[2].toDoubleOrNull() ?: continue
            if (label.isNotBlank() && !label.all { it == '-' || it == ':' } &&
                label.lowercase() !in RESERVED_JSON_KEYS && !label.equals("total", ignoreCase = true)
            ) {
                seen[label] = num
            }
        }
        if (seen.size >= 2) return seen.entries.take(16).map { it.key to it.value }

        // 2. Key-value pairs: A = 20, B = 35, C = 25, D = 40, E = 30
        for (m in KEY_VALUE_PAIR_REGEX.findAll(text)) {
            val rawLabel = m.groupValues[1].trim().trim('*', '`', '"', '\'')
            val num = m.groupValues[2].toDoubleOrNull() ?: continue
            val lower = rawLabel.lowercase()
            if (rawLabel.isBlank() || lower in RESERVED_JSON_KEYS) continue
            if (lower in setOf("total", "sum", "average", "mean", "max", "min", "maximum", "minimum", "range", "scale", "count")) {
                continue
            }
            if (rawLabel.length > 20) continue
            seen.putIfAbsent(rawLabel, num)
        }
        return seen.entries.take(16).map { it.key to it.value }
    }

    private fun inferChartTitle(text: String, fallback: String): String {
        val heading = Regex("""(?m)^#{1,3}\s+([^\n]{3,60})$""").find(text)?.groupValues?.get(1)?.trim()
        if (!heading.isNullOrBlank()) return heading.replace("**", "")
        val titled = Regex("""(?i)(?:bar graph|bar chart|line graph|pie chart|histogram)\s+(?:of|for|showing)\s+([^.\n"]{3,48})""")
            .find(text)?.groupValues?.get(1)?.trim()
        if (!titled.isNullOrBlank()) return titled.replaceFirstChar { it.uppercase() }
        return fallback
    }

    private fun wrapFence(json: String): String = "```chatoff-visual\n$json\n```"
}
