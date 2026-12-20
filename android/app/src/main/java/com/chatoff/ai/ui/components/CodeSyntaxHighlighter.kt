package com.chatoff.ai.ui.components

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle

internal enum class CodeTokenKind {
    PLAIN,
    KEYWORD,
    STRING,
    NUMBER,
    COMMENT,
    FUNCTION,
    TYPE,
    OPERATOR,
    TAG,
    ATTRIBUTE,
    PUNCTUATION
}

internal data class CodeToken(
    val kind: CodeTokenKind,
    val value: String
)

/**
 * Lightweight, zero-dependency Kotlin syntax highlighter for educational code blocks.
 *
 * Design guarantees:
 * - Pure deterministic tokenizer returning `List<CodeToken>` whose concatenated values always equal
 *   the exact input `code` character-for-character (zero dropped characters or mutations).
 * - Preserves `latex`, `tex`, `markdown`, `md`, `text`, and `plain` strictly verbatim so literal
 *   LaTeX commands and Markdown syntax inside fenced code blocks are never altered.
 * - Provides calibrated Light and Dark mode color palettes for effortless student readability.
 */
internal object CodeSyntaxHighlighter {

    private val pythonKeywords = setOf(
        "and", "as", "assert", "async", "await", "break", "class", "continue", "def", "del",
        "elif", "else", "except", "False", "finally", "for", "from", "global", "if", "import",
        "in", "is", "lambda", "None", "nonlocal", "not", "or", "pass", "raise", "return",
        "True", "try", "while", "with", "yield", "match", "case"
    )

    private val pythonBuiltins = setOf(
        "print", "len", "range", "int", "float", "str", "list", "dict", "set", "tuple",
        "bool", "input", "sum", "min", "max", "abs", "round", "sorted", "enumerate", "zip",
        "map", "filter", "type", "isinstance", "open"
    )

    private val jsKeywords = setOf(
        "async", "await", "break", "case", "catch", "class", "const", "continue", "debugger",
        "default", "delete", "do", "else", "enum", "export", "extends", "false", "finally",
        "for", "from", "function", "if", "implements", "import", "in", "instanceof", "interface",
        "let", "new", "null", "of", "private", "protected", "public", "readonly", "return",
        "static", "super", "switch", "this", "throw", "true", "try", "type", "typeof",
        "undefined", "var", "void", "while", "yield"
    )

    private val cLikeKeywords = setOf(
        "abstract", "auto", "bool", "boolean", "break", "byte", "case", "catch", "char",
        "class", "companion", "const", "continue", "data", "default", "do", "double", "else",
        "enum", "extends", "false", "final", "finally", "float", "for", "fun", "if", "implements",
        "import", "in", "include", "int", "interface", "internal", "is", "long", "namespace",
        "new", "null", "object", "override", "package", "private", "protected", "public",
        "return", "sealed", "short", "signed", "sizeof", "static", "string", "struct", "super",
        "suspend", "switch", "template", "this", "throw", "throws", "true", "try", "typedef",
        "unsigned", "using", "val", "var", "virtual", "void", "when", "while"
    )

    private val sqlKeywords = setOf(
        "select", "from", "where", "insert", "into", "values", "update", "set", "delete",
        "create", "table", "drop", "alter", "join", "inner", "left", "right", "outer", "on",
        "group", "by", "order", "asc", "desc", "limit", "having", "as", "and", "or", "not",
        "null", "is", "in", "like", "between", "distinct", "count", "sum", "avg", "min", "max",
        "primary", "key", "foreign", "references", "integer", "text", "varchar", "boolean"
    )

    private val bashKeywords = setOf(
        "if", "then", "else", "elif", "fi", "for", "in", "do", "done", "while", "case", "esac",
        "function", "return", "export", "local", "echo", "cd", "ls", "mkdir", "rm", "cp", "mv",
        "cat", "grep", "sudo", "chmod", "python", "python3", "node", "npm", "git"
    )

    private val literalLanguages = setOf("", "text", "txt", "plain", "plaintext", "latex", "tex", "math", "markdown", "md")

    fun normalizeLanguage(rawLang: String): String {
        val cleaned = rawLang.trim().lowercase()
        return when (cleaned) {
            "py", "python3" -> "python"
            "js", "jsx", "mjs", "cjs" -> "javascript"
            "ts", "tsx" -> "typescript"
            "kt", "kts" -> "kotlin"
            "c++", "cc", "cxx", "hpp" -> "cpp"
            "cs" -> "csharp"
            "sh", "shell", "zsh" -> "bash"
            "htm" -> "html"
            "yml" -> "yaml"
            else -> cleaned
        }
    }

