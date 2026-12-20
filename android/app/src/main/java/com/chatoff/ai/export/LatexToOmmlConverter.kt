package com.chatoff.ai.export

/**
 * Pure-Kotlin recursive-descent LaTeX to Microsoft Word OMML (<m:oMath> / <m:oMathPara>) converter.
 *
 * Keeps Android Word (.docx) exports at full mathematical parity with CHATOFF AI Web:
 * - Stacked & nested fractions (\frac, \dfrac, \tfrac) -> <m:f>
 * - Square & nth roots (\sqrt, \sqrt[n]) -> <m:rad>
 * - Superscripts, subscripts, and combined sub-superscripts -> <m:sSup>, <m:sSub>, <m:sSubSup>
 * - Big N-ary operators (\sum, \int, \iint, \iiint, \oint, \prod, \bigcup, \bigcap) -> <m:nary>
 * - Matrices (\begin{pmatrix}, bmatrix, vmatrix, Bmatrix, Vmatrix) -> <m:d> + <m:m>
 * - Multi-line aligned / gathered / cases equations -> <m:eqArr> / <m:d> + <m:m>
 * - Accents & bars (\vec, \hat, \tilde, \dot, \bar, \overline, \underline) -> <m:acc>, <m:bar>
 * - Boxed expressions (\boxed), binomials (\binom), upright functions (\sin, \cos, \lim, \text)
 * - Full Greek & mathematical operator symbol coverage with strict XML escaping.
 */
object LatexToOmmlConverter {

    private val SYMBOL_MAP = mapOf(
        "times" to "×",
        "cdot" to "·",
        "div" to "÷",
        "pm" to "±",
        "mp" to "∓",
        "leq" to "≤",
        "le" to "≤",
        "geq" to "≥",
        "ge" to "≥",
        "neq" to "≠",
        "ne" to "≠",
        "approx" to "≈",
        "equiv" to "≡",
        "propto" to "∝",
        "infty" to "∞",
        "pi" to "π",
        "theta" to "θ",
        "alpha" to "α",
        "beta" to "β",
        "gamma" to "γ",
        "delta" to "δ",
        "epsilon" to "ε",
        "varepsilon" to "ε",
        "lambda" to "λ",
        "mu" to "μ",
        "rho" to "ρ",
        "sigma" to "σ",
        "tau" to "τ",
        "omega" to "ω",
        "phi" to "φ",
        "varphi" to "φ",
        "psi" to "ψ",
        "eta" to "η",
        "Delta" to "Δ",
        "Gamma" to "Γ",
        "Lambda" to "Λ",
        "Pi" to "Π",
        "Sigma" to "Σ",
        "Theta" to "Θ",
        "Omega" to "Ω",
        "Phi" to "Φ",
        "Psi" to "Ψ",
        "angle" to "∠",
        "triangle" to "△",
        "perp" to "⊥",
        "parallel" to "∥",
        "cong" to "≅",
        "sim" to "∼",
        "circ" to "°",
        "degree" to "°",
        "partial" to "∂",
        "nabla" to "∇",
        "in" to "∈",
        "notin" to "∉",
        "subset" to "⊂",
        "subseteq" to "⊆",
        "supset" to "⊃",
        "supseteq" to "⊇",
        "cup" to "∪",
        "cap" to "∩",
        "emptyset" to "∅",
        "forall" to "∀",
        "exists" to "∃",
        "rightarrow" to "→",
        "to" to "→",
        "leftarrow" to "←",
        "leftrightarrow" to "↔",
        "Rightarrow" to "⇒",
        "Leftarrow" to "⇐",
        "Leftrightarrow" to "⇔",
        "therefore" to "∴",
        "because" to "∵",
        "ldots" to "…",
        "cdots" to "⋯",
        "quad" to "  ",
        "qquad" to "    ",
        "," to " ",
        ";" to " ",
        ":" to " ",
        "!" to ""
    )

