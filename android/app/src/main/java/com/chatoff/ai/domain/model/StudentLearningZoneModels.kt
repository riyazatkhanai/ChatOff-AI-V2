package com.chatoff.ai.domain.model

import com.chatoff.ai.export.ExportFormat

/**
 * Branding and metadata constants for the Student Learning Zone workspace inside CHATOFF AI.
 */
object StudentLearningZoneMeta {
    const val TITLE = "Student Learning Zone"
    const val HOME_SUBTITLE = "Your AI-Powered Learning Workspace"
    const val HOME_TAGLINE = "Learn · Understand · Practice · Evaluate · Improve"
    const val DASHBOARD_SUBTITLE =
        "Study deeply, practice smarter, test your understanding, and track your academic growth."
    const val PRIMARY_SECTION_LABEL = "Primary Learning Workspaces"
    const val ADDITIONAL_SECTION_LABEL = "More Student Tools"

    val SUBJECT_EXAMPLES = listOf(
        "Mathematics",
        "Science",
        "English",
        "Physics",
        "Chemistry",
        "Biology",
        "History",
        "Geography",
        "Economics"
    )

    const val TOPIC_EXAMPLE = "Force and Pressure"
}

enum class StudentAccentTone {
    BLUE,
    EMERALD,
    PURPLE,
    ORANGE
}

data class StudentRoadmapCapability(
    val title: String,
    val detail: String
)

/**
 * The six dedicated modules inside Student Learning Zone.
 * Modules 01 and 02 are prioritized primary modules.
 */
