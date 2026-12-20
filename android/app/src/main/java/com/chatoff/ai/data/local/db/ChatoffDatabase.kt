package com.chatoff.ai.data.local.db

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

/**
 * Authoritative local SQLite database for CHATOFF AI.
 * Never uses fallbackToDestructiveMigration so student chat history is never silently wiped.
 */
@Database(
    entities = [
        ProjectEntity::class,
        ConversationEntity::class,
        MessageEntity::class,
        AttachmentEntity::class,
        DocumentChunkEntity::class,
        TeacherToolkitItemEntity::class,
        StudentStudyNoteEntity::class,
        StudentTestPaperEntity::class,
        StudentTestAttemptEntity::class,
        StudentPracticeSessionEntity::class,
        StudentCompanionSessionEntity::class
    ],
    version = 5,
    exportSchema = true
)
abstract class ChatoffDatabase : RoomDatabase() {

    abstract fun chatDao(): ChatDao
    abstract fun projectDao(): ProjectDao
    abstract fun attachmentDao(): AttachmentDao
    abstract fun teacherToolkitDao(): TeacherToolkitDao
    abstract fun studentLearningZoneDao(): StudentLearningZoneDao

    companion object {
        private const val DATABASE_NAME = "chatoff_ai_local.db"

        /**
         * Non-destructive migration from v1 to v2:
         * - Preserves all existing conversations and messages untouched.
         * - Adds nullable `project_id` column and index to `conversations`.
         * - Creates `projects`, `attachments`, and `document_chunks` tables with proper indices.
         */
        val MIGRATION_1_2: Migration = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `projects` (
                        `id` TEXT NOT NULL,
                        `name` TEXT NOT NULL,
                        `description` TEXT NOT NULL,
                        `instructions` TEXT NOT NULL,
                        `icon_key` TEXT NOT NULL,
                        `color_key` TEXT NOT NULL,
                        `created_at` INTEGER NOT NULL,
                        `updated_at` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent()
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_projects_updated_at` ON `projects` (`updated_at`)"
                )

                db.execSQL(
                    "ALTER TABLE `conversations` ADD COLUMN `project_id` TEXT DEFAULT NULL"
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_conversations_project_id` ON `conversations` (`project_id`)"
                )

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `attachments` (
                        `id` TEXT NOT NULL,
                        `conversation_id` TEXT,
                        `message_id` TEXT,
                        `project_id` TEXT,
                        `file_name` TEXT NOT NULL,
                        `mime_type` TEXT NOT NULL,
                        `attachment_type` TEXT NOT NULL,
                        `file_size_bytes` INTEGER NOT NULL,
                        `local_path` TEXT NOT NULL,
                        `extracted_text` TEXT NOT NULL,
                        `page_count` INTEGER NOT NULL,
                        `is_scanned_or_visual` INTEGER NOT NULL,
                        `processing_status` TEXT NOT NULL,
                        `error_message` TEXT,
                        `created_at` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent()
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_attachments_conversation_id` ON `attachments` (`conversation_id`)"
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_attachments_message_id` ON `attachments` (`message_id`)"
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_attachments_project_id` ON `attachments` (`project_id`)"
                )

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `document_chunks` (
                        `id` TEXT NOT NULL,
                        `attachment_id` TEXT NOT NULL,
                        `project_id` TEXT,
                        `page_number` INTEGER NOT NULL,
                        `section_title` TEXT NOT NULL,
                        `content` TEXT NOT NULL,
                        `token_estimate` INTEGER NOT NULL,
                        PRIMARY KEY(`id`),
                        FOREIGN KEY(`attachment_id`) REFERENCES `attachments`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE
                    )
                    """.trimIndent()
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_document_chunks_attachment_id` ON `document_chunks` (`attachment_id`)"
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_document_chunks_project_id` ON `document_chunks` (`project_id`)"
                )
            }
        }

        val MIGRATION_2_3: Migration = object : Migration(2, 3) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `teacher_toolkit_items` (
                        `id` TEXT NOT NULL,
                        `module_id` TEXT NOT NULL,
                        `title` TEXT NOT NULL,
                        `subtitle` TEXT NOT NULL,
                        `inputs_json` TEXT NOT NULL,
                        `content` TEXT NOT NULL,
                        `created_at` INTEGER NOT NULL,
                        `updated_at` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent()
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_teacher_toolkit_items_module_id` ON `teacher_toolkit_items` (`module_id`)"
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_teacher_toolkit_items_updated_at` ON `teacher_toolkit_items` (`updated_at`)"
                )
            }
        }

        /**
         * Non-destructive migration from v3 to v4:
         * - Preserves all existing conversations, messages, projects, attachments,
         *   document chunks, and Teacher Toolkit items untouched.
         * - Creates `student_study_notes` table and indices for Student Learning Zone.
         */
        val MIGRATION_3_4: Migration = object : Migration(3, 4) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `student_study_notes` (
                        `id` TEXT NOT NULL,
                        `title` TEXT NOT NULL,
                        `education_level` TEXT NOT NULL,
                        `education_board` TEXT NOT NULL,
                        `subject` TEXT NOT NULL,
                        `topic` TEXT NOT NULL,
                        `language` TEXT NOT NULL,
                        `content` TEXT NOT NULL,
                        `notes_section` TEXT NOT NULL,
                        `exercises_section` TEXT NOT NULL,
                        `solutions_section` TEXT NOT NULL,
                        `model_id` TEXT NOT NULL,
                        `created_at` INTEGER NOT NULL,
                        `updated_at` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent()
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_student_study_notes_updated_at` ON `student_study_notes` (`updated_at`)"
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_student_study_notes_subject` ON `student_study_notes` (`subject`)"
                )
            }
        }

        /**
         * Non-destructive migration from v4 to v5:
         * - Preserves all existing conversations, messages, projects, attachments,
         *   document chunks, Teacher Toolkit items, and Phase 1 Study Notes untouched.
         * - Creates `student_test_papers`, `student_test_attempts`,
         *   `student_practice_sessions`, and `student_companion_sessions` with indices.
         */
        val MIGRATION_4_5: Migration = object : Migration(4, 5) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `student_test_papers` (
                        `id` TEXT NOT NULL,
                        `title` TEXT NOT NULL,
                        `education_level` TEXT NOT NULL,
                        `education_board` TEXT NOT NULL,
                        `subject` TEXT NOT NULL,
                        `topic` TEXT NOT NULL,
                        `language` TEXT NOT NULL,
                        `difficulty` TEXT NOT NULL,
                        `question_type_label` TEXT NOT NULL,
                        `total_marks` REAL NOT NULL,
                        `marks_per_question` REAL NOT NULL,
                        `negative_marking_enabled` INTEGER NOT NULL,
                        `negative_mark_penalty` REAL NOT NULL,
                        `time_limit_minutes` INTEGER,
                        `questions_json` TEXT NOT NULL,
                        `model_id` TEXT NOT NULL,
                        `created_at` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent()
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_student_test_papers_created_at` ON `student_test_papers` (`created_at`)"
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_student_test_papers_subject` ON `student_test_papers` (`subject`)"
                )

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `student_test_attempts` (
                        `id` TEXT NOT NULL,
                        `test_paper_id` TEXT NOT NULL,
                        `title` TEXT NOT NULL,
                        `education_level` TEXT NOT NULL,
                        `education_board` TEXT NOT NULL,
                        `subject` TEXT NOT NULL,
                        `topic` TEXT NOT NULL,
                        `language` TEXT NOT NULL,
                        `difficulty` TEXT NOT NULL,
                        `total_questions` INTEGER NOT NULL,
                        `correct_count` INTEGER NOT NULL,
                        `incorrect_count` INTEGER NOT NULL,
                        `unanswered_count` INTEGER NOT NULL,
                        `pending_evaluation_count` INTEGER NOT NULL,
                        `marks_obtained` REAL NOT NULL,
                        `total_marks` REAL NOT NULL,
                        `percentage` REAL NOT NULL,
                        `accuracy_percentage` REAL NOT NULL,
                        `time_taken_seconds` INTEGER NOT NULL,
                        `negative_marking_applied` INTEGER NOT NULL,
                        `evaluations_json` TEXT NOT NULL,
                        `completed_at` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent()
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_student_test_attempts_completed_at` ON `student_test_attempts` (`completed_at`)"
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_student_test_attempts_test_paper_id` ON `student_test_attempts` (`test_paper_id`)"
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_student_test_attempts_subject` ON `student_test_attempts` (`subject`)"
                )

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `student_practice_sessions` (
                        `id` TEXT NOT NULL,
                        `title` TEXT NOT NULL,
                        `education_level` TEXT NOT NULL,
                        `education_board` TEXT NOT NULL,
                        `subject` TEXT NOT NULL,
                        `topic` TEXT NOT NULL,
                        `difficulty` TEXT NOT NULL,
                        `language` TEXT NOT NULL,
                        `questions_json` TEXT NOT NULL,
                        `answers_json` TEXT NOT NULL,
                        `attempted_count` INTEGER NOT NULL,
                        `correct_count` INTEGER NOT NULL,
                        `incorrect_count` INTEGER NOT NULL,
                        `accuracy_percentage` REAL NOT NULL,
                        `created_at` INTEGER NOT NULL,
                        `updated_at` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent()
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_student_practice_sessions_updated_at` ON `student_practice_sessions` (`updated_at`)"
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_student_practice_sessions_subject` ON `student_practice_sessions` (`subject`)"
                )

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `student_companion_sessions` (
                        `id` TEXT NOT NULL,
                        `title` TEXT NOT NULL,
                        `education_level` TEXT NOT NULL,
                        `education_board` TEXT NOT NULL,
                        `subject` TEXT NOT NULL,
                        `language` TEXT NOT NULL,
                        `mode` TEXT NOT NULL,
                        `messages_json` TEXT NOT NULL,
                        `created_at` INTEGER NOT NULL,
                        `updated_at` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent()
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_student_companion_sessions_updated_at` ON `student_companion_sessions` (`updated_at`)"
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_student_companion_sessions_subject` ON `student_companion_sessions` (`subject`)"
                )
            }
        }

        val ALL_MIGRATIONS: Array<Migration> = arrayOf(MIGRATION_1_2, MIGRATION_2_3, MIGRATION_3_4, MIGRATION_4_5)

        fun create(context: Context): ChatoffDatabase {
            return Room.databaseBuilder(
                context.applicationContext,
                ChatoffDatabase::class.java,
                DATABASE_NAME
            )
                .addMigrations(*ALL_MIGRATIONS)
                .setJournalMode(JournalMode.WRITE_AHEAD_LOGGING)
                .addCallback(createOpenCallback())
                .build()
        }

        internal fun createOpenCallback(): Callback = object : Callback() {
            override fun onOpen(db: SupportSQLiteDatabase) {
                super.onOpen(db)
                db.execSQL("PRAGMA foreign_keys=ON;")
                normalizeLegacySubjectIds(db)
            }
        }

        /**
         * Non-destructive, idempotent normalization of legacy persisted subject identifiers:
         * - "english_grammar" and "english_speaking" -> "english"
         * - "blank_chat" -> "start_new_chat"
         * Preserves all existing conversations, titles, timestamps, and linked messages intact.
         */
        internal fun normalizeLegacySubjectIds(db: SupportSQLiteDatabase) {
            db.execSQL(
                "UPDATE conversations SET subject_id = 'english' " +
                    "WHERE subject_id IN ('english_grammar', 'english_speaking');"
            )
            db.execSQL(
                "UPDATE conversations SET subject_id = 'start_new_chat' " +
                    "WHERE subject_id = 'blank_chat';"
            )
        }
    }
}
