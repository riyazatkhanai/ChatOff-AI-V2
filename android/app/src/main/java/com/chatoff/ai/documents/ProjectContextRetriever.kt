package com.chatoff.ai.documents

import com.chatoff.ai.domain.model.ChatAttachment
import com.chatoff.ai.domain.model.DocumentChunk
import java.util.Locale

/**
 * Lightweight on-device document chunk retrieval for Project Reference Files.
 * Ranks indexed chunks against the student's question (and page/chapter hints) so only
 * relevant sections with page numbers are injected into the Gemini prompt rather than
 * blindly dumping huge documents.
 */
object ProjectContextRetriever {

    private const val MAX_CONTEXT_CHARS = 6_500
    private const val MAX_CHUNKS = 5

    private val STOP_WORDS = setOf(
        "the", "and", "for", "with", "that", "this", "from", "what", "when", "where",
        "which", "about", "into", "your", "have", "has", "are", "was", "were", "can",
        "could", "would", "should", "please", "explain", "tell", "give", "make", "show",
        "how", "why", "who", "does", "did", "not", "but", "all", "any", "some", "more"
    )

    fun retrieveRelevantContext(
        query: String,
        projectFiles: List<ChatAttachment>,
        chunks: List<DocumentChunk>,
        maxChars: Int = MAX_CONTEXT_CHARS
    ): String {
        if (projectFiles.isEmpty()) return ""

        val fileMap = projectFiles.associateBy { it.id }
        val queryTerms = tokenize(query)
        val requestedPages = extractMentionedPageNumbers(query)

        if (chunks.isEmpty()) {
            // Fallback to compact file summaries when chunks are not yet available (e.g. image files)
            val fallback = projectFiles.joinToString("\n") { file ->
                val snippet = file.extractedText.take(400).trim()
                if (snippet.isNotEmpty()) {
                    "- ${file.fileName} (${file.type.displayLabel}): $snippet"
                } else {
                    "- ${file.fileName} (${file.type.displayLabel}, ${file.pageCount.coerceAtLeast(1)} page(s))"
                }
            }
            return if (fallback.isNotBlank()) {
                "PROJECT REFERENCE FILES:\n$fallback"
            } else {
                ""
            }
        }

        val scored = chunks.map { chunk ->
            val file = fileMap[chunk.attachmentId]
            val score = scoreChunk(chunk, file?.fileName.orEmpty(), queryTerms, requestedPages)
            chunk to score
        }.sortedWith(
            compareByDescending<Pair<DocumentChunk, Double>> { it.second }
                .thenBy { it.first.pageNumber }
        )

        val selected = scored
            .filter { it.second > 0.0 }
            .take(MAX_CHUNKS)
            .ifEmpty { chunks.take(3).map { it to 0.1 } }

        val sb = StringBuilder()
        sb.appendLine("RELEVANT PROJECT REFERENCE EXCERPTS (cite file names and page numbers when answering):")
        var usedChars = sb.length

        for ((chunk, _) in selected) {
            val fileName = fileMap[chunk.attachmentId]?.fileName ?: "Project File"
            val sectionHeader = buildString {
                append("\n[Source: ").append(fileName)
                if (chunk.pageNumber > 0) append(" · Page ").append(chunk.pageNumber)
                if (chunk.sectionTitle.isNotBlank() && chunk.sectionTitle != "Page ${chunk.pageNumber}") {
                    append(" · ").append(chunk.sectionTitle.take(60))
                }
                appendLine("]")
            }
            val remaining = maxChars - usedChars - sectionHeader.length
            if (remaining < 180) break
            val body = chunk.content.trim().take(remaining)
            sb.append(sectionHeader)
            sb.appendLine(body)
            usedChars = sb.length
        }

        return sb.toString().trim()
    }

    private fun scoreChunk(
        chunk: DocumentChunk,
        fileName: String,
        queryTerms: Set<String>,
        requestedPages: Set<Int>
    ): Double {
        var score = 0.0
        if (chunk.pageNumber in requestedPages) {
            score += 12.0
        }
        if (queryTerms.isEmpty()) return score

        val lowerContent = chunk.content.lowercase(Locale.ROOT)
        val lowerTitle = "${chunk.sectionTitle} $fileName".lowercase(Locale.ROOT)

        for (term in queryTerms) {
            if (lowerTitle.contains(term)) {
                score += 4.0
            }
            if (lowerContent.contains(term)) {
                var idx = 0
                var hits = 0
                while (hits < 6) {
                    val found = lowerContent.indexOf(term, idx)
                    if (found == -1) break
                    hits++
                    idx = found + term.length
                }
                score += 1.5 + (hits - 1) * 0.5
            }
        }
        return score
    }

    private fun tokenize(text: String): Set<String> {
        return text.lowercase(Locale.ROOT)
            .split(Regex("[^a-z0-9\\u0600-\\u06FF]+"))
            .filter { it.length >= 2 && it !in STOP_WORDS }
            .toSet()
    }

    private fun extractMentionedPageNumbers(query: String): Set<Int> {
        return Regex("""(?:page|pg|p\.?)\s*#?\s*(\d{1,4})""", RegexOption.IGNORE_CASE)
            .findAll(query)
            .mapNotNull { it.groupValues[1].toIntOrNull() }
            .toSet()
    }
}
