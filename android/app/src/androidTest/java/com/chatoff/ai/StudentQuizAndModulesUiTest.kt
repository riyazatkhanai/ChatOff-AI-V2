package com.chatoff.ai

import androidx.compose.runtime.getValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.chatoff.ai.ai.AiChatClient
import com.chatoff.ai.ai.AiChatRequest
import com.chatoff.ai.ai.GeminiHealthInfo
import com.chatoff.ai.data.repository.SavedStudentStudyNote
import com.chatoff.ai.data.repository.StudentStudyNotesStore
import com.chatoff.ai.domain.model.CompletedTestAttempt
import com.chatoff.ai.domain.model.GeneratedTestPaper
import com.chatoff.ai.domain.model.LearningLanguageOption
import com.chatoff.ai.domain.model.SavedCompanionSession
import com.chatoff.ai.domain.model.SavedPracticeSession
import com.chatoff.ai.domain.model.TextScaleOption
import com.chatoff.ai.domain.model.ThemeMode
import com.chatoff.ai.ui.screens.MyProgressModuleScreen
import com.chatoff.ai.ui.screens.QuizTestModuleScreen
import com.chatoff.ai.ui.theme.ChatoffTheme
import com.chatoff.ai.ui.viewmodel.StudentLearningZoneViewModel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flow
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class StudentQuizAndModulesUiTest {

    @get:Rule
    val composeRule = createComposeRule()

    private fun createInMemoryStore(): StudentStudyNotesStore = object : StudentStudyNotesStore {
        private val notes = MutableStateFlow<List<SavedStudentStudyNote>>(emptyList())
        private val papers = MutableStateFlow<List<GeneratedTestPaper>>(emptyList())
        private val attempts = MutableStateFlow<List<CompletedTestAttempt>>(emptyList())
        private val practices = MutableStateFlow<List<SavedPracticeSession>>(emptyList())
        private val companions = MutableStateFlow<List<SavedCompanionSession>>(emptyList())

        override fun observeAllStudyNotes(): Flow<List<SavedStudentStudyNote>> = notes
        override suspend fun getStudyNoteById(id: String): SavedStudentStudyNote? = notes.value.firstOrNull { it.id == id }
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
            val saved = SavedStudentStudyNote(
                id = id ?: UUID.randomUUID().toString(),
                title = title,
                educationLevel = educationLevel,
                educationBoard = educationBoard,
                subject = subject,
                topic = topic,
                language = language,
                content = content,
                notesSection = content,
                exercisesSection = "",
                solutionsSection = "",
                modelId = modelId,
                createdAt = System.currentTimeMillis(),
                updatedAt = System.currentTimeMillis()
            )
            notes.value = listOf(saved) + notes.value.filterNot { it.id == saved.id }
            return saved
        }
        override suspend fun deleteStudyNote(id: String) { notes.value = notes.value.filterNot { it.id == id } }
        override fun observeAllTestPapers(): Flow<List<GeneratedTestPaper>> = papers
        override suspend fun saveTestPaper(paper: GeneratedTestPaper): GeneratedTestPaper {
            papers.value = listOf(paper) + papers.value.filterNot { it.id == paper.id }
            return paper
        }
        override fun observeAllTestAttempts(): Flow<List<CompletedTestAttempt>> = attempts
        override suspend fun saveTestAttempt(attempt: CompletedTestAttempt): CompletedTestAttempt {
            attempts.value = listOf(attempt) + attempts.value.filterNot { it.id == attempt.id }
            return attempt
        }
        override fun observeAllPracticeSessions(): Flow<List<SavedPracticeSession>> = practices
        override suspend fun savePracticeSession(session: SavedPracticeSession): SavedPracticeSession {
            practices.value = listOf(session) + practices.value.filterNot { it.id == session.id }
            return session
        }
        override fun observeAllCompanionSessions(): Flow<List<SavedCompanionSession>> = companions
        override suspend fun saveCompanionSession(session: SavedCompanionSession): SavedCompanionSession {
            companions.value = listOf(session) + companions.value.filterNot { it.id == session.id }
            return session
        }
    }

    @Test
    fun quizAndTestCompleteExamFlowGeneratesAnswersSubmitsAndShowsImmediateScore() {
        val fakeClient = object : AiChatClient {
            override val modelId: String = "gemini-ui-test"
            override val providerLabel: String = "UI Test"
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
                emit(
                    """
                    {
                      "title": "Light — Science Test",
                      "questions": [
                        {
                          "number": 1,
                          "type": "MCQ",
                          "text": "Light travels fastest in which medium?",
                          "options": ["Vacuum", "Water", "Glass", "Diamond"],
                          "correctAnswer": "Vacuum",
                          "marks": 1,
                          "explanation": "Light reaches maximum speed c in a vacuum."
                        }
                      ]
                    }
                    """.trimIndent()
                )
            }
            override fun cancelActiveRequest() = Unit
        }

        val viewModel = StudentLearningZoneViewModel(
            aiClient = fakeClient,
            repository = createInMemoryStore(),
            isOnlineProvider = { true }
        )

        composeRule.setContent {
            ChatoffTheme(themeMode = ThemeMode.LIGHT, textScale = TextScaleOption.STANDARD) {
                val state by viewModel.uiState.collectAsStateWithLifecycle()
                QuizTestModuleScreen(
                    uiState = state,
                    studentViewModel = viewModel,
                    isDeviceOnline = true,
                    onBackToDashboard = {}
                )
            }
        }

        // Fill required fields and launch real AI test
        viewModel.updateQuizSubject("Science")
        viewModel.updateQuizTopic("Light")
        composeRule.onNodeWithText("Generate & Start Test").performScrollTo().performClick()

        // Exam Attempt Screen opens with Question 1
        composeRule.waitUntil(timeoutMillis = 5_000) {
            composeRule.onAllNodes(androidx.compose.ui.test.hasText("Question Palette")).fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithText("A. Vacuum").performScrollTo().performClick()
        composeRule.onNodeWithText("Submit Test").performScrollTo().performClick()
        // Confirm in submit dialog
        composeRule.onAllNodes(androidx.compose.ui.test.hasText("Submit Test"))[1].performClick()

        // Result Screen appears with 100% score & Retry button
        composeRule.waitUntil(timeoutMillis = 5_000) {
            composeRule.onAllNodes(androidx.compose.ui.test.hasText("Test Result & Review")).fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithText("100.0%").assertIsDisplayed()
        composeRule.onNodeWithText("Retry Test").assertIsDisplayed()
    }

    @Test
    fun myProgressShowsHonestEmptyStateWhenNoAttemptsExist() {
        val viewModel = StudentLearningZoneViewModel(repository = createInMemoryStore())
        composeRule.setContent {
            ChatoffTheme(themeMode = ThemeMode.LIGHT, textScale = TextScaleOption.STANDARD) {
                val state by viewModel.uiState.collectAsStateWithLifecycle()
                MyProgressModuleScreen(
                    uiState = state,
                    onBackToDashboard = {},
                    onOpenQuizAndTest = {},
                    onOpenPracticeZone = {}
                )
            }
        }
        composeRule.onNodeWithText("No Recorded Attempts Yet").assertIsDisplayed()
    }
}
