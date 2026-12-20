package com.chatoff.ai.ai

import com.chatoff.ai.domain.model.CompletedTestAttempt
import com.chatoff.ai.domain.model.EvaluationStatus
import com.chatoff.ai.domain.model.ExamMatchPair
import com.chatoff.ai.domain.model.ExamQuestion
import com.chatoff.ai.domain.model.ExamQuestionType
import com.chatoff.ai.domain.model.GeneratedTestPaper
import com.chatoff.ai.domain.model.LearningLanguageOption
import com.chatoff.ai.domain.model.QuestionEvaluation
import com.chatoff.ai.domain.model.QuizQuestionTypeOption
import com.chatoff.ai.domain.model.StudentQuestionAnswer
import com.chatoff.ai.domain.model.ValidatedQuizTestConfig
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale
import java.util.UUID
import kotlin.math.abs
import kotlin.math.roundToInt

data class QuizTestPromptPayload(
    val config: ValidatedQuizTestConfig,
    val systemInstructions: String,
    val userPrompt: String,
    val suggestedTitle: String
)

data class ParsedTestPaperResult(
    val paper: GeneratedTestPaper?,
    val requestedCount: Int,
    val parsedCount: Int,
    val droppedCount: Int,
    val isComplete: Boolean,
    val warningMessage: String? = null,
    val errorMessage: String? = null
)

data class ShortAnswerGradeResult(
    val questionId: String,
    val status: EvaluationStatus,
    val marksAwarded: Double,
    val feedbackNote: String
)

/**
 * Production examination engine for CHATOFF AI Student Learning Zone Module 02 (Quiz & Test).
 *
 * Handles:
 * - Curriculum-aligned JSON prompt generation (English, Hindi, Urdu + LaTeX math)
 * - Strict JSON extraction, malformed/duplicate rejection, and question normalization
 * - Deterministic objective grading (MCQ, True/False, Fill in the Blanks, Match the Following)
 * - Optional negative marking (wrong answers only; never unanswered)
 * - AI rubric grading for Short Answer questions with honest PENDING_AI_EVALUATION fallback
 * - Publication-quality Markdown composition for PDF & DOCX export (Question Paper, Answer Key, Result Report)
 */
object StudentQuizTestEngine {

    fun buildTitle(config: ValidatedQuizTestConfig): String =
        "${config.topic} — ${config.subject} Test"

    fun buildPrompt(config: ValidatedQuizTestConfig): QuizTestPromptPayload {
        val allowedTypes = resolveAllowedTypes(config.questionType)
        val allowedTypesSchema = allowedTypes.joinToString(", ") { "\"${it.name}\"" }
        val marksPerQ = round2(config.totalMarks.toDouble() / config.questionCount.coerceAtLeast(1).toDouble())
        val languageDirective = when (config.language) {
            LearningLanguageOption.ENGLISH ->
                "Write ALL questions, options, match items, answers, and explanations in clear academic English."
            LearningLanguageOption.HINDI ->
                "Write ALL questions, options, match items, answers, and explanations in natural academic Hindi using Devanagari script (देवनागरी). Keep standard scientific/mathematical symbols and LaTeX formulas clean."
            LearningLanguageOption.URDU ->
                "Write ALL questions, options, match items, answers, and explanations in natural academic Urdu using authentic Urdu script (اردو). Keep standard mathematical equations in clean LaTeX."
        }

        val typeRules = buildString {
            appendLine("Allowed question types for \"type\": $allowedTypesSchema.")
            if (allowedTypes.size > 1) {
                appendLine("Distribute questions evenly across all allowed types.")
            }
            if (ExamQuestionType.MCQ in allowedTypes) {
                appendLine("- For MCQ: provide exactly 4 distinct plausible options in \"options\" (without A)/B) prefixes). \"correctAnswer\" MUST exactly equal one of the 4 strings in \"options\".")
            }
            if (ExamQuestionType.TRUE_FALSE in allowedTypes) {
                val tfPair = localizedTrueFalseOptions(config.language)
                appendLine("- For TRUE_FALSE: set \"options\" to [\"${tfPair[0]}\", \"${tfPair[1]}\"] and \"correctAnswer\" to exactly one of them.")
            }
            if (ExamQuestionType.FILL_IN_THE_BLANKS in allowedTypes) {
                appendLine("- For FILL_IN_THE_BLANKS: include \"_____\" in \"text\", set \"options\" to [], put the concise exact missing term/value in \"correctAnswer\", and provide valid alternate spellings/synonyms in \"acceptableAnswers\".")
            }
            if (ExamQuestionType.MATCH_THE_FOLLOWING in allowedTypes) {
                appendLine("- For MATCH_THE_FOLLOWING: provide 4 pairs in \"matchPairs\": [{\"left\":\"...\",\"right\":\"...\"}]. Every left and right value must be unique and non-empty. Put a concise mapping summary in \"correctAnswer\".")
            }
            if (ExamQuestionType.SHORT_ANSWER in allowedTypes) {
                appendLine("- For SHORT_ANSWER: write a clear focused 2–4 sentence question, set \"options\" to [], and provide a concise accurate marking-scheme model answer in \"correctAnswer\".")
            }
        }

        val systemInstructions = """
You are an expert educational examination paper setter for CHATOFF AI Student Learning Zone.
You generate ORIGINAL, syllabus-aligned assessment questions tailored to the student's class, curriculum board, subject, topic, difficulty, and language.
CRITICAL INTEGRITY RULES:
1. NEVER claim questions are official past-year board papers or leaked papers. Frame everything strictly as curriculum-aligned practice assessment questions.
2. Output ONLY valid JSON — no markdown prose, no commentary, no apology text before or after the JSON object.
3. Generate EXACTLY ${config.questionCount} unique, non-duplicate, factually accurate questions.
4. For mathematical/scientific formulas, use clean LaTeX inline (${'$'}...${'$'}) inside JSON strings (remember to double-escape backslashes in JSON, e.g. "\\frac{1}{2}").
5. Every question MUST include a clear, student-friendly "explanation" explaining why the correct answer is right.
6. $languageDirective
        """.trimIndent()

        val userPrompt = """
Generate a complete examination paper as a single JSON object with the exact schema below.

EXAM SPECIFICATION:
- Class / Level: ${config.effectiveEducationLevel}
- Board / Curriculum: ${config.effectiveEducationBoard}
- Subject: ${config.subject}
- Topic / Chapter: ${config.topic}
- Language: ${config.language.displayLabel}
- Total Questions Required: ${config.questionCount}
- Difficulty Level: ${config.effectiveDifficulty}
- Question Format: ${config.questionType.displayLabel}
- Total Marks: ${config.totalMarks} (approx. $marksPerQ marks per question)
- Time Limit: ${config.timeLimitDisplay}
- Negative Marking: ${if (config.negativeMarkingEnabled) "Yes (-${formatMarks(config.negativeMarkPenalty)} per wrong answer)" else "No"}

QUESTION TYPE RULES:
$typeRules

REQUIRED JSON SCHEMA:
{
  "title": "${buildTitle(config)}",
  "questions": [
    {
      "number": 1,
      "type": "${allowedTypes.first().name}",
      "text": "Question prompt here",
      "options": ["Option 1", "Option 2", "Option 3", "Option 4"],
      "matchPairs": [{"left": "Item A", "right": "Match A"}],
      "correctAnswer": "Exact correct answer",
      "acceptableAnswers": ["Optional synonym or alternate form"],
      "marks": $marksPerQ,
      "explanation": "Clear step-by-step explanation of the correct answer.",
      "difficulty": "${config.effectiveDifficulty}",
      "topic": "${config.topic}"
    }
  ]
}

Return ONLY the JSON object now. Ensure "questions" has exactly ${config.questionCount} distinct items.
        """.trimIndent()

        return QuizTestPromptPayload(
            config = config,
            systemInstructions = systemInstructions,
            userPrompt = userPrompt,
            suggestedTitle = buildTitle(config)
        )
    }

