package com.chatoff.ai.documents

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import com.chatoff.ai.data.local.db.AttachmentDao
import com.chatoff.ai.data.local.db.AttachmentEntity
import com.chatoff.ai.data.local.db.DocumentChunkEntity
import com.chatoff.ai.domain.model.AttachmentProcessingStatus
import com.chatoff.ai.domain.model.AttachmentType
import com.chatoff.ai.domain.model.ChatAttachment
import com.chatoff.ai.domain.model.DocumentChunk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream
import java.util.UUID

/**
 * Secure local file ingestion, validation, parsing, chunk indexing, and lifecycle cleanup
 * for both chat attachments and Project reference files.
 */
class AttachmentRepository(
    private val context: Context,
    private val attachmentDao: AttachmentDao
) {

    private val attachmentsDir: File
        get() = File(context.filesDir, "chatoff_attachments").apply { mkdirs() }

    fun observeAttachmentsForConversation(conversationId: String): Flow<List<ChatAttachment>> =
        attachmentDao.observeAttachmentsForConversation(conversationId).map { list ->
            list.map { it.toDomain() }
        }

    fun observeProjectFiles(projectId: String): Flow<List<ChatAttachment>> =
        attachmentDao.observeProjectFiles(projectId).map { list -> list.map { it.toDomain() } }

    fun observeAllProjectFiles(): Flow<List<ChatAttachment>> =
        attachmentDao.observeAllProjectFiles().map { list -> list.map { it.toDomain() } }

    suspend fun getProjectFilesOnce(projectId: String): List<ChatAttachment> =
        attachmentDao.getProjectFilesOnce(projectId).map { it.toDomain() }

    suspend fun getProjectChunksOnce(projectId: String): List<DocumentChunk> =
        attachmentDao.getChunksForProject(projectId).map { it.toDomain() }

    suspend fun getAttachmentsForConversationOnce(conversationId: String): List<ChatAttachment> =
        attachmentDao.getAttachmentsForConversationOnce(conversationId).map { it.toDomain() }

    /**
     * Validates, stores safely inside app-private storage, extracts structured text/chunks,
     * and returns the ready [ChatAttachment] (not yet bound to a message unless [projectId] is set).
     */
    suspend fun ingestFromUri(
        uri: Uri,
        projectId: String? = null
    ): Result<ChatAttachment> = withContext(Dispatchers.IO) {
        runCatching {
            val rawFileName = resolveDisplayName(uri)
            val declaredMime = context.contentResolver.getType(uri)
            val rawBytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                ?: throw UnsafeDocumentException("Could not read the selected file.")

            ingestBytes(
                bytes = rawBytes,
                originalFileName = rawFileName,
                declaredMimeType = declaredMime,
                projectId = projectId
            )
        }
    }

    suspend fun ingestBytes(
        bytes: ByteArray,
        originalFileName: String?,
        declaredMimeType: String?,
        projectId: String? = null
    ): ChatAttachment = withContext(Dispatchers.IO) {
        val validated = DocumentSecurityGuard.validateBytes(bytes, originalFileName, declaredMimeType)
        val attachmentId = UUID.randomUUID().toString()
        val ext = when (validated.detectedType) {
            AttachmentType.IMAGE -> when (validated.canonicalMimeType) {
                "image/png" -> "png"
                "image/webp" -> "webp"
                else -> "jpg"
            }
            AttachmentType.PDF -> "pdf"
            AttachmentType.DOCX -> "docx"
        }
        val storedFile = DocumentSecurityGuard.resolveConfinedFile(attachmentsDir, "${attachmentId}.$ext")
        FileOutputStream(storedFile).use { it.write(bytes) }

        val now = System.currentTimeMillis()
        var extractedText = ""
        var pageCount = 1
        var isScannedOrVisual = false
        val chunksToInsert = mutableListOf<DocumentChunkEntity>()

        when (validated.detectedType) {
            AttachmentType.IMAGE -> {
                isScannedOrVisual = true
                pageCount = 1
                // Verify image decodes cleanly
                val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeFile(storedFile.absolutePath, opts)
                if (opts.outWidth <= 0 || opts.outHeight <= 0) {
                    storedFile.delete()
                    throw UnsafeDocumentException("The selected image is corrupted or unreadable.")
                }
            }

            AttachmentType.PDF -> {
                val parsed = PdfIntelligenceEngine.analyzePdfFile(storedFile)
                extractedText = parsed.combinedText
                pageCount = parsed.pageCount
                isScannedOrVisual = parsed.isScannedOrVisual
                parsed.pages.forEach { page ->
                    chunksToInsert += DocumentChunkEntity(
                        id = UUID.randomUUID().toString(),
                        attachmentId = attachmentId,
                        projectId = projectId,
                        pageNumber = page.pageNumber,
                        sectionTitle = page.sectionTitle,
                        content = page.text.take(4000),
                        tokenEstimate = (page.text.length / 4).coerceAtLeast(1)
                    )
                }
            }

            AttachmentType.DOCX -> {
                val parsed = DocxParser.parse(bytes)
                extractedText = parsed.extractedMarkdown
                pageCount = parsed.estimatedPageCount
                isScannedOrVisual = parsed.embeddedImages.isNotEmpty()
                parsed.sections.forEach { section ->
                    chunksToInsert += DocumentChunkEntity(
                        id = UUID.randomUUID().toString(),
                        attachmentId = attachmentId,
                        projectId = projectId,
                        pageNumber = section.approximatePage,
                        sectionTitle = section.title,
                        content = section.content.take(4000),
                        tokenEstimate = (section.content.length / 4).coerceAtLeast(1)
                    )
                }
            }
        }

        val entity = AttachmentEntity(
            id = attachmentId,
            conversationId = null,
            messageId = null,
            projectId = projectId,
            fileName = validated.sanitizedFileName,
            mimeType = validated.canonicalMimeType,
            attachmentType = validated.detectedType.name,
            fileSizeBytes = validated.sizeBytes,
            localPath = storedFile.absolutePath,
            extractedText = extractedText.take(80_000),
            pageCount = pageCount,
            isScannedOrVisual = isScannedOrVisual,
            processingStatus = AttachmentProcessingStatus.READY.name,
            errorMessage = null,
            createdAt = now
        )

        if (projectId != null) {
            attachmentDao.insertAttachment(entity)
            if (chunksToInsert.isNotEmpty()) {
                attachmentDao.insertDocumentChunks(chunksToInsert)
            }
        }

        entity.toDomain()
    }

    suspend fun bindAttachmentsToMessage(
        attachments: List<ChatAttachment>,
        conversationId: String,
        messageId: String
    ) = withContext(Dispatchers.IO) {
        if (attachments.isEmpty()) return@withContext
        val entities = attachments.map { att ->
            AttachmentEntity(
                id = att.id,
                conversationId = conversationId,
                messageId = messageId,
                projectId = att.projectId,
                fileName = att.fileName,
                mimeType = att.mimeType,
                attachmentType = att.type.name,
                fileSizeBytes = att.fileSizeBytes,
                localPath = att.localPath,
                extractedText = att.extractedText.take(80_000),
                pageCount = att.pageCount,
                isScannedOrVisual = att.isScannedOrVisual,
                processingStatus = att.processingStatus.name,
                errorMessage = att.errorMessage,
                createdAt = att.createdAt
            )
        }
        attachmentDao.insertAttachments(entities)
    }

    suspend fun deleteAttachment(attachment: ChatAttachment) = withContext(Dispatchers.IO) {
        attachmentDao.deleteChunksForAttachment(attachment.id)
        attachmentDao.deleteAttachmentById(attachment.id)
        deleteLocalFileSafely(attachment.localPath)
    }

    suspend fun cleanupConversationAttachments(conversationId: String) = withContext(Dispatchers.IO) {
        val list = attachmentDao.getAttachmentsForConversationOnce(conversationId)
        attachmentDao.deleteAttachmentsForConversation(conversationId)
        list.forEach { deleteLocalFileSafely(it.localPath) }
    }

    suspend fun cleanupProjectAttachments(projectId: String) = withContext(Dispatchers.IO) {
        val list = attachmentDao.getProjectFilesOnce(projectId)
        list.forEach {
            attachmentDao.deleteChunksForAttachment(it.id)
            attachmentDao.deleteAttachmentById(it.id)
            deleteLocalFileSafely(it.localPath)
        }
    }

    fun decodeScaledBitmap(localPath: String, maxDimension: Int = 1600): Bitmap? {
        val file = File(localPath)
        if (!file.exists()) return null
        val boundsOpts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.absolutePath, boundsOpts)
        if (boundsOpts.outWidth <= 0 || boundsOpts.outHeight <= 0) return null

        var sampleSize = 1
        while (boundsOpts.outWidth / sampleSize > maxDimension || boundsOpts.outHeight / sampleSize > maxDimension) {
            sampleSize *= 2
        }
        val decodeOpts = BitmapFactory.Options().apply {
            inSampleSize = sampleSize
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }
        return BitmapFactory.decodeFile(file.absolutePath, decodeOpts)
    }

    fun deleteLocalFileSafely(localPath: String) {
        runCatching {
            val file = File(localPath).canonicalFile
            val base = attachmentsDir.canonicalFile
            if (file.path.startsWith(base.path) && file.exists()) {
                file.delete()
            }
        }
    }

    private fun resolveDisplayName(uri: Uri): String? {
        return runCatching {
            context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                ?.use { cursor ->
                    if (cursor.moveToFirst()) cursor.getString(0) else null
                }
        }.getOrNull() ?: uri.lastPathSegment
    }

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

    private fun DocumentChunkEntity.toDomain(): DocumentChunk = DocumentChunk(
        id = id,
        attachmentId = attachmentId,
        projectId = projectId,
        pageNumber = pageNumber,
        sectionTitle = sectionTitle,
        content = content,
        tokenEstimate = tokenEstimate
    )
}
