package com.chatoff.ai

import com.chatoff.ai.ai.PromptCompositionEngine
import com.chatoff.ai.brand.ChatoffBranding
import com.chatoff.ai.brand.ChatoffErrorCategory
import com.chatoff.ai.brand.ChatoffErrorMapper
import com.chatoff.ai.domain.model.Subject
import com.chatoff.ai.export.DocBlock
import com.chatoff.ai.export.DocumentMarkdownParser
import com.chatoff.ai.ui.components.MarkdownBlock
import com.chatoff.ai.ui.components.parseMarkdownBlocks
import com.chatoff.ai.visuals.AiResponseVisualSanitizer
import com.chatoff.ai.visuals.VisualPayload
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException

/**
 * Android unit test suite verifying:
 * - Complete CHATOFF AI brand identity & developer credit
 * - Official introduction & multilingual identity rules without breaking Subject.systemPrompt
 * - Centralized CHATOFF AI error mapping & secret redaction
 * - Inline graph generation & elimination of leaked dalle.text2im / action_input tool JSON
 */
class BrandIdentityAndVisualRemediationTest {

    @Test
    fun officialBrandIdentityAndIntroductionConstantsMatchSpecification() {
        assertEquals("CHATOFF AI", ChatoffBranding.APP_NAME)
        assertEquals("Your Personal AI Education Assistant.", ChatoffBranding.TAGLINE)
        assertEquals("Riyazat Khan Shaukat Khan", ChatoffBranding.DEVELOPER_NAME)
        assertEquals("Full Stack Developer", ChatoffBranding.DEVELOPER_DESIGNATION)
        assertEquals("Developed by Riyazat Khan Shaukat Khan", ChatoffBranding.DEVELOPER_CREDIT)

        assertTrue(ChatoffBranding.OFFICIAL_ENGLISH_INTRODUCTION.contains("Hello! I am CHATOFF AI"))
        assertTrue(ChatoffBranding.OFFICIAL_ENGLISH_INTRODUCTION.contains("Riyazat Khan Shaukat Khan, a Full Stack Developer"))
        assertTrue(ChatoffBranding.OFFICIAL_ENGLISH_INTRODUCTION.contains("Google Gemini technology"))
        assertTrue(ChatoffBranding.ARE_YOU_GEMINI_RESPONSE.startsWith("No. I am CHATOFF AI"))
        assertTrue(ChatoffBranding.WHO_CREATED_YOU_RESPONSE.contains("Riyazat Khan Shaukat Khan"))
    }

    @Test
    fun promptCompositionPreservesAllSevenSubjectsAndLayersIdentityAndVisualRules() {
        for (subject in Subject.entries) {
            val composed = PromptCompositionEngine.buildSystemInstruction(subject = subject)
            assertTrue(composed.startsWith(subject.systemPrompt))
            assertTrue(composed.contains("CHATOFF AI BRAND IDENTITY & RESPONSE CONSISTENCY PROTOCOL:"))
            assertTrue(composed.contains("Riyazat Khan Shaukat Khan"))
            assertTrue(composed.contains("Hindi"))
            assertTrue(composed.contains("Urdu"))
            assertTrue(composed.contains("Roman Urdu"))
            assertTrue(composed.contains("NEVER output external tool-call JSON such as `dalle.text2im`"))
        }
    }

    @Test
    fun errorMapperProducesBrandedStudentSafeMessagesAndRedactsSecrets() {
        val offline = ChatoffErrorMapper.mapThrowable(IOException("Unable to resolve host"))
        assertEquals(ChatoffErrorCategory.NETWORK_UNAVAILABLE, offline.category)
        assertEquals(ChatoffErrorMapper.NETWORK_UNAVAILABLE, offline.userMessage)

        val busy = ChatoffErrorMapper.mapStatusAndMessage(503, "503 UNAVAILABLE: Google Gemini busy")
        assertEquals(ChatoffErrorCategory.SERVICE_BUSY, busy.category)
        assertEquals(ChatoffErrorMapper.SERVICE_BUSY, busy.userMessage)
        assertFalse(busy.userMessage.contains("Gemini", ignoreCase = true))

        val quota = ChatoffErrorMapper.mapStatusAndMessage(
            429,
            "RESOURCE_EXHAUSTED for AIzaSySecretKey1234567890abcdef"
        )
        assertEquals(ChatoffErrorCategory.QUOTA_REACHED, quota.category)
        assertEquals(ChatoffErrorMapper.QUOTA_REACHED, quota.userMessage)
        assertFalse(quota.userMessage.contains("AIza"))
        assertFalse(quota.developerDetail.contains("AIzaSySecretKey1234567890abcdef"))
    }

    @Test
    fun leakedDalleToolCallAndFakePlaceholderConvertToInlineBarGraphForExactTestData() {
        val leakedResponse = """
            {
              "action": "dalle.text2im",
              "action_input": "{\"prompt\": \"Bar graph with A = 20, B = 35, C = 25, D = 40, E = 30\"}"
            }

            The graph is generated above.

            Category D has the highest value (40).
        """.trimIndent()

        val sanitized = AiResponseVisualSanitizer.sanitize(leakedResponse, isStreaming = false)
        assertFalse(sanitized.contains("dalle.text2im"))
        assertFalse(sanitized.contains("action_input"))
        assertFalse(sanitized.contains("The graph is generated above."))
        assertTrue(sanitized.contains("```chatoff-visual"))

        val blocks = parseMarkdownBlocks(leakedResponse, isStreaming = false)
        val visual = blocks.filterIsInstance<MarkdownBlock.VisualBlock>().firstOrNull()
        assertTrue("Expected inline VisualBlock after sanitization", visual != null)
        val payload = visual!!.spec.structuredData as VisualPayload.BarChartPayload
        assertEquals(5, payload.items.size)
        assertEquals("A", payload.items[0].label)
        assertEquals(20.0, payload.items[0].value, 0.001)
        assertEquals("D", payload.items[3].label)
        assertEquals(40.0, payload.items[3].value, 0.001)

        // Document export parser also embeds the recovered Visual without leaking raw JSON
        val doc = DocumentMarkdownParser.parse(
            title = "Bar Graph",
            subtitle = "Math",
            markdown = leakedResponse
        )
        assertTrue(doc.blocks.any { it is DocBlock.Visual })
    }

    @Test
    fun streamingPartialToolCallEmitsPlaceholderInsteadOfRawJson() {
        val partial = "Here is your graph:\n\n{\"action\":\"dalle.text2im\",\"action_input\":\"{\\\"prompt\\\":\\\"A=20"
        val blocks = parseMarkdownBlocks(partial, isStreaming = true)
        assertTrue(blocks.any { it is MarkdownBlock.StreamingVisualPlaceholder })
        val allText = blocks.filterIsInstance<MarkdownBlock.Paragraph>().joinToString("\n") { it.text }
        assertFalse(allText.contains("dalle.text2im"))
        assertFalse(allText.contains("action_input"))
    }
}