enum class StudentLearningZoneModule(
    val routeKey: String,
    val code: String,
    val title: String,
    val subtitle: String,
    val categoryLabel: String,
    val isPrimary: Boolean,
    val accentTone: StudentAccentTone,
    val phaseBadge: String,
    val plannedSummary: String,
    val roadmapCapabilities: List<StudentRoadmapCapability>
) {
    STUDY_NOTES(
        routeKey = "study_notes",
        code = "01",
        title = "Study Notes",
        subtitle = "Detailed textbook-depth chapter explanations, diagrams, solved numericals, and board-style exercises.",
        categoryLabel = "Primary · Deep Concept Learning",
        isPrimary = true,
        accentTone = StudentAccentTone.BLUE,
        phaseBadge = "Phase 1 Form Ready · Phase 2 AI Notes",
        plannedSummary = "Generate comprehensive, teacher-depth study notes aligned to your class, board, and preferred language, ready for PDF and Word export.",
        roadmapCapabilities = listOf(
            StudentRoadmapCapability(
                title = "17-Part Teacher-Depth Chapter Structure",
                detail = "Covers introduction, definitions, step-by-step derivations, formulas, diagrams, real-life examples, mistakes to avoid, and quick revision."
            ),
            StudentRoadmapCapability(
                title = "Board-Aligned Exercises & Answer Key",
                detail = "Includes MCQs, True/False, Fill in the Blanks, Match the Following, Short & Long Answers, HOTS, and Competency-Based Questions."
            ),
            StudentRoadmapCapability(
                title = "Clean PDF & Word Export Pipeline",
                detail = "Reuses the existing CHATOFF AI MathJax and document export engine for crisp study booklets."
            )
        )
    ),
    QUIZ_AND_TEST(
        routeKey = "quiz_and_test",
        code = "02",
        title = "Quiz & Test",
        subtitle = "Configure chapter-wise quizzes and timed mock exams with custom marks, difficulty, and question types.",
        categoryLabel = "Primary · Self-Evaluation & Exams",
        isPrimary = true,
        accentTone = StudentAccentTone.EMERALD,
        phaseBadge = "Phase 1 Form Ready · Phase 3 Interactive Engine",
        plannedSummary = "Design focused quizzes or full mock tests tailored to your curriculum, then take them in a distraction-free exam mode with mistake explanations.",
        roadmapCapabilities = listOf(
            StudentRoadmapCapability(
                title = "Focused One-Question-at-a-Time Exam Mode",
                detail = "Navigate smoothly with Next/Previous, a visual Question Palette, Review flags, and optional countdown timer."
            ),
            StudentRoadmapCapability(
                title = "Honest Exam Conditions",
                detail = "Answers stay hidden while the test is in progress and unlock only after submission."
            ),
            StudentRoadmapCapability(
                title = "Mistake Analysis & Step-by-Step Explanations",
                detail = "See score, percentage, accuracy, and clear explanations of why an answer was wrong and why the correct answer is right."
            )
        )
    ),
    PRACTICE_ZONE(
        routeKey = "practice_zone",
        code = "03",
        title = "Practice Zone",
        subtitle = "Targeted topic drills, step-by-step hints, and skill-building exercises for daily mastery.",
        categoryLabel = "Guided Concept Practice",
        isPrimary = false,
        accentTone = StudentAccentTone.PURPLE,
        phaseBadge = "Upcoming Module",
        plannedSummary = "Build confidence at your own pace with structured chapter drills, progressive hints, and worked solution steps.",
        roadmapCapabilities = listOf(
            StudentRoadmapCapability(
                title = "Topic-Wise Practice Sets",
                detail = "Focus on specific formulas, grammar rules, numericals, or conceptual weak spots one chapter at a time."
            ),
            StudentRoadmapCapability(
                title = "Step-by-Step Guided Hints",
                detail = "Unlock progressive hints before viewing the full solution so you learn how to solve problems independently."
            ),
            StudentRoadmapCapability(
                title = "Printable Practice Worksheets",
                detail = "Export completed or blank practice sheets to PDF or Word using CHATOFF AI's shared document exporter."
            )
        )
    ),
    MY_PROGRESS(
        routeKey = "my_progress",
        code = "04",
        title = "My Progress",
        subtitle = "Track quiz accuracy, strong subjects, improvement areas, and consistent study habits.",
        categoryLabel = "Performance & Growth Tracking",
        isPrimary = false,
        accentTone = StudentAccentTone.ORANGE,
        phaseBadge = "Upcoming Module",
        plannedSummary = "Monitor how your accuracy and chapter mastery improve over time once interactive quizzes and practice sessions are active.",
        roadmapCapabilities = listOf(
            StudentRoadmapCapability(
                title = "Subject & Chapter Mastery Overview",
                detail = "See real accuracy metrics computed strictly from your completed tests and practice attempts."
            ),
            StudentRoadmapCapability(
                title = "Weak Topic Identification",
                detail = "Spot recurring mistake patterns early and jump straight into focused revision notes or drills."
            ),
            StudentRoadmapCapability(
                title = "Study Consistency Insights",
                detail = "Review your recent study milestones and exam readiness across subjects."
            )
        )
    ),
    AI_STUDY_COMPANION(
        routeKey = "ai_study_companion",
        code = "05",
        title = "AI Study Companion",
        subtitle = "Ask follow-up doubts, get simpler analogies, and plan smart chapter revision schedules.",
        categoryLabel = "Personalized Study Guidance",
        isPrimary = false,
        accentTone = StudentAccentTone.BLUE,
        phaseBadge = "Upcoming Module",
        plannedSummary = "A friendly student-focused mentor designed to simplify tough ideas, clarify textbook doubts, and guide daily revision.",
        roadmapCapabilities = listOf(
            StudentRoadmapCapability(
                title = "Doubt Clarification by Class Level",
                detail = "Receive calm, age-appropriate explanations matched to your class and board syllabus."
            ),
            StudentRoadmapCapability(
                title = "Explain Like I'm Stuck",
                detail = "Switch effortlessly between intuitive everyday analogies, formal definitions, and worked examples."
            ),
            StudentRoadmapCapability(
                title = "Revision Planning Assistance",
                detail = "Organize chapter revision checklists before unit tests, half-yearly exams, and board finals."
            )
        )
    ),
    MY_LEARNING_HISTORY(
        routeKey = "my_learning_history",
        code = "06",
        title = "My Learning History",
        subtitle = "Revisit saved study notes, past quiz attempts, mistake reviews, and exported study files.",
        categoryLabel = "Saved Library & Review Archive",
        isPrimary = false,
        accentTone = StudentAccentTone.EMERALD,
        phaseBadge = "Upcoming Module",
        plannedSummary = "Access every generated study note, completed quiz report, and exported document in one organized student archive.",
        roadmapCapabilities = listOf(
            StudentRoadmapCapability(
                title = "Saved Study Notes Library",
                detail = "Reopen generated chapter notes anytime, filtered by class, board, subject, and language."
            ),
            StudentRoadmapCapability(
                title = "Past Quiz & Test Archive",
                detail = "Review previous test submissions, scores, and incorrect-answer explanations before exams."
            ),
            StudentRoadmapCapability(
                title = "Exported Document History",
                detail = "Quickly locate and re-export your PDF and Word study materials."
            )
        )
    );

    companion object {
        val primaryModules: List<StudentLearningZoneModule>
            get() = entries.filter { it.isPrimary }

        val additionalModules: List<StudentLearningZoneModule>
            get() = entries.filterNot { it.isPrimary }

        fun fromRouteKey(key: String?): StudentLearningZoneModule? =
            entries.firstOrNull {
                it.routeKey.equals(key?.trim(), ignoreCase = true) ||
                    it.name.equals(key?.trim(), ignoreCase = true)
            }
    }
}