    fun formatLanguageLabel(rawLang: String): String {
        val cleaned = rawLang.trim().lowercase()
        return when (cleaned) {
            "", "text", "txt", "plain", "plaintext" -> "Code"
            "py", "python", "python3" -> "Python"
            "js", "javascript", "mjs", "cjs" -> "JavaScript"
            "jsx" -> "JSX"
            "ts", "typescript" -> "TypeScript"
            "tsx" -> "TSX"
            "kt", "kotlin", "kts" -> "Kotlin"
            "java" -> "Java"
            "c" -> "C"
            "cpp", "c++", "cc", "cxx" -> "C++"
            "cs", "csharp" -> "C#"
            "html", "htm" -> "HTML"
            "css" -> "CSS"
            "sql" -> "SQL"
            "json" -> "JSON"
            "xml" -> "XML"
            "bash", "sh", "shell", "zsh" -> "Bash"
            "latex", "tex" -> "LaTeX"
            "md", "markdown" -> "Markdown"
            "yaml", "yml" -> "YAML"
            else -> cleaned.replaceFirstChar { it.uppercase() }
        }
    }

    fun tokenize(code: String, rawLanguage: String): List<CodeToken> {
        if (code.isEmpty()) return emptyList()
        val lang = normalizeLanguage(rawLanguage)
        if (lang in literalLanguages) {
            return listOf(CodeToken(CodeTokenKind.PLAIN, code))
        }
        if (lang == "html" || lang == "xml") {
            return tokenizeMarkup(code)
        }
        if (lang == "json") {
            return tokenizeJson(code)
        }

        val isPython = lang == "python"
        val isSql = lang == "sql"
        val isBash = lang == "bash"
        val isJs = lang == "javascript" || lang == "typescript"
        val keywords = when {
            isPython -> pythonKeywords
            isSql -> sqlKeywords
            isBash -> bashKeywords
            isJs -> jsKeywords
            else -> cLikeKeywords
        }

        val tokens = mutableListOf<CodeToken>()
        var i = 0
        val n = code.length

        while (i < n) {
            val ch = code[i]

            // Whitespace
            if (ch.isWhitespace()) {
                val start = i
                while (i < n && code[i].isWhitespace()) i++
                tokens.add(CodeToken(CodeTokenKind.PLAIN, code.substring(start, i)))
                continue
            }

            // Line comments: # (Python/Bash/YAML), -- (SQL), // (C-like/JS/Kotlin)
            if ((isPython || isBash || lang == "yaml") && ch == '#') {
                val end = code.indexOf('\n', i).let { if (it == -1) n else it }
                tokens.add(CodeToken(CodeTokenKind.COMMENT, code.substring(i, end)))
                i = end
                continue
            }
            if (isSql && ch == '-' && i + 1 < n && code[i + 1] == '-') {
                val end = code.indexOf('\n', i).let { if (it == -1) n else it }
                tokens.add(CodeToken(CodeTokenKind.COMMENT, code.substring(i, end)))
                i = end
                continue
            }
            if (!isPython && !isBash && ch == '/' && i + 1 < n && code[i + 1] == '/') {
                val end = code.indexOf('\n', i).let { if (it == -1) n else it }
                tokens.add(CodeToken(CodeTokenKind.COMMENT, code.substring(i, end)))
                i = end
                continue
            }

            // Block comments: /* ... */
            if (!isPython && !isBash && ch == '/' && i + 1 < n && code[i + 1] == '*') {
                val close = code.indexOf("*/", i + 2)
                val end = if (close == -1) n else close + 2
                tokens.add(CodeToken(CodeTokenKind.COMMENT, code.substring(i, end)))
                i = end
                continue
            }

            // Triple-quoted strings (Python/Kotlin)
            if ((ch == '"' || ch == '\'') && i + 2 < n && code[i + 1] == ch && code[i + 2] == ch) {
                val delim = "$ch$ch$ch"
                val close = code.indexOf(delim, i + 3)
                val end = if (close == -1) n else close + 3
                tokens.add(CodeToken(CodeTokenKind.STRING, code.substring(i, end)))
                i = end
                continue
            }

            // Single/double/backtick strings
            if (ch == '"' || ch == '\'' || (isJs && ch == '`')) {
                val start = i
                i++
                while (i < n) {
                    if (code[i] == '\\' && i + 1 < n) {
                        i += 2
                        continue
                    }
                    if (code[i] == ch) {
                        i++
                        break
                    }
                    if (code[i] == '\n' && ch != '`') break
                    i++
                }
                tokens.add(CodeToken(CodeTokenKind.STRING, code.substring(start, i)))
                continue
            }

            // Numeric literals
            if (ch.isDigit()) {
                val start = i
                if (ch == '0' && i + 1 < n && (code[i + 1] == 'x' || code[i + 1] == 'X')) {
                    i += 2
                    while (i < n && (code[i].isDigit() || code[i] in 'a'..'f' || code[i] in 'A'..'F' || code[i] == '_')) i++
                } else {
                    while (i < n && (code[i].isDigit() || code[i] == '_' || (code[i] == '.' && i + 1 < n && code[i + 1].isDigit()))) i++
                }
                tokens.add(CodeToken(CodeTokenKind.NUMBER, code.substring(start, i)))
                continue
            }

            // Identifiers, keywords, built-ins, types, function calls
            if (ch.isLetter() || ch == '_' || (isBash && ch == '$')) {
                val start = i
                i++
                while (i < n && (code[i].isLetterOrDigit() || code[i] == '_')) i++
                val word = code.substring(start, i)
                val lookup = if (isSql) word.lowercase() else word

                // Peek ahead for function call `(`
                var peek = i
                while (peek < n && code[peek] == ' ') peek++
                val isCall = peek < n && code[peek] == '('

                val kind = when {
                    lookup in keywords -> CodeTokenKind.KEYWORD
                    isPython && word in pythonBuiltins -> CodeTokenKind.FUNCTION
                    isBash && word.startsWith('$') -> CodeTokenKind.ATTRIBUTE
                    isCall -> CodeTokenKind.FUNCTION
                    word.length >= 2 && word[0].isUpperCase() && word.any { it.isLowerCase() } -> CodeTokenKind.TYPE
                    else -> CodeTokenKind.PLAIN
                }
                tokens.add(CodeToken(kind, word))
                continue
            }

            // Operators
            if (ch in "=+-*/%<>!&|^~?:") {
                val start = i
                while (i < n && code[i] in "=+-*/%<>!&|^~?:") i++
                tokens.add(CodeToken(CodeTokenKind.OPERATOR, code.substring(start, i)))
                continue
            }

            // Punctuation
            if (ch in "()[]{}.,;") {
                tokens.add(CodeToken(CodeTokenKind.PUNCTUATION, ch.toString()))
                i++
                continue
            }

            // Fallback single character
            tokens.add(CodeToken(CodeTokenKind.PLAIN, ch.toString()))
            i++
        }

        return tokens
    }