    private val NARY_COMMANDS = mapOf(
        "sum" to ("∑" to "undOvr"),
        "prod" to ("∏" to "undOvr"),
        "int" to ("∫" to "subSup"),
        "iint" to ("∬" to "subSup"),
        "iiint" to ("∭" to "subSup"),
        "oint" to ("∮" to "subSup"),
        "bigcup" to ("⋃" to "undOvr"),
        "bigcap" to ("⋂" to "undOvr")
    )

    private val UPRIGHT_FUNCS = setOf(
        "sin", "cos", "tan", "csc", "sec", "cot",
        "arcsin", "arccos", "arctan", "sinh", "cosh", "tanh",
        "log", "ln", "exp", "lim", "max", "min", "sup", "inf", "det", "gcd", "mod"
    )

    private val ACCENT_COMMANDS = mapOf(
        "vec" to "\u20D7",
        "hat" to "\u0302",
        "tilde" to "\u0303",
        "dot" to "\u0307",
        "ddot" to "\u0308",
        "bar" to "\u0304"
    )

    fun convert(rawLatex: String, display: Boolean): String {
        val cleaned = rawLatex.trim()
        val body = try {
            Parser(cleaned).parseSequence(stopAt = null).ifBlank {
                makeRun(cleaned.replace("\\", ""), normal = true)
            }
        } catch (_: Throwable) {
            makeRun(cleaned.replace(Regex("""\\([A-Za-z]+)"""), "$1"), normal = true)
        }
        val inner = "<m:oMath>$body</m:oMath>"
        return if (display) {
            "<m:oMathPara><m:oMathParaPr><m:jc m:val=\"center\"/></m:oMathParaPr>$inner</m:oMathPara>"
        } else {
            inner
        }
    }

    private class Parser(private val src: String) {
        private var pos = 0

        fun parseSequence(stopAt: Set<String>?): String {
            val out = StringBuilder()
            while (pos < src.length) {
                skipWhitespace()
                if (pos >= src.length) break
                val ch = src[pos]
                if (ch == '}') break
                if (stopAt != null) {
                    if (ch == '&' && "&" in stopAt) break
                    if (src.startsWith("\\\\", pos) && "\\\\" in stopAt) break
                    if (src.startsWith("\\end{", pos) && "\\end" in stopAt) break
                    if (src.startsWith("\\right", pos) && "\\right" in stopAt) break
                }
                out.append(parseAtomWithScripts())
            }
            return out.toString()
        }

        private fun parseAtomWithScripts(): String {
            skipWhitespace()
            if (pos >= src.length) return ""

            // Check big N-ary operator (\sum, \int, etc.)
            if (src[pos] == '\\') {
                val save = pos
                val cmd = readCommandName()
                val nary = NARY_COMMANDS[cmd]
                if (nary != null) {
                    var subXml = ""
                    var supXml = ""
                    repeat(2) {
                        skipWhitespace()
                        if (pos < src.length && src[pos] == '_') {
                            pos++
                            subXml = parseGroupOrAtom()
                        } else if (pos < src.length && src[pos] == '^') {
                            pos++
                            supXml = parseGroupOrAtom()
                        }
                    }
                    val operand = parseSequence(setOf("=", "\\end", "\\\\", "&", "\\right"))
                    val subHide = if (subXml.isEmpty()) "1" else "0"
                    val supHide = if (supXml.isEmpty()) "1" else "0"
                    return "<m:nary><m:naryPr><m:chr m:val=\"${escapeXml(nary.first)}\"/>" +
                        "<m:limLoc m:val=\"${nary.second}\"/><m:subHide m:val=\"$subHide\"/>" +
                        "<m:supHide m:val=\"$supHide\"/></m:naryPr>" +
                        "<m:sub>$subXml</m:sub><m:sup>$supXml</m:sup>" +
                        "<m:e>${operand.ifEmpty { makeRun(" ", true) }}</m:e></m:nary>"
                }
                pos = save
            }

            var base = parseAtom()
            var subXml: String? = null
            var supXml: String? = null

            repeat(2) {
                skipWhitespace()
                if (pos < src.length && src[pos] == '_') {
                    pos++
                    subXml = parseGroupOrAtom()
                } else if (pos < src.length && src[pos] == '^') {
                    pos++
                    supXml = parseGroupOrAtom()
                }
            }

            return when {
                subXml != null && supXml != null ->
                    "<m:sSubSup><m:e>$base</m:e><m:sub>$subXml</m:sub><m:sup>$supXml</m:sup></m:sSubSup>"
                subXml != null ->
                    "<m:sSub><m:e>$base</m:e><m:sub>$subXml</m:sub></m:sSub>"
                supXml != null ->
                    "<m:sSup><m:e>$base</m:e><m:sup>$supXml</m:sup></m:sSup>"
                else -> base
            }
        }

