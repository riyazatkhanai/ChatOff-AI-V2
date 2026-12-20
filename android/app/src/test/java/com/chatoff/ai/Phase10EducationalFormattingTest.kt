package com.chatoff.ai

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import com.chatoff.ai.domain.model.TextScaleOption
import com.chatoff.ai.ui.components.CalloutVariant
import com.chatoff.ai.ui.components.CodeSyntaxHighlighter
import com.chatoff.ai.ui.components.CodeTokenKind
import com.chatoff.ai.ui.components.DetectedTextDirection
import com.chatoff.ai.ui.components.ExampleSectionKind
import com.chatoff.ai.ui.components.MarkdownBlock
import com.chatoff.ai.ui.components.TableColumnAlign
import com.chatoff.ai.ui.components.buildInlineStyledText
import com.chatoff.ai.ui.components.formatLatexMath
import com.chatoff.ai.ui.components.parseMarkdownBlocks
import com.chatoff.ai.ui.components.sanitizeHrefUrl
import com.chatoff.ai.ui.theme.chatoffEducationalTypography
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Comprehensive unit test suite for Phase 10 Native Android Educational Response Formatting.
 *
 * Covers:
 * 1. Centralized educational typography hierarchy & Small/Standard/Large scaling.
 * 2. Headings (H1–H4, clamped H5/H6, Setext, trailing # cleanup).
 * 3. Clean semantic inline Markdown (zero leaked raw symbols, snake_case safety, safe URLs).
 * 4. Smart bullet & ordered lists (hanging nesting + single-item bullet normalization).
 * 5. Definitions, Worked Examples (with MathJax), Sequential Step-by-Step Explanations.
 * 6. Semantic Callouts (Important/Note, Learning Tip, Common Mistake/Warning, Summary + list).
 * 7. Structured Tables (column alignment, minimal vs educational header, MathJax cells).
 * 8. Code Block syntax highlighting & literal LaTeX/Markdown protection.
 * 9. Urdu / Arabic RTL & mixed-language directionality.
 * 10. Streaming safety and natural plain conversational replies.
 */
class Phase10EducationalFormattingTest {

    // ── 1. Centralized Educational Typography Scale ────────────────────────────

    @Test
    fun educationalTypographyHierarchyMatchesTextbookScaleAndScalesWithReadingTextSize() {
        val small = chatoffEducationalTypography(TextScaleOption.SMALL.multiplier)
        val standard = chatoffEducationalTypography(TextScaleOption.STANDARD.multiplier)
        val large = chatoffEducationalTypography(TextScaleOption.LARGE.multiplier)

        // Verify strict hierarchy H1 > H2 > H3 > H4 > Paragraph at Standard scale
        assertTrue(standard.h1.fontSize.value in 26f..30f)
        assertTrue(standard.h2.fontSize.value in 21f..24f)
        assertTrue(standard.h3.fontSize.value in 18f..20f)
        assertTrue(standard.h4.fontSize.value in 16f..18f)
        assertTrue(standard.paragraph.fontSize.value in 15f..17f)

        assertTrue(standard.h1.fontSize.value > standard.h2.fontSize.value)
        assertTrue(standard.h2.fontSize.value > standard.h3.fontSize.value)
        assertTrue(standard.h3.fontSize.value > standard.h4.fontSize.value)
        assertTrue(standard.h4.fontSize.value > standard.paragraph.fontSize.value)

        // Verify line-height ratio (1.65x..1.8x LTR, spacious RTL)
        val ltrRatio = standard.paragraph.lineHeight.value / standard.paragraph.fontSize.value
        assertTrue("LTR line height ratio should be 1.65..1.80, was $ltrRatio", ltrRatio in 1.65f..1.80f)
        assertTrue(standard.paragraphRtl.lineHeight.value > standard.paragraph.lineHeight.value)

        // Verify Small < Standard < Large scaling
        assertTrue(small.h1.fontSize.value < standard.h1.fontSize.value)
        assertTrue(standard.h1.fontSize.value < large.h1.fontSize.value)
        assertTrue(small.paragraph.fontSize.value < standard.paragraph.fontSize.value)
        assertTrue(standard.paragraph.fontSize.value < large.paragraph.fontSize.value)

        // Verify tabular numerals on tables and code
        assertEquals("tnum", standard.tableHeader.fontFeatureSettings)
        assertEquals("tnum", standard.tableCell.fontFeatureSettings)
        assertEquals("tnum", standard.code.fontFeatureSettings)
    }

    // ── 2. Headings (H1–H4, H5/H6 Clamping, Setext, Trailing #) ────────────────

    @Test
    fun parsesAllHeadingLevelsWithoutLeakingRawHashes() {
        val md = """
            # Photosynthesis ##
            ## Light-Dependent Reactions ###
            ### Chloroplast Structure
            #### Thylakoid Membrane
            ##### Deep Heading Clamped To H4
            ###### Even Deeper Heading

            Setext Main Title
            =================

            Setext Subheading
            -----------------
        """.trimIndent()

        val headings = parseMarkdownBlocks(md).filterIsInstance<MarkdownBlock.Heading>()
        assertEquals(8, headings.size)
        assertEquals(1 to "Photosynthesis", headings[0].level to headings[0].text)
        assertEquals(2 to "Light-Dependent Reactions", headings[1].level to headings[1].text)
        assertEquals(3 to "Chloroplast Structure", headings[2].level to headings[2].text)
        assertEquals(4 to "Thylakoid Membrane", headings[3].level to headings[3].text)
        assertEquals(4 to "Deep Heading Clamped To H4", headings[4].level to headings[4].text)
        assertEquals(4 to "Even Deeper Heading", headings[5].level to headings[5].text)
        assertEquals(1 to "Setext Main Title", headings[6].level to headings[6].text)
        assertEquals(2 to "Setext Subheading", headings[7].level to headings[7].text)
        headings.forEach { h ->
            assertFalse("Raw # must never remain in heading text", h.text.contains("#"))
        }
    }

    // ── 3. Clean Semantic Inline Markdown & Safe Links ─────────────────────────

    @Test
    fun formatsInlineMarkdownCleanlyPreservesSnakeCaseAndSanitizesLinks() {
        val inline = buildInlineStyledText(
            text = "Read **bold**, __strong__, *italic*, _emphasis_, ***both***, ~~old~~, <u>key</u>, `code_var`, snake_case_name, 2 * 3, \\*escaped\\*, and [Khan Academy](https://www.khanacademy.org).",
            inlineCodeBg = Color.LightGray,
            applyMathFallback = false,
            linkColor = Color(0xFF059669)
        )

        val plain = inline.text
        assertTrue(plain.contains("bold"))
        assertTrue(plain.contains("strong"))
        assertTrue(plain.contains("italic"))
        assertTrue(plain.contains("emphasis"))
        assertTrue(plain.contains("both"))
        assertTrue(plain.contains("old"))
        assertTrue(plain.contains("key"))
        assertTrue(plain.contains("code_var"))
        assertTrue("snake_case_name must not be mangled into italics", plain.contains("snake_case_name"))
        assertTrue("Multiplication 2 * 3 must stay literal", plain.contains("2 * 3"))
        assertTrue("Escaped asterisks should render cleanly", plain.contains("*escaped*"))
        assertTrue(plain.contains("Khan Academy"))

        // Zero raw Markdown markers left around formatted words
        assertFalse(plain.contains("**"))
        assertFalse(plain.contains("__"))
        assertFalse(plain.contains("~~"))
        assertFalse(plain.contains("<u>"))
        assertFalse(plain.contains("</u>"))
        assertFalse(plain.contains("https://www.khanacademy.org"))

        // Verify span styles applied
        assertTrue(inline.spanStyles.any { it.item.fontWeight == FontWeight.Bold })
        assertTrue(inline.spanStyles.any { it.item.fontStyle == FontStyle.Italic })
        assertTrue(inline.spanStyles.any { it.item.textDecoration == TextDecoration.LineThrough })
        assertTrue(inline.spanStyles.any { it.item.textDecoration == TextDecoration.Underline })

        // Safe link allowlist enforcement
        assertEquals("https://example.edu/math", sanitizeHrefUrl("https://example.edu/math"))
        assertEquals("http://example.edu", sanitizeHrefUrl("http://example.edu"))
        assertEquals("mailto:teacher@school.edu", sanitizeHrefUrl("mailto:teacher@school.edu"))
        assertNull(sanitizeHrefUrl("javascript:alert(1)"))
        assertNull(sanitizeHrefUrl("data:text/html,<script>alert(1)</script>"))
        assertNull(sanitizeHrefUrl("vbscript:msgbox(1)"))
        assertNull(sanitizeHrefUrl("file:///etc/passwd"))

        val unsafeLink = buildInlineStyledText(
            text = "Click [safe label](javascript:alert(1)) now.",
            inlineCodeBg = Color.LightGray,
            applyMathFallback = false
        )
        assertEquals("Click safe label now.", unsafeLink.text)
    }

    // ── 4. Smart Lists & Single-Item Bullet Normalization ──────────────────────

    @Test
    fun parsesNestedListsAndNormalizesSingleItemBulletsToParagraphs() {
        val md = """
            - Single lonely bullet should become a normal paragraph.

            - Solids have fixed shape
              - Ice is a solid
              - Iron is a solid
            - Liquids take the shape of their container
            - Gases fill all available space

            1. Measure the base
            2. Measure the height
            3. Multiply and divide by two
        """.trimIndent()

        val blocks = parseMarkdownBlocks(md)

        // First single-item bullet normalized to clean Paragraph
        val firstPara = blocks[0] as MarkdownBlock.Paragraph
        assertEquals("Single lonely bullet should become a normal paragraph.", firstPara.text)

        // Multi-item unordered list with 1-level nesting
        val bulletList = blocks[1] as MarkdownBlock.ListBlock
        assertFalse(bulletList.ordered)
        assertEquals(3, bulletList.items.size)
        assertEquals(2, bulletList.items[0].subItems.size)
        assertEquals("Ice is a solid", bulletList.items[0].subItems[0])

        // Multi-item ordered list
        val orderedList = blocks[2] as MarkdownBlock.ListBlock
        assertTrue(orderedList.ordered)
        assertEquals(3, orderedList.items.size)
        assertEquals("1.", orderedList.items[0].marker)
    }

    // ── 5. Definitions, Worked Examples & Step-by-Step Blocks ──────────────────

    @Test
    fun parsesDefinitionsWorkedExamplesWithMathJaxAndSequentialSteps() {
        val md = """
            **Definition — Osmosis:** The movement of water molecules through a semipermeable membrane.

            **Evaporation**
            Evaporation is the process by which a liquid changes into a gas at its surface.

            **Example 1:** Solve \(2x + 6 = 14\).
            **Solution:**
            \[
            2x = 14 - 6 = 8
            \]
            Divide both sides by 2.
            **Answer:** \(x = 4\)

            **Step 1:** Identify the given values
            Write down \(a = 3\) and \(b = 4\).

            **Step 2:** Apply Pythagoras' theorem
            \[
            c = \sqrt{3^2 + 4^2} = 5
            \]
        """.trimIndent()

        val blocks = parseMarkdownBlocks(md)

        val defs = blocks.filterIsInstance<MarkdownBlock.DefinitionBlock>()
        assertEquals(2, defs.size)
        assertEquals("Osmosis", defs[0].term)
        assertTrue(defs[0].body.contains("water molecules"))
        assertEquals("Evaporation", defs[1].term)
        assertTrue(defs[1].body.contains("liquid changes into a gas"))

        val example = blocks.filterIsInstance<MarkdownBlock.ExampleBlock>().single()
        assertEquals("Example 1", example.title)
        assertTrue(example.sections.any { it.kind == ExampleSectionKind.PROBLEM })
        val solutionSection = example.sections.first { it.kind == ExampleSectionKind.SOLUTION }
        assertTrue(
            "Worked example solution must preserve display MathJax blocks",
            solutionSection.blocks.any { it is MarkdownBlock.MathBlock }
        )
        assertTrue(example.sections.any { it.kind == ExampleSectionKind.ANSWER })

        val steps = blocks.filterIsInstance<MarkdownBlock.StepsBlock>().single()
        assertEquals(2, steps.items.size)
        assertEquals(1, steps.items[0].number)
        assertEquals(2, steps.items[1].number)
        assertTrue(steps.items[1].bodyBlocks.any { it is MarkdownBlock.MathBlock })
    }

    // ── 6. Semantic Callouts & Summary Revision Lists ──────────────────────────

    @Test
    fun parsesAllFourSemanticCalloutsAndSummaryRevisionLists() {
        val md = """
            **Important:** Always check units before calculating speed.

            **Learning Tip:** Use the triangle S = D / T to remember speed formulas.

            **Common Mistake:** Do not confuse mass (kg) with weight (N).

            **Summary:**
            - Speed equals distance divided by time
            - Standard SI unit is m/s
        """.trimIndent()

        val callouts = parseMarkdownBlocks(md).filterIsInstance<MarkdownBlock.CalloutBlock>()
        assertEquals(4, callouts.size)
        assertEquals(CalloutVariant.IMPORTANT, callouts[0].variant)
        assertEquals(CalloutVariant.TIP, callouts[1].variant)
        assertEquals(CalloutVariant.WARNING, callouts[2].variant)
        assertEquals(CalloutVariant.SUMMARY, callouts[3].variant)
        assertEquals(2, callouts[3].listItems.size)
    }

    // ── 7. Structured Tables with Alignments & MathJax ─────────────────────────

    @Test
    fun parsesTableColumnAlignmentsAndPreservesMathCells() {
        val md = """
            | Shape | Formula | Sides |
            | :--- | :---: | ---: |
            | Triangle | \(A = \frac{1}{2}bh\) | 3 |
            | Square | \(A = s^2\) | 4 |
        """.trimIndent()

        val table = parseMarkdownBlocks(md).filterIsInstance<MarkdownBlock.TableBlock>().single()
        assertEquals(listOf("Shape", "Formula", "Sides"), table.headers)
        assertEquals(
            listOf(TableColumnAlign.LEFT, TableColumnAlign.CENTER, TableColumnAlign.RIGHT),
            table.alignments
        )
        assertFalse("3-column educational table should use educational header style", table.isMinimalDataTable)
        assertEquals(2, table.rows.size)
        assertTrue(table.rows[0][1].contains("""\frac{1}{2}bh"""))
    }

    // ── 8. Code Block Syntax Highlighter & Literal LaTeX Protection ────────────

    @Test
    fun codeSyntaxHighlighterHighlightsPythonAndPreservesLatexVerbatim() {
        val pyCode = """
            # Area of a circle
            def area(r):
                return 3.14 * r * r
        """.trimIndent()
        val pyTokens = CodeSyntaxHighlighter.tokenize(pyCode, "py")
        assertEquals(
            "Concatenated tokens must match original code exactly",
            pyCode,
            pyTokens.joinToString("") { it.value }
        )
        assertTrue(pyTokens.any { it.kind == CodeTokenKind.COMMENT })
        assertTrue(pyTokens.any { it.kind == CodeTokenKind.KEYWORD && it.value == "def" })
        assertTrue(pyTokens.any { it.kind == CodeTokenKind.FUNCTION && it.value == "area" })
        assertTrue(pyTokens.any { it.kind == CodeTokenKind.NUMBER && it.value == "3.14" })
        assertEquals("Python", CodeSyntaxHighlighter.formatLanguageLabel("py"))

        val latexCode = """\frac{-b \pm \sqrt{b^2 - 4ac}}{2a}"""
        val latexTokens = CodeSyntaxHighlighter.tokenize(latexCode, "latex")
        assertEquals(1, latexTokens.size)
        assertEquals(CodeTokenKind.PLAIN, latexTokens[0].kind)
        assertEquals(latexCode, latexTokens[0].value)
        assertEquals("LaTeX", CodeSyntaxHighlighter.formatLanguageLabel("tex"))

        // Verify blackboard-bold and matrix fallback formatting parity
        val mathFallback = formatLatexMath("""x \in \mathbb{R}, \begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}""")
        assertTrue(mathFallback.contains("ℝ"))
        assertTrue(mathFallback.contains("1, 2"))
    }

    // ── 9. Urdu / Arabic RTL & Mixed-Language Support ──────────────────────────

    @Test
    fun handlesUrduAndArabicHeadingsListsDefinitionsAndMixedMath() {
        val md = """
            # الجبرا کا تعارف

            **تعریف:** مساوات دو ریاضیاتی جملوں کی برابری کو ظاہر کرتی ہے۔

            - پہلا اصول: دونوں طرف برابر عمل کریں
            - دوسرا اصول: \(x + 5 = 12\) کو حل کریں
        """.trimIndent()

        val blocks = parseMarkdownBlocks(md)
        val heading = blocks.filterIsInstance<MarkdownBlock.Heading>().single()
        assertEquals(DetectedTextDirection.RTL, heading.direction)

        val def = blocks.filterIsInstance<MarkdownBlock.DefinitionBlock>().single()
        assertEquals(DetectedTextDirection.RTL, def.direction)

        val list = blocks.filterIsInstance<MarkdownBlock.ListBlock>().single()
        assertEquals(DetectedTextDirection.RTL, list.direction)
        assertEquals(2, list.items.size)
        assertEquals(DetectedTextDirection.RTL, list.items[1].direction)
    }

    // ── 10. Streaming Safety & Natural Conversational Replies ──────────────────

    @Test
    fun streamingIncompleteMarkdownAndPlainConversationalRepliesStayClean() {
        val streaming = "Working on **important concept and `code snippet"
        val styled = buildInlineStyledText(streaming, Color.LightGray, applyMathFallback = false)
        assertNotNull(styled)
        assertTrue(styled.text.contains("important concept"))

        val greeting = "Hello! Sure, I would love to help you with fractions today. Which question are you working on?"
        val blocks = parseMarkdownBlocks(greeting)
        assertEquals(1, blocks.size)
        assertTrue(
            "Plain conversational replies must remain clean paragraphs, not forced cards",
            blocks[0] is MarkdownBlock.Paragraph
        )
    }
}
