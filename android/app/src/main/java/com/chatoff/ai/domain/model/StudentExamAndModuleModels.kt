package com.chatoff.ai.domain.model

import kotlin.math.roundToInt

// =============================================================================
// MODULE 2: QUIZ & TEST EXAMINATION DOMAIN MODELS
// =============================================================================

enum class ExamQuestionType(val displayLabel: String) {
    MCQ("MCQ"),
    TRUE_FALSE("True / False"),
    FILL_IN_THE_BLANKS("Fill in the Blanks"),
    MATCH_THE_FOLLOWING("Match the Following"),
    SHORT_ANSWER("Short Answer");

    companion object {
        fun fromRaw(raw: String?): ExamQuestionType {
            val normalized = raw?.trim()?.uppercase()?.replace('-', '_')?.replace(' ', '_') ?: return MCQ
            return when {
                normalized.contains("TRUE") || normalized.contains("FALSE") -> TRUE_FALSE
                normalized.contains("FILL") || normalized.contains("BLANK") -> FILL_IN_THE_BLANKS
                normalized.contains("MATCH") -> MATCH_THE_FOLLOWING
                normalized.contains("SHORT") || normalized.contains("DESCRIPTIVE") -> SHORT_ANSWER
                else -> MCQ
            }
        }
    }
}

data class ExamMatchPair(
    val left: String,
    val right: String
)

data class ExamQuestion(
    val id: String,
    val number: Int,
    val text: String,
    val type: ExamQuestionType,
    val options: List<String> = emptyList(),
    val matchPairs: List<ExamMatchPair> = emptyList(),
    val matchRightChoices: List<String> = emptyList(),
    val correctAnswer: String,
    val acceptableAnswers: List<String> = emptyList(),
    val marks: Double = 1.0,
    val explanation: String = "",
    val difficulty: String = "Medium",
    val topic: String = ""
)

data class GeneratedTestPaper(
    val id: String,
    val title: String,
    val educationLevel: String,
    val educationBoard: String,
    val subject: String,
    val topic: String,
    val language: LearningLanguageOption,
    val difficulty: String,
    val questionTypeLabel: String,
    val totalMarks: Double,
    val marksPerQuestion: Double,
    val negativeMarkingEnabled: Boolean,
    val negativeMarkPenalty: Double,
    val timeLimitMinutes: Int?,
    val questions: List<ExamQuestion>,
    val modelId: String = "",
    val createdAt: Long = System.currentTimeMillis()
) {
    val subtitle: String
        get() = "$educationLevel · $educationBoard · ${language.displayLabel}"

    val timeLimitDisplay: String
        get() = if (timeLimitMinutes == null || timeLimitMinutes <= 0) "No Time Limit" else "$timeLimitMinutes Minutes"
}

data class StudentQuestionAnswer(
    val questionId: String,
    val selectedText: String = "",
    val matchSelections: Map<String, String> = emptyMap(),
    val markedForReview: Boolean = false
) {
    fun isAnswered(question: ExamQuestion): Boolean = when (question.type) {
        ExamQuestionType.MATCH_THE_FOLLOWING ->
            matchSelections.values.any { it.isNotBlank() }
        else -> selectedText.trim().isNotEmpty()
    }

    fun displayAnswer(question: ExamQuestion): String = when (question.type) {
        ExamQuestionType.MATCH_THE_FOLLOWING -> {
            if (matchSelections.isEmpty()) {
                "Not Answered"
            } else {
                question.matchPairs.joinToString("; ") { pair ->
                    val chosen = matchSelections[pair.left].orEmpty().ifBlank { "—" }
                    "${pair.left} -> $chosen"
                }
            }
        }
        else -> selectedText.trim().ifEmpty { "Not Answered" }
    }
}

enum class EvaluationStatus(val displayLabel: String) {
    CORRECT("Correct"),
    INCORRECT("Incorrect"),
    UNANSWERED("Unanswered"),
    PARTIAL("Partially Correct"),
    PENDING_AI_EVALUATION("Pending AI Evaluation")
}

data class QuestionEvaluation(
    val questionId: String,
    val questionNumber: Int,
    val questionText: String,
    val questionType: ExamQuestionType,
    val studentAnswerDisplay: String,
    val correctAnswerDisplay: String,
    val status: EvaluationStatus,
    val marksAwarded: Double,
    val maxMarks: Double,
    val explanation: String,
    val evaluationNote: String = ""
)

