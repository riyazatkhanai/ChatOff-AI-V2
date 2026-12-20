package com.chatoff.ai

import com.chatoff.ai.domain.model.Subject
import com.chatoff.ai.ui.screens.HomeScreenBranding
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SubjectIsolationAndPromptTest {

    @Test
    fun exactlySevenHomeOptionsExistWithStartNewChatFirstAndSixLearningSubjects() {
        val names = Subject.homeOptions.map { it.displayName }
        assertEquals(
            listOf(
                "Start New Chat",
                "Mathematics",
                "Science",
                "English",
                "General Knowledge",
                "Article / Blog Writing",
                "Computer Basics"
            ),
            names
        )
        assertEquals(7, Subject.entries.size)
        assertEquals(Subject.START_NEW_CHAT, Subject.homeOptions.first())
        assertTrue(Subject.START_NEW_CHAT.isGeneralAssistant)
        assertEquals(6, Subject.educationalSubjects.size)
        assertEquals(
            listOf(
                "Mathematics",
                "Science",
                "English",
                "General Knowledge",
                "Article / Blog Writing",
                "Computer Basics"
            ),
            Subject.educationalSubjects.map { it.displayName }
        )
    }

    @Test
    fun everyChatOptionHasDistinctNonEmptySystemPromptWelcomeAndPlaceholder() {
        val prompts = Subject.entries.map { it.systemPrompt }.toSet()
        assertEquals(7, prompts.size)
        Subject.entries.forEach { subject ->
            assertTrue("${subject.name} prompt blank", subject.systemPrompt.length > 60)
            assertTrue("${subject.name} welcome blank", subject.welcomeMessage.isNotBlank())
            assertTrue("${subject.name} example blank", subject.exampleQuestion.isNotBlank())
            assertTrue("${subject.name} placeholder blank", subject.composerPlaceholder.isNotBlank())
        }
        assertNotEquals(Subject.MATHEMATICS.systemPrompt, Subject.SCIENCE.systemPrompt)
        assertNotEquals(Subject.MATHEMATICS.systemPrompt, Subject.START_NEW_CHAT.systemPrompt)
        assertNotEquals(Subject.ENGLISH.systemPrompt, Subject.GENERAL_KNOWLEDGE.systemPrompt)
    }

    @Test
    fun startNewChatPreservesGeneralPurposePromptWelcomeAndPlaceholder() {
        assertEquals("Start New Chat", Subject.START_NEW_CHAT.displayName)
        assertEquals(
            "Hello! I'm CHATOFF AI. Ask me anything. How can I help you today?",
            Subject.START_NEW_CHAT.welcomeMessage
        )
        assertEquals("Ask anything...", Subject.START_NEW_CHAT.composerPlaceholder)
        assertFalse(Subject.START_NEW_CHAT.systemPrompt.contains("Act as an expert Mathematics teacher"))
        assertFalse(Subject.START_NEW_CHAT.systemPrompt.contains("Act as an experienced Science teacher"))
        assertTrue(Subject.START_NEW_CHAT.systemPrompt.contains("general-purpose AI assistant powered by Google Gemini"))
        assertTrue(Subject.START_NEW_CHAT.systemPrompt.contains("Do not restrict the conversation to any particular school subject"))
    }

    @Test
    fun englishSubjectCombinesGrammarAndSpokenEnglishPractice() {
        val prompt = Subject.ENGLISH.systemPrompt.lowercase()
        assertEquals("English", Subject.ENGLISH.displayName)
        assertTrue(prompt.contains("grammar"))
        assertTrue(prompt.contains("spoken english"))
        assertTrue(prompt.contains("conversation"))
        assertTrue(prompt.contains("pronunciation"))
        assertTrue(prompt.contains("exercises"))
    }

    @Test
    fun generalKnowledgeSubjectHasDistinctChildFriendlyEducationalPrompt() {
        val prompt = Subject.GENERAL_KNOWLEDGE.systemPrompt.lowercase()
        assertEquals("General Knowledge", Subject.GENERAL_KNOWLEDGE.displayName)
        assertTrue(prompt.contains("facts"))
        assertTrue(prompt.contains("science discoveries"))
        assertTrue(prompt.contains("geography"))
        assertTrue(prompt.contains("history"))
        assertTrue(prompt.contains("nature"))
        assertTrue(prompt.contains("inventions"))
        assertTrue(prompt.contains("space"))
        assertTrue(prompt.contains("curiosity"))
        assertTrue(prompt.contains("critical"))
        assertTrue(prompt.contains("age-appropriate"))
    }

    @Test
    fun legacySubjectIdsSafelyMapToCurrentSubjectsWithoutDataLoss() {
        assertEquals(Subject.START_NEW_CHAT, Subject.fromId("blank_chat"))
        assertEquals(Subject.START_NEW_CHAT, Subject.fromId("start_new_chat"))
        assertEquals(Subject.ENGLISH, Subject.fromId("english_grammar"))
        assertEquals(Subject.ENGLISH, Subject.fromId("english_speaking"))
        assertEquals(Subject.ENGLISH, Subject.fromId("english"))
        assertEquals(Subject.GENERAL_KNOWLEDGE, Subject.fromId("general_knowledge"))
    }

    @Test
    fun homeScreenBrandingMatchesExactCopyWithZeroGeminiReferences() {
        assertEquals("CHATOFF AI", HomeScreenBranding.APP_NAME)
        assertEquals("Your Personal AI Education Assistant.", HomeScreenBranding.TAGLINE)
        assertEquals("Developed by Riyazat Khan Shaukat Khan", HomeScreenBranding.DEVELOPER_CREDIT)

        val homeTexts = buildList {
            add(HomeScreenBranding.APP_NAME)
            add(HomeScreenBranding.TAGLINE)
            add(HomeScreenBranding.DEVELOPER_CREDIT)
            add(HomeScreenBranding.LEARNING_SUBJECTS_LABEL)
            Subject.homeOptions.forEach {
                add(it.displayName)
                add(it.shortDescription)
            }
        }
        homeTexts.forEach { text ->
            assertFalse("Unexpected Gemini branding on Home Screen: $text", text.contains("gemini", ignoreCase = true))
        }
    }
}
