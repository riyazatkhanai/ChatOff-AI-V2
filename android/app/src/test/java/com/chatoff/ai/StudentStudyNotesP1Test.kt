package com.chatoff.ai

import android.app.Application
import android.content.Context
import androidx.room.Room
import androidx.sqlite.db.framework.FrameworkSQLiteOpenHelperFactory
import androidx.sqlite.db.SupportSQLiteDatabase
import androidx.sqlite.db.SupportSQLiteOpenHelper
import androidx.test.core.app.ApplicationProvider
import com.chatoff.ai.ai.AiChatClient
import com.chatoff.ai.ai.AiChatRequest
import com.chatoff.ai.ai.GeminiHealthInfo
import com.chatoff.ai.ai.GeminiServiceException
import com.chatoff.ai.ai.StudentStudyNotesPrompts
import com.chatoff.ai.ai.StudyNotesPedagogicalBand
import com.chatoff.ai.ai.StudyNotesReadingTab
import com.chatoff.ai.data.local.db.ChatoffDatabase
import com.chatoff.ai.data.repository.SavedStudentStudyNote
import com.chatoff.ai.data.repository.StudentLearningZoneRepository
import com.chatoff.ai.data.repository.StudentStudyNotesStore
import com.chatoff.ai.documents.DocumentSecurityGuard
import com.chatoff.ai.documents.DocxParser
import com.chatoff.ai.domain.model.EducationBoardOption
import com.chatoff.ai.domain.model.EducationLevelOption
import com.chatoff.ai.domain.model.LearningLanguageOption
import com.chatoff.ai.domain.model.StudyNotesFormState
import com.chatoff.ai.export.AnswerExportComposer
import com.chatoff.ai.export.DocPageSize
import com.chatoff.ai.export.DocumentMarkdownParser
import com.chatoff.ai.export.DocxGenerator
import com.chatoff.ai.export.ExportFormat
import com.chatoff.ai.export.PdfGenerator
import com.chatoff.ai.ui.viewmodel.StudentLearningZoneViewModel
import com.chatoff.ai.ui.viewmodel.StudyNotesSessionStatus
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File
import java.nio.charset.StandardCharsets
import java.util.UUID
import java.util.zip.ZipFile

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = Application::class)
class StudentStudyNotesP1Test {

