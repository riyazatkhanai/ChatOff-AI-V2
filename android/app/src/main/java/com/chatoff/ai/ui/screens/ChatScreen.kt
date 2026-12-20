package com.chatoff.ai.ui.screens

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.net.Uri
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chatoff.ai.R
import com.chatoff.ai.ai.LiveVoiceUiState
import com.chatoff.ai.domain.model.AttachmentProcessingStatus
import com.chatoff.ai.domain.model.AttachmentType
import com.chatoff.ai.domain.model.ChatAttachment
import com.chatoff.ai.domain.model.ChatMessage
import com.chatoff.ai.domain.model.Conversation
import com.chatoff.ai.domain.model.GeminiServiceState
import com.chatoff.ai.domain.model.MessageRole
import com.chatoff.ai.domain.model.MessageStatus
import com.chatoff.ai.domain.model.Project
import com.chatoff.ai.export.AnswerExportComposer
import com.chatoff.ai.export.AnswerTopicSection
import com.chatoff.ai.export.DocPageSize
import com.chatoff.ai.export.ExportFormat
import com.chatoff.ai.export.ExportScope
import com.chatoff.ai.export.ExportedDocumentResult
import com.chatoff.ai.ui.components.DirectionalPlainMessageText
import com.chatoff.ai.ui.components.DocumentExportSheet
import com.chatoff.ai.ui.components.LiveVoiceSheet
import com.chatoff.ai.ui.components.MarkdownMessageText
import com.chatoff.ai.ui.components.MoveConversationToProjectDialog
import com.chatoff.ai.ui.components.ProjectEditorDialog
import com.chatoff.ai.ui.components.projectAccentColor
import com.chatoff.ai.ui.viewmodel.ExportUiState
import com.chatoff.ai.ui.viewmodel.PendingAttachmentUi
import kotlinx.coroutines.launch
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val SUPPORTED_CHAT_MIME_TYPES = arrayOf(
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
)

private data class ExportTarget(
    val title: String,
    val subtitle: String,
    val markdown: String,
    val scope: ExportScope = ExportScope.SINGLE_ANSWER,
    val topics: List<AnswerTopicSection> = emptyList()
)

