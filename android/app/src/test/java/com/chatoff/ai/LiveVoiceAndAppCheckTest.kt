package com.chatoff.ai

import com.chatoff.ai.ai.FirebaseAiLogicClient
import com.chatoff.ai.ai.LiveVoicePhase
import com.chatoff.ai.ai.LiveVoiceSessionManager
import com.chatoff.ai.ai.LiveVoiceUiState
import com.chatoff.ai.domain.model.ChatMessage
import com.chatoff.ai.domain.model.MessageRole
import com.chatoff.ai.domain.model.MessageStatus
import com.chatoff.ai.domain.model.Subject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LiveVoiceAndAppCheckTest {

    @Test
    fun buildVoiceSystemInstructionPreservesExactOriginalSubjectPromptForAllModes() {
        Subject.entries.forEach { subject ->
            val composed = LiveVoiceSessionManager.buildVoiceSystemInstruction(
                subject = subject,
                projectInstructions = "Always include one quick practice question.",
                recentMessages = listOf(
                    ChatMessage(
                        id = "m1",
                        conversationId = "c1",
                        role = MessageRole.USER,
                        content = "Explain photosynthesis briefly",
                        timestamp = 1L,
                        status = MessageStatus.COMPLETE
                    ),
                    ChatMessage(
                        id = "m2",
                        conversationId = "c1",
                        role = MessageRole.ASSISTANT,
                        content = "Failed reply should be omitted",
                        timestamp = 2L,
                        status = MessageStatus.ERROR
                    )
                )
            )
            assertTrue(
                "Original systemPrompt must be preserved verbatim for ${subject.id}",
                composed.contains(subject.systemPrompt.trim())
            )
            assertTrue(composed.contains("Always include one quick practice question."))
            assertTrue(composed.contains("REAL-TIME VOICE CONVERSATION PROTOCOL:"))
            assertTrue(composed.contains("Explain photosynthesis briefly"))
            assertFalse(composed.contains("Failed reply should be omitted"))
        }
    }

    @Test
    fun parsePcmSampleRateAndAudioLevelHandleValidAndInvalidInputs() {
        assertEquals(24_000, LiveVoiceSessionManager.parsePcmSampleRate("audio/pcm;rate=24000"))
        assertEquals(16_000, LiveVoiceSessionManager.parsePcmSampleRate("audio/pcm; rate=16000"))
        assertEquals(24_000, LiveVoiceSessionManager.parsePcmSampleRate("audio/pcm"))
        assertEquals(24_000, LiveVoiceSessionManager.parsePcmSampleRate("audio/pcm;rate=999999"))

        // Silence -> 0f
        assertEquals(0f, LiveVoiceSessionManager.computeNormalizedPcmLevel(ByteArray(320)), 0.0001f)

        // Non-zero PCM signal -> bounded in (0f, 1f]
        val loud = ByteArray(100)
        for (i in loud.indices step 2) {
            loud[i] = 0x00
            loud[i + 1] = 0x40 // 16384 in little-endian 16-bit PCM
        }
        val level = LiveVoiceSessionManager.computeNormalizedPcmLevel(loud)
        assertTrue("Expected positive normalized PCM level, got $level", level > 0.5f && level <= 1.0f)
    }

    @Test
    fun liveVoiceUiStateReflectsActivePhasesAccurately() {
        assertFalse(LiveVoiceUiState(phase = LiveVoicePhase.IDLE).isActiveSession)
        assertFalse(LiveVoiceUiState(phase = LiveVoicePhase.ERROR).isActiveSession)
        assertTrue(LiveVoiceUiState(phase = LiveVoicePhase.CONNECTING).isActiveSession)
        assertTrue(LiveVoiceUiState(phase = LiveVoicePhase.LISTENING).isActiveSession)
        assertTrue(LiveVoiceUiState(phase = LiveVoicePhase.THINKING).isActiveSession)
        assertTrue(LiveVoiceUiState(phase = LiveVoicePhase.SPEAKING).isActiveSession)
        assertTrue(LiveVoiceUiState(phase = LiveVoicePhase.MUTED).isActiveSession)
    }

    @Test
    fun liveModelBuildConfigAndAppCheckGuidanceAreBuildTypeAwareWithoutHardcodedTokens() {
        assertTrue(BuildConfig.GEMINI_LIVE_MODEL_NAME.isNotBlank())
        assertEquals("gemini-2.5-flash-native-audio-preview-12-2025", BuildConfig.GEMINI_LIVE_MODEL_NAME)

        val debugMsg = FirebaseAiLogicClient.defaultAppCheckErrorMessage(isDebugBuild = true)
        assertTrue(debugMsg.contains("DebugAppCheckProvider"))
        assertTrue(debugMsg.contains("Manage debug tokens"))
        assertTrue(debugMsg.contains("com.chatoff.ai"))

        val releaseMsg = FirebaseAiLogicClient.defaultAppCheckErrorMessage(isDebugBuild = false)
        assertTrue(releaseMsg.contains("Play Integrity"))
        assertFalse(releaseMsg.contains("DebugAppCheckProvider"))
    }
}