    fun resolveAllowedTypes(option: QuizQuestionTypeOption): List<ExamQuestionType> = when (option) {
        QuizQuestionTypeOption.MCQ -> listOf(ExamQuestionType.MCQ)
        QuizQuestionTypeOption.TRUE_FALSE -> listOf(ExamQuestionType.TRUE_FALSE)
        QuizQuestionTypeOption.FILL_IN_THE_BLANKS -> listOf(ExamQuestionType.FILL_IN_THE_BLANKS)
        QuizQuestionTypeOption.MATCH_THE_FOLLOWING -> listOf(ExamQuestionType.MATCH_THE_FOLLOWING)
        QuizQuestionTypeOption.SHORT_ANSWER -> listOf(ExamQuestionType.SHORT_ANSWER)
        QuizQuestionTypeOption.MIXED_OBJECTIVE -> listOf(
            ExamQuestionType.MCQ,
            ExamQuestionType.TRUE_FALSE,
            ExamQuestionType.FILL_IN_THE_BLANKS,
            ExamQuestionType.MATCH_THE_FOLLOWING
        )
        QuizQuestionTypeOption.MIXED_ALL -> listOf(
            ExamQuestionType.MCQ,
            ExamQuestionType.TRUE_FALSE,
            ExamQuestionType.FILL_IN_THE_BLANKS,
            ExamQuestionType.MATCH_THE_FOLLOWING,
            ExamQuestionType.SHORT_ANSWER
        )
    }

    fun localizedTrueFalseOptions(language: LearningLanguageOption): List<String> = when (language) {
        LearningLanguageOption.ENGLISH -> listOf("True", "False")
        LearningLanguageOption.HINDI -> listOf("सही (True)", "गलत (False)")
        LearningLanguageOption.URDU -> listOf("درست (True)", "غلط (False)")
    }

    fun parseAndValidateTestPaper(
        rawAiOutput: String,
        config: ValidatedQuizTestConfig,
        modelId: String = ""
    ): ParsedTestPaperResult {
        val jsonPayload = extractJsonBlock(rawAiOutput)
            ?: return ParsedTestPaperResult(
                paper = null,
                requestedCount = config.questionCount,
                parsedCount = 0,
                droppedCount = 0,
                isComplete = false,
                errorMessage = "Could not read a valid structured question paper from the AI response. Please tap Retry."
            )

        val rootQuestionsArray: JSONArray
        var paperTitle = buildTitle(config)

        try {
            if (jsonPayload.startsWith("[")) {
                rootQuestionsArray = JSONArray(jsonPayload)
            } else {
                val root = JSONObject(jsonPayload)
                val rawTitle = root.optString("title", "").trim()
                if (rawTitle.isNotEmpty()) paperTitle = rawTitle
                rootQuestionsArray = root.optJSONArray("questions")
                    ?: root.optJSONArray("items")
                    ?: root.optJSONArray("quiz")
                    ?: return ParsedTestPaperResult(
                        paper = null,
                        requestedCount = config.questionCount,
                        parsedCount = 0,
                        droppedCount = 0,
                        isComplete = false,
                        errorMessage = "The generated response did not include a questions list. Please tap Retry."
                    )
            }
        } catch (t: Throwable) {
            return ParsedTestPaperResult(
                paper = null,
                requestedCount = config.questionCount,
                parsedCount = 0,
                droppedCount = 0,
                isComplete = false,
                errorMessage = "The AI returned malformed exam JSON (${t.message ?: "parse error"}). Please tap Retry."
            )
        }

        val allowedTypes = resolveAllowedTypes(config.questionType).toSet()
        val seenStems = HashSet<String>()
        val validQuestions = ArrayList<ExamQuestion>()
        var droppedCount = 0

        for (index in 0 until rootQuestionsArray.length()) {
            val obj = rootQuestionsArray.optJSONObject(index)
            if (obj == null) {
                droppedCount++
                continue
            }

            val normalized = parseSingleQuestion(
                obj = obj,
                ordinal = validQuestions.size + 1,
                allowedTypes = allowedTypes,
                config = config
            )
            if (normalized == null) {
                droppedCount++
                continue
            }

            val stemKey = normalizeStemForDedup(normalized.text)
            if (stemKey.isEmpty() || !seenStems.add(stemKey)) {
                droppedCount++
                continue
            }

            validQuestions.add(normalized)
            if (validQuestions.size >= config.questionCount) break
        }

        if (validQuestions.isEmpty()) {
            return ParsedTestPaperResult(
                paper = null,
                requestedCount = config.questionCount,
                parsedCount = 0,
                droppedCount = droppedCount,
                isComplete = false,
                errorMessage = "No valid questions could be extracted from the AI output. Please tap Retry."
            )
        }

        // Normalize marks so totalMarks matches the student's requested exam configuration proportionally
        val targetTotalMarks = config.totalMarks.toDouble().coerceAtLeast(validQuestions.size.toDouble())
        val uniformMarks = round2(targetTotalMarks / validQuestions.size.toDouble())
        val finalQuestions = validQuestions.mapIndexed { idx, q ->
            q.copy(
                number = idx + 1,
                marks = uniformMarks
            )
        }
        val effectiveTotalMarks = round2(finalQuestions.sumOf { it.marks })

        val isComplete = finalQuestions.size >= config.questionCount
        val warningMessage = when {
            !isComplete -> "Generated ${finalQuestions.size} of ${config.questionCount} requested valid questions" +
                if (droppedCount > 0) " ($droppedCount malformed or duplicate items were removed)." else "."
            droppedCount > 0 -> "$droppedCount duplicate or malformed items were automatically cleaned."
            else -> null
        }

        val paper = GeneratedTestPaper(
            id = UUID.randomUUID().toString(),
            title = paperTitle,
            educationLevel = config.effectiveEducationLevel,
            educationBoard = config.effectiveEducationBoard,
            subject = config.subject,
            topic = config.topic,
            language = config.language,
            difficulty = config.effectiveDifficulty,
            questionTypeLabel = config.questionType.displayLabel,
            totalMarks = effectiveTotalMarks,
            marksPerQuestion = uniformMarks,
            negativeMarkingEnabled = config.negativeMarkingEnabled,
            negativeMarkPenalty = if (config.negativeMarkingEnabled) config.negativeMarkPenalty else 0.0,
            timeLimitMinutes = config.timeLimitMinutes,
            questions = finalQuestions,
            modelId = modelId,
            createdAt = System.currentTimeMillis()
        )

        return ParsedTestPaperResult(
            paper = paper,
            requestedCount = config.questionCount,
            parsedCount = finalQuestions.size,
            droppedCount = droppedCount,
            isComplete = isComplete,
            warningMessage = warningMessage
        )
    }

