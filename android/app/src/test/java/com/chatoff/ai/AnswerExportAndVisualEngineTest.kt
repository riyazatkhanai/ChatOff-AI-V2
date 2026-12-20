package com.chatoff.ai

import android.app.Application
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.test.core.app.ApplicationProvider
import com.chatoff.ai.ai.LiveVoiceSessionManager
import com.chatoff.ai.ai.PromptCompositionEngine
import com.chatoff.ai.documents.DocxParser
import com.chatoff.ai.domain.model.ChatMessage
import com.chatoff.ai.domain.model.Conversation
import com.chatoff.ai.domain.model.MessageRole
import com.chatoff.ai.domain.model.MessageStatus
import com.chatoff.ai.domain.model.Subject
import com.chatoff.ai.export.AnswerExportComposer
import com.chatoff.ai.export.DocBlock
import com.chatoff.ai.export.DocPageSize
import com.chatoff.ai.export.DocumentExporter
import com.chatoff.ai.export.DocumentMarkdownParser
import com.chatoff.ai.export.DocxGenerator
import com.chatoff.ai.export.ExportFormat
import com.chatoff.ai.export.ExportScope
import com.chatoff.ai.export.PdfGenerator
import com.chatoff.ai.ui.components.MarkdownBlock
import com.chatoff.ai.ui.components.parseMarkdownBlocks
import com.chatoff.ai.visuals.EducationalVisualCanvasRenderer
import com.chatoff.ai.visuals.EducationalVisualParser
import com.chatoff.ai.visuals.EducationalVisualSpec
import com.chatoff.ai.visuals.MathExpressionEvaluator
import com.chatoff.ai.visuals.VisualCategory
import com.chatoff.ai.visuals.VisualParseResult
import com.chatoff.ai.visuals.VisualPayload
import com.chatoff.ai.visuals.VisualThemePalette
import kotlinx.coroutines.test.runTest
import org.junit.After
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
import java.io.File
import java.nio.charset.StandardCharsets
import java.util.zip.ZipFile

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = Application::class)
class AnswerExportAndVisualEngineTest {

