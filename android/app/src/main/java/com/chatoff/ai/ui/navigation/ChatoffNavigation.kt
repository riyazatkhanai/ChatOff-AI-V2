package com.chatoff.ai.ui.navigation

import androidx.activity.compose.BackHandler
import androidx.annotation.DrawableRes
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.chatoff.ai.R
import com.chatoff.ai.domain.model.Conversation
import com.chatoff.ai.domain.model.Project
import com.chatoff.ai.domain.model.StudentLearningZoneModule
import com.chatoff.ai.domain.model.Subject
import com.chatoff.ai.domain.model.TeacherToolkitModule
import com.chatoff.ai.export.DocPageSize
import com.chatoff.ai.export.ExportFormat
import com.chatoff.ai.export.ExportScope
import com.chatoff.ai.ui.components.ChatSidebarDrawer
import com.chatoff.ai.ui.screens.ChatScreen
import com.chatoff.ai.ui.screens.HistoryScreen
import com.chatoff.ai.ui.screens.HomeSubjectsScreen
import com.chatoff.ai.ui.screens.ProjectWorkspaceScreen
import com.chatoff.ai.ui.screens.SettingsScreen
import com.chatoff.ai.ui.screens.StudentLearningZoneDashboardScreen
import com.chatoff.ai.ui.screens.StudentLearningZoneModuleScreen
import com.chatoff.ai.ui.screens.TeacherToolkitDashboardScreen
import com.chatoff.ai.ui.screens.TeacherToolkitModuleEntryScreen
import com.chatoff.ai.ui.viewmodel.ChatoffUiState
import com.chatoff.ai.ui.viewmodel.ChatoffViewModel
import com.chatoff.ai.ui.viewmodel.StudentLearningZoneViewModel
import kotlinx.coroutines.launch

enum class BottomTab(val label: String, @DrawableRes val iconRes: Int) {
    HOME("Home", R.drawable.ic_home),
    HISTORY("History", R.drawable.ic_history)
}

sealed interface AppRoute {
    data class MainTab(val tab: BottomTab) : AppRoute
    data class ActiveChat(
        val conversationId: String,
        val initialConversation: Conversation? = null
    ) : AppRoute
    data class ProjectWorkspace(
        val projectId: String,
        val initialProject: Project? = null
    ) : AppRoute
    data object Settings : AppRoute
    data object TeacherToolkit : AppRoute
    data class TeacherToolkitModuleRoute(val module: TeacherToolkitModule) : AppRoute
    data object StudentLearningZone : AppRoute
    data class StudentLearningZoneModuleRoute(val module: StudentLearningZoneModule) : AppRoute
}

/**
 * Bundle-safe serialization for [AppRoute] so screen rotation, theme/font changes, and
 * Activity recreation preserve the active tab, Settings screen, Teacher Toolkit, Student Learning Zone,
 * Project Workspace, or open conversation ID without putting non-Parcelable domain objects into SavedInstanceState.
 *
 * Also safely maps legacy tab identifiers ("SUBJECTS" -> HOME, "CHATS" -> HISTORY).
 */
object AppRoutePersistence {
    private const val TYPE_MAIN_TAB = "MAIN_TAB"
    private const val TYPE_ACTIVE_CHAT = "ACTIVE_CHAT"
    private const val TYPE_PROJECT_WORKSPACE = "PROJECT_WORKSPACE"
    private const val TYPE_SETTINGS = "SETTINGS"
    private const val TYPE_TEACHER_TOOLKIT = "TEACHER_TOOLKIT"
    private const val TYPE_TEACHER_TOOLKIT_MODULE = "TEACHER_TOOLKIT_MODULE"
    private const val TYPE_STUDENT_LEARNING_ZONE = "STUDENT_LEARNING_ZONE"
    private const val TYPE_STUDENT_LEARNING_ZONE_MODULE = "STUDENT_LEARNING_ZONE_MODULE"