data class CompletedTestAttempt(
    val id: String,
    val testPaperId: String,
    val title: String,
    val educationLevel: String,
    val educationBoard: String,
    val subject: String,
    val topic: String,
    val language: LearningLanguageOption,
    val difficulty: String,
    val totalQuestions: Int,
    val correctCount: Int,
    val incorrectCount: Int,
    val unansweredCount: Int,
    val pendingEvaluationCount: Int,
    val marksObtained: Double,
    val totalMarks: Double,
    val percentage: Double,
    val accuracyPercentage: Double,
    val timeTakenSeconds: Long,
    val negativeMarkingApplied: Boolean,
    val evaluations: List<QuestionEvaluation>,
    val completedAt: Long = System.currentTimeMillis()
) {
    val subtitle: String
        get() = "$educationLevel · $educationBoard · ${language.displayLabel}"
}

enum class ExamExportDocType(val label: String, val filePrefix: String) {
    QUESTION_PAPER("Question Paper", "Question_Paper"),
    ANSWER_KEY("Answer Key & Solutions", "Answer_Key"),
    RESULT_REPORT("Student Result Report", "Result_Report")
}

enum class ExamResultReviewFilter(val label: String) {
    ALL("All Questions"),
    INCORRECT("Incorrect & Unanswered")
}

// =============================================================================
// MODULE 3: PRACTICE ZONE DOMAIN MODELS
// =============================================================================

data class PracticeFormState(
    val educationLevel: EducationLevelOption = EducationLevelOption.CLASS_8,
    val customEducationLevel: String = "",
    val educationBoard: EducationBoardOption = EducationBoardOption.CBSE,
    val customEducationBoard: String = "",
    val subject: String = "",
    val topic: String = "",
    val difficultyOption: QuizDifficultyOption = QuizDifficultyOption.MEDIUM,
    val questionCount: Int = 5,
    val language: LearningLanguageOption = LearningLanguageOption.ENGLISH
)

data class PracticeAnswerState(
    val selectedAnswer: String = "",
    val isChecked: Boolean = false,
    val isCorrect: Boolean = false,
    val feedbackNote: String = ""
)

data class SavedPracticeSession(
    val id: String,
    val title: String,
    val educationLevel: String,
    val educationBoard: String,
    val subject: String,
    val topic: String,
    val difficulty: String,
    val language: LearningLanguageOption,
    val questions: List<ExamQuestion>,
    val answersByQuestionId: Map<String, PracticeAnswerState>,
    val attemptedCount: Int,
    val correctCount: Int,
    val incorrectCount: Int,
    val accuracyPercentage: Double,
    val createdAt: Long,
    val updatedAt: Long
) {
    val subtitle: String
        get() = "$educationLevel · $educationBoard · $difficulty · ${language.displayLabel}"
}

// =============================================================================
// MODULE 5: AI STUDY COMPANION DOMAIN MODELS
// =============================================================================

enum class CompanionStudyMode(val displayLabel: String, val promptGuidance: String) {
    DOUBT_SOLVING("Doubt Solving", "Clarify the student's exact doubt clearly with step-by-step reasoning."),
    TOPIC_EXPLANATION("Explain Topic", "Explain the concept from fundamentals with structured headings and clear definitions."),
    STEP_BY_STEP("Step-by-Step Solution", "Solve the problem step by step showing Given, Formula, Substitution, and Final Answer."),
    EXAMPLES("Easy Examples", "Teach using simple everyday examples and worked textbook examples."),
    FOLLOW_UP_DRILL("Quick Check", "Explain briefly and include 2 short check-your-understanding follow-up questions.")
}

data class CompanionChatMessage(
    val id: String,
    val isUser: Boolean,
    val content: String,
    val timestamp: Long = System.currentTimeMillis()
)

data class SavedCompanionSession(
    val id: String,
    val title: String,
    val educationLevel: String,
    val educationBoard: String,
    val subject: String,
    val language: LearningLanguageOption,
    val mode: CompanionStudyMode,
    val messages: List<CompanionChatMessage>,
    val createdAt: Long,
    val updatedAt: Long
) {
    val subtitle: String
        get() = "$educationLevel · $educationBoard · $subject · ${language.displayLabel}"
}

// =============================================================================
// MODULE 4: MY PROGRESS ANALYTICS (100% REAL COMPUTED DATA)
// =============================================================================

data class SubjectPerformanceStat(
    val subject: String,
    val testsCount: Int,
    val practiceSessionsCount: Int,
    val questionsAttempted: Int,
    val correctAnswers: Int,
    val accuracyPercentage: Double,
    val averageTestPercentage: Double?
)

data class TopicPerformanceStat(
    val subject: String,
    val topic: String,
    val questionsAttempted: Int,
    val correctAnswers: Int,
    val accuracyPercentage: Double
)

data class PerformanceTrendPoint(
    val label: String,
    val subject: String,
    val percentage: Double,
    val timestamp: Long,
    val isTest: Boolean
)

