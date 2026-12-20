package com.chatoff.ai.data.repository

import com.chatoff.ai.data.local.db.AttachmentDao
import com.chatoff.ai.data.local.db.AttachmentEntity
import com.chatoff.ai.data.local.db.ChatDao
import com.chatoff.ai.data.local.db.ConversationEntity
import com.chatoff.ai.data.local.db.MessageEntity
import com.chatoff.ai.domain.model.AttachmentProcessingStatus
import com.chatoff.ai.domain.model.AttachmentType
import com.chatoff.ai.domain.model.ChatAttachment
import com.chatoff.ai.domain.model.ChatMessage
import com.chatoff.ai.domain.model.Conversation
import com.chatoff.ai.domain.model.MessageRole
import com.chatoff.ai.domain.model.MessageStatus
import com.chatoff.ai.domain.model.Subject
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import java.util.UUID

/**
 * Local-only repository backed exclusively by Room SQLite.
 * Enforces strict subject binding per conversation, project workspace membership,
 * attachment binding, and immediate message persistence.
 */
class ChatRepository(
    private val chatDao: ChatDao,
    private val attachmentDao: AttachmentDao? = null
) {

    fun observeConversations(): Flow<List<Conversation>> =
        chatDao.observeAllConversations().map { list -> list.map { it.toDomain() } }

    fun observeGeneralConversations(): Flow<List<Conversation>> =
        chatDao.observeGeneralConversations().map { list -> list.map { it.toDomain() } }

    fun observeConversationsForProject(projectId: String): Flow<List<Conversation>> =
        chatDao.observeConversationsForProject(projectId).map { list -> list.map { it.toDomain() } }

    fun searchConversations(query: String): Flow<List<Conversation>> {
        val trimmed = query.trim()
        return if (trimmed.isEmpty()) {
            observeConversations()
        } else {
            chatDao.searchConversations(trimmed).map { list -> list.map { it.toDomain() } }
        }
    }

    fun observeConversation(conversationId: String): Flow<Conversation?> =
        chatDao.observeConversationById(conversationId).map { it?.toDomain() }

    suspend fun getConversation(conversationId: String): Conversation? =
        chatDao.getConversationById(conversationId)?.toDomain()

    fun observeMessages(conversationId: String): Flow<List<ChatMessage>> {
        val dao = attachmentDao
        if (dao == null) {
            return chatDao.observeMessagesForConversation(conversationId).map { list ->
                list.map { it.toDomain() }
            }
        }
        return combine(
            chatDao.observeMessagesForConversation(conversationId),
            dao.observeAttachmentsForConversation(conversationId)
        ) { messages, attachments ->
            val byMsgId = attachments
                .filter { it.messageId != null }
                .groupBy { it.messageId!! }
            messages.map { msg ->
                val linked = byMsgId[msg.id].orEmpty().map { it.toDomain() }
                msg.toDomain(linked)
            }
        }
    }

    suspend fun getMessagesOnce(conversationId: String): List<ChatMessage> {
        val messages = chatDao.getMessagesForConversationOnce(conversationId)
        val byMsgId = attachmentDao
            ?.getAttachmentsForConversationOnce(conversationId)
            ?.filter { it.messageId != null }
            ?.groupBy { it.messageId!! }
            .orEmpty()
        return messages.map { msg ->
            msg.toDomain(byMsgId[msg.id].orEmpty().map { it.toDomain() })
        }
    }

    suspend fun createConversation(
        subject: Subject,
        projectId: String? = null
    ): Conversation {
        val now = System.currentTimeMillis()
        val id = UUID.randomUUID().toString()
        val defaultTitle = if (subject.isGeneralAssistant) subject.displayName else "${subject.displayName} Session"
        val entity = ConversationEntity(
            id = id,
            subjectId = subject.id,
            title = defaultTitle,
            createdAt = now,
            updatedAt = now,
            lastMessagePreview = "",
            projectId = projectId
        )
        chatDao.insertConversation(entity)
        return entity.toDomain()
    }

    suspend fun moveConversationToProject(conversationId: String, projectId: String?) {
        chatDao.moveConversationToProject(conversationId, projectId, System.currentTimeMillis())
    }

    suspend fun appendUserMessage(
        conversationId: String,
        content: String,
        attachments: List<ChatAttachment> = emptyList()
    ): ChatMessage {
        val now = System.currentTimeMillis()
        val trimmed = content.trim()
        val message = MessageEntity(
            id = UUID.randomUUID().toString(),
            conversationId = conversationId,
            role = MessageRole.USER.name,
            content = trimmed,
            timestamp = now,
            status = MessageStatus.COMPLETE.name
        )
        chatDao.insertMessage(message)

        val previewText = when {
            trimmed.isNotEmpty() -> trimmed
            attachments.isNotEmpty() -> "Attached: ${attachments.joinToString(", ") { it.fileName }}"
            else -> ""
        }

        // Auto-title conversation from the user's first question if it still has its default title.
        val existing = chatDao.getConversationById(conversationId)
        if (existing != null &&
            (existing.title.endsWith(" Session") ||
                existing.title == "Start New Chat" ||
                existing.title == "Blank Chat") &&
            previewText.isNotEmpty()
        ) {
            val autoTitle = previewText.replace("\n", " ").take(48)
            chatDao.renameConversation(conversationId, autoTitle, now)
        }
        chatDao.updateConversationMetadata(conversationId, now, previewText.take(100))
        return message.toDomain(attachments)
    }

    suspend fun editUserMessageAndTruncateAfter(
        conversationId: String,
        messageId: String,
        newContent: String
    ): ChatMessage? {
        val cleaned = newContent.trim()
        if (cleaned.isEmpty()) return null
        val messages = chatDao.getMessagesForConversationOnce(conversationId)
        val target = messages.firstOrNull { it.id == messageId && it.role == MessageRole.USER.name }
            ?: return null
        chatDao.updateMessageContentAndStatus(messageId, cleaned, MessageStatus.COMPLETE.name)
        chatDao.deleteMessagesAfterTimestamp(conversationId, target.timestamp)
        chatDao.updateConversationMetadata(conversationId, System.currentTimeMillis(), cleaned.take(100))
        val linkedAttachments = attachmentDao
            ?.getAttachmentsForMessageOnce(messageId)
            ?.map { it.toDomain() }
            .orEmpty()
        return target.copy(content = cleaned, status = MessageStatus.COMPLETE.name).toDomain(linkedAttachments)
    }

    suspend fun createStreamingAssistantMessage(conversationId: String): ChatMessage {
        val now = System.currentTimeMillis()
        val message = MessageEntity(
            id = UUID.randomUUID().toString(),
            conversationId = conversationId,
            role = MessageRole.ASSISTANT.name,
            content = "",
            timestamp = now,
            status = MessageStatus.STREAMING.name
        )
        chatDao.insertMessage(message)
        return message.toDomain()
    }

    suspend fun updateAssistantMessage(
        conversationId: String,
        messageId: String,
        content: String,
        status: MessageStatus
    ) {
        chatDao.updateMessageContentAndStatus(messageId, content, status.name)
        val now = System.currentTimeMillis()
        val preview = content.trim().replace("\n", " ").take(100)
        if (preview.isNotEmpty()) {
            chatDao.updateConversationMetadata(conversationId, now, preview)
        }
    }

    suspend fun appendCompletedAssistantMessage(
        conversationId: String,
        content: String
    ): ChatMessage? {
        val cleaned = content.trim()
        if (cleaned.isEmpty()) return null
        val now = System.currentTimeMillis()
        val message = MessageEntity(
            id = UUID.randomUUID().toString(),
            conversationId = conversationId,
            role = MessageRole.ASSISTANT.name,
            content = cleaned,
            timestamp = now,
            status = MessageStatus.COMPLETE.name
        )
        chatDao.insertMessage(message)
        chatDao.updateConversationMetadata(
            conversationId = conversationId,
            updatedAt = now,
            preview = cleaned.replace("\n", " ").take(100)
        )
        return message.toDomain()
    }

    suspend fun deleteMessage(messageId: String) {
        chatDao.deleteMessageById(messageId)
    }

    suspend fun renameConversation(conversationId: String, newTitle: String) {
        val cleaned = newTitle.trim()
        if (cleaned.isNotEmpty()) {
            chatDao.renameConversation(conversationId, cleaned, System.currentTimeMillis())
        }
    }

    suspend fun deleteConversation(conversationId: String) {
        chatDao.deleteConversation(conversationId)
    }

    suspend fun clearAllConversations() {
        chatDao.clearAllConversations()
    }

    suspend fun recoverInterruptedGenerations(): Int =
        chatDao.markInterruptedStreamingMessages()

    private fun ConversationEntity.toDomain(): Conversation = Conversation(
        id = id,
        subject = Subject.fromId(subjectId),
        title = title,
        createdAt = createdAt,
        updatedAt = updatedAt,
        lastMessagePreview = lastMessagePreview,
        projectId = projectId
    )

    private fun MessageEntity.toDomain(
        attachments: List<ChatAttachment> = emptyList()
    ): ChatMessage = ChatMessage(
        id = id,
        conversationId = conversationId,
        role = runCatching { MessageRole.valueOf(role) }.getOrDefault(MessageRole.USER),
        content = content,
        timestamp = timestamp,
        status = runCatching { MessageStatus.valueOf(status) }.getOrDefault(MessageStatus.COMPLETE),
        attachments = attachments
    )

    private fun AttachmentEntity.toDomain(): ChatAttachment = ChatAttachment(
        id = id,
        conversationId = conversationId,
        messageId = messageId,
        projectId = projectId,
        fileName = fileName,
        mimeType = mimeType,
        type = runCatching { AttachmentType.valueOf(attachmentType) }.getOrDefault(AttachmentType.PDF),
        fileSizeBytes = fileSizeBytes,
        localPath = localPath,
        extractedText = extractedText,
        pageCount = pageCount,
        isScannedOrVisual = isScannedOrVisual,
        processingStatus = runCatching { AttachmentProcessingStatus.valueOf(processingStatus) }
            .getOrDefault(AttachmentProcessingStatus.READY),
        errorMessage = errorMessage,
        createdAt = createdAt
    )
}