    private fun parseSingleQuestion(
        obj: JSONObject,
        ordinal: Int,
        allowedTypes: Set<ExamQuestionType>,
        config: ValidatedQuizTestConfig
    ): ExamQuestion? {
        val rawText = (obj.optString("text", "").ifBlank { obj.optString("question", "") }).trim()
        if (rawText.length < 4) return null

        val parsedType = ExamQuestionType.fromRaw(obj.optString("type", ""))
        val effectiveType = if (parsedType in allowedTypes) parsedType else allowedTypes.first()

        val rawCorrect = obj.optString("correctAnswer", "").ifBlank { obj.optString("answer", "") }.trim()
        val explanation = obj.optString("explanation", "").trim()
            .ifEmpty { "Review the concept for ${config.topic} in ${config.subject}." }
        val difficulty = obj.optString("difficulty", config.effectiveDifficulty).trim()
            .ifEmpty { config.effectiveDifficulty }
        val topic = obj.optString("topic", config.topic).trim().ifEmpty { config.topic }

        val acceptableAnswers = ArrayList<String>()
        val accArr = obj.optJSONArray("acceptableAnswers")
        if (accArr != null) {
            for (i in 0 until accArr.length()) {
                val item = accArr.optString(i, "").trim()
                if (item.isNotEmpty()) acceptableAnswers.add(item)
            }
        }

        val rawOptions = ArrayList<String>()
        val optArr = obj.optJSONArray("options")
        if (optArr != null) {
            for (i in 0 until optArr.length()) {
                val cleaned = cleanOptionPrefix(optArr.optString(i, "").trim())
                if (cleaned.isNotEmpty() && rawOptions.none { it.equals(cleaned, ignoreCase = true) }) {
                    rawOptions.add(cleaned)
                }
            }
        }

        return when (effectiveType) {
            ExamQuestionType.MCQ -> {
                if (rawOptions.size < 2) return null
                val resolvedCorrect = resolveMcqCorrectAnswer(rawCorrect, rawOptions) ?: return null
                ExamQuestion(
                    id = "q_${ordinal}_${UUID.randomUUID().toString().take(8)}",
                    number = ordinal,
                    text = rawText,
                    type = ExamQuestionType.MCQ,
                    options = rawOptions.take(6),
                    correctAnswer = resolvedCorrect,
                    acceptableAnswers = acceptableAnswers,
                    marks = 1.0,
                    explanation = explanation,
                    difficulty = difficulty,
                    topic = topic
                )
            }

            ExamQuestionType.TRUE_FALSE -> {
                val tfOptions = localizedTrueFalseOptions(config.language)
                val boolVal = parseBooleanAnswer(rawCorrect) ?: return null
                val resolvedCorrect = if (boolVal) tfOptions[0] else tfOptions[1]
                ExamQuestion(
                    id = "q_${ordinal}_${UUID.randomUUID().toString().take(8)}",
                    number = ordinal,
                    text = rawText,
                    type = ExamQuestionType.TRUE_FALSE,
                    options = tfOptions,
                    correctAnswer = resolvedCorrect,
                    acceptableAnswers = if (boolVal) listOf("True", "सही", "درست") else listOf("False", "गलत", "غلط"),
                    marks = 1.0,
                    explanation = explanation,
                    difficulty = difficulty,
                    topic = topic
                )
            }

            ExamQuestionType.FILL_IN_THE_BLANKS -> {
                if (rawCorrect.isEmpty()) return null
                ExamQuestion(
                    id = "q_${ordinal}_${UUID.randomUUID().toString().take(8)}",
                    number = ordinal,
                    text = rawText,
                    type = ExamQuestionType.FILL_IN_THE_BLANKS,
                    options = emptyList(),
                    correctAnswer = rawCorrect,
                    acceptableAnswers = acceptableAnswers,
                    marks = 1.0,
                    explanation = explanation,
                    difficulty = difficulty,
                    topic = topic
                )
            }

            ExamQuestionType.MATCH_THE_FOLLOWING -> {
                val pairs = ArrayList<ExamMatchPair>()
                val pairsArr = obj.optJSONArray("matchPairs")
                if (pairsArr != null) {
                    val seenLeft = HashSet<String>()
                    val seenRight = HashSet<String>()
                    for (i in 0 until pairsArr.length()) {
                        val pObj = pairsArr.optJSONObject(i) ?: continue
                        val left = pObj.optString("left", "").trim()
                        val right = pObj.optString("right", "").trim()
                        if (left.isNotEmpty() && right.isNotEmpty() &&
                            seenLeft.add(left.lowercase(Locale.ROOT)) &&
                            seenRight.add(right.lowercase(Locale.ROOT))
                        ) {
                            pairs.add(ExamMatchPair(left = left, right = right))
                        }
                    }
                }
                if (pairs.size < 2) return null
                val shuffledRights = deterministicDerange(pairs.map { it.right }, seed = ordinal)
                val summaryAnswer = pairs.joinToString("; ") { "${it.left} -> ${it.right}" }
                ExamQuestion(
                    id = "q_${ordinal}_${UUID.randomUUID().toString().take(8)}",
                    number = ordinal,
                    text = rawText,
                    type = ExamQuestionType.MATCH_THE_FOLLOWING,
                    matchPairs = pairs,
                    matchRightChoices = shuffledRights,
                    correctAnswer = summaryAnswer,
                    marks = 1.0,
                    explanation = explanation,
                    difficulty = difficulty,
                    topic = topic
                )
            }

            ExamQuestionType.SHORT_ANSWER -> {
                if (rawCorrect.isEmpty()) return null
                ExamQuestion(
                    id = "q_${ordinal}_${UUID.randomUUID().toString().take(8)}",
                    number = ordinal,
                    text = rawText,
                    type = ExamQuestionType.SHORT_ANSWER,
                    options = emptyList(),
                    correctAnswer = rawCorrect,
                    acceptableAnswers = acceptableAnswers,
                    marks = 1.0,
                    explanation = explanation,
                    difficulty = difficulty,
                    topic = topic
                )
            }
        }
    }