data class RecentLearningActivity(
    val id: String,
    val typeLabel: String,
    val title: String,
    val subject: String,
    val summary: String,
    val timestamp: Long
)

data class StudentProgressSummary(
    val totalTestsAttempted: Int = 0,
    val totalPracticeSessions: Int = 0,
    val totalQuestionsAttempted: Int = 0,
    val totalCorrectAnswers: Int = 0,
    val totalIncorrectAnswers: Int = 0,
    val overallAccuracyPercentage: Double = 0.0,
    val averageTestScorePercentage: Double = 0.0,
    val bestTestScorePercentage: Double = 0.0,
    val subjectStats: List<SubjectPerformanceStat> = emptyList(),
    val strongTopics: List<TopicPerformanceStat> = emptyList(),
    val weakTopics: List<TopicPerformanceStat> = emptyList(),
    val performanceOverTime: List<PerformanceTrendPoint> = emptyList(),
    val recentActivities: List<RecentLearningActivity> = emptyList()
) {
    val hasAnyActivity: Boolean
        get() = totalTestsAttempted > 0 || totalPracticeSessions > 0
}

object StudentProgressCalculator {

    fun calculate(
        testAttempts: List<CompletedTestAttempt>,
        practiceSessions: List<SavedPracticeSession>
    ): StudentProgressSummary {
        if (testAttempts.isEmpty() && practiceSessions.isEmpty()) {
            return StudentProgressSummary()
        }

        val testAttemptedQuestions = testAttempts.sumOf { it.correctCount + it.incorrectCount }
        val testCorrect = testAttempts.sumOf { it.correctCount }
        val testIncorrect = testAttempts.sumOf { it.incorrectCount }

        val practiceAttemptedQuestions = practiceSessions.sumOf { it.attemptedCount }
        val practiceCorrect = practiceSessions.sumOf { it.correctCount }
        val practiceIncorrect = practiceSessions.sumOf { it.incorrectCount }

        val totalQuestionsAttempted = testAttemptedQuestions + practiceAttemptedQuestions
        val totalCorrect = testCorrect + practiceCorrect
        val totalIncorrect = testIncorrect + practiceIncorrect

        val overallAccuracy = if (totalQuestionsAttempted > 0) {
            round1((totalCorrect.toDouble() / totalQuestionsAttempted.toDouble()) * 100.0)
        } else {
            0.0
        }

        val avgTestPct = if (testAttempts.isNotEmpty()) {
            round1(testAttempts.map { it.percentage }.average())
        } else {
            0.0
        }
        val bestTestPct = if (testAttempts.isNotEmpty()) {
            round1(testAttempts.maxOf { it.percentage })
        } else {
            0.0
        }

        // Subject-wise aggregation
        val allSubjects = (testAttempts.map { it.subject.trim() } + practiceSessions.map { it.subject.trim() })
            .filter { it.isNotEmpty() }
            .distinctBy { it.lowercase() }

        val subjectStats = allSubjects.map { subjectName ->
            val subTests = testAttempts.filter { it.subject.trim().equals(subjectName, ignoreCase = true) }
            val subPractice = practiceSessions.filter { it.subject.trim().equals(subjectName, ignoreCase = true) }
            val attempted = subTests.sumOf { it.correctCount + it.incorrectCount } +
                subPractice.sumOf { it.attemptedCount }
            val correct = subTests.sumOf { it.correctCount } + subPractice.sumOf { it.correctCount }
            val accuracy = if (attempted > 0) round1((correct.toDouble() / attempted.toDouble()) * 100.0) else 0.0
            val avgTest = if (subTests.isNotEmpty()) round1(subTests.map { it.percentage }.average()) else null
            SubjectPerformanceStat(
                subject = subjectName,
                testsCount = subTests.size,
                practiceSessionsCount = subPractice.size,
                questionsAttempted = attempted,
                correctAnswers = correct,
                accuracyPercentage = accuracy,
                averageTestPercentage = avgTest
            )
        }.sortedByDescending { it.questionsAttempted }

        // Topic-wise strengths & improvement areas
        data class TopicBucket(val subject: String, val topic: String, var attempted: Int = 0, var correct: Int = 0)
        val topicBuckets = LinkedHashMap<String, TopicBucket>()

        testAttempts.forEach { attempt ->
            val key = "${attempt.subject.trim().lowercase()}::${attempt.topic.trim().lowercase()}"
            val bucket = topicBuckets.getOrPut(key) { TopicBucket(attempt.subject.trim(), attempt.topic.trim()) }
            bucket.attempted += (attempt.correctCount + attempt.incorrectCount)
            bucket.correct += attempt.correctCount
        }
        practiceSessions.forEach { session ->
            val key = "${session.subject.trim().lowercase()}::${session.topic.trim().lowercase()}"
            val bucket = topicBuckets.getOrPut(key) { TopicBucket(session.subject.trim(), session.topic.trim()) }
            bucket.attempted += session.attemptedCount
            bucket.correct += session.correctCount
        }

        val allTopicStats = topicBuckets.values
            .filter { it.attempted > 0 }
            .map { bucket ->
                TopicPerformanceStat(
                    subject = bucket.subject,
                    topic = bucket.topic,
                    questionsAttempted = bucket.attempted,
                    correctAnswers = bucket.correct,
                    accuracyPercentage = round1((bucket.correct.toDouble() / bucket.attempted.toDouble()) * 100.0)
                )
            }

        val strongTopics = allTopicStats
            .filter { it.accuracyPercentage >= 75.0 }
            .sortedByDescending { it.accuracyPercentage }
            .take(5)

        val weakTopics = allTopicStats
            .filter { it.accuracyPercentage < 75.0 }
            .sortedBy { it.accuracyPercentage }
            .take(5)

        // Performance over time (chronological ascending, last 10 points)
        val trendPoints = (
            testAttempts.map {
                PerformanceTrendPoint(
                    label = it.topic.ifBlank { it.subject },
                    subject = it.subject,
                    percentage = round1(it.percentage),
                    timestamp = it.completedAt,
                    isTest = true
                )
            } + practiceSessions.filter { it.attemptedCount > 0 }.map {
                PerformanceTrendPoint(
                    label = it.topic.ifBlank { it.subject },
                    subject = it.subject,
                    percentage = round1(it.accuracyPercentage),
                    timestamp = it.updatedAt,
                    isTest = false
                )
            }
            ).sortedBy { it.timestamp }.takeLast(10)

        // Recent activity (newest first, up to 12 items)
        val recentActivities = (
            testAttempts.map {
                RecentLearningActivity(
                    id = it.id,
                    typeLabel = "Quiz & Test",
                    title = it.title,
                    subject = it.subject,
                    summary = "Scored ${formatNumber(it.marksObtained)}/${formatNumber(it.totalMarks)} (${round1(it.percentage)}%) · ${it.correctCount}/${it.totalQuestions} correct",
                    timestamp = it.completedAt
                )
            } + practiceSessions.map {
                RecentLearningActivity(
                    id = it.id,
                    typeLabel = "Practice Zone",
                    title = it.title,
                    subject = it.subject,
                    summary = "${it.correctCount}/${it.attemptedCount} correct (${round1(it.accuracyPercentage)}% accuracy)",
                    timestamp = it.updatedAt
                )
            }
            ).sortedByDescending { it.timestamp }.take(12)

        return StudentProgressSummary(
            totalTestsAttempted = testAttempts.size,
            totalPracticeSessions = practiceSessions.size,
            totalQuestionsAttempted = totalQuestionsAttempted,
            totalCorrectAnswers = totalCorrect,
            totalIncorrectAnswers = totalIncorrect,
            overallAccuracyPercentage = overallAccuracy,
            averageTestScorePercentage = avgTestPct,
            bestTestScorePercentage = bestTestPct,
            subjectStats = subjectStats,
            strongTopics = strongTopics,
            weakTopics = weakTopics,
            performanceOverTime = trendPoints,
            recentActivities = recentActivities
        )
    }

    private fun round1(value: Double): Double = (value * 10.0).roundToInt() / 10.0

    private fun formatNumber(value: Double): String =
        if (value % 1.0 == 0.0) value.toInt().toString() else String.format(java.util.Locale.US, "%.2f", value).trimEnd('0').trimEnd('.')
}

// =============================================================================
// MODULE 6: MY LEARNING HISTORY FILTERS & UNIFIED TIMELINE
// =============================================================================

enum class LearningHistoryModuleFilter(val label: String) {
    ALL("All"),
    STUDY_NOTES("Study Notes"),
    TEST_PAPERS("Test Papers"),
    TEST_RESULTS("Test Results"),
    PRACTICE("Practice"),
    COMPANION("AI Companion")
}

enum class LearningHistoryDateFilter(val label: String) {
    ALL_TIME("All Time"),
    TODAY("Today"),
    LAST_7_DAYS("Last 7 Days"),
    LAST_30_DAYS("Last 30 Days")
}

data class LearningHistoryEntry(
    val id: String,
    val moduleFilter: LearningHistoryModuleFilter,
    val title: String,
    val subtitle: String,
    val subject: String,
    val educationLevel: String,
    val summary: String,
    val timestamp: Long
)
