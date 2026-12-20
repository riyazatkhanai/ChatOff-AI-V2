package com.chatoff.ai

import android.app.Application
import android.content.Context
import androidx.test.core.app.ApplicationProvider
import com.chatoff.ai.ui.components.DetectedTextDirection
import com.chatoff.ai.ui.components.InlineMathSegment
import com.chatoff.ai.ui.components.MarkdownBlock
import com.chatoff.ai.ui.components.MathJaxRenderEngine
import com.chatoff.ai.ui.components.MathLatexParser
import com.chatoff.ai.ui.components.formatLatexMath
import com.chatoff.ai.ui.components.parseMarkdownBlocks
import com.chatoff.ai.ui.theme.CrispLightText
import com.chatoff.ai.ui.theme.DarkNavyText
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = Application::class)
class MathJaxIntegrationTest {

    private lateinit var context: Context

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        MathJaxRenderEngine.resetForTesting()
    }

    // ── 1. Inline & Display Delimiter Parsing ──────────────────────────────────

    @Test
    fun parsesInlineParenthesisAndDollarMathWhilePreservingCurrency() {
        val segments = MathLatexParser.parseInlineSegments(
            """Solve \(2\frac{3}{4} + x^2\) where ${'$'}a_1 + a_2 = 10$ for $5 and $10."""
        )

        val mathExprs = segments.filterIsInstance<InlineMathSegment.Math>().map { it.latex }
        assertEquals(2, mathExprs.size)
        assertEquals("""2\frac{3}{4} + x^2""", mathExprs[0])
        assertEquals("a_1 + a_2 = 10", mathExprs[1])

        val joinedText = segments.filterIsInstance<InlineMathSegment.Text>().joinToString("") { it.value }
        assertTrue("Currency text must remain untouched", joinedText.contains("$5 and $10"))
    }

    @Test
    fun parsesDisplayMathBlocksForDoubleDollarAndBracketDelimiters() {
        val markdown = """
            # Quadratic & Matrix Example

            \[
            x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}
            \]

            $$
            \det\begin{pmatrix} a & b \\ c & d \end{pmatrix} = ad - bc
            $$

            Inline display promotion: \[ \int_{0}^{\infty} e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2} \] done.
        """.trimIndent()

        val blocks = parseMarkdownBlocks(markdown)
        val mathBlocks = blocks.filterIsInstance<MarkdownBlock.MathBlock>()
        assertEquals(3, mathBlocks.size)
        assertTrue(mathBlocks[0].expression.contains("""\frac{-b \pm \sqrt{b^2 - 4ac}}{2a}"""))
        assertTrue(mathBlocks[1].expression.contains("""\begin{pmatrix}"""))
        assertTrue(mathBlocks[2].expression.contains("""\int_{0}^{\infty}"""))
        assertTrue(blocks.any { it is MarkdownBlock.Heading && it.level == 1 })
    }

    // ── 2. Complex Mathematical Structures ─────────────────────────────────────

    @Test
    fun sanitizerAcceptsAllRequiredMathematicalStructures() {
        val expressions = listOf(
            """\frac{3}{4} + 2\frac{1}{5}""",
            """x_{n+1}^{2} - y_{i,j}^{k}""",
            """\sqrt[3]{27} + \sqrt{x^2 + 1}""",
            """\alpha + \beta = \gamma, \Delta \theta \le \pi \cdot \Omega""",
            """\begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}""",
            """\begin{vmatrix} a & b \\ c & d \end{vmatrix} = ad - bc""",
            """\begin{aligned} 2x + 3 &= 11 \\ 2x &= 8 \\ x &= 4 \end{aligned}""",
            """\int_{0}^{1} x^2 \, dx = \frac{1}{3}, \sum_{k=1}^{n} k = \frac{n(n+1)}{2}""",
            """\lim_{x \to 0} \frac{\sin x}{x} = 1, \frac{d}{dx}(x^n) = nx^{n-1}"""
        )

        expressions.forEach { expr ->
            val sanitized = MathLatexParser.sanitizeForMathJax(expr)
            assertNotNull("Expression must pass sanitizer: $expr", sanitized)
        }
    }

    // ── 3. Code Block & Inline Code Protection ─────────────────────────────────

    @Test
    fun codeBlocksAndInlineCodePreserveLiteralLatexWithoutRenderingAsMath() {
        val markdown = """
            Use `\(\frac{1}{2}\)` or `${'$'}${'$'}x^2$$` in LaTeX source:

            ```latex
            \[
            \sum_{k=1}^{n} k^2 = \frac{n(n+1)(2n+1)}{6}
            \]
            ${'$'}${'$'}x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}$$
            ```
        """.trimIndent()

        val blocks = parseMarkdownBlocks(markdown)
        assertEquals(0, blocks.filterIsInstance<MarkdownBlock.MathBlock>().size)

        val codeBlock = blocks.filterIsInstance<MarkdownBlock.CodeBlock>().single()
        assertEquals("latex", codeBlock.language)
        assertTrue(codeBlock.code.contains("""\sum_{k=1}^{n} k^2"""))
        assertTrue(codeBlock.code.contains("""${'$'}${'$'}x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}$$"""))

        val paragraph = blocks.filterIsInstance<MarkdownBlock.Paragraph>().single()
        val inlineSegments = MathLatexParser.parseInlineSegments(paragraph.text)
        assertEquals(0, inlineSegments.filterIsInstance<InlineMathSegment.Math>().size)
    }

    // ── 4. Streaming Incomplete Delimiters Safety ──────────────────────────────

    @Test
    fun incompleteStreamingDelimitersDoNotCrashOrEmitBrokenMathBlocks() {
        val midStreamInline = """First step: \(\frac{2x + 3}{4} = 5\), next step: \(\sqrt{x^2 +"""
        val inlineSegments = MathLatexParser.parseInlineSegments(midStreamInline)
        val mathSegments = inlineSegments.filterIsInstance<InlineMathSegment.Math>()
        assertEquals("Only completed inline math should be parsed", 1, mathSegments.size)
        assertEquals("""\frac{2x + 3}{4} = 5""", mathSegments[0].latex)

        val midStreamDisplayDoubleDollar = """
            Step 1:
            $$
            \begin{aligned}
            2x + 4 &= 10
        """.trimIndent()
        val blocks1 = parseMarkdownBlocks(midStreamDisplayDoubleDollar)
        assertEquals(0, blocks1.filterIsInstance<MarkdownBlock.MathBlock>().size)
        assertEquals(1, blocks1.filterIsInstance<MarkdownBlock.StreamingMathPreview>().size)

        val midStreamDisplayBracket = """
            Step 2:
            \[
            \int_{0}^{1} x^2
        """.trimIndent()
        val blocks2 = parseMarkdownBlocks(midStreamDisplayBracket)
        assertEquals(0, blocks2.filterIsInstance<MarkdownBlock.MathBlock>().size)
        assertEquals(1, blocks2.filterIsInstance<MarkdownBlock.StreamingMathPreview>().size)

        // Once the closing delimiter streams in, it upgrades cleanly to MathBlock
        val completedDisplay = "$midStreamDisplayBracket\n\\]"
        val blocks3 = parseMarkdownBlocks(completedDisplay)
        assertEquals(1, blocks3.filterIsInstance<MarkdownBlock.MathBlock>().size)
        assertEquals(0, blocks3.filterIsInstance<MarkdownBlock.StreamingMathPreview>().size)
    }

    // ── 5. Urdu / Arabic RTL Mixed with Mathematics ────────────────────────────

    @Test
    fun urduAndArabicParagraphsWithInlineLatexRemainRtl() {
        val urduWithMath = """مساوات \(\frac{-b \pm \sqrt{b^2 - 4ac}}{2a}\) کو حل کریں۔"""
        val arabicWithMath = """احسب قيمة \(\int_{0}^{1} x^2 \, dx\) بالتفصيل."""

        assertEquals(
            DetectedTextDirection.RTL,
            MathLatexParser.detectDirectionIgnoringMath(urduWithMath)
        )
        assertEquals(
            DetectedTextDirection.RTL,
            MathLatexParser.detectDirectionIgnoringMath(arabicWithMath)
        )

        val blocks = parseMarkdownBlocks(
            """
            Solve the equation \(x^2 - 4 = 0\).
            $urduWithMath
            """.trimIndent()
        )
        val paragraphs = blocks.filterIsInstance<MarkdownBlock.Paragraph>()
        assertEquals(2, paragraphs.size)
        assertEquals(DetectedTextDirection.LTR, paragraphs[0].direction)
        assertEquals(DetectedTextDirection.RTL, paragraphs[1].direction)
    }

    // ── 6. Security Sanitization, Offline Assets & Light/Dark Cache Keys ───────

    @Test
    fun securitySanitizerBlocksUnsafeMacrosScriptsAndBraceBombs() {
        assertNull(MathLatexParser.sanitizeForMathJax("""\href{javascript:alert(1)}{x^2}"""))
        assertNull(MathLatexParser.sanitizeForMathJax("""\require{html} x^2"""))
        assertNull(MathLatexParser.sanitizeForMathJax("""\class{evil}{x}"""))
        assertNull(MathLatexParser.sanitizeForMathJax("""<script>alert(1)</script>"""))
        assertNull(MathLatexParser.sanitizeForMathJax("""\frac{1}{"""))
        assertNull(MathLatexParser.sanitizeForMathJax("""\begin{aligned} x &= 1"""))
        assertNull(MathLatexParser.sanitizeForMathJax("x".repeat(MathLatexParser.MAX_LATEX_LENGTH + 1)))
        assertNull(MathLatexParser.sanitizeForMathJax("{".repeat(55) + "x" + "}".repeat(55)))
    }

    @Test
    fun offlineAssetsExistWithZeroCdnAndStrictAllowlistInterception() {
        assertTrue(
            "Bundled MathJax offline assets must exist in APK assets/",
            MathJaxRenderEngine.hasRequiredAssets(context)
        )

        val htmlContent = context.assets.open(MathJaxRenderEngine.ASSET_HTML_PATH)
            .bufferedReader().use { it.readText() }
        assertFalse("renderer.html must not load from CDN", htmlContent.contains("cdn.jsdelivr.net"))
        assertFalse("renderer.html must not load from unpkg", htmlContent.contains("unpkg.com"))
        assertTrue("renderer.html must declare Content-Security-Policy", htmlContent.contains("Content-Security-Policy"))

        val allowedHtml = MathJaxRenderEngine.interceptAssetRequest(
            appContext = context,
            scheme = "https",
            host = MathJaxRenderEngine.VIRTUAL_HOST,
            path = "/${MathJaxRenderEngine.ASSET_HTML_PATH}"
        )
        assertEquals("text/html", allowedHtml.mimeType)

        val allowedJs = MathJaxRenderEngine.interceptAssetRequest(
            appContext = context,
            scheme = "https",
            host = MathJaxRenderEngine.VIRTUAL_HOST,
            path = "/${MathJaxRenderEngine.ASSET_JS_PATH}"
        )
        assertEquals("application/javascript", allowedJs.mimeType)

        val blockedExternal = MathJaxRenderEngine.interceptAssetRequest(
            appContext = context,
            scheme = "https",
            host = "evil.example.com",
            path = "/payload.js"
        )
        assertEquals(403, blockedExternal.statusCode)

        val blockedTraversal = MathJaxRenderEngine.interceptAssetRequest(
            appContext = context,
            scheme = "https",
            host = MathJaxRenderEngine.VIRTUAL_HOST,
            path = "/mathjax/../secret.txt"
        )
        assertEquals(403, blockedTraversal.statusCode)
    }

    @Test
    fun lightAndDarkThemesGenerateDistinctCacheKeysAndFallbackAlwaysWorks() {
        val lightKey = MathJaxRenderEngine.buildKey("x^2 + 1", false, DarkNavyText, 15f, 3f)
        val darkKey = MathJaxRenderEngine.buildKey("x^2 + 1", false, CrispLightText, 15f, 3f)
        assertNotEquals(lightKey.cacheId, darkKey.cacheId)

        // Malformed renderer responses return null cleanly so Unicode fallback takes over
        assertNull(MathJaxRenderEngine.decodeRenderResponse("""{"ok":false,"error":"TeX error"}"""))
        assertNull(MathJaxRenderEngine.decodeRenderResponse("not-json"))
        assertEquals("READY", MathJaxRenderEngine.decodeJsStringLiteral("\"READY\""))

        // Ordinary fallback formatting remains fully functional if MathJax is unavailable
        val fallback = formatLatexMath("""\frac{a+b}{2} + \sqrt{x^2 + 1}""")
        assertTrue(fallback.contains("(a+b)/(2)"))
        assertTrue(fallback.contains("√(x² + 1)"))
    }

    // ── 7. Markdown Tables, Blockquotes & Normal Text Regression Check ─────────

    @Test
    fun markdownTablesBlockquotesAndHorizontalRulesRemainIntact() {
        val md = """
            ## Summary Table

            | Formula | Meaning |
            | --- | --- |
            | \(E = mc^2\) | Mass-energy equivalence |
            | \(F = ma\) | Newton's second law |

            > Important note: verify units carefully.

            ---

            Plain concluding text.
        """.trimIndent()

        val blocks = parseMarkdownBlocks(md)
        assertTrue(blocks.any { it is MarkdownBlock.Heading && it.level == 2 })
        val table = blocks.filterIsInstance<MarkdownBlock.TableBlock>().single()
        assertEquals(2, table.headers.size)
        assertEquals(2, table.rows.size)
        assertTrue(blocks.any { it is MarkdownBlock.BlockQuote })
        assertTrue(blocks.any { it is MarkdownBlock.HorizontalRule })
        assertTrue(blocks.any { it is MarkdownBlock.Paragraph && it.text.contains("Plain concluding text.") })
    }
}
