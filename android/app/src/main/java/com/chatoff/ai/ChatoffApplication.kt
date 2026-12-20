package com.chatoff.ai

import android.app.Application
import com.chatoff.ai.ai.AiChatClient
import com.chatoff.ai.ai.AppCheckProviderInstaller
import com.chatoff.ai.ai.FirebaseAiLogicClient
import com.chatoff.ai.ai.LiveVoiceSessionManager
import com.chatoff.ai.ai.NetworkMonitor
import com.chatoff.ai.data.local.db.ChatoffDatabase
import com.chatoff.ai.data.local.preferences.UserPreferencesRepository
import com.chatoff.ai.data.repository.ChatRepository
import com.chatoff.ai.data.repository.ProjectRepository
import com.chatoff.ai.data.repository.StudentLearningZoneRepository
import com.chatoff.ai.data.repository.TeacherToolkitRepository
import com.chatoff.ai.documents.AttachmentRepository
import com.chatoff.ai.export.DocumentExporter
import com.chatoff.ai.ui.components.MathJaxRenderEngine
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

class AppContainer(application: Application) {
    val database: ChatoffDatabase = ChatoffDatabase.create(application)
    val chatRepository: ChatRepository = ChatRepository(database.chatDao(), database.attachmentDao())
    val projectRepository: ProjectRepository = ProjectRepository(
        projectDao = database.projectDao(),
        chatDao = database.chatDao(),
        attachmentDao = database.attachmentDao()
    )
    val teacherToolkitRepository: TeacherToolkitRepository = TeacherToolkitRepository(
        dao = database.teacherToolkitDao()
    )
    val studentLearningZoneRepository: StudentLearningZoneRepository = StudentLearningZoneRepository(
        dao = database.studentLearningZoneDao()
    )
    val attachmentRepository: AttachmentRepository = AttachmentRepository(
        context = application,
        attachmentDao = database.attachmentDao()
    )
    val documentExporter: DocumentExporter = DocumentExporter(application)
    val preferencesRepository: UserPreferencesRepository = UserPreferencesRepository(application)
    val networkMonitor: NetworkMonitor = NetworkMonitor(application)
    val aiClient: AiChatClient = FirebaseAiLogicClient(application)
    val liveVoiceSessionManager: LiveVoiceSessionManager = LiveVoiceSessionManager(application)
}

class ChatoffApplication : Application() {
    lateinit var container: AppContainer
        private set

    private val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onCreate() {
        super.onCreate()
        // Install build-type-specific Firebase App Check provider before any Firebase AI Logic calls
        // (DebugAppCheckProviderFactory in debug builds, PlayIntegrityAppCheckProviderFactory in release builds).
        AppCheckProviderInstaller.install(this)

        container = AppContainer(this)
        // Safely mark any interrupted streaming messages from a prior force-close
        appScope.launch {
            container.chatRepository.recoverInterruptedGenerations()
        }
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (level >= TRIM_MEMORY_UI_HIDDEN) {
            MathJaxRenderEngine.trimMemory()
        }
    }
}
