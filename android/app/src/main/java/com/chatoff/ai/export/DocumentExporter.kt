package com.chatoff.ai.export

import android.content.ClipData
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import androidx.core.content.FileProvider
import com.chatoff.ai.documents.DocumentSecurityGuard
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

enum class ExportFormat(
    val extension: String,
    val mimeType: String,
    val label: String
) {
    DOCX(
        extension = "docx",
        mimeType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        label = "Word (.docx)"
    ),
    PDF(
        extension = "pdf",
        mimeType = "application/pdf",
        label = "PDF (.pdf)"
    )
}

data class ExportedDocumentResult(
    val file: File,
    val fileName: String,
    val format: ExportFormat,
    val shareUri: Uri,
    val savedDisplayLocation: String,
    val savedUri: Uri? = null,
    val scope: ExportScope = ExportScope.SINGLE_ANSWER
)

/**
 * Coordinates generating validated DOCX / PDF documents, saving via Android Storage Access Framework
 * (`CreateDocument`) or MediaStore Downloads with orphan cleanup, and sharing via Android FileProvider
 * with proper ClipData read-permission grants across Android 10–15.
 */
class DocumentExporter(private val context: Context) {

    private val exportsCacheDir: File
        get() = File(context.cacheDir, "chatoff_exports").apply { mkdirs() }

    /**
     * Generates a validated DOCX or PDF and writes it directly to a user-selected
     * Storage Access Framework URI (`ActivityResultContracts.CreateDocument`).
     * Requires zero broad storage permissions and works reliably across Android 10–15.
     */
    suspend fun exportDocumentToUri(
        targetUri: Uri,
        title: String,
        subtitle: String,
        markdownContent: String,
        format: ExportFormat,
        pageSize: DocPageSize = DocPageSize.A4,
        scope: ExportScope = ExportScope.SINGLE_ANSWER
    ): Result<ExportedDocumentResult> = withContext(Dispatchers.IO) {
        runCatching {
            val generated = generateValidatedCacheFile(
                title = title,
                subtitle = subtitle,
                markdownContent = markdownContent,
                format = format,
                pageSize = pageSize
            )

            val writtenBytes = writeFileToUri(generated.first, targetUri)
            if (writtenBytes <= 0L) {
                throw IllegalStateException("Could not write document bytes to the selected location.")
            }

            val displayName = queryUriDisplayName(targetUri)?.takeIf { it.isNotBlank() }
                ?: generated.second
            val shareUri = buildFileProviderUri(generated.first)

            ExportedDocumentResult(
                file = generated.first,
                fileName = displayName,
                format = format,
                shareUri = shareUri,
                savedDisplayLocation = "Saved as $displayName",
                savedUri = targetUri,
                scope = scope
            )
        }
    }

    /**
     * Generates a validated DOCX or PDF in app cache (ready for direct FileProvider sharing)
     * and optionally saves a copy into public Downloads.
     */
    suspend fun exportDocument(
        title: String,
        subtitle: String,
        markdownContent: String,
        format: ExportFormat,
        pageSize: DocPageSize = DocPageSize.A4,
        saveToDownloads: Boolean = true,
        scope: ExportScope = ExportScope.SINGLE_ANSWER
    ): Result<ExportedDocumentResult> = withContext(Dispatchers.IO) {
        runCatching {
            val (generatedFile, fileName) = generateValidatedCacheFile(
                title = title,
                subtitle = subtitle,
                markdownContent = markdownContent,
                format = format,
                pageSize = pageSize
            )

            val savedLocation = if (saveToDownloads) {
                copyToDownloads(generatedFile, fileName, format.mimeType)
            } else {
                "Ready to share ($fileName)"
            }

            val shareUri = buildFileProviderUri(generatedFile)

            ExportedDocumentResult(
                file = generatedFile,
                fileName = fileName,
                format = format,
                shareUri = shareUri,
                savedDisplayLocation = savedLocation,
                savedUri = null,
                scope = scope
            )
        }
    }