    // -------------------------------------------------------------------------
    // Short Answer AI Rubric Evaluation Prompt & Parser
    // -------------------------------------------------------------------------

    fun buildShortAnswerGradingPrompt(
        paper: GeneratedTestPaper,
        shortAnswerResponses: List<Pair<ExamQuestion, String>>
    ): Pair<String, String> {
        val systemInstructions = """
You are a fair, accurate academic examiner for CHATOFF AI.
Grade each student short answer against the provided model answer and maximum marks.
RULES:
1. Award full marks (status: "CORRECT") when the core concept and key facts are accurate, even if worded differently.
2. Award partial marks (status: "PARTIAL") when the answer is partially right or missing key details.
3. Award 0 marks (status: "INCORRECT") when the answer is factually wrong, irrelevant, or nonsensical.
4. Output ONLY valid JSON in the exact schema requested. Write brief constructive feedback in ${paper.language.displayLabel}.
        """.trimIndent()

        val itemsArray = JSONArray()
        shortAnswerResponses.forEach { (q, answer) ->
            itemsArray.put(
                JSONObject().apply {
                    put("questionId", q.id)
                    put("question", q.text)
                    put("modelAnswer", q.correctAnswer)
                    put("maxMarks", q.marks)
                    put("studentAnswer", answer)
                }
            )
        }

        val userPrompt = """
Grade these short-answer student responses for ${paper.subject} (${paper.topic}, ${paper.educationLevel}, ${paper.educationBoard}).

INPUT ITEMS:
${itemsArray.toString(2)}

OUTPUT JSON SCHEMA:
{
  "grades": [
    {
      "questionId": "q_id",
      "status": "CORRECT | PARTIAL | INCORRECT",
      "marksAwarded": 1.0,
      "feedbackNote": "Brief 1-sentence justification"
    }
  ]
}
Return ONLY the JSON object.
        """.trimIndent()

        return systemInstructions to userPrompt
    }

    fun parseShortAnswerGrades(
        rawAiOutput: String,
        questionsById: Map<String, ExamQuestion>
    ): Map<String, ShortAnswerGradeResult> {
        val jsonPayload = extractJsonBlock(rawAiOutput) ?: return emptyMap()
        val result = LinkedHashMap<String, ShortAnswerGradeResult>()
        try {
            val gradesArray = if (jsonPayload.startsWith("[")) {
                JSONArray(jsonPayload)
            } else {
                JSONObject(jsonPayload).optJSONArray("grades") ?: return emptyMap()
            }

            for (i in 0 until gradesArray.length()) {
                val obj = gradesArray.optJSONObject(i) ?: continue
                val qId = obj.optString("questionId", "").trim()
                val question = questionsById[qId] ?: continue
                val rawStatus = obj.optString("status", "").trim().uppercase(Locale.ROOT)
                val status = when (rawStatus) {
                    "CORRECT" -> EvaluationStatus.CORRECT
                    "PARTIAL", "PARTIALLY_CORRECT" -> EvaluationStatus.PARTIAL
                    "INCORRECT", "WRONG" -> EvaluationStatus.INCORRECT
                    else -> continue
                }
                val rawMarks = obj.optDouble("marksAwarded", Double.NaN)
                val clampedMarks = when {
                    !rawMarks.isNaN() -> round2(rawMarks.coerceIn(0.0, question.marks))
                    status == EvaluationStatus.CORRECT -> question.marks
                    status == EvaluationStatus.PARTIAL -> round2(question.marks * 0.5)
                    else -> 0.0
                }
                val note = obj.optString("feedbackNote", "").trim()
                result[qId] = ShortAnswerGradeResult(
                    questionId = qId,
                    status = status,
                    marksAwarded = clampedMarks,
                    feedbackNote = note
                )
            }
        } catch (_: Throwable) {
            return emptyMap()
        }
        return result
    }

    // -------------------------------------------------------------------------
    // Honest Evaluation & Scoring Engine
    // -------------------------------------------------------------------------

