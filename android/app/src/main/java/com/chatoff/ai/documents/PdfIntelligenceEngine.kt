package com.chatoff.ai.documents

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.charset.StandardCharsets
import java.util.zip.Inflater

data class PdfPageText(
    val pageNumber: Int,
    val sectionTitle: String,
    val text: String
)

data class ParsedPdfDocument(
    val pageCount: Int,
    val pages: List<PdfPageText>,
    val combinedText: String,
    val isScannedOrVisual: Boolean
)

/**
 * Hybrid PDF Intelligence Engine:
 * 1. Pure-Kotlin stream & text extraction (supports raw and FlateDecode compressed streams,
 *    literal/hex PDF text strings, TJ/Tj/'/" operators, and page-sequence preservation).
 * 2. Automatic scanned/visual PDF detection (when a PDF is image-based or diagram-heavy).
 * 3. Native Android [PdfRenderer] page rendering for thumbnails and page-by-page multimodal OCR/diagram analysis.
 */
object PdfIntelligenceEngine {

    private const val MAX_STREAMS_TO_INSPECT = 600
    private const val MAX_DECOMPRESSED_STREAM_BYTES = 2 * 1024 * 1024

    fun analyzePdfFile(file: File): ParsedPdfDocument {
        val bytes = file.readBytes()
        val nativePageCount = countPagesWithPdfRenderer(file)
        return analyzePdfBytes(bytes, overridePageCount = nativePageCount)
    }

    fun analyzePdfBytes(pdfBytes: ByteArray, overridePageCount: Int? = null): ParsedPdfDocument {
        val rawLatin = String(pdfBytes, StandardCharsets.ISO_8859_1)
        val estimatedPages = overridePageCount?.takeIf { it > 0 }
            ?: detectPageCountFromBytes(rawLatin)

        val extractedStreams = extractTextFromContentStreams(pdfBytes, rawLatin)
        val pages = mutableListOf<PdfPageText>()

        if (extractedStreams.isNotEmpty()) {
            // Group extracted text blocks into pages maintaining strict order
            val pageBuckets = if (extractedStreams.size <= estimatedPages) {
                extractedStreams.mapIndexed { idx, txt -> (idx + 1) to txt }
            } else {
                val perPage = (extractedStreams.size + estimatedPages - 1) / estimatedPages
                extractedStreams.chunked(perPage.coerceAtLeast(1)).mapIndexed { idx, chunk ->
                    (idx + 1) to chunk.joinToString("\n\n")
                }
            }

            pageBuckets.forEach { (pageNum, pageContent) ->
                val cleaned = pageContent.trim()
                if (cleaned.isNotEmpty()) {
                    val heading = cleaned.lineSequence()
                        .map { it.trim() }
                        .firstOrNull { it.length in 3..90 }
                        ?: "Page $pageNum"
                    pages += PdfPageText(
                        pageNumber = pageNum,
                        sectionTitle = heading,
                        text = cleaned
                    )
                }
            }
        }

        val combined = pages.joinToString("\n\n") { page ->
            "--- Page ${page.pageNumber} ---\n${page.text}"
        }.trim()

        // If very little readable text was extracted per page, treat as scanned / diagram-heavy PDF
        val avgCharsPerPage = if (estimatedPages > 0) combined.length / estimatedPages else 0
        val isScannedOrVisual = avgCharsPerPage < 45

        return ParsedPdfDocument(
            pageCount = maxOf(estimatedPages, pages.size, 1),
            pages = pages,
            combinedText = combined,
            isScannedOrVisual = isScannedOrVisual
        )
    }

