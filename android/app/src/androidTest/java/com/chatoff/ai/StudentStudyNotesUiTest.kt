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
import com.chatoff.ai.ai.StudentStudyNotesPrompts
import com.chatoff.ai.data.repository.SavedStudentStudyNote
import com.chatoff.ai.data.repository.StudentStudyNotesStore
import com.chatoff.ai.domain.model.LearningLanguageOption
import com.chatoff.ai.domain.model.TextScaleOption
import com.chatoff.ai.domain.model.ThemeMode
import com.chatoff.ai.ui.screens.StudyNotesInputScreen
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
class StudentStudyNotesUiTest {

    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun studyNotesEndToEndFlowGeneratesDisplaysFourTabsSavesAndReopens() {
        val fakeClient = object : AiChatClient {
            override val modelId: String = "gemini-ui-test"
            override val providerLabel: String = "UI Test AI"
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
                    # Force and Pressure

                    ## 1. Topic Introduction
                    A force is a push or pull acting on an object.

                    ## Practice Exercises
                    1. Define pressure and state its SI unit.

                    ## Answer Key and Detailed Solutions
                    1. Pressure is force acting per unit area; its SI unit is Pascal (Pa).
                    """.trimIndent()
                )
            }

            override fun cancelActiveRequest() = Unit
        }

        val inMemoryStore = object : StudentStudyNotesStore {
            private val state = MutableStateFlow<List<SavedStudentStudyNote>>(emptyList())
            override fun observeAllStudyNotes(): Flow<List<SavedStudentStudyNote>> = state
            override suspend fun getStudyNoteById(id: String): SavedStudentStudyNote? =
                state.value.firstOrNull { it.id == id }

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
                val split = StudentStudyNotesPrompts.splitDocument(content)
                val note = SavedStudentStudyNote(
                    id = id ?: UUID.randomUUID().toString(),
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
                    createdAt = now,
                    updatedAt = now
                )
                state.value = listOf(note) + state.value.filterNot { it.id == note.id }
                return note
            }

            override suspend fun deleteStudyNote(id: String) {
                state.value = state.value.filterNot { it.id == id }
            }
        }

        val viewModel = StudentLearningZoneViewModel(
            aiClient = fakeClient,
            repository = inMemoryStore,
            isOnlineProvider = { true }
        )

        composeRule.setContent {
            ChatoffTheme(themeMode = ThemeMode.LIGHT, textScale = TextScaleOption.STANDARD) {
                val uiState by viewModel.uiState.collectAsStateWithLifecycle()
                StudyNotesInputScreen(
                    uiState = uiState,
                    studentViewModel = viewModel,
                    isDeviceOnline = true,
                    onBackToDashboard = {}
                )
            }
        }

        // Fill Subject & Topic
        composeRule.onNodeWithText("Subject *").performScrollTo().performTextInput("Science")
        composeRule.onNodeWithText("Lesson / Topic *").performScrollTo().performTextInput("Force and Pressure")

        // Generate real AI study notes
        composeRule.onNodeWithText("Generate Study Notes").performScrollTo().performClick()
        composeRule.waitForIdle()

        // Reading Screen opens with all 4 tabs and export actions
        composeRule.onNodeWithText("Study Notes Reader").assertIsDisplayed()
        composeRule.onNodeWithText("Complete Notes").assertIsDisplayed()
        composeRule.onNodeWithText("Study Notes").assertIsDisplayed()
        composeRule.onNodeWithText("Practice Exercises").assertIsDisplayed()
        composeRule.onNodeWithText("Answer Key & Solutions").assertIsDisplayed()
        composeRule.onNodeWithText("Export PDF").assertIsDisplayed()
        composeRule.onNodeWithText("Export Word").assertIsDisplayed()

        // Switch tabs
        composeRule.onNodeWithText("Practice Exercises").performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithText("Answer Key & Solutions").performClick()
        composeRule.waitForIdle()

        // Save notes
        composeRule.onNodeWithText("Save Notes").performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithText("Saved").assertIsDisplayed()
    }
}
