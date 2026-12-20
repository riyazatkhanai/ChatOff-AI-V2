package com.chatoff.ai

import android.app.Application
import android.content.Context
import android.content.Intent
import androidx.room.Room
import androidx.sqlite.db.SupportSQLiteDatabase
import androidx.sqlite.db.SupportSQLiteOpenHelper
import androidx.sqlite.db.framework.FrameworkSQLiteOpenHelperFactory
import androidx.test.core.app.ApplicationProvider
import com.chatoff.ai.ai.AiChatClient
import com.chatoff.ai.ai.AiChatRequest
import com.chatoff.ai.ai.GeminiHealthInfo
import com.chatoff.ai.ai.ShortAnswerGradeResult
import com.chatoff.ai.ai.StudentQuizTestEngine
import com.chatoff.ai.data.local.db.ChatoffDatabase
import com.chatoff.ai.data.repository.StudentLearningZoneRepository
import com.chatoff.ai.domain.model.CompanionStudyMode
import com.chatoff.ai.domain.model.EducationBoardOption
import com.chatoff.ai.domain.model.EducationLevelOption
import com.chatoff.ai.domain.model.EvaluationStatus
import com.chatoff.ai.domain.model.ExamExportDocType
import com.chatoff.ai.domain.model.ExamQuestionType
import com.chatoff.ai.domain.model.LearningHistoryDateFilter
import com.chatoff.ai.domain.model.LearningHistoryModuleFilter
import com.chatoff.ai.domain.model.LearningLanguageOption
import com.chatoff.ai.domain.model.QuizDifficultyOption
import com.chatoff.ai.domain.model.QuizQuestionCountOption
import com.chatoff.ai.domain.model.QuizQuestionTypeOption
import com.chatoff.ai.domain.model.QuizTimeLimitOption
import com.chatoff.ai.domain.model.StudentLearningZoneValidator
import com.chatoff.ai.domain.model.StudentProgressCalculator
import com.chatoff.ai.domain.model.StudentQuestionAnswer
import com.chatoff.ai.export.DocPageSize
import com.chatoff.ai.export.DocumentExporter
import com.chatoff.ai.export.DocumentMarkdownParser
import com.chatoff.ai.export.DocxGenerator
import com.chatoff.ai.export.ExportFormat
import com.chatoff.ai.export.ExportedDocumentResult
import com.chatoff.ai.export.PdfGenerator
import com.chatoff.ai.ui.viewmodel.PracticeUiStage
import com.chatoff.ai.ui.viewmodel.QuizTestUiStage
import com.chatoff.ai.ui.viewmodel.StudentLearningZoneViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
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
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = Application::class)
class StudentLearningZoneFullTest {

    private val testDispatcher = StandardTestDispatcher()
    private lateinit var context: Context
    private lateinit var db: ChatoffDatabase
    private lateinit var repository: StudentLearningZoneRepository

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
        context = ApplicationProvider.getApplicationContext()
        db = Room.inMemoryDatabaseBuilder(context, ChatoffDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        repository = StudentLearningZoneRepository(db.studentLearningZoneDao())
    }

    @After
    fun tearDown() {
        db.close()
        Dispatchers.resetMain()
    }