/**
 * Shared Education Level / Class options across Study Notes and Quiz & Test.
 */
enum class EducationLevelOption(
    val displayLabel: String,
    val requiresCustomInput: Boolean = false
) {
    CLASS_1("Class 1"),
    CLASS_2("Class 2"),
    CLASS_3("Class 3"),
    CLASS_4("Class 4"),
    CLASS_5("Class 5"),
    CLASS_6("Class 6"),
    CLASS_7("Class 7"),
    CLASS_8("Class 8"),
    CLASS_9("Class 9"),
    CLASS_10("Class 10"),
    CLASS_11("Class 11"),
    CLASS_12("Class 12"),
    DIPLOMA("Diploma"),
    UNDERGRADUATE("Undergraduate"),
    POSTGRADUATE("Postgraduate"),
    COLLEGE_UNIVERSITY("College / University"),
    OTHER_CUSTOM("Other / Custom", requiresCustomInput = true)
}

/**
 * Shared Education Board / Curriculum options across Study Notes and Quiz & Test.
 */
enum class EducationBoardOption(
    val displayLabel: String,
    val supportsCustomInput: Boolean = false,
    val requiresCustomInput: Boolean = false
) {
    CBSE("CBSE"),
    ICSE("ICSE"),
    MAHARASHTRA_STATE_BOARD("Maharashtra State Board"),
    OTHER_STATE_BOARD("Other State Board", supportsCustomInput = true, requiresCustomInput = false),
    OTHER_NATIONAL_INTERNATIONAL(
        "Other National / International Board",
        supportsCustomInput = true,
        requiresCustomInput = false
    ),
    UNIVERSITY_COLLEGE_CURRICULUM("University / College Curriculum"),
    CUSTOM("Custom", supportsCustomInput = true, requiresCustomInput = true)
}

/**
 * Optional study language selector for Study Notes.
 */
enum class LearningLanguageOption(val displayLabel: String) {
    ENGLISH("English"),
    HINDI("Hindi"),
    URDU("Urdu")
}

/**
 * Question quantity presets + custom quantity option for Quiz & Test.
 */
enum class QuizQuestionCountOption(
    val displayLabel: String,
    val fixedCount: Int?
) {
    Q5("5", 5),
    Q10("10", 10),
    Q15("15", 15),
    Q20("20", 20),
    Q25("25", 25),
    Q30("30", 30),
    Q40("40", 40),
    Q50("50", 50),
    Q100("100", 100),
    CUSTOM("Custom Quantity", null)
}

/**
 * Difficulty levels + custom option for Quiz & Test.
 */