    private lateinit var context: Context
    private val tempFiles = mutableListOf<File>()

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
    }

    @After
    fun tearDown() {
        tempFiles.forEach { runCatching { it.delete() } }
    }

    private fun newTempFile(name: String): File =
        File(context.cacheDir, "${System.nanoTime()}_$name").also { tempFiles += it }

    private fun makeMsg(
        id: String,
        role: MessageRole,
        content: String,
        status: MessageStatus = MessageStatus.COMPLETE
    ) = ChatMessage(
        id = id,
        conversationId = "conv-1",
        role = role,
        content = content,
        timestamp = 1700000000000L,
        status = status
    )

    private fun makeConversation(title: String = "User's Secret Question About Gravity") = Conversation(
        id = "conv-1",
        subject = Subject.SCIENCE,
        title = title,
        createdAt = 1700000000000L,
        updatedAt = 1700000001000L,
        lastMessagePreview = "Answer preview"
    )

    // ═══════════════════════════════════════════════════════════════════════════
    // PART A: ANSWER-ONLY EXPORT & SHARING TESTS (1–12)
    // ═══════════════════════════════════════════════════════════════════════════

    @Test
    fun export01_singleAnswerDocxHasCleanXmlPrologAndRoundTripsThroughDocxParser() {
        val answerMsg = makeMsg(
            id = "a1",
            role = MessageRole.ASSISTANT,
            content = """
                # Newton's Second Law of Motion

                **Definition:** Force equals mass multiplied by acceleration.

                $$ F = m \times a $$

                - Mass is measured in kilograms (`kg`).
                - Acceleration is measured in `m/s^2`.
            """.trimIndent()
        )
        val payload = AnswerExportComposer.composeSingleAnswer(answerMsg)
        assertEquals(ExportScope.SINGLE_ANSWER, payload.scope)
        assertEquals("Newton's Second Law of Motion", payload.title)
        assertEquals("", payload.subtitle)

        val structured = DocumentMarkdownParser.parse(payload.title, payload.subtitle, payload.markdown, DocPageSize.A4)
        val outDocx = newTempFile("newton_answer.docx")
        DocxGenerator.generate(structured, outDocx)

        assertTrue(DocxGenerator.validateDocx(outDocx).isValid)
        // Verify Bug A1 fix: word/document.xml MUST start at index 0 with `<?xml` (zero leading whitespace)
        ZipFile(outDocx).use { zip ->
            val docXml = zip.getInputStream(zip.getEntry("word/document.xml"))
                .bufferedReader(StandardCharsets.UTF_8)
                .use { it.readText() }
            assertTrue("word/document.xml must begin cleanly with <?xml", docXml.startsWith("<?xml version=\"1.0\""))
        }

        val parsed = DocxParser.parse(outDocx.readBytes())
        assertTrue(parsed.extractedMarkdown.contains("Newton's Second Law"))
        assertTrue(parsed.extractedMarkdown.contains("Force equals mass"))
    }

    @Test
    fun export02_singleAnswerPdfIsValidAndExcludesUserQuestionAndOtherMessages() {
        val userQuestion = "Hey tutor, please explain photosynthesis quickly for my Monday test!"
        val otherAssistant = "Earlier unrelated answer about Volcanoes."
        val targetAnswer = makeMsg(
            id = "a2",
            role = MessageRole.ASSISTANT,
            content = """
                # Photosynthesis Process

                Plants use **sunlight**, water, and carbon dioxide to produce glucose and oxygen.

                $$ 6CO_2 + 6H_2O \rightarrow C_6H_{12}O_6 + 6O_2 $$
            """.trimIndent()
        )

        val payload = AnswerExportComposer.composeSingleAnswer(targetAnswer)
        assertFalse("Must NOT contain user question", payload.markdown.contains(userQuestion))
        assertFalse("Must NOT contain other assistant messages", payload.markdown.contains(otherAssistant))
        assertFalse("Title must NOT leak user question", payload.title.contains("Monday test"))
        assertEquals("Photosynthesis Process", payload.title)

        val structured = DocumentMarkdownParser.parse(payload.title, payload.subtitle, payload.markdown)
        val outPdf = newTempFile("photosynthesis.pdf")
        PdfGenerator.generate(structured, outPdf)
        assertTrue(PdfGenerator.validatePdf(outPdf).isValid)
    }

    @Test
    fun export03_shareAnswerAsPdfBuildsAndroid10To15CompliantShareIntent() = runTest {
        val exporter = DocumentExporter(context)
        val answer = makeMsg("a3", MessageRole.ASSISTANT, "# Area of a Circle\n\nThe area is \$A = \\pi r^2\$.")
        val payload = AnswerExportComposer.composeSingleAnswer(answer)

        val exported = exporter.exportDocument(
            title = payload.title,
            subtitle = payload.subtitle,
            markdownContent = payload.markdown,
            format = ExportFormat.PDF,
            pageSize = DocPageSize.A4,
            saveToDownloads = false,
            scope = payload.scope
        ).getOrThrow()

        val intent = exporter.buildShareIntent(exported)
        assertEquals(Intent.ACTION_SEND, intent.action)
        assertEquals("application/pdf", intent.type)
        assertEquals(exported.shareUri, intent.getParcelableExtra(Intent.EXTRA_STREAM))
        assertNotNull("ClipData must be attached for Android 10-15 chooser permission grant", intent.clipData)
        assertTrue((intent.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0)
        assertEquals(ExportScope.SINGLE_ANSWER, exported.scope)
    }

    @Test
    fun export04_singleAnswerRejectsUserMessageRole() {
        val userMsg = makeMsg("u1", MessageRole.USER, "What is gravity?")
        var threw = false
        try {
            AnswerExportComposer.composeSingleAnswer(userMsg)
        } catch (_: IllegalArgumentException) {
            threw = true
        }
        assertTrue("Answer-only export must reject USER role messages", threw)
    }

    @Test
    fun export05_multiAnswerSelectionExportsOnlySelectedAssistantMessages() {
        val u1 = makeMsg("u1", MessageRole.USER, "Explain Fractions")
        val a1 = makeMsg("a1", MessageRole.ASSISTANT, "# Fractions\nA fraction represents part of a whole.")
        val u2 = makeMsg("u2", MessageRole.USER, "Now explain Decimals")
        val a2 = makeMsg("a2", MessageRole.ASSISTANT, "# Decimals\nDecimals use base-10 place values.")

        val payload = AnswerExportComposer.composeSelectedAnswers(listOf(u1, a1, u2, a2))
        assertEquals(ExportScope.SELECTED_ANSWERS, payload.scope)
        assertEquals(2, payload.includedMessageCount)
        assertTrue(payload.markdown.contains("Fractions"))
        assertTrue(payload.markdown.contains("Decimals"))
        assertFalse(payload.markdown.contains("Explain Fractions"))
        assertFalse(payload.markdown.contains("Now explain Decimals"))
    }

    @Test
    fun export06_selectedEducationalTopicExportsOnlyChosenSection() {
        val multiTopicAnswer = makeMsg(
            id = "a6",
            role = MessageRole.ASSISTANT,
            content = """
                ## Speed and Velocity
                Speed is distance per unit time.

                ## Acceleration
                Acceleration is the rate of change of velocity.

                ## Momentum
                Momentum equals mass times velocity.
            """.trimIndent()
        )
        val topics = AnswerExportComposer.extractTopics(multiTopicAnswer.content)
        assertEquals(3, topics.size)
        assertEquals("Acceleration", topics[1].heading)

        val topicPayload = AnswerExportComposer.composeSelectedTopic(multiTopicAnswer, topics[1])
        assertEquals(ExportScope.SELECTED_TOPIC, topicPayload.scope)
        assertEquals("Acceleration", topicPayload.title)
        assertTrue(topicPayload.markdown.contains("rate of change of velocity"))
        assertFalse(topicPayload.markdown.contains("distance per unit time"))
        assertFalse(topicPayload.markdown.contains("mass times velocity"))
    }

    @Test
    fun export07_longMultiPageEducationalAnswerExportsToDocxAndPdf() {
        val longContent = buildString {
            appendLine("# Complete Chapter Study Guide")
            repeat(22) { idx ->
                appendLine("## Topic ${idx + 1}: Concept Review")
                appendLine("This detailed explanation covers key ideas, worked calculations, and classroom takeaways for section ${idx + 1}. ".repeat(5))
                appendLine()
            }
        }
        val structured = DocumentMarkdownParser.parse("Complete Chapter Study Guide", "", longContent, DocPageSize.A4)
        val docx = DocxGenerator.generate(structured, newTempFile("long_guide.docx"))
        val pdf = PdfGenerator.generate(structured, newTempFile("long_guide.pdf"))

        assertTrue(DocxGenerator.validateDocx(docx).isValid)
        assertTrue(PdfGenerator.validatePdf(pdf).isValid)
        assertTrue(pdf.length() > 1500L)
    }

    @Test
    fun export08_urduRtlAndMixedEnglishUrduExportCleanlyToDocxAndPdf() {
        val bilingual = """
            # شمسی نظام (Solar System)

            سورج ہمارے شمسی نظام کا مرکز ہے اور تمام سیارے اس کے گرد گردش کرتے ہیں۔

            ## اہم نکات
            - زمین سورج سے تیسرا سیارہ ہے۔
            - **Gravity** keeps every planet in orbit.
        """.trimIndent()
        val structured = DocumentMarkdownParser.parse("شمسی نظام", "", bilingual, DocPageSize.A4)
        val docx = DocxGenerator.generate(structured, newTempFile("urdu_mixed.docx"))
        val pdf = PdfGenerator.generate(structured, newTempFile("urdu_mixed.pdf"))

        assertTrue(DocxGenerator.validateDocx(docx).isValid)
        assertTrue(PdfGenerator.validatePdf(pdf).isValid)
        ZipFile(docx).use { zip ->
            val xml = zip.getInputStream(zip.getEntry("word/document.xml"))
                .bufferedReader(StandardCharsets.UTF_8).use { it.readText() }
            assertTrue("Urdu RTL paragraphs must include <w:bidi/>", xml.contains("<w:bidi/>"))
            assertTrue("Urdu RTL runs must include <w:rtl/>", xml.contains("<w:rtl/>"))
        }
    }

    @Test
    fun export09_richAnswerWithEquationsTablesCalloutsCodeAndVisualExportsWithoutRawJson() {
        val richMarkdown = """
            # Linear Equations & Graphs

            **Important:** A linear equation forms a straight line on the Cartesian plane.

            \[ y = 2x + 1 \]

            | x | y |
            | :---: | ---: |
            | 0 | 1 |
            | 2 | 5 |

            ```chatoff-visual
            {"type":"function_graph","title":"Graph of y = 2x + 1","caption":"Slope m = 2, y-intercept = 1","xMin":-5,"xMax":5,"yMin":-5,"yMax":10,"functions":[{"expression":"2*x+1","label":"y = 2x + 1"}]}
            ```

            ```python
            for x in range(3):
                print(x, 2 * x + 1)
            ```
        """.trimIndent()

        val structured = DocumentMarkdownParser.parse("Linear Equations & Graphs", "", richMarkdown)
        assertTrue("Visual block must be parsed as DocBlock.Visual", structured.blocks.any { it is DocBlock.Visual })
        assertTrue("Display \\[...\\] math must be parsed", structured.blocks.any { it is DocBlock.MathBlock })
        assertTrue("Callout must be parsed", structured.blocks.any { it is DocBlock.Callout })

        val docx = DocxGenerator.generate(structured, newTempFile("rich_visual.docx"))
        val pdf = PdfGenerator.generate(structured, newTempFile("rich_visual.pdf"))

        assertTrue(DocxGenerator.validateDocx(docx).isValid)
        assertTrue(PdfGenerator.validatePdf(pdf).isValid)
        val parsed = DocxParser.parse(docx.readBytes())
        assertFalse("Raw visual JSON must NEVER leak into exported Word text", parsed.extractedMarkdown.contains("\"function_graph\""))
        assertTrue("Figure title must be preserved in Word document", parsed.extractedMarkdown.contains("Graph of y = 2x + 1"))
    }

    @Test
    fun export10_emptyAnswerAndFilenameSanitizationAreHandledSafely() = runTest {
        val exporter = DocumentExporter(context)
        val emptyResult = exporter.exportDocument(
            title = "Blank",
            subtitle = "",
            markdownContent = "   \n  ",
            format = ExportFormat.PDF,
            saveToDownloads = false
        )
        assertTrue("Blank content must return failure Result", emptyResult.isFailure)

        val safeDocx = AnswerExportComposer.buildSuggestedFileName("../Physics: Force & Motion?...", ExportFormat.DOCX)
        assertTrue(safeDocx.endsWith(".docx"))
        assertFalse(safeDocx.contains(".."))
        assertFalse(safeDocx.contains("/"))
        assertFalse(safeDocx.contains(":"))

        val safePdf = AnswerExportComposer.buildSuggestedFileName("   ", ExportFormat.PDF)
        assertEquals("CHATOFF_AI_Notes.pdf", safePdf)
    }

    @Test
    fun export11_fullConversationExportRemainsStrictlySeparate() {
        val conv = makeConversation("Physics Help")
        val msgs = listOf(
            makeMsg("u1", MessageRole.USER, "Define inertia."),
            makeMsg("a1", MessageRole.ASSISTANT, "Inertia is an object's resistance to changes in motion.")
        )
        val fullPayload = AnswerExportComposer.composeFullConversation(conv, msgs)
        assertEquals(ExportScope.FULL_CONVERSATION, fullPayload.scope)
        assertTrue(fullPayload.subtitle.contains("Includes Questions"))
        assertTrue(fullPayload.markdown.contains("## Student"))
        assertTrue(fullPayload.markdown.contains("Define inertia."))
        assertTrue(fullPayload.markdown.contains("resistance to changes in motion"))
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // PART B: INLINE EDUCATIONAL VISUAL LEARNING ENGINE TESTS (1–20)
    // ═══════════════════════════════════════════════════════════════════════════

    private fun assertParsesAndDraws(json: String, expectedCategory: VisualCategory): EducationalVisualSpec {
        val result = EducationalVisualParser.parse(json)
        assertTrue("Expected Valid for visual JSON but got $result", result is VisualParseResult.Valid)
        val spec = (result as VisualParseResult.Valid).spec
        assertEquals(expectedCategory, spec.category)

        // Render onto real Android Canvas in both Light and Dark palettes and multiple font scales
        for (palette in listOf(VisualThemePalette.Light, VisualThemePalette.Dark)) {
            for (scale in listOf(0.85f, 1.0f, 1.25f)) {
                val bmp = Bitmap.createBitmap(640, 400, Bitmap.Config.ARGB_8888)
                val canvas = Canvas(bmp)
                EducationalVisualCanvasRenderer.draw(canvas, spec, 640f, 400f, palette, scale)
                bmp.recycle()
            }
        }
        return spec
    }

    @Test
    fun visual01_linearEquationGraphParsesAndDraws() {
        val spec = assertParsesAndDraws(
            """{"visualType":"linear_graph","title":"Linear Graph","data":{"xMin":-5,"xMax":5,"yMin":-5,"yMax":10,"functions":[{"expression":"2*x+1","label":"y = 2x + 1"}],"points":[{"x":0,"y":1,"label":"(0,1)"}]}}""",
            VisualCategory.MATH_GRAPH
        )
        assertTrue(spec.structuredData is VisualPayload.FunctionGraphPayload)
    }

    @Test
    fun visual02_quadraticParabolaParsesAndEvaluatesAccurately() {
        assertParsesAndDraws(
            """{"visualType":"quadratic_graph","title":"Parabola","data":{"xMin":-2,"xMax":6,"yMin":-3,"yMax":10,"functions":[{"expression":"x^2 - 4*x + 3","label":"y = x² - 4x + 3"}]}}""",
            VisualCategory.MATH_GRAPH
        )
        assertEquals(0.0, MathExpressionEvaluator.evaluate("x^2 - 4*x + 3", 1.0)!!, 1e-6)
        assertEquals(-1.0, MathExpressionEvaluator.evaluate("x^2 - 4*x + 3", 2.0)!!, 1e-6)
        assertEquals(0.0, MathExpressionEvaluator.evaluate("x^2 - 4*x + 3", 3.0)!!, 1e-6)
    }

    @Test
    fun visual03_barAndHistogramAndLineChartsParseAndDraw() {
        assertParsesAndDraws(
            """{"visualType":"bar_chart","title":"Student Marks","data":{"xLabel":"Subject","yLabel":"Score","items":[{"label":"Math","value":92},{"label":"Science","value":88},{"label":"English","value":84}]}}""",
            VisualCategory.MATH_GRAPH
        )
        assertParsesAndDraws(
            """{"visualType":"line_chart","title":"Temperature","data":{"xLabel":"Day","yLabel":"Temp","series":[{"name":"Week 1","points":[{"x":1,"y":24},{"x":2,"y":27},{"x":3,"y":25}]}]}}""",
            VisualCategory.MATH_GRAPH
        )
    }

    @Test
    fun visual04_pieChartAndNumberLineParseAndDraw() {
        assertParsesAndDraws(
            """{"visualType":"pie_chart","title":"Atmosphere Gases","data":{"slices":[{"label":"Nitrogen","value":78},{"label":"Oxygen","value":21},{"label":"Other","value":1}]}}""",
            VisualCategory.MATH_GRAPH
        )
        assertParsesAndDraws(
            """{"visualType":"number_line","title":"Inequality x >= 1","data":{"min":-4,"max":6,"step":1,"markers":[{"value":1,"label":"1","filled":true}],"intervals":[{"start":1,"end":6,"startInclusive":true,"endInclusive":false}]}}""",
            VisualCategory.MATH_GRAPH
        )
    }

    @Test
    fun visual05_geometryRightTriangleAndPythagorasParseAndDraw() {
        assertParsesAndDraws(
            """{"visualType":"right_triangle","title":"Right Triangle ABC","data":{"sideA":3,"sideB":4,"sideC":5,"unit":"cm","vertexLabels":["A","B","C"]}}""",
            VisualCategory.GEOMETRY
        )
        assertParsesAndDraws(
            """{"visualType":"pythagoras_theorem","title":"Pythagoras Theorem","data":{"sideA":3,"sideB":4,"sideC":5,"showAreaSquares":true}}""",
            VisualCategory.GEOMETRY
        )
    }

    @Test
    fun visual06_geometryCirclePolygonLinesAnglesCoordinateAnd3DParseAndDraw() {
        assertParsesAndDraws(
            """{"visualType":"circle","title":"Circle Anatomy","data":{"radius":5,"unit":"cm"}}""",
            VisualCategory.GEOMETRY
        )
        assertParsesAndDraws(
            """{"visualType":"parallelogram","title":"Parallelogram","data":{"width":8,"height":5,"unit":"cm"}}""",
            VisualCategory.GEOMETRY
        )
        assertParsesAndDraws(
            """{"visualType":"parallel_transversal","title":"Alternate Angles","data":{"angleDegrees":65}}""",
            VisualCategory.GEOMETRY
        )
        assertParsesAndDraws(
            """{"visualType":"coordinate_geometry","title":"Distance Formula","data":{"points":[{"name":"A","x":1,"y":2},{"name":"B","x":5,"y":5}],"segments":[{"from":"A","to":"B","label":"d = 5"}]}}""",
            VisualCategory.GEOMETRY
        )
        assertParsesAndDraws(
            """{"visualType":"cylinder","title":"Right Cylinder","data":{"radius":3,"height":8,"unit":"cm"}}""",
            VisualCategory.GEOMETRY
        )
    }

    @Test
    fun visual07_physicsChemistryBiologyDiagramsParseAndDrawOffline() {
        assertParsesAndDraws(
            """{"visualType":"electric_circuit","title":"Simple DC Circuit"}""",
            VisualCategory.SCIENCE_DIAGRAM
        )
        assertParsesAndDraws(
            """{"visualType":"atomic_structure","title":"Carbon Atom"}""",
            VisualCategory.SCIENCE_DIAGRAM
        )
        assertParsesAndDraws(
            """{"visualType":"plant_cell","title":"Plant Cell Structure"}""",
            VisualCategory.SCIENCE_DIAGRAM
        )
        assertParsesAndDraws(
            """{"visualType":"human_heart","title":"Human Heart Chambers"}""",
            VisualCategory.SCIENCE_DIAGRAM
        )
    }

    @Test
    fun visual08_educationalIllustrationsFlowchartTimelineCycleParseAndDraw() {
        assertParsesAndDraws(
            """{"visualType":"flowchart","title":"Scientific Method","data":{"nodes":[{"id":"1","label":"Observe","shape":"start_end"},{"id":"2","label":"Hypothesize"},{"id":"3","label":"Experiment"},{"id":"4","label":"Conclude","shape":"start_end"}],"edges":[{"from":"1","to":"2"},{"from":"2","to":"3"},{"from":"3","to":"4"}]}}""",
            VisualCategory.ILLUSTRATION
        )
        assertParsesAndDraws(
            """{"visualType":"cycle_diagram","title":"Water Cycle","data":{"steps":[{"stepTitle":"Evaporation"},{"stepTitle":"Condensation"},{"stepTitle":"Precipitation"},{"stepTitle":"Collection"}]}}""",
            VisualCategory.ILLUSTRATION
        )
    }

    @Test
    fun visual09_mixedTextMathJaxAndInlineVisualPreserveExactSequence() {
        val markdown = """
            ## Quadratic Function

            Consider the equation below:

            $$ y = x^2 - 4 $$

            ```chatoff-visual
            {"visualType":"quadratic_graph","title":"Parabola y = x² - 4","data":{"xMin":-4,"xMax":4,"yMin":-5,"yMax":10,"functions":[{"expression":"x^2-4","label":"y = x² - 4"}]}}
            ```

            Notice that the parabola crosses the x-axis at -2 and +2.
        """.trimIndent()

        val blocks = parseMarkdownBlocks(markdown)
        val types = blocks.map { it::class.simpleName }
        assertEquals(
            listOf("Heading", "Paragraph", "MathBlock", "VisualBlock", "Paragraph"),
            types
        )
    }

    @Test
    fun visual10_streamingVisualHidesRawJsonAndInvalidJsonShowsGracefulFallback() {
        val streamingMarkdown = """
            Here is the graph:

            ```chatoff-visual
            {"type":"function_graph","title":"Graph of y = 3x + 2","functions":[{"exp
        """.trimIndent()

        val streamingBlocks = parseMarkdownBlocks(streamingMarkdown)
        val placeholder = streamingBlocks.filterIsInstance<MarkdownBlock.StreamingVisualPlaceholder>().firstOrNull()
        assertNotNull("Unclosed visual fence during streaming must render StreamingVisualPlaceholder", placeholder)
        assertEquals("Graph of y = 3x + 2", placeholder?.titleHint)
        assertTrue(
            "No CodeBlock with raw JSON should be emitted for visual fence",
            streamingBlocks.none { it is MarkdownBlock.CodeBlock }
        )

        val invalidMarkdown = """
            ```chatoff-visual
            {invalid json!!!}
            ```
        """.trimIndent()
        val invalidBlocks = parseMarkdownBlocks(invalidMarkdown)
        assertTrue(
            "Malformed closed visual fence must emit InvalidVisualFallback",
            invalidBlocks.any { it is MarkdownBlock.InvalidVisualFallback }
        )
    }

    @Test
    fun visual11_offlineMathExpressionEvaluatorAndPalettesAreSafe() {
        assertEquals(11.0, MathExpressionEvaluator.evaluate("2*x + 3", 4.0)!!, 1e-6)
        assertEquals(0.0, MathExpressionEvaluator.evaluate("sin(0)", 0.0)!!, 1e-6)
        assertEquals(3.0, MathExpressionEvaluator.evaluate("sqrt(9)", 0.0)!!, 1e-6)
        assertEquals(5.0, MathExpressionEvaluator.evaluate("abs(-5)", 0.0)!!, 1e-6)
        assertNull("Division by zero must return null safely", MathExpressionEvaluator.evaluate("1/x", 0.0))
        assertNull("Unsafe or invalid input must return null safely", MathExpressionEvaluator.evaluate("eval(1+1)", 0.0))

        assertNotEquals(VisualThemePalette.Light.background, VisualThemePalette.Dark.background)
        assertNotEquals(VisualThemePalette.Light.textPrimary, VisualThemePalette.Dark.textPrimary)
    }

    @Test
    fun visual12_promptCompositionPreservesAll7SubjectPromptsAndOmitsVisualsInLiveVoice() {
        for (subject in Subject.entries) {
            val chatPrompt = PromptCompositionEngine.buildSystemInstruction(subject = subject)
            assertTrue(
                "Original teacher prompt for ${subject.name} must remain verbatim",
                chatPrompt.contains(subject.systemPrompt.trim())
            )
            assertTrue(
                "Chat prompt should include inline visual guidance",
                chatPrompt.contains("INLINE EDUCATIONAL VISUALS PROTOCOL")
            )
        }

        val voicePrompt = LiveVoiceSessionManager.buildVoiceSystemInstruction(Subject.MATHEMATICS)
        assertTrue(voicePrompt.contains(Subject.MATHEMATICS.systemPrompt.trim()))
        assertFalse(
            "Live Voice prompt must NOT instruct Gemini to output visual JSON fences",
            voicePrompt.contains("```chatoff-visual")
        )
    }
}
