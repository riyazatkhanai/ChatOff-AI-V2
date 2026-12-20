package com.chatoff.ai.domain.model

enum class MessageRole {
    USER,
    ASSISTANT
}

enum class MessageStatus {
    COMPLETE,
    STREAMING,
    INTERRUPTED,
    ERROR
}

enum class ThemeMode {
    SYSTEM,
    LIGHT,
    DARK
}

enum class TextScaleOption(val label: String, val multiplier: Float) {
    SMALL("Small", 0.9f),
    STANDARD("Standard", 1.0f),
    LARGE("Large", 1.15f)
}

enum class AttachmentType(val displayLabel: String) {
    IMAGE("Image"),
    PDF("PDF"),
    DOCX("Word (.docx)")
}

enum class AttachmentProcessingStatus {
    PENDING,
    PROCESSING,
    READY,
    FAILED
}

enum class ProjectIconOption(val key: String, val label: String) {
    FOLDER("folder", "Folder"),
    BOOK("book", "Book"),
    MATH("math", "Math"),
    SCIENCE("science", "Science"),
    LANGUAGE("language", "Language"),
    COMPUTER("computer", "Tech"),
    IDEA("idea", "Ideas"),
    STAR("star", "Star");

    companion object {
        fun fromKey(key: String?): ProjectIconOption =
            entries.firstOrNull { it.key.equals(key?.trim(), ignoreCase = true) } ?: FOLDER
    }
}

enum class ProjectColorOption(val key: String, val label: String, val hexArgb: Long) {
    EMERALD("emerald", "Emerald", 0xFF059669L),
    OCEAN("ocean", "Ocean", 0xFF0284C7L),
    INDIGO("indigo", "Indigo", 0xFF4F46E5L),
    AMBER("amber", "Amber", 0xFFD97706L),
    ROSE("rose", "Rose", 0xFFE11D48L),
    SLATE("slate", "Slate", 0xFF475569L);

    companion object {
        fun fromKey(key: String?): ProjectColorOption =
            entries.firstOrNull { it.key.equals(key?.trim(), ignoreCase = true) } ?: EMERALD
    }
}

data class Project(
    val id: String,
    val name: String,
    val description: String = "",
    val instructions: String = "",
    val iconKey: String = ProjectIconOption.FOLDER.key,
    val colorKey: String = ProjectColorOption.EMERALD.key,
    val createdAt: Long,
    val updatedAt: Long,
    val conversationCount: Int = 0,
    val fileCount: Int = 0
)

data class ChatAttachment(
    val id: String,
    val conversationId: String? = null,
    val messageId: String? = null,
    val projectId: String? = null,
    val fileName: String,
    val mimeType: String,
    val type: AttachmentType,
    val fileSizeBytes: Long,
    val localPath: String,
    val extractedText: String = "",
    val pageCount: Int = 0,
    val isScannedOrVisual: Boolean = false,
    val processingStatus: AttachmentProcessingStatus = AttachmentProcessingStatus.READY,
    val errorMessage: String? = null,
    val createdAt: Long = System.currentTimeMillis()
)

data class DocumentChunk(
    val id: String,
    val attachmentId: String,
    val projectId: String? = null,
    val pageNumber: Int,
    val sectionTitle: String = "",
    val content: String,
    val tokenEstimate: Int = 0
)

data class Conversation(
    val id: String,
    val subject: Subject,
    val title: String,
    val createdAt: Long,
    val updatedAt: Long,
    val lastMessagePreview: String = "",
    val projectId: String? = null
)

data class ChatMessage(
    val id: String,
    val conversationId: String,
    val role: MessageRole,
    val content: String,
    val timestamp: Long,
    val status: MessageStatus = MessageStatus.COMPLETE,
    val attachments: List<ChatAttachment> = emptyList()
)