enum class QuizDifficultyOption(
    val displayLabel: String,
    val requiresCustomInput: Boolean = false
) {
    EASY("Easy"),
    MEDIUM("Medium"),
    HARD("Hard"),
    ADVANCED("Advanced"),
    OLYMPIAD("Olympiad Level"),
    COMPETITIVE("Competitive Examination Level"),
    CUSTOM("Custom", requiresCustomInput = true)
}

/**
 * Question types for Quiz & Test (objective + Match the Following + Short Answer).
 */
enum class QuizQuestionTypeOption(val displayLabel: String) {
    MCQ("MCQ"),
    TRUE_FALSE("True / False"),
    FILL_IN_THE_BLANKS("Fill in the Blanks"),
    MATCH_THE_FOLLOWING("Match the Following"),
    SHORT_ANSWER("Short Answer"),
    MIXED_OBJECTIVE("Mixed Objective Questions"),
    MIXED_ALL("Mixed All Types")
}

/**
 * Optional time limit choices + custom duration for Quiz & Test.
 */
enum class QuizTimeLimitOption(
    val displayLabel: String,
    val minutes: Int?
) {
    NO_LIMIT("No Time Limit", null),
    MIN_15("15 Minutes", 15),
    MIN_30("30 Minutes", 30),
    MIN_45("45 Minutes", 45),
    MIN_60("60 Minutes", 60),
    CUSTOM("Custom Duration", null)
}

// =============================================================================
// Phase 1 Form States & Pure Validation Contracts
// =============================================================================

data class StudyNotesFormState(
    val educationLevel: EducationLevelOption = EducationLevelOption.CLASS_8,
    val customEducationLevel: String = "",
    val educationBoard: EducationBoardOption = EducationBoardOption.CBSE,
    val customEducationBoard: String = "",
    val subject: String = "",
    val topic: String = "",
    val language: LearningLanguageOption = LearningLanguageOption.ENGLISH
)

data class ValidatedStudyNotesConfig(
    val effectiveEducationLevel: String,
    val effectiveEducationBoard: String,
    val subject: String,
    val topic: String,
    val language: LearningLanguageOption,
    val educationLevel: EducationLevelOption = EducationLevelOption.CLASS_8,
    val educationBoard: EducationBoardOption = EducationBoardOption.CBSE
)

data class StudyNotesValidationResult(
    val customEducationLevelError: String? = null,
    val customEducationBoardError: String? = null,
    val subjectError: String? = null,
    val topicError: String? = null,
    val validatedConfig: ValidatedStudyNotesConfig? = null
) {
    val isValid: Boolean
        get() = customEducationLevelError == null &&
            customEducationBoardError == null &&
            subjectError == null &&
            topicError == null &&
            validatedConfig != null
}

data class QuizTestFormState(
    val educationLevel: EducationLevelOption = EducationLevelOption.CLASS_8,
    val customEducationLevel: String = "",
    val educationBoard: EducationBoardOption = EducationBoardOption.CBSE,
    val customEducationBoard: String = "",
    val subject: String = "",
    val topic: String = "",
    val questionCountOption: QuizQuestionCountOption = QuizQuestionCountOption.Q10,
    val customQuestionCount: String = "",
    val difficultyOption: QuizDifficultyOption = QuizDifficultyOption.MEDIUM,
    val customDifficulty: String = "",
    val questionType: QuizQuestionTypeOption = QuizQuestionTypeOption.MCQ,
    val totalMarksInput: String = "10",
    val timeLimitOption: QuizTimeLimitOption = QuizTimeLimitOption.NO_LIMIT,
    val customTimeLimitMinutes: String = "",
    val language: LearningLanguageOption = LearningLanguageOption.ENGLISH,
    val negativeMarkingEnabled: Boolean = false,
    val negativeMarkPenaltyInput: String = "0.25"
)

