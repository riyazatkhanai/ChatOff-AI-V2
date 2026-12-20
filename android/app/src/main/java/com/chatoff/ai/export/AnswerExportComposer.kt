package com.chatoff.ai.export

import com.chatoff.ai.documents.DocumentSecurityGuard
import com.chatoff.ai.domain.model.ChatMessage
import com.chatoff.ai.domain.model.Conversation
import com.chatoff.ai.domain.model.MessageRole
import com.chatoff.ai.ui.components.formatLatexMath

/**
 * Explicit scope for every export and share action so answer-only export NEVER
 * accidentally includes user questions, conversation titles, or other chat messages.
 */
enum class ExportScope(val badgeLabel: String) {
    SINGLE_ANSWER("This Answer Only"),
    SELECTED_TOPIC("Selected Topic Only"),
    SELECTED_ANSWERS("Selected Answers Only"),
    FULL_CONVERSATION("Full Conversation (Includes Questions)")
}

data class AnswerTopicSection(
    val id: String,
    val heading: String,
    val level: Int,
    val markdown: String
)

data class ComposedExportPayload(
    val scope: ExportScope,
    val title: String,
    val subtitle: String,
    val markdown: String,
    val includedMessageCount: Int
)

/**
 * Authoritative composer for answer-only, topic-only, multi-answer, and explicit full-conversation
 * exports. Enforces strict separation between assistant answers and user prompts / chat transcripts.
 */
object AnswerExportComposer {

    private val headingRegex = Regex("""^(#{1,4})\s+(.+?)\s*#*$""")
    private val visualOrCodeFenceRegex = Regex("""^```""")
    private val horizontalRuleRegex = Regex("""^(-{3,}|\*{3,}|_{3,})$""")

    /**
     * Composes a clean, standalone educational document from a SINGLE assistant answer.
     * Excludes: user questions, other messages, timestamps, sender labels, and conversation titles.
     */
    fun composeSingleAnswer(
        message: ChatMessage,
        customTitle: String? = null
    ): ComposedExportPayload {
        require(message.role == MessageRole.ASSISTANT) {
            "Answer-only export requires an assistant response."
        }
        val cleaned = message.content.trim()
        require(cleaned.isNotEmpty()) {
            "Cannot export an empty answer."
        }
        val title = customTitle?.trim()?.takeIf { it.isNotEmpty() }
            ?: deriveAnswerTitle(cleaned)
        return ComposedExportPayload(
            scope = ExportScope.SINGLE_ANSWER,
            title = title,
            subtitle = "",
            markdown = cleaned,
            includedMessageCount = 1
        )
    }

    /**
     * Composes an export containing ONLY one selected heading section from an assistant answer.
     */
    fun composeSelectedTopic(
        message: ChatMessage,
        topic: AnswerTopicSection,
        customTitle: String? = null
    ): ComposedExportPayload {
        require(message.role == MessageRole.ASSISTANT) {
            "Topic export requires an assistant response."
        }
        val cleaned = topic.markdown.trim()
        require(cleaned.isNotEmpty()) {
            "Selected topic has no exportable content."
        }
        val title = customTitle?.trim()?.takeIf { it.isNotEmpty() }
            ?: cleanHeadingText(topic.heading).ifBlank { "Study Topic" }
        return ComposedExportPayload(
            scope = ExportScope.SELECTED_TOPIC,
            title = title,
            subtitle = "",
            markdown = cleaned,
            includedMessageCount = 1
        )
    }