enum class EducationalTool(
    val id: String,
    val label: String,
    val shortDescription: String,
    val promptDirective: String
) {
    EXPLAIN_LIKE_10(
        id = "explain_like_10",
        label = "Explain Like I'm 10",
        shortDescription = "Ultra-simple everyday explanation",
        promptDirective = "Explain this topic as if teaching a bright 10-year-old student. Use everyday analogies, very simple words, short sentences, and a fun real-life example."
    ),
    SIMPLE_ENGLISH(
        id = "simple_english",
        label = "Simple English",
        shortDescription = "Clear, easy-to-read English",
        promptDirective = "Explain clearly in very simple English. Avoid difficult jargon; whenever a technical term is needed, define it immediately in plain words with an example."
    ),
    MATH_SOLVER(
        id = "math_solver",
        label = "Step-by-Step Math Solver",
        shortDescription = "Detailed equations & verification",
        promptDirective = "Solve this mathematics problem step by step. Show the given data, formula used, every algebraic or arithmetic step, final boxed/clear answer, and a brief verification check. Never skip steps."
    ),
    HOMEWORK_HELPER(
        id = "homework_helper",
        label = "Homework Helper",
        shortDescription = "Guided hints + worked explanation",
        promptDirective = "Act as a supportive homework tutor. Break the question down into understandable parts, explain the concept needed, walk through the solution step by step, and highlight common mistakes to avoid."
    ),
    PRACTICE_QUESTIONS(
        id = "practice_questions",
        label = "Practice Questions",
        shortDescription = "Graded exercises with answer key",
        promptDirective = "Generate 6 well-structured practice questions progressing from easy to challenging on this topic, followed by a separate clearly formatted Answer Key with brief step-by-step solutions."
    ),
    QUIZ_GENERATOR(
        id = "quiz_generator",
        label = "Quiz Generator",
        shortDescription = "MCQs & short questions with answers",
        promptDirective = "Create an educational quiz with 5 Multiple Choice Questions (A–D) and 3 Short Answer Questions on this topic. Include a complete Answer Key with brief explanations at the end."
    ),
    ANSWER_VERIFICATION(
        id = "answer_verification",
        label = "Answer Verification",
        shortDescription = "Check student work & fix mistakes",
        promptDirective = "Carefully check the student's answer or solution step by step. Confirm what is correct, politely identify any error or misconception, explain why it happened, and show the corrected solution."
    ),
    CHAPTER_SUMMARIZER(
        id = "chapter_summarizer",
        label = "Chapter Summarizer",
        shortDescription = "Structured overview & key takeaways",
        promptDirective = "Create a clear, structured summary organized by headings: Overview, Key Concepts & Definitions, Important Formulas or Facts, and Quick Review Takeaways."
    ),
    IMPORTANT_QUESTIONS(
        id = "important_questions",
        label = "Important Questions",
        shortDescription = "Exam-focused key questions & answers",
        promptDirective = "List the most important exam-relevant short and long questions for this topic or document, along with clear, high-scoring model answers."
    ),
    FLASHCARDS(
        id = "flashcards",
        label = "Flashcard Generator",
        shortDescription = "Q&A study cards table",
        promptDirective = "Generate 8 concise study flashcards presented as a clean Markdown table with columns: Card #, Front (Question / Term), and Back (Clear Answer / Definition)."
    ),
    REVISION_NOTES(
        id = "revision_notes",
        label = "Revision Notes",
        shortDescription = "High-yield exam revision sheet",
        promptDirective = "Produce crisp, well-organized revision notes using headings, bullet points, comparison tables where helpful, key definitions, and memory tips."
    ),
    VOCABULARY_BUILDER(
        id = "vocabulary_builder",
        label = "Vocabulary Builder",
        shortDescription = "Words, meanings, synonyms & usage",
        promptDirective = "Present useful vocabulary for this topic in a clean table with columns: Word, Simple Meaning, Example Sentence, and Synonym/Usage Tip, plus 3 quick practice prompts."
    ),
    GRAMMAR_CORRECTION(
        id = "grammar_correction",
        label = "Grammar Correction",
        shortDescription = "Fix sentences & explain rules",
        promptDirective = "Check the user's English text carefully. Show: (1) Corrected Version, (2) List of Mistakes & Simple Grammar Rules Explained, and (3) A More Natural Way to Say It."
    ),
    CONVERSATION_PRACTICE(
        id = "conversation_practice",
        label = "English Conversation",
        shortDescription = "Interactive spoken dialogue coach",
        promptDirective = "Start or continue a friendly real-life English speaking practice dialogue on this topic. Keep your reply natural, give gentle speaking/pronunciation tips if needed, and ask a follow-up question for the student to answer."
    ),
    WORKSHEET_GENERATOR(
        id = "worksheet_generator",
        label = "Educational Worksheet",
        shortDescription = "Printable class worksheet + answer key",
        promptDirective = "Design a complete, printable educational worksheet with Title, Learning Objectives, Section A (Fill in the Blanks), Section B (Short Questions), Section C (Problem Solving / Application), and a Teacher Answer Key at the bottom."
    )
}

sealed interface GeminiServiceState {
    data object Checking : GeminiServiceState
    data class Online(
        val modelId: String,
        val provider: String,
        val rateLimitPerMinute: Int
    ) : GeminiServiceState
    data object Offline : GeminiServiceState
    data class Error(
        val message: String,
        val modelId: String = "gemini-3.1-flash-lite"
    ) : GeminiServiceState
}