    private fun fakeAiClient(handler: (AiChatRequest) -> List<String>): AiChatClient =
        object : AiChatClient {
            override val modelId: String = "gemini-test-model"
            override val providerLabel: String = "Test AI"
            override val appCheckModeLabel: String = "TEST"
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
                handler(request).forEach { emit(it) }
            }
            override fun cancelActiveRequest() = Unit
        }

    private val sampleMixedFiveQuestionsJson = """
        {
          "title": "Motion & Force — Physics Test",
          "questions": [
            {
              "number": 1,
              "type": "MCQ",
              "text": "What is the SI unit of force?",
              "options": ["Joule", "Newton", "Watt", "Pascal"],
              "correctAnswer": "Newton",
              "marks": 2,
              "explanation": "Force is measured in Newton (N), defined as kg·m/s^2."
            },
            {
              "number": 2,
              "type": "TRUE_FALSE",
              "text": "Velocity is a vector quantity.",
              "options": ["True", "False"],
              "correctAnswer": "True",
              "marks": 2,
              "explanation": "Velocity has both magnitude and direction."
            },
            {
              "number": 3,
              "type": "FILL_IN_THE_BLANKS",
              "text": "Newton's second law states that F = m * _____.",
              "options": [],
              "correctAnswer": "a",
              "acceptableAnswers": ["acceleration"],
              "marks": 2,
              "explanation": "Force equals mass multiplied by acceleration."
            },
            {
              "number": 4,
              "type": "MATCH_THE_FOLLOWING",
              "text": "Match each physical quantity with its SI unit.",
              "matchPairs": [
                {"left": "Force", "right": "Newton"},
                {"left": "Work", "right": "Joule"},
                {"left": "Power", "right": "Watt"}
              ],
              "correctAnswer": "Force -> Newton; Work -> Joule; Power -> Watt",
              "marks": 2,
              "explanation": "Standard SI units: Force = N, Work = J, Power = W."
            },
            {
              "number": 5,
              "type": "SHORT_ANSWER",
              "text": "Define inertia in two sentences.",
              "options": [],
              "correctAnswer": "Inertia is the tendency of an object to resist any change in its state of rest or uniform motion unless acted upon by an external unbalanced force.",
              "marks": 2,
              "explanation": "Inertia depends directly on the mass of the body."
            }
          ]
        }
    """.trimIndent()

    @Test
    fun quizParserRejectsDuplicatesAndMalformedItemsAndReportsIncompleteCount() {
        val form = com.chatoff.ai.domain.model.QuizTestFormState(
            subject = "Physics",
            topic = "Motion",
            questionCountOption = QuizQuestionCountOption.Q5,
            questionType = QuizQuestionTypeOption.MCQ,
            totalMarksInput = "5"
        )
        val config = StudentLearningZoneValidator.validateQuizTest(form).validatedConfig!!

        val dirtyJson = """
            ```json
            {
              "title": "Dirty Test",
              "questions": [
                {
                  "type": "MCQ",
                  "text": "What is the SI unit of speed?",
                  "options": ["m/s", "m", "s", "kg"],
                  "correctAnswer": "A",
                  "explanation": "Speed is distance per unit time."
                },
                {
                  "type": "MCQ",
                  "text": "What is the SI unit of speed?",
                  "options": ["m/s", "m", "s", "kg"],
                  "correctAnswer": "m/s",
                  "explanation": "Duplicate question must be dropped."
                },
                {
                  "type": "MCQ",
                  "text": "Broken question missing options",
                  "options": ["Only one"],
                  "correctAnswer": "Only one"
                }
              ]
            }
            ```
        """.trimIndent()

        val parsed = StudentQuizTestEngine.parseAndValidateTestPaper(dirtyJson, config, "test-model")
        assertNotNull(parsed.paper)
        assertEquals(1, parsed.parsedCount)
        assertEquals(2, parsed.droppedCount)
        assertFalse(parsed.isComplete)
        assertNotNull(parsed.warningMessage)
        assertEquals("m/s", parsed.paper!!.questions.first().correctAnswer)
    }

    @Test
    fun quizEvaluationAppliesNegativeMarkingOnlyToWrongAnswersAndUsesHonestShortAnswerFallback() {
        val form = com.chatoff.ai.domain.model.QuizTestFormState(
            subject = "Physics",
            topic = "Motion & Force",
            questionCountOption = QuizQuestionCountOption.Q5,
            questionType = QuizQuestionTypeOption.MIXED_ALL,
            totalMarksInput = "10",
            negativeMarkingEnabled = true,
            negativeMarkPenaltyInput = "0.5"
        )
        val config = StudentLearningZoneValidator.validateQuizTest(form).validatedConfig!!
        val paper = StudentQuizTestEngine.parseAndValidateTestPaper(sampleMixedFiveQuestionsJson, config).paper!!
        assertEquals(5, paper.questions.size)

        val q1 = paper.questions[0] // MCQ (+2)
        val q2 = paper.questions[1] // T/F (-0.5 wrong)
        val q3 = paper.questions[2] // Fill blank (unanswered -> 0 penalty!)
        val q4 = paper.questions[3] // Match (+2)
        val q5 = paper.questions[4] // Short Answer (no rubric -> PENDING_AI_EVALUATION, NOT blindly correct!)

        val answers = mapOf(
            q1.id to StudentQuestionAnswer(q1.id, selectedText = "Newton"),
            q2.id to StudentQuestionAnswer(q2.id, selectedText = "False"),
            q4.id to StudentQuestionAnswer(
                q4.id,
                matchSelections = mapOf("Force" to "Newton", "Work" to "Joule", "Power" to "Watt")
            ),
            q5.id to StudentQuestionAnswer(q5.id, selectedText = "It resists change in motion.")
        )

        val attemptWithoutAiRubric = StudentQuizTestEngine.evaluateTestAttempt(
            paper = paper,
            answersByQuestionId = answers,
            timeTakenSeconds = 125L,
            shortAnswerRubricResults = emptyMap()
        )

        assertEquals(2, attemptWithoutAiRubric.correctCount)
        assertEquals(1, attemptWithoutAiRubric.incorrectCount)
        assertEquals(1, attemptWithoutAiRubric.unansweredCount)
        assertEquals(1, attemptWithoutAiRubric.pendingEvaluationCount)
        // +2 (Q1) - 0.5 (Q2) + 0 (Q3 unanswered) + 2 (Q4) + 0 (Q5 pending) = 3.5
        assertEquals(3.5, attemptWithoutAiRubric.marksObtained, 0.001)
        assertEquals(EvaluationStatus.UNANSWERED, attemptWithoutAiRubric.evaluations[2].status)
        assertEquals(0.0, attemptWithoutAiRubric.evaluations[2].marksAwarded, 0.001)
        assertEquals(EvaluationStatus.PENDING_AI_EVALUATION, attemptWithoutAiRubric.evaluations[4].status)

        // Now verify AI rubric grading for Q5 awards full marks cleanly
        val attemptWithRubric = StudentQuizTestEngine.evaluateTestAttempt(
            paper = paper,
            answersByQuestionId = answers,
            timeTakenSeconds = 125L,
            shortAnswerRubricResults = mapOf(
                q5.id to ShortAnswerGradeResult(q5.id, EvaluationStatus.CORRECT, 2.0, "Accurate definition of inertia.")
            )
        )
        assertEquals(3, attemptWithRubric.correctCount)
        assertEquals(0, attemptWithRubric.pendingEvaluationCount)
        assertEquals(5.5, attemptWithRubric.marksObtained, 0.001)
    }

    @Test
    fun quizEndToEndWorkflowIncludingTimerExpiryAutoSubmitPersistenceAndRetry() = runTest {
        var nowMs = 1_700_000_000_000L
        val vm = StudentLearningZoneViewModel(
            aiClient = fakeAiClient { req ->
                if (req.userPrompt.contains("Grade these short-answer")) {
                    listOf("""{"grades":[]}""")
                } else {
                    listOf(sampleMixedFiveQuestionsJson)
                }
            },
            repository = repository,
            isOnlineProvider = { true },
            clockProvider = { nowMs }
        )

        vm.updateQuizSubject("Physics")
        vm.updateQuizTopic("Motion & Force")
        vm.updateQuizQuestionCountOption(QuizQuestionCountOption.Q5)
        vm.updateQuizQuestionType(QuizQuestionTypeOption.MIXED_ALL)
        vm.updateQuizTotalMarks("10")
        vm.updateQuizTimeLimitOption(QuizTimeLimitOption.MIN_15)

        assertTrue(vm.generateQuizTest())
        advanceUntilIdle()

        val examState = vm.uiState.value.quizTestSession
        assertEquals(QuizTestUiStage.TAKING_EXAM, examState.stage)
        assertEquals(5, examState.activePaper!!.questions.size)
        assertEquals(900L, examState.remainingSeconds)

        // Answer Q1, mark Q2 for review, advance clock past 15 minutes, reconcile timer -> auto-submit!
        val q1 = examState.activePaper!!.questions[0]
        val q2 = examState.activePaper!!.questions[1]
        vm.recordExamTextAnswer(q1.id, "Newton")
        vm.toggleExamMarkForReview(q2.id)
        assertEquals(1, vm.uiState.value.quizTestSession.answeredCount)
        assertEquals(1, vm.uiState.value.quizTestSession.markedForReviewCount)

        nowMs += 16L * 60L * 1000L // 16 minutes elapsed -> deadline exceeded!
        vm.reconcileExamTimer()
        advanceUntilIdle()

        val resultState = vm.uiState.value.quizTestSession
        assertEquals(QuizTestUiStage.RESULT, resultState.stage)
        assertTrue(resultState.isTimerExpired)
        assertNotNull(resultState.completedAttempt)
        assertEquals(1, resultState.completedAttempt!!.correctCount)
        assertEquals(900L, resultState.completedAttempt!!.timeTakenSeconds) // capped at 15 min

        // Verify saved to Room & Progress Summary updated
        assertEquals(1, repository.observeAllTestPapers().first().size)
        assertEquals(1, repository.observeAllTestAttempts().first().size)
        assertEquals(1, vm.uiState.value.progressSummary.totalTestsAttempted)

        // Verify Retry Same Test resets answers & starts fresh exam
        vm.retrySameTest()
        assertEquals(QuizTestUiStage.TAKING_EXAM, vm.uiState.value.quizTestSession.stage)
        assertEquals(0, vm.uiState.value.quizTestSession.answeredCount)
    }

    @Test
    fun quizDocumentsExportValidPdfAndDocxAndBuildAndroidSharesheetIntent() {
        val form = com.chatoff.ai.domain.model.QuizTestFormState(
            subject = "Physics",
            topic = "Motion & Force",
            questionCountOption = QuizQuestionCountOption.Q5,
            questionType = QuizQuestionTypeOption.MIXED_ALL,
            totalMarksInput = "10"
        )
        val config = StudentLearningZoneValidator.validateQuizTest(form).validatedConfig!!
        val paper = StudentQuizTestEngine.parseAndValidateTestPaper(sampleMixedFiveQuestionsJson, config).paper!!
        val attempt = StudentQuizTestEngine.evaluateTestAttempt(
            paper = paper,
            answersByQuestionId = mapOf(paper.questions[0].id to StudentQuestionAnswer(paper.questions[0].id, "Newton")),
            timeTakenSeconds = 95L
        )

        val docs = listOf(
            ExamExportDocType.QUESTION_PAPER to StudentQuizTestEngine.composeQuestionPaperMarkdown(paper),
            ExamExportDocType.ANSWER_KEY to StudentQuizTestEngine.composeAnswerKeyMarkdown(paper),
            ExamExportDocType.RESULT_REPORT to StudentQuizTestEngine.composeResultReportMarkdown(paper, attempt)
        )

        val outDir = File(context.cacheDir, "test_exam_exports").apply { mkdirs() }
        docs.forEach { (docType, md) ->
            val structured = DocumentMarkdownParser.parse(
                title = "${paper.title} - ${docType.label}",
                subtitle = paper.subtitle,
                markdown = md,
                pageSize = DocPageSize.A4
            )
            assertTrue("${docType.label} should parse non-empty blocks", structured.blocks.isNotEmpty())

            val pdfFile = File(outDir, "${docType.filePrefix}.pdf")
            PdfGenerator.generate(structured, pdfFile)
            assertTrue(pdfFile.exists() && pdfFile.length() > 500L)
            assertTrue(pdfFile.readBytes().copyOfRange(0, 4).toString(Charsets.US_ASCII) == "%PDF")

            val docxFile = File(outDir, "${docType.filePrefix}.docx")
            DocxGenerator.generate(structured, docxFile)
            assertTrue(docxFile.exists() && docxFile.length() > 500L)
            // DOCX is a ZIP archive starting with 'PK'
            val header = docxFile.readBytes().copyOfRange(0, 2)
            assertEquals('P'.code.toByte(), header[0])
            assertEquals('K'.code.toByte(), header[1])
        }

        // Verify Android Sharesheet Intent builder attaches URI, ClipData, MIME type & read permission
        val exporter = DocumentExporter(context)
        val sampleShareFile = File(outDir, "Result_Report.pdf").apply {
            if (!exists()) writeText("%PDF-1.4\n%%EOF")
        }
        val sampleExported = ExportedDocumentResult(
            file = sampleShareFile,
            fileName = "Result_Report.pdf",
            format = ExportFormat.PDF,
            shareUri = android.net.Uri.parse("content://com.chatoff.ai.fileprovider/chatoff_exports/Result_Report.pdf"),
            savedDisplayLocation = "Downloads/CHATOFF AI"
        )
        val shareIntent = exporter.buildShareIntent(sampleExported)
        assertEquals(Intent.ACTION_SEND, shareIntent.action)
        assertEquals(ExportFormat.PDF.mimeType, shareIntent.type)
        assertNotNull(shareIntent.getParcelableExtra<android.net.Uri>(Intent.EXTRA_STREAM))
        assertNotNull(shareIntent.clipData)
        assertTrue((shareIntent.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0)
    }

    @Test
    fun practiceZoneGeneratesChecksRetriesIncorrectAndPersists() = runTest {
        val practiceJson = """
            {
              "title": "Fractions — Practice Drill",
              "questions": [
                {
                  "number": 1,
                  "type": "MCQ",
                  "text": "What is 1/2 + 1/4?",
                  "options": ["3/4", "2/6", "1/6", "1"],
                  "correctAnswer": "3/4",
                  "explanation": "1/2 = 2/4, so 2/4 + 1/4 = 3/4."
                },
                {
                  "number": 2,
                  "type": "TRUE_FALSE",
                  "text": "2/4 is equivalent to 1/2.",
                  "options": ["True", "False"],
                  "correctAnswer": "True",
                  "explanation": "Dividing numerator and denominator by 2 yields 1/2."
                }
              ]
            }
        """.trimIndent()

        val vm = StudentLearningZoneViewModel(
            aiClient = fakeAiClient { listOf(practiceJson) },
            repository = repository,
            isOnlineProvider = { true }
        )

        vm.updatePracticeSubject("Mathematics")
        vm.updatePracticeTopic("Fractions")
        vm.updatePracticeQuestionCount(3)
        assertTrue(vm.generatePracticeSet())
        advanceUntilIdle()

        assertEquals(PracticeUiStage.PRACTICING, vm.uiState.value.practiceSession.stage)
        val qs = vm.uiState.value.practiceSession.questions
        assertEquals(2, qs.size)

        // Answer Q1 wrong, Q2 right
        vm.updatePracticeDraftAnswer(qs[0].id, "2/6")
        vm.checkPracticeAnswer(qs[0].id)
        vm.updatePracticeDraftAnswer(qs[1].id, "True")
        vm.checkPracticeAnswer(qs[1].id)
        advanceUntilIdle()

        assertEquals(1, vm.uiState.value.practiceSession.correctCount)
        assertEquals(1, vm.uiState.value.practiceSession.incorrectCount)

        // Retry Incorrect Questions isolates Q1 only
        vm.retryIncorrectPracticeQuestions()
        assertEquals(1, vm.uiState.value.practiceSession.visibleQuestions.size)
        assertEquals(qs[0].id, vm.uiState.value.practiceSession.visibleQuestions.first().id)

        // Persisted in Room
        assertEquals(1, repository.observeAllPracticeSessions().first().size)
    }

    @Test
    fun aiStudyCompanionStreamsMultiTurnContextAndSavesToRoomAndHistory() = runTest {
        var capturedPriorCount = -1
        val vm = StudentLearningZoneViewModel(
            aiClient = fakeAiClient { req ->
                capturedPriorCount = req.priorMessages.size
                listOf("Here is a clear explanation of ", "**Photosynthesis** with ${'$'}6CO_2 + 6H_2O${'$'}.")
            },
            repository = repository,
            isOnlineProvider = { true }
        )

        vm.updateCompanionSubject("Biology")
        vm.updateCompanionLanguage(LearningLanguageOption.ENGLISH)
        vm.updateCompanionMode(CompanionStudyMode.TOPIC_EXPLANATION)

        assertTrue(vm.sendCompanionMessage("Explain photosynthesis"))
        advanceUntilIdle()
        assertEquals(0, capturedPriorCount)
        assertEquals(2, vm.uiState.value.companionSession.messages.size)

        // Follow-up turn passes prior conversation messages to AiChatClient!
        assertTrue(vm.sendCompanionMessage("Give me a quick example"))
        advanceUntilIdle()
        assertEquals(2, capturedPriorCount)
        assertEquals(4, vm.uiState.value.companionSession.messages.size)

        // Saved in Room & visible in unified Learning History
        val savedCompanion = repository.observeAllCompanionSessions().first()
        assertEquals(1, savedCompanion.size)

        val historyEntries = vm.buildUnifiedHistoryEntries()
        assertTrue(historyEntries.any { it.moduleFilter == LearningHistoryModuleFilter.COMPANION })

        // Verify search & module filters
        vm.updateHistorySearchQuery("photosynthesis")
        vm.updateHistoryModuleFilter(LearningHistoryModuleFilter.COMPANION)
        vm.updateHistoryDateFilter(LearningHistoryDateFilter.LAST_7_DAYS)
        assertEquals(1, vm.buildUnifiedHistoryEntries().size)
    }

    @Test
    fun progressCalculatorComputesEmptyAndMultiSubjectRealStats() {
        val empty = StudentProgressCalculator.calculate(emptyList(), emptyList())
        assertFalse(empty.hasAnyActivity)
        assertEquals(0, empty.totalTestsAttempted)

        val form = com.chatoff.ai.domain.model.QuizTestFormState(
            subject = "Physics",
            topic = "Optics",
            questionCountOption = QuizQuestionCountOption.Q5,
            questionType = QuizQuestionTypeOption.MIXED_ALL,
            totalMarksInput = "10"
        )
        val config = StudentLearningZoneValidator.validateQuizTest(form).validatedConfig!!
        val paper = StudentQuizTestEngine.parseAndValidateTestPaper(sampleMixedFiveQuestionsJson, config).paper!!
        val attempt = StudentQuizTestEngine.evaluateTestAttempt(
            paper = paper,
            answersByQuestionId = mapOf(
                paper.questions[0].id to StudentQuestionAnswer(paper.questions[0].id, "Newton"),
                paper.questions[1].id to StudentQuestionAnswer(paper.questions[1].id, "True")
            ),
            timeTakenSeconds = 60L
        )
        val summary = StudentProgressCalculator.calculate(listOf(attempt), emptyList())
        assertTrue(summary.hasAnyActivity)
        assertEquals(1, summary.totalTestsAttempted)
        assertEquals(2, summary.totalQuestionsAttempted)
        assertEquals(2, summary.totalCorrectAnswers)
        assertEquals(100.0, summary.overallAccuracyPercentage, 0.01)
        assertEquals(1, summary.strongTopics.size)
        assertEquals("Physics", summary.subjectStats.first().subject)
    }

    @Test
    fun roomMigration4To5PreservesExistingDataAndCreatesAllFourNewTables() = runTest {
        val dbName = "chatoff_migration_4_5_test.db"
        context.deleteDatabase(dbName)

        // 1. Create authentic v4 database containing existing chat, teacher toolkit, and study notes data
        val helper = FrameworkSQLiteOpenHelperFactory().create(
            SupportSQLiteOpenHelper.Configuration.builder(context)
                .name(dbName)
                .callback(object : SupportSQLiteOpenHelper.Callback(4) {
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
                        db.execSQL(
                            """
                            CREATE TABLE IF NOT EXISTS `student_study_notes` (
                                `id` TEXT NOT NULL, `title` TEXT NOT NULL, `education_level` TEXT NOT NULL,
                                `education_board` TEXT NOT NULL, `subject` TEXT NOT NULL, `topic` TEXT NOT NULL,
                                `language` TEXT NOT NULL, `content` TEXT NOT NULL, `notes_section` TEXT NOT NULL,
                                `exercises_section` TEXT NOT NULL, `solutions_section` TEXT NOT NULL,
                                `model_id` TEXT NOT NULL, `created_at` INTEGER NOT NULL, `updated_at` INTEGER NOT NULL,
                                PRIMARY KEY(`id`)
                            )
                            """.trimIndent()
                        )
                        db.execSQL("CREATE INDEX IF NOT EXISTS `index_student_study_notes_updated_at` ON `student_study_notes` (`updated_at`)")
                        db.execSQL("CREATE INDEX IF NOT EXISTS `index_student_study_notes_subject` ON `student_study_notes` (`subject`)")
                        db.execSQL(
                            "INSERT INTO `student_study_notes` VALUES ('note-v4-1', 'Optics Notes', 'Class 10', 'CBSE', 'Physics', 'Optics', 'ENGLISH', '# Optics', '# Optics', '', '', 'gemini', 1000, 1000)"
                        )
                    }

                    override fun onUpgrade(db: SupportSQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit
                })
                .build()
        )
        helper.writableDatabase.close()

        // 2. Open with Room v5 + MIGRATION_4_5
        val migratedDb = Room.databaseBuilder(context, ChatoffDatabase::class.java, dbName)
            .addMigrations(*ChatoffDatabase.ALL_MIGRATIONS)
            .allowMainThreadQueries()
            .build()

        try {
            val repo = StudentLearningZoneRepository(migratedDb.studentLearningZoneDao())
            // Existing v4 study note preserved
            val preservedNote = repo.getStudyNoteById("note-v4-1")
            assertNotNull(preservedNote)
            assertEquals("Optics Notes", preservedNote!!.title)

            // Verify CRUD on newly created v5 tables
            val form = com.chatoff.ai.domain.model.QuizTestFormState(
                subject = "Physics",
                topic = "Motion",
                questionCountOption = QuizQuestionCountOption.Q5,
                questionType = QuizQuestionTypeOption.MIXED_ALL,
                totalMarksInput = "10"
            )
            val paper = StudentQuizTestEngine.parseAndValidateTestPaper(
                sampleMixedFiveQuestionsJson,
                StudentLearningZoneValidator.validateQuizTest(form).validatedConfig!!
            ).paper!!
            repo.saveTestPaper(paper)
            assertEquals(1, repo.observeAllTestPapers().first().size)
        } finally {
            migratedDb.close()
            context.deleteDatabase(dbName)
        }
    }
}