    /**
     * Renders selected PDF pages to crisp white-background Bitmaps using Android's native PdfRenderer.
     * Used for scanned-PDF OCR/diagram analysis and large-PDF page-by-page processing.
     */
    fun renderPagesToBitmaps(
        pdfFile: File,
        pageIndices: IntRange,
        maxDimensionPx: Int = 1440
    ): List<Pair<Int, Bitmap>> {
        val rendered = mutableListOf<Pair<Int, Bitmap>>()
        runCatching {
            ParcelFileDescriptor.open(pdfFile, ParcelFileDescriptor.MODE_READ_ONLY).use { pfd ->
                PdfRenderer(pfd).use { renderer ->
                    val lastValid = (renderer.pageCount - 1).coerceAtLeast(0)
                    val safeStart = pageIndices.first.coerceIn(0, lastValid)
                    val safeEnd = pageIndices.last.coerceIn(safeStart, lastValid)

                    for (index in safeStart..safeEnd) {
                        renderer.openPage(index).use { page ->
                            val scale = minOf(
                                maxDimensionPx.toFloat() / page.width.coerceAtLeast(1),
                                maxDimensionPx.toFloat() / page.height.coerceAtLeast(1),
                                2.0f
                            ).coerceAtLeast(0.5f)
                            val targetW = (page.width * scale).toInt().coerceAtLeast(1)
                            val targetH = (page.height * scale).toInt().coerceAtLeast(1)
                            val bitmap = Bitmap.createBitmap(targetW, targetH, Bitmap.Config.ARGB_8888)
                            val canvas = Canvas(bitmap)
                            canvas.drawColor(Color.WHITE)
                            page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                            rendered += (index + 1) to bitmap
                        }
                    }
                }
            }
        }
        return rendered
    }