        private fun parseGroupOrAtom(): String {
            skipWhitespace()
            if (pos >= src.length) return ""
            return if (src[pos] == '{') {
                pos++
                val inner = parseSequence(stopAt = null)
                if (pos < src.length && src[pos] == '}') pos++
                inner
            } else {
                parseAtom()
            }
        }

        private fun parseBracketArg(): String? {
            skipWhitespace()
            if (pos >= src.length || src[pos] != '[') return null
            pos++
            val start = pos
            var depth = 1
            while (pos < src.length && depth > 0) {
                if (src[pos] == '[') depth++
                else if (src[pos] == ']') depth--
                if (depth > 0) pos++
            }
            val innerSrc = src.substring(start, pos)
            if (pos < src.length && src[pos] == ']') pos++
            return Parser(innerSrc).parseSequence(null)
        }

        private fun parseAtom(): String {
            skipWhitespace()
            if (pos >= src.length) return ""
            val ch = src[pos]

            if (ch == '{') {
                pos++
                val inner = parseSequence(null)
                if (pos < src.length && src[pos] == '}') pos++
                return inner
            }

            if (ch == '\\') {
                val cmd = readCommandName()
                return handleCommand(cmd)
            }

            // Read consecutive digits as a single upright number run
            if (ch.isDigit()) {
                val start = pos
                while (pos < src.length && (src[pos].isDigit() || src[pos] == '.')) pos++
                return makeRun(src.substring(start, pos), normal = true)
            }

            pos++
            val isLetter = ch in 'a'..'z' || ch in 'A'..'Z'
            return makeRun(ch.toString(), normal = !isLetter)
        }

