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
import com.chatoff.ai.ai.LiveVoicePhase
import com.chatoff.ai.ai.LiveVoiceSessionManager
import com.chatoff.ai.ai.LiveVoiceUiState
import com.chatoff.ai.ai.NetworkMonitor
import com.chatoff.ai.ai.ToolkitPromptRequest
import com.chatoff.ai.brand.ChatoffErrorMapper
import com.chatoff.ai.data.local.preferences.UserPreferences
import com.chatoff.ai.visuals.AiResponseVisualSanitizer
import com.chatoff.ai.data.local.preferences.UserPreferencesRepository
import com.chatoff.ai.data.repository.ChatRepository
import com.chatoff.ai.data.repository.ProjectRepository
import com.chatoff.ai.data.repository.TeacherToolkitRepository
import com.chatoff.ai.documents.AttachmentRepository
import com.chatoff.ai.documents.ProjectContextRetriever
import com.chatoff.ai.domain.model.AttachmentProcessingStatus
import com.chatoff.ai.domain.model.ChatAttachment
import com.chatoff.ai.domain.model.ChatMessage
import com.chatoff.ai.domain.model.Conversation
import com.chatoff.ai.domain.model.GeminiServiceState
import com.chatoff.ai.domain.model.MessageRole
import com.chatoff.ai.domain.model.MessageStatus
import com.chatoff.ai.domain.model.Project
import com.chatoff.ai.domain.model.ProjectColorOption
import com.chatoff.ai.domain.model.ProjectIconOption
import com.chatoff.ai.domain.model.Subject
import com.chatoff.ai.domain.model.TeacherToolkitModule
import com.chatoff.ai.domain.model.TeacherToolkitSavedItem
import com.chatoff.ai.domain.model.TextScaleOption
import com.chatoff.ai.domain.model.ThemeMode
import com.chatoff.ai.export.DocPageSize
import com.chatoff.ai.export.DocumentExporter
import com.chatoff.ai.export.ExportFormat
import com.chatoff.ai.export.ExportScope
import com.chatoff.ai.export.ExportedDocumentResult
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean

data class PendingAttachmentUi(
    val localId: String,
    val fileName: String,
    val sourceUri: Uri? = null,
    val status: AttachmentProcessingStatus = AttachmentProcessingStatus.PROCESSING,
    val attachment: ChatAttachment? = null,
    val errorMessage: String? = null
)

data class ExportUiState(
    val isExporting: Boolean = false,
    val lastResult: ExportedDocumentResult? = null,
    val errorMessage: String? = null,
    val statusMessage: String? = null
)

data class TeacherToolkitSessionState(
    val activeModule: TeacherToolkitModule? = null,
    val isGenerating: Boolean = false,
    val content: String = "",
    val title: String = "",
    val subtitle: String = "",
    val inputsJson: String = "{}",
    val activeSavedId: String? = null,
    val errorMessage: String? = null,
    val statusMessage: String? = null
)

data class ChatoffUiState(
    val preferences: UserPreferences = UserPreferences(),
    val conversations: List<Conversation> = emptyList(),
    val projects: List<Project> = emptyList(),
    val searchQuery: String = "",
    val activeConversation: Conversation? = null,
    val activeMessages: List<ChatMessage> = emptyList(),
    val activeProject: Project? = null,
    val activeProjectConversations: List<Conversation> = emptyList(),
    val activeProjectFiles: List<ChatAttachment> = emptyList(),
    val pendingAttachments: List<PendingAttachmentUi> = emptyList(),
    val liveVoiceState: LiveVoiceUiState = LiveVoiceUiState(),
    val isUploadingProjectFile: Boolean = false,
    val projectFileStatusMessage: String? = null,
    val exportUiState: ExportUiState = ExportUiState(),
    val isGenerating: Boolean = false,
    val teacherToolkitSavedItems: List<TeacherToolkitSavedItem> = emptyList(),
    val teacherToolkitState: TeacherToolkitSessionState = TeacherToolkitSessionState(),
    val serviceState: GeminiServiceState = GeminiServiceState.Checking,
    val isDeviceOnline: Boolean = true,
    val configuredModelId: String = "gemini-3.1-flash-lite",
    val appCheckModeLabel: String = "Firebase App Check"
)