    fun evaluateTestAttempt(
        paper: GeneratedTestPaper,
        answersByQuestionId: Map<String, StudentQuestionAnswer>,
        timeTakenSeconds: Long,
        shortAnswerRubricResults: Map<String, ShortAnswerGradeResult> = emptyMap()
    ): CompletedTestAttempt {
        val evaluations = ArrayList<QuestionEvaluation>(paper.questions.size)
        var correctCount = 0
        var incorrectCount = 0
        var unansweredCount = 0
        var pendingCount = 0
        var netMarks = 0.0

        val negativePenalty = if (paper.negativeMarkingEnabled && paper.negativeMarkPenalty > 0.0) {
            paper.negativeMarkPenalty
        } else {
            0.0
        }

        paper.questions.forEach { question ->
            val answer = answersByQuestionId[question.id]
            val answered = answer?.isAnswered(question) == true
            val studentDisplay = answer?.displayAnswer(question) ?: "Not Answered"

            if (!answered) {
                unansweredCount++
                evaluations.add(
                    QuestionEvaluation(
                        questionId = question.id,
                        questionNumber = question.number,
                        questionText = question.text,
                        questionType = question.type,
                        studentAnswerDisplay = "Not Answered",
                        correctAnswerDisplay = question.correctAnswer,
                        status = EvaluationStatus.UNANSWERED,
                        marksAwarded = 0.0,
                        maxMarks = question.marks,
                        explanation = question.explanation,
                        evaluationNote = "No answer submitted (no negative marks deducted)."
                    )
                )
                return@forEach
            }

            when (question.type) {
                ExamQuestionType.MCQ -> {
                    val isRight = isMcqAnswerCorrect(answer.selectedText, question)
                    if (isRight) {
                        correctCount++
                        netMarks += question.marks
                        evaluations.add(
                            QuestionEvaluation(
                                questionId = question.id,
                                questionNumber = question.number,
                                questionText = question.text,
                                questionType = question.type,
                                studentAnswerDisplay = studentDisplay,
                                correctAnswerDisplay = question.correctAnswer,
                                status = EvaluationStatus.CORRECT,
                                marksAwarded = question.marks,
                                maxMarks = question.marks,
                                explanation = question.explanation
                            )
                        )
                    } else {
                        incorrectCount++
                        val awarded = if (negativePenalty > 0.0) -negativePenalty else 0.0
                        netMarks += awarded
                        evaluations.add(
                            QuestionEvaluation(
                                questionId = question.id,
                                questionNumber = question.number,
                                questionText = question.text,
                                questionType = question.type,
                                studentAnswerDisplay = studentDisplay,
                                correctAnswerDisplay = question.correctAnswer,
                                status = EvaluationStatus.INCORRECT,
                                marksAwarded = round2(awarded),
                                maxMarks = question.marks,
                                explanation = question.explanation,
                                evaluationNote = if (negativePenalty > 0.0) {
                                    "Negative marking applied (-${formatMarks(negativePenalty)})."
                                } else {
                                    ""
                                }
                            )
                        )
                    }
                }

                ExamQuestionType.TRUE_FALSE -> {
                    val studentBool = parseBooleanAnswer(answer.selectedText)
                    val correctBool = parseBooleanAnswer(question.correctAnswer)
                    val isRight = (studentBool != null && studentBool == correctBool) ||
                        normalizeComparison(answer.selectedText) == normalizeComparison(question.correctAnswer)
                    if (isRight) {
                        correctCount++
                        netMarks += question.marks
                        evaluations.add(
                            QuestionEvaluation(
                                questionId = question.id,
                                questionNumber = question.number,
                                questionText = question.text,
                                questionType = question.type,
                                studentAnswerDisplay = studentDisplay,
                                correctAnswerDisplay = question.correctAnswer,
                                status = EvaluationStatus.CORRECT,
                                marksAwarded = question.marks,
                                maxMarks = question.marks,
                                explanation = question.explanation
                            )
                        )
                    } else {
                        incorrectCount++
                        val awarded = if (negativePenalty > 0.0) -negativePenalty else 0.0
                        netMarks += awarded
                        evaluations.add(
                            QuestionEvaluation(
                                questionId = question.id,
                                questionNumber = question.number,
                                questionText = question.text,
                                questionType = question.type,
                                studentAnswerDisplay = studentDisplay,
                                correctAnswerDisplay = question.correctAnswer,
                                status = EvaluationStatus.INCORRECT,
                                marksAwarded = round2(awarded),
                                maxMarks = question.marks,
                                explanation = question.explanation,
                                evaluationNote = if (negativePenalty > 0.0) {
                                    "Negative marking applied (-${formatMarks(negativePenalty)})."
                                } else {
                                    ""
                                }
                            )
                        )
                    }
                }

                ExamQuestionType.FILL_IN_THE_BLANKS -> {
                    val isRight = isBlankAnswerCorrect(answer.selectedText, question)
                    if (isRight) {
                        correctCount++
                        netMarks += question.marks
                        evaluations.add(
                            QuestionEvaluation(
                                questionId = question.id,
                                questionNumber = question.number,
                                questionText = question.text,
                                questionType = question.type,
                                studentAnswerDisplay = studentDisplay,
                                correctAnswerDisplay = question.correctAnswer,
                                status = EvaluationStatus.CORRECT,
                                marksAwarded = question.marks,
                                maxMarks = question.marks,
                                explanation = question.explanation
                            )
                        )
                    } else {
                        incorrectCount++
                        val awarded = if (negativePenalty > 0.0) -negativePenalty else 0.0
                        netMarks += awarded
                        evaluations.add(
                            QuestionEvaluation(
                                questionId = question.id,
                                questionNumber = question.number,
                                questionText = question.text,
                                questionType = question.type,
                                studentAnswerDisplay = studentDisplay,
                                correctAnswerDisplay = question.correctAnswer,
                                status = EvaluationStatus.INCORRECT,
                                marksAwarded = round2(awarded),
                                maxMarks = question.marks,
                                explanation = question.explanation,
                                evaluationNote = if (negativePenalty > 0.0) {
                                    "Negative marking applied (-${formatMarks(negativePenalty)})."
                                } else {
                                    ""
                                }
                            )
                        )
                    }
                }

                ExamQuestionType.MATCH_THE_FOLLOWING -> {
                    val allMatched = question.matchPairs.isNotEmpty() && question.matchPairs.all { pair ->
                        val chosen = answer.matchSelections[pair.left].orEmpty()
                        normalizeComparison(chosen) == normalizeComparison(pair.right)
                    }
                    if (allMatched) {
                        correctCount++
                        netMarks += question.marks
                        evaluations.add(
                            QuestionEvaluation(
                                questionId = question.id,
                                questionNumber = question.number,
                                questionText = question.text,
                                questionType = question.type,
                                studentAnswerDisplay = studentDisplay,
                                correctAnswerDisplay = question.correctAnswer,
                                status = EvaluationStatus.CORRECT,
                                marksAwarded = question.marks,
                                maxMarks = question.marks,
                                explanation = question.explanation
                            )
                        )
                    } else {
                        val matchedPairs = question.matchPairs.count { pair ->
                            normalizeComparison(answer.matchSelections[pair.left].orEmpty()) ==
                                normalizeComparison(pair.right)
                        }
                        incorrectCount++
                        val awarded = if (negativePenalty > 0.0) -negativePenalty else 0.0
                        netMarks += awarded
                        evaluations.add(
                            QuestionEvaluation(
                                questionId = question.id,
                                questionNumber = question.number,
                                questionText = question.text,
                                questionType = question.type,
                                studentAnswerDisplay = studentDisplay,
                                correctAnswerDisplay = question.correctAnswer,
                                status = EvaluationStatus.INCORRECT,
                                marksAwarded = round2(awarded),
                                maxMarks = question.marks,
                                explanation = question.explanation,
                                evaluationNote = "$matchedPairs of ${question.matchPairs.size} pairs matched correctly." +
                                    if (negativePenalty > 0.0) " Negative marking applied (-${formatMarks(negativePenalty)})." else ""
                            )
                        )
                    }
                }

                ExamQuestionType.SHORT_ANSWER -> {
                    val rubric = shortAnswerRubricResults[question.id]
                    if (rubric != null) {
                        when (rubric.status) {
                            EvaluationStatus.CORRECT -> {
                                correctCount++
                                netMarks += rubric.marksAwarded
                            }
                            EvaluationStatus.PARTIAL -> {
                                netMarks += rubric.marksAwarded
                                // Count partial separately from pure correct/incorrect; do not apply negative penalty
                            }
                            EvaluationStatus.INCORRECT -> {
                                incorrectCount++
                                val awarded = if (negativePenalty > 0.0) -negativePenalty else 0.0
                                netMarks += awarded
                                evaluations.add(
                                    QuestionEvaluation(
                                        questionId = question.id,
                                        questionNumber = question.number,
                                        questionText = question.text,
                                        questionType = question.type,
                                        studentAnswerDisplay = studentDisplay,
                                        correctAnswerDisplay = question.correctAnswer,
                                        status = EvaluationStatus.INCORRECT,
                                        marksAwarded = round2(awarded),
                                        maxMarks = question.marks,
                                        explanation = question.explanation,
                                        evaluationNote = rubric.feedbackNote.ifBlank {
                                            if (negativePenalty > 0.0) "Incorrect (-${formatMarks(negativePenalty)})." else "Incorrect."
                                        }
                                    )
                                )
                                return@forEach
                            }
                            else -> Unit
                        }
                        evaluations.add(
                            QuestionEvaluation(
                                questionId = question.id,
                                questionNumber = question.number,
                                questionText = question.text,
                                questionType = question.type,
                                studentAnswerDisplay = studentDisplay,
                                correctAnswerDisplay = question.correctAnswer,
                                status = rubric.status,
                                marksAwarded = round2(rubric.marksAwarded),
                                maxMarks = question.marks,
                                explanation = question.explanation,
                                evaluationNote = rubric.feedbackNote
                            )
                        )
                    } else {
                        // Honest fallback: NEVER blindly mark non-empty short answers as correct!
                        pendingCount++
                        evaluations.add(
                            QuestionEvaluation(
                                questionId = question.id,
                                questionNumber = question.number,
                                questionText = question.text,
                                questionType = question.type,
                                studentAnswerDisplay = studentDisplay,
                                correctAnswerDisplay = question.correctAnswer,
                                status = EvaluationStatus.PENDING_AI_EVALUATION,
                                marksAwarded = 0.0,
                                maxMarks = question.marks,
                                explanation = question.explanation,
                                evaluationNote = "Pending AI rubric evaluation. Compare your response with the model answer below."
                            )
                        )
                    }
                }
            }
        }

        val totalMarks = paper.totalMarks.coerceAtLeast(1.0)
        val roundedMarks = round2(netMarks)
        val percentage = round1(((roundedMarks.coerceAtLeast(0.0) / totalMarks) * 100.0).coerceIn(0.0, 100.0))
        val gradedAttempted = correctCount + incorrectCount
        val accuracy = if (gradedAttempted > 0) {
            round1((correctCount.toDouble() / gradedAttempted.toDouble()) * 100.0)
        } else {
            0.0
        }

        return CompletedTestAttempt(
            id = UUID.randomUUID().toString(),
            testPaperId = paper.id,
            title = paper.title,
            educationLevel = paper.educationLevel,
            educationBoard = paper.educationBoard,
            subject = paper.subject,
            topic = paper.topic,
            language = paper.language,
            difficulty = paper.difficulty,
            totalQuestions = paper.questions.size,
            correctCount = correctCount,
            incorrectCount = incorrectCount,
            unansweredCount = unansweredCount,
            pendingEvaluationCount = pendingCount,
            marksObtained = roundedMarks,
            totalMarks = totalMarks,
            percentage = percentage,
            accuracyPercentage = accuracy,
            timeTakenSeconds = timeTakenSeconds.coerceAtLeast(0L),
            negativeMarkingApplied = negativePenalty > 0.0,
            evaluations = evaluations,
            completedAt = System.currentTimeMillis()
        )
    }

