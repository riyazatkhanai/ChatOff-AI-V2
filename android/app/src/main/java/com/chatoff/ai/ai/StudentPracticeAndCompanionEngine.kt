package com.chatoff.ai.ai

import com.chatoff.ai.domain.model.ChatMessage
import com.chatoff.ai.domain.model.CompanionChatMessage
import com.chatoff.ai.domain.model.CompanionStudyMode
import com.chatoff.ai.domain.model.ExamQuestion
import com.chatoff.ai.domain.model.ExamQuestionType
import com.chatoff.ai.domain.model.LearningLanguageOption
import com.chatoff.ai.domain.model.MessageRole
import com.chatoff.ai.domain.model.MessageStatus
import com.chatoff.ai.domain.model.PracticeAnswerState
import com.chatoff.ai.domain.model.PracticeFormState
import com.chatoff.ai.domain.model.QuizQuestionTypeOption
import com.chatoff.ai.domain.model.QuizTimeLimitOption
import com.chatoff.ai.domain.model.StudentLearningZoneValidator
import com.chatoff.ai.domain.model.Subject
import com.chatoff.ai.domain.model.ValidatedQuizTestConfig

/**
 * AI Prompting & Instant Feedback Engine for:
 * - Module 03: Practice Zone (topic-focused practice drills with instant check & explanations)
 * - Module 05: AI Study Companion (multi-turn contextual student tutoring via AiChatClient)
 */
object StudentPracticeAndCompanionEngine {

    // =========================================================================
    // MODULE 03: PRACTICE ZONE
    // =========================================================================

    fun validatePracticeForm(form: PracticeFormState): Pair<ValidatedQuizTestConfig?, String?> {
        val level = if (form.educationLevel.requiresCustomInput) {
            form.customEducationLevel.trim()
        } else {
            form.educationLevel.displayLabel
        }
        if (level.isEmpty()) return null to "Please enter your custom class or education level."

        val board = if (form.educationBoard.supportsCustomInput && form.customEducationBoard.isNotBlank()) {
            form.customEducationBoard.trim()
        } else if (form.educationBoard.requiresCustomInput) {
            return null to "Please enter your curriculum or board name."
        } else {
            form.educationBoard.displayLabel
        }

        val subject = form.subject.trim()
        if (subject.length < 2) return null to "Please enter a valid subject name."

        val topic = form.topic.trim()
        if (topic.length < 2) return null to "Please enter the topic you want to practice."

        val safeCount = form.questionCount.coerceIn(3, 15)
        val config = ValidatedQuizTestConfig(
            effectiveEducationLevel = level,
            effectiveEducationBoard = board,
            subject = subject,
            topic = topic,
            questionCount = safeCount,
            effectiveDifficulty = form.difficultyOption.displayLabel,
            questionType = QuizQuestionTypeOption.MIXED_OBJECTIVE,
            totalMarks = safeCount,
            marksPerQuestionDisplay = StudentLearningZoneValidator.formatMarksPerQuestion(safeCount, safeCount),
            timeLimitMinutes = QuizTimeLimitOption.NO_LIMIT.minutes,
            timeLimitDisplay = QuizTimeLimitOption.NO_LIMIT.displayLabel,
            language = form.language,
            marksPerQuestion = 1.0,
            negativeMarkingEnabled = false,
            negativeMarkPenalty = 0.0,
            educationLevel = form.educationLevel,
            educationBoard = form.educationBoard
        )
        return config to null
    }

    fun buildPracticePrompt(config: ValidatedQuizTestConfig): QuizTestPromptPayload {
        // Practice Zone emphasizes fast, interactive objective questions (MCQ, True/False, Fill in the Blanks)
        val languageDirective = when (config.language) {
            LearningLanguageOption.ENGLISH ->
                "Write all questions, options, answers, and step-by-step explanations in clear English."
            LearningLanguageOption.HINDI ->
                "Write all questions, options, answers, and step-by-step explanations in clear academic Hindi (Devanagari script)."
            LearningLanguageOption.URDU ->
                "Write all questions, options, answers, and step-by-step explanations in clear academic Urdu (Urdu script)."
        }

        val systemInstructions = """
You are a patient student practice coach for CHATOFF AI Practice Zone.
Generate focused, curriculum-aligned topic drill questions with encouraging, crystal-clear explanations so the student learns immediately from every question.
RULES:
1. Output ONLY valid JSON (no markdown commentary outside JSON).
2. Generate EXACTLY ${config.questionCount} unique questions using types "MCQ", "TRUE_FALSE", and "FILL_IN_THE_BLANKS".
3. Use clean LaTeX (${'$'}...${'$'}) for mathematical expressions (double-escape backslashes in JSON).
4. $languageDirective
        """.trimIndent()

        val tfPair = StudentQuizTestEngine.localizedTrueFalseOptions(config.language)
        val userPrompt = """
Create a ${config.questionCount}-question Practice Drill as a single JSON object.

PRACTICE CONTEXT:
- Class / Level: ${config.effectiveEducationLevel}
- Board / Curriculum: ${config.effectiveEducationBoard}
- Subject: ${config.subject}
- Topic: ${config.topic}
- Difficulty: ${config.effectiveDifficulty}
- Language: ${config.language.displayLabel}

RULES:
- Mix "MCQ" (4 distinct options, correctAnswer matches one option), "TRUE_FALSE" (options: ["${tfPair[0]}", "${tfPair[1]}"]), and "FILL_IN_THE_BLANKS" (short exact missing word/value).
- Every question MUST have a helpful step-by-step "explanation".

JSON SCHEMA:
{
  "title": "${config.topic} — Practice Drill",
  "questions": [
    {
      "number": 1,
      "type": "MCQ",
      "text": "Question text",
      "options": ["Option 1", "Option 2", "Option 3", "Option 4"],
      "correctAnswer": "Option 1",
      "acceptableAnswers": [],
      "marks": 1,
      "explanation": "Why Option 1 is correct.",
      "difficulty": "${config.effectiveDifficulty}",
      "topic": "${config.topic}"
    }
  ]
}
Return ONLY the JSON object.
        """.trimIndent()

        return QuizTestPromptPayload(
            config = config,
            systemInstructions = systemInstructions,
            userPrompt = userPrompt,
            suggestedTitle = "${config.topic} — Practice Drill"
        )
    }

