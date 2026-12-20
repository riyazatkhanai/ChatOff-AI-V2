package com.chatoff.ai.documents

import com.chatoff.ai.domain.model.AttachmentType
import java.io.ByteArrayInputStream
import java.io.File
import java.io.IOException
import java.util.Locale
import java.util.zip.ZipInputStream

data class ValidatedFileInfo(
    val sanitizedFileName: String,
    val detectedType: AttachmentType,
    val canonicalMimeType: String,
    val sizeBytes: Long
)

class UnsafeDocumentException(message: String) : IllegalArgumentException(message)

/**
 * Security & integrity validator for uploaded images, PDFs, and DOCX documents:
 * - Magic-byte verification (never trusts file extension or MIME type alone).
 * - File size limits (10 MB images, 20 MB PDFs, 15 MB DOCX).
 * - Macro / active-script rejection for Word documents (blocks vbaProject.bin / .docm).
 * - Path confinement helper preventing directory traversal.
 * - Safe hyperlink filtering (blocks javascript:, file:, data:, vbscript:).
 */
object DocumentSecurityGuard {
    const val MAX_IMAGE_BYTES = 10L * 1024L * 1024L
    const val MAX_PDF_BYTES = 20L * 1024L * 1024L
    const val MAX_DOCX_BYTES = 15L * 1024L * 1024L

    const val MAX_ZIP_ENTRIES = 500
    const val MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES = 10L * 1024L * 1024L
    const val MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES = 25L * 1024L * 1024L

    private val SAFE_URL_SCHEMES = setOf("http", "https", "mailto")

    fun sanitizeFileName(rawName: String?, fallback: String = "document"): String {
        val base = rawName
            ?.substringAfterLast('/')
            ?.substringAfterLast('\\')
            ?.replace(Regex("[^A-Za-z0-9._\\- ()\\u0600-\\u06FF\\u0900-\\u097F]"), "_")
            ?.trim()
            ?.take(120)
            .orEmpty()
        return base.ifBlank { fallback }
    }

    fun resolveConfinedFile(baseDir: File, fileName: String): File {
        val safeName = sanitizeFileName(fileName, "file_${System.currentTimeMillis()}")
        val canonicalBase = baseDir.canonicalFile
        val target = File(canonicalBase, safeName).canonicalFile
        val basePath = canonicalBase.path.trimEnd(File.separatorChar) + File.separator
        if (!target.path.startsWith(basePath)) {
            throw UnsafeDocumentException("Invalid file path detected.")
        }
        return target
    }

    fun isSafeHyperlink(url: String?): Boolean {
        val trimmed = url?.trim().orEmpty()
        if (trimmed.isEmpty()) return false
        val scheme = trimmed.substringBefore(':', "").lowercase(Locale.ROOT)
        return scheme in SAFE_URL_SCHEMES
    }

    fun validateBytes(
        bytes: ByteArray,
        originalFileName: String?,
        declaredMimeType: String?
    ): ValidatedFileInfo {
        if (bytes.isEmpty()) {
            throw UnsafeDocumentException("The selected file is empty and cannot be uploaded.")
        }

        val sanitizedName = sanitizeFileName(originalFileName, "upload")
        val lowerExt = sanitizedName.substringAfterLast('.', "").lowercase(Locale.ROOT)
        val lowerMime = declaredMimeType?.trim()?.lowercase(Locale.ROOT).orEmpty()

        if (lowerExt == "docm" || lowerExt == "dotm" || lowerMime.contains("macroenabled")) {
            throw UnsafeDocumentException(
                "Macro-enabled Word documents (.docm) are blocked for security. Please save as standard .docx and try again."
            )
        }

        // 1. JPEG
        if (isJpeg(bytes)) {
            enforceSize(bytes.size.toLong(), MAX_IMAGE_BYTES, "Image", "10 MB")
            return ValidatedFileInfo(sanitizedName, AttachmentType.IMAGE, "image/jpeg", bytes.size.toLong())
        }

        // 2. PNG
        if (isPng(bytes)) {
            enforceSize(bytes.size.toLong(), MAX_IMAGE_BYTES, "Image", "10 MB")
            return ValidatedFileInfo(sanitizedName, AttachmentType.IMAGE, "image/png", bytes.size.toLong())
        }

        // 3. WEBP
        if (isWebp(bytes)) {
            enforceSize(bytes.size.toLong(), MAX_IMAGE_BYTES, "Image", "10 MB")
            return ValidatedFileInfo(sanitizedName, AttachmentType.IMAGE, "image/webp", bytes.size.toLong())
        }

        // 4. PDF
        if (isPdf(bytes)) {
            enforceSize(bytes.size.toLong(), MAX_PDF_BYTES, "PDF document", "20 MB")
            return ValidatedFileInfo(sanitizedName, AttachmentType.PDF, "application/pdf", bytes.size.toLong())
        }

        // 5. DOCX (OOXML ZIP)
        if (isZip(bytes) && (lowerExt == "docx" || lowerMime.contains("wordprocessingml") || looksLikeDocxZip(bytes))) {
            enforceSize(bytes.size.toLong(), MAX_DOCX_BYTES, "Word document", "15 MB")
            validateDocxArchiveSafety(bytes)
            return ValidatedFileInfo(
                sanitizedFileName = sanitizedName,
                detectedType = AttachmentType.DOCX,
                canonicalMimeType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                sizeBytes = bytes.size.toLong()
            )
        }

        throw UnsafeDocumentException(
            "Unsupported or invalid file format. Supported formats are JPG, JPEG, PNG, WEBP, PDF, and Word (.docx)."
        )
    }