    private fun tokenizeMarkup(code: String): List<CodeToken> {
        val tokens = mutableListOf<CodeToken>()
        var i = 0
        val n = code.length
        while (i < n) {
            if (code.startsWith("<!--", i)) {
                val close = code.indexOf("-->", i + 4)
                val end = if (close == -1) n else close + 3
                tokens.add(CodeToken(CodeTokenKind.COMMENT, code.substring(i, end)))
                i = end
                continue
            }
            if (code[i] == '<') {
                val close = code.indexOf('>', i + 1)
                if (close == -1) {
                    tokens.add(CodeToken(CodeTokenKind.PLAIN, code.substring(i)))
                    break
                }
                val tagContent = code.substring(i, close + 1)
                var j = 0
                val m = tagContent.length
                while (j < m) {
                    val ch = tagContent[j]
                    when {
                        ch == '<' || ch == '>' || ch == '/' || ch == '=' -> {
                            tokens.add(CodeToken(CodeTokenKind.PUNCTUATION, ch.toString()))
                            j++
                        }
                        ch == '"' || ch == '\'' -> {
                            val start = j
                            j++
                            while (j < m && tagContent[j] != ch) j++
                            if (j < m) j++
                            tokens.add(CodeToken(CodeTokenKind.STRING, tagContent.substring(start, j)))
                        }
                        ch.isWhitespace() -> {
                            val start = j
                            while (j < m && tagContent[j].isWhitespace()) j++
                            tokens.add(CodeToken(CodeTokenKind.PLAIN, tagContent.substring(start, j)))
                        }
                        else -> {
                            val start = j
                            while (j < m && !tagContent[j].isWhitespace() && tagContent[j] !in "<>/=\"'") j++
                            val word = tagContent.substring(start, j)
                            val isTagName = start == 1 || (start == 2 && tagContent[1] == '/')
                            tokens.add(
                                CodeToken(
                                    if (isTagName) CodeTokenKind.TAG else CodeTokenKind.ATTRIBUTE,
                                    word
                                )
                            )
                        }
                    }
                }
                i = close + 1
                continue
            }
            val nextTag = code.indexOf('<', i).let { if (it == -1) n else it }
            tokens.add(CodeToken(CodeTokenKind.PLAIN, code.substring(i, nextTag)))
            i = nextTag
        }
        return tokens
    }

