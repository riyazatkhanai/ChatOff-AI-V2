package com.chatoff.ai.data.local.db

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(
    tableName = "student_test_papers",
    indices = [
        Index(value = ["created_at"]),
        Index(value = ["subject"])
    ]
)
data class StudentTestPaperEntity(
    @PrimaryKey
    @ColumnInfo(name = "id")
    val id: String,
    @ColumnInfo(name = "title")
    val title: String,
    @ColumnInfo(name = "education_level")
    val educationLevel: String,
    @ColumnInfo(name = "education_board")
    val educationBoard: String,
    @ColumnInfo(name = "subject")
    val subject: String,
    @ColumnInfo(name = "topic")
    val topic: String,
    @ColumnInfo(name = "language")
    val language: String,
    @ColumnInfo(name = "difficulty")
    val difficulty: String,
    @ColumnInfo(name = "question_type_label")
    val questionTypeLabel: String,
    @ColumnInfo(name = "total_marks")
    val totalMarks: Double,
    @ColumnInfo(name = "marks_per_question")
    val marksPerQuestion: Double,
    @ColumnInfo(name = "negative_marking_enabled")
    val negativeMarkingEnabled: Int,
    @ColumnInfo(name = "negative_mark_penalty")
    val negativeMarkPenalty: Double,
    @ColumnInfo(name = "time_limit_minutes")
    val timeLimitMinutes: Int?,
    @ColumnInfo(name = "questions_json")
    val questionsJson: String,
    @ColumnInfo(name = "model_id")
    val modelId: String = "",
    @ColumnInfo(name = "created_at")
    val createdAt: Long
)

@Entity(
    tableName = "student_test_attempts",
    indices = [
        Index(value = ["completed_at"]),
        Index(value = ["test_paper_id"]),
        Index(value = ["subject"])
    ]
)
data class StudentTestAttemptEntity(
    @PrimaryKey
    @ColumnInfo(name = "id")
    val id: String,
    @ColumnInfo(name = "test_paper_id")
    val testPaperId: String,
    @ColumnInfo(name = "title")
    val title: String,
    @ColumnInfo(name = "education_level")
    val educationLevel: String,
    @ColumnInfo(name = "education_board")
    val educationBoard: String,
    @ColumnInfo(name = "subject")
    val subject: String,
    @ColumnInfo(name = "topic")
    val topic: String,
    @ColumnInfo(name = "language")
    val language: String,
    @ColumnInfo(name = "difficulty")
    val difficulty: String,
    @ColumnInfo(name = "total_questions")
    val totalQuestions: Int,
    @ColumnInfo(name = "correct_count")
    val correctCount: Int,
    @ColumnInfo(name = "incorrect_count")
    val incorrectCount: Int,
    @ColumnInfo(name = "unanswered_count")
    val unansweredCount: Int,
    @ColumnInfo(name = "pending_evaluation_count")
    val pendingEvaluationCount: Int,
    @ColumnInfo(name = "marks_obtained")
    val marksObtained: Double,
    @ColumnInfo(name = "total_marks")
    val totalMarks: Double,
    @ColumnInfo(name = "percentage")
    val percentage: Double,
    @ColumnInfo(name = "accuracy_percentage")
    val accuracyPercentage: Double,
    @ColumnInfo(name = "time_taken_seconds")
    val timeTakenSeconds: Long,
    @ColumnInfo(name = "negative_marking_applied")
    val negativeMarkingApplied: Int,
    @ColumnInfo(name = "evaluations_json")
    val evaluationsJson: String,
    @ColumnInfo(name = "completed_at")
    val completedAt: Long
)

@Entity(
    tableName = "student_practice_sessions",
    indices = [
        Index(value = ["updated_at"]),
        Index(value = ["subject"])
    ]
)
data class StudentPracticeSessionEntity(
    @PrimaryKey
    @ColumnInfo(name = "id")
    val id: String,
    @ColumnInfo(name = "title")
    val title: String,
    @ColumnInfo(name = "education_level")
    val educationLevel: String,
    @ColumnInfo(name = "education_board")
    val educationBoard: String,
    @ColumnInfo(name = "subject")
    val subject: String,
    @ColumnInfo(name = "topic")
    val topic: String,
    @ColumnInfo(name = "difficulty")
    val difficulty: String,
    @ColumnInfo(name = "language")
    val language: String,
    @ColumnInfo(name = "questions_json")
    val questionsJson: String,
    @ColumnInfo(name = "answers_json")
    val answersJson: String,
    @ColumnInfo(name = "attempted_count")
    val attemptedCount: Int,
    @ColumnInfo(name = "correct_count")
    val correctCount: Int,
    @ColumnInfo(name = "incorrect_count")
    val incorrectCount: Int,
    @ColumnInfo(name = "accuracy_percentage")
    val accuracyPercentage: Double,
    @ColumnInfo(name = "created_at")
    val createdAt: Long,
    @ColumnInfo(name = "updated_at")
    val updatedAt: Long
)

@Entity(
    tableName = "student_companion_sessions",
    indices = [
        Index(value = ["updated_at"]),
        Index(value = ["subject"])
    ]
)
data class StudentCompanionSessionEntity(
    @PrimaryKey
    @ColumnInfo(name = "id")
    val id: String,
    @ColumnInfo(name = "title")
    val title: String,
    @ColumnInfo(name = "education_level")
    val educationLevel: String,
    @ColumnInfo(name = "education_board")
    val educationBoard: String,
    @ColumnInfo(name = "subject")
    val subject: String,
    @ColumnInfo(name = "language")
    val language: String,
    @ColumnInfo(name = "mode")
    val mode: String,
    @ColumnInfo(name = "messages_json")
    val messagesJson: String,
    @ColumnInfo(name = "created_at")
    val createdAt: Long,
    @ColumnInfo(name = "updated_at")
    val updatedAt: Long
)