    /**
     * Composes an export containing ONLY explicitly selected assistant answers in chronological order.
     * Any user messages or blank items passed in are strictly excluded.
     */
    fun composeSelectedAnswers(
        selectedMessages: List<ChatMessage>,
        customTitle: String? = null
    ): ComposedExportPayload {
        val assistantOnly = selectedMessages.filter {
            it.role == MessageRole.ASSISTANT && it.content.isNotBlank()
        }
        require(assistantOnly.isNotEmpty()) {
            "Select at least one assistant answer to export."
        }
        if (assistantOnly.size == 1) {
            return composeSingleAnswer(assistantOnly.first(), customTitle)
        }
        val combined = assistantOnly.joinToString("\n\n---\n\n") { it.content.trim() }
        val derived = customTitle?.trim()?.takeIf { it.isNotEmpty() }
            ?: deriveAnswerTitle(assistantOnly.first().content, fallback = "Selected Study Notes")
        return ComposedExportPayload(
            scope = ExportScope.SELECTED_ANSWERS,
            title = derived,
            subtitle = "${assistantOnly.size} Selected Answers",
            markdown = combined,
            includedMessageCount = assistantOnly.size
        )
    }

    /**
     * Explicit full-conversation export — ONLY invoked when the user deliberately chooses
     * "Export Full Conversation (Includes Questions)" from the top bar menu.
     */
    fun composeFullConversation(
        conversation: Conversation,
        messages: List<ChatMessage>,
        customTitle: String? = null
    ): ComposedExportPayload {
        val nonBlank = messages.filter { it.content.isNotBlank() }
        require(nonBlank.isNotEmpty()) {
            "This conversation has no messages to export yet."
        }
        val sb = StringBuilder()
        nonBlank.forEachIndexed { idx, msg ->
            val speaker = if (msg.role == MessageRole.USER) {
                "Student"
            } else {
                "CHATOFF AI (${conversation.subject.displayName})"
            }
            sb.appendLine("## $speaker")
            if (msg.attachments.isNotEmpty()) {
                sb.appendLine("*Attachments: ${msg.attachments.joinToString(", ") { it.fileName }}*")
                sb.appendLine()
            }
            sb.appendLine(msg.content.trim())
            if (idx < nonBlank.lastIndex) {
                sb.appendLine()
            }
        }
        val title = customTitle?.trim()?.takeIf { it.isNotEmpty() }
            ?: conversation.title.trim().ifBlank { "${conversation.subject.displayName} Conversation" }
        return ComposedExportPayload(
            scope = ExportScope.FULL_CONVERSATION,
            title = title,
            subtitle = "${conversation.subject.displayName} · Full Conversation (Includes Questions)",
            markdown = sb.toString().trim(),
            includedMessageCount = nonBlank.size
        )
    }

    /**
     * Extracts top-level / sub-level educational topic sections from an assistant answer so
     * students can export either the full answer or one specific topic section.
     */
    fun extractTopics(markdown: String): List<AnswerTopicSection> {
        val lines = markdown.replace("\r\n", "\n").split("\n")
        val headingIndices = mutableListOf<Triple<Int, Int, String>>()
        var insideFence = false

        for (i in lines.indices) {
            val trimmed = lines[i].trim()
            if (visualOrCodeFenceRegex.containsMatchIn(trimmed)) {
                insideFence = !insideFence
                continue
            }
            if (insideFence) continue
            val m = headingRegex.matchEntire(trimmed)
            if (m != null) {
                val level = m.groupValues[1].length.coerceIn(1, 3)
                val title = cleanHeadingText(m.groupValues[2])
                if (title.isNotBlank()) {
                    headingIndices += Triple(i, level, title)
                }
            }
        }

        if (headingIndices.size < 2) return emptyList()

        val sections = mutableListOf<AnswerTopicSection>()
        for (idx in headingIndices.indices) {
            val (startLine, level, heading) = headingIndices[idx]
            var endLine = lines.size
            for (nextIdx in (idx + 1) until headingIndices.size) {
                val (nextLine, nextLevel, _) = headingIndices[nextIdx]
                if (nextLevel <= level) {
                    endLine = nextLine
                    break
                }
            }
            val sectionBody = lines.subList(startLine, endLine).joinToString("\n").trim()
            if (sectionBody.isNotBlank()) {
                sections += AnswerTopicSection(
                    id = "topic_${idx}_${startLine}",
                    heading = heading,
                    level = level,
                    markdown = sectionBody
                )
            }
        }
        return sections
    }