data class ValidatedQuizTestConfig(
    val effectiveEducationLevel: String,
    val effectiveEducationBoard: String,
    val subject: String,
    val topic: String,
    val questionCount: Int,
    val effectiveDifficulty: String,
    val questionType: QuizQuestionTypeOption,
    val totalMarks: Int,
    val marksPerQuestionDisplay: String,
    val timeLimitMinutes: Int?,
    val timeLimitDisplay: String,
    val language: LearningLanguageOption = LearningLanguageOption.ENGLISH,
    val marksPerQuestion: Double = if (questionCount > 0) totalMarks.toDouble() / questionCount else 1.0,
    val negativeMarkingEnabled: Boolean = false,
    val negativeMarkPenalty: Double = 0.25,
    val educationLevel: EducationLevelOption = EducationLevelOption.CLASS_8,
    val educationBoard: EducationBoardOption = EducationBoardOption.CBSE
)

data class QuizTestValidationResult(
    val customEducationLevelError: String? = null,
    val customEducationBoardError: String? = null,
    val subjectError: String? = null,
    val topicError: String? = null,
    val customQuestionCountError: String? = null,
    val customDifficultyError: String? = null,
    val totalMarksError: String? = null,
    val negativeMarkPenaltyError: String? = null,
    val customTimeLimitError: String? = null,
    val marksPerQuestionPreview: String? = null,
    val validatedConfig: ValidatedQuizTestConfig? = null
) {
    val isValid: Boolean
        get() = customEducationLevelError == null &&
            customEducationBoardError == null &&
            subjectError == null &&
            topicError == null &&
            customQuestionCountError == null &&
            customDifficultyError == null &&
            totalMarksError == null &&
            negativeMarkPenaltyError == null &&
            customTimeLimitError == null &&
            validatedConfig != null
}

object StudentLearningZoneValidator {
    const val MIN_QUESTIONS = 1
    const val MAX_QUESTIONS = 200
    const val MIN_MARKS = 1
    const val MAX_MARKS = 1000
    const val MIN_TIME_MINUTES = 1
    const val MAX_TIME_MINUTES = 360

    fun resolveEducationLevel(
        option: EducationLevelOption,
        customValue: String
    ): Pair<String?, String?> {
        val trimmed = customValue.trim()
        return if (option.requiresCustomInput) {
            if (trimmed.isEmpty()) {
                null to "Please enter your class or education level."
            } else {
                trimmed to null
            }
        } else {
            option.displayLabel to null
        }
    }

    fun resolveEducationBoard(
        option: EducationBoardOption,
        customValue: String
    ): Pair<String?, String?> {
        val trimmed = customValue.trim()
        return when {
            option.requiresCustomInput -> {
                if (trimmed.isEmpty()) {
                    null to "Please specify your education board or curriculum."
                } else {
                    trimmed to null
                }
            }
            option.supportsCustomInput && trimmed.isNotEmpty() -> {
                "${option.displayLabel} ($trimmed)" to null
            }
            else -> option.displayLabel to null
        }
    }

    fun resolveQuestionCount(
        option: QuizQuestionCountOption,
        customInput: String
    ): Pair<Int?, String?> {
        if (option.fixedCount != null) {
            return option.fixedCount to null
        }
        val parsed = customInput.trim().toIntOrNull()
        return when {
            customInput.trim().isEmpty() ->
                null to "Please enter the number of questions."
            parsed == null ->
                null to "Enter a whole number between $MIN_QUESTIONS and $MAX_QUESTIONS."
            parsed < MIN_QUESTIONS || parsed > MAX_QUESTIONS ->
                null to "Question count must be between $MIN_QUESTIONS and $MAX_QUESTIONS."
            else -> parsed to null
        }
    }

    fun suggestedMarksPresets(questionCount: Int?): List<Int> {
        val count = questionCount?.takeIf { it in MIN_QUESTIONS..MAX_QUESTIONS } ?: 10
        return listOf(count, count * 2, count * 4, count * 5)
            .filter { it in MIN_MARKS..MAX_MARKS }
            .distinct()
    }

    fun formatMarksPerQuestion(totalMarks: Int, questionCount: Int): String {
        val doubled = totalMarks * 2
        return if (totalMarks % questionCount == 0) {
            val perQuestion = totalMarks / questionCount
            if (perQuestion == 1) "1 mark per question" else "$perQuestion marks per question"
        } else if (doubled % questionCount == 0) {
            val halfSteps = doubled / questionCount
            val whole = halfSteps / 2
            "$whole.5 marks per question"
        } else {
            val rounded = String.format(java.util.Locale.US, "%.2f", totalMarks.toDouble() / questionCount)
            "~$rounded marks per question"
        }
    }