    fun parsePracticeQuestions(
        rawAiOutput: String,
        config: ValidatedQuizTestConfig,
        modelId: String = ""
    ): ParsedTestPaperResult = StudentQuizTestEngine.parseAndValidateTestPaper(
        rawAiOutput = rawAiOutput,
        config = config,
        modelId = modelId
    )

    fun evaluatePracticeAnswer(
        question: ExamQuestion,
        studentAnswer: String
    ): PracticeAnswerState {
        val trimmed = studentAnswer.trim()
        val isCorrect = when (question.type) {
            ExamQuestionType.MCQ ->
                StudentQuizTestEngine.isMcqAnswerCorrect(trimmed, question)
            ExamQuestionType.TRUE_FALSE -> {
                val sb = StudentQuizTestEngine.parseBooleanAnswer(trimmed)
                val cb = StudentQuizTestEngine.parseBooleanAnswer(question.correctAnswer)
                (sb != null && sb == cb) ||
                    StudentQuizTestEngine.normalizeComparison(trimmed) ==
                    StudentQuizTestEngine.normalizeComparison(question.correctAnswer)
            }
            ExamQuestionType.FILL_IN_THE_BLANKS ->
                StudentQuizTestEngine.isBlankAnswerCorrect(trimmed, question)
            else ->
                StudentQuizTestEngine.normalizeComparison(trimmed) ==
                    StudentQuizTestEngine.normalizeComparison(question.correctAnswer)
        }

        val feedback = if (isCorrect) {
            "Correct! ${question.explanation}"
        } else {
            "Not quite. Correct answer: ${question.correctAnswer}. ${question.explanation}"
        }

        return PracticeAnswerState(
            selectedAnswer = trimmed,
            isChecked = true,
            isCorrect = isCorrect,
            feedbackNote = feedback
        )
    }

    // =========================================================================
    // MODULE 05: AI STUDY COMPANION
    // =========================================================================

    fun buildCompanionSystemInstructions(
        educationLevel: String,
        educationBoard: String,
        subject: String,
        language: LearningLanguageOption,
        mode: CompanionStudyMode
    ): String {
        val langRule = when (language) {
            LearningLanguageOption.ENGLISH ->
                "Respond in clear, encouraging academic English."
            LearningLanguageOption.HINDI ->
                "Respond in clear, encouraging academic Hindi using Devanagari script (देवनागरी)."
            LearningLanguageOption.URDU ->
                "Respond in clear, encouraging academic Urdu using natural Urdu script (اردو)."
        }

        return """
You are CHATOFF AI's dedicated Student Study Companion — a warm, patient, curriculum-aligned personal tutor.

STUDENT CONTEXT:
- Class / Education Level: ${educationLevel.ifBlank { "Class 8" }}
- Board / Curriculum: ${educationBoard.ifBlank { "CBSE" }}
- Subject Focus: ${subject.ifBlank { "General Studies" }}
- Study Mode: ${mode.displayLabel} — ${mode.promptGuidance}

TEACHING RULES:
1. $langRule
2. Match depth, vocabulary, and syllabus expectations to ${educationLevel.ifBlank { "Class 8" }} (${educationBoard.ifBlank { "CBSE" }}).
3. Use clean Markdown headings, bullet points, and LaTeX math (${'$'}...${'$'} inline, ${'$'}${'$'}...${'$'}${'$'} display) whenever showing formulas or derivations.
4. Never fabricate official exam claims. Always verify arithmetic and scientific facts before answering.
5. Keep explanations clear, structured, and easy to read on a mobile screen.
        """.trimIndent()
    }

    fun buildCompanionAiRequest(
        sessionId: String,
        educationLevel: String,
        educationBoard: String,
        subject: String,
        language: LearningLanguageOption,
        mode: CompanionStudyMode,
        priorMessages: List<CompanionChatMessage>,
        newUserPrompt: String
    ): AiChatRequest {
        val systemInstructions = buildCompanionSystemInstructions(
            educationLevel = educationLevel,
            educationBoard = educationBoard,
            subject = subject,
            language = language,
            mode = mode
        )
        val mappedHistory = priorMessages.takeLast(16).map { msg ->
            ChatMessage(
                id = msg.id,
                conversationId = sessionId,
                role = if (msg.isUser) MessageRole.USER else MessageRole.ASSISTANT,
                content = msg.content,
                timestamp = msg.timestamp,
                status = MessageStatus.COMPLETE
            )
        }
        return AiChatRequest(
            subject = Subject.START_NEW_CHAT,
            priorMessages = mappedHistory,
            userPrompt = newUserPrompt.trim(),
            attachments = emptyList(),
            projectInstructions = systemInstructions,
            projectRetrievedContext = null,
            educationalTool = null
        )
    }
}