    private fun tokenizeJson(code: String): List<CodeToken> {
        val tokens = mutableListOf<CodeToken>()
        var i = 0
        val n = code.length
        while (i < n) {
            val ch = code[i]
            when {
                ch.isWhitespace() -> {
                    val start = i
                    while (i < n && code[i].isWhitespace()) i++
                    tokens.add(CodeToken(CodeTokenKind.PLAIN, code.substring(start, i)))
                }
                ch == '"' -> {
                    val start = i
                    i++
                    while (i < n) {
                        if (code[i] == '\\' && i + 1 < n) {
                            i += 2
                            continue
                        }
                        if (code[i] == '"') {
                            i++
                            break
                        }
                        i++
                    }
                    var peek = i
                    while (peek < n && code[peek].isWhitespace()) peek++
                    val isKey = peek < n && code[peek] == ':'
                    tokens.add(
                        CodeToken(
                            if (isKey) CodeTokenKind.ATTRIBUTE else CodeTokenKind.STRING,
                            code.substring(start, i)
                        )
                    )
                }
                ch == '-' || ch.isDigit() -> {
                    val start = i
                    i++
                    while (i < n && (code[i].isDigit() || code[i] in ".eE+-")) i++
                    tokens.add(CodeToken(CodeTokenKind.NUMBER, code.substring(start, i)))
                }
                ch.isLetter() -> {
                    val start = i
                    while (i < n && code[i].isLetter()) i++
                    val word = code.substring(start, i)
                    val kind = if (word == "true" || word == "false" || word == "null") {
                        CodeTokenKind.KEYWORD
                    } else {
                        CodeTokenKind.PLAIN
                    }
                    tokens.add(CodeToken(kind, word))
                }
                else -> {
                    tokens.add(CodeToken(CodeTokenKind.PUNCTUATION, ch.toString()))
                    i++
                }
            }
        }
        return tokens
    }

    fun buildHighlightedCode(
        code: String,
        language: String,
        isDarkTheme: Boolean,
        plainColor: Color
    ): AnnotatedString {
        val tokens = tokenize(code, language)
        val palette = if (isDarkTheme) DarkSyntaxPalette else LightSyntaxPalette
        return buildAnnotatedString {
            tokens.forEach { token ->
                when (token.kind) {
                    CodeTokenKind.PLAIN -> withStyle(SpanStyle(color = plainColor)) {
                        append(token.value)
                    }
                    CodeTokenKind.KEYWORD -> withStyle(
                        SpanStyle(color = palette.keyword, fontWeight = FontWeight.Medium)
                    ) {
                        append(token.value)
                    }
                    CodeTokenKind.STRING -> withStyle(SpanStyle(color = palette.string)) {
                        append(token.value)
                    }
                    CodeTokenKind.NUMBER -> withStyle(SpanStyle(color = palette.number)) {
                        append(token.value)
                    }
                    CodeTokenKind.COMMENT -> withStyle(
                        SpanStyle(color = palette.comment, fontStyle = FontStyle.Italic)
                    ) {
                        append(token.value)
                    }
                    CodeTokenKind.FUNCTION -> withStyle(SpanStyle(color = palette.function)) {
                        append(token.value)
                    }
                    CodeTokenKind.TYPE -> withStyle(SpanStyle(color = palette.type)) {
                        append(token.value)
                    }
                    CodeTokenKind.OPERATOR -> withStyle(SpanStyle(color = palette.operator)) {
                        append(token.value)
                    }
                    CodeTokenKind.TAG -> withStyle(
                        SpanStyle(color = palette.tag, fontWeight = FontWeight.Medium)
                    ) {
                        append(token.value)
                    }
                    CodeTokenKind.ATTRIBUTE -> withStyle(SpanStyle(color = palette.attribute)) {
                        append(token.value)
                    }
                    CodeTokenKind.PUNCTUATION -> withStyle(SpanStyle(color = palette.punctuation)) {
                        append(token.value)
                    }
                }
            }
        }
    }

    private data class SyntaxPalette(
        val keyword: Color,
        val string: Color,
        val number: Color,
        val comment: Color,
        val function: Color,
        val type: Color,
        val operator: Color,
        val tag: Color,
        val attribute: Color,
        val punctuation: Color
    )

    private val LightSyntaxPalette = SyntaxPalette(
        keyword = Color(0xFF7C3AED),
        string = Color(0xFF047857),
        number = Color(0xFFB45309),
        comment = Color(0xFF64748B),
        function = Color(0xFF1D4ED8),
        type = Color(0xFF0F766E),
        operator = Color(0xFF475569),
        tag = Color(0xFFBE123C),
        attribute = Color(0xFF0369A1),
        punctuation = Color(0xFF64748B)
    )

    private val DarkSyntaxPalette = SyntaxPalette(
        keyword = Color(0xFFC4B5FD),
        string = Color(0xFF6EE7B7),
        number = Color(0xFFFCD34D),
        comment = Color(0xFF94A3B8),
        function = Color(0xFF93C5FD),
        type = Color(0xFF5EEAD4),
        operator = Color(0xFFCBD5E1),
        tag = Color(0xFFFDA4AF),
        attribute = Color(0xFF7DD3FC),
        punctuation = Color(0xFF94A3B8)
    )
}