private data class PendingSafExport(
    val title: String,
    val subtitle: String,
    val markdown: String,
    val format: ExportFormat,
    val pageSize: DocPageSize,
    val scope: ExportScope
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChatScreen(
    conversation: Conversation,
    messages: List<ChatMessage>,
    projects: List<Project> = emptyList(),
    pendingAttachments: List<PendingAttachmentUi> = emptyList(),
    liveVoiceState: LiveVoiceUiState = LiveVoiceUiState(),
    exportUiState: ExportUiState = ExportUiState(),
    isGenerating: Boolean,
    serviceState: GeminiServiceState,
    isDeviceOnline: Boolean,
    onBack: () -> Unit,
    onSendMessage: (String) -> Unit,
    onStopGeneration: () -> Unit,
    onRetryLast: () -> Unit,
    onEditAndResendMessage: (messageId: String, updatedText: String) -> Unit = { _, _ -> },
    onAddAttachments: (List<Uri>) -> Unit = {},
    onRemovePendingAttachment: (String) -> Unit = {},
    onRetryPendingAttachment: (String) -> Unit = {},
    onStartLiveVoice: () -> Unit = {},
    onToggleLiveVoiceMute: () -> Unit = {},
    onInterruptLiveVoice: () -> Unit = {},
    onEndLiveVoice: () -> Unit = {},
    onRenameConversation: (String, String) -> Unit = { _, _ -> },
    onMoveConversationToProject: (String, String?) -> Unit = { _, _ -> },
    onOpenProject: (String) -> Unit = {},
    onCreateProject: (name: String, description: String, instructions: String, iconKey: String, colorKey: String) -> Unit = { _, _, _, _, _ -> },
    onExportDocument: (title: String, subtitle: String, markdown: String, format: ExportFormat, pageSize: DocPageSize, scope: ExportScope) -> Unit = { _, _, _, _, _, _ -> },
    onExportDocumentToUri: (uri: Uri, title: String, subtitle: String, markdown: String, format: ExportFormat, pageSize: DocPageSize, scope: ExportScope) -> Unit = { _, _, _, _, _, _, _ -> },
    onPrepareSharePdf: (title: String, subtitle: String, markdown: String, pageSize: DocPageSize, scope: ExportScope, onReady: (ExportedDocumentResult) -> Unit, onError: (String) -> Unit) -> Unit = { _, _, _, _, _, _, _ -> },
    onExportCancelled: () -> Unit = {},
    onBuildShareIntent: (ExportedDocumentResult) -> Intent? = { null },
    onClearExportState: () -> Unit = {},
    onRegenerateAsDocument: (sourceMarkdown: String, titleHint: String) -> Unit = { _, _ -> }
) {
    var composerText by rememberSaveable(conversation.id) { mutableStateOf("") }
    val listState = rememberLazyListState()
    val scope = rememberCoroutineScope()
    val snackbarHostState = remember { SnackbarHostState() }
    val clipboardManager = LocalClipboardManager.current
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    var showTopMenu by remember { mutableStateOf(false) }
    var showInChatSearch by remember { mutableStateOf(false) }
    var inChatSearchQuery by rememberSaveable(conversation.id) { mutableStateOf("") }
    var showRenameDialog by remember { mutableStateOf(false) }
    var renameDraft by remember(conversation.title) { mutableStateOf(conversation.title) }
    var showMoveProjectDialog by remember { mutableStateOf(false) }
    var showCreateProjectDialog by remember { mutableStateOf(false) }
    var editingMessage by remember { mutableStateOf<ChatMessage?>(null) }
    var editDraft by remember { mutableStateOf("") }
    var exportTarget by remember { mutableStateOf<ExportTarget?>(null) }
    var pendingSafExport by remember { mutableStateOf<PendingSafExport?>(null) }
    var isSelectionMode by remember(conversation.id) { mutableStateOf(false) }
    var selectedAnswerIds by remember(conversation.id) { mutableStateOf(setOf<String>()) }

    val linkedProject = remember(conversation.projectId, projects) {
        conversation.projectId?.let { pid -> projects.firstOrNull { it.id == pid } }
    }

    val launchShareSheet: (ExportedDocumentResult) -> Unit = { exported ->
        val intent = onBuildShareIntent(exported)
        if (intent != null) {
            runCatching {
                context.startActivity(Intent.createChooser(intent, "Share ${exported.fileName}"))
            }.onFailure {
                scope.launch { snackbarHostState.showSnackbar("No app found to open or share this file.") }
            }
        } else {
            scope.launch { snackbarHostState.showSnackbar("Could not prepare share intent for ${exported.fileName}.") }
        }
    }

    // Storage Access Framework launchers for reliable Word (.docx) & PDF (.pdf) saving on Android 10-15
    val docxSaveLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument(ExportFormat.DOCX.mimeType)
    ) { uri ->
        val req = pendingSafExport
        pendingSafExport = null
        if (uri != null && req != null) {
            onExportDocumentToUri(uri, req.title, req.subtitle, req.markdown, ExportFormat.DOCX, req.pageSize, req.scope)
        } else if (req != null) {
            onExportCancelled()
            scope.launch { snackbarHostState.showSnackbar("Word download cancelled.") }
        }
    }

    val pdfSaveLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument(ExportFormat.PDF.mimeType)
    ) { uri ->
        val req = pendingSafExport
        pendingSafExport = null
        if (uri != null && req != null) {
            onExportDocumentToUri(uri, req.title, req.subtitle, req.markdown, ExportFormat.PDF, req.pageSize, req.scope)
        } else if (req != null) {
            onExportCancelled()
            scope.launch { snackbarHostState.showSnackbar("PDF download cancelled.") }
        }
    }

    val requestSafSave: (String, String, String, ExportFormat, DocPageSize, ExportScope) -> Unit =
        { docTitle, docSubtitle, docMarkdown, format, pageSize, exportScope ->
            val suggestedName = AnswerExportComposer.buildSuggestedFileName(docTitle, format)
            pendingSafExport = PendingSafExport(
                title = docTitle,
                subtitle = docSubtitle,
                markdown = docMarkdown,
                format = format,
                pageSize = pageSize,
                scope = exportScope
            )
            runCatching {
                when (format) {
                    ExportFormat.DOCX -> docxSaveLauncher.launch(suggestedName)
                    ExportFormat.PDF -> pdfSaveLauncher.launch(suggestedName)
                }
            }.onFailure {
                // Fallback to MediaStore Downloads if SAF document provider is unavailable
                pendingSafExport = null
                onExportDocument(docTitle, docSubtitle, docMarkdown, format, pageSize, exportScope)
            }
        }

    val displayedMessages = remember(messages, showInChatSearch, inChatSearchQuery) {
        val q = inChatSearchQuery.trim()
        if (!showInChatSearch || q.isEmpty()) {
            messages
        } else {
            messages.filter { msg ->
                msg.content.contains(q, ignoreCase = true) ||
                    msg.attachments.any { it.fileName.contains(q, ignoreCase = true) }
            }
        }
    }

    val speechAvailable = remember { SpeechRecognizer.isRecognitionAvailable(context) }
    val voiceLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val spoken = result.data
                ?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
                ?.firstOrNull()
                .orEmpty()
            if (spoken.isNotBlank()) {
                composerText = if (composerText.isBlank()) spoken else "$composerText $spoken"
            }
        }
    }

    val liveVoicePermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            onStartLiveVoice()
        } else {
            scope.launch {
                snackbarHostState.showSnackbar("Microphone permission is needed for Real-Time Voice conversations.")
            }
        }
    }

    val attachmentPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenMultipleDocuments()
    ) { uris ->
        if (uris.isNotEmpty()) {
            onAddAttachments(uris)
        }
    }

    // Release microphone and live voice session cleanly if the app is backgrounded (preserving rotation)
    val latestLiveVoiceActive by rememberUpdatedState(liveVoiceState.isActiveSession)
    val latestOnEndLiveVoice by rememberUpdatedState(onEndLiveVoice)
    DisposableEffect(lifecycleOwner, context) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_STOP && latestLiveVoiceActive) {
                val isRotating = (context as? Activity)?.isChangingConfigurations == true
                if (!isRotating) {
                    latestOnEndLiveVoice()
                }
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
        }
    }

    val isNearBottom by remember {
        derivedStateOf {
            val lastVisible = listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
            val total = listState.layoutInfo.totalItemsCount
            total == 0 || lastVisible >= total - 2
        }
    }

    LaunchedEffect(displayedMessages.size, displayedMessages.lastOrNull()?.content?.length) {
        if (displayedMessages.isNotEmpty() && isNearBottom && !showInChatSearch) {
            listState.animateScrollToItem(displayedMessages.lastIndex)
        }
    }

    val isOffline = !isDeviceOnline || serviceState is GeminiServiceState.Offline
    val requestStartRealTimeVoice: () -> Unit = {
        if (isOffline) {
            scope.launch {
                snackbarHostState.showSnackbar("Please connect to the internet to start Real-Time Voice.")
            }
        } else if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            onStartLiveVoice()
        } else {
            liveVoicePermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    val subtitleText = when {
        isOffline -> com.chatoff.ai.brand.ChatoffBranding.STATUS_OFFLINE
        serviceState is GeminiServiceState.Online -> com.chatoff.ai.brand.ChatoffBranding.STATUS_ONLINE
        serviceState is GeminiServiceState.Error -> com.chatoff.ai.brand.ChatoffBranding.STATUS_ATTENTION
        else -> com.chatoff.ai.brand.ChatoffBranding.STATUS_ONLINE
    }

    val hasProcessingAttachment = pendingAttachments.any { it.status == AttachmentProcessingStatus.PROCESSING }
    val hasReadyAttachment = pendingAttachments.any { it.status == AttachmentProcessingStatus.READY }
    val canSend = !hasProcessingAttachment && (composerText.isNotBlank() || hasReadyAttachment)

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = {
            SnackbarHost(
                hostState = snackbarHostState,
                modifier = Modifier.padding(bottom = 8.dp)
            )
        },
        contentWindowInsets = WindowInsets.safeDrawing.only(
            WindowInsetsSides.Top + WindowInsetsSides.Horizontal
        ),
        topBar = {
            ChatTopBarSection(
                conversation = conversation,
                messages = messages,
                linkedProject = linkedProject,
                subtitleText = subtitleText,
                isOffline = isOffline,
                showTopMenu = showTopMenu,
                showInChatSearch = showInChatSearch,
                inChatSearchQuery = inChatSearchQuery,
                onBack = onBack,
                onToggleInChatSearch = {
                    showInChatSearch = !showInChatSearch
                    if (!showInChatSearch) inChatSearchQuery = ""
                },
                onInChatSearchQueryChange = { inChatSearchQuery = it },
                onCloseInChatSearch = {
                    inChatSearchQuery = ""
                    showInChatSearch = false
                },
                onShowTopMenuChange = { showTopMenu = it },
                onRequestRename = {
                    showTopMenu = false
                    renameDraft = conversation.title
                    showRenameDialog = true
                },
                onRequestMoveToProject = {
                    showTopMenu = false
                    showMoveProjectDialog = true
                },
                onRemoveFromProject = {
                    showTopMenu = false
                    onMoveConversationToProject(conversation.id, null)
                    scope.launch { snackbarHostState.showSnackbar("Removed from project") }
                },
                onRequestSelectAnswers = {
                    showTopMenu = false
                    isSelectionMode = true
                    selectedAnswerIds = emptySet()
                },
                onRequestExportConversation = {
                    showTopMenu = false
                    onClearExportState()
                    runCatching {
                        AnswerExportComposer.composeFullConversation(conversation, messages)
                    }.onSuccess { payload ->
                        exportTarget = ExportTarget(
                            title = payload.title,
                            subtitle = payload.subtitle,
                            markdown = payload.markdown,
                            scope = payload.scope,
                            topics = emptyList()
                        )
                    }.onFailure { err ->
                        scope.launch {
                            snackbarHostState.showSnackbar(err.message ?: "Nothing to export yet.")
                        }
                    }
                },
                onOpenProject = onOpenProject
            )
        },
        bottomBar = {
            ChatBottomComposerSection(
                conversation = conversation,
                composerText = composerText,
                pendingAttachments = pendingAttachments,
                speechAvailable = speechAvailable,
                isLiveVoiceActive = liveVoiceState.isActiveSession,
                hasReadyAttachment = hasReadyAttachment,
                canSend = canSend,
                isGenerating = isGenerating,
                onComposerTextChange = { composerText = it },
                onLaunchAttachmentPicker = { attachmentPickerLauncher.launch(SUPPORTED_CHAT_MIME_TYPES) },
                onLaunchVoiceInput = {
                    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                        putExtra(
                            RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                            RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
                        )
                        putExtra(RecognizerIntent.EXTRA_PROMPT, conversation.subject.composerPlaceholder)
                    }
                    runCatching { voiceLauncher.launch(intent) }
                        .onFailure {
                            scope.launch {
                                snackbarHostState.showSnackbar("Speech recognition service unavailable on this device.")
                            }
                        }
                },
                onLaunchLiveVoice = requestStartRealTimeVoice,
                onRemovePendingAttachment = onRemovePendingAttachment,
                onRetryPendingAttachment = onRetryPendingAttachment,
                onStopGeneration = onStopGeneration,
                onSend = {
                    val text = composerText.trim()
                    if (text.isNotEmpty() || hasReadyAttachment) {
                        composerText = ""
                        onSendMessage(text)
                    }
                }
            )
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            if (isGenerating) {
                LinearProgressIndicator(
                    modifier = Modifier.fillMaxWidth(),
                    color = MaterialTheme.colorScheme.primary,
                    trackColor = MaterialTheme.colorScheme.primaryContainer
                )
            }

            if (isOffline) {
                Surface(
                    color = MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.45f),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "Please connect to the internet to use CHATOFF AI.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.error,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 10.dp)
                    )
                }
            }

            if (isSelectionMode) {
                Surface(
                    color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.7f),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Select Answers to Export (${selectedAnswerIds.size})",
                                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                color = MaterialTheme.colorScheme.onSurface
                            )
                            Text(
                                text = "Tap assistant answers to include. User questions are excluded.",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        TextButton(
                            onClick = {
                                isSelectionMode = false
                                selectedAnswerIds = emptySet()
                            }
                        ) {
                            Text("Cancel")
                        }
                        Button(
                            onClick = {
                                val chosen = messages.filter {
                                    it.role == MessageRole.ASSISTANT && it.id in selectedAnswerIds
                                }
                                runCatching {
                                    AnswerExportComposer.composeSelectedAnswers(chosen)
                                }.onSuccess { payload ->
                                    onClearExportState()
                                    isSelectionMode = false
                                    selectedAnswerIds = emptySet()
                                    exportTarget = ExportTarget(
                                        title = payload.title,
                                        subtitle = payload.subtitle,
                                        markdown = payload.markdown,
                                        scope = payload.scope,
                                        topics = emptyList()
                                    )
                                }.onFailure { err ->
                                    scope.launch {
                                        snackbarHostState.showSnackbar(err.message ?: "Select at least one answer.")
                                    }
                                }
                            },
                            enabled = selectedAnswerIds.isNotEmpty(),
                            shape = RoundedCornerShape(10.dp)
                        ) {
                            Text("Export")
                        }
                    }
                }
            }

            Box(modifier = Modifier.weight(1f)) {
                if (messages.isEmpty()) {
                    ChatWelcomeEmptyCard(
                        conversation = conversation,
                        onPickExampleQuestion = { composerText = conversation.subject.exampleQuestion }
                    )
                } else if (displayedMessages.isEmpty()) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(24.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = "No messages matched \"$inChatSearchQuery\".",
                            style = MaterialTheme.typography.bodyLarge,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                } else {
                    LazyColumn(
                        state = listState,
                        contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 16.dp, bottom = 56.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                        modifier = Modifier.fillMaxSize()
                    ) {
                        items(displayedMessages, key = { it.id }) { msg ->
                            val isLastAssistant = msg.role == MessageRole.ASSISTANT && msg.id == messages.lastOrNull()?.id
                            val selectableAssistant = isSelectionMode &&
                                msg.role == MessageRole.ASSISTANT &&
                                msg.status == MessageStatus.COMPLETE &&
                                msg.content.isNotBlank()
                            val isSelected = msg.id in selectedAnswerIds
                            ChatBubble(
                                message = msg,
                                showRetry = isLastAssistant && !isGenerating,
                                canEdit = msg.role == MessageRole.USER && !isGenerating,
                                isSelectable = selectableAssistant,
                                isSelected = isSelected,
                                onToggleSelect = {
                                    selectedAnswerIds = if (isSelected) {
                                        selectedAnswerIds - msg.id
                                    } else {
                                        selectedAnswerIds + msg.id
                                    }
                                },
                                onCopy = {
                                    clipboardManager.setText(AnnotatedString(msg.content))
                                    scope.launch { snackbarHostState.showSnackbar("Copied response") }
                                },
                                onRetry = onRetryLast,
                                onEdit = {
                                    editingMessage = msg
                                    editDraft = msg.content
                                },
                                onSharePdfMessage = {
                                    runCatching {
                                        AnswerExportComposer.composeSingleAnswer(msg)
                                    }.onSuccess { payload ->
                                        onPrepareSharePdf(
                                            payload.title,
                                            payload.subtitle,
                                            payload.markdown,
                                            DocPageSize.A4,
                                            payload.scope,
                                            { exported -> launchShareSheet(exported) },
                                            { errMsg ->
                                                scope.launch { snackbarHostState.showSnackbar(errMsg) }
                                            }
                                        )
                                    }.onFailure { err ->
                                        scope.launch {
                                            snackbarHostState.showSnackbar(err.message ?: "Cannot share an empty answer.")
                                        }
                                    }
                                },
                                onExportMessage = {
                                    onClearExportState()
                                    runCatching {
                                        AnswerExportComposer.composeSingleAnswer(msg)
                                    }.onSuccess { payload ->
                                        exportTarget = ExportTarget(
                                            title = payload.title,
                                            subtitle = payload.subtitle,
                                            markdown = payload.markdown,
                                            scope = payload.scope,
                                            topics = AnswerExportComposer.extractTopics(payload.markdown)
                                        )
                                    }.onFailure { err ->
                                        scope.launch {
                                            snackbarHostState.showSnackbar(err.message ?: "Cannot export an empty answer.")
                                        }
                                    }
                                }
                            )
                        }
                    }

                    if (!isNearBottom && displayedMessages.isNotEmpty()) {
                        Surface(
                            onClick = {
                                scope.launch { listState.animateScrollToItem(displayedMessages.lastIndex) }
                            },
                            shape = CircleShape,
                            color = MaterialTheme.colorScheme.surface,
                            contentColor = MaterialTheme.colorScheme.onSurface,
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                            shadowElevation = 3.dp,
                            modifier = Modifier
                                .align(Alignment.BottomEnd)
                                .padding(end = 14.dp, bottom = 14.dp)
                                .size(40.dp)
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = Icons.Outlined.KeyboardArrowDown,
                                    contentDescription = "Scroll to bottom",
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    ChatDialogsAndSheets(
        conversation = conversation,
        projects = projects,
        liveVoiceState = liveVoiceState,
        exportUiState = exportUiState,
        exportTarget = exportTarget,
        editingMessage = editingMessage,
        editDraft = editDraft,
        showRenameDialog = showRenameDialog,
        renameDraft = renameDraft,
        showMoveProjectDialog = showMoveProjectDialog,
        showCreateProjectDialog = showCreateProjectDialog,
        onToggleLiveVoiceMute = onToggleLiveVoiceMute,
        onInterruptLiveVoice = onInterruptLiveVoice,
        onRetryLiveVoice = requestStartRealTimeVoice,
        onEndLiveVoice = onEndLiveVoice,
        onExportDocument = { docTitle, docSubtitle, docMarkdown, format, pageSize, exportScope ->
            requestSafSave(docTitle, docSubtitle, docMarkdown, format, pageSize, exportScope)
        },
        onSharePdfNow = { docTitle, docSubtitle, docMarkdown, pageSize, exportScope ->
            onPrepareSharePdf(
                docTitle,
                docSubtitle,
                docMarkdown,
                pageSize,
                exportScope,
                { exported -> launchShareSheet(exported) },
                { errMsg -> scope.launch { snackbarHostState.showSnackbar(errMsg) } }
            )
        },
        onShareExported = launchShareSheet,
        onRegenerateAsDocument = onRegenerateAsDocument,
        onDismissExport = {
            exportTarget = null
            onClearExportState()
        },
        onEditDraftChange = { editDraft = it },
        onConfirmEditAndResend = { targetId, updated ->
            onEditAndResendMessage(targetId, updated)
            editingMessage = null
        },
        onDismissEditDialog = { editingMessage = null },
        onRenameDraftChange = { renameDraft = it },
        onConfirmRename = {
            onRenameConversation(conversation.id, renameDraft)
            showRenameDialog = false
        },
        onDismissRenameDialog = { showRenameDialog = false },
        onSelectProjectForMove = { projectId ->
            onMoveConversationToProject(conversation.id, projectId)
            scope.launch {
                val label = projects.firstOrNull { it.id == projectId }?.name
                snackbarHostState.showSnackbar(
                    if (label != null) "Moved to $label" else "Moved to General Chats"
                )
            }
        },
        onDismissMoveProjectDialog = { showMoveProjectDialog = false },
        onRequestCreateProject = { showCreateProjectDialog = true },
        onConfirmCreateProject = { name, desc, instr, icon, color ->
            onCreateProject(name, desc, instr, icon, color)
            showCreateProjectDialog = false
        },
        onDismissCreateProjectDialog = { showCreateProjectDialog = false }
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ChatTopBarSection(
    conversation: Conversation,
    messages: List<ChatMessage>,
    linkedProject: Project?,
    subtitleText: String,
    isOffline: Boolean,
    showTopMenu: Boolean,
    showInChatSearch: Boolean,
    inChatSearchQuery: String,
    onBack: () -> Unit,
    onToggleInChatSearch: () -> Unit,
    onInChatSearchQueryChange: (String) -> Unit,
    onCloseInChatSearch: () -> Unit,
    onShowTopMenuChange: (Boolean) -> Unit,
    onRequestRename: () -> Unit,
    onRequestMoveToProject: () -> Unit,
    onRemoveFromProject: () -> Unit,
    onRequestSelectAnswers: () -> Unit,
    onRequestExportConversation: () -> Unit,
    onOpenProject: (String) -> Unit
) {
    Column {
        TopAppBar(
            expandedHeight = 56.dp,
            colors = TopAppBarDefaults.topAppBarColors(
                containerColor = MaterialTheme.colorScheme.surface
            ),
            navigationIcon = {
                IconButton(onClick = onBack) {
                    Icon(
                        Icons.AutoMirrored.Outlined.ArrowBack,
                        contentDescription = "Back",
                        tint = MaterialTheme.colorScheme.onSurface
                    )
                }
            },
            title = {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        modifier = Modifier
                            .size(36.dp)
                            .background(
                                color = MaterialTheme.colorScheme.primaryContainer,
                                shape = RoundedCornerShape(11.dp)
                            ),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            painter = painterResource(subjectIconRes(conversation.subject)),
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(19.dp)
                        )
                    }
                    Spacer(modifier = Modifier.width(10.dp))
                    Column(modifier = Modifier.weight(1f, fill = false)) {
                        Text(
                            text = conversation.subject.displayName,
                            style = MaterialTheme.typography.titleMedium.copy(
                                fontSize = 15.sp,
                                lineHeight = 19.sp,
                                fontWeight = FontWeight.Bold
                            ),
                            color = MaterialTheme.colorScheme.onSurface,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = subtitleText,
                            style = MaterialTheme.typography.labelMedium.copy(
                                fontSize = 11.5.sp,
                                lineHeight = 15.sp
                            ),
                            color = if (isOffline) {
                                MaterialTheme.colorScheme.error
                            } else {
                                MaterialTheme.colorScheme.onSurfaceVariant
                            },
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            },
            actions = {
                IconButton(onClick = onToggleInChatSearch) {
                    Icon(
                        Icons.Outlined.Search,
                        contentDescription = "Search in chat",
                        tint = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                Box {
                    IconButton(onClick = { onShowTopMenuChange(true) }) {
                        Icon(
                            Icons.Outlined.MoreVert,
                            contentDescription = "Chat options",
                            tint = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    DropdownMenu(
                        expanded = showTopMenu,
                        onDismissRequest = { onShowTopMenuChange(false) }
                    ) {
                        DropdownMenuItem(
                            text = { Text("Rename Chat") },
                            leadingIcon = { Icon(Icons.Outlined.Edit, contentDescription = null, modifier = Modifier.size(18.dp)) },
                            onClick = onRequestRename
                        )
                        DropdownMenuItem(
                            text = { Text("Move to Project") },
                            leadingIcon = {
                                Icon(
                                    painter = painterResource(R.drawable.ic_folder),
                                    contentDescription = null,
                                    modifier = Modifier.size(18.dp)
                                )
                            },
                            onClick = onRequestMoveToProject
                        )
                        if (conversation.projectId != null) {
                            DropdownMenuItem(
                                text = { Text("Remove from Project") },
                                leadingIcon = { Icon(Icons.Outlined.Close, contentDescription = null, modifier = Modifier.size(18.dp)) },
                                onClick = onRemoveFromProject
                            )
                        }
                        val hasCompletedAssistant = messages.any {
                            it.role == MessageRole.ASSISTANT &&
                                it.status == MessageStatus.COMPLETE &&
                                it.content.isNotBlank()
                        }
                        if (hasCompletedAssistant) {
                            DropdownMenuItem(
                                text = { Text("Select Answers to Export") },
                                leadingIcon = {
                                    Icon(
                                        imageVector = Icons.Outlined.CheckCircle,
                                        contentDescription = null,
                                        modifier = Modifier.size(18.dp)
                                    )
                                },
                                onClick = onRequestSelectAnswers
                            )
                        }
                        if (messages.isNotEmpty()) {
                            DropdownMenuItem(
                                text = { Text("Export Full Conversation (Includes Questions)") },
                                leadingIcon = {
                                    Icon(
                                        painter = painterResource(R.drawable.ic_download),
                                        contentDescription = null,
                                        modifier = Modifier.size(18.dp)
                                    )
                                },
                                onClick = onRequestExportConversation
                            )
                        }
                    }
                }
            }
        )

        if (linkedProject != null) {
            val accent = projectAccentColor(linkedProject.colorKey)
            Surface(
                color = accent.copy(alpha = 0.10f),
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onOpenProject(linkedProject.id) }
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        painter = painterResource(R.drawable.ic_folder),
                        contentDescription = null,
                        tint = accent,
                        modifier = Modifier.size(15.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = "Project: ${linkedProject.name}",
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = accent,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    Text(
                        text = "Open Workspace",
                        style = MaterialTheme.typography.labelSmall,
                        color = accent
                    )
                }
            }
        }

        if (showInChatSearch) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(MaterialTheme.colorScheme.surface)
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                OutlinedTextField(
                    value = inChatSearchQuery,
                    onValueChange = onInChatSearchQueryChange,
                    modifier = Modifier.weight(1f),
                    singleLine = true,
                    placeholder = { Text("Search messages in this chat...") },
                    leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null, modifier = Modifier.size(18.dp)) },
                    trailingIcon = {
                        IconButton(onClick = onCloseInChatSearch) {
                            Icon(Icons.Outlined.Close, contentDescription = "Close search")
                        }
                    },
                    shape = RoundedCornerShape(12.dp)
                )
            }
        }

        HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)
    }
}

@Composable
private fun ChatBottomComposerSection(
    conversation: Conversation,
    composerText: String,
    pendingAttachments: List<PendingAttachmentUi>,
    speechAvailable: Boolean,
    isLiveVoiceActive: Boolean,
    hasReadyAttachment: Boolean,
    canSend: Boolean,
    isGenerating: Boolean,
    onComposerTextChange: (String) -> Unit,
    onLaunchAttachmentPicker: () -> Unit,
    onLaunchVoiceInput: () -> Unit,
    onLaunchLiveVoice: () -> Unit,
    onRemovePendingAttachment: (String) -> Unit,
    onRetryPendingAttachment: (String) -> Unit,
    onStopGeneration: () -> Unit,
    onSend: () -> Unit
) {
    Surface(
        color = MaterialTheme.colorScheme.surface,
        modifier = Modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .imePadding()
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)

            if (pendingAttachments.isNotEmpty()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState())
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    pendingAttachments.forEach { item ->
                        PendingAttachmentChip(
                            item = item,
                            onRemove = { onRemovePendingAttachment(item.localId) },
                            onRetry = { onRetryPendingAttachment(item.localId) }
                        )
                    }
                }
            }

            var isComposerFocused by remember { mutableStateOf(false) }
            val readyAttachmentCount = pendingAttachments.count { it.status == AttachmentProcessingStatus.READY }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 8.dp, vertical = 10.dp),
                verticalAlignment = Alignment.Bottom
            ) {
                Box(modifier = Modifier.size(44.dp)) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = MaterialTheme.colorScheme.background,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                        modifier = Modifier.fillMaxSize()
                    ) {
                        IconButton(
                            onClick = onLaunchAttachmentPicker,
                            modifier = Modifier.fillMaxSize()
                        ) {
                            Icon(
                                painter = painterResource(R.drawable.ic_attach_file),
                                contentDescription = "Attach image, PDF, or Word document",
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.size(19.dp)
                            )
                        }
                    }
                    if (readyAttachmentCount > 0) {
                        Box(
                            modifier = Modifier
                                .align(Alignment.TopEnd)
                                .padding(top = 2.dp, end = 2.dp)
                                .size(16.dp)
                                .background(
                                    color = MaterialTheme.colorScheme.primary,
                                    shape = CircleShape
                                ),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = readyAttachmentCount.toString(),
                                style = MaterialTheme.typography.labelSmall.copy(
                                    fontSize = 9.sp,
                                    lineHeight = 10.sp,
                                    fontWeight = FontWeight.Bold
                                ),
                                color = MaterialTheme.colorScheme.onPrimary,
                                maxLines = 1
                            )
                        }
                    }
                }
                Spacer(modifier = Modifier.width(5.dp))

                if (speechAvailable) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = MaterialTheme.colorScheme.background,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                        modifier = Modifier.size(44.dp)
                    ) {
                        IconButton(
                            onClick = onLaunchVoiceInput,
                            modifier = Modifier.fillMaxSize()
                        ) {
                            Icon(
                                painter = painterResource(R.drawable.ic_mic),
                                contentDescription = "Dictate text",
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                    }
                    Spacer(modifier = Modifier.width(5.dp))
                }

                // Compact 44.dp-baseline composer input matching Web Preview's min-h-[44px] textarea
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = MaterialTheme.colorScheme.background,
                    border = BorderStroke(
                        width = if (isComposerFocused) 1.5.dp else 1.dp,
                        color = if (isComposerFocused) {
                            MaterialTheme.colorScheme.primary
                        } else {
                            MaterialTheme.colorScheme.outline
                        }
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .heightIn(min = 44.dp, max = 116.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        contentAlignment = Alignment.CenterStart
                    ) {
                        BasicTextField(
                            value = composerText,
                            onValueChange = onComposerTextChange,
                            modifier = Modifier
                                .fillMaxWidth()
                                .onFocusChanged { isComposerFocused = it.isFocused },
                            maxLines = 4,
                            textStyle = MaterialTheme.typography.bodyLarge.copy(
                                fontSize = 14.5.sp,
                                lineHeight = 20.sp,
                                color = MaterialTheme.colorScheme.onSurface,
                                textDirection = TextDirection.Content
                            ),
                            cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                            decorationBox = { innerTextField ->
                                if (composerText.isEmpty()) {
                                    Text(
                                        text = if (hasReadyAttachment) {
                                            "Ask about your attached file(s)..."
                                        } else {
                                            conversation.subject.composerPlaceholder
                                        },
                                        style = MaterialTheme.typography.bodyLarge.copy(
                                            fontSize = 14.5.sp,
                                            lineHeight = 20.sp
                                        ),
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                                innerTextField()
                            }
                        )
                    }
                }

                Spacer(modifier = Modifier.width(5.dp))

                // Dedicated Real-Time Voice button (distinct from normal dictation mic)
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = if (isLiveVoiceActive) {
                        MaterialTheme.colorScheme.primary
                    } else {
                        MaterialTheme.colorScheme.primaryContainer
                    },
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.45f)),
                    modifier = Modifier.size(44.dp)
                ) {
                    IconButton(
                        onClick = onLaunchLiveVoice,
                        modifier = Modifier.fillMaxSize()
                    ) {
                        Icon(
                            painter = painterResource(R.drawable.ic_live_voice),
                            contentDescription = "Start real-time voice conversation",
                            tint = if (isLiveVoiceActive) {
                                MaterialTheme.colorScheme.onPrimary
                            } else {
                                MaterialTheme.colorScheme.primary
                            },
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }

                Spacer(modifier = Modifier.width(5.dp))

                if (isGenerating) {
                    FilledIconButton(
                        onClick = onStopGeneration,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.size(44.dp),
                        colors = IconButtonDefaults.filledIconButtonColors(
                            containerColor = MaterialTheme.colorScheme.error,
                            contentColor = MaterialTheme.colorScheme.onError
                        )
                    ) {
                        Icon(
                            painterResource(R.drawable.ic_stop),
                            contentDescription = "Stop generation",
                            modifier = Modifier.size(19.dp)
                        )
                    }
                } else {
                    FilledIconButton(
                        onClick = onSend,
                        enabled = canSend,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.size(44.dp),
                        colors = IconButtonDefaults.filledIconButtonColors(
                            containerColor = MaterialTheme.colorScheme.primary,
                            contentColor = MaterialTheme.colorScheme.onPrimary,
                            disabledContainerColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.35f),
                            disabledContentColor = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.7f)
                        )
                    ) {
                        Icon(
                            Icons.AutoMirrored.Outlined.Send,
                            contentDescription = "Send",
                            modifier = Modifier.size(19.dp)
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ChatWelcomeEmptyCard(
    conversation: Conversation,
    onPickExampleQuestion: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 12.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.Top
    ) {
        Surface(
            shape = RoundedCornerShape(20.dp),
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
        ) {
            Column(modifier = Modifier.padding(20.dp)) {
                Box(
                    modifier = Modifier
                        .size(48.dp)
                        .background(
                            color = MaterialTheme.colorScheme.primaryContainer,
                            shape = RoundedCornerShape(14.dp)
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        painter = painterResource(subjectIconRes(conversation.subject)),
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(24.dp)
                    )
                }
                Spacer(modifier = Modifier.height(14.dp))
                Text(
                    text = conversation.subject.headerTitle,
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                    color = MaterialTheme.colorScheme.onSurface
                )
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = conversation.subject.welcomeMessage,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Spacer(modifier = Modifier.height(16.dp))
                HorizontalDivider(
                    thickness = 1.dp,
                    color = MaterialTheme.colorScheme.outline.copy(alpha = 0.65f)
                )
                Spacer(modifier = Modifier.height(14.dp))
                Text(
                    text = "Example Question",
                    style = MaterialTheme.typography.labelMedium.copy(
                        fontWeight = FontWeight.SemiBold
                    ),
                    color = MaterialTheme.colorScheme.primary
                )
                Spacer(modifier = Modifier.height(8.dp))
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = MaterialTheme.colorScheme.background,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(onClick = onPickExampleQuestion)
                ) {
                    Text(
                        text = conversation.subject.exampleQuestion,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurface,
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp)
                    )
                }
            }
        }
    }
}