    fun validateMarksConsistency(totalMarksInput: String, questionCount: Int?): Pair<Pair<Int, String>?, String?> {
        val trimmed = totalMarksInput.trim()
        if (trimmed.isEmpty()) {
            return null to "Please enter total marks for the test."
        }
        val totalMarks = trimmed.toIntOrNull()
            ?: return null to "Enter total marks as a whole number."
        if (totalMarks < MIN_MARKS || totalMarks > MAX_MARKS) {
            return null to "Total marks must be between $MIN_MARKS and $MAX_MARKS."
        }
        if (questionCount == null || questionCount <= 0) {
            return (totalMarks to "$totalMarks marks total") to null
        }
        if (totalMarks * 2 < questionCount) {
            return null to "Total marks ($totalMarks) are too low for $questionCount questions (minimum 0.5 marks per question)."
        }
        val cleanWholeOrHalf = (totalMarks * 2) % questionCount == 0
        if (!cleanWholeOrHalf) {
            val suggested = suggestedMarksPresets(questionCount).take(3).joinToString(", ")
            return null to "Total marks ($totalMarks) do not divide evenly across $questionCount questions. Try $suggested."
        }
        val preview = formatMarksPerQuestion(totalMarks, questionCount)
        return (totalMarks to preview) to null
    }

    fun validateStudyNotes(state: StudyNotesFormState): StudyNotesValidationResult {
        val (resolvedLevel, levelError) = resolveEducationLevel(
            state.educationLevel,
            state.customEducationLevel
        )
        val (resolvedBoard, boardError) = resolveEducationBoard(
            state.educationBoard,
            state.customEducationBoard
        )
        val trimmedSubject = state.subject.trim()
        val subjectError = if (trimmedSubject.isEmpty()) {
            "Please enter the subject (for example, Science or Mathematics)."
        } else {
            null
        }
        val trimmedTopic = state.topic.trim()
        val topicError = if (trimmedTopic.isEmpty()) {
            "Please enter the lesson or topic (for example, ${StudentLearningZoneMeta.TOPIC_EXAMPLE})."
        } else {
            null
        }

        val config = if (
            levelError == null &&
            boardError == null &&
            subjectError == null &&
            topicError == null &&
            resolvedLevel != null &&
            resolvedBoard != null
        ) {
            ValidatedStudyNotesConfig(
                effectiveEducationLevel = resolvedLevel,
                effectiveEducationBoard = resolvedBoard,
                subject = trimmedSubject,
                topic = trimmedTopic,
                language = state.language,
                educationLevel = state.educationLevel,
                educationBoard = state.educationBoard
            )
        } else {
            null
        }

        return StudyNotesValidationResult(
            customEducationLevelError = levelError,
            customEducationBoardError = boardError,
            subjectError = subjectError,
            topicError = topicError,
            validatedConfig = config
        )
    }