    private fun enforceSize(actual: Long, limit: Long, label: String, limitLabel: String) {
        if (actual > limit) {
            throw UnsafeDocumentException("$label exceeds the maximum allowed size of $limitLabel.")
        }
    }

    fun isJpeg(bytes: ByteArray): Boolean =
        bytes.size >= 3 &&
            (bytes[0].toInt() and 0xFF) == 0xFF &&
            (bytes[1].toInt() and 0xFF) == 0xD8 &&
            (bytes[2].toInt() and 0xFF) == 0xFF

    fun isPng(bytes: ByteArray): Boolean =
        bytes.size >= 8 &&
            (bytes[0].toInt() and 0xFF) == 0x89 &&
            bytes[1] == 'P'.code.toByte() &&
            bytes[2] == 'N'.code.toByte() &&
            bytes[3] == 'G'.code.toByte() &&
            (bytes[4].toInt() and 0xFF) == 0x0D &&
            (bytes[5].toInt() and 0xFF) == 0x0A &&
            (bytes[6].toInt() and 0xFF) == 0x1A &&
            (bytes[7].toInt() and 0xFF) == 0x0A

    fun isWebp(bytes: ByteArray): Boolean =
        bytes.size >= 12 &&
            bytes[0] == 'R'.code.toByte() &&
            bytes[1] == 'I'.code.toByte() &&
            bytes[2] == 'F'.code.toByte() &&
            bytes[3] == 'F'.code.toByte() &&
            bytes[8] == 'W'.code.toByte() &&
            bytes[9] == 'E'.code.toByte() &&
            bytes[10] == 'B'.code.toByte() &&
            bytes[11] == 'P'.code.toByte()

    fun isPdf(bytes: ByteArray): Boolean {
        if (bytes.size < 5) return false
        val scanLimit = minOf(bytes.size - 5, 1024)
        for (i in 0..scanLimit) {
            if (bytes[i] == '%'.code.toByte() &&
                bytes[i + 1] == 'P'.code.toByte() &&
                bytes[i + 2] == 'D'.code.toByte() &&
                bytes[i + 3] == 'F'.code.toByte() &&
                bytes[i + 4] == '-'.code.toByte()
            ) {
                return true
            }
        }
        return false
    }

    fun isZip(bytes: ByteArray): Boolean =
        bytes.size >= 4 &&
            bytes[0] == 'P'.code.toByte() &&
            bytes[1] == 'K'.code.toByte() &&
            (bytes[2].toInt() and 0xFF) == 0x03 &&
            (bytes[3].toInt() and 0xFF) == 0x04

    private fun looksLikeDocxZip(bytes: ByteArray): Boolean {
        return runCatching {
            ZipInputStream(ByteArrayInputStream(bytes)).use { zis ->
                var entries = 0
                while (entries < MAX_ZIP_ENTRIES) {
                    val entry = zis.nextEntry ?: break
                    entries++
                    if (entry.name == "word/document.xml") return true
                }
                false
            }
        }.getOrDefault(false)
    }

    fun validateDocxArchiveSafety(bytes: ByteArray) {
        var hasDocumentXml = false
        var entryCount = 0
        var totalUncompressed = 0L
        val buffer = ByteArray(8192)

        try {
            ZipInputStream(ByteArrayInputStream(bytes)).use { zis ->
                while (true) {
                    val entry = zis.nextEntry ?: break
                    entryCount++
                    if (entryCount > MAX_ZIP_ENTRIES) {
                        throw UnsafeDocumentException("DOCX archive contains too many entries.")
                    }

                    val name = entry.name
                    if (name.contains("..") || name.startsWith("/") || name.startsWith("\\")) {
                        throw UnsafeDocumentException("DOCX archive contains an unsafe file path.")
                    }

                    val lowerName = name.lowercase(Locale.ROOT)
                    if (lowerName.contains("vbaproject.bin") ||
                        lowerName.endsWith(".bin") && lowerName.contains("macro") ||
                        lowerName.contains("activex/")
                    ) {
                        throw UnsafeDocumentException(
                            "Documents containing embedded macros or scripts are blocked for security."
                        )
                    }

                    if (name == "word/document.xml") {
                        hasDocumentXml = true
                    }

                    var entryBytes = 0L
                    while (true) {
                        val read = zis.read(buffer)
                        if (read <= 0) break
                        entryBytes += read
                        totalUncompressed += read
                        if (entryBytes > MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES ||
                            totalUncompressed > MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES
                        ) {
                            throw UnsafeDocumentException(
                                "DOCX document exceeds safe decompressed size limits."
                            )
                        }
                    }
                    zis.closeEntry()
                }
            }
        } catch (e: UnsafeDocumentException) {
            throw e
        } catch (e: IOException) {
            throw UnsafeDocumentException("The Word (.docx) file appears corrupted and could not be opened.")
        }

        if (!hasDocumentXml) {
            throw UnsafeDocumentException("Invalid Word (.docx) file: missing word/document.xml.")
        }
    }
}
