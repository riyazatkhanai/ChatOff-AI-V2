package com.chatoff.ai.ui.viewmodel

import android.content.Intent
import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.chatoff.ai.AppContainer
import com.chatoff.ai.ai.AiChatClient
import com.chatoff.ai.ai.AiChatRequest
import com.chatoff.ai.ai.GeminiServiceException
import com.chatoff.ai.ai.ShortAnswerGradeResult
import com.chatoff.ai.ai.StudentPracticeAndCompanionEngine
import com.chatoff.ai.ai.StudentQuizTestEngine
import com.chatoff.ai.ai.StudentStudyNotesPrompts
import com.chatoff.ai.ai.StudyNotesPromptPayload
import com.chatoff.ai.ai.StudyNotesReadingTab
import com.chatoff.ai.brand.ChatoffErrorMapper
import com.chatoff.ai.data.repository.SavedStudentStudyNote
import com.chatoff.ai.data.repository.StudentStudyNotesStore
import com.chatoff.ai.domain.model.CompanionChatMessage
import com.chatoff.ai.domain.model.CompanionStudyMode
import com.chatoff.ai.domain.model.CompletedTestAttempt
import com.chatoff.ai.domain.model.EducationBoardOption
import com.chatoff.ai.domain.model.EducationLevelOption
import com.chatoff.ai.domain.model.ExamExportDocType
import com.chatoff.ai.domain.model.ExamQuestion
import com.chatoff.ai.domain.model.ExamQuestionType
import com.chatoff.ai.domain.model.ExamResultReviewFilter
import com.chatoff.ai.domain.model.GeneratedTestPaper
import com.chatoff.ai.domain.model.LearningHistoryDateFilter
import com.chatoff.ai.domain.model.LearningHistoryEntry
import com.chatoff.ai.domain.model.LearningHistoryModuleFilter
import com.chatoff.ai.domain.model.LearningLanguageOption
import com.chatoff.ai.domain.model.PracticeAnswerState
import com.chatoff.ai.domain.model.PracticeFormState
import com.chatoff.ai.domain.model.QuizDifficultyOption
import com.chatoff.ai.domain.model.QuizQuestionCountOption
import com.chatoff.ai.domain.model.QuizQuestionTypeOption
import com.chatoff.ai.domain.model.QuizTestFormState
import com.chatoff.ai.domain.model.QuizTestValidationResult
import com.chatoff.ai.domain.model.QuizTimeLimitOption
import com.chatoff.ai.domain.model.SavedCompanionSession
import com.chatoff.ai.domain.model.SavedPracticeSession
import com.chatoff.ai.domain.model.StudentLearningZoneValidator
import com.chatoff.ai.domain.model.StudentProgressCalculator
import com.chatoff.ai.domain.model.StudentProgressSummary
import com.chatoff.ai.domain.model.StudentQuestionAnswer
import com.chatoff.ai.domain.model.StudyNotesFormState
import com.chatoff.ai.domain.model.StudyNotesValidationResult
import com.chatoff.ai.domain.model.Subject
import com.chatoff.ai.domain.model.ValidatedQuizTestConfig
import com.chatoff.ai.domain.model.ValidatedStudyNotesConfig
import com.chatoff.ai.export.DocPageSize
import com.chatoff.ai.export.DocumentExporter
import com.chatoff.ai.export.ExportFormat
import com.chatoff.ai.export.ExportScope
import com.chatoff.ai.export.ExportedDocumentResult
import com.chatoff.ai.visuals.AiResponseVisualSanitizer
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.roundToInt

enum class StudyNotesSessionStatus {
    IDLE,
    VALIDATING,
    GENERATING,
    STREAMING,
    COMPLETED,
    SAVING,
    SAVED,
    EXPORTING,
    ERROR
}

data class StudyNotesSessionState(
    val isReadingView: Boolean = false,
    val status: StudyNotesSessionStatus = StudyNotesSessionStatus.IDLE,
    val activeConfig: ValidatedStudyNotesConfig? = null,
    val activeSavedNoteId: String? = null,
    val documentTitle: String = "",
    val documentSubtitle: String = "",
    val markdown: String = "",
    val activeTab: StudyNotesReadingTab = StudyNotesReadingTab.COMPLETE,
    val isGenerating: Boolean = false,
    val wasStopped: Boolean = false,
    val errorMessage: String? = null,
    val statusMessage: String? = null,
    val isSaving: Boolean = false,
    val isExporting: Boolean = false,
    val lastExportResult: ExportedDocumentResult? = null,
    val exportErrorMessage: String? = null,
    val modelId: String = "",
    val lastSavedAt: Long? = null
) {
    val hasContent: Boolean
        get() = markdown.isNotBlank()
}

enum class QuizTestUiStage {
    SETUP,
    GENERATING,
    TAKING_EXAM,
    SUBMITTING,
    RESULT
}

data class QuizTestSessionState(
    val stage: QuizTestUiStage = QuizTestUiStage.SETUP,
    val activePaper: GeneratedTestPaper? = null,
    val currentQuestionIndex: Int = 0,
    val answersByQuestionId: Map<String, StudentQuestionAnswer> = emptyMap(),
    val examStartedEpochMs: Long = 0L,
    val examDeadlineEpochMs: Long? = null,
    val remainingSeconds: Long? = null,
    val isTimerExpired: Boolean = false,
    val completedAttempt: CompletedTestAttempt? = null,
    val reviewFilter: ExamResultReviewFilter = ExamResultReviewFilter.ALL,
    val isGenerating: Boolean = false,
    val isExporting: Boolean = false,
    val activeExportDocType: ExamExportDocType? = null,
    val lastExportResult: ExportedDocumentResult? = null,
    val exportErrorMessage: String? = null,
    val errorMessage: String? = null,
    val statusMessage: String? = null,
    val warningMessage: String? = null
) {
    val currentQuestion: ExamQuestion?
        get() = activePaper?.questions?.getOrNull(currentQuestionIndex)

    val answeredCount: Int
        get() {
            val paper = activePaper ?: return 0
            return paper.questions.count { q -> answersByQuestionId[q.id]?.isAnswered(q) == true }
        }

    val unansweredCount: Int
        get() {
            val paper = activePaper ?: return 0
            return (paper.questions.size - answeredCount).coerceAtLeast(0)
        }

    val markedForReviewCount: Int
        get() {
            val paper = activePaper ?: return 0
            return paper.questions.count { q -> answersByQuestionId[q.id]?.markedForReview == true }
        }
}

enum class PracticeUiStage {
    SETUP,
    GENERATING,
    PRACTICING
}

data class PracticeSessionState(
    val stage: PracticeUiStage = PracticeUiStage.SETUP,
    val activeSessionId: String? = null,
    val title: String = "",
    val educationLevel: String = "",
    val educationBoard: String = "",
    val subject: String = "",
    val topic: String = "",
    val difficulty: String = "",
    val language: LearningLanguageOption = LearningLanguageOption.ENGLISH,
    val questions: List<ExamQuestion> = emptyList(),
    val activeQuestionIds: List<String> = emptyList(),
    val currentIndex: Int = 0,
    val answersByQuestionId: Map<String, PracticeAnswerState> = emptyMap(),
    val isRetryIncorrectMode: Boolean = false,
    val isGenerating: Boolean = false,
    val isSaving: Boolean = false,
    val errorMessage: String? = null,
    val statusMessage: String? = null
) {
    val visibleQuestions: List<ExamQuestion>
        get() = if (activeQuestionIds.isEmpty()) {
            questions
        } else {
            val idSet = activeQuestionIds.toSet()
            questions.filter { it.id in idSet }
        }

    val currentQuestion: ExamQuestion?
        get() = visibleQuestions.getOrNull(currentIndex)

    val checkedCount: Int
        get() = answersByQuestionId.values.count { it.isChecked }

    val correctCount: Int
        get() = answersByQuestionId.values.count { it.isChecked && it.isCorrect }

    val incorrectCount: Int
        get() = answersByQuestionId.values.count { it.isChecked && !it.isCorrect }
}

data class CompanionSessionState(
    val activeSessionId: String = UUID.randomUUID().toString(),
    val educationLevel: EducationLevelOption = EducationLevelOption.CLASS_8,
    val customEducationLevel: String = "",
    val educationBoard: EducationBoardOption = EducationBoardOption.CBSE,
    val customEducationBoard: String = "",
    val subject: String = "Mathematics",
    val language: LearningLanguageOption = LearningLanguageOption.ENGLISH,
    val mode: CompanionStudyMode = CompanionStudyMode.DOUBT_SOLVING,
    val messages: List<CompanionChatMessage> = emptyList(),
    val streamingAssistantText: String = "",
    val isGenerating: Boolean = false,
    val errorMessage: String? = null,
    val statusMessage: String? = null,
    val createdAt: Long = System.currentTimeMillis()
) {
    val effectiveEducationLevel: String
        get() = if (educationLevel.requiresCustomInput && customEducationLevel.isNotBlank()) {
            customEducationLevel.trim()
        } else {
            educationLevel.displayLabel
        }

    val effectiveEducationBoard: String
        get() = if (educationBoard.supportsCustomInput && customEducationBoard.isNotBlank()) {
            customEducationBoard.trim()
        } else {
            educationBoard.displayLabel
        }
}

data class HistoryFilterState(
    val searchQuery: String = "",
    val moduleFilter: LearningHistoryModuleFilter = LearningHistoryModuleFilter.ALL,
    val subjectFilter: String = "All Subjects",
    val educationLevelFilter: String = "All Classes",
    val dateFilter: LearningHistoryDateFilter = LearningHistoryDateFilter.ALL_TIME
)

data class StudentLearningZoneUiState(
    // Module 1: Study Notes
    val studyNotesForm: StudyNotesFormState = StudyNotesFormState(),
    val studyNotesValidation: StudyNotesValidationResult = StudyNotesValidationResult(),
    val showStudyNotesErrors: Boolean = false,
    val submittedStudyNotesConfig: ValidatedStudyNotesConfig? = null,
    val studyNotesSession: StudyNotesSessionState = StudyNotesSessionState(),
    val savedStudyNotes: List<SavedStudentStudyNote> = emptyList(),

    // Module 2: Quiz & Test
    val quizTestForm: QuizTestFormState = QuizTestFormState(),
    val quizTestValidation: QuizTestValidationResult = QuizTestValidationResult(),
    val showQuizTestErrors: Boolean = false,
    val submittedQuizTestConfig: ValidatedQuizTestConfig? = null,
    val quizTestSession: QuizTestSessionState = QuizTestSessionState(),
    val savedTestPapers: List<GeneratedTestPaper> = emptyList(),
    val savedTestAttempts: List<CompletedTestAttempt> = emptyList(),

    // Module 3: Practice Zone
    val practiceForm: PracticeFormState = PracticeFormState(),
    val practiceFormError: String? = null,
    val practiceSession: PracticeSessionState = PracticeSessionState(),
    val savedPracticeSessions: List<SavedPracticeSession> = emptyList(),

    // Module 4: My Progress (100% real computed analytics from Room attempts & practice sessions)
    val progressSummary: StudentProgressSummary = StudentProgressSummary(),

    // Module 5: AI Study Companion
    val companionSession: CompanionSessionState = CompanionSessionState(),
    val savedCompanionSessions: List<SavedCompanionSession> = emptyList(),

    // Module 6: My Learning History
    val historyFilter: HistoryFilterState = HistoryFilterState()
)

/**
 * Lifecycle-aware ViewModel for all 6 modules of CHATOFF AI Student Learning Zone:
 * 1. Study Notes (real streaming AI + Room + PDF/Word export)
 * 2. Quiz & Test (real AI exam generation, interactive exam attempt, lifecycle-safe timer,
 *    honest deterministic + AI rubric grading, negative marking, Room persistence, 3-doc PDF/Word export & share)
 * 3. Practice Zone (real AI topic drills, instant check & explanation, retry incorrect, Room persistence)
 * 4. My Progress (100% real computed metrics from Room test attempts & practice sessions)
 * 5. AI Study Companion (real multi-turn streaming tutoring via AiChatClient + Room persistence)
 * 6. My Learning History (unified searchable & filterable offline archive across all 5 Room tables)
 */