        private fun handleCommand(cmd: String): String {
            return when (cmd) {
                "frac", "dfrac", "tfrac" -> {
                    val num = parseGroupOrAtom()
                    val den = parseGroupOrAtom()
                    "<m:f><m:fPr><m:type m:val=\"bar\"/></m:fPr>" +
                        "<m:num>${num.ifEmpty { makeRun(" ", true) }}</m:num>" +
                        "<m:den>${den.ifEmpty { makeRun(" ", true) }}</m:den></m:f>"
                }

                "binom" -> {
                    val top = parseGroupOrAtom()
                    val bot = parseGroupOrAtom()
                    "<m:d><m:dPr><m:begChr m:val=\"(\"/><m:endChr m:val=\")\"/></m:dPr><m:e>" +
                        "<m:f><m:fPr><m:type m:val=\"noBar\"/></m:fPr>" +
                        "<m:num>$top</m:num><m:den>$bot</m:den></m:f></m:e></m:d>"
                }

                "sqrt" -> {
                    val deg = parseBracketArg()
                    val body = parseGroupOrAtom()
                    if (deg != null && deg.isNotBlank()) {
                        "<m:rad><m:radPr><m:degHide m:val=\"0\"/></m:radPr><m:deg>$deg</m:deg><m:e>$body</m:e></m:rad>"
                    } else {
                        "<m:rad><m:radPr><m:degHide m:val=\"1\"/></m:radPr><m:deg/><m:e>$body</m:e></m:rad>"
                    }
                }

                "overline" -> {
                    val body = parseGroupOrAtom()
                    "<m:bar><m:barPr><m:pos m:val=\"top\"/></m:barPr><m:e>$body</m:e></m:bar>"
                }

                "underline" -> {
                    val body = parseGroupOrAtom()
                    "<m:bar><m:barPr><m:pos m:val=\"bot\"/></m:barPr><m:e>$body</m:e></m:bar>"
                }

                "boxed" -> {
                    val body = parseGroupOrAtom()
                    "<m:borderBox><m:e>$body</m:e></m:borderBox>"
                }

                "text", "mathrm", "operatorname", "mathbf", "mathbb", "mathcal" -> {
                    val raw = readRawBraceGroup()
                    makeRun(raw, normal = true, bold = cmd == "mathbf")
                }

                "left" -> {
                    val beg = readDelimiterToken()
                    val inner = parseSequence(setOf("\\right"))
                    var end = ""
                    if (src.startsWith("\\right", pos)) {
                        pos += 6
                        end = readDelimiterToken()
                    }
                    "<m:d><m:dPr><m:begChr m:val=\"${escapeXml(beg)}\"/><m:endChr m:val=\"${escapeXml(end)}\"/></m:dPr><m:e>$inner</m:e></m:d>"
                }

                "begin" -> parseEnvironment()

                in ACCENT_COMMANDS -> {
                    val body = parseGroupOrAtom()
                    val acc = ACCENT_COMMANDS[cmd]!!
                    "<m:acc><m:accPr><m:chr m:val=\"${escapeXml(acc)}\"/></m:accPr><m:e>$body</m:e></m:acc>"
                }

                in UPRIGHT_FUNCS -> makeRun(cmd, normal = true)

                in SYMBOL_MAP -> makeRun(SYMBOL_MAP[cmd]!!, normal = true)

                "{", "}", "%", "$", "&", "_", "#" -> makeRun(cmd, normal = true)

                else -> makeRun(cmd, normal = true)
            }
        }

        private fun parseEnvironment(): String {
            val envName = readRawBraceGroup().trim()
            val rows = mutableListOf<List<String>>()
            var currentRow = mutableListOf<String>()

            while (pos < src.length) {
                val cell = parseSequence(setOf("&", "\\\\", "\\end"))
                currentRow += cell
                skipWhitespace()
                if (pos < src.length && src[pos] == '&') {
                    pos++
                    continue
                }
                if (src.startsWith("\\\\", pos)) {
                    pos += 2
                    rows += currentRow
                    currentRow = mutableListOf()
                    continue
                }
                if (src.startsWith("\\end{", pos)) {
                    pos += 4 // consume \end
                    readRawBraceGroup()
                    break
                }
                break
            }
            if (currentRow.any { it.isNotBlank() } || rows.isEmpty()) {
                rows += currentRow
            }

            if (envName.startsWith("align") || envName.startsWith("gather") || envName == "split" || envName == "eqnarray") {
                val eqRows = rows.joinToString("") { cells ->
                    val merged = cells.joinToString("")
                    "<m:e>${merged.ifEmpty { makeRun(" ", true) }}</m:e>"
                }
                return "<m:eqArr><m:eqArrPr><m:rSpRule m:val=\"3\"/></m:eqArrPr>$eqRows</m:eqArr>"
            }

            val maxCols = rows.maxOfOrNull { it.size }?.coerceAtLeast(1) ?: 1
            val matrixXml = buildString {
                append("<m:m><m:mPr><m:mcs><m:mc><m:mcPr><m:count m:val=\"$maxCols\"/><m:mcJc m:val=\"center\"/></m:mcPr></m:mc></m:mcs></m:mPr>")
                for (row in rows) {
                    append("<m:mr>")
                    for (c in 0 until maxCols) {
                        val cell = row.getOrNull(c).orEmpty().ifEmpty { makeRun(" ", true) }
                        append("<m:e>$cell</m:e>")
                    }
                    append("</m:mr>")
                }
                append("</m:m>")
            }

            val (beg, end) = when (envName) {
                "pmatrix" -> "(" to ")"
                "bmatrix" -> "[" to "]"
                "Bmatrix" -> "{" to "}"
                "vmatrix" -> "|" to "|"
                "Vmatrix" -> "‖" to "‖"
                "cases" -> "{" to ""
                else -> "" to ""
            }
            return if (beg.isNotEmpty() || end.isNotEmpty()) {
                "<m:d><m:dPr><m:begChr m:val=\"${escapeXml(beg)}\"/><m:endChr m:val=\"${escapeXml(end)}\"/></m:dPr><m:e>$matrixXml</m:e></m:d>"
            } else {
                matrixXml
            }
        }

