package com.chatoff.ai

import com.chatoff.ai.ai.AppCheckProviderInstaller
import com.chatoff.ai.ai.FirebaseAiLogicClient
import com.chatoff.ai.domain.model.ChatMessage
import com.chatoff.ai.domain.model.MessageRole
import com.chatoff.ai.domain.model.MessageStatus
import com.chatoff.ai.domain.model.Subject
import com.google.firebase.ai.type.TextPart
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.net.SocketTimeoutException
import java.net.UnknownHostException

class FirebaseAiLogicClientTest {

    @Test
    fun allSevenApprovedModesHaveIsolatedNonBlankSystemPrompts() {
        val entries = Subject.entries
        assertEquals(7, entries.size)
        val expectedIds = listOf(
            "start_new_chat",
            "mathematics",
            "science",
            "english",
            "general_knowledge",
            "article_blog_writing",
            "computer_basics"
        )
        assertEquals(expectedIds, entries.map { it.id })
        entries.forEach { subject ->
            assertTrue("Missing system prompt for ${subject.id}", subject.systemPrompt.isNotBlank())
        }
        assertEquals(6, Subject.educationalSubjects.size)
        assertTrue(Subject.START_NEW_CHAT.isGeneralAssistant)
    }

    @Test
    fun buildHistoryContentsMapsRolesFiltersIncompleteAndCapsAtLimit() {
        val messages = mutableListOf<ChatMessage>()
        for (i in 1..30) {
            messages += ChatMessage(
                id = "m-$i",
                conversationId = "c-1",
                role = if (i % 2 == 1) MessageRole.USER else MessageRole.ASSISTANT,
                content = "Message $i",
                timestamp = i.toLong(),
                status = MessageStatus.COMPLETE
            )
        }
        messages += ChatMessage(
            id = "m-err",
            conversationId = "c-1",
            role = MessageRole.ASSISTANT,
            content = "Failed reply",
            timestamp = 31L,
            status = MessageStatus.ERROR
        )
        messages += ChatMessage(
            id = "m-blank",
            conversationId = "c-1",
            role = MessageRole.USER,
            content = "   ",
            timestamp = 32L,
            status = MessageStatus.COMPLETE
        )

        val history = FirebaseAiLogicClient.buildHistoryContents(messages)
        assertEquals(FirebaseAiLogicClient.MAX_CONTEXT_MESSAGES, history.size)
        assertEquals("user", history.first().role)
        assertEquals("Message 7", (history.first().parts.first() as TextPart).text)
        assertEquals("model", history.last().role)
        assertEquals("Message 30", (history.last().parts.first() as TextPart).text)
    }

    @Test
    fun errorMappingClassifiesAppCheckModelQuotaAndNetworkFailures() {
        val appCheckErr = FirebaseAiLogicClient.mapFirebaseAiMessage(
            "Request failed due to invalid App Check token"
        )
        assertEquals(403, appCheckErr.statusCode)
        assertTrue(appCheckErr.message.contains("App Check", ignoreCase = true))

        val modelErr = FirebaseAiLogicClient.mapFirebaseAiMessage(
            "models/gemini-3.1-flash-lite is not found for API version v1beta",
            modelId = "gemini-3.1-flash-lite"
        )
        assertEquals(404, modelErr.statusCode)
        assertTrue(modelErr.message.contains("gemini-3.1-flash-lite"))

        val quotaErr = FirebaseAiLogicClient.mapFirebaseAiMessage("RESOURCE_EXHAUSTED: 429 quota")
        assertEquals(429, quotaErr.statusCode)
        assertTrue(quotaErr.message.contains("usage limit", ignoreCase = true))

        val offlineErr = FirebaseAiLogicClient.mapThrowableToServiceException(
            UnknownHostException("firebasevertexai.googleapis.com")
        )
        assertEquals(0, offlineErr.statusCode)
        assertTrue(offlineErr.message.contains("internet", ignoreCase = true))

        val timeoutErr = FirebaseAiLogicClient.mapThrowableToServiceException(
            SocketTimeoutException("timed out")
        )
        assertEquals(504, timeoutErr.statusCode)
        assertTrue(timeoutErr.message.contains("timed out", ignoreCase = true))
    }

    @Test
    fun buildConfigPreservesModelAndAppCheckDebugModeWithZeroEmbeddedApiKeys() {
        assertEquals("com.chatoff.ai", BuildConfig.APPLICATION_ID)
        assertEquals("gemini-3.1-flash-lite", BuildConfig.GEMINI_MODEL_NAME)
        assertEquals("DEBUG", BuildConfig.APP_CHECK_PROVIDER)
        assertTrue(AppCheckProviderInstaller.MODE_LABEL.contains("Debug", ignoreCase = true))

        val uuidPattern = Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")

        // Verify no BuildConfig String field contains an embedded Gemini API key, AI Studio token, or hardcoded App Check debug secret
        BuildConfig::class.java.declaredFields.forEach { field ->
            if (field.type == String::class.java) {
                val value = runCatching { field.get(null) as? String }.getOrNull().orEmpty()
                assertFalse("Unexpected AIza key in BuildConfig.${field.name}", value.startsWith("AIza"))
                assertFalse("Unexpected AQ. token in BuildConfig.${field.name}", value.startsWith("AQ."))
                assertFalse("Unexpected hardcoded UUID secret in BuildConfig.${field.name}", uuidPattern.matches(value))
                assertFalse(
                    "Unexpected debug token field BuildConfig.${field.name}",
                    field.name.contains("DEBUG_TOKEN", ignoreCase = true)
                )
            }
        }
    }

    @Test
    fun debugBuildExclusivelyLinksDebugAppCheckProviderWithoutPlayIntegrity() {
        val debugFactoryClass = Class.forName(
            "com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory"
        )
        assertEquals("DebugAppCheckProviderFactory", debugFactoryClass.simpleName)

        val playIntegrityPresent = runCatching {
            Class.forName(
                "com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory"
            )
            true
        }.getOrDefault(false)

        assertFalse(
            "PlayIntegrityAppCheckProviderFactory must not be linked into DEBUG builds",
            playIntegrityPresent
        )
    }
}
