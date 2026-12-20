package com.chatoff.ai.data.local.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface AttachmentDao {

    @Query("SELECT * FROM attachments WHERE conversation_id = :conversationId ORDER BY created_at ASC")
    fun observeAttachmentsForConversation(conversationId: String): Flow<List<AttachmentEntity>>

    @Query("SELECT * FROM attachments WHERE conversation_id = :conversationId ORDER BY created_at ASC")
    suspend fun getAttachmentsForConversationOnce(conversationId: String): List<AttachmentEntity>

    @Query("SELECT * FROM attachments WHERE message_id = :messageId ORDER BY created_at ASC")
    suspend fun getAttachmentsForMessageOnce(messageId: String): List<AttachmentEntity>

    @Query("SELECT * FROM attachments WHERE project_id = :projectId AND conversation_id IS NULL ORDER BY created_at DESC")
    fun observeProjectFiles(projectId: String): Flow<List<AttachmentEntity>>

    @Query("SELECT * FROM attachments WHERE project_id = :projectId AND conversation_id IS NULL ORDER BY created_at DESC")
    suspend fun getProjectFilesOnce(projectId: String): List<AttachmentEntity>

    @Query("SELECT * FROM attachments WHERE project_id IS NOT NULL AND conversation_id IS NULL")
    fun observeAllProjectFiles(): Flow<List<AttachmentEntity>>

    @Query("SELECT * FROM attachments WHERE id = :attachmentId LIMIT 1")
    suspend fun getAttachmentById(attachmentId: String): AttachmentEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAttachment(attachment: AttachmentEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAttachments(attachments: List<AttachmentEntity>)

    @Query(
        """
        UPDATE attachments
        SET processing_status = :status,
            extracted_text = :extractedText,
            page_count = :pageCount,
            is_scanned_or_visual = :isScannedOrVisual,
            error_message = :errorMessage
        WHERE id = :attachmentId
        """
    )
    suspend fun updateAttachmentProcessing(
        attachmentId: String,
        status: String,
        extractedText: String,
        pageCount: Int,
        isScannedOrVisual: Boolean,
        errorMessage: String?
    )

    @Query("DELETE FROM attachments WHERE id = :attachmentId")
    suspend fun deleteAttachmentById(attachmentId: String)

    @Query("DELETE FROM attachments WHERE conversation_id = :conversationId")
    suspend fun deleteAttachmentsForConversation(conversationId: String)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertDocumentChunks(chunks: List<DocumentChunkEntity>)

    @Query("SELECT * FROM document_chunks WHERE project_id = :projectId ORDER BY page_number ASC")
    suspend fun getChunksForProject(projectId: String): List<DocumentChunkEntity>

    @Query("SELECT * FROM document_chunks WHERE attachment_id = :attachmentId ORDER BY page_number ASC")
    suspend fun getChunksForAttachment(attachmentId: String): List<DocumentChunkEntity>

    @Query("DELETE FROM document_chunks WHERE attachment_id = :attachmentId")
    suspend fun deleteChunksForAttachment(attachmentId: String)
}