        private fun readCommandName(): String {
            if (pos >= src.length || src[pos] != '\\') return ""
            pos++
            if (pos >= src.length) return ""
            if (!src[pos].isLetter()) {
                return src[pos++].toString()
            }
            val start = pos
            while (pos < src.length && src[pos].isLetter()) pos++
            return src.substring(start, pos)
        }

        private fun readRawBraceGroup(): String {
            skipWhitespace()
            if (pos >= src.length || src[pos] != '{') return ""
            pos++
            val start = pos
            var depth = 1
            while (pos < src.length && depth > 0) {
                if (src[pos] == '\\' && pos + 1 < src.length) {
                    pos += 2
                    continue
                }
                if (src[pos] == '{') depth++
                else if (src[pos] == '}') depth--
                if (depth > 0) pos++
            }
            val text = src.substring(start, pos)
            if (pos < src.length && src[pos] == '}') pos++
            return text
        }

        private fun readDelimiterToken(): String {
            skipWhitespace()
            if (pos >= src.length) return ""
            if (src[pos] == '.') {
                pos++
                return ""
            }
            if (src[pos] == '\\') {
                val cmd = readCommandName()
                return when (cmd) {
                    "{", "}" -> cmd
                    "|" -> "‖"
                    "langle" -> "⟨"
                    "rangle" -> "⟩"
                    "lfloor" -> "⌊"
                    "rfloor" -> "⌋"
                    "lceil" -> "⌈"
                    "rceil" -> "⌉"
                    else -> SYMBOL_MAP[cmd] ?: ""
                }
            }
            return src[pos++].toString()
        }

        private fun skipWhitespace() {
            while (pos < src.length && src[pos].isWhitespace()) pos++
        }
    }

    private fun makeRun(text: String, normal: Boolean = false, bold: Boolean = false): String {
        if (text.isEmpty()) return ""
        val mRPr = buildString {
            if (normal || bold) {
                append("<m:rPr>")
                if (normal) append("<m:nor/>")
                if (bold) append("<m:sty m:val=\"b\"/>") else if (normal) append("<m:sty m:val=\"p\"/>")
                append("</m:rPr>")
            }
        }
        val wRPr = buildString {
            append("<w:rPr><w:rFonts w:ascii=\"Cambria Math\" w:hAnsi=\"Cambria Math\" w:cs=\"Cambria Math\"/>")
            if (bold) append("<w:b/>")
            append("</w:rPr>")
        }
        return "<m:r>$mRPr$wRPr<m:t xml:space=\"preserve\">${escapeXml(text)}</m:t></m:r>"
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
                else -> if (ch.code == 0x9 || ch.code == 0xA || ch.code == 0xD || ch.code >= 0x20) sb.append(ch)
            }
        }
        return sb.toString()
    }
}
