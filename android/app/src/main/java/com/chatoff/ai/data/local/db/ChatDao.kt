package com.chatoff.ai.data.local.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface ChatDao {

    @Query("SELECT * FROM conversations ORDER BY updated_at DESC")
    fun observeAllConversations(): Flow<List<ConversationEntity>>

    @Query("SELECT * FROM conversations WHERE project_id IS NULL ORDER BY updated_at DESC")
    fun observeGeneralConversations(): Flow<List<ConversationEntity>>

    @Query("SELECT * FROM conversations WHERE project_id = :projectId ORDER BY updated_at DESC")
    fun observeConversationsForProject(projectId: String): Flow<List<ConversationEntity>>

    @Query("SELECT * FROM conversations WHERE project_id = :projectId ORDER BY updated_at DESC")
    suspend fun getConversationsForProjectOnce(projectId: String): List<ConversationEntity>

    @Query(
        """
        SELECT DISTINCT c.* FROM conversations c
        LEFT JOIN messages m ON c.id = m.conversation_id
        WHERE c.title LIKE '%' || :query || '%'
           OR c.last_message_preview LIKE '%' || :query || '%'
           OR m.content LIKE '%' || :query || '%'
        ORDER BY c.updated_at DESC
        """
    )
    fun searchConversations(query: String): Flow<List<ConversationEntity>>

    @Query("SELECT * FROM conversations WHERE id = :conversationId LIMIT 1")
    suspend fun getConversationById(conversationId: String): ConversationEntity?

    @Query("SELECT * FROM conversations WHERE id = :conversationId LIMIT 1")
    fun observeConversationById(conversationId: String): Flow<ConversationEntity?>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertConversation(conversation: ConversationEntity)

    @Query("UPDATE conversations SET title = :newTitle, updated_at = :updatedAt WHERE id = :conversationId")
    suspend fun renameConversation(conversationId: String, newTitle: String, updatedAt: Long)

    @Query("UPDATE conversations SET project_id = :projectId, updated_at = :updatedAt WHERE id = :conversationId")
    suspend fun moveConversationToProject(conversationId: String, projectId: String?, updatedAt: Long)

    @Query("UPDATE conversations SET project_id = NULL WHERE project_id = :projectId")
    suspend fun detachConversationsFromProject(projectId: String)

    @Query("DELETE FROM conversations WHERE project_id = :projectId")
    suspend fun deleteConversationsInProject(projectId: String)

    @Query(
        """
        UPDATE conversations
        SET updated_at = :updatedAt, last_message_preview = :preview
        WHERE id = :conversationId
        """
    )
    suspend fun updateConversationMetadata(conversationId: String, updatedAt: Long, preview: String)

    @Query("DELETE FROM conversations WHERE id = :conversationId")
    suspend fun deleteConversation(conversationId: String)

    @Query("DELETE FROM conversations")
    suspend fun clearAllConversations()

    @Query("SELECT * FROM messages WHERE conversation_id = :conversationId ORDER BY timestamp ASC")
    fun observeMessagesForConversation(conversationId: String): Flow<List<MessageEntity>>

    @Query("SELECT * FROM messages WHERE conversation_id = :conversationId ORDER BY timestamp ASC")
    suspend fun getMessagesForConversationOnce(conversationId: String): List<MessageEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertMessage(message: MessageEntity)

    @Query("UPDATE messages SET content = :content, status = :status WHERE id = :messageId")
    suspend fun updateMessageContentAndStatus(messageId: String, content: String, status: String)

    @Query("DELETE FROM messages WHERE id = :messageId")
    suspend fun deleteMessageById(messageId: String)

    @Query("DELETE FROM messages WHERE conversation_id = :conversationId AND timestamp > :afterTimestamp")
    suspend fun deleteMessagesAfterTimestamp(conversationId: String, afterTimestamp: Long)

    /**
     * Marks any previously STREAMING responses as INTERRUPTED after a crash or force-close,
     * preserving partial text safely on disk.
     */
    @Query("UPDATE messages SET status = 'INTERRUPTED' WHERE status = 'STREAMING'")
    suspend fun markInterruptedStreamingMessages(): Int
}