@Composable
private fun ChatDialogsAndSheets(
    conversation: Conversation,
    projects: List<Project>,
    liveVoiceState: LiveVoiceUiState,
    exportUiState: ExportUiState,
    exportTarget: ExportTarget?,
    editingMessage: ChatMessage?,
    editDraft: String,
    showRenameDialog: Boolean,
    renameDraft: String,
    showMoveProjectDialog: Boolean,
    showCreateProjectDialog: Boolean,
    onToggleLiveVoiceMute: () -> Unit,
    onInterruptLiveVoice: () -> Unit,
    onRetryLiveVoice: () -> Unit,
    onEndLiveVoice: () -> Unit,
    onExportDocument: (title: String, subtitle: String, markdown: String, format: ExportFormat, pageSize: DocPageSize, scope: ExportScope) -> Unit,
    onSharePdfNow: (title: String, subtitle: String, markdown: String, pageSize: DocPageSize, scope: ExportScope) -> Unit,
    onShareExported: (ExportedDocumentResult) -> Unit,
    onRegenerateAsDocument: (sourceMarkdown: String, titleHint: String) -> Unit,
    onDismissExport: () -> Unit,
    onEditDraftChange: (String) -> Unit,
    onConfirmEditAndResend: (messageId: String, updatedText: String) -> Unit,
    onDismissEditDialog: () -> Unit,
    onRenameDraftChange: (String) -> Unit,
    onConfirmRename: () -> Unit,
    onDismissRenameDialog: () -> Unit,
    onSelectProjectForMove: (String?) -> Unit,
    onDismissMoveProjectDialog: () -> Unit,
    onRequestCreateProject: () -> Unit,
    onConfirmCreateProject: (name: String, description: String, instructions: String, iconKey: String, colorKey: String) -> Unit,
    onDismissCreateProjectDialog: () -> Unit
) {
    if (liveVoiceState.isSheetVisible) {
        LiveVoiceSheet(
            state = liveVoiceState,
            onToggleMute = onToggleLiveVoiceMute,
            onInterrupt = onInterruptLiveVoice,
            onRetry = onRetryLiveVoice,
            onEndSession = onEndLiveVoice
        )
    }

    exportTarget?.let { target ->
        DocumentExportSheet(
            initialTitle = target.title,
            subtitle = target.subtitle,
            markdownContent = target.markdown,
            scope = target.scope,
            topics = target.topics,
            exportUiState = exportUiState,
            onExport = { docTitle, effectiveMarkdown, format, pageSize, effectiveScope ->
                val effectiveSubtitle = if (effectiveScope == ExportScope.SELECTED_TOPIC) "" else target.subtitle
                onExportDocument(docTitle, effectiveSubtitle, effectiveMarkdown, format, pageSize, effectiveScope)
            },
            onSharePdfNow = { docTitle, effectiveMarkdown, pageSize, effectiveScope ->
                val effectiveSubtitle = if (effectiveScope == ExportScope.SELECTED_TOPIC) "" else target.subtitle
                onSharePdfNow(docTitle, effectiveSubtitle, effectiveMarkdown, pageSize, effectiveScope)
            },
            onShare = onShareExported,
            onRegenerate = { titleHint ->
                onRegenerateAsDocument(target.markdown, titleHint)
            },
            onDismiss = onDismissExport
        )
    }

    editingMessage?.let { target ->
        AlertDialog(
            onDismissRequest = onDismissEditDialog,
            title = { Text("Edit & Resend Question") },
            text = {
                OutlinedTextField(
                    value = editDraft,
                    onValueChange = onEditDraftChange,
                    minLines = 2,
                    maxLines = 6,
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Updated question") }
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        val updated = editDraft.trim()
                        if (updated.isNotEmpty()) {
                            onConfirmEditAndResend(target.id, updated)
                        }
                    },
                    enabled = editDraft.isNotBlank()
                ) { Text("Resend") }
            },
            dismissButton = {
                TextButton(onClick = onDismissEditDialog) { Text("Cancel") }
            }
        )
    }

    if (showRenameDialog) {
        AlertDialog(
            onDismissRequest = onDismissRenameDialog,
            title = { Text("Rename Conversation") },
            text = {
                OutlinedTextField(
                    value = renameDraft,
                    onValueChange = onRenameDraftChange,
                    singleLine = true,
                    label = { Text("Conversation title") }
                )
            },
            confirmButton = {
                TextButton(onClick = onConfirmRename) { Text("Save") }
            },
            dismissButton = {
                TextButton(onClick = onDismissRenameDialog) { Text("Cancel") }
            }
        )
    }

    if (showMoveProjectDialog) {
        MoveConversationToProjectDialog(
            conversation = conversation,
            projects = projects,
            onDismiss = onDismissMoveProjectDialog,
            onSelectProject = onSelectProjectForMove,
            onRequestCreateProject = onRequestCreateProject
        )
    }

    if (showCreateProjectDialog) {
        ProjectEditorDialog(
            existingProject = null,
            onDismiss = onDismissCreateProjectDialog,
            onSave = onConfirmCreateProject
        )
    }
}