    private fun countPagesWithPdfRenderer(file: File): Int? = runCatching {
        ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY).use { pfd ->
            PdfRenderer(pfd).use { it.pageCount }
        }
    }.getOrNull()

    private fun detectPageCountFromBytes(rawLatin: String): Int {
        val explicitPageObjects = Regex("""/Type\s*/Page\b""").findAll(rawLatin).count()
        if (explicitPageObjects > 0) return explicitPageObjects
        val countMatch = Regex("""/Count\s+(\d+)""").findAll(rawLatin)
            .mapNotNull { it.groupValues[1].toIntOrNull() }
            .maxOrNull()
        return countMatch?.coerceAtLeast(1) ?: 1
    }

    private fun extractTextFromContentStreams(pdfBytes: ByteArray, rawLatin: String): List<String> {
        val results = mutableListOf<String>()
        var searchPos = 0
        var inspected = 0

        while (inspected < MAX_STREAMS_TO_INSPECT) {
            val streamIdx = rawLatin.indexOf("stream", searchPos)
            if (streamIdx == -1) break
            inspected++

            // Check preceding dictionary snippet for FlateDecode filter
            val dictWindowStart = (streamIdx - 320).coerceAtLeast(0)
            val dictHeader = rawLatin.substring(dictWindowStart, streamIdx)
            val isFlate = dictHeader.contains("/FlateDecode")
            val isImageOrFontStream = dictHeader.contains("/Subtype /Image") ||
                dictHeader.contains("/Subtype/Image") ||
                dictHeader.contains("/FontFile")

            var dataStart = streamIdx + 6
            if (dataStart < pdfBytes.size && pdfBytes[dataStart] == '\r'.code.toByte()) dataStart++
            if (dataStart < pdfBytes.size && pdfBytes[dataStart] == '\n'.code.toByte()) dataStart++

            val endStreamIdx = rawLatin.indexOf("endstream", dataStart)
            if (endStreamIdx == -1) break
            searchPos = endStreamIdx + 9

            if (isImageOrFontStream) continue

            var dataEnd = endStreamIdx
            while (dataEnd > dataStart &&
                (pdfBytes[dataEnd - 1] == '\n'.code.toByte() || pdfBytes[dataEnd - 1] == '\r'.code.toByte())
            ) {
                dataEnd--
            }
            if (dataEnd <= dataStart) continue

            val rawSlice = pdfBytes.copyOfRange(dataStart, dataEnd)
            val decodedBytes = if (isFlate) inflateSafely(rawSlice) else rawSlice
            if (decodedBytes == null || decodedBytes.isEmpty()) continue

            val contentStream = String(decodedBytes, StandardCharsets.ISO_8859_1)
            if (!contentStream.contains("BT")) continue

            val text = parsePdfTextOperators(contentStream)
            if (text.isNotBlank()) {
                results += text
            }
        }

        return results
    }

    private fun inflateSafely(compressed: ByteArray): ByteArray? {
        val inflater = Inflater()
        return try {
            inflater.setInput(compressed)
            val out = ByteArrayOutputStream()
            val buf = ByteArray(4096)
            var total = 0
            while (!inflater.finished()) {
                val count = inflater.inflate(buf)
                if (count == 0) {
                    if (inflater.needsInput() || inflater.needsDictionary()) break
                }
                total += count
                if (total > MAX_DECOMPRESSED_STREAM_BYTES) return null
                out.write(buf, 0, count)
            }
            out.toByteArray()
        } catch (_: Throwable) {
            null
        } finally {
            inflater.end()
        }
    }

    /**
     * Parses standard PDF BT..ET text blocks (`Tj`, `TJ`, `'`, `"`, `Td`, `TD`, `T*`).
     */
    internal fun parsePdfTextOperators(stream: String): String {
        val out = StringBuilder()
        var idx = 0
        val len = stream.length
        var inTextObject = false

        while (idx < len) {
            if (!inTextObject) {
                val bt = stream.indexOf("BT", idx)
                if (bt == -1) break
                val validBefore = bt == 0 || stream[bt - 1].isWhitespace()
                val validAfter = bt + 2 >= len || stream[bt + 2].isWhitespace()
                if (validBefore && validAfter) {
                    inTextObject = true
                    idx = bt + 2
                } else {
                    idx = bt + 2
                }
                continue
            }

            val ch = stream[idx]
            when {
                ch == 'E' && idx + 1 < len && stream[idx + 1] == 'T' &&
                    (idx == 0 || stream[idx - 1].isWhitespace()) &&
                    (idx + 2 >= len || stream[idx + 2].isWhitespace()) -> {
                    inTextObject = false
                    if (out.isNotEmpty() && !out.endsWith("\n")) out.append('\n')
                    idx += 2
                }

                ch == '(' -> {
                    val (decoded, nextPos) = readPdfLiteralString(stream, idx)
                    idx = nextPos
                    // Check if followed by Tj, ', or "
                    val opSkip = skipWhitespace(stream, idx)
                    if (stream.startsWith("Tj", opSkip) ||
                        stream.startsWith("'", opSkip) ||
                        stream.startsWith("\"", opSkip)
                    ) {
                        out.append(decoded)
                        if (stream.startsWith("'", opSkip) || stream.startsWith("\"", opSkip)) {
                            out.append('\n')
                        }
                        idx = opSkip + if (stream.startsWith("Tj", opSkip)) 2 else 1
                    }
                }

                ch == '<' && (idx + 1 >= len || stream[idx + 1] != '<') -> {
                    val closeIdx = stream.indexOf('>', idx + 1)
                    if (closeIdx != -1) {
                        val hex = stream.substring(idx + 1, closeIdx)
                        val opSkip = skipWhitespace(stream, closeIdx + 1)
                        if (stream.startsWith("Tj", opSkip)) {
                            out.append(decodePdfHexString(hex))
                            idx = opSkip + 2
                        } else {
                            idx = closeIdx + 1
                        }
                    } else {
                        idx++
                    }
                }

                ch == '[' -> {
                    val (arrayText, nextPos) = readPdfTJArray(stream, idx)
                    val opSkip = skipWhitespace(stream, nextPos)
                    if (stream.startsWith("TJ", opSkip)) {
                        out.append(arrayText)
                        idx = opSkip + 2
                    } else {
                        idx = nextPos
                    }
                }

                ch == 'T' && idx + 1 < len && (stream[idx + 1] == '*' || stream[idx + 1] == 'd' || stream[idx + 1] == 'D') &&
                    (idx == 0 || stream[idx - 1].isWhitespace()) -> {
                    if (out.isNotEmpty() && !out.endsWith("\n") && !out.endsWith(" ")) {
                        out.append(if (stream[idx + 1] == '*') '\n' else ' ')
                    }
                    idx += 2
                }

                else -> idx++
            }
        }

        return out.toString()
            .replace(Regex("[ \\t]{2,}"), " ")
            .replace(Regex("\\n{3,}"), "\n\n")
            .trim()
    }

    private fun readPdfLiteralString(stream: String, startIdx: Int): Pair<String, Int> {
        val sb = StringBuilder()
        var idx = startIdx + 1
        var parenDepth = 1
        while (idx < stream.length && parenDepth > 0) {
            val c = stream[idx]
            if (c == '\\' && idx + 1 < stream.length) {
                val next = stream[idx + 1]
                when (next) {
                    'n' -> { sb.append('\n'); idx += 2 }
                    'r' -> { sb.append('\r'); idx += 2 }
                    't' -> { sb.append('\t'); idx += 2 }
                    'b' -> { sb.append('\b'); idx += 2 }
                    'f' -> { sb.append('\u000C'); idx += 2 }
                    '(', ')', '\\' -> { sb.append(next); idx += 2 }
                    '\r', '\n' -> {
                        idx += 2
                        if (next == '\r' && idx < stream.length && stream[idx] == '\n') idx++
                    }
                    in '0'..'7' -> {
                        var octEnd = idx + 2
                        while (octEnd < stream.length && octEnd < idx + 4 && stream[octEnd] in '0'..'7') {
                            octEnd++
                        }
                        val octVal = stream.substring(idx + 1, octEnd).toIntOrNull(8)
                        if (octVal != null) sb.append(octVal.toChar())
                        idx = octEnd
                    }
                    else -> { sb.append(next); idx += 2 }
                }
            } else if (c == '(') {
                parenDepth++
                sb.append(c)
                idx++
            } else if (c == ')') {
                parenDepth--
                if (parenDepth > 0) sb.append(c)
                idx++
            } else {
                sb.append(c)
                idx++
            }
        }
        return sb.toString() to idx
    }

    private fun readPdfTJArray(stream: String, startIdx: Int): Pair<String, Int> {
        val sb = StringBuilder()
        var idx = startIdx + 1
        val numBuf = StringBuilder()

        while (idx < stream.length) {
            val c = stream[idx]
            when {
                c == ']' -> return sb.toString() to (idx + 1)
                c == '(' -> {
                    flushKernAdjustment(numBuf, sb)
                    val (decoded, nextPos) = readPdfLiteralString(stream, idx)
                    sb.append(decoded)
                    idx = nextPos
                }
                c == '<' -> {
                    flushKernAdjustment(numBuf, sb)
                    val close = stream.indexOf('>', idx + 1)
                    if (close != -1) {
                        sb.append(decodePdfHexString(stream.substring(idx + 1, close)))
                        idx = close + 1
                    } else {
                        idx++
                    }
                }
                c == '-' || c == '.' || c in '0'..'9' -> {
                    numBuf.append(c)
                    idx++
                }
                else -> {
                    flushKernAdjustment(numBuf, sb)
                    idx++
                }
            }
        }
        return sb.toString() to idx
    }

    private fun flushKernAdjustment(numBuf: StringBuilder, out: StringBuilder) {
        if (numBuf.isEmpty()) return
        val value = numBuf.toString().toDoubleOrNull()
        numBuf.clear()
        // Large negative horizontal adjustment in PDF TJ arrays represents a word space
        if (value != null && value < -120.0 && out.isNotEmpty() && !out.endsWith(" ")) {
            out.append(' ')
        }
    }

    private fun decodePdfHexString(hexRaw: String): String {
        val clean = hexRaw.replace(Regex("\\s+"), "")
        if (clean.isEmpty()) return ""
        val padded = if (clean.length % 2 == 1) "${clean}0" else clean
        val bytes = ByteArray(padded.length / 2)
        for (i in bytes.indices) {
            bytes[i] = padded.substring(i * 2, i * 2 + 2).toIntOrNull(16)?.toByte() ?: 0
        }
        return if (bytes.size >= 2 &&
            (bytes[0].toInt() and 0xFF) == 0xFE &&
            (bytes[1].toInt() and 0xFF) == 0xFF
        ) {
            String(bytes, 2, bytes.size - 2, StandardCharsets.UTF_16BE)
        } else {
            String(bytes, StandardCharsets.ISO_8859_1)
        }
    }

    private fun skipWhitespace(s: String, start: Int): Int {
        var i = start
        while (i < s.length && s[i].isWhitespace()) i++
        return i
    }
}