    fun encode(route: AppRoute): List<String> = when (route) {
        is AppRoute.MainTab -> listOf(TYPE_MAIN_TAB, route.tab.name)
        is AppRoute.ActiveChat -> listOf(TYPE_ACTIVE_CHAT, route.conversationId)
        is AppRoute.ProjectWorkspace -> listOf(TYPE_PROJECT_WORKSPACE, route.projectId)
        AppRoute.Settings -> listOf(TYPE_SETTINGS)
        AppRoute.TeacherToolkit -> listOf(TYPE_TEACHER_TOOLKIT)
        is AppRoute.TeacherToolkitModuleRoute -> listOf(TYPE_TEACHER_TOOLKIT_MODULE, route.module.routeKey)
        AppRoute.StudentLearningZone -> listOf(TYPE_STUDENT_LEARNING_ZONE)
        is AppRoute.StudentLearningZoneModuleRoute -> listOf(
            TYPE_STUDENT_LEARNING_ZONE_MODULE,
            route.module.routeKey
        )
    }

    fun decode(saved: List<String>): AppRoute {
        return when (saved.firstOrNull()) {
            TYPE_MAIN_TAB -> {
                val tabName = saved.getOrNull(1)
                val tab = when (tabName) {
                    BottomTab.HOME.name, "SUBJECTS" -> BottomTab.HOME
                    BottomTab.HISTORY.name, "CHATS" -> BottomTab.HISTORY
                    else -> BottomTab.HOME
                }
                AppRoute.MainTab(tab)
            }
            TYPE_ACTIVE_CHAT -> {
                val conversationId = saved.getOrNull(1)?.trim().orEmpty()
                if (conversationId.isNotEmpty()) {
                    AppRoute.ActiveChat(conversationId = conversationId, initialConversation = null)
                } else {
                    AppRoute.MainTab(BottomTab.HOME)
                }
            }
            TYPE_PROJECT_WORKSPACE -> {
                val projectId = saved.getOrNull(1)?.trim().orEmpty()
                if (projectId.isNotEmpty()) {
                    AppRoute.ProjectWorkspace(projectId = projectId, initialProject = null)
                } else {
                    AppRoute.MainTab(BottomTab.HOME)
                }
            }
            TYPE_SETTINGS -> AppRoute.Settings
            TYPE_TEACHER_TOOLKIT -> AppRoute.TeacherToolkit
            TYPE_TEACHER_TOOLKIT_MODULE -> {
                val module = TeacherToolkitModule.fromRouteKey(saved.getOrNull(1))
                if (module != null) {
                    AppRoute.TeacherToolkitModuleRoute(module)
                } else {
                    AppRoute.TeacherToolkit
                }
            }
            TYPE_STUDENT_LEARNING_ZONE -> AppRoute.StudentLearningZone
            TYPE_STUDENT_LEARNING_ZONE_MODULE -> {
                val module = StudentLearningZoneModule.fromRouteKey(saved.getOrNull(1))
                if (module != null) {
                    AppRoute.StudentLearningZoneModuleRoute(module)
                } else {
                    AppRoute.StudentLearningZone
                }
            }
            else -> AppRoute.MainTab(BottomTab.HOME)
        }
    }

    val Saver: Saver<AppRoute, Any> = listSaver(
        save = { encode(it) },
        restore = { restored ->
            decode(restored.filterIsInstance<String>())
        }
    )
}