@Composable
private fun PendingAttachmentChip(
    item: PendingAttachmentUi,
    onRemove: () -> Unit,
    onRetry: () -> Unit
) {
    val isError = item.status == AttachmentProcessingStatus.FAILED
    val isProcessing = item.status == AttachmentProcessingStatus.PROCESSING
    val att = item.attachment

    Surface(
        shape = RoundedCornerShape(12.dp),
        color = if (isError) {
            MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.55f)
        } else {
            MaterialTheme.colorScheme.background
        },
        border = BorderStroke(
            1.dp,
            if (isError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.outline
        )
    ) {
        Row(
            modifier = Modifier
                .widthIn(max = 220.dp)
                .padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            if (isProcessing) {
                CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
            } else if (att?.type == AttachmentType.IMAGE) {
                val thumb = remember(att.localPath) { decodeThumbnail(att.localPath) }
                if (thumb != null) {
                    Image(
                        bitmap = thumb.asImageBitmap(),
                        contentDescription = att.fileName,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .size(28.dp)
                            .clip(RoundedCornerShape(6.dp))
                    )
                } else {
                    Icon(
                        painter = painterResource(R.drawable.ic_image),
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(18.dp)
                    )
                }
            } else {
                Icon(
                    painter = painterResource(R.drawable.ic_document),
                    contentDescription = null,
                    tint = if (isError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(18.dp)
                )
            }
            Spacer(modifier = Modifier.width(6.dp))
            Column(modifier = Modifier.weight(1f, fill = false)) {
                Text(
                    text = item.fileName,
                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Medium),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    color = if (isError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface
                )
                val sub = when {
                    isProcessing -> "Analyzing..."
                    isError -> item.errorMessage ?: "Failed"
                    att != null -> {
                        val kb = (att.fileSizeBytes / 1024L).coerceAtLeast(1L)
                        "${att.type.displayLabel} · ${kb}KB"
                    }
                    else -> ""
                }
                if (sub.isNotEmpty()) {
                    Text(
                        text = sub,
                        style = MaterialTheme.typography.labelSmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        color = if (isError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
            if (isError && item.sourceUri != null) {
                IconButton(onClick = onRetry, modifier = Modifier.size(24.dp)) {
                    Icon(
                        Icons.Outlined.Refresh,
                        contentDescription = "Retry attachment",
                        tint = MaterialTheme.colorScheme.error,
                        modifier = Modifier.size(16.dp)
                    )
                }
            }
            IconButton(onClick = onRemove, modifier = Modifier.size(24.dp)) {
                Icon(
                    Icons.Outlined.Close,
                    contentDescription = "Remove attachment",
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(15.dp)
                )
            }
        }
    }
}

@Composable
private fun ChatBubble(
    message: ChatMessage,
    showRetry: Boolean,
    canEdit: Boolean,
    isSelectable: Boolean = false,
    isSelected: Boolean = false,
    onToggleSelect: () -> Unit = {},
    onCopy: () -> Unit,
    onRetry: () -> Unit,
    onEdit: () -> Unit,
    onSharePdfMessage: () -> Unit,
    onExportMessage: () -> Unit
) {
    val isUser = message.role == MessageRole.USER
    val timeText = remember(message.timestamp) {
        SimpleDateFormat("h:mm a", Locale.getDefault()).format(Date(message.timestamp))
    }

    Column(
        modifier = Modifier.fillMaxWidth(),
        horizontalAlignment = if (isUser) Alignment.End else Alignment.Start
    ) {
        Surface(
            shape = RoundedCornerShape(
                topStart = 18.dp,
                topEnd = 18.dp,
                bottomStart = if (isUser) 18.dp else 6.dp,
                bottomEnd = if (isUser) 6.dp else 18.dp
            ),
            color = when {
                isUser -> MaterialTheme.colorScheme.primary
                isSelected -> MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.35f)
                else -> MaterialTheme.colorScheme.surface
            },
            border = when {
                isUser -> null
                isSelected -> BorderStroke(1.8.dp, MaterialTheme.colorScheme.primary)
                else -> BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
            },
            modifier = (if (isUser) {
                Modifier.widthIn(min = 96.dp, max = 300.dp)
            } else {
                Modifier.fillMaxWidth(0.94f)
            }).let { base ->
                if (isSelectable) base.clickable(onClick = onToggleSelect) else base
            }
        ) {
            Column(
                modifier = Modifier.padding(
                    horizontal = if (isUser) 14.dp else 16.dp,
                    vertical = if (isUser) 11.dp else 14.dp
                )
            ) {
                if (isSelectable) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(bottom = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Checkbox(
                            checked = isSelected,
                            onCheckedChange = { onToggleSelect() },
                            modifier = Modifier.size(22.dp)
                        )
                        Text(
                            text = if (isSelected) "Included in export" else "Tap to include this answer",
                            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Medium),
                            color = if (isSelected) {
                                MaterialTheme.colorScheme.primary
                            } else {
                                MaterialTheme.colorScheme.onSurfaceVariant
                            }
                        )
                    }
                }
                if (message.attachments.isNotEmpty()) {
                    MessageAttachmentList(
                        attachments = message.attachments,
                        isUserBubble = isUser
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                }

                SelectionContainer {
                    val displayContent = message.content.ifBlank {
                        if (message.status == MessageStatus.STREAMING) com.chatoff.ai.brand.ChatoffBranding.LOADING_THINKING else ""
                    }
                    if (isUser) {
                        DirectionalPlainMessageText(
                            text = displayContent,
                            textColor = MaterialTheme.colorScheme.onPrimary
                        )
                    } else {
                        MarkdownMessageText(
                            markdown = displayContent,
                            textColor = MaterialTheme.colorScheme.onSurface,
                            isUserBubble = false,
                            isStreaming = message.status == MessageStatus.STREAMING
                        )
                    }
                }

                Spacer(modifier = Modifier.height(6.dp))
                Row(
                    modifier = if (isUser) Modifier else Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = if (isUser) Arrangement.End else Arrangement.SpaceBetween
                ) {
                    val statusSuffix = when (message.status) {
                        MessageStatus.STREAMING -> " · Streaming"
                        MessageStatus.INTERRUPTED -> " · Stopped"
                        MessageStatus.ERROR -> " · Error"
                        MessageStatus.COMPLETE -> ""
                    }
                    Text(
                        text = "$timeText$statusSuffix",
                        style = MaterialTheme.typography.labelMedium,
                        color = if (isUser) {
                            MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.8f)
                        } else {
                            MaterialTheme.colorScheme.onSurfaceVariant
                        }
                    )

                    if (isUser && canEdit) {
                        Spacer(modifier = Modifier.width(6.dp))
                        IconButton(
                            onClick = onEdit,
                            modifier = Modifier.size(28.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Edit,
                                contentDescription = "Edit and resend",
                                modifier = Modifier.size(15.dp),
                                tint = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.9f)
                            )
                        }
                    }

                    if (!isUser && message.content.isNotBlank()) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconButton(
                                onClick = onCopy,
                                modifier = Modifier.size(32.dp)
                            ) {
                                Icon(
                                    painter = painterResource(R.drawable.ic_copy),
                                    contentDescription = "Copy response",
                                    modifier = Modifier.size(16.dp),
                                    tint = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            if (message.status == MessageStatus.COMPLETE) {
                                IconButton(
                                    onClick = onSharePdfMessage,
                                    modifier = Modifier.size(32.dp)
                                ) {
                                    Icon(
                                        imageVector = Icons.Outlined.Share,
                                        contentDescription = "Share answer as PDF",
                                        modifier = Modifier.size(16.dp),
                                        tint = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                IconButton(
                                    onClick = onExportMessage,
                                    modifier = Modifier.size(32.dp)
                                ) {
                                    Icon(
                                        painter = painterResource(R.drawable.ic_download),
                                        contentDescription = "Export answer as Word or PDF",
                                        modifier = Modifier.size(16.dp),
                                        tint = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                            if (showRetry) {
                                IconButton(
                                    onClick = onRetry,
                                    modifier = Modifier.size(32.dp)
                                ) {
                                    Icon(
                                        Icons.Outlined.Refresh,
                                        contentDescription = "Regenerate response",
                                        modifier = Modifier.size(16.dp),
                                        tint = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun MessageAttachmentList(
    attachments: List<ChatAttachment>,
    isUserBubble: Boolean
) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        attachments.forEach { att ->
            val containerColor = if (isUserBubble) {
                MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.16f)
            } else {
                MaterialTheme.colorScheme.background
            }
            val contentColor = if (isUserBubble) {
                MaterialTheme.colorScheme.onPrimary
            } else {
                MaterialTheme.colorScheme.onSurface
            }

            Surface(
                shape = RoundedCornerShape(10.dp),
                color = containerColor
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    if (att.type == AttachmentType.IMAGE) {
                        val bitmap = remember(att.localPath) { decodeThumbnail(att.localPath, 180) }
                        if (bitmap != null) {
                            Image(
                                bitmap = bitmap.asImageBitmap(),
                                contentDescription = att.fileName,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .size(44.dp)
                                    .clip(RoundedCornerShape(8.dp))
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                        } else {
                            Icon(
                                painter = painterResource(R.drawable.ic_image),
                                contentDescription = null,
                                tint = contentColor,
                                modifier = Modifier.size(18.dp)
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                        }
                    } else {
                        Icon(
                            painter = painterResource(R.drawable.ic_document),
                            contentDescription = null,
                            tint = contentColor,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                    }
                    Column {
                        Text(
                            text = att.fileName,
                            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                            color = contentColor,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        val kb = (att.fileSizeBytes / 1024L).coerceAtLeast(1L)
                        val pages = if (att.type != AttachmentType.IMAGE && att.pageCount > 0) " · ${att.pageCount}p" else ""
                        Text(
                            text = "${att.type.displayLabel} · ${kb}KB$pages",
                            style = MaterialTheme.typography.labelSmall,
                            color = contentColor.copy(alpha = 0.8f)
                        )
                    }
                }
            }
        }
    }
}

private fun decodeThumbnail(localPath: String, targetSize: Int = 96): android.graphics.Bitmap? {
    return runCatching {
        val file = File(localPath)
        if (!file.exists()) return null
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.absolutePath, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
        var sample = 1
        while (bounds.outWidth / sample > targetSize * 2 || bounds.outHeight / sample > targetSize * 2) {
            sample *= 2
        }
        BitmapFactory.decodeFile(
            file.absolutePath,
            BitmapFactory.Options().apply { inSampleSize = sample }
        )
    }.getOrNull()
}