    fun validateQuizTest(state: QuizTestFormState): QuizTestValidationResult {
        val (resolvedLevel, levelError) = resolveEducationLevel(
            state.educationLevel,
            state.customEducationLevel
        )
        val (resolvedBoard, boardError) = resolveEducationBoard(
            state.educationBoard,
            state.customEducationBoard
        )
        val trimmedSubject = state.subject.trim()
        val subjectError = if (trimmedSubject.isEmpty()) {
            "Please enter the subject for your quiz or test."
        } else {
            null
        }
        val trimmedTopic = state.topic.trim()
        val topicError = if (trimmedTopic.isEmpty()) {
            "Please enter the lesson or topic to test."
        } else {
            null
        }

        val (resolvedQuestionCount, questionCountError) = resolveQuestionCount(
            state.questionCountOption,
            state.customQuestionCount
        )

        val trimmedDifficulty = state.customDifficulty.trim()
        val (resolvedDifficulty, difficultyError) = if (state.difficultyOption.requiresCustomInput) {
            if (trimmedDifficulty.isEmpty()) {
                null to "Please describe your custom difficulty level."
            } else {
                trimmedDifficulty to null
            }
        } else {
            state.difficultyOption.displayLabel to null
        }

        val (marksResolved, totalMarksError) = validateMarksConsistency(
            state.totalMarksInput,
            resolvedQuestionCount
        )

        val (resolvedMinutes, timeLimitDisplay, timeLimitError) = when (state.timeLimitOption) {
            QuizTimeLimitOption.NO_LIMIT -> Triple(null, "No Time Limit", null)
            QuizTimeLimitOption.CUSTOM -> {
                val parsed = state.customTimeLimitMinutes.trim().toIntOrNull()
                when {
                    state.customTimeLimitMinutes.trim().isEmpty() ->
                        Triple(null, "", "Please enter a custom duration in minutes.")
                    parsed == null || parsed < MIN_TIME_MINUTES || parsed > MAX_TIME_MINUTES ->
                        Triple(
                            null,
                            "",
                            "Enter a duration between $MIN_TIME_MINUTES and $MAX_TIME_MINUTES minutes."
                        )
                    else -> Triple(parsed, "$parsed Minutes", null)
                }
            }
            else -> Triple(state.timeLimitOption.minutes, state.timeLimitOption.displayLabel, null)
        }

        val marksPerQuestionValue = if (marksResolved != null && resolvedQuestionCount != null && resolvedQuestionCount > 0) {
            marksResolved.first.toDouble() / resolvedQuestionCount.toDouble()
        } else {
            null
        }

        val (resolvedNegativePenalty, negativeMarkPenaltyError) = if (state.negativeMarkingEnabled) {
            val trimmedPenalty = state.negativeMarkPenaltyInput.trim()
            val parsedPenalty = trimmedPenalty.toDoubleOrNull()
            when {
                trimmedPenalty.isEmpty() ->
                    null to "Please enter marks to deduct per wrong answer (e.g., 0.25, 0.5, 1)."
                parsedPenalty == null || !parsedPenalty.isFinite() || parsedPenalty <= 0.0 ->
                    null to "Enter a valid positive negative-marking penalty (e.g., 0.25, 0.5, 1)."
                marksPerQuestionValue != null && parsedPenalty > marksPerQuestionValue ->
                    null to "Negative penalty cannot exceed marks per question."
                else -> parsedPenalty to null
            }
        } else {
            0.0 to null
        }

        val config = if (
            levelError == null &&
            boardError == null &&
            subjectError == null &&
            topicError == null &&
            questionCountError == null &&
            difficultyError == null &&
            totalMarksError == null &&
            negativeMarkPenaltyError == null &&
            timeLimitError == null &&
            resolvedLevel != null &&
            resolvedBoard != null &&
            resolvedQuestionCount != null &&
            resolvedDifficulty != null &&
            marksResolved != null &&
            resolvedNegativePenalty != null
        ) {
            ValidatedQuizTestConfig(
                effectiveEducationLevel = resolvedLevel,
                effectiveEducationBoard = resolvedBoard,
                subject = trimmedSubject,
                topic = trimmedTopic,
                questionCount = resolvedQuestionCount,
                effectiveDifficulty = resolvedDifficulty,
                questionType = state.questionType,
                totalMarks = marksResolved.first,
                marksPerQuestionDisplay = marksResolved.second,
                timeLimitMinutes = resolvedMinutes,
                timeLimitDisplay = timeLimitDisplay,
                language = state.language,
                marksPerQuestion = marksResolved.first.toDouble() / resolvedQuestionCount.toDouble(),
                negativeMarkingEnabled = state.negativeMarkingEnabled,
                negativeMarkPenalty = resolvedNegativePenalty,
                educationLevel = state.educationLevel,
                educationBoard = state.educationBoard
            )
        } else {
            null
        }

        return QuizTestValidationResult(
            customEducationLevelError = levelError,
            customEducationBoardError = boardError,
            subjectError = subjectError,
            topicError = topicError,
            customQuestionCountError = questionCountError,
            customDifficultyError = difficultyError,
            totalMarksError = totalMarksError,
            negativeMarkPenaltyError = negativeMarkPenaltyError,
            customTimeLimitError = timeLimitError,
            marksPerQuestionPreview = marksResolved?.second,
            validatedConfig = config
        )
    }
}