class StudentLearningZoneViewModel(
    private val aiClient: AiChatClient? = null,
    private val repository: StudentStudyNotesStore? = null,
    private val documentExporter: DocumentExporter? = null,
    private val isOnlineProvider: () -> Boolean = { true },
    private val clockProvider: () -> Long = { System.currentTimeMillis() }
) : ViewModel() {

    private val _uiState = MutableStateFlow(StudentLearningZoneUiState())
    val uiState: StateFlow<StudentLearningZoneUiState> = _uiState.asStateFlow()

    private var studyNotesGenerationJob: Job? = null
    private val studyNotesInFlight = AtomicBoolean(false)

    private var quizGenerationJob: Job? = null
    private val quizGenerationInFlight = AtomicBoolean(false)
    private var quizTimerJob: Job? = null
    private val quizSubmitInFlight = AtomicBoolean(false)

    private var practiceGenerationJob: Job? = null
    private val practiceInFlight = AtomicBoolean(false)

    private var companionGenerationJob: Job? = null
    private val companionInFlight = AtomicBoolean(false)
    private var lastCompanionUserPrompt: String? = null

    init {
        observeAllStudentRecords()
    }

    private fun observeAllStudentRecords() {
        val store = repository ?: return

        viewModelScope.launch {
            store.observeAllStudyNotes()
                .catch { }
                .collect { notes ->
                    _uiState.update { it.copy(savedStudyNotes = notes) }
                }
        }

        viewModelScope.launch {
            store.observeAllTestPapers()
                .catch { }
                .collect { papers ->
                    _uiState.update { it.copy(savedTestPapers = papers) }
                }
        }

        viewModelScope.launch {
            store.observeAllTestAttempts()
                .catch { }
                .collect { attempts ->
                    _uiState.update { state ->
                        state.copy(
                            savedTestAttempts = attempts,
                            progressSummary = StudentProgressCalculator.calculate(
                                testAttempts = attempts,
                                practiceSessions = state.savedPracticeSessions
                            )
                        )
                    }
                }
        }

        viewModelScope.launch {
            store.observeAllPracticeSessions()
                .catch { }
                .collect { sessions ->
                    _uiState.update { state ->
                        state.copy(
                            savedPracticeSessions = sessions,
                            progressSummary = StudentProgressCalculator.calculate(
                                testAttempts = state.savedTestAttempts,
                                practiceSessions = sessions
                            )
                        )
                    }
                }
        }

        viewModelScope.launch {
            store.observeAllCompanionSessions()
                .catch { }
                .collect { sessions ->
                    _uiState.update { it.copy(savedCompanionSessions = sessions) }
                }
        }
    }

    // =========================================================================
    // MODULE 1: STUDY NOTES FORM & AI STREAMING GENERATION
    // =========================================================================

    fun updateStudyNotesEducationLevel(option: EducationLevelOption) {
        updateStudyNotesForm { current ->
            current.copy(
                educationLevel = option,
                customEducationLevel = if (option.requiresCustomInput) current.customEducationLevel else ""
            )
        }
    }

    fun updateStudyNotesCustomEducationLevel(value: String) {
        updateStudyNotesForm { it.copy(customEducationLevel = value) }
    }

    fun updateStudyNotesEducationBoard(option: EducationBoardOption) {
        updateStudyNotesForm { current ->
            current.copy(
                educationBoard = option,
                customEducationBoard = if (option.supportsCustomInput) current.customEducationBoard else ""
            )
        }
    }

    fun updateStudyNotesCustomEducationBoard(value: String) {
        updateStudyNotesForm { it.copy(customEducationBoard = value) }
    }

    fun updateStudyNotesSubject(value: String) {
        updateStudyNotesForm { it.copy(subject = value) }
    }

    fun updateStudyNotesTopic(value: String) {
        updateStudyNotesForm { it.copy(topic = value) }
    }

    fun updateStudyNotesLanguage(option: LearningLanguageOption) {
        updateStudyNotesForm { it.copy(language = option) }
    }

    fun submitStudyNotesConfiguration(): Boolean {
        val currentForm = _uiState.value.studyNotesForm
        val validation = StudentLearningZoneValidator.validateStudyNotes(currentForm)
        _uiState.update { state ->
            state.copy(
                studyNotesValidation = validation,
                showStudyNotesErrors = !validation.isValid,
                submittedStudyNotesConfig = validation.validatedConfig
            )
        }
        return validation.isValid
    }

    fun clearStudyNotesSubmittedPreview() {
        _uiState.update { it.copy(submittedStudyNotesConfig = null) }
    }

    fun resetStudyNotesForm() {
        stopStudyNotesGeneration()
        _uiState.update { state ->
            state.copy(
                studyNotesForm = StudyNotesFormState(),
                studyNotesValidation = StudyNotesValidationResult(),
                showStudyNotesErrors = false,
                submittedStudyNotesConfig = null,
                studyNotesSession = StudyNotesSessionState()
            )
        }
    }

    private fun updateStudyNotesForm(transform: (StudyNotesFormState) -> StudyNotesFormState) {
        _uiState.update { state ->
            val updatedForm = transform(state.studyNotesForm)
            val revalidated = if (state.showStudyNotesErrors) {
                StudentLearningZoneValidator.validateStudyNotes(updatedForm)
            } else {
                state.studyNotesValidation
            }
            state.copy(
                studyNotesForm = updatedForm,
                studyNotesValidation = revalidated,
                submittedStudyNotesConfig = null
            )
        }
    }

    fun generateStudyNotes(): Boolean {
        if (studyNotesInFlight.get() || _uiState.value.studyNotesSession.isGenerating) {
            return false
        }

        _uiState.update { state ->
            state.copy(
                studyNotesSession = state.studyNotesSession.copy(
                    status = StudyNotesSessionStatus.VALIDATING,
                    errorMessage = null,
                    statusMessage = null
                )
            )
        }

        val (payload, validation) = StudentStudyNotesPrompts.validateAndBuildPrompt(_uiState.value.studyNotesForm)
        _uiState.update { state ->
            state.copy(
                studyNotesValidation = validation,
                showStudyNotesErrors = !validation.isValid,
                submittedStudyNotesConfig = validation.validatedConfig
            )
        }

        if (payload == null) {
            _uiState.update { state ->
                state.copy(
                    studyNotesSession = state.studyNotesSession.copy(
                        status = StudyNotesSessionStatus.IDLE
                    )
                )
            }
            return false
        }

        launchStudyNotesStream(payload = payload, preserveSavedNoteId = null)
        return true
    }

    fun regenerateStudyNotes(): Boolean {
        if (studyNotesInFlight.get() || _uiState.value.studyNotesSession.isGenerating) {
            return false
        }
        val activeConfig = _uiState.value.studyNotesSession.activeConfig
        if (activeConfig != null) {
            val payload = StudentStudyNotesPrompts.buildPrompt(activeConfig)
            launchStudyNotesStream(
                payload = payload,
                preserveSavedNoteId = _uiState.value.studyNotesSession.activeSavedNoteId
            )
            return true
        }
        return generateStudyNotes()
    }

    fun retryStudyNotesGeneration(): Boolean = regenerateStudyNotes()

    private fun launchStudyNotesStream(
        payload: StudyNotesPromptPayload,
        preserveSavedNoteId: String?
    ) {
        if (!studyNotesInFlight.compareAndSet(false, true)) return

        val client = aiClient
        if (client == null) {
            studyNotesInFlight.set(false)
            _uiState.update { state ->
                state.copy(
                    studyNotesSession = state.studyNotesSession.copy(
                        isReadingView = true,
                        activeConfig = payload.config,
                        documentTitle = payload.suggestedTitle,
                        documentSubtitle = payload.suggestedSubtitle,
                        status = StudyNotesSessionStatus.ERROR,
                        isGenerating = false,
                        errorMessage = "Study Notes AI client is not available. Please restart CHATOFF AI."
                    )
                )
            }
            return
        }

        if (!isOnlineProvider()) {
            studyNotesInFlight.set(false)
            _uiState.update { state ->
                state.copy(
                    studyNotesSession = state.studyNotesSession.copy(
                        isReadingView = true,
                        activeConfig = payload.config,
                        activeSavedNoteId = preserveSavedNoteId,
                        documentTitle = payload.suggestedTitle,
                        documentSubtitle = payload.suggestedSubtitle,
                        status = StudyNotesSessionStatus.ERROR,
                        isGenerating = false,
                        wasStopped = false,
                        errorMessage = OFFLINE_ERROR_MESSAGE,
                        statusMessage = null
                    )
                )
            }
            return
        }

        _uiState.update { state ->
            state.copy(
                studyNotesSession = StudyNotesSessionState(
                    isReadingView = true,
                    status = StudyNotesSessionStatus.GENERATING,
                    activeConfig = payload.config,
                    activeSavedNoteId = preserveSavedNoteId,
                    documentTitle = payload.suggestedTitle,
                    documentSubtitle = payload.suggestedSubtitle,
                    markdown = "",
                    activeTab = StudyNotesReadingTab.COMPLETE,
                    isGenerating = true,
                    wasStopped = false,
                    errorMessage = null,
                    statusMessage = null,
                    modelId = client.modelId
                )
            )
        }

        studyNotesGenerationJob?.cancel()
        studyNotesGenerationJob = viewModelScope.launch {
            val buffer = StringBuilder()
            var lastEmittedLength = 0

            try {
                val aiRequest = AiChatRequest(
                    subject = Subject.START_NEW_CHAT,
                    priorMessages = emptyList(),
                    userPrompt = payload.userPrompt,
                    attachments = emptyList(),
                    projectInstructions = payload.systemInstructions,
                    projectRetrievedContext = null,
                    educationalTool = null
                )

                client.streamChatResponse(aiRequest).collect { chunk ->
                    if (chunk.isEmpty()) return@collect
                    buffer.append(chunk)
                    val shouldEmit = lastEmittedLength == 0 || (buffer.length - lastEmittedLength >= 24)
                    if (shouldEmit) {
                        val sanitized = AiResponseVisualSanitizer.sanitize(
                            buffer.toString(),
                            isStreaming = true
                        )
                        _uiState.update { state ->
                            state.copy(
                                studyNotesSession = state.studyNotesSession.copy(
                                    status = StudyNotesSessionStatus.STREAMING,
                                    markdown = sanitized,
                                    isGenerating = true,
                                    errorMessage = null
                                )
                            )
                        }
                        lastEmittedLength = buffer.length
                    }
                }

                val finalMarkdown = AiResponseVisualSanitizer.sanitize(
                    buffer.toString(),
                    isStreaming = false
                ).trim()

                if (finalMarkdown.isEmpty()) {
                    _uiState.update { state ->
                        state.copy(
                            studyNotesSession = state.studyNotesSession.copy(
                                status = StudyNotesSessionStatus.ERROR,
                                isGenerating = false,
                                errorMessage = ChatoffErrorMapper.EMPTY_RESPONSE
                            )
                        )
                    }
                } else {
                    _uiState.update { state ->
                        state.copy(
                            studyNotesSession = state.studyNotesSession.copy(
                                status = StudyNotesSessionStatus.COMPLETED,
                                markdown = finalMarkdown,
                                isGenerating = false,
                                wasStopped = false,
                                errorMessage = null,
                                modelId = client.modelId
                            )
                        )
                    }
                }
            } catch (ce: CancellationException) {
                val partial = AiResponseVisualSanitizer.sanitize(
                    buffer.toString(),
                    isStreaming = false
                ).trim()
                _uiState.update { state ->
                    state.copy(
                        studyNotesSession = state.studyNotesSession.copy(
                            status = if (partial.isNotEmpty()) {
                                StudyNotesSessionStatus.COMPLETED
                            } else {
                                StudyNotesSessionStatus.IDLE
                            },
                            markdown = partial,
                            isGenerating = false,
                            wasStopped = true,
                            errorMessage = null,
                            statusMessage = if (partial.isNotEmpty()) {
                                "Generation stopped. Partial study notes kept."
                            } else {
                                "Generation stopped."
                            }
                        )
                    )
                }
                throw ce
            } catch (gse: GeminiServiceException) {
                val message = mapGeminiException(gse, "StudentStudyNotes")
                _uiState.update { state ->
                    state.copy(
                        studyNotesSession = state.studyNotesSession.copy(
                            status = StudyNotesSessionStatus.ERROR,
                            isGenerating = false,
                            errorMessage = message
                        )
                    )
                }
            } catch (t: Throwable) {
                val message = mapGenericThrowable(t, "StudentStudyNotes", OFFLINE_ERROR_MESSAGE)
                _uiState.update { state ->
                    state.copy(
                        studyNotesSession = state.studyNotesSession.copy(
                            status = StudyNotesSessionStatus.ERROR,
                            isGenerating = false,
                            errorMessage = message
                        )
                    )
                }
            } finally {
                studyNotesInFlight.set(false)
            }
        }
    }

    fun stopStudyNotesGeneration() {
        val job = studyNotesGenerationJob
        if (studyNotesInFlight.get() || _uiState.value.studyNotesSession.isGenerating || job?.isActive == true) {
            aiClient?.cancelActiveRequest()
            job?.cancel()
            studyNotesGenerationJob = null
            studyNotesInFlight.set(false)
            _uiState.update { state ->
                val hasPartial = state.studyNotesSession.markdown.isNotBlank()
                state.copy(
                    studyNotesSession = state.studyNotesSession.copy(
                        isGenerating = false,
                        wasStopped = true,
                        status = if (hasPartial) StudyNotesSessionStatus.COMPLETED else StudyNotesSessionStatus.IDLE,
                        statusMessage = if (hasPartial) {
                            "Generation stopped. Partial study notes kept."
                        } else {
                            "Generation stopped."
                        }
                    )
                )
            }
        }
    }

    fun selectStudyNotesTab(tab: StudyNotesReadingTab) {
        _uiState.update { state ->
            state.copy(studyNotesSession = state.studyNotesSession.copy(activeTab = tab))
        }
    }

    fun backToStudyNotesSetup() {
        stopStudyNotesGeneration()
        _uiState.update { state ->
            state.copy(
                studyNotesSession = state.studyNotesSession.copy(
                    isReadingView = false,
                    statusMessage = null,
                    exportErrorMessage = null
                )
            )
        }
    }

    fun openActiveReadingSessionIfAvailable() {
        if (_uiState.value.studyNotesSession.hasContent) {
            _uiState.update { state ->
                state.copy(studyNotesSession = state.studyNotesSession.copy(isReadingView = true))
            }
        }
    }

    fun saveCurrentStudyNotes() {
        val store = repository ?: run {
            _uiState.update { state ->
                state.copy(
                    studyNotesSession = state.studyNotesSession.copy(
                        errorMessage = "Local database storage is not available."
                    )
                )
            }
            return
        }
        val session = _uiState.value.studyNotesSession
        val config = session.activeConfig
        if (session.isGenerating || session.isSaving || session.markdown.isBlank()) return

        viewModelScope.launch {
            _uiState.update { state ->
                state.copy(
                    studyNotesSession = state.studyNotesSession.copy(
                        isSaving = true,
                        status = StudyNotesSessionStatus.SAVING,
                        errorMessage = null,
                        statusMessage = null
                    )
                )
            }

            runCatching {
                store.saveStudyNote(
                    id = session.activeSavedNoteId,
                    title = session.documentTitle.ifBlank {
                        config?.let { StudentStudyNotesPrompts.buildTitle(it) } ?: "Study Notes"
                    },
                    educationLevel = config?.effectiveEducationLevel
                        ?: _uiState.value.studyNotesForm.educationLevel.displayLabel,
                    educationBoard = config?.effectiveEducationBoard
                        ?: _uiState.value.studyNotesForm.educationBoard.displayLabel,
                    subject = config?.subject ?: _uiState.value.studyNotesForm.subject,
                    topic = config?.topic ?: _uiState.value.studyNotesForm.topic,
                    language = config?.language ?: _uiState.value.studyNotesForm.language,
                    content = session.markdown,
                    modelId = session.modelId
                )
            }.onSuccess { saved ->
                _uiState.update { state ->
                    state.copy(
                        studyNotesSession = state.studyNotesSession.copy(
                            isSaving = false,
                            status = StudyNotesSessionStatus.SAVED,
                            activeSavedNoteId = saved.id,
                            documentTitle = saved.title,
                            documentSubtitle = saved.subtitle,
                            lastSavedAt = saved.updatedAt,
                            statusMessage = "Study notes saved to your device."
                        )
                    )
                }
            }.onFailure { err ->
                _uiState.update { state ->
                    state.copy(
                        studyNotesSession = state.studyNotesSession.copy(
                            isSaving = false,
                            status = StudyNotesSessionStatus.ERROR,
                            errorMessage = err.message ?: "Unable to save study notes right now."
                        )
                    )
                }
            }
        }
    }

    fun openSavedStudyNote(note: SavedStudentStudyNote) {
        stopStudyNotesGeneration()
        val matchedLevel = EducationLevelOption.entries.firstOrNull {
            it.displayLabel.equals(note.educationLevel, ignoreCase = true)
        } ?: EducationLevelOption.OTHER_CUSTOM
        val matchedBoard = EducationBoardOption.entries.firstOrNull {
            it.displayLabel.equals(note.educationBoard, ignoreCase = true)
        } ?: EducationBoardOption.CUSTOM

        val restoredConfig = ValidatedStudyNotesConfig(
            educationLevel = matchedLevel,
            effectiveEducationLevel = note.educationLevel,
            educationBoard = matchedBoard,
            effectiveEducationBoard = note.educationBoard,
            subject = note.subject,
            topic = note.topic,
            language = note.language
        )

        val restoredForm = StudyNotesFormState(
            educationLevel = matchedLevel,
            customEducationLevel = if (matchedLevel.requiresCustomInput) note.educationLevel else "",
            educationBoard = matchedBoard,
            customEducationBoard = if (matchedBoard.supportsCustomInput) note.educationBoard else "",
            subject = note.subject,
            topic = note.topic,
            language = note.language
        )

        _uiState.update { state ->
            state.copy(
                studyNotesForm = restoredForm,
                studyNotesValidation = StudentLearningZoneValidator.validateStudyNotes(restoredForm),
                showStudyNotesErrors = false,
                submittedStudyNotesConfig = restoredConfig,
                studyNotesSession = StudyNotesSessionState(
                    isReadingView = true,
                    status = StudyNotesSessionStatus.SAVED,
                    activeConfig = restoredConfig,
                    activeSavedNoteId = note.id,
                    documentTitle = note.title,
                    documentSubtitle = note.subtitle,
                    markdown = note.content,
                    activeTab = StudyNotesReadingTab.COMPLETE,
                    isGenerating = false,
                    wasStopped = false,
                    modelId = note.modelId,
                    lastSavedAt = note.updatedAt
                )
            )
        }
    }

    fun deleteSavedStudyNote(noteId: String) {
        val store = repository ?: return
        if (noteId.isBlank()) return
        viewModelScope.launch {
            runCatching { store.deleteStudyNote(noteId) }.onSuccess {
                _uiState.update { state ->
                    val current = state.studyNotesSession
                    val updatedSession = if (current.activeSavedNoteId == noteId) {
                        current.copy(
                            activeSavedNoteId = null,
                            lastSavedAt = null,
                            status = if (current.hasContent) StudyNotesSessionStatus.COMPLETED else StudyNotesSessionStatus.IDLE,
                            statusMessage = "Saved study notes deleted."
                        )
                    } else {
                        current
                    }
                    state.copy(studyNotesSession = updatedSession)
                }
            }
        }
    }

    fun exportStudyNotesToUri(targetUri: Uri, format: ExportFormat) {
        val exporter = documentExporter ?: run {
            _uiState.update { state ->
                state.copy(
                    studyNotesSession = state.studyNotesSession.copy(
                        exportErrorMessage = "Document exporter is not available."
                    )
                )
            }
            return
        }
        val session = _uiState.value.studyNotesSession
        if (session.isGenerating || session.isExporting || session.markdown.isBlank()) return

        viewModelScope.launch {
            _uiState.update { state ->
                state.copy(
                    studyNotesSession = state.studyNotesSession.copy(
                        isExporting = true,
                        status = StudyNotesSessionStatus.EXPORTING,
                        exportErrorMessage = null,
                        lastExportResult = null
                    )
                )
            }

            // Unwrap Result<ExportedDocumentResult> properly using getOrThrow()
            runCatching {
                exporter.exportDocumentToUri(
                    targetUri = targetUri,
                    title = session.documentTitle.ifBlank { "Study Notes" },
                    subtitle = session.documentSubtitle,
                    markdownContent = session.markdown,
                    format = format,
                    pageSize = DocPageSize.A4,
                    scope = ExportScope.SINGLE_ANSWER
                ).getOrThrow()
            }.onSuccess { result ->
                _uiState.update { state ->
                    state.copy(
                        studyNotesSession = state.studyNotesSession.copy(
                            isExporting = false,
                            status = if (session.activeSavedNoteId != null) {
                                StudyNotesSessionStatus.SAVED
                            } else {
                                StudyNotesSessionStatus.COMPLETED
                            },
                            lastExportResult = result,
                            exportErrorMessage = null
                        )
                    )
                }
            }.onFailure { err ->
                _uiState.update { state ->
                    state.copy(
                        studyNotesSession = state.studyNotesSession.copy(
                            isExporting = false,
                            status = if (session.activeSavedNoteId != null) {
                                StudyNotesSessionStatus.SAVED
                            } else {
                                StudyNotesSessionStatus.COMPLETED
                            },
                            exportErrorMessage = err.message
                                ?: "Could not export ${format.label}. Please try again."
                        )
                    )
                }
            }
        }
    }

    fun exportStudyNotesToDownloads(format: ExportFormat) {
        val exporter = documentExporter ?: return
        val session = _uiState.value.studyNotesSession
        if (session.isGenerating || session.isExporting || session.markdown.isBlank()) return

        viewModelScope.launch {
            _uiState.update { state ->
                state.copy(
                    studyNotesSession = state.studyNotesSession.copy(
                        isExporting = true,
                        status = StudyNotesSessionStatus.EXPORTING,
                        exportErrorMessage = null,
                        lastExportResult = null
                    )
                )
            }

            runCatching {
                exporter.exportDocument(
                    title = session.documentTitle.ifBlank { "Study Notes" },
                    subtitle = session.documentSubtitle,
                    markdownContent = session.markdown,
                    format = format,
                    pageSize = DocPageSize.A4,
                    saveToDownloads = true,
                    scope = ExportScope.SINGLE_ANSWER
                ).getOrThrow()
            }.onSuccess { result ->
                _uiState.update { state ->
                    state.copy(
                        studyNotesSession = state.studyNotesSession.copy(
                            isExporting = false,
                            status = if (session.activeSavedNoteId != null) {
                                StudyNotesSessionStatus.SAVED
                            } else {
                                StudyNotesSessionStatus.COMPLETED
                            },
                            lastExportResult = result,
                            exportErrorMessage = null
                        )
                    )
                }
            }.onFailure { err ->
                _uiState.update { state ->
                    state.copy(
                        studyNotesSession = state.studyNotesSession.copy(
                            isExporting = false,
                            status = if (session.activeSavedNoteId != null) {
                                StudyNotesSessionStatus.SAVED
                            } else {
                                StudyNotesSessionStatus.COMPLETED
                            },
                            exportErrorMessage = err.message
                                ?: "Could not export ${format.label}. Please try again."
                        )
                    )
                }
            }
        }
    }

    fun onStudyNotesExportCancelled(format: ExportFormat) {
        _uiState.update { state ->
            state.copy(
                studyNotesSession = state.studyNotesSession.copy(
                    isExporting = false,
                    statusMessage = "${format.label} save cancelled."
                )
            )
        }
    }

    fun buildStudyNotesShareIntent(result: ExportedDocumentResult): Intent? =
        documentExporter?.buildShareIntent(result)

    fun clearStudyNotesExportStatus() {
        _uiState.update { state ->
            state.copy(
                studyNotesSession = state.studyNotesSession.copy(
                    lastExportResult = null,
                    exportErrorMessage = null
                )
            )
        }
    }

    fun clearStudyNotesStatusMessage() {
        _uiState.update { state ->
            state.copy(
                studyNotesSession = state.studyNotesSession.copy(
                    statusMessage = null,
                    errorMessage = null
                )
            )
        }
    }

    // =========================================================================
    // MODULE 2: QUIZ & TEST — CONFIGURATION, AI GENERATION, EXAM, TIMER, SCORING & EXPORT
    // =========================================================================

    fun updateQuizEducationLevel(option: EducationLevelOption) {
        updateQuizForm { current ->
            current.copy(
                educationLevel = option,
                customEducationLevel = if (option.requiresCustomInput) current.customEducationLevel else ""
            )
        }
    }

    fun updateQuizCustomEducationLevel(value: String) {
        updateQuizForm { it.copy(customEducationLevel = value) }
    }

    fun updateQuizEducationBoard(option: EducationBoardOption) {
        updateQuizForm { current ->
            current.copy(
                educationBoard = option,
                customEducationBoard = if (option.supportsCustomInput) current.customEducationBoard else ""
            )
        }
    }

    fun updateQuizCustomEducationBoard(value: String) {
        updateQuizForm { it.copy(customEducationBoard = value) }
    }

    fun updateQuizSubject(value: String) {
        updateQuizForm { it.copy(subject = value) }
    }

    fun updateQuizTopic(value: String) {
        updateQuizForm { it.copy(topic = value) }
    }

    fun updateQuizLanguage(option: LearningLanguageOption) {
        updateQuizForm { it.copy(language = option) }
    }

    fun updateQuizQuestionCountOption(option: QuizQuestionCountOption) {
        updateQuizForm { current ->
            val previousCount = StudentLearningZoneValidator
                .resolveQuestionCount(current.questionCountOption, current.customQuestionCount)
                .first
            val nextCount = option.fixedCount
            val currentMarks = current.totalMarksInput.trim().toIntOrNull()
            val syncedMarks = if (
                nextCount != null &&
                (currentMarks == null || currentMarks == previousCount)
            ) {
                nextCount.toString()
            } else {
                current.totalMarksInput
            }
            current.copy(
                questionCountOption = option,
                customQuestionCount = if (option == QuizQuestionCountOption.CUSTOM) {
                    current.customQuestionCount
                } else {
                    ""
                },
                totalMarksInput = syncedMarks
            )
        }
    }

    fun updateQuizCustomQuestionCount(value: String) {
        val digitsOnly = value.filter { it.isDigit() }.take(3)
        updateQuizForm { it.copy(customQuestionCount = digitsOnly) }
    }

    fun updateQuizDifficultyOption(option: QuizDifficultyOption) {
        updateQuizForm { current ->
            current.copy(
                difficultyOption = option,
                customDifficulty = if (option.requiresCustomInput) current.customDifficulty else ""
            )
        }
    }

    fun updateQuizCustomDifficulty(value: String) {
        updateQuizForm { it.copy(customDifficulty = value) }
    }

    fun updateQuizQuestionType(option: QuizQuestionTypeOption) {
        updateQuizForm { it.copy(questionType = option) }
    }

    fun updateQuizTotalMarks(value: String) {
        val digitsOnly = value.filter { it.isDigit() }.take(4)
        updateQuizForm { it.copy(totalMarksInput = digitsOnly) }
    }

    fun updateQuizNegativeMarking(enabled: Boolean) {
        updateQuizForm { it.copy(negativeMarkingEnabled = enabled) }
    }

    fun updateQuizNegativePenalty(value: String) {
        var dotSeen = false
        val sanitized = buildString {
            for (ch in value) {
                if (length >= 5) break
                if (ch.isDigit()) {
                    append(ch)
                } else if (ch == '.' && !dotSeen) {
                    dotSeen = true
                    append(ch)
                }
            }
        }
        updateQuizForm { it.copy(negativeMarkPenaltyInput = sanitized) }
    }

    fun updateQuizTimeLimitOption(option: QuizTimeLimitOption) {
        updateQuizForm { current ->
            current.copy(
                timeLimitOption = option,
                customTimeLimitMinutes = if (option == QuizTimeLimitOption.CUSTOM) {
                    current.customTimeLimitMinutes
                } else {
                    ""
                }
            )
        }
    }

    fun updateQuizCustomTimeLimitMinutes(value: String) {
        val digitsOnly = value.filter { it.isDigit() }.take(3)
        updateQuizForm { it.copy(customTimeLimitMinutes = digitsOnly) }
    }

    fun submitQuizTestConfiguration(): Boolean {
        val currentForm = _uiState.value.quizTestForm
        val validation = StudentLearningZoneValidator.validateQuizTest(currentForm)
        _uiState.update { state ->
            state.copy(
                quizTestValidation = validation,
                showQuizTestErrors = !validation.isValid,
                submittedQuizTestConfig = validation.validatedConfig
            )
        }
        return validation.isValid
    }

    fun clearQuizSubmittedPreview() {
        _uiState.update { it.copy(submittedQuizTestConfig = null) }
    }

    fun resetQuizTestForm() {
        stopQuizGeneration()
        stopExamTimer()
        _uiState.update { state ->
            state.copy(
                quizTestForm = QuizTestFormState(),
                quizTestValidation = QuizTestValidationResult(),
                showQuizTestErrors = false,
                submittedQuizTestConfig = null,
                quizTestSession = QuizTestSessionState()
            )
        }
    }

    private fun updateQuizForm(transform: (QuizTestFormState) -> QuizTestFormState) {
        _uiState.update { state ->
            val updatedForm = transform(state.quizTestForm)
            val revalidated = if (state.showQuizTestErrors) {
                StudentLearningZoneValidator.validateQuizTest(updatedForm)
            } else {
                state.quizTestValidation
            }
            state.copy(
                quizTestForm = updatedForm,
                quizTestValidation = revalidated,
                submittedQuizTestConfig = null
            )
        }
    }

    fun generateQuizTest(): Boolean {
        if (quizGenerationInFlight.get() || _uiState.value.quizTestSession.isGenerating) {
            return false
        }

        val valid = submitQuizTestConfiguration()
        val config = _uiState.value.submittedQuizTestConfig
        if (!valid || config == null) return false

        val client = aiClient
        if (client == null) {
            _uiState.update { state ->
                state.copy(
                    quizTestSession = state.quizTestSession.copy(
                        stage = QuizTestUiStage.SETUP,
                        isGenerating = false,
                        errorMessage = "Quiz & Test AI client is not available. Please restart CHATOFF AI."
                    )
                )
            }
            return false
        }

        if (!isOnlineProvider()) {
            _uiState.update { state ->
                state.copy(
                    quizTestSession = state.quizTestSession.copy(
                        stage = QuizTestUiStage.SETUP,
                        isGenerating = false,
                        errorMessage = QUIZ_OFFLINE_ERROR_MESSAGE
                    )
                )
            }
            return false
        }

        if (!quizGenerationInFlight.compareAndSet(false, true)) return false
        stopExamTimer()

        val payload = StudentQuizTestEngine.buildPrompt(config)
        _uiState.update { state ->
            state.copy(
                quizTestSession = QuizTestSessionState(
                    stage = QuizTestUiStage.GENERATING,
                    isGenerating = true,
                    errorMessage = null,
                    statusMessage = "Generating ${config.questionCount} ${config.effectiveDifficulty} questions for ${config.topic}..."
                )
            )
        }

        quizGenerationJob?.cancel()
        quizGenerationJob = viewModelScope.launch {
            val buffer = StringBuilder()
            try {
                val request = AiChatRequest(
                    subject = Subject.START_NEW_CHAT,
                    priorMessages = emptyList(),
                    userPrompt = payload.userPrompt,
                    attachments = emptyList(),
                    projectInstructions = payload.systemInstructions,
                    projectRetrievedContext = null,
                    educationalTool = null
                )

                client.streamChatResponse(request).collect { chunk ->
                    if (chunk.isNotEmpty()) buffer.append(chunk)
                }

                val parsed = StudentQuizTestEngine.parseAndValidateTestPaper(
                    rawAiOutput = buffer.toString(),
                    config = config,
                    modelId = client.modelId
                )

                val paper = parsed.paper
                if (paper == null) {
                    _uiState.update { state ->
                        state.copy(
                            quizTestSession = state.quizTestSession.copy(
                                stage = QuizTestUiStage.SETUP,
                                isGenerating = false,
                                errorMessage = parsed.errorMessage
                                    ?: "Could not parse a valid test paper. Please tap Retry."
                            )
                        )
                    }
                    return@launch
                }

                // Persist generated paper permanently to Room for offline reuse & History
                val persistedPaper = runCatching {
                    repository?.saveTestPaper(paper) ?: paper
                }.getOrDefault(paper)

                beginExamWithPaper(
                    paper = persistedPaper,
                    warningMessage = parsed.warningMessage
                )
            } catch (ce: CancellationException) {
                _uiState.update { state ->
                    state.copy(
                        quizTestSession = state.quizTestSession.copy(
                            stage = QuizTestUiStage.SETUP,
                            isGenerating = false,
                            statusMessage = "Test generation cancelled."
                        )
                    )
                }
                throw ce
            } catch (gse: GeminiServiceException) {
                _uiState.update { state ->
                    state.copy(
                        quizTestSession = state.quizTestSession.copy(
                            stage = QuizTestUiStage.SETUP,
                            isGenerating = false,
                            errorMessage = mapGeminiException(gse, "StudentQuizTest")
                        )
                    )
                }
            } catch (t: Throwable) {
                _uiState.update { state ->
                    state.copy(
                        quizTestSession = state.quizTestSession.copy(
                            stage = QuizTestUiStage.SETUP,
                            isGenerating = false,
                            errorMessage = mapGenericThrowable(t, "StudentQuizTest", QUIZ_OFFLINE_ERROR_MESSAGE)
                        )
                    )
                }
            } finally {
                quizGenerationInFlight.set(false)
            }
        }
        return true
    }

    fun stopQuizGeneration() {
        val job = quizGenerationJob
        if (quizGenerationInFlight.get() || _uiState.value.quizTestSession.isGenerating || job?.isActive == true) {
            aiClient?.cancelActiveRequest()
            job?.cancel()
            quizGenerationJob = null
            quizGenerationInFlight.set(false)
            _uiState.update { state ->
                state.copy(
                    quizTestSession = state.quizTestSession.copy(
                        stage = QuizTestUiStage.SETUP,
                        isGenerating = false,
                        statusMessage = "Test generation stopped."
                    )
                )
            }
        }
    }

    private fun beginExamWithPaper(
        paper: GeneratedTestPaper,
        warningMessage: String? = null
    ) {
        stopExamTimer()
        val startedMs = clockProvider()
        val timeLimitSec = paper.timeLimitMinutes?.takeIf { it > 0 }?.let { it.toLong() * 60L }
        val deadlineMs = timeLimitSec?.let { startedMs + it * 1000L }

        _uiState.update { state ->
            state.copy(
                quizTestSession = QuizTestSessionState(
                    stage = QuizTestUiStage.TAKING_EXAM,
                    activePaper = paper,
                    currentQuestionIndex = 0,
                    answersByQuestionId = emptyMap(),
                    examStartedEpochMs = startedMs,
                    examDeadlineEpochMs = deadlineMs,
                    remainingSeconds = timeLimitSec,
                    isTimerExpired = false,
                    completedAttempt = null,
                    reviewFilter = ExamResultReviewFilter.ALL,
                    isGenerating = false,
                    warningMessage = warningMessage,
                    errorMessage = null,
                    statusMessage = null
                )
            )
        }

        if (deadlineMs != null) {
            startExamTimerLoop()
        }
    }

    private fun startExamTimerLoop() {
        quizTimerJob?.cancel()
        quizTimerJob = viewModelScope.launch {
            while (isActive) {
                val shouldContinue = reconcileExamTimerInternal()
                if (!shouldContinue) break
                delay(1000L)
            }
        }
    }

    private fun stopExamTimer() {
        quizTimerJob?.cancel()
        quizTimerJob = null
    }

    /**
     * Reconciles remaining countdown time against wall-clock deadline so Compose recomposition
     * and Android background/foreground transitions never drift or reset the exam timer.
     */
    fun reconcileExamTimer() {
        reconcileExamTimerInternal()
    }

    private fun reconcileExamTimerInternal(): Boolean {
        val session = _uiState.value.quizTestSession
        if (session.stage != QuizTestUiStage.TAKING_EXAM) return false
        val deadline = session.examDeadlineEpochMs ?: return false
        val remainingMs = deadline - clockProvider()
        val remainingSec = ((remainingMs + 999L) / 1000L).coerceAtLeast(0L)

        if (remainingMs <= 0L) {
            _uiState.update { state ->
                state.copy(
                    quizTestSession = state.quizTestSession.copy(
                        remainingSeconds = 0L,
                        isTimerExpired = true
                    )
                )
            }
            submitQuizTest(autoSubmitted = true)
            return false
        }

        if (session.remainingSeconds != remainingSec) {
            _uiState.update { state ->
                state.copy(
                    quizTestSession = state.quizTestSession.copy(remainingSeconds = remainingSec)
                )
            }
        }
        return true
    }

    fun selectExamQuestion(index: Int) {
        val paper = _uiState.value.quizTestSession.activePaper ?: return
        if (index !in paper.questions.indices) return
        _uiState.update { state ->
            state.copy(
                quizTestSession = state.quizTestSession.copy(currentQuestionIndex = index)
            )
        }
    }

    fun previousExamQuestion() {
        val idx = _uiState.value.quizTestSession.currentQuestionIndex
        if (idx > 0) selectExamQuestion(idx - 1)
    }

    fun nextExamQuestion() {
        val session = _uiState.value.quizTestSession
        val total = session.activePaper?.questions?.size ?: return
        if (session.currentQuestionIndex < total - 1) {
            selectExamQuestion(session.currentQuestionIndex + 1)
        }
    }

    fun recordExamTextAnswer(questionId: String, answerText: String) {
        _uiState.update { state ->
            val currentMap = state.quizTestSession.answersByQuestionId.toMutableMap()
            val existing = currentMap[questionId] ?: StudentQuestionAnswer(questionId = questionId)
            currentMap[questionId] = existing.copy(selectedText = answerText)
            state.copy(
                quizTestSession = state.quizTestSession.copy(answersByQuestionId = currentMap)
            )
        }
    }

    fun recordExamMatchSelection(questionId: String, leftItem: String, rightChoice: String) {
        _uiState.update { state ->
            val currentMap = state.quizTestSession.answersByQuestionId.toMutableMap()
            val existing = currentMap[questionId] ?: StudentQuestionAnswer(questionId = questionId)
            val updatedMatches = existing.matchSelections.toMutableMap()
            if (rightChoice.isBlank()) {
                updatedMatches.remove(leftItem)
            } else {
                updatedMatches[leftItem] = rightChoice
            }
            currentMap[questionId] = existing.copy(matchSelections = updatedMatches)
            state.copy(
                quizTestSession = state.quizTestSession.copy(answersByQuestionId = currentMap)
            )
        }
    }

    fun toggleExamMarkForReview(questionId: String) {
        _uiState.update { state ->
            val currentMap = state.quizTestSession.answersByQuestionId.toMutableMap()
            val existing = currentMap[questionId] ?: StudentQuestionAnswer(questionId = questionId)
            currentMap[questionId] = existing.copy(markedForReview = !existing.markedForReview)
            state.copy(
                quizTestSession = state.quizTestSession.copy(answersByQuestionId = currentMap)
            )
        }
    }

    fun clearExamAnswer(questionId: String) {
        _uiState.update { state ->
            val currentMap = state.quizTestSession.answersByQuestionId.toMutableMap()
            val existing = currentMap[questionId] ?: return@update state
            currentMap[questionId] = existing.copy(
                selectedText = "",
                matchSelections = emptyMap()
            )
            state.copy(
                quizTestSession = state.quizTestSession.copy(answersByQuestionId = currentMap)
            )
        }
    }

    fun submitQuizTest(autoSubmitted: Boolean = false) {
        val session = _uiState.value.quizTestSession
        val paper = session.activePaper ?: return
        if (session.stage != QuizTestUiStage.TAKING_EXAM) return
        if (!quizSubmitInFlight.compareAndSet(false, true)) return

        stopExamTimer()

        val nowMs = clockProvider()
        val rawElapsedSec = ((nowMs - session.examStartedEpochMs).coerceAtLeast(0L)) / 1000L
        val cappedElapsedSec = paper.timeLimitMinutes?.takeIf { it > 0 }?.let { mins ->
            rawElapsedSec.coerceAtMost(mins.toLong() * 60L)
        } ?: rawElapsedSec

        val answersSnapshot = session.answersByQuestionId
        val shortAnswerResponses = paper.questions.mapNotNull { q ->
            if (q.type != ExamQuestionType.SHORT_ANSWER) return@mapNotNull null
            val text = answersSnapshot[q.id]?.selectedText?.trim().orEmpty()
            if (text.isEmpty()) null else q to text
        }

        _uiState.update { state ->
            state.copy(
                quizTestSession = state.quizTestSession.copy(
                    stage = QuizTestUiStage.SUBMITTING,
                    statusMessage = if (shortAnswerResponses.isNotEmpty()) {
                        "Evaluating your test and grading short answers..."
                    } else {
                        "Calculating your test score..."
                    }
                )
            )
        }

        viewModelScope.launch {
            try {
                var rubricGrades: Map<String, ShortAnswerGradeResult> = emptyMap()
                val client = aiClient
                if (shortAnswerResponses.isNotEmpty() && client != null && isOnlineProvider()) {
                    rubricGrades = runCatching {
                        val (sysInstr, prompt) = StudentQuizTestEngine.buildShortAnswerGradingPrompt(
                            paper = paper,
                            shortAnswerResponses = shortAnswerResponses
                        )
                        val buf = StringBuilder()
                        client.streamChatResponse(
                            AiChatRequest(
                                subject = Subject.START_NEW_CHAT,
                                priorMessages = emptyList(),
                                userPrompt = prompt,
                                projectInstructions = sysInstr
                            )
                        ).collect { chunk ->
                            if (chunk.isNotEmpty()) buf.append(chunk)
                        }
                        StudentQuizTestEngine.parseShortAnswerGrades(
                            rawAiOutput = buf.toString(),
                            questionsById = paper.questions.associateBy { it.id }
                        )
                    }.getOrDefault(emptyMap())
                }

                val attempt = StudentQuizTestEngine.evaluateTestAttempt(
                    paper = paper,
                    answersByQuestionId = answersSnapshot,
                    timeTakenSeconds = cappedElapsedSec,
                    shortAnswerRubricResults = rubricGrades
                )

                val savedAttempt = runCatching {
                    repository?.saveTestAttempt(attempt) ?: attempt
                }.getOrDefault(attempt)

                _uiState.update { state ->
                    state.copy(
                        quizTestSession = state.quizTestSession.copy(
                            stage = QuizTestUiStage.RESULT,
                            completedAttempt = savedAttempt,
                            reviewFilter = ExamResultReviewFilter.ALL,
                            isTimerExpired = autoSubmitted,
                            statusMessage = if (autoSubmitted) {
                                "Time is up! Your test was automatically submitted and saved."
                            } else {
                                "Test evaluated and saved to your progress & history."
                            },
                            errorMessage = null
                        )
                    )
                }
            } finally {
                quizSubmitInFlight.set(false)
            }
        }
    }

    fun retrySameTest() {
        val paper = _uiState.value.quizTestSession.activePaper ?: return
        beginExamWithPaper(paper = paper, warningMessage = null)
    }

    fun startNewTestSetup() {
        stopQuizGeneration()
        stopExamTimer()
        _uiState.update { state ->
            state.copy(
                quizTestSession = QuizTestSessionState(stage = QuizTestUiStage.SETUP)
            )
        }
    }

    fun openSavedTestPaper(paper: GeneratedTestPaper) {
        beginExamWithPaper(paper = paper, warningMessage = null)
    }

    fun openSavedTestAttempt(attempt: CompletedTestAttempt) {
        stopQuizGeneration()
        stopExamTimer()
        val matchedPaper = _uiState.value.savedTestPapers.firstOrNull { it.id == attempt.testPaperId }
        val reconstructedPaper = matchedPaper ?: GeneratedTestPaper(
            id = attempt.testPaperId,
            title = attempt.title,
            educationLevel = attempt.educationLevel,
            educationBoard = attempt.educationBoard,
            subject = attempt.subject,
            topic = attempt.topic,
            language = attempt.language,
            difficulty = attempt.difficulty,
            questionTypeLabel = "Saved Test",
            totalMarks = attempt.totalMarks,
            marksPerQuestion = if (attempt.totalQuestions > 0) attempt.totalMarks / attempt.totalQuestions else 1.0,
            negativeMarkingEnabled = attempt.negativeMarkingApplied,
            negativeMarkPenalty = 0.0,
            timeLimitMinutes = null,
            questions = attempt.evaluations.map { ev ->
                ExamQuestion(
                    id = ev.questionId,
                    number = ev.questionNumber,
                    text = ev.questionText,
                    type = ev.questionType,
                    correctAnswer = ev.correctAnswerDisplay,
                    marks = ev.maxMarks,
                    explanation = ev.explanation,
                    difficulty = attempt.difficulty,
                    topic = attempt.topic
                )
            },
            createdAt = attempt.completedAt
        )
        _uiState.update { state ->
            state.copy(
                quizTestSession = QuizTestSessionState(
                    stage = QuizTestUiStage.RESULT,
                    activePaper = reconstructedPaper,
                    completedAttempt = attempt,
                    reviewFilter = ExamResultReviewFilter.ALL,
                    statusMessage = "Viewing saved test result."
                )
            )
        }
    }

    fun deleteSavedTestPaper(paperId: String) {
        val store = repository ?: return
        if (paperId.isBlank()) return
        viewModelScope.launch {
            runCatching { store.deleteTestPaper(paperId) }
        }
    }

    fun deleteSavedTestAttempt(attemptId: String) {
        val store = repository ?: return
        if (attemptId.isBlank()) return
        viewModelScope.launch {
            runCatching { store.deleteTestAttempt(attemptId) }
        }
    }

    fun setExamResultReviewFilter(filter: ExamResultReviewFilter) {
        _uiState.update { state ->
            state.copy(
                quizTestSession = state.quizTestSession.copy(reviewFilter = filter)
            )
        }
    }

    fun buildExamExportContent(docType: ExamExportDocType): Triple<String, String, String>? {
        val session = _uiState.value.quizTestSession
        val paper = session.activePaper ?: return null
        return when (docType) {
            ExamExportDocType.QUESTION_PAPER -> Triple(
                "${paper.title} (Question Paper)",
                paper.subtitle,
                StudentQuizTestEngine.composeQuestionPaperMarkdown(paper)
            )
            ExamExportDocType.ANSWER_KEY -> Triple(
                "${paper.title} (Answer Key & Solutions)",
                paper.subtitle,
                StudentQuizTestEngine.composeAnswerKeyMarkdown(paper)
            )
            ExamExportDocType.RESULT_REPORT -> {
                val attempt = session.completedAttempt ?: return null
                Triple(
                    "${attempt.title} (Result Report)",
                    attempt.subtitle,
                    StudentQuizTestEngine.composeResultReportMarkdown(paper, attempt)
                )
            }
        }
    }

    fun exportExamDocumentToUri(
        targetUri: Uri,
        docType: ExamExportDocType,
        format: ExportFormat
    ) {
        val exporter = documentExporter ?: run {
            _uiState.update { state ->
                state.copy(
                    quizTestSession = state.quizTestSession.copy(
                        exportErrorMessage = "Document exporter is not available."
                    )
                )
            }
            return
        }
        val content = buildExamExportContent(docType) ?: return
        if (_uiState.value.quizTestSession.isExporting) return

        viewModelScope.launch {
            _uiState.update { state ->
                state.copy(
                    quizTestSession = state.quizTestSession.copy(
                        isExporting = true,
                        activeExportDocType = docType,
                        exportErrorMessage = null,
                        lastExportResult = null
                    )
                )
            }
            runCatching {
                exporter.exportDocumentToUri(
                    targetUri = targetUri,
                    title = content.first,
                    subtitle = content.second,
                    markdownContent = content.third,
                    format = format,
                    pageSize = DocPageSize.A4,
                    scope = ExportScope.SINGLE_ANSWER
                ).getOrThrow()
            }.onSuccess { result ->
                _uiState.update { state ->
                    state.copy(
                        quizTestSession = state.quizTestSession.copy(
                            isExporting = false,
                            lastExportResult = result,
                            exportErrorMessage = null
                        )
                    )
                }
            }.onFailure { err ->
                _uiState.update { state ->
                    state.copy(
                        quizTestSession = state.quizTestSession.copy(
                            isExporting = false,
                            exportErrorMessage = err.message
                                ?: "Could not export ${docType.label} as ${format.label}."
                        )
                    )
                }
            }
        }
    }

    fun exportExamDocumentToDownloads(
        docType: ExamExportDocType,
        format: ExportFormat
    ) {
        val exporter = documentExporter ?: return
        val content = buildExamExportContent(docType) ?: return
        if (_uiState.value.quizTestSession.isExporting) return

        viewModelScope.launch {
            _uiState.update { state ->
                state.copy(
                    quizTestSession = state.quizTestSession.copy(
                        isExporting = true,
                        activeExportDocType = docType,
                        exportErrorMessage = null,
                        lastExportResult = null
                    )
                )
            }
            runCatching {
                exporter.exportDocument(
                    title = content.first,
                    subtitle = content.second,
                    markdownContent = content.third,
                    format = format,
                    pageSize = DocPageSize.A4,
                    saveToDownloads = true,
                    scope = ExportScope.SINGLE_ANSWER
                ).getOrThrow()
            }.onSuccess { result ->
                _uiState.update { state ->
                    state.copy(
                        quizTestSession = state.quizTestSession.copy(
                            isExporting = false,
                            lastExportResult = result,
                            exportErrorMessage = null
                        )
                    )
                }
            }.onFailure { err ->
                _uiState.update { state ->
                    state.copy(
                        quizTestSession = state.quizTestSession.copy(
                            isExporting = false,
                            exportErrorMessage = err.message
                                ?: "Could not export ${docType.label} as ${format.label}."
                        )
                    )
                }
            }
        }
    }

    fun onExamExportCancelled(format: ExportFormat) {
        _uiState.update { state ->
            state.copy(
                quizTestSession = state.quizTestSession.copy(
                    isExporting = false,
                    statusMessage = "${format.label} save cancelled."
                )
            )
        }
    }

    fun buildExamShareIntent(result: ExportedDocumentResult): Intent? =
        documentExporter?.buildShareIntent(result)

    fun clearExamExportStatus() {
        _uiState.update { state ->
            state.copy(
                quizTestSession = state.quizTestSession.copy(
                    lastExportResult = null,
                    exportErrorMessage = null
                )
            )
        }
    }

    fun clearQuizStatusMessage() {
        _uiState.update { state ->
            state.copy(
                quizTestSession = state.quizTestSession.copy(
                    statusMessage = null,
                    errorMessage = null,
                    warningMessage = null
                )
            )
        }
    }

    // =========================================================================
    // MODULE 3: PRACTICE ZONE
    // =========================================================================

    fun updatePracticeEducationLevel(option: EducationLevelOption) {
        _uiState.update { state ->
            state.copy(
                practiceForm = state.practiceForm.copy(
                    educationLevel = option,
                    customEducationLevel = if (option.requiresCustomInput) state.practiceForm.customEducationLevel else ""
                ),
                practiceFormError = null
            )
        }
    }

    fun updatePracticeCustomEducationLevel(value: String) {
        _uiState.update { it.copy(practiceForm = it.practiceForm.copy(customEducationLevel = value), practiceFormError = null) }
    }

    fun updatePracticeEducationBoard(option: EducationBoardOption) {
        _uiState.update { state ->
            state.copy(
                practiceForm = state.practiceForm.copy(
                    educationBoard = option,
                    customEducationBoard = if (option.supportsCustomInput) state.practiceForm.customEducationBoard else ""
                ),
                practiceFormError = null
            )
        }
    }

    fun updatePracticeCustomEducationBoard(value: String) {
        _uiState.update { it.copy(practiceForm = it.practiceForm.copy(customEducationBoard = value), practiceFormError = null) }
    }

    fun updatePracticeSubject(value: String) {
        _uiState.update { it.copy(practiceForm = it.practiceForm.copy(subject = value), practiceFormError = null) }
    }

    fun updatePracticeTopic(value: String) {
        _uiState.update { it.copy(practiceForm = it.practiceForm.copy(topic = value), practiceFormError = null) }
    }

    fun updatePracticeDifficulty(option: QuizDifficultyOption) {
        _uiState.update { it.copy(practiceForm = it.practiceForm.copy(difficultyOption = option)) }
    }

    fun updatePracticeQuestionCount(count: Int) {
        _uiState.update { it.copy(practiceForm = it.practiceForm.copy(questionCount = count.coerceIn(3, 15))) }
    }

    fun updatePracticeLanguage(option: LearningLanguageOption) {
        _uiState.update { it.copy(practiceForm = it.practiceForm.copy(language = option)) }
    }

    fun resetPracticeForm() {
        stopPracticeGeneration()
        _uiState.update { state ->
            state.copy(
                practiceForm = PracticeFormState(),
                practiceFormError = null,
                practiceSession = PracticeSessionState()
            )
        }
    }

    fun generatePracticeSet(): Boolean {
        if (practiceInFlight.get() || _uiState.value.practiceSession.isGenerating) return false

        val (config, err) = StudentPracticeAndCompanionEngine.validatePracticeForm(_uiState.value.practiceForm)
        if (config == null) {
            _uiState.update { it.copy(practiceFormError = err ?: "Please fill all required fields.") }
            return false
        }

        val client = aiClient
        if (client == null) {
            _uiState.update { it.copy(practiceFormError = "Practice AI client is unavailable.") }
            return false
        }
        if (!isOnlineProvider()) {
            _uiState.update { it.copy(practiceFormError = PRACTICE_OFFLINE_ERROR_MESSAGE) }
            return false
        }
        if (!practiceInFlight.compareAndSet(false, true)) return false

        val payload = StudentPracticeAndCompanionEngine.buildPracticePrompt(config)
        _uiState.update { state ->
            state.copy(
                practiceFormError = null,
                practiceSession = PracticeSessionState(
                    stage = PracticeUiStage.GENERATING,
                    title = payload.suggestedTitle,
                    educationLevel = config.effectiveEducationLevel,
                    educationBoard = config.effectiveEducationBoard,
                    subject = config.subject,
                    topic = config.topic,
                    difficulty = config.effectiveDifficulty,
                    language = config.language,
                    isGenerating = true,
                    statusMessage = "Preparing ${config.questionCount} practice questions for ${config.topic}..."
                )
            )
        }

        practiceGenerationJob?.cancel()
        practiceGenerationJob = viewModelScope.launch {
            val buffer = StringBuilder()
            try {
                client.streamChatResponse(
                    AiChatRequest(
                        subject = Subject.START_NEW_CHAT,
                        priorMessages = emptyList(),
                        userPrompt = payload.userPrompt,
                        projectInstructions = payload.systemInstructions
                    )
                ).collect { chunk ->
                    if (chunk.isNotEmpty()) buffer.append(chunk)
                }

                val parsed = StudentPracticeAndCompanionEngine.parsePracticeQuestions(
                    rawAiOutput = buffer.toString(),
                    config = config,
                    modelId = client.modelId
                )

                val paper = parsed.paper
                if (paper == null) {
                    _uiState.update { state ->
                        state.copy(
                            practiceFormError = parsed.errorMessage
                                ?: "Could not create practice questions. Please try again.",
                            practiceSession = PracticeSessionState(stage = PracticeUiStage.SETUP)
                        )
                    }
                    return@launch
                }

                val newSessionId = UUID.randomUUID().toString()
                _uiState.update { state ->
                    state.copy(
                        practiceSession = PracticeSessionState(
                            stage = PracticeUiStage.PRACTICING,
                            activeSessionId = newSessionId,
                            title = payload.suggestedTitle,
                            educationLevel = config.effectiveEducationLevel,
                            educationBoard = config.effectiveEducationBoard,
                            subject = config.subject,
                            topic = config.topic,
                            difficulty = config.effectiveDifficulty,
                            language = config.language,
                            questions = paper.questions,
                            activeQuestionIds = paper.questions.map { it.id },
                            currentIndex = 0,
                            answersByQuestionId = emptyMap(),
                            isRetryIncorrectMode = false,
                            isGenerating = false,
                            statusMessage = parsed.warningMessage
                        )
                    )
                }
            } catch (ce: CancellationException) {
                _uiState.update { state ->
                    state.copy(
                        practiceSession = PracticeSessionState(
                            stage = PracticeUiStage.SETUP,
                            statusMessage = "Practice generation cancelled."
                        )
                    )
                }
                throw ce
            } catch (gse: GeminiServiceException) {
                _uiState.update { state ->
                    state.copy(
                        practiceFormError = mapGeminiException(gse, "StudentPractice"),
                        practiceSession = PracticeSessionState(stage = PracticeUiStage.SETUP)
                    )
                }
            } catch (t: Throwable) {
                _uiState.update { state ->
                    state.copy(
                        practiceFormError = mapGenericThrowable(t, "StudentPractice", PRACTICE_OFFLINE_ERROR_MESSAGE),
                        practiceSession = PracticeSessionState(stage = PracticeUiStage.SETUP)
                    )
                }
            } finally {
                practiceInFlight.set(false)
            }
        }
        return true
    }

    fun stopPracticeGeneration() {
        val job = practiceGenerationJob
        if (practiceInFlight.get() || _uiState.value.practiceSession.isGenerating || job?.isActive == true) {
            aiClient?.cancelActiveRequest()
            job?.cancel()
            practiceGenerationJob = null
            practiceInFlight.set(false)
            _uiState.update { state ->
                state.copy(practiceSession = PracticeSessionState(stage = PracticeUiStage.SETUP))
            }
        }
    }

    fun selectPracticeQuestion(index: Int) {
        val visible = _uiState.value.practiceSession.visibleQuestions
        if (index !in visible.indices) return
        _uiState.update { state ->
            state.copy(practiceSession = state.practiceSession.copy(currentIndex = index))
        }
    }

    fun updatePracticeDraftAnswer(questionId: String, value: String) {
        _uiState.update { state ->
            val map = state.practiceSession.answersByQuestionId.toMutableMap()
            val prev = map[questionId] ?: PracticeAnswerState()
            map[questionId] = prev.copy(selectedAnswer = value, isChecked = false)
            state.copy(practiceSession = state.practiceSession.copy(answersByQuestionId = map))
        }
    }

    fun checkPracticeAnswer(questionId: String) {
        val session = _uiState.value.practiceSession
        val question = session.questions.firstOrNull { it.id == questionId } ?: return
        val draft = session.answersByQuestionId[questionId]?.selectedAnswer?.trim().orEmpty()
        if (draft.isEmpty()) return

        val evaluated = StudentPracticeAndCompanionEngine.evaluatePracticeAnswer(question, draft)
        _uiState.update { state ->
            val map = state.practiceSession.answersByQuestionId.toMutableMap()
            map[questionId] = evaluated
            state.copy(practiceSession = state.practiceSession.copy(answersByQuestionId = map))
        }
        persistCurrentPracticeSessionSilent()
    }

    fun retryIncorrectPracticeQuestions() {
        val session = _uiState.value.practiceSession
        val incorrectIds = session.questions
            .filter { q ->
                val ans = session.answersByQuestionId[q.id]
                ans != null && ans.isChecked && !ans.isCorrect
            }
            .map { it.id }

        if (incorrectIds.isEmpty()) return

        _uiState.update { state ->
            val updatedAnswers = state.practiceSession.answersByQuestionId.toMutableMap()
            incorrectIds.forEach { updatedAnswers.remove(it) }
            state.copy(
                practiceSession = state.practiceSession.copy(
                    activeQuestionIds = incorrectIds,
                    currentIndex = 0,
                    answersByQuestionId = updatedAnswers,
                    isRetryIncorrectMode = true,
                    statusMessage = "Retrying ${incorrectIds.size} missed question(s)."
                )
            )
        }
    }

    fun saveCurrentPracticeSession() {
        persistCurrentPracticeSessionInternal(showConfirmation = true)
    }

    private fun persistCurrentPracticeSessionSilent() {
        persistCurrentPracticeSessionInternal(showConfirmation = false)
    }

    private fun persistCurrentPracticeSessionInternal(showConfirmation: Boolean) {
        val store = repository ?: return
        val session = _uiState.value.practiceSession
        if (session.questions.isEmpty()) return

        val attempted = session.checkedCount
        val correct = session.correctCount
        val incorrect = session.incorrectCount
        val accuracy = if (attempted > 0) {
            ((correct.toDouble() / attempted.toDouble()) * 1000.0).roundToInt() / 10.0
        } else {
            0.0
        }
        val now = clockProvider()
        val id = session.activeSessionId ?: UUID.randomUUID().toString()
        val toSave = SavedPracticeSession(
            id = id,
            title = session.title.ifBlank { "${session.topic} — Practice Drill" },
            educationLevel = session.educationLevel,
            educationBoard = session.educationBoard,
            subject = session.subject,
            topic = session.topic,
            difficulty = session.difficulty,
            language = session.language,
            questions = session.questions,
            answersByQuestionId = session.answersByQuestionId,
            attemptedCount = attempted,
            correctCount = correct,
            incorrectCount = incorrect,
            accuracyPercentage = accuracy,
            createdAt = now,
            updatedAt = now
        )

        viewModelScope.launch {
            if (showConfirmation) {
                _uiState.update { it.copy(practiceSession = it.practiceSession.copy(isSaving = true)) }
            }
            runCatching { store.savePracticeSession(toSave) }
                .onSuccess { saved ->
                    _uiState.update { state ->
                        state.copy(
                            practiceSession = state.practiceSession.copy(
                                activeSessionId = saved.id,
                                isSaving = false,
                                statusMessage = if (showConfirmation) "Practice session saved." else state.practiceSession.statusMessage
                            )
                        )
                    }
                }
                .onFailure {
                    if (showConfirmation) {
                        _uiState.update { state ->
                            state.copy(
                                practiceSession = state.practiceSession.copy(
                                    isSaving = false,
                                    errorMessage = "Could not save practice session."
                                )
                            )
                        }
                    }
                }
        }
    }

    fun openSavedPracticeSession(saved: SavedPracticeSession) {
        stopPracticeGeneration()
        _uiState.update { state ->
            state.copy(
                practiceSession = PracticeSessionState(
                    stage = PracticeUiStage.PRACTICING,
                    activeSessionId = saved.id,
                    title = saved.title,
                    educationLevel = saved.educationLevel,
                    educationBoard = saved.educationBoard,
                    subject = saved.subject,
                    topic = saved.topic,
                    difficulty = saved.difficulty,
                    language = saved.language,
                    questions = saved.questions,
                    activeQuestionIds = saved.questions.map { it.id },
                    currentIndex = 0,
                    answersByQuestionId = saved.answersByQuestionId,
                    isRetryIncorrectMode = false,
                    statusMessage = "Reopened saved practice session."
                )
            )
        }
    }

    fun deleteSavedPracticeSession(sessionId: String) {
        val store = repository ?: return
        if (sessionId.isBlank()) return
        viewModelScope.launch {
            runCatching { store.deletePracticeSession(sessionId) }
        }
    }

    fun backToPracticeSetup() {
        stopPracticeGeneration()
        _uiState.update { state ->
            state.copy(
                practiceSession = state.practiceSession.copy(
                    stage = PracticeUiStage.SETUP,
                    statusMessage = null,
                    errorMessage = null
                )
            )
        }
    }

    // =========================================================================
    // MODULE 5: AI STUDY COMPANION (MULTI-TURN STREAMING TUTOR + ROOM STORAGE)
    // =========================================================================

    fun updateCompanionEducationLevel(option: EducationLevelOption) {
        _uiState.update { state ->
            state.copy(
                companionSession = state.companionSession.copy(
                    educationLevel = option,
                    customEducationLevel = if (option.requiresCustomInput) state.companionSession.customEducationLevel else ""
                )
            )
        }
    }

    fun updateCompanionCustomEducationLevel(value: String) {
        _uiState.update { it.copy(companionSession = it.companionSession.copy(customEducationLevel = value)) }
    }

    fun updateCompanionEducationBoard(option: EducationBoardOption) {
        _uiState.update { state ->
            state.copy(
                companionSession = state.companionSession.copy(
                    educationBoard = option,
                    customEducationBoard = if (option.supportsCustomInput) state.companionSession.customEducationBoard else ""
                )
            )
        }
    }

    fun updateCompanionCustomEducationBoard(value: String) {
        _uiState.update { it.copy(companionSession = it.companionSession.copy(customEducationBoard = value)) }
    }

    fun updateCompanionSubject(value: String) {
        _uiState.update { it.copy(companionSession = it.companionSession.copy(subject = value)) }
    }

    fun updateCompanionLanguage(option: LearningLanguageOption) {
        _uiState.update { it.copy(companionSession = it.companionSession.copy(language = option)) }
    }

    fun updateCompanionMode(mode: CompanionStudyMode) {
        _uiState.update { it.copy(companionSession = it.companionSession.copy(mode = mode)) }
    }

    fun sendCompanionMessage(rawPrompt: String): Boolean {
        val trimmed = rawPrompt.trim()
        if (trimmed.isEmpty()) return false
        if (companionInFlight.get() || _uiState.value.companionSession.isGenerating) return false

        val client = aiClient
        if (client == null) {
            _uiState.update { it.copy(companionSession = it.companionSession.copy(errorMessage = "AI Study Companion is unavailable.")) }
            return false
        }
        if (!isOnlineProvider()) {
            _uiState.update { it.copy(companionSession = it.companionSession.copy(errorMessage = COMPANION_OFFLINE_ERROR_MESSAGE)) }
            return false
        }
        if (!companionInFlight.compareAndSet(false, true)) return false

        lastCompanionUserPrompt = trimmed
        val currentSession = _uiState.value.companionSession
        val priorMessages = currentSession.messages
        val userMsg = CompanionChatMessage(
            id = UUID.randomUUID().toString(),
            isUser = true,
            content = trimmed,
            timestamp = clockProvider()
        )
        val updatedMessages = priorMessages + userMsg

        _uiState.update { state ->
            state.copy(
                companionSession = state.companionSession.copy(
                    messages = updatedMessages,
                    streamingAssistantText = "",
                    isGenerating = true,
                    errorMessage = null,
                    statusMessage = null
                )
            )
        }

        val request = StudentPracticeAndCompanionEngine.buildCompanionAiRequest(
            sessionId = currentSession.activeSessionId,
            educationLevel = currentSession.effectiveEducationLevel,
            educationBoard = currentSession.effectiveEducationBoard,
            subject = currentSession.subject.trim().ifEmpty { "General Studies" },
            language = currentSession.language,
            mode = currentSession.mode,
            priorMessages = priorMessages,
            newUserPrompt = trimmed
        )

        companionGenerationJob?.cancel()
        companionGenerationJob = viewModelScope.launch {
            val buffer = StringBuilder()
            var lastLen = 0
            try {
                client.streamChatResponse(request).collect { chunk ->
                    if (chunk.isEmpty()) return@collect
                    buffer.append(chunk)
                    if (lastLen == 0 || buffer.length - lastLen >= 20) {
                        val sanitized = AiResponseVisualSanitizer.sanitize(buffer.toString(), isStreaming = true)
                        _uiState.update { state ->
                            state.copy(
                                companionSession = state.companionSession.copy(
                                    streamingAssistantText = sanitized,
                                    isGenerating = true
                                )
                            )
                        }
                        lastLen = buffer.length
                    }
                }

                val finalReply = AiResponseVisualSanitizer.sanitize(buffer.toString(), isStreaming = false).trim()
                if (finalReply.isEmpty()) {
                    _uiState.update { state ->
                        state.copy(
                            companionSession = state.companionSession.copy(
                                isGenerating = false,
                                streamingAssistantText = "",
                                errorMessage = ChatoffErrorMapper.EMPTY_RESPONSE
                            )
                        )
                    }
                } else {
                    val assistantMsg = CompanionChatMessage(
                        id = UUID.randomUUID().toString(),
                        isUser = false,
                        content = finalReply,
                        timestamp = clockProvider()
                    )
                    _uiState.update { state ->
                        state.copy(
                            companionSession = state.companionSession.copy(
                                messages = state.companionSession.messages + assistantMsg,
                                streamingAssistantText = "",
                                isGenerating = false,
                                errorMessage = null
                            )
                        )
                    }
                    persistCurrentCompanionSession()
                }
            } catch (ce: CancellationException) {
                val partial = AiResponseVisualSanitizer.sanitize(buffer.toString(), isStreaming = false).trim()
                _uiState.update { state ->
                    val appended = if (partial.isNotEmpty()) {
                        state.companionSession.messages + CompanionChatMessage(
                            id = UUID.randomUUID().toString(),
                            isUser = false,
                            content = partial,
                            timestamp = clockProvider()
                        )
                    } else {
                        state.companionSession.messages
                    }
                    state.copy(
                        companionSession = state.companionSession.copy(
                            messages = appended,
                            streamingAssistantText = "",
                            isGenerating = false,
                            statusMessage = "Response stopped."
                        )
                    )
                }
                if (partial.isNotEmpty()) persistCurrentCompanionSession()
                throw ce
            } catch (gse: GeminiServiceException) {
                _uiState.update { state ->
                    state.copy(
                        companionSession = state.companionSession.copy(
                            isGenerating = false,
                            streamingAssistantText = "",
                            errorMessage = mapGeminiException(gse, "StudentCompanion")
                        )
                    )
                }
            } catch (t: Throwable) {
                _uiState.update { state ->
                    state.copy(
                        companionSession = state.companionSession.copy(
                            isGenerating = false,
                            streamingAssistantText = "",
                            errorMessage = mapGenericThrowable(t, "StudentCompanion", COMPANION_OFFLINE_ERROR_MESSAGE)
                        )
                    )
                }
            } finally {
                companionInFlight.set(false)
            }
        }
        return true
    }

    fun stopCompanionGeneration() {
        val job = companionGenerationJob
        if (companionInFlight.get() || _uiState.value.companionSession.isGenerating || job?.isActive == true) {
            aiClient?.cancelActiveRequest()
            job?.cancel()
            companionGenerationJob = null
            companionInFlight.set(false)
            _uiState.update { state ->
                state.copy(
                    companionSession = state.companionSession.copy(
                        isGenerating = false,
                        streamingAssistantText = "",
                        statusMessage = "Response stopped."
                    )
                )
            }
        }
    }

    fun retryLastCompanionMessage() {
        val prompt = lastCompanionUserPrompt
            ?: _uiState.value.companionSession.messages.lastOrNull { it.isUser }?.content
            ?: return
        // Remove trailing unanswered user duplicate if the last message is the failed prompt
        _uiState.update { state ->
            val msgs = state.companionSession.messages
            val trimmedMsgs = if (msgs.lastOrNull()?.isUser == true && msgs.lastOrNull()?.content == prompt) {
                msgs.dropLast(1)
            } else {
                msgs
            }
            state.copy(
                companionSession = state.companionSession.copy(
                    messages = trimmedMsgs,
                    errorMessage = null
                )
            )
        }
        sendCompanionMessage(prompt)
    }

    private fun persistCurrentCompanionSession() {
        val store = repository ?: return
        val session = _uiState.value.companionSession
        if (session.messages.isEmpty()) return

        val firstUserText = session.messages.firstOrNull { it.isUser }?.content.orEmpty().trim()
        val title = if (firstUserText.length > 52) {
            firstUserText.take(52) + "..."
        } else {
            firstUserText.ifBlank { "${session.subject.ifBlank { "Study" }} Companion" }
        }
        val now = clockProvider()
        val toSave = SavedCompanionSession(
            id = session.activeSessionId,
            title = title,
            educationLevel = session.effectiveEducationLevel,
            educationBoard = session.effectiveEducationBoard,
            subject = session.subject.trim().ifEmpty { "General Studies" },
            language = session.language,
            mode = session.mode,
            messages = session.messages,
            createdAt = session.createdAt,
            updatedAt = now
        )
        viewModelScope.launch {
            runCatching { store.saveCompanionSession(toSave) }
        }
    }

    fun startNewCompanionSession() {
        stopCompanionGeneration()
        val prev = _uiState.value.companionSession
        _uiState.update { state ->
            state.copy(
                companionSession = CompanionSessionState(
                    activeSessionId = UUID.randomUUID().toString(),
                    educationLevel = prev.educationLevel,
                    customEducationLevel = prev.customEducationLevel,
                    educationBoard = prev.educationBoard,
                    customEducationBoard = prev.customEducationBoard,
                    subject = prev.subject,
                    language = prev.language,
                    mode = prev.mode,
                    messages = emptyList(),
                    createdAt = clockProvider()
                )
            )
        }
    }

    fun openSavedCompanionSession(saved: SavedCompanionSession) {
        stopCompanionGeneration()
        val matchedLevel = EducationLevelOption.entries.firstOrNull {
            it.displayLabel.equals(saved.educationLevel, ignoreCase = true)
        } ?: EducationLevelOption.OTHER_CUSTOM
        val matchedBoard = EducationBoardOption.entries.firstOrNull {
            it.displayLabel.equals(saved.educationBoard, ignoreCase = true)
        } ?: EducationBoardOption.CUSTOM

        _uiState.update { state ->
            state.copy(
                companionSession = CompanionSessionState(
                    activeSessionId = saved.id,
                    educationLevel = matchedLevel,
                    customEducationLevel = if (matchedLevel.requiresCustomInput) saved.educationLevel else "",
                    educationBoard = matchedBoard,
                    customEducationBoard = if (matchedBoard.supportsCustomInput) saved.educationBoard else "",
                    subject = saved.subject,
                    language = saved.language,
                    mode = saved.mode,
                    messages = saved.messages,
                    createdAt = saved.createdAt,
                    statusMessage = "Reopened companion session."
                )
            )
        }
    }

    fun deleteSavedCompanionSession(sessionId: String) {
        val store = repository ?: return
        if (sessionId.isBlank()) return
        viewModelScope.launch {
            runCatching { store.deleteCompanionSession(sessionId) }
        }
    }

    fun clearCompanionStatus() {
        _uiState.update { state ->
            state.copy(
                companionSession = state.companionSession.copy(
                    statusMessage = null,
                    errorMessage = null
                )
            )
        }
    }

    // =========================================================================
    // MODULE 6: MY LEARNING HISTORY (UNIFIED FILTERED TIMELINE)
    // =========================================================================

    fun updateHistorySearchQuery(query: String) {
        _uiState.update { it.copy(historyFilter = it.historyFilter.copy(searchQuery = query)) }
    }

    fun updateHistoryModuleFilter(filter: LearningHistoryModuleFilter) {
        _uiState.update { it.copy(historyFilter = it.historyFilter.copy(moduleFilter = filter)) }
    }

    fun updateHistorySubjectFilter(subject: String) {
        _uiState.update { it.copy(historyFilter = it.historyFilter.copy(subjectFilter = subject)) }
    }

    fun updateHistoryLevelFilter(level: String) {
        _uiState.update { it.copy(historyFilter = it.historyFilter.copy(educationLevelFilter = level)) }
    }

    fun updateHistoryDateFilter(filter: LearningHistoryDateFilter) {
        _uiState.update { it.copy(historyFilter = it.historyFilter.copy(dateFilter = filter)) }
    }

    fun resetHistoryFilters() {
        _uiState.update { it.copy(historyFilter = HistoryFilterState()) }
    }

    fun buildUnifiedHistoryEntries(state: StudentLearningZoneUiState = _uiState.value): List<LearningHistoryEntry> {
        val allEntries = ArrayList<LearningHistoryEntry>()

        state.savedStudyNotes.forEach { note ->
            allEntries.add(
                LearningHistoryEntry(
                    id = note.id,
                    moduleFilter = LearningHistoryModuleFilter.STUDY_NOTES,
                    title = note.title,
                    subtitle = note.subtitle,
                    subject = note.subject,
                    educationLevel = note.educationLevel,
                    summary = "Topic: ${note.topic}",
                    timestamp = note.updatedAt
                )
            )
        }

        state.savedTestPapers.forEach { paper ->
            allEntries.add(
                LearningHistoryEntry(
                    id = paper.id,
                    moduleFilter = LearningHistoryModuleFilter.TEST_PAPERS,
                    title = paper.title,
                    subtitle = paper.subtitle,
                    subject = paper.subject,
                    educationLevel = paper.educationLevel,
                    summary = "${paper.questions.size} questions · ${StudentQuizTestEngine.formatMarks(paper.totalMarks)} marks · ${paper.difficulty}",
                    timestamp = paper.createdAt
                )
            )
        }

        state.savedTestAttempts.forEach { attempt ->
            allEntries.add(
                LearningHistoryEntry(
                    id = attempt.id,
                    moduleFilter = LearningHistoryModuleFilter.TEST_RESULTS,
                    title = attempt.title,
                    subtitle = attempt.subtitle,
                    subject = attempt.subject,
                    educationLevel = attempt.educationLevel,
                    summary = "Score: ${StudentQuizTestEngine.formatMarks(attempt.marksObtained)}/${StudentQuizTestEngine.formatMarks(attempt.totalMarks)} (${attempt.percentage}%) · ${attempt.correctCount}/${attempt.totalQuestions} correct",
                    timestamp = attempt.completedAt
                )
            )
        }

        state.savedPracticeSessions.forEach { session ->
            allEntries.add(
                LearningHistoryEntry(
                    id = session.id,
                    moduleFilter = LearningHistoryModuleFilter.PRACTICE,
                    title = session.title,
                    subtitle = session.subtitle,
                    subject = session.subject,
                    educationLevel = session.educationLevel,
                    summary = "${session.correctCount}/${session.attemptedCount} correct (${session.accuracyPercentage}% accuracy)",
                    timestamp = session.updatedAt
                )
            )
        }

        state.savedCompanionSessions.forEach { comp ->
            allEntries.add(
                LearningHistoryEntry(
                    id = comp.id,
                    moduleFilter = LearningHistoryModuleFilter.COMPANION,
                    title = comp.title,
                    subtitle = comp.subtitle,
                    subject = comp.subject,
                    educationLevel = comp.educationLevel,
                    summary = "${comp.messages.size} messages · ${comp.mode.displayLabel}",
                    timestamp = comp.updatedAt
                )
            )
        }

        val filter = state.historyFilter
        val query = filter.searchQuery.trim().lowercase()
        val now = clockProvider()
        val minTimestamp = when (filter.dateFilter) {
            LearningHistoryDateFilter.ALL_TIME -> 0L
            LearningHistoryDateFilter.TODAY -> now - 24L * 60L * 60L * 1000L
            LearningHistoryDateFilter.LAST_7_DAYS -> now - 7L * 24L * 60L * 60L * 1000L
            LearningHistoryDateFilter.LAST_30_DAYS -> now - 30L * 24L * 60L * 60L * 1000L
        }

        return allEntries
            .filter { entry ->
                val matchesModule = filter.moduleFilter == LearningHistoryModuleFilter.ALL ||
                    entry.moduleFilter == filter.moduleFilter
                val matchesSubject = filter.subjectFilter == "All Subjects" ||
                    entry.subject.equals(filter.subjectFilter, ignoreCase = true)
                val matchesLevel = filter.educationLevelFilter == "All Classes" ||
                    entry.educationLevel.equals(filter.educationLevelFilter, ignoreCase = true)
                val matchesDate = entry.timestamp >= minTimestamp
                val matchesQuery = query.isEmpty() ||
                    entry.title.lowercase().contains(query) ||
                    entry.subject.lowercase().contains(query) ||
                    entry.subtitle.lowercase().contains(query) ||
                    entry.summary.lowercase().contains(query)
                matchesModule && matchesSubject && matchesLevel && matchesDate && matchesQuery
            }
            .sortedByDescending { it.timestamp }
    }

    fun deleteHistoryEntry(entry: LearningHistoryEntry) {
        when (entry.moduleFilter) {
            LearningHistoryModuleFilter.STUDY_NOTES -> deleteSavedStudyNote(entry.id)
            LearningHistoryModuleFilter.TEST_PAPERS -> deleteSavedTestPaper(entry.id)
            LearningHistoryModuleFilter.TEST_RESULTS -> deleteSavedTestAttempt(entry.id)
            LearningHistoryModuleFilter.PRACTICE -> deleteSavedPracticeSession(entry.id)
            LearningHistoryModuleFilter.COMPANION -> deleteSavedCompanionSession(entry.id)
            LearningHistoryModuleFilter.ALL -> Unit
        }
    }

    // =========================================================================
    // SHARED ERROR MAPPING & LIFECYCLE
    // =========================================================================

    private fun mapGeminiException(gse: GeminiServiceException, @Suppress("UNUSED_PARAMETER") source: String): String =
        when (gse.statusCode) {
            429 -> QUOTA_ERROR_MESSAGE
            else -> ChatoffErrorMapper.mapStatusAndMessage(
                statusCode = gse.statusCode,
                rawMessage = gse.message
            ).userMessage
        }

    private fun mapGenericThrowable(t: Throwable, @Suppress("UNUSED_PARAMETER") source: String, offlineMessage: String): String =
        if (!isOnlineProvider()) {
            offlineMessage
        } else {
            ChatoffErrorMapper.mapThrowable(t).userMessage
        }

    override fun onCleared() {
        stopStudyNotesGeneration()
        stopQuizGeneration()
        stopExamTimer()
        stopPracticeGeneration()
        stopCompanionGeneration()
        super.onCleared()
    }

    companion object {
        const val OFFLINE_ERROR_MESSAGE =
            "You appear to be offline. Reconnect to the internet and try generating your study notes again."
        const val QUIZ_OFFLINE_ERROR_MESSAGE =
            "You appear to be offline. Reconnect to generate a new AI test. Saved tests and results remain available offline."
        const val PRACTICE_OFFLINE_ERROR_MESSAGE =
            "You appear to be offline. Reconnect to generate a new practice drill. Saved practice sessions remain available offline."
        const val COMPANION_OFFLINE_ERROR_MESSAGE =
            "You appear to be offline. Reconnect to chat with AI Study Companion. Saved conversations remain readable offline."
        const val QUOTA_ERROR_MESSAGE =
            "CHATOFF AI is busy right now. Please wait a moment and tap Retry."

        fun provideFactory(container: AppContainer): ViewModelProvider.Factory =
            object : ViewModelProvider.Factory {
                @Suppress("UNCHECKED_CAST")
                override fun <T : ViewModel> create(modelClass: Class<T>): T {
                    if (modelClass.isAssignableFrom(StudentLearningZoneViewModel::class.java)) {
                        return StudentLearningZoneViewModel(
                            aiClient = container.aiClient,
                            repository = container.studentLearningZoneRepository,
                            documentExporter = container.documentExporter,
                            isOnlineProvider = { container.networkMonitor.refresh() }
                        ) as T
                    }
                    throw IllegalArgumentException("Unknown ViewModel class: ${modelClass.name}")
                }
            }
    }
}