    // -------------------------------------------------------------------------
    // Printable & Exportable Educational Document Composers (PDF & DOCX)
    // -------------------------------------------------------------------------

    fun composeQuestionPaperMarkdown(paper: GeneratedTestPaper): String = buildString {
        appendLine("# ${paper.title}")
        appendLine()
        appendLine("| Field | Details |")
        appendLine("| --- | --- |")
        appendLine("| **Class / Level** | ${paper.educationLevel} |")
        appendLine("| **Board / Curriculum** | ${paper.educationBoard} |")
        appendLine("| **Subject** | ${paper.subject} |")
        appendLine("| **Topic / Chapter** | ${paper.topic} |")
        appendLine("| **Difficulty** | ${paper.difficulty} |")
        appendLine("| **Language** | ${paper.language.displayLabel} |")
        appendLine("| **Total Questions** | ${paper.questions.size} |")
        appendLine("| **Maximum Marks** | ${formatMarks(paper.totalMarks)} |")
        appendLine("| **Time Allowed** | ${paper.timeLimitDisplay} |")
        appendLine()
        appendLine("## General Instructions")
        appendLine("1. Read each question carefully before answering.")
        appendLine("2. All ${paper.questions.size} questions are aligned with ${paper.educationBoard} (${paper.educationLevel}) curriculum standards for practice and self-assessment.")
        if (paper.negativeMarkingEnabled && paper.negativeMarkPenalty > 0.0) {
            appendLine("3. **Negative Marking:** -${formatMarks(paper.negativeMarkPenalty)} marks will be deducted for each incorrect answer. Unanswered questions carry 0 penalty.")
        } else {
            appendLine("3. There is no negative marking for incorrect responses.")
        }
        appendLine()
        appendLine("---")
        appendLine()
        appendLine("## Questions")
        appendLine()

        paper.questions.forEach { q ->
            appendLine("### Q${q.number}. ${q.text} *(${formatMarks(q.marks)} ${if (q.marks == 1.0) "mark" else "marks"} · ${q.type.displayLabel})*")
            appendLine()
            when (q.type) {
                ExamQuestionType.MCQ, ExamQuestionType.TRUE_FALSE -> {
                    val letters = listOf("A", "B", "C", "D", "E", "F")
                    q.options.forEachIndexed { idx, opt ->
                        val label = letters.getOrElse(idx) { "${idx + 1}" }
                        appendLine("- **$label.** $opt")
                    }
                    appendLine()
                }
                ExamQuestionType.FILL_IN_THE_BLANKS -> {
                    appendLine("*Answer:* _______________________________")
                    appendLine()
                }
                ExamQuestionType.MATCH_THE_FOLLOWING -> {
                    val choices = q.matchRightChoices.ifEmpty { q.matchPairs.map { it.right } }
                    appendLine("| Column A | Column B |")
                    appendLine("| --- | --- |")
                    q.matchPairs.forEachIndexed { idx, pair ->
                        val rightText = choices.getOrElse(idx) { "" }
                        val rightLabel = ('a' + idx)
                        appendLine("| ${idx + 1}. ${pair.left} | ($rightLabel) $rightText |")
                    }
                    appendLine()
                }
                ExamQuestionType.SHORT_ANSWER -> {
                    appendLine("*Write your answer below:*")
                    appendLine()
                    appendLine("__________________________________________________________________")
                    appendLine()
                    appendLine("__________________________________________________________________")
                    appendLine()
                }
            }
        }
    }