@OptIn(ExperimentalCoroutinesApi::class)
class ChatoffViewModel(
    private val chatRepository: ChatRepository,
    private val preferencesRepository: UserPreferencesRepository,
    private val networkMonitor: NetworkMonitor,
    private val aiClient: AiChatClient,
    private val projectRepository: ProjectRepository? = null,
    private val attachmentRepository: AttachmentRepository? = null,
    private val documentExporter: DocumentExporter? = null,
    private val liveVoiceSessionManager: LiveVoiceSessionManager? = null,
    private val teacherToolkitRepository: TeacherToolkitRepository? = null
) : ViewModel() {

    private val searchQueryFlow = MutableStateFlow("")
    private val activeConversationIdFlow = MutableStateFlow<String?>(null)
    private val immediateConversationFlow = MutableStateFlow<Conversation?>(null)
    private val activeProjectIdFlow = MutableStateFlow<String?>(null)
    private val immediateProjectFlow = MutableStateFlow<Project?>(null)
    private val pendingAttachmentsFlow = MutableStateFlow<List<PendingAttachmentUi>>(emptyList())
    private val fallbackLiveVoiceFlow = MutableStateFlow(LiveVoiceUiState())
    private val isUploadingProjectFileFlow = MutableStateFlow(false)
    private val projectFileStatusMessageFlow = MutableStateFlow<String?>(null)
    private val exportUiStateFlow = MutableStateFlow(ExportUiState())
    private val isGeneratingFlow = MutableStateFlow(false)
    private val teacherToolkitStateFlow = MutableStateFlow(TeacherToolkitSessionState())
    private val serviceStateFlow = MutableStateFlow<GeminiServiceState>(GeminiServiceState.Checking)
    private val isOpeningConversation = AtomicBoolean(false)

    private var generationJob: Job? = null
    private var toolkitGenerationJob: Job? = null

    private val conversationsFlow = searchQueryFlow.flatMapLatest { query ->
        chatRepository.searchConversations(query)
    }

    private val projectsFlow = searchQueryFlow.flatMapLatest { query ->
        projectRepository?.observeProjects(query) ?: flowOf(emptyList())
    }

    private val activeConversationFlow = combine(
        activeConversationIdFlow,
        activeConversationIdFlow.flatMapLatest { id ->
            if (id == null) flowOf(null) else chatRepository.observeConversation(id)
        },
        immediateConversationFlow
    ) { activeId, observed, immediate ->
        when {
            activeId == null -> null
            observed != null && observed.id == activeId -> observed
            immediate != null && immediate.id == activeId -> immediate
            else -> observed
        }
    }

    private val activeMessagesFlow = activeConversationIdFlow.flatMapLatest { id ->
        if (id == null) flowOf(emptyList()) else chatRepository.observeMessages(id)
    }

    private val activeProjectFlow = combine(
        activeProjectIdFlow,
        activeProjectIdFlow.flatMapLatest { id ->
            if (id == null || projectRepository == null) flowOf(null) else projectRepository.observeProject(id)
        },
        immediateProjectFlow
    ) { activeId, observed, immediate ->
        when {
            activeId == null -> null
            observed != null && observed.id == activeId -> observed
            immediate != null && immediate.id == activeId -> immediate
            else -> observed
        }
    }

    private val activeProjectConversationsFlow = activeProjectIdFlow.flatMapLatest { id ->
        if (id == null) flowOf(emptyList()) else chatRepository.observeConversationsForProject(id)
    }

    private val activeProjectFilesFlow = activeProjectIdFlow.flatMapLatest { id ->
        if (id == null || attachmentRepository == null) {
            flowOf(emptyList())
        } else {
            attachmentRepository.observeProjectFiles(id)
        }
    }

    private data class CoreSlice(
        val preferences: UserPreferences,
        val conversations: List<Conversation>,
        val projects: List<Project>,
        val searchQuery: String,
        val activeConversation: Conversation?
    )

    private data class WorkspaceSlice(
        val activeMessages: List<ChatMessage>,
        val activeProject: Project?,
        val activeProjectConversations: List<Conversation>,
        val activeProjectFiles: List<ChatAttachment>,
        val pendingAttachments: List<PendingAttachmentUi>
    )

    private data class AuxiliarySlice(
        val liveVoiceState: LiveVoiceUiState,
        val isUploadingProjectFile: Boolean,
        val projectFileStatusMessage: String?,
        val exportUiState: ExportUiState,
        val isGenerating: Boolean
    )

    private val coreSliceFlow = combine(
        preferencesRepository.preferencesFlow,
        conversationsFlow,
        projectsFlow,
        searchQueryFlow,
        activeConversationFlow
    ) { prefs, convs, projects, query, activeConv ->
        CoreSlice(prefs, convs, projects, query, activeConv)
    }

    private val workspaceSliceFlow = combine(
        activeMessagesFlow,
        activeProjectFlow,
        activeProjectConversationsFlow,
        activeProjectFilesFlow,
        pendingAttachmentsFlow
    ) { msgs, activeProj, projConvs, projFiles, pending ->
        WorkspaceSlice(msgs, activeProj, projConvs, projFiles, pending)
    }

    private val auxiliarySliceFlow = combine(
        liveVoiceSessionManager?.state ?: fallbackLiveVoiceFlow,
        isUploadingProjectFileFlow,
        projectFileStatusMessageFlow,
        exportUiStateFlow,
        isGeneratingFlow
    ) { voiceState, uploading, statusMsg, exportState, generating ->
        AuxiliarySlice(voiceState, uploading, statusMsg, exportState, generating)
    }

    private data class ServiceAndToolkitSlice(
        val savedItems: List<TeacherToolkitSavedItem>,
        val toolkitState: TeacherToolkitSessionState,
        val rawServiceState: GeminiServiceState,
        val isOnline: Boolean
    )

    private val teacherToolkitSavedItemsFlow =
        teacherToolkitRepository?.observeAllItems() ?: flowOf(emptyList())

    private val serviceAndToolkitSliceFlow = combine(
        teacherToolkitSavedItemsFlow,
        teacherToolkitStateFlow,
        serviceStateFlow,
        networkMonitor.isOnline
    ) { savedItems, toolkitState, rawServiceState, online ->
        ServiceAndToolkitSlice(savedItems, toolkitState, rawServiceState, online)
    }

    val uiState: StateFlow<ChatoffUiState> = combine(
        coreSliceFlow,
        workspaceSliceFlow,
        auxiliarySliceFlow,
        serviceAndToolkitSliceFlow
    ) { core, workspace, aux, statusAndToolkit ->
        ChatoffUiState(
            preferences = core.preferences,
            conversations = core.conversations,
            projects = core.projects,
            searchQuery = core.searchQuery,
            activeConversation = core.activeConversation,
            activeMessages = workspace.activeMessages,
            activeProject = workspace.activeProject,
            activeProjectConversations = workspace.activeProjectConversations,
            activeProjectFiles = workspace.activeProjectFiles,
            pendingAttachments = workspace.pendingAttachments,
            liveVoiceState = aux.liveVoiceState,
            isUploadingProjectFile = aux.isUploadingProjectFile,
            projectFileStatusMessage = aux.projectFileStatusMessage,
            exportUiState = aux.exportUiState,
            isGenerating = aux.isGenerating,
            teacherToolkitSavedItems = statusAndToolkit.savedItems,
            teacherToolkitState = statusAndToolkit.toolkitState,
            serviceState = if (!statusAndToolkit.isOnline) GeminiServiceState.Offline else statusAndToolkit.rawServiceState,
            isDeviceOnline = statusAndToolkit.isOnline,
            configuredModelId = aiClient.modelId,
            appCheckModeLabel = aiClient.appCheckModeLabel
        )
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = ChatoffUiState(
            isDeviceOnline = networkMonitor.checkCurrentlyOnline(),
            configuredModelId = aiClient.modelId,
            appCheckModeLabel = aiClient.appCheckModeLabel
        )
    )

    init {
        refreshServiceStatus()
        viewModelScope.launch {
            networkMonitor.isOnline.collect { online ->
                if (online) {
                    refreshServiceStatus()
                } else {
                    serviceStateFlow.value = GeminiServiceState.Offline
                }
            }
        }
    }

    fun refreshServiceStatus() {
        viewModelScope.launch {
            val online = networkMonitor.refresh()
            if (!online) {
                serviceStateFlow.value = GeminiServiceState.Offline
                return@launch
            }

            serviceStateFlow.value = GeminiServiceState.Checking
            val health = aiClient.checkHealth()
            health.fold(
                onSuccess = { info ->
                    serviceStateFlow.value = if (info.isOnline) {
                        GeminiServiceState.Online(
                            modelId = info.modelId,
                            provider = info.provider,
                            rateLimitPerMinute = info.rateLimitPerMinute
                        )
                    } else {
                        GeminiServiceState.Error(
                            message = info.errorMessage
                                ?: "Firebase AI Logic is not configured for this APK yet.",
                            modelId = info.modelId
                        )
                    }
                },
                onFailure = { err ->
                    serviceStateFlow.value = GeminiServiceState.Error(
                        message = ChatoffErrorMapper.mapThrowable(err).userMessage,
                        modelId = aiClient.modelId
                    )
                }
            )
        }
    }

    fun updateSearchQuery(query: String) {
        searchQueryFlow.value = query
    }

    // ── Real-Time Voice Conversation (Gemini Live API) ─────────────────────────

    fun startLiveVoice() {
        val conversation = uiState.value.activeConversation ?: return
        val manager = liveVoiceSessionManager
        if (manager == null) {
            fallbackLiveVoiceFlow.value = LiveVoiceUiState(
                isSheetVisible = true,
                phase = LiveVoicePhase.ERROR,
                subject = conversation.subject,
                conversationId = conversation.id,
                errorMessage = "Real-Time Voice engine is unavailable in this environment."
            )
            return
        }

        stopGeneration()
        viewModelScope.launch {
            if (!networkMonitor.refresh()) {
                serviceStateFlow.value = GeminiServiceState.Offline
                fallbackLiveVoiceFlow.value = LiveVoiceUiState()
                manager.showOfflineError(conversation.id, conversation.subject)
                return@launch
            }

            val projectId = conversation.projectId
            val project = if (projectId != null) projectRepository?.getProject(projectId) else null
            val recentMessages = chatRepository.getMessagesOnce(conversation.id)

            manager.startSession(
                conversationId = conversation.id,
                subject = conversation.subject,
                projectInstructions = project?.instructions?.ifBlank { null },
                recentMessages = recentMessages,
                onTurnFinalized = { role, transcript ->
                    val cleaned = transcript.trim()
                    if (cleaned.isNotEmpty()) {
                        viewModelScope.launch {
                            when (role) {
                                MessageRole.USER -> chatRepository.appendUserMessage(
                                    conversationId = conversation.id,
                                    content = cleaned
                                )
                                MessageRole.ASSISTANT -> chatRepository.appendCompletedAssistantMessage(
                                    conversationId = conversation.id,
                                    content = cleaned
                                )
                            }
                        }
                    }
                }
            )
        }
    }

    fun toggleLiveVoiceMute() {
        liveVoiceSessionManager?.toggleMute()
    }

    fun interruptLiveVoice() {
        liveVoiceSessionManager?.interruptAiSpeech()
    }

    fun endLiveVoice() {
        liveVoiceSessionManager?.stopSession()
        fallbackLiveVoiceFlow.value = LiveVoiceUiState()
    }

    // ── Conversations ──────────────────────────────────────────────────────────

    fun startNewSubjectConversation(
        subject: Subject,
        projectId: String? = null,
        onCreated: (Conversation) -> Unit
    ) {
        if (!isOpeningConversation.compareAndSet(false, true)) return
        viewModelScope.launch {
            try {
                stopGeneration()
                endLiveVoice()
                clearPendingAttachments(deleteLocalFiles = true)
                val created = chatRepository.createConversation(subject = subject, projectId = projectId)
                immediateConversationFlow.value = created
                activeConversationIdFlow.value = created.id
                onCreated(created)
            } finally {
                isOpeningConversation.set(false)
            }
        }
    }

    fun openConversation(conversationId: String) {
        if (activeConversationIdFlow.value != conversationId) {
            stopGeneration()
            endLiveVoice()
            clearPendingAttachments(deleteLocalFiles = true)
            immediateConversationFlow.value = uiState.value.conversations
                .firstOrNull { it.id == conversationId }
                ?: uiState.value.activeProjectConversations.firstOrNull { it.id == conversationId }
            activeConversationIdFlow.value = conversationId
        }
    }

    fun closeActiveConversation() {
        stopGeneration()
        endLiveVoice()
        clearPendingAttachments(deleteLocalFiles = true)
        activeConversationIdFlow.value = null
        immediateConversationFlow.value = null
    }

    fun renameConversation(conversationId: String, newTitle: String) {
        viewModelScope.launch {
            chatRepository.renameConversation(conversationId, newTitle)
        }
    }

    fun moveConversationToProject(conversationId: String, projectId: String?) {
        viewModelScope.launch {
            chatRepository.moveConversationToProject(conversationId, projectId)
        }
    }

    fun deleteConversation(conversationId: String) {
        viewModelScope.launch {
            if (activeConversationIdFlow.value == conversationId) {
                stopGeneration()
                endLiveVoice()
                clearPendingAttachments(deleteLocalFiles = true)
                activeConversationIdFlow.value = null
                immediateConversationFlow.value = null
            }
            attachmentRepository?.cleanupConversationAttachments(conversationId)
            chatRepository.deleteConversation(conversationId)
        }
    }

    fun clearAllConversations() {
        viewModelScope.launch {
            stopGeneration()
            endLiveVoice()
            clearPendingAttachments(deleteLocalFiles = true)
            activeConversationIdFlow.value = null
            immediateConversationFlow.value = null
            val all = uiState.value.conversations
            all.forEach { attachmentRepository?.cleanupConversationAttachments(it.id) }
            chatRepository.clearAllConversations()
        }
    }

    // ── Projects Workspace ─────────────────────────────────────────────────────

    fun openProject(projectId: String) {
        immediateProjectFlow.value = uiState.value.projects.firstOrNull { it.id == projectId }
        activeProjectIdFlow.value = projectId
        projectFileStatusMessageFlow.value = null
    }

    fun closeActiveProject() {
        activeProjectIdFlow.value = null
        immediateProjectFlow.value = null
        projectFileStatusMessageFlow.value = null
    }

    fun createProject(
        name: String,
        description: String,
        instructions: String,
        iconKey: String = ProjectIconOption.FOLDER.key,
        colorKey: String = ProjectColorOption.EMERALD.key,
        onCreated: (Project) -> Unit = {}
    ) {
        val repo = projectRepository ?: return
        viewModelScope.launch {
            val created = repo.createProject(
                name = name,
                description = description,
                instructions = instructions,
                iconKey = iconKey,
                colorKey = colorKey
            )
            immediateProjectFlow.value = created
            onCreated(created)
        }
    }

    fun updateProject(
        projectId: String,
        name: String,
        description: String,
        instructions: String,
        iconKey: String,
        colorKey: String
    ) {
        val repo = projectRepository ?: return
        viewModelScope.launch {
            repo.updateProject(
                projectId = projectId,
                name = name,
                description = description,
                instructions = instructions,
                iconKey = iconKey,
                colorKey = colorKey
            )
        }
    }

    fun updateProjectInstructions(projectId: String, instructions: String) {
        val repo = projectRepository ?: return
        viewModelScope.launch {
            repo.updateProjectInstructions(projectId, instructions)
        }
    }

    fun deleteProject(projectId: String, deleteConversations: Boolean = false) {
        val repo = projectRepository ?: return
        viewModelScope.launch {
            if (activeProjectIdFlow.value == projectId) {
                activeProjectIdFlow.value = null
                immediateProjectFlow.value = null
            }
            if (deleteConversations) {
                val projConvs = uiState.value.conversations.filter { it.projectId == projectId }
                projConvs.forEach { conv ->
                    if (activeConversationIdFlow.value == conv.id) {
                        stopGeneration()
                        activeConversationIdFlow.value = null
                        immediateConversationFlow.value = null
                    }
                    attachmentRepository?.cleanupConversationAttachments(conv.id)
                }
            }
            attachmentRepository?.cleanupProjectAttachments(projectId)
            repo.deleteProject(projectId, deleteConversations)
        }
    }

    fun uploadProjectFiles(projectId: String, uris: List<Uri>) {
        val repo = attachmentRepository ?: return
        if (uris.isEmpty()) return
        viewModelScope.launch {
            isUploadingProjectFileFlow.value = true
            projectFileStatusMessageFlow.value = null
            var successCount = 0
            var lastError: String? = null
            for (uri in uris.take(8)) {
                val res = repo.ingestFromUri(uri, projectId = projectId)
                res.fold(
                    onSuccess = { successCount++ },
                    onFailure = { err -> lastError = err.message ?: "Could not process file." }
                )
            }
            isUploadingProjectFileFlow.value = false
            projectFileStatusMessageFlow.value = when {
                lastError != null && successCount > 0 -> "Added $successCount file(s). Some failed: $lastError"
                lastError != null -> lastError
                successCount > 0 -> "Added $successCount reference file(s) to project."
                else -> null
            }
        }
    }

    fun deleteProjectFile(attachment: ChatAttachment) {
        val repo = attachmentRepository ?: return
        viewModelScope.launch {
            repo.deleteAttachment(attachment)
        }
    }

    fun clearProjectFileStatus() {
        projectFileStatusMessageFlow.value = null
    }

    // ── Chat Attachments ───────────────────────────────────────────────────────

    fun addChatAttachments(uris: List<Uri>) {
        val repo = attachmentRepository ?: return
        if (uris.isEmpty()) return
        val remainingSlots = (MAX_ATTACHMENTS_PER_MESSAGE - pendingAttachmentsFlow.value.size).coerceAtLeast(0)
        val targets = uris.take(remainingSlots)
        targets.forEach { uri ->
            val localId = UUID.randomUUID().toString()
            val placeholderName = uri.lastPathSegment?.substringAfterLast('/')?.take(42) ?: "Processing file..."
            pendingAttachmentsFlow.update { current ->
                current + PendingAttachmentUi(
                    localId = localId,
                    fileName = placeholderName,
                    sourceUri = uri,
                    status = AttachmentProcessingStatus.PROCESSING
                )
            }
            ingestPendingAttachment(localId, uri, repo)
        }
    }

    fun retryPendingAttachment(localId: String) {
        val repo = attachmentRepository ?: return
        val item = pendingAttachmentsFlow.value.firstOrNull { it.localId == localId } ?: return
        val uri = item.sourceUri ?: return
        pendingAttachmentsFlow.update { list ->
            list.map {
                if (it.localId == localId) {
                    it.copy(status = AttachmentProcessingStatus.PROCESSING, errorMessage = null)
                } else {
                    it
                }
            }
        }
        ingestPendingAttachment(localId, uri, repo)
    }

    fun removePendingAttachment(localId: String) {
        val existing = pendingAttachmentsFlow.value.firstOrNull { it.localId == localId }
        pendingAttachmentsFlow.update { list -> list.filterNot { it.localId == localId } }
        existing?.attachment?.let { att ->
            viewModelScope.launch {
                attachmentRepository?.deleteLocalFileSafely(att.localPath)
            }
        }
    }

    private fun ingestPendingAttachment(
        localId: String,
        uri: Uri,
        repo: AttachmentRepository
    ) {
        viewModelScope.launch {
            val result = repo.ingestFromUri(uri, projectId = null)
            result.fold(
                onSuccess = { attachment ->
                    pendingAttachmentsFlow.update { list ->
                        list.map {
                            if (it.localId == localId) {
                                it.copy(
                                    fileName = attachment.fileName,
                                    status = AttachmentProcessingStatus.READY,
                                    attachment = attachment,
                                    errorMessage = null
                                )
                            } else {
                                it
                            }
                        }
                    }
                },
                onFailure = { err ->
                    pendingAttachmentsFlow.update { list ->
                        list.map {
                            if (it.localId == localId) {
                                it.copy(
                                    status = AttachmentProcessingStatus.FAILED,
                                    errorMessage = err.message ?: "Unsupported or unreadable file."
                                )
                            } else {
                                it
                            }
                        }
                    }
                }
            )
        }
    }

    private fun clearPendingAttachments(deleteLocalFiles: Boolean) {
        val current = pendingAttachmentsFlow.value
        pendingAttachmentsFlow.value = emptyList()
        if (deleteLocalFiles && current.isNotEmpty()) {
            viewModelScope.launch {
                current.forEach { item ->
                    item.attachment?.let { attachmentRepository?.deleteLocalFileSafely(it.localPath) }
                }
            }
        }
    }

    // ── Messaging, Edit & Resend, Retry ────────────────────────────────────────

    fun sendUserMessage(rawPrompt: String) {
        val trimmed = rawPrompt.trim()
        val conversation = uiState.value.activeConversation ?: return
        if (isGeneratingFlow.value) return

        val pending = pendingAttachmentsFlow.value
        if (pending.any { it.status == AttachmentProcessingStatus.PROCESSING }) return
        val readyAttachments = pending.mapNotNull { it.attachment }
        if (trimmed.isEmpty() && readyAttachments.isEmpty()) return

        val effectivePrompt = trimmed.ifEmpty {
            if (readyAttachments.size == 1) {
                "Please carefully analyze the attached file (${readyAttachments.first().fileName}) and explain or solve it step by step."
            } else {
                "Please carefully analyze the ${readyAttachments.size} attached files and explain or solve them step by step."
            }
        }

        // Clear pending UI state without deleting files since we are binding them to the message
        pendingAttachmentsFlow.value = emptyList()

        generationJob = viewModelScope.launch {
            val priorMessages = chatRepository.getMessagesOnce(conversation.id)
            val userMsg = chatRepository.appendUserMessage(
                conversationId = conversation.id,
                content = effectivePrompt,
                attachments = readyAttachments
            )
            if (readyAttachments.isNotEmpty()) {
                attachmentRepository?.bindAttachmentsToMessage(
                    attachments = readyAttachments,
                    conversationId = conversation.id,
                    messageId = userMsg.id
                )
            }

            streamGeminiReply(
                conversation = conversation,
                priorMessages = priorMessages,
                userPrompt = effectivePrompt,
                attachments = readyAttachments
            )
        }
    }

    fun editAndResendUserMessage(messageId: String, updatedPrompt: String) {
        val conversation = uiState.value.activeConversation ?: return
        val cleaned = updatedPrompt.trim()
        if (cleaned.isEmpty() || isGeneratingFlow.value) return

        generationJob = viewModelScope.launch {
            val edited = chatRepository.editUserMessageAndTruncateAfter(
                conversationId = conversation.id,
                messageId = messageId,
                newContent = cleaned
            ) ?: return@launch

            val updatedMessages = chatRepository.getMessagesOnce(conversation.id)
            val priorBeforeEdited = updatedMessages.takeWhile { it.id != edited.id }

            streamGeminiReply(
                conversation = conversation,
                priorMessages = priorBeforeEdited,
                userPrompt = edited.content,
                attachments = edited.attachments
            )
        }
    }

    fun regenerateAsDocument(sourceMarkdown: String, titleHint: String) {
        val instruction = buildString {
            append("Please rewrite and organize the previous content titled \"")
            append(titleHint.take(80))
            append("\" as a clean, publication-ready educational document with a clear title, structured headings, ")
            append("bullet points, tables where helpful, and step-by-step explanations suitable for Word (.docx) and PDF export.")
        }
        sendUserMessage(instruction)
    }

    fun stopGeneration() {
        if (isGeneratingFlow.value) {
            aiClient.cancelActiveRequest()
            generationJob?.cancel()
            isGeneratingFlow.value = false
        }
    }

    fun retryLastAssistantResponse() {
        val conversation = uiState.value.activeConversation ?: return
        if (isGeneratingFlow.value) return

        generationJob = viewModelScope.launch {
            val messages = chatRepository.getMessagesOnce(conversation.id)
            val lastUser = messages.lastOrNull { it.role == MessageRole.USER } ?: return@launch
            val lastMessage = messages.lastOrNull()
            if (lastMessage != null && lastMessage.role == MessageRole.ASSISTANT) {
                chatRepository.deleteMessage(lastMessage.id)
            }

            val priorBeforeLastUser = messages.takeWhile { it.id != lastUser.id }
            streamGeminiReply(
                conversation = conversation,
                priorMessages = priorBeforeLastUser,
                userPrompt = lastUser.content,
                attachments = lastUser.attachments
            )
        }
    }

    private suspend fun streamGeminiReply(
        conversation: Conversation,
        priorMessages: List<ChatMessage>,
        userPrompt: String,
        attachments: List<ChatAttachment>
    ) {
        val assistantMsg = chatRepository.createStreamingAssistantMessage(conversation.id)

        if (!networkMonitor.refresh()) {
            serviceStateFlow.value = GeminiServiceState.Offline
            chatRepository.updateAssistantMessage(
                conversationId = conversation.id,
                messageId = assistantMsg.id,
                content = OFFLINE_ERROR_MESSAGE,
                status = MessageStatus.ERROR
            )
            return
        }

        isGeneratingFlow.value = true
        val buffer = StringBuilder()
        var lastSavedLength = 0

        try {
            // Load Project instructions and retrieve relevant project reference chunks if inside a Project
            val projectId = conversation.projectId
            val project = if (projectId != null) projectRepository?.getProject(projectId) else null
            val retrievedProjectContext = if (projectId != null && attachmentRepository != null) {
                val files = attachmentRepository.getProjectFilesOnce(projectId)
                val chunks = attachmentRepository.getProjectChunksOnce(projectId)
                ProjectContextRetriever.retrieveRelevantContext(
                    query = userPrompt,
                    projectFiles = files,
                    chunks = chunks
                ).ifBlank { null }
            } else {
                null
            }

            val request = AiChatRequest(
                subject = conversation.subject,
                priorMessages = priorMessages,
                userPrompt = userPrompt,
                attachments = attachments,
                projectInstructions = project?.instructions?.ifBlank { null },
                projectRetrievedContext = retrievedProjectContext,
                educationalTool = null
            )

            aiClient.streamChatResponse(request).collect { chunk ->
                buffer.append(chunk)
                if (buffer.length - lastSavedLength >= 24) {
                    chatRepository.updateAssistantMessage(
                        conversationId = conversation.id,
                        messageId = assistantMsg.id,
                        content = AiResponseVisualSanitizer.sanitize(buffer.toString(), isStreaming = true),
                        status = MessageStatus.STREAMING
                    )
                    lastSavedLength = buffer.length
                }
            }

            val finalContent = AiResponseVisualSanitizer.sanitize(buffer.toString(), isStreaming = false).trim()
            chatRepository.updateAssistantMessage(
                conversationId = conversation.id,
                messageId = assistantMsg.id,
                content = finalContent.ifEmpty {
                    ChatoffErrorMapper.EMPTY_RESPONSE
                },
                status = MessageStatus.COMPLETE
            )
            if (serviceStateFlow.value !is GeminiServiceState.Online) {
                refreshServiceStatus()
            }
        } catch (ce: CancellationException) {
            val partial = AiResponseVisualSanitizer.sanitize(buffer.toString(), isStreaming = false).trim()
            chatRepository.updateAssistantMessage(
                conversationId = conversation.id,
                messageId = assistantMsg.id,
                content = partial.ifEmpty { "Generation stopped." },
                status = MessageStatus.INTERRUPTED
            )
            throw ce
        } catch (gse: GeminiServiceException) {
            val message = when (gse.statusCode) {
                429 -> QUOTA_ERROR_MESSAGE
                else -> ChatoffErrorMapper.mapStatusAndMessage(
                    statusCode = gse.statusCode,
                    rawMessage = gse.message
                ).userMessage
            }
            chatRepository.updateAssistantMessage(
                conversationId = conversation.id,
                messageId = assistantMsg.id,
                content = message,
                status = MessageStatus.ERROR
            )
        } catch (t: Throwable) {
            val msg = if (!networkMonitor.refresh()) {
                OFFLINE_ERROR_MESSAGE
            } else {
                ChatoffErrorMapper.mapThrowable(t).userMessage
            }
            chatRepository.updateAssistantMessage(
                conversationId = conversation.id,
                messageId = assistantMsg.id,
                content = msg,
                status = MessageStatus.ERROR
            )
        } finally {
            isGeneratingFlow.value = false
        }
    }

    // ── Document Export Engine ─────────────────────────────────────────────────

    fun exportDocument(
        title: String,
        subtitle: String,
        markdownContent: String,
        format: ExportFormat,
        pageSize: DocPageSize = DocPageSize.A4,
        saveToDownloads: Boolean = true,
        scope: ExportScope = ExportScope.SINGLE_ANSWER,
        onExported: (ExportedDocumentResult) -> Unit = {}
    ) {
        val exporter = documentExporter ?: return
        viewModelScope.launch {
            exportUiStateFlow.value = ExportUiState(isExporting = true)
            val result = exporter.exportDocument(
                title = title,
                subtitle = subtitle,
                markdownContent = markdownContent,
                format = format,
                pageSize = pageSize,
                saveToDownloads = saveToDownloads,
                scope = scope
            )
            result.fold(
                onSuccess = { exported ->
                    exportUiStateFlow.value = ExportUiState(
                        isExporting = false,
                        lastResult = exported,
                        errorMessage = null,
                        statusMessage = null
                    )
                    onExported(exported)
                },
                onFailure = { err ->
                    exportUiStateFlow.value = ExportUiState(
                        isExporting = false,
                        lastResult = null,
                        errorMessage = err.message ?: "Could not generate the requested document.",
                        statusMessage = null
                    )
                }
            )
        }
    }

    fun exportDocumentToUri(
        targetUri: Uri,
        title: String,
        subtitle: String,
        markdownContent: String,
        format: ExportFormat,
        pageSize: DocPageSize = DocPageSize.A4,
        scope: ExportScope = ExportScope.SINGLE_ANSWER,
        onExported: (ExportedDocumentResult) -> Unit = {}
    ) {
        val exporter = documentExporter ?: return
        viewModelScope.launch {
            exportUiStateFlow.value = ExportUiState(isExporting = true)
            val result = exporter.exportDocumentToUri(
                targetUri = targetUri,
                title = title,
                subtitle = subtitle,
                markdownContent = markdownContent,
                format = format,
                pageSize = pageSize,
                scope = scope
            )
            result.fold(
                onSuccess = { exported ->
                    exportUiStateFlow.value = ExportUiState(
                        isExporting = false,
                        lastResult = exported,
                        errorMessage = null,
                        statusMessage = null
                    )
                    onExported(exported)
                },
                onFailure = { err ->
                    exportUiStateFlow.value = ExportUiState(
                        isExporting = false,
                        lastResult = null,
                        errorMessage = err.message ?: "Could not save the document to the selected location.",
                        statusMessage = null
                    )
                }
            )
        }
    }

    fun prepareSharePdf(
        title: String,
        subtitle: String,
        markdownContent: String,
        pageSize: DocPageSize = DocPageSize.A4,
        scope: ExportScope = ExportScope.SINGLE_ANSWER,
        onReady: (ExportedDocumentResult) -> Unit,
        onError: (String) -> Unit = {}
    ) {
        val exporter = documentExporter ?: run {
            onError("PDF export engine is unavailable.")
            return
        }
        viewModelScope.launch {
            exportUiStateFlow.value = ExportUiState(isExporting = true)
            val result = exporter.exportDocument(
                title = title,
                subtitle = subtitle,
                markdownContent = markdownContent,
                format = ExportFormat.PDF,
                pageSize = pageSize,
                saveToDownloads = false,
                scope = scope
            )
            result.fold(
                onSuccess = { exported ->
                    exportUiStateFlow.value = ExportUiState(
                        isExporting = false,
                        lastResult = exported,
                        errorMessage = null,
                        statusMessage = null
                    )
                    onReady(exported)
                },
                onFailure = { err ->
                    val message = err.message ?: "Could not prepare PDF for sharing."
                    exportUiStateFlow.value = ExportUiState(
                        isExporting = false,
                        lastResult = null,
                        errorMessage = message,
                        statusMessage = null
                    )
                    onError(message)
                }
            )
        }
    }

    fun reportExportCancelled() {
        exportUiStateFlow.value = ExportUiState(
            isExporting = false,
            lastResult = null,
            errorMessage = null,
            statusMessage = "Save cancelled."
        )
    }

    fun buildShareIntent(result: ExportedDocumentResult): Intent? =
        documentExporter?.buildShareIntent(result)

    fun clearExportState() {
        exportUiStateFlow.value = ExportUiState()
    }

    // ── Teacher Toolkit Workspace (AI Generation & Local Persistence) ─────────

    fun openTeacherToolkitModule(module: TeacherToolkitModule) {
        val current = teacherToolkitStateFlow.value
        if (current.activeModule != module) {
            stopTeacherToolkitGeneration()
            teacherToolkitStateFlow.value = TeacherToolkitSessionState(activeModule = module)
        }
    }

    fun generateTeacherToolkit(request: ToolkitPromptRequest) {
        if (teacherToolkitStateFlow.value.isGenerating) return
        stopGeneration()

        toolkitGenerationJob = viewModelScope.launch {
            if (!networkMonitor.refresh()) {
                serviceStateFlow.value = GeminiServiceState.Offline
                teacherToolkitStateFlow.update { state ->
                    state.copy(
                        activeModule = request.module,
                        isGenerating = false,
                        errorMessage = OFFLINE_ERROR_MESSAGE,
                        statusMessage = null
                    )
                }
                return@launch
            }

            teacherToolkitStateFlow.update { state ->
                val keepSavedId = if (state.activeModule == request.module) state.activeSavedId else null
                state.copy(
                    activeModule = request.module,
                    isGenerating = true,
                    content = "",
                    title = request.suggestedTitle,
                    subtitle = request.suggestedSubtitle,
                    inputsJson = request.inputsJson,
                    activeSavedId = keepSavedId,
                    errorMessage = null,
                    statusMessage = null
                )
            }

            val buffer = StringBuilder()
            var lastEmittedLength = 0

            try {
                val aiRequest = AiChatRequest(
                    subject = Subject.START_NEW_CHAT,
                    priorMessages = emptyList(),
                    userPrompt = request.userPrompt,
                    attachments = emptyList(),
                    projectInstructions = request.systemInstructions,
                    projectRetrievedContext = null,
                    educationalTool = null
                )

                aiClient.streamChatResponse(aiRequest).collect { chunk ->
                    buffer.append(chunk)
                    if (buffer.length - lastEmittedLength >= 20) {
                        val sanitized = AiResponseVisualSanitizer.sanitize(buffer.toString(), isStreaming = true)
                        teacherToolkitStateFlow.update { state ->
                            state.copy(content = sanitized)
                        }
                        lastEmittedLength = buffer.length
                    }
                }

                val finalContent = AiResponseVisualSanitizer.sanitize(buffer.toString(), isStreaming = false).trim()
                if (finalContent.isEmpty()) {
                    teacherToolkitStateFlow.update { state ->
                        state.copy(
                            isGenerating = false,
                            errorMessage = ChatoffErrorMapper.EMPTY_RESPONSE
                        )
                    }
                } else {
                    teacherToolkitStateFlow.update { state ->
                        state.copy(
                            isGenerating = false,
                            content = finalContent,
                            errorMessage = null
                        )
                    }
                    if (serviceStateFlow.value !is GeminiServiceState.Online) {
                        refreshServiceStatus()
                    }
                }
            } catch (ce: CancellationException) {
                val partial = AiResponseVisualSanitizer.sanitize(buffer.toString(), isStreaming = false).trim()
                teacherToolkitStateFlow.update { state ->
                    state.copy(
                        isGenerating = false,
                        content = partial,
                        statusMessage = if (partial.isNotEmpty()) "Generation stopped. Partial content kept." else "Generation stopped."
                    )
                }
                throw ce
            } catch (gse: GeminiServiceException) {
                val message = when (gse.statusCode) {
                    429 -> QUOTA_ERROR_MESSAGE
                    else -> ChatoffErrorMapper.mapStatusAndMessage(
                        statusCode = gse.statusCode,
                        rawMessage = gse.message
                    ).userMessage
                }
                teacherToolkitStateFlow.update { state ->
                    state.copy(
                        isGenerating = false,
                        errorMessage = message
                    )
                }
            } catch (t: Throwable) {
                val msg = if (!networkMonitor.refresh()) {
                    OFFLINE_ERROR_MESSAGE
                } else {
                    ChatoffErrorMapper.mapThrowable(t).userMessage
                }
                teacherToolkitStateFlow.update { state ->
                    state.copy(
                        isGenerating = false,
                        errorMessage = msg
                    )
                }
            }
        }
    }

    fun stopTeacherToolkitGeneration() {
        if (teacherToolkitStateFlow.value.isGenerating) {
            aiClient.cancelActiveRequest()
            toolkitGenerationJob?.cancel()
            teacherToolkitStateFlow.update { it.copy(isGenerating = false) }
        }
    }

    fun updateTeacherToolkitDraft(title: String, content: String) {
        teacherToolkitStateFlow.update { state ->
            state.copy(
                title = title,
                content = content,
                statusMessage = null
            )
        }
    }

    fun openSavedTeacherToolkitItem(item: TeacherToolkitSavedItem) {
        stopTeacherToolkitGeneration()
        teacherToolkitStateFlow.value = TeacherToolkitSessionState(
            activeModule = item.module,
            isGenerating = false,
            content = item.content,
            title = item.title,
            subtitle = item.subtitle,
            inputsJson = item.inputsJson,
            activeSavedId = item.id,
            errorMessage = null,
            statusMessage = "Loaded saved ${item.module.savedItemLabel.lowercase()}."
        )
    }

    fun saveCurrentTeacherToolkitItem(
        module: TeacherToolkitModule,
        title: String,
        subtitle: String,
        inputsJson: String,
        content: String
    ) {
        val repo = teacherToolkitRepository ?: return
        val cleaned = content.trim()
        if (cleaned.isEmpty()) {
            teacherToolkitStateFlow.update { it.copy(errorMessage = "Generate content before saving.") }
            return
        }
        viewModelScope.launch {
            try {
                val current = teacherToolkitStateFlow.value
                val targetId = if (current.activeModule == module) current.activeSavedId else null
                val saved = repo.saveItem(
                    id = targetId,
                    module = module,
                    title = title.ifBlank { module.title },
                    subtitle = subtitle,
                    inputsJson = inputsJson,
                    content = cleaned
                )
                teacherToolkitStateFlow.update { state ->
                    state.copy(
                        activeModule = module,
                        title = saved.title,
                        subtitle = saved.subtitle,
                        inputsJson = saved.inputsJson,
                        content = saved.content,
                        activeSavedId = saved.id,
                        errorMessage = null,
                        statusMessage = if (targetId != null) "Saved changes updated." else "Saved to ${module.title}."
                    )
                }
            } catch (t: Throwable) {
                teacherToolkitStateFlow.update {
                    it.copy(errorMessage = t.message ?: "Could not save item.")
                }
            }
        }
    }

    fun deleteTeacherToolkitItem(id: String) {
        val repo = teacherToolkitRepository ?: return
        viewModelScope.launch {
            repo.deleteItem(id)
            teacherToolkitStateFlow.update { state ->
                if (state.activeSavedId == id) {
                    state.copy(activeSavedId = null, statusMessage = "Saved item deleted.")
                } else {
                    state
                }
            }
        }
    }

    fun clearTeacherToolkitStatus() {
        teacherToolkitStateFlow.update { it.copy(errorMessage = null, statusMessage = null) }
    }

    // ── Preferences ────────────────────────────────────────────────────────────

    fun setThemeMode(mode: ThemeMode) {
        viewModelScope.launch { preferencesRepository.setThemeMode(mode) }
    }

    fun setTextScale(scale: TextScaleOption) {
        viewModelScope.launch { preferencesRepository.setTextScale(scale) }
    }

    override fun onCleared() {
        super.onCleared()
        aiClient.cancelActiveRequest()
        liveVoiceSessionManager?.stopSession()
    }

    companion object {
        const val OFFLINE_ERROR_MESSAGE = ChatoffErrorMapper.NETWORK_UNAVAILABLE
        const val QUOTA_ERROR_MESSAGE = ChatoffErrorMapper.QUOTA_REACHED
        const val MAX_ATTACHMENTS_PER_MESSAGE = 5

        fun provideFactory(container: AppContainer): ViewModelProvider.Factory =
            object : ViewModelProvider.Factory {
                @Suppress("UNCHECKED_CAST")
                override fun <T : ViewModel> create(modelClass: Class<T>): T {
                    return ChatoffViewModel(
                        chatRepository = container.chatRepository,
                        preferencesRepository = container.preferencesRepository,
                        networkMonitor = container.networkMonitor,
                        aiClient = container.aiClient,
                        projectRepository = container.projectRepository,
                        attachmentRepository = container.attachmentRepository,
                        documentExporter = container.documentExporter,
                        liveVoiceSessionManager = container.liveVoiceSessionManager,
                        teacherToolkitRepository = container.teacherToolkitRepository
                    ) as T
                }
            }
    }
}