    /**
     * Derives a clean, readable document title strictly from the assistant answer's own content
     * (first heading or clean opening concept) — never from user questions or chat titles.
     */
    fun deriveAnswerTitle(markdown: String, fallback: String = "Study Notes"): String {
        val lines = markdown.replace("\r\n", "\n").split("\n")
        var insideFence = false

        // 1. Prefer the first Markdown heading in the answer
        for (line in lines) {
            val trimmed = line.trim()
            if (visualOrCodeFenceRegex.containsMatchIn(trimmed)) {
                insideFence = !insideFence
                continue
            }
            if (insideFence) continue
            val m = headingRegex.matchEntire(trimmed)
            if (m != null) {
                val candidate = cleanHeadingText(m.groupValues[2])
                if (candidate.length >= 2) {
                    return truncateCleanly(candidate, 68)
                }
            }
        }

        // 2. Otherwise inspect the first clean prose line outside fences/tables/math delimiters
        insideFence = false
        for (line in lines) {
            val trimmed = line.trim()
            if (visualOrCodeFenceRegex.containsMatchIn(trimmed)) {
                insideFence = !insideFence
                continue
            }
            if (insideFence || trimmed.isEmpty()) continue
            if (horizontalRuleRegex.matches(trimmed)) continue
            if (trimmed == "$$" || trimmed == "\\[" || trimmed == "\\]") continue
            if (trimmed.startsWith("|") && trimmed.endsWith("|")) continue

            val cleaned = cleanHeadingText(
                trimmed
                    .removePrefix(">")
                    .removePrefix("- ")
                    .removePrefix("* ")
                    .removePrefix("• ")
                    .replaceFirst(Regex("""^\d+[.)]\s+"""), "")
                    .trim()
            )
            if (cleaned.length >= 3) {
                val firstSentence = cleaned
                    .substringBefore(". ")
                    .substringBefore("? ")
                    .substringBefore("! ")
                    .trim()
                    .trimEnd('.', ':', ';', ',')
                return truncateCleanly(firstSentence.ifBlank { cleaned }, 68)
            }
        }

        return fallback
    }

    /**
     * Produces a safe, cross-platform filename with the right extension (.docx / .pdf)
     * and no unsafe characters or trailing dots.
     */
    fun buildSuggestedFileName(title: String, format: ExportFormat): String {
        val fallbackBase = "CHATOFF_AI_Notes"
        val cleanTitle = cleanHeadingText(title)
            .ifBlank { fallbackBase }
        val sanitized = DocumentSecurityGuard.sanitizeFileName(cleanTitle, fallbackBase)
            .replace(Regex("""\s+"""), "_")
            .replace(Regex("""_+"""), "_")
            .trim('.', '_', '-', ' ')
            .take(60)
            .trim('.', '_', '-', ' ')
            .ifBlank { fallbackBase }
        return "$sanitized.${format.extension}"
    }

    private fun cleanHeadingText(raw: String): String {
        var s = raw.trim()
        s = Regex("""\\\((.+?)\\\)""").replace(s) { formatLatexMath(it.groupValues[1]) }
        s = Regex("""\$([^$\n]+?)\$""").replace(s) { formatLatexMath(it.groupValues[1]) }
        s = s.replace(Regex("""\[([^\]]+)\]\([^)]+\)"""), "$1")
        s = s.replace("***", "")
            .replace("**", "")
            .replace("__", "")
            .replace("~~", "")
            .replace("`", "")
            .replace("<u>", "", ignoreCase = true)
            .replace("</u>", "", ignoreCase = true)
            .replace(Regex("""^#+\s*"""), "")
            .replace(Regex("""\s*#+$"""), "")
            .replace(Regex("""\s+"""), " ")
            .trim()
        return s
    }

    private fun truncateCleanly(text: String, maxChars: Int): String {
        if (text.length <= maxChars) return text
        val sliced = text.take(maxChars)
        val lastSpace = sliced.lastIndexOf(' ')
        return if (lastSpace >= maxChars / 2) {
            sliced.substring(0, lastSpace).trimEnd('.', ',', ':', ';', '-')
        } else {
            sliced.trimEnd('.', ',', ':', ';', '-')
        }
    }
}