    /**
     * Builds an Android 10–15 compliant share intent with `ACTION_SEND`, `EXTRA_STREAM`,
     * explicit `ClipData` URI attachment (required by `Intent.createChooser` for reliable
     * `FLAG_GRANT_READ_URI_PERMISSION` propagation), and exact MIME type.
     */
    fun buildShareIntent(result: ExportedDocumentResult): Intent {
        return Intent(Intent.ACTION_SEND).apply {
            type = result.format.mimeType
            putExtra(Intent.EXTRA_STREAM, result.shareUri)
            putExtra(Intent.EXTRA_SUBJECT, result.fileName.substringBeforeLast('.'))
            putExtra(Intent.EXTRA_TITLE, result.fileName)
            clipData = ClipData.newRawUri(result.fileName, result.shareUri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    }

    private fun generateValidatedCacheFile(
        title: String,
        subtitle: String,
        markdownContent: String,
        format: ExportFormat,
        pageSize: DocPageSize
    ): Pair<File, String> {
        val cleanedMarkdown = markdownContent.trim()
        require(cleanedMarkdown.isNotEmpty()) {
            "Cannot export an empty answer."
        }
        cleanupStaleExports()
        val structured = DocumentMarkdownParser.parse(
            title = title,
            subtitle = subtitle,
            markdown = cleanedMarkdown,
            pageSize = pageSize
        )
        val fileName = AnswerExportComposer.buildSuggestedFileName(structured.title, format)
        // Use a unique timestamped cache filename to avoid overwriting an in-flight share URI
        val uniqueCacheName = "${System.currentTimeMillis()}_${fileName}"
        val tempFile = DocumentSecurityGuard.resolveConfinedFile(exportsCacheDir, uniqueCacheName)

        val generatedFile = when (format) {
            ExportFormat.DOCX -> DocxGenerator.generate(structured, tempFile)
            ExportFormat.PDF -> PdfGenerator.generate(structured, tempFile)
        }
        return generatedFile to fileName
    }

    private fun writeFileToUri(source: File, targetUri: Uri): Long {
        val resolver = context.contentResolver
        val outStream = resolver.openOutputStream(targetUri, "wt")
            ?: resolver.openOutputStream(targetUri)
            ?: throw IllegalStateException("Selected storage provider could not open the file for writing.")
        return outStream.use { out ->
            source.inputStream().use { input ->
                val copied = input.copyTo(out)
                out.flush()
                copied
            }
        }
    }

    private fun buildFileProviderUri(file: File): Uri {
        val authority = "${context.packageName}.fileprovider"
        return FileProvider.getUriForFile(context, authority, file)
    }

    private fun queryUriDisplayName(uri: Uri): String? {
        return runCatching {
            context.contentResolver.query(
                uri,
                arrayOf(OpenableColumns.DISPLAY_NAME),
                null,
                null,
                null
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val colIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (colIdx >= 0) cursor.getString(colIdx) else null
                } else {
                    null
                }
            }
        }.getOrNull()
    }

    private fun copyToDownloads(source: File, fileName: String, mimeType: String): String {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val resolver = context.contentResolver
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, fileName)
                put(MediaStore.Downloads.MIME_TYPE, mimeType)
                put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/CHATOFF AI")
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: throw IllegalStateException("Android Downloads storage could not create $fileName.")
            try {
                val outStream = resolver.openOutputStream(uri)
                    ?: throw IllegalStateException("Could not open Downloads output stream for $fileName.")
                outStream.use { out ->
                    source.inputStream().use { input ->
                        input.copyTo(out)
                        out.flush()
                    }
                }
                val finalizeValues = ContentValues().apply {
                    put(MediaStore.Downloads.IS_PENDING, 0)
                }
                resolver.update(uri, finalizeValues, null, null)
                "Downloads/CHATOFF AI/$fileName"
            } catch (t: Throwable) {
                runCatching { resolver.delete(uri, null, null) }
                throw t
            }
        } else {
            val docsDir = File(
                context.getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS) ?: context.filesDir,
                "CHATOFF_AI_Exports"
            ).apply { mkdirs() }
            val dest = DocumentSecurityGuard.resolveConfinedFile(docsDir, fileName)
            source.copyTo(dest, overwrite = true)
            dest.absolutePath
        }
    }

    private fun cleanupStaleExports() {
        runCatching {
            val cutoff = System.currentTimeMillis() - 24L * 60L * 60L * 1000L
            exportsCacheDir.listFiles()?.forEach { file ->
                if (file.lastModified() < cutoff) file.delete()
            }
        }
    }
}
