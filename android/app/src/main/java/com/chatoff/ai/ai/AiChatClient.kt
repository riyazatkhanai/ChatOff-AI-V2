package com.chatoff.ai.ai

import com.chatoff.ai.domain.model.ChatAttachment
import com.chatoff.ai.domain.model.ChatMessage
import com.chatoff.ai.domain.model.EducationalTool
import com.chatoff.ai.domain.model.Subject
import kotlinx.coroutines.flow.Flow

data class AiChatRequest(
    val subject: Subject,
    val priorMessages: List<ChatMessage>,
    val userPrompt: String,
    val attachments: List<ChatAttachment> = emptyList(),
    val projectInstructions: String? = null,
    val projectRetrievedContext: String? = null,
    val educationalTool: EducationalTool? = null
)

/**
 * Transport-agnostic AI chat client interface for CHATOFF AI.
 * Implemented by FirebaseAiLogicClient (primary direct-to-Gemini via Firebase AI Logic + App Check).
 */
interface AiChatClient {
    val modelId: String
    val providerLabel: String
    val appCheckModeLabel: String

    suspend fun checkHealth(): Result<GeminiHealthInfo>

    fun streamChatResponse(
        subject: Subject,
        priorMessages: List<ChatMessage>,
        userPrompt: String
    ): Flow<String> = streamChatResponse(
        AiChatRequest(
            subject = subject,
            priorMessages = priorMessages,
            userPrompt = userPrompt
        )
    )

    fun streamChatResponse(request: AiChatRequest): Flow<String>

    fun cancelActiveRequest()
}