    fun composeAnswerKeyMarkdown(paper: GeneratedTestPaper): String = buildString {
        appendLine("# ${paper.title} — Answer Key & Solutions")
        appendLine()
        appendLine("**${paper.educationLevel} · ${paper.educationBoard} · ${paper.subject} · ${paper.topic}**")
        appendLine()
        appendLine("## Quick Answer Key")
        appendLine()
        appendLine("| Q# | Type | Correct Answer | Marks |")
        appendLine("| --- | --- | --- | --- |")
        paper.questions.forEach { q ->
            val safeAns = q.correctAnswer.replace("|", "\\|").replace("\n", " ")
            appendLine("| Q${q.number} | ${q.type.displayLabel} | $safeAns | ${formatMarks(q.marks)} |")
        }
        appendLine()
        appendLine("---")
        appendLine()
        appendLine("## Detailed Explanations")
        appendLine()
        paper.questions.forEach { q ->
            appendLine("### Q${q.number}. ${q.text}")
            appendLine()
            appendLine("**Correct Answer:** ${q.correctAnswer}")
            appendLine()
            appendLine("**Explanation:** ${q.explanation}")
            appendLine()
        }
    }

    fun composeResultReportMarkdown(
        paper: GeneratedTestPaper,
        attempt: CompletedTestAttempt
    ): String = buildString {
        appendLine("# Student Examination Result Report")
        appendLine()
        appendLine("## ${attempt.title}")
        appendLine()
        appendLine("**${attempt.educationLevel} · ${attempt.educationBoard} · ${attempt.subject} · ${attempt.topic} · ${attempt.language.displayLabel}**")
        appendLine()
        appendLine("## Performance Summary")
        appendLine()
        appendLine("| Metric | Result |")
        appendLine("| --- | --- |")
        appendLine("| **Marks Obtained** | ${formatMarks(attempt.marksObtained)} / ${formatMarks(attempt.totalMarks)} |")
        appendLine("| **Percentage** | ${attempt.percentage}% |")
        appendLine("| **Accuracy (Graded Attempted)** | ${attempt.accuracyPercentage}% |")
        appendLine("| **Total Questions** | ${attempt.totalQuestions} |")
        appendLine("| **Correct Answers** | ${attempt.correctCount} |")
        appendLine("| **Incorrect Answers** | ${attempt.incorrectCount} |")
        appendLine("| **Unanswered Questions** | ${attempt.unansweredCount} |")
        if (attempt.pendingEvaluationCount > 0) {
            appendLine("| **Pending AI Evaluation** | ${attempt.pendingEvaluationCount} |")
        }
        appendLine("| **Time Taken** | ${formatDuration(attempt.timeTakenSeconds)} |")
        appendLine("| **Negative Marking** | ${if (attempt.negativeMarkingApplied) "Applied (-${formatMarks(paper.negativeMarkPenalty)} per wrong answer)" else "None"} |")
        appendLine()
        appendLine("---")
        appendLine()
        appendLine("## Question-by-Question Review")
        appendLine()
        attempt.evaluations.forEach { ev ->
            appendLine("### Q${ev.questionNumber}. ${ev.questionText}")
            appendLine()
            appendLine("- **Status:** ${ev.status.displayLabel} (${formatMarks(ev.marksAwarded)} / ${formatMarks(ev.maxMarks)} marks)")
            appendLine("- **Your Answer:** ${ev.studentAnswerDisplay}")
            appendLine("- **Correct Answer:** ${ev.correctAnswerDisplay}")
            if (ev.evaluationNote.isNotBlank()) {
                appendLine("- **Evaluation Note:** ${ev.evaluationNote}")
            }
            appendLine("- **Explanation:** ${ev.explanation}")
            appendLine()
        }
    }