    private val testDispatcher = StandardTestDispatcher()
    private lateinit var context: Context
    private val tempFiles = mutableListOf<File>()
    private val createdDbNames = mutableListOf<String>()

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
        context = ApplicationProvider.getApplicationContext()
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
        tempFiles.forEach { runCatching { it.delete() } }
        createdDbNames.forEach { runCatching { context.deleteDatabase(it) } }
    }

    private fun newTempFile(name: String): File =
        File(context.cacheDir, "${System.nanoTime()}_$name").also { tempFiles += it }

    // -------------------------------------------------------------------------
    // 1. PROMPT GENERATION, VALIDATION & SECTION SPLITTING TESTS
    // -------------------------------------------------------------------------

    @Test
    fun promptBuildsEnglishHindiAndUrduWithAll17SectionsAndHonestBoardFraming() {
        val englishForm = StudyNotesFormState(
            educationLevel = EducationLevelOption.CLASS_10,
            educationBoard = EducationBoardOption.CBSE,
            subject = "Mathematics",
            topic = "Quadratic Equations",
            language = LearningLanguageOption.ENGLISH
        )
        val (enPayload, enValidation) = StudentStudyNotesPrompts.validateAndBuildPrompt(englishForm)
        assertTrue(enValidation.isValid)
        assertNotNull(enPayload)
        enPayload!!
        assertFalse(enPayload.isRtl)
        assertTrue(enPayload.userPrompt.contains("Class 10"))
        assertTrue(enPayload.userPrompt.contains("CBSE"))
        assertTrue(enPayload.userPrompt.contains("Quadratic Equations"))
        assertTrue(enPayload.systemInstructions.contains("17. Memory Tricks"))
        assertTrue(enPayload.systemInstructions.contains("NEVER claim that practice questions are official past-year board examination papers"))
        assertTrue(enPayload.systemInstructions.contains("## Practice Exercises"))
        assertTrue(enPayload.systemInstructions.contains("## Answer Key and Detailed Solutions"))

        val hindiForm = englishForm.copy(
            educationLevel = EducationLevelOption.CLASS_8,
            subject = "Science",
            topic = "बल तथा दाब",
            language = LearningLanguageOption.HINDI
        )
        val (hiPayload, hiValidation) = StudentStudyNotesPrompts.validateAndBuildPrompt(hindiForm)
        assertTrue(hiValidation.isValid)
        assertNotNull(hiPayload)
        assertFalse(hiPayload!!.isRtl)
        assertTrue(hiPayload.systemInstructions.contains("देवनागरी लिपि"))
        assertTrue(hiPayload.systemInstructions.contains("## अभ्यास प्रश्न (Practice Exercises)"))

        val urduForm = englishForm.copy(
            educationLevel = EducationLevelOption.CLASS_9,
            subject = "Physics",
            topic = "حرکت کے قوانین",
            language = LearningLanguageOption.URDU
        )
        val (urPayload, urValidation) = StudentStudyNotesPrompts.validateAndBuildPrompt(urduForm)
        assertTrue(urValidation.isValid)
        assertNotNull(urPayload)
        assertTrue(urPayload!!.isRtl)
        assertTrue(urPayload.systemInstructions.contains("Do NOT write Roman Urdu"))
        assertTrue(urPayload.systemInstructions.contains("## مشقی سوالات (Practice Exercises)"))
    }

    @Test
    fun pedagogicalLevelBandAdaptsFromPrimaryToHigherEducation() {
        assertEquals(
            StudyNotesPedagogicalBand.PRIMARY,
            StudentStudyNotesPrompts.describePedagogicalLevel(EducationLevelOption.CLASS_5, "Class 5").band
        )
        assertEquals(
            StudyNotesPedagogicalBand.MIDDLE,
            StudentStudyNotesPrompts.describePedagogicalLevel(EducationLevelOption.CLASS_8, "Class 8").band
        )
        assertEquals(
            StudyNotesPedagogicalBand.SECONDARY_BOARD,
            StudentStudyNotesPrompts.describePedagogicalLevel(EducationLevelOption.CLASS_10, "Class 10").band
        )
        assertEquals(
            StudyNotesPedagogicalBand.HIGHER_SECONDARY,
            StudentStudyNotesPrompts.describePedagogicalLevel(EducationLevelOption.CLASS_12, "Class 12").band
        )
        assertEquals(
            StudyNotesPedagogicalBand.HIGHER_EDUCATION,
            StudentStudyNotesPrompts.describePedagogicalLevel(EducationLevelOption.UNDERGRADUATE, "Undergraduate").band
        )
        assertEquals(
            StudyNotesPedagogicalBand.CUSTOM,
            StudentStudyNotesPrompts.describePedagogicalLevel(EducationLevelOption.OTHER_CUSTOM, "Olympiad").band
        )
    }

    @Test
    fun splitDocumentSeparatesEnglishHindiAndUrduTabsAndIgnoresCodeFences() {
        val sampleEn = """
            # Force and Pressure

            ## 1. Topic Introduction
            Force is a push or pull: ${'$'}F = m \times a${'$'}.

            ```text
            ## Practice Exercises (inside diagram fence — must not split!)
            ```

            ## Practice Exercises
            1. Define force with its SI unit.

            ## Answer Key and Detailed Solutions
            1. Force is a push or pull; its SI unit is Newton (N).
        """.trimIndent()

        val splitEn = StudentStudyNotesPrompts.splitDocument(sampleEn)
        assertTrue(splitEn.hasExercises)
        assertTrue(splitEn.hasSolutions)
        assertTrue(splitEn.notesMarkdown.contains("## Practice Exercises (inside diagram fence"))
        assertTrue(splitEn.exercisesMarkdown.startsWith("## Practice Exercises"))
        assertFalse(splitEn.exercisesMarkdown.contains("Answer Key"))
        assertTrue(splitEn.solutionsMarkdown.startsWith("## Answer Key and Detailed Solutions"))

        val sampleHi = """
            # बल तथा दाब
            परिचय।
            ## अभ्यास प्रश्न (Practice Exercises)
            1. बल का SI मात्रक क्या है?
            ## उत्तर कुंजी एवं विस्तृत समाधान (Answer Key and Detailed Solutions)
            1. न्यूटन (N)।
        """.trimIndent()
        val splitHi = StudentStudyNotesPrompts.splitDocument(sampleHi)
        assertTrue(splitHi.hasExercises)
        assertTrue(splitHi.hasSolutions)

        val sampleUr = """
            # قوت اور دباؤ
            تعارف۔
            ## مشقی سوالات (Practice Exercises)
            1. قوت کی تعریف کریں۔
            ## جوابی کلید اور تفصیلی حل (Answer Key and Detailed Solutions)
            1. قوت کھنچاؤ یا دھکیل کو کہتے ہیں۔
        """.trimIndent()
        val splitUr = StudentStudyNotesPrompts.splitDocument(sampleUr)
        assertTrue(splitUr.hasExercises)
        assertTrue(splitUr.hasSolutions)
    }

    // -------------------------------------------------------------------------
    // 2. VIEWMODEL STREAMING, DUPLICATE GUARD, ERROR, CANCELLATION & CRUD TESTS
    // -------------------------------------------------------------------------

    @Test
    fun viewModelStreamsStudyNotesSavesReopensAndDeletes() = runTest(testDispatcher) {
        val fakeClient = FakeAiChatClient(
            chunks = listOf(
                "# Quadratic Equations\n\n## 1. Topic Introduction\n",
                "A quadratic equation has the form ${'$'}ax^2 + bx + c = 0${'$'}.\n\n",
                "## Practice Exercises\n1. Solve ${'$'}x^2 - 5x + 6 = 0${'$'}.\n\n",
                "## Answer Key and Detailed Solutions\n1. ${'$'}x = 2${'$'} or ${'$'}x = 3${'$'}."
            )
        )
        val fakeStore = InMemoryStudyNotesStore()
        val viewModel = StudentLearningZoneViewModel(
            aiClient = fakeClient,
            repository = fakeStore,
            isOnlineProvider = { true }
        )

        // Empty submission must fail validation and never call AI
        assertFalse(viewModel.generateStudyNotes())
        assertEquals(0, fakeClient.requestCount)
        assertTrue(viewModel.uiState.value.showStudyNotesErrors)

        viewModel.updateStudyNotesEducationLevel(EducationLevelOption.CLASS_10)
        viewModel.updateStudyNotesEducationBoard(EducationBoardOption.CBSE)
        viewModel.updateStudyNotesSubject("Mathematics")
        viewModel.updateStudyNotesTopic("Quadratic Equations")

        assertTrue(viewModel.generateStudyNotes())
        advanceUntilIdle()

        val completed = viewModel.uiState.value.studyNotesSession
        assertTrue(completed.isReadingView)
        assertEquals(StudyNotesSessionStatus.COMPLETED, completed.status)
        assertFalse(completed.isGenerating)
        assertTrue(completed.markdown.contains("Quadratic Equations"))
        assertTrue(completed.markdown.contains("Practice Exercises"))
        assertEquals(1, fakeClient.requestCount)

        // Tab switch works cleanly
        viewModel.selectStudyNotesTab(StudyNotesReadingTab.EXERCISES)
        assertEquals(StudyNotesReadingTab.EXERCISES, viewModel.uiState.value.studyNotesSession.activeTab)

        // Save to store
        viewModel.saveCurrentStudyNotes()
        advanceUntilIdle()
        val savedId = viewModel.uiState.value.studyNotesSession.activeSavedNoteId
        assertNotNull(savedId)
        assertEquals(StudyNotesSessionStatus.SAVED, viewModel.uiState.value.studyNotesSession.status)
        assertEquals(1, viewModel.uiState.value.savedStudyNotes.size)

        // Back to setup, then reopen saved note
        viewModel.backToStudyNotesSetup()
        assertFalse(viewModel.uiState.value.studyNotesSession.isReadingView)

        val savedNote = viewModel.uiState.value.savedStudyNotes.first()
        viewModel.openSavedStudyNote(savedNote)
        assertTrue(viewModel.uiState.value.studyNotesSession.isReadingView)
        assertEquals(savedNote.id, viewModel.uiState.value.studyNotesSession.activeSavedNoteId)
        assertTrue(viewModel.uiState.value.studyNotesSession.markdown.contains("ax^2 + bx + c = 0"))

        // Delete saved note
        viewModel.deleteSavedStudyNote(savedNote.id)
        advanceUntilIdle()
        assertTrue(viewModel.uiState.value.savedStudyNotes.isEmpty())
        assertNull(viewModel.uiState.value.studyNotesSession.activeSavedNoteId)
    }

    @Test
    fun viewModelPreventsDuplicateSubmissionsAndHandlesCancellation() = runTest(testDispatcher) {
        val gate = CompletableDeferred<Unit>()
        val fakeClient = FakeAiChatClient(
            chunks = listOf("# Force and Pressure\n\nForce is a push or pull. ", "SI unit is Newton."),
            holdAfterFirstChunk = gate
        )
        val viewModel = StudentLearningZoneViewModel(
            aiClient = fakeClient,
            repository = InMemoryStudyNotesStore(),
            isOnlineProvider = { true }
        )

        viewModel.updateStudyNotesSubject("Science")
        viewModel.updateStudyNotesTopic("Force and Pressure")

        assertTrue(viewModel.generateStudyNotes())
        // Second rapid tap while streaming must be blocked
        assertFalse(viewModel.generateStudyNotes())
        assertEquals(1, fakeClient.requestCount)

        // Stop generation mid-stream
        testScheduler.runCurrent()
        viewModel.stopStudyNotesGeneration()
        advanceUntilIdle()

        assertTrue(fakeClient.cancelCalled)
        assertFalse(viewModel.uiState.value.studyNotesSession.isGenerating)
        assertTrue(viewModel.uiState.value.studyNotesSession.wasStopped)
    }

    @Test
    fun viewModelHandlesOfflineServiceErrorsAndEmptyResponsesWithRetry() = runTest(testDispatcher) {
        var online = false
        val fakeClient = FakeAiChatClient(
            chunks = listOf("# Light Reflection\n\nAngle of incidence equals angle of reflection.")
        )
        val viewModel = StudentLearningZoneViewModel(
            aiClient = fakeClient,
            repository = InMemoryStudyNotesStore(),
            isOnlineProvider = { online }
        )
        viewModel.updateStudyNotesSubject("Physics")
        viewModel.updateStudyNotesTopic("Light Reflection")

        // Offline failure
        assertTrue(viewModel.generateStudyNotes())
        assertEquals(StudyNotesSessionStatus.ERROR, viewModel.uiState.value.studyNotesSession.status)
        assertEquals(
            StudentLearningZoneViewModel.OFFLINE_ERROR_MESSAGE,
            viewModel.uiState.value.studyNotesSession.errorMessage
        )
        assertEquals(0, fakeClient.requestCount)

        // AI 500 error then retry recovery
        online = true
        fakeClient.failWith = GeminiServiceException(statusCode = 500, message = "Server error")
        assertTrue(viewModel.retryStudyNotesGeneration())
        advanceUntilIdle()
        assertEquals(StudyNotesSessionStatus.ERROR, viewModel.uiState.value.studyNotesSession.status)
        assertNotNull(viewModel.uiState.value.studyNotesSession.errorMessage)

        // Empty response error
        fakeClient.failWith = null
        fakeClient.overrideChunks = listOf("   ")
        assertTrue(viewModel.retryStudyNotesGeneration())
        advanceUntilIdle()
        assertEquals(StudyNotesSessionStatus.ERROR, viewModel.uiState.value.studyNotesSession.status)

        // Successful retry
        fakeClient.overrideChunks = null
        assertTrue(viewModel.retryStudyNotesGeneration())
        advanceUntilIdle()
        assertEquals(StudyNotesSessionStatus.COMPLETED, viewModel.uiState.value.studyNotesSession.status)
        assertTrue(viewModel.uiState.value.studyNotesSession.markdown.contains("Light Reflection"))
    }

    // -------------------------------------------------------------------------
    // 3. ROOM PERSISTENCE & NON-DESTRUCTIVE MIGRATION_3_4 TESTS
    // -------------------------------------------------------------------------

    @Test
    fun roomStudyNotesCrudSurvivesDatabaseRestart() = runTest {
        val dbName = "chatoff_p1_crud_${System.nanoTime()}.db".also { createdDbNames += it }
        var db = Room.databaseBuilder(context, ChatoffDatabase::class.java, dbName)
            .addMigrations(*ChatoffDatabase.ALL_MIGRATIONS)
            .allowMainThreadQueries()
            .build()
        var repo = StudentLearningZoneRepository(db.studentLearningZoneDao())

        val saved = repo.saveStudyNote(
            id = null,
            title = "Force and Pressure — Science Study Notes",
            educationLevel = "Class 8",
            educationBoard = "CBSE",
            subject = "Science",
            topic = "Force and Pressure",
            language = LearningLanguageOption.ENGLISH,
            content = "# Force and Pressure\n\n## Practice Exercises\n1. Define pressure.\n\n## Answer Key and Detailed Solutions\n1. Force per unit area.",
            modelId = "gemini-3.1-flash-lite"
        )

        // Update existing note preserves createdAt and updates content
        val updated = repo.saveStudyNote(
            id = saved.id,
            title = "Force and Pressure — Revised",
            educationLevel = "Class 8",
            educationBoard = "CBSE",
            subject = "Science",
            topic = "Force and Pressure",
            language = LearningLanguageOption.ENGLISH,
            content = "# Force and Pressure\n\nRevised notes with ${'$'}P = F / A${'$'}.\n\n## Practice Exercises\n1. Define pressure.",
            modelId = "gemini-3.1-flash-lite"
        )
        assertEquals(saved.id, updated.id)
        assertEquals(saved.createdAt, updated.createdAt)
        assertTrue(updated.updatedAt >= saved.updatedAt)

        // Simulate app restart
        db.close()
        db = Room.databaseBuilder(context, ChatoffDatabase::class.java, dbName)
            .addMigrations(*ChatoffDatabase.ALL_MIGRATIONS)
            .allowMainThreadQueries()
            .build()
        repo = StudentLearningZoneRepository(db.studentLearningZoneDao())

        val loaded = repo.getStudyNoteById(saved.id)
        assertNotNull(loaded)
        assertEquals("Force and Pressure — Revised", loaded?.title)
        assertTrue(loaded?.exercisesSection?.contains("Define pressure") == true)

        val allNotes = repo.observeAllStudyNotes().first()
        assertEquals(1, allNotes.size)

        repo.deleteStudyNote(saved.id)
        assertNull(repo.getStudyNoteById(saved.id))
        assertTrue(repo.observeAllStudyNotes().first().isEmpty())
        db.close()
    }

    @Test
    fun migration3To4PreservesExistingV3DataAndCreatesStudentStudyNotesTable() = runTest {
        val dbName = "chatoff_p1_mig34_${System.nanoTime()}.db".also { createdDbNames += it }
        val now = 1_730_000_000_000L

        // Step 1: Create a genuine v3 SQLite database populated with existing user data
        val helperConfig = SupportSQLiteOpenHelper.Configuration.builder(context)
            .name(dbName)
            .callback(object : SupportSQLiteOpenHelper.Callback(3) {
                override fun onCreate(db: SupportSQLiteDatabase) {
                    db.execSQL(
                        """
                        CREATE TABLE IF NOT EXISTS `projects` (
                            `id` TEXT NOT NULL, `name` TEXT NOT NULL, `description` TEXT NOT NULL,
                            `instructions` TEXT NOT NULL, `icon_key` TEXT NOT NULL, `color_key` TEXT NOT NULL,
                            `created_at` INTEGER NOT NULL, `updated_at` INTEGER NOT NULL, PRIMARY KEY(`id`)
                        )
                        """.trimIndent()
                    )
                    db.execSQL("CREATE INDEX IF NOT EXISTS `index_projects_updated_at` ON `projects` (`updated_at`)")
                    db.execSQL(
                        """
                        CREATE TABLE IF NOT EXISTS `conversations` (
                            `id` TEXT NOT NULL, `subject_id` TEXT NOT NULL, `project_id` TEXT,
                            `title` TEXT NOT NULL, `created_at` INTEGER NOT NULL, `updated_at` INTEGER NOT NULL,
                            `last_message_preview` TEXT NOT NULL, PRIMARY KEY(`id`)
                        )
                        """.trimIndent()
                    )
                    db.execSQL("CREATE INDEX IF NOT EXISTS `index_conversations_subject_id` ON `conversations` (`subject_id`)")
                    db.execSQL("CREATE INDEX IF NOT EXISTS `index_conversations_updated_at` ON `conversations` (`updated_at`)")
                    db.execSQL("CREATE INDEX IF NOT EXISTS `index_conversations_project_id` ON `conversations` (`project_id`)")
                    db.execSQL(
                        """
                        CREATE TABLE IF NOT EXISTS `messages` (
                            `id` TEXT NOT NULL, `conversation_id` TEXT NOT NULL, `role` TEXT NOT NULL,
                            `content` TEXT NOT NULL, `timestamp` INTEGER NOT NULL, `status` TEXT NOT NULL,
                            PRIMARY KEY(`id`),
                            FOREIGN KEY(`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE
                        )
                        """.trimIndent()
                    )
                    db.execSQL("CREATE INDEX IF NOT EXISTS `index_messages_conversation_id_timestamp` ON `messages` (`conversation_id`, `timestamp`)")
                    db.execSQL(
                        """
                        CREATE TABLE IF NOT EXISTS `attachments` (
                            `id` TEXT NOT NULL, `conversation_id` TEXT, `message_id` TEXT, `project_id` TEXT,
                            `file_name` TEXT NOT NULL, `mime_type` TEXT NOT NULL, `attachment_type` TEXT NOT NULL,
                            `file_size_bytes` INTEGER NOT NULL, `local_path` TEXT NOT NULL,
                            `extracted_text` TEXT NOT NULL, `page_count` INTEGER NOT NULL,
                            `is_scanned_or_visual` INTEGER NOT NULL, `processing_status` TEXT NOT NULL,
                            `error_message` TEXT, `created_at` INTEGER NOT NULL, PRIMARY KEY(`id`)
                        )
                        """.trimIndent()
                    )
                    db.execSQL("CREATE INDEX IF NOT EXISTS `index_attachments_conversation_id` ON `attachments` (`conversation_id`)")
                    db.execSQL("CREATE INDEX IF NOT EXISTS `index_attachments_message_id` ON `attachments` (`message_id`)")
                    db.execSQL("CREATE INDEX IF NOT EXISTS `index_attachments_project_id` ON `attachments` (`project_id`)")
                    db.execSQL(
                        """
                        CREATE TABLE IF NOT EXISTS `document_chunks` (
                            `id` TEXT NOT NULL, `attachment_id` TEXT NOT NULL, `project_id` TEXT,
                            `page_number` INTEGER NOT NULL, `section_title` TEXT NOT NULL,
                            `content` TEXT NOT NULL, `token_estimate` INTEGER NOT NULL,
                            PRIMARY KEY(`id`),
                            FOREIGN KEY(`attachment_id`) REFERENCES `attachments`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE
                        )
                        """.trimIndent()
                    )
                    db.execSQL("CREATE INDEX IF NOT EXISTS `index_document_chunks_attachment_id` ON `document_chunks` (`attachment_id`)")
                    db.execSQL("CREATE INDEX IF NOT EXISTS `index_document_chunks_project_id` ON `document_chunks` (`project_id`)")
                    db.execSQL(
                        """
                        CREATE TABLE IF NOT EXISTS `teacher_toolkit_items` (
                            `id` TEXT NOT NULL, `module_id` TEXT NOT NULL, `title` TEXT NOT NULL,
                            `subtitle` TEXT NOT NULL, `inputs_json` TEXT NOT NULL, `content` TEXT NOT NULL,
                            `created_at` INTEGER NOT NULL, `updated_at` INTEGER NOT NULL, PRIMARY KEY(`id`)
                        )
                        """.trimIndent()
                    )
                    db.execSQL("CREATE INDEX IF NOT EXISTS `index_teacher_toolkit_items_module_id` ON `teacher_toolkit_items` (`module_id`)")
                    db.execSQL("CREATE INDEX IF NOT EXISTS `index_teacher_toolkit_items_updated_at` ON `teacher_toolkit_items` (`updated_at`)")

                    // Seed pre-existing v3 user records
                    db.execSQL(
                        "INSERT INTO conversations VALUES ('conv-v3', 'mathematics', NULL, 'Existing Math Chat', $now, $now, 'Solve x+2=5')"
                    )
                    db.execSQL(
                        "INSERT INTO messages VALUES ('msg-v3', 'conv-v3', 'USER', 'Solve x+2=5', $now, 'COMPLETE')"
                    )
                    db.execSQL(
                        "INSERT INTO teacher_toolkit_items VALUES ('tk-v3', 'lesson_plan', 'Grade 8 Science Plan', 'CBSE', '{}', '# Lesson Plan', $now, $now)"
                    )
                }

                override fun onUpgrade(db: SupportSQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit
            })
            .build()

        val v3Helper = FrameworkSQLiteOpenHelperFactory().create(helperConfig)
        v3Helper.writableDatabase.close()
        v3Helper.close()

        // Step 2: Open with Room v4 using production ALL_MIGRATIONS (non-destructive)
        val migratedDb = Room.databaseBuilder(context, ChatoffDatabase::class.java, dbName)
            .addMigrations(*ChatoffDatabase.ALL_MIGRATIONS)
            .addCallback(ChatoffDatabase.createOpenCallback())
            .allowMainThreadQueries()
            .build()

        // Verify pre-existing v3 rows survived intact
        assertEquals("Existing Math Chat", migratedDb.chatDao().getConversationById("conv-v3")?.title)
        assertEquals(1, migratedDb.chatDao().getMessagesForConversationOnce("conv-v3").size)
        assertEquals("Grade 8 Science Plan", migratedDb.teacherToolkitDao().getById("tk-v3")?.title)

        // Verify new v4 student_study_notes table works immediately
        val studentRepo = StudentLearningZoneRepository(migratedDb.studentLearningZoneDao())
        val saved = studentRepo.saveStudyNote(
            id = null,
            title = "Atoms and Molecules — Science Study Notes",
            educationLevel = "Class 9",
            educationBoard = "CBSE",
            subject = "Science",
            topic = "Atoms and Molecules",
            language = LearningLanguageOption.ENGLISH,
            content = "# Atoms and Molecules\n\nMatter is made of tiny particles."
        )
        assertEquals("Atoms and Molecules", studentRepo.getStudyNoteById(saved.id)?.topic)

        migratedDb.close()
    }

    // -------------------------------------------------------------------------
    // 4. PDF & WORD EXPORT TESTS (ENGLISH, HINDI, URDU + MATH)
    // -------------------------------------------------------------------------

    @Test
    fun exportEnglishHindiAndUrduStudyNotesWithMathToDocxAndPdf() {
        val samples = listOf(
            Triple(
                "Quadratic Equations — Mathematics Study Notes",
                "Class 10 · CBSE · English",
                """
                    # Quadratic Equations

                    **Definition:** A polynomial equation of degree 2.

                    $$ x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a} $$

                    ## Practice Exercises
                    1. Solve ${'$'}x^2 - 5x + 6 = 0${'$'}.
                """.trimIndent()
            ),
            Triple(
                "बल तथा दाब — विज्ञान अध्ययन नोट्स",
                "Class 8 · CBSE · Hindi",
                """
                    # बल तथा दाब

                    **परिभाषा:** किसी वस्तु पर लगाया गया धक्का या खिंचाव बल कहलाता है।

                    $$ P = \frac{F}{A} $$

                    ## अभ्यास प्रश्न (Practice Exercises)
                    1. दाब का SI मात्रक क्या है?
                """.trimIndent()
            ),
            Triple(
                "قوت اور دباؤ — سائنس اسٹڈی نوٹس",
                "Class 8 · CBSE · Urdu",
                """
                    # قوت اور دباؤ

                    **تعریف:** کسی جسم پر لگایا جانے والا دھکیل یا کھنچاؤ قوت کہلاتا ہے۔

                    $$ F = m \times a $$

                    ## مشقی سوالات (Practice Exercises)
                    1. قوت کا SI یونٹ کیا ہے؟
                """.trimIndent()
            )
        )

        samples.forEachIndexed { idx, (title, subtitle, markdown) ->
            val structured = DocumentMarkdownParser.parse(title, subtitle, markdown, DocPageSize.A4)
            assertTrue("Structured blocks must not be empty for sample $idx", structured.blocks.isNotEmpty())

            // DOCX verification
            val outDocx = newTempFile("study_notes_$idx.docx")
            DocxGenerator.generate(structured, outDocx)
            assertTrue("DOCX must pass validation for sample $idx", DocxGenerator.validateDocx(outDocx).isValid)
            ZipFile(outDocx).use { zip ->
                val xml = zip.getInputStream(zip.getEntry("word/document.xml"))
                    .bufferedReader(StandardCharsets.UTF_8)
                    .use { it.readText() }
                assertTrue(xml.startsWith("<?xml version=\"1.0\""))
                assertTrue("DOCX must embed native OMML math for sample $idx", xml.contains("m:oMath"))
            }
            val parsedDocx = DocxParser.parse(outDocx.readBytes())
            assertTrue(parsedDocx.extractedMarkdown.isNotBlank())

            // PDF verification
            val outPdf = newTempFile("study_notes_$idx.pdf")
            PdfGenerator.generate(structured, outPdf)
            val pdfBytes = outPdf.readBytes()
            assertTrue("PDF must be non-empty for sample $idx", pdfBytes.size > 500)
            assertTrue("PDF must contain valid %PDF- signature", DocumentSecurityGuard.isPdf(pdfBytes))
        }

        // Verify English, Hindi Devanagari, and Urdu filenames are preserved cleanly
        val hiName = AnswerExportComposer.buildSuggestedFileName("बल तथा दाब", ExportFormat.PDF)
        assertTrue("Hindi filename must preserve Devanagari", hiName.contains("बल"))
        assertTrue(hiName.endsWith(".pdf"))

        val urName = AnswerExportComposer.buildSuggestedFileName("قوت اور دباؤ", ExportFormat.DOCX)
        assertTrue("Urdu filename must preserve Urdu script", urName.contains("قوت"))
        assertTrue(urName.endsWith(".docx"))
    }

    // -------------------------------------------------------------------------
    // TEST FAKES
    // -------------------------------------------------------------------------

    private class FakeAiChatClient(
        private val chunks: List<String>,
        private val holdAfterFirstChunk: CompletableDeferred<Unit>? = null
    ) : AiChatClient {
        override val modelId: String = "gemini-3.1-flash-lite-test"
        override val providerLabel: String = "Test AI Client"
        override val appCheckModeLabel: String = "TEST"

        var requestCount: Int = 0
        var cancelCalled: Boolean = false
        var failWith: Throwable? = null
        var overrideChunks: List<String>? = null

        override suspend fun checkHealth(): Result<GeminiHealthInfo> =
            Result.success(
                GeminiHealthInfo(
                    isOnline = true,
                    apiConfigured = true,
                    modelId = modelId,
                    provider = providerLabel,
                    rateLimitPerMinute = 60
                )
            )

        override fun streamChatResponse(request: AiChatRequest): Flow<String> = flow {
            requestCount++
            failWith?.let { throw it }
            val toEmit = overrideChunks ?: chunks
            toEmit.forEachIndexed { index, chunk ->
                emit(chunk)
                if (index == 0 && holdAfterFirstChunk != null) {
                    holdAfterFirstChunk.await()
                }
            }
        }

        override fun cancelActiveRequest() {
            cancelCalled = true
        }
    }

    private class InMemoryStudyNotesStore : StudentStudyNotesStore {
        private val notesFlow = MutableStateFlow<List<SavedStudentStudyNote>>(emptyList())

        override fun observeAllStudyNotes(): Flow<List<SavedStudentStudyNote>> = notesFlow

        override suspend fun getStudyNoteById(id: String): SavedStudentStudyNote? =
            notesFlow.value.firstOrNull { it.id == id }

        override suspend fun saveStudyNote(
            id: String?,
            title: String,
            educationLevel: String,
            educationBoard: String,
            subject: String,
            topic: String,
            language: LearningLanguageOption,
            content: String,
            modelId: String
        ): SavedStudentStudyNote {
            val now = System.currentTimeMillis()
            val resolvedId = id ?: UUID.randomUUID().toString()
            val existing = notesFlow.value.firstOrNull { it.id == resolvedId }
            val split = StudentStudyNotesPrompts.splitDocument(content)
            val saved = SavedStudentStudyNote(
                id = resolvedId,
                title = title,
                educationLevel = educationLevel,
                educationBoard = educationBoard,
                subject = subject,
                topic = topic,
                language = language,
                content = split.fullMarkdown,
                notesSection = split.notesMarkdown,
                exercisesSection = split.exercisesMarkdown,
                solutionsSection = split.solutionsMarkdown,
                modelId = modelId,
                createdAt = existing?.createdAt ?: now,
                updatedAt = now
            )
            notesFlow.value = listOf(saved) + notesFlow.value.filterNot { it.id == resolvedId }
            return saved
        }

        override suspend fun deleteStudyNote(id: String) {
            notesFlow.value = notesFlow.value.filterNot { it.id == id }
        }
    }
}
