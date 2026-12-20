package com.chatoff.ai.data.local.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface StudentLearningZoneDao {

    // Study Notes
    @Query("SELECT * FROM student_study_notes ORDER BY updated_at DESC")
    fun observeAllStudyNotes(): Flow<List<StudentStudyNoteEntity>>

    @Query("SELECT * FROM student_study_notes WHERE id = :id LIMIT 1")
    suspend fun getStudyNoteById(id: String): StudentStudyNoteEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertStudyNote(entity: StudentStudyNoteEntity)

    @Query("DELETE FROM student_study_notes WHERE id = :id")
    suspend fun deleteStudyNoteById(id: String)

    // Quiz & Test Papers
    @Query("SELECT * FROM student_test_papers ORDER BY created_at DESC")
    fun observeAllTestPapers(): Flow<List<StudentTestPaperEntity>>

    @Query("SELECT * FROM student_test_papers WHERE id = :id LIMIT 1")
    suspend fun getTestPaperById(id: String): StudentTestPaperEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertTestPaper(entity: StudentTestPaperEntity)

    @Query("DELETE FROM student_test_papers WHERE id = :id")
    suspend fun deleteTestPaperById(id: String)

    // Completed Test Attempts / Results
    @Query("SELECT * FROM student_test_attempts ORDER BY completed_at DESC")
    fun observeAllTestAttempts(): Flow<List<StudentTestAttemptEntity>>

    @Query("SELECT * FROM student_test_attempts WHERE id = :id LIMIT 1")
    suspend fun getTestAttemptById(id: String): StudentTestAttemptEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertTestAttempt(entity: StudentTestAttemptEntity)

    @Query("DELETE FROM student_test_attempts WHERE id = :id")
    suspend fun deleteTestAttemptById(id: String)

    // Practice Zone Sessions
    @Query("SELECT * FROM student_practice_sessions ORDER BY updated_at DESC")
    fun observeAllPracticeSessions(): Flow<List<StudentPracticeSessionEntity>>

    @Query("SELECT * FROM student_practice_sessions WHERE id = :id LIMIT 1")
    suspend fun getPracticeSessionById(id: String): StudentPracticeSessionEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertPracticeSession(entity: StudentPracticeSessionEntity)

    @Query("DELETE FROM student_practice_sessions WHERE id = :id")
    suspend fun deletePracticeSessionById(id: String)

    // AI Study Companion Sessions
    @Query("SELECT * FROM student_companion_sessions ORDER BY updated_at DESC")
    fun observeAllCompanionSessions(): Flow<List<StudentCompanionSessionEntity>>

    @Query("SELECT * FROM student_companion_sessions WHERE id = :id LIMIT 1")
    suspend fun getCompanionSessionById(id: String): StudentCompanionSessionEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertCompanionSession(entity: StudentCompanionSessionEntity)

    @Query("DELETE FROM student_companion_sessions WHERE id = :id")
    suspend fun deleteCompanionSessionById(id: String)
}