    // -------------------------------------------------------------------------
    // Internal Helpers
    // -------------------------------------------------------------------------

    fun formatDuration(seconds: Long): String {
        val safe = seconds.coerceAtLeast(0L)
        val hours = safe / 3600L
        val mins = (safe % 3600L) / 60L
        val secs = safe % 60L
        return if (hours > 0L) {
            String.format(Locale.US, "%dh %02dm %02ds", hours, mins, secs)
        } else {
            String.format(Locale.US, "%02dm %02ds", mins, secs)
        }
    }

    fun formatCountdown(seconds: Long): String {
        val safe = seconds.coerceAtLeast(0L)
        val mins = safe / 60L
        val secs = safe % 60L
        return String.format(Locale.US, "%02d:%02d", mins, secs)
    }

    fun formatMarks(value: Double): String =
        if (value % 1.0 == 0.0) {
            value.toInt().toString()
        } else {
            String.format(Locale.US, "%.2f", value).trimEnd('0').trimEnd('.')
        }

    internal fun extractJsonBlock(raw: String): String? {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return null

        // Strip ```json ... ``` fences if present
        val fenceRegex = Regex("```(?:json)?\\s*([\\s\\S]*?)\\s*```", RegexOption.IGNORE_CASE)
        val fenced = fenceRegex.find(trimmed)?.groupValues?.getOrNull(1)?.trim()
        val candidate = fenced ?: trimmed

        val firstObj = candidate.indexOf('{')
        val lastObj = candidate.lastIndexOf('}')
        if (firstObj != -1 && lastObj > firstObj) {
            return candidate.substring(firstObj, lastObj + 1)
        }

        val firstArr = candidate.indexOf('[')
        val lastArr = candidate.lastIndexOf(']')
        if (firstArr != -1 && lastArr > firstArr) {
            return candidate.substring(firstArr, lastArr + 1)
        }

        return null
    }

    private fun cleanOptionPrefix(raw: String): String =
        raw.replace(Regex("^\\(?[A-Fa-f1-6]\\)?[\\.)\\-:]\\s+"), "").trim()

    private fun resolveMcqCorrectAnswer(rawCorrect: String, options: List<String>): String? {
        if (rawCorrect.isEmpty()) return null
        val cleaned = cleanOptionPrefix(rawCorrect)

        // 1. Direct normalized text match
        options.firstOrNull { normalizeComparison(it) == normalizeComparison(cleaned) }?.let { return it }
        options.firstOrNull { normalizeComparison(it) == normalizeComparison(rawCorrect) }?.let { return it }

        // 2. Single option letter A..F (e.g. "B" or "Option B")
        val letterMatch = Regex("^(?:option\\s*)?([A-Fa-f])\\.?$", RegexOption.IGNORE_CASE)
            .find(rawCorrect.trim())
        if (letterMatch != null) {
            val idx = letterMatch.groupValues[1].uppercase(Locale.ROOT)[0] - 'A'
            if (idx in options.indices) return options[idx]
        }

        // 3. Prefix letter like "B. Mitochondria"
        val prefixMatch = Regex("^([A-Fa-f])[\\.)\\-:]\\s*(.+)$").find(rawCorrect.trim())
        if (prefixMatch != null) {
            val idx = prefixMatch.groupValues[1].uppercase(Locale.ROOT)[0] - 'A'
            if (idx in options.indices) return options[idx]
        }

        return null
    }

    internal fun isMcqAnswerCorrect(selectedText: String, question: ExamQuestion): Boolean {
        val cleanedSelected = cleanOptionPrefix(selectedText.trim())
        val cleanedCorrect = cleanOptionPrefix(question.correctAnswer.trim())
        if (normalizeComparison(cleanedSelected) == normalizeComparison(cleanedCorrect)) return true
        // Support letter selection if stored
        val resolved = resolveMcqCorrectAnswer(selectedText, question.options)
        return resolved != null && normalizeComparison(resolved) == normalizeComparison(cleanedCorrect)
    }

    internal fun parseBooleanAnswer(raw: String): Boolean? {
        val norm = raw.trim().lowercase(Locale.ROOT)
        if (norm.isEmpty()) return null
        return when {
            norm == "true" || norm == "t" || norm == "yes" ||
                norm.contains("true") || norm.contains("सही") || norm.contains("सत्य") || norm.contains("درست") -> true
            norm == "false" || norm == "f" || norm == "no" ||
                norm.contains("false") || norm.contains("गलत") || norm.contains("असत्य") || norm.contains("غلط") -> false
            else -> null
        }
    }

    internal fun isBlankAnswerCorrect(studentText: String, question: ExamQuestion): Boolean {
        val normStudent = normalizeComparison(studentText)
        if (normStudent.isEmpty()) return false
        val candidates = listOf(question.correctAnswer) + question.acceptableAnswers
        return candidates.any { candidate ->
            val normCandidate = normalizeComparison(candidate)
            if (normStudent == normCandidate) {
                true
            } else {
                val studentNum = studentText.trim().toDoubleOrNull()
                val candNum = candidate.trim().toDoubleOrNull()
                studentNum != null && candNum != null && abs(studentNum - candNum) < 1e-6
            }
        }
    }

    private fun normalizeStemForDedup(text: String): String =
        text.lowercase(Locale.ROOT)
            .replace(Regex("[\\s\\p{Punct}]+"), " ")
            .trim()

    internal fun normalizeComparison(text: String): String =
        text.trim()
            .lowercase(Locale.ROOT)
            .replace(Regex("\\s+"), " ")
            .replace(Regex("^[\\p{Punct}]+|[\\p{Punct}]+$"), "")
            .trim()

    private fun deterministicDerange(items: List<String>, seed: Int): List<String> {
        if (items.size <= 1) return items
        val shift = ((seed % (items.size - 1)) + 1).coerceAtLeast(1)
        return items.indices.map { idx -> items[(idx + shift) % items.size] }
    }

    private fun round1(value: Double): Double = (value * 10.0).roundToInt() / 10.0
    private fun round2(value: Double): Double = (value * 100.0).roundToInt() / 100.0
}