// =============================================================================
// Future-Ready Architecture Contracts (Phase 2 Study Notes, Phase 3 Tests, Export)
// =============================================================================

/**
 * Planned Phase 2 Study Notes pedagogical blueprint and board-aligned exercise taxonomy.
 * Defined in Phase 1 so future AI generation, UI rendering, and document export share one source of truth.
 */
object StudyNotesArchitectureSpec {
    val REQUIRED_TEACHING_SECTIONS: List<String> = listOf(
        "Topic Introduction",
        "Learning Objectives",
        "Key Concepts and Definitions",
        "Detailed Step-by-Step Explanation",
        "Important Terms and Terminology",
        "Subtopics with Clear Headings",
        "Important Formulas / Rules / Principles",
        "Diagrams / Visual Explanations / Tables / Comparisons",
        "Real-Life Examples",
        "Solved Examples / Numericals",
        "Conceptual Insights",
        "Common Mistakes Students Make",
        "Memory Tricks / Mnemonics",
        "Summary of the Chapter",
        "Key Takeaways",
        "Quick Revision Notes",
        "Important Examination Points"
    )

    val BOARD_ALIGNED_EXERCISE_CATEGORIES: List<String> = listOf(
        "Multiple Choice Questions (MCQs)",
        "True / False Questions",
        "Fill in the Blanks",
        "Match the Following",
        "Very Short Answer Questions",
        "Short Answer Questions",
        "Long Answer Questions",
        "Higher Order Thinking Skills (HOTS)",
        "Application / Competency-Based Questions",
        "Answer Key / Solutions"
    )
}

/**
 * Future-ready Phase 3 interactive test engine contracts.
 * Supports one-question-at-a-time presentation, question palette navigation, optional timer,
 * answer hiding until submission, and post-submission mistake explanations.
 */
data class InteractiveTestQuestion(
    val index: Int,
    val questionType: QuizQuestionTypeOption,
    val prompt: String,
    val options: List<String> = emptyList(),
    val correctAnswer: String,
    val marks: Double,
    val conceptExplanation: String
)

data class InteractiveTestSessionBlueprint(
    val config: ValidatedQuizTestConfig,
    val questions: List<InteractiveTestQuestion>,
    val hideAnswersUntilSubmitted: Boolean = true
)

data class IncorrectAnswerReview(
    val questionIndex: Int,
    val questionPrompt: String,
    val studentAnswer: String,
    val correctAnswer: String,
    val whySelectedAnswerIsWrong: String,
    val whyCorrectAnswerIsRight: String
)

data class InteractiveTestResultSummary(
    val totalQuestions: Int,
    val attemptedCount: Int,
    val correctCount: Int,
    val incorrectCount: Int,
    val unansweredCount: Int,
    val scoredMarks: Double,
    val totalMarks: Int,
    val percentage: Double,
    val accuracyPercentage: Double,
    val incorrectReviews: List<IncorrectAnswerReview>
)

/**
 * Maps future Student Learning Zone exportable artifacts onto the existing CHATOFF AI
 * PDF/DOCX export engine (`com.chatoff.ai.export.DocumentExporter`) without duplicating exporters.
 */
enum class StudentExportTargetType(
    val label: String,
    val supportedFormats: List<ExportFormat> = listOf(ExportFormat.PDF, ExportFormat.DOCX)
) {
    STUDY_NOTES("Study Notes"),
    PRACTICE_WORKSHEET("Practice Worksheets"),
    QUESTION_PAPER("Question Papers"),
    ANSWER_KEY("Answer Keys"),
    TEST_RESULT_REPORT("Test Results & Review")
}