@Composable
fun ChatoffAppRoot(
    viewModel: ChatoffViewModel,
    uiState: ChatoffUiState,
    studentLearningZoneViewModel: StudentLearningZoneViewModel = viewModel()
) {
    var currentRoute by rememberSaveable(stateSaver = AppRoutePersistence.Saver) {
        mutableStateOf<AppRoute>(AppRoute.MainTab(BottomTab.HOME))
    }
    val studentZoneUiState by studentLearningZoneViewModel.uiState.collectAsStateWithLifecycle()
    val drawerState = rememberDrawerState(initialValue = DrawerValue.Closed)
    val scope = rememberCoroutineScope()

    // Ensure ActiveChat & ProjectWorkspace IDs are always re-bound to ViewModel after rotation or recreation
    LaunchedEffect(currentRoute) {
        when (val route = currentRoute) {
            is AppRoute.ActiveChat -> viewModel.openConversation(route.conversationId)
            is AppRoute.ProjectWorkspace -> viewModel.openProject(route.projectId)
            is AppRoute.TeacherToolkitModuleRoute -> viewModel.openTeacherToolkitModule(route.module)
            else -> Unit
        }
    }

    val openSubjectChat: (Subject) -> Unit = { subject ->
        viewModel.startNewSubjectConversation(subject = subject, projectId = null) { created ->
            currentRoute = AppRoute.ActiveChat(
                conversationId = created.id,
                initialConversation = created
            )
        }
    }

    val openExistingChat: (String) -> Unit = { conversationId ->
        val cached = uiState.conversations.firstOrNull { it.id == conversationId }
            ?: uiState.activeProjectConversations.firstOrNull { it.id == conversationId }
        viewModel.openConversation(conversationId)
        currentRoute = AppRoute.ActiveChat(
            conversationId = conversationId,
            initialConversation = cached
        )
    }

    val openProjectWorkspace: (String) -> Unit = { projectId ->
        val cached = uiState.projects.firstOrNull { it.id == projectId }
        viewModel.openProject(projectId)
        currentRoute = AppRoute.ProjectWorkspace(
            projectId = projectId,
            initialProject = cached
        )
    }

    ModalNavigationDrawer(
        drawerState = drawerState,
        gesturesEnabled = currentRoute is AppRoute.MainTab,
        drawerContent = {
            ChatSidebarDrawer(
                conversations = uiState.conversations,
                projects = uiState.projects,
                searchQuery = uiState.searchQuery,
                isHomeSelected = currentRoute == AppRoute.MainTab(BottomTab.HOME),
                isHistorySelected = currentRoute == AppRoute.MainTab(BottomTab.HISTORY),
                activeConversationId = uiState.activeConversation?.id,
                activeProjectId = (currentRoute as? AppRoute.ProjectWorkspace)?.projectId,
                onSearchChange = viewModel::updateSearchQuery,
                onStartNewChat = {
                    scope.launch { drawerState.close() }
                    openSubjectChat(Subject.START_NEW_CHAT)
                },
                onNavigateHome = {
                    scope.launch { drawerState.close() }
                    viewModel.closeActiveConversation()
                    viewModel.closeActiveProject()
                    currentRoute = AppRoute.MainTab(BottomTab.HOME)
                },
                onNavigateHistory = {
                    scope.launch { drawerState.close() }
                    viewModel.closeActiveConversation()
                    viewModel.closeActiveProject()
                    currentRoute = AppRoute.MainTab(BottomTab.HISTORY)
                },
                onSelectConversation = { id ->
                    scope.launch { drawerState.close() }
                    openExistingChat(id)
                },
                onSelectProject = { projectId ->
                    scope.launch { drawerState.close() }
                    openProjectWorkspace(projectId)
                },
                onCreateProject = { name, desc, instr, icon, color ->
                    viewModel.createProject(name, desc, instr, icon, color) { created ->
                        scope.launch { drawerState.close() }
                        currentRoute = AppRoute.ProjectWorkspace(created.id, created)
                    }
                },
                onMoveConversationToProject = viewModel::moveConversationToProject,
                onRenameConversation = viewModel::renameConversation,
                onDeleteConversation = { id ->
                    if ((currentRoute as? AppRoute.ActiveChat)?.conversationId == id) {
                        currentRoute = AppRoute.MainTab(BottomTab.HOME)
                    }
                    viewModel.deleteConversation(id)
                }
            )
        }
    ) {
        when (val route = currentRoute) {
            is AppRoute.MainTab -> {
                if (drawerState.isOpen) {
                    BackHandler {
                        scope.launch { drawerState.close() }
                    }
                }
                Scaffold(
                    containerColor = MaterialTheme.colorScheme.background,
                    contentWindowInsets = WindowInsets.safeDrawing.only(
                        WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom
                    ),
                    bottomBar = {
                        Surface(
                            color = MaterialTheme.colorScheme.surface,
                            tonalElevation = 0.dp
                        ) {
                            Column(modifier = Modifier.fillMaxWidth()) {
                                HorizontalDivider(
                                    thickness = 1.dp,
                                    color = MaterialTheme.colorScheme.outline
                                )
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .navigationBarsPadding()
                                        .height(68.dp)
                                        .padding(horizontal = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    BottomTab.entries.forEach { tab ->
                                        val selected = route.tab == tab
                                        Column(
                                            modifier = Modifier
                                                .weight(1f)
                                                .fillMaxHeight()
                                                .clickable(role = Role.Tab) {
                                                    currentRoute = AppRoute.MainTab(tab)
                                                },
                                            horizontalAlignment = Alignment.CenterHorizontally,
                                            verticalArrangement = Arrangement.Center
                                        ) {
                                            Box(
                                                modifier = Modifier
                                                    .size(width = 64.dp, height = 32.dp)
                                                    .background(
                                                        color = if (selected) {
                                                            MaterialTheme.colorScheme.primaryContainer
                                                        } else {
                                                            Color.Transparent
                                                        },
                                                        shape = CircleShape
                                                    ),
                                                contentAlignment = Alignment.Center
                                            ) {
                                                Icon(
                                                    painter = painterResource(tab.iconRes),
                                                    contentDescription = tab.label,
                                                    tint = if (selected) {
                                                        MaterialTheme.colorScheme.primary
                                                    } else {
                                                        MaterialTheme.colorScheme.onSurfaceVariant
                                                    },
                                                    modifier = Modifier.size(20.dp)
                                                )
                                            }
                                            Spacer(modifier = Modifier.height(4.dp))
                                            Text(
                                                text = tab.label,
                                                maxLines = 1,
                                                style = MaterialTheme.typography.labelMedium.copy(
                                                    fontSize = 12.sp,
                                                    lineHeight = 14.sp,
                                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium
                                                ),
                                                color = if (selected) {
                                                    MaterialTheme.colorScheme.primary
                                                } else {
                                                    MaterialTheme.colorScheme.onSurfaceVariant
                                                }
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                ) { innerPadding ->
                    when (route.tab) {
                        BottomTab.HOME -> HomeSubjectsScreen(
                            modifier = Modifier.padding(innerPadding),
                            serviceState = uiState.serviceState,
                            isDeviceOnline = uiState.isDeviceOnline,
                            onOpenDrawer = { scope.launch { drawerState.open() } },
                            onOpenSettings = { currentRoute = AppRoute.Settings },
                            onSelectSubject = openSubjectChat,
                            onOpenTeacherToolkit = { currentRoute = AppRoute.TeacherToolkit },
                            onOpenStudentLearningZone = { currentRoute = AppRoute.StudentLearningZone }
                        )
                        BottomTab.HISTORY -> HistoryScreen(
                            modifier = Modifier.padding(innerPadding),
                            conversations = uiState.conversations,
                            projects = uiState.projects,
                            searchQuery = uiState.searchQuery,
                            onSearchChange = viewModel::updateSearchQuery,
                            onOpenDrawer = { scope.launch { drawerState.open() } },
                            onOpenSettings = { currentRoute = AppRoute.Settings },
                            onOpenConversation = openExistingChat,
                            onStartNewFromHome = { currentRoute = AppRoute.MainTab(BottomTab.HOME) },
                            onMoveConversationToProject = viewModel::moveConversationToProject,
                            onCreateProject = { name, desc, instr, icon, color ->
                                viewModel.createProject(name, desc, instr, icon, color)
                            },
                            onRenameConversation = viewModel::renameConversation,
                            onDeleteConversation = viewModel::deleteConversation
                        )
                    }
                }
            }

            is AppRoute.ProjectWorkspace -> {
                BackHandler {
                    viewModel.closeActiveProject()
                    currentRoute = AppRoute.MainTab(BottomTab.HOME)
                }
                val activeProject = uiState.activeProject
                    ?.takeIf { it.id == route.projectId }
                    ?: route.initialProject
                    ?: uiState.projects.firstOrNull { it.id == route.projectId }

                if (activeProject == null) {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
                    }
                } else {
                    ProjectWorkspaceScreen(
                        project = activeProject,
                        allProjects = uiState.projects,
                        conversations = uiState.activeProjectConversations,
                        projectFiles = uiState.activeProjectFiles,
                        isUploadingFile = uiState.isUploadingProjectFile,
                        fileStatusMessage = uiState.projectFileStatusMessage,
                        onClearFileStatus = viewModel::clearProjectFileStatus,
                        onBack = {
                            viewModel.closeActiveProject()
                            currentRoute = AppRoute.MainTab(BottomTab.HOME)
                        },
                        onUpdateProject = { name, desc, instr, icon, color ->
                            viewModel.updateProject(activeProject.id, name, desc, instr, icon, color)
                        },
                        onDeleteProject = { deleteConvs ->
                            viewModel.deleteProject(activeProject.id, deleteConvs)
                        },
                        onUploadFiles = { uris ->
                            viewModel.uploadProjectFiles(activeProject.id, uris)
                        },
                        onDeleteProjectFile = viewModel::deleteProjectFile,
                        onStartNewChatInProject = { subject ->
                            viewModel.startNewSubjectConversation(subject = subject, projectId = activeProject.id) { created ->
                                currentRoute = AppRoute.ActiveChat(
                                    conversationId = created.id,
                                    initialConversation = created
                                )
                            }
                        },
                        onOpenConversation = openExistingChat,
                        onMoveConversationToProject = viewModel::moveConversationToProject,
                        onRenameConversation = viewModel::renameConversation,
                        onDeleteConversation = viewModel::deleteConversation,
                        onCreateProject = { name, desc, instr, icon, color ->
                            viewModel.createProject(name, desc, instr, icon, color)
                        }
                    )
                }
            }

            is AppRoute.ActiveChat -> {
                val active = uiState.activeConversation
                    ?.takeIf { it.id == route.conversationId }
                    ?: route.initialConversation
                    ?: uiState.conversations.firstOrNull { it.id == route.conversationId }
                    ?: uiState.activeProjectConversations.firstOrNull { it.id == route.conversationId }

                val navigateBackFromChat: () -> Unit = {
                    val parentProjectId = active?.projectId
                    viewModel.closeActiveConversation()
                    if (parentProjectId != null) {
                        openProjectWorkspace(parentProjectId)
                    } else {
                        currentRoute = AppRoute.MainTab(BottomTab.HOME)
                    }
                }

                BackHandler(onBack = navigateBackFromChat)

                if (active == null) {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
                    }
                } else {
                    ChatScreen(
                        conversation = active,
                        messages = uiState.activeMessages,
                        projects = uiState.projects,
                        pendingAttachments = uiState.pendingAttachments,
                        liveVoiceState = uiState.liveVoiceState,
                        exportUiState = uiState.exportUiState,
                        isGenerating = uiState.isGenerating,
                        serviceState = uiState.serviceState,
                        isDeviceOnline = uiState.isDeviceOnline,
                        onBack = navigateBackFromChat,
                        onSendMessage = viewModel::sendUserMessage,
                        onStopGeneration = viewModel::stopGeneration,
                        onRetryLast = viewModel::retryLastAssistantResponse,
                        onEditAndResendMessage = viewModel::editAndResendUserMessage,
                        onAddAttachments = viewModel::addChatAttachments,
                        onRemovePendingAttachment = viewModel::removePendingAttachment,
                        onRetryPendingAttachment = viewModel::retryPendingAttachment,
                        onStartLiveVoice = viewModel::startLiveVoice,
                        onToggleLiveVoiceMute = viewModel::toggleLiveVoiceMute,
                        onInterruptLiveVoice = viewModel::interruptLiveVoice,
                        onEndLiveVoice = viewModel::endLiveVoice,
                        onRenameConversation = viewModel::renameConversation,
                        onMoveConversationToProject = viewModel::moveConversationToProject,
                        onOpenProject = { projectId ->
                            viewModel.closeActiveConversation()
                            openProjectWorkspace(projectId)
                        },
                        onCreateProject = { name, desc, instr, icon, color ->
                            viewModel.createProject(name, desc, instr, icon, color)
                        },
                        onExportDocument = { title, subtitle, markdown, format, pageSize, scope ->
                            viewModel.exportDocument(title, subtitle, markdown, format, pageSize, scope = scope)
                        },
                        onExportDocumentToUri = { uri, title, subtitle, markdown, format, pageSize, scope ->
                            viewModel.exportDocumentToUri(uri, title, subtitle, markdown, format, pageSize, scope)
                        },
                        onPrepareSharePdf = { title, subtitle, markdown, pageSize, scope, onReady, onError ->
                            viewModel.prepareSharePdf(title, subtitle, markdown, pageSize, scope, onReady, onError)
                        },
                        onExportCancelled = viewModel::reportExportCancelled,
                        onBuildShareIntent = viewModel::buildShareIntent,
                        onClearExportState = viewModel::clearExportState,
                        onRegenerateAsDocument = viewModel::regenerateAsDocument
                    )
                }
            }

            AppRoute.Settings -> {
                BackHandler {
                    currentRoute = AppRoute.MainTab(BottomTab.HOME)
                }
                SettingsScreen(
                    uiState = uiState,
                    onBack = { currentRoute = AppRoute.MainTab(BottomTab.HOME) },
                    onThemeChange = viewModel::setThemeMode,
                    onTextScaleChange = viewModel::setTextScale,
                    onRefreshStatus = viewModel::refreshServiceStatus,
                    onClearAllChats = viewModel::clearAllConversations
                )
            }

            AppRoute.TeacherToolkit -> {
                BackHandler {
                    currentRoute = AppRoute.MainTab(BottomTab.HOME)
                }
                TeacherToolkitDashboardScreen(
                    savedItems = uiState.teacherToolkitSavedItems,
                    onBackToHome = { currentRoute = AppRoute.MainTab(BottomTab.HOME) },
                    onOpenSettings = { currentRoute = AppRoute.Settings },
                    onSelectModule = { module ->
                        viewModel.openTeacherToolkitModule(module)
                        viewModel.clearExportState()
                        currentRoute = AppRoute.TeacherToolkitModuleRoute(module)
                    }
                )
            }

            is AppRoute.TeacherToolkitModuleRoute -> {
                val leaveModule: () -> Unit = {
                    viewModel.stopTeacherToolkitGeneration()
                    viewModel.clearExportState()
                    currentRoute = AppRoute.TeacherToolkit
                }
                BackHandler(onBack = leaveModule)
                TeacherToolkitModuleEntryScreen(
                    module = route.module,
                    sessionState = uiState.teacherToolkitState,
                    savedItems = uiState.teacherToolkitSavedItems.filter { it.module == route.module },
                    exportUiState = uiState.exportUiState,
                    isDeviceOnline = uiState.isDeviceOnline,
                    onBackToToolkit = leaveModule,
                    onGenerate = viewModel::generateTeacherToolkit,
                    onStopGeneration = viewModel::stopTeacherToolkitGeneration,
                    onUpdateDraft = viewModel::updateTeacherToolkitDraft,
                    onSaveItem = { title, subtitle, inputsJson, content ->
                        viewModel.saveCurrentTeacherToolkitItem(
                            module = route.module,
                            title = title,
                            subtitle = subtitle,
                            inputsJson = inputsJson,
                            content = content
                        )
                    },
                    onOpenSavedItem = viewModel::openSavedTeacherToolkitItem,
                    onDeleteSavedItem = viewModel::deleteTeacherToolkitItem,
                    onClearStatus = viewModel::clearTeacherToolkitStatus,
                    onExportPdf = { title, subtitle, markdown ->
                        viewModel.exportDocument(
                            title = title,
                            subtitle = subtitle,
                            markdownContent = markdown,
                            format = ExportFormat.PDF,
                            pageSize = DocPageSize.A4,
                            saveToDownloads = true,
                            scope = ExportScope.SINGLE_ANSWER
                        )
                    },
                    onExportDocx = { title, subtitle, markdown ->
                        viewModel.exportDocument(
                            title = title,
                            subtitle = subtitle,
                            markdownContent = markdown,
                            format = ExportFormat.DOCX,
                            pageSize = DocPageSize.A4,
                            saveToDownloads = true,
                            scope = ExportScope.SINGLE_ANSWER
                        )
                    },
                    onBuildShareIntent = viewModel::buildShareIntent,
                    onClearExportState = viewModel::clearExportState
                )
            }

            AppRoute.StudentLearningZone -> {
                BackHandler {
                    currentRoute = AppRoute.MainTab(BottomTab.HOME)
                }
                StudentLearningZoneDashboardScreen(
                    onBackToHome = { currentRoute = AppRoute.MainTab(BottomTab.HOME) },
                    onOpenSettings = { currentRoute = AppRoute.Settings },
                    onSelectModule = { module ->
                        currentRoute = AppRoute.StudentLearningZoneModuleRoute(module)
                    }
                )
            }

            is AppRoute.StudentLearningZoneModuleRoute -> {
                val leaveToStudentZone: () -> Unit = {
                    when (route.module) {
                        StudentLearningZoneModule.STUDY_NOTES -> {
                            studentLearningZoneViewModel.stopStudyNotesGeneration()
                            studentLearningZoneViewModel.clearStudyNotesExportStatus()
                        }
                        StudentLearningZoneModule.QUIZ_AND_TEST -> {
                            studentLearningZoneViewModel.stopQuizGeneration()
                            studentLearningZoneViewModel.clearExamExportStatus()
                        }
                        StudentLearningZoneModule.PRACTICE_ZONE -> {
                            studentLearningZoneViewModel.stopPracticeGeneration()
                        }
                        StudentLearningZoneModule.AI_STUDY_COMPANION -> {
                            studentLearningZoneViewModel.stopCompanionGeneration()
                        }
                        else -> Unit
                    }
                    currentRoute = AppRoute.StudentLearningZone
                }
                val handleBack: () -> Unit = {
                    when {
                        route.module == StudentLearningZoneModule.STUDY_NOTES &&
                            studentZoneUiState.studyNotesSession.isReadingView -> {
                            studentLearningZoneViewModel.backToStudyNotesSetup()
                        }
                        route.module == StudentLearningZoneModule.QUIZ_AND_TEST &&
                            studentZoneUiState.quizTestSession.stage != com.chatoff.ai.ui.viewmodel.QuizTestUiStage.SETUP -> {
                            studentLearningZoneViewModel.startNewTestSetup()
                        }
                        route.module == StudentLearningZoneModule.PRACTICE_ZONE &&
                            studentZoneUiState.practiceSession.stage != com.chatoff.ai.ui.viewmodel.PracticeUiStage.SETUP -> {
                            studentLearningZoneViewModel.backToPracticeSetup()
                        }
                        else -> leaveToStudentZone()
                    }
                }
                BackHandler(onBack = handleBack)
                StudentLearningZoneModuleScreen(
                    module = route.module,
                    uiState = studentZoneUiState,
                    studentViewModel = studentLearningZoneViewModel,
                    isDeviceOnline = uiState.isDeviceOnline,
                    onBackToDashboard = leaveToStudentZone,
                    onSelectModule = { nextModule ->
                        if (route.module == StudentLearningZoneModule.STUDY_NOTES) {
                            studentLearningZoneViewModel.stopStudyNotesGeneration()
                        }
                        currentRoute = AppRoute.StudentLearningZoneModuleRoute(nextModule)
                    }
                )
            }
        }
    }
}
