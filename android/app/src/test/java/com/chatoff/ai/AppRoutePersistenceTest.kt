package com.chatoff.ai

import com.chatoff.ai.domain.model.Conversation
import com.chatoff.ai.domain.model.Project
import com.chatoff.ai.domain.model.StudentLearningZoneModule
import com.chatoff.ai.domain.model.Subject
import com.chatoff.ai.ui.navigation.AppRoute
import com.chatoff.ai.ui.navigation.AppRoutePersistence
import com.chatoff.ai.ui.navigation.BottomTab
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class AppRoutePersistenceTest {

    @Test
    fun bottomNavigationContainsOnlyHomeAndHistoryWithoutDuplicateChatsTab() {
        assertEquals(listOf(BottomTab.HOME, BottomTab.HISTORY), BottomTab.entries)
        assertEquals("Home", BottomTab.HOME.label)
        assertEquals("History", BottomTab.HISTORY.label)
    }

    @Test
    fun mainTabsRoundTripAcrossSaveAndRestore() {
        BottomTab.entries.forEach { tab ->
            val route = AppRoute.MainTab(tab)
            val encoded = AppRoutePersistence.encode(route)
            val restored = AppRoutePersistence.decode(encoded)
            assertEquals(route, restored)
        }
    }

    @Test
    fun legacySavedTabNamesSafelyMapToHomeAndHistory() {
        assertEquals(
            AppRoute.MainTab(BottomTab.HOME),
            AppRoutePersistence.decode(listOf("MAIN_TAB", "SUBJECTS"))
        )
        assertEquals(
            AppRoute.MainTab(BottomTab.HISTORY),
            AppRoutePersistence.decode(listOf("MAIN_TAB", "CHATS"))
        )
    }

    @Test
    fun activeChatPreservesConversationIdAndDropsTransientInitialConversationObject() {
        val transient = Conversation(
            id = "conv-rotation-42",
            subject = Subject.GENERAL_KNOWLEDGE,
            title = "Why do stars twinkle?",
            createdAt = 1000L,
            updatedAt = 2000L,
            lastMessagePreview = "Stars twinkle..."
        )
        val route = AppRoute.ActiveChat(
            conversationId = transient.id,
            initialConversation = transient
        )

        val encoded = AppRoutePersistence.encode(route)
        val restored = AppRoutePersistence.decode(encoded) as AppRoute.ActiveChat

        assertEquals("conv-rotation-42", restored.conversationId)
        assertNull(restored.initialConversation)
    }

    @Test
    fun projectWorkspaceRoutePreservesProjectIdAndDropsTransientProjectObject() {
        val project = Project(
            id = "proj-phase1-7",
            name = "Board Exam Prep",
            createdAt = 1000L,
            updatedAt = 2000L
        )
        val encoded = AppRoutePersistence.encode(AppRoute.ProjectWorkspace(project.id, project))
        val restored = AppRoutePersistence.decode(encoded) as AppRoute.ProjectWorkspace

        assertEquals("proj-phase1-7", restored.projectId)
        assertNull(restored.initialProject)
    }

    @Test
    fun settingsRouteRoundTripsAcrossSaveAndRestore() {
        val encoded = AppRoutePersistence.encode(AppRoute.Settings)
        val restored = AppRoutePersistence.decode(encoded)
        assertEquals(AppRoute.Settings, restored)
    }

    @Test
    fun studentLearningZoneDashboardAndModulesRoundTripAcrossSaveAndRestore() {
        val dashboardEncoded = AppRoutePersistence.encode(AppRoute.StudentLearningZone)
        assertEquals(AppRoute.StudentLearningZone, AppRoutePersistence.decode(dashboardEncoded))

        StudentLearningZoneModule.entries.forEach { module ->
            val route = AppRoute.StudentLearningZoneModuleRoute(module)
            val encoded = AppRoutePersistence.encode(route)
            assertEquals(route, AppRoutePersistence.decode(encoded))
        }

        assertEquals(
            AppRoute.StudentLearningZone,
            AppRoutePersistence.decode(listOf("STUDENT_LEARNING_ZONE_MODULE", "invalid_module_key"))
        )
    }

    @Test
    fun invalidOrBlankSavedStateSafelyFallsBackToHome() {
        assertEquals(AppRoute.MainTab(BottomTab.HOME), AppRoutePersistence.decode(emptyList()))
        assertEquals(AppRoute.MainTab(BottomTab.HOME), AppRoutePersistence.decode(listOf("UNKNOWN")))
        assertEquals(AppRoute.MainTab(BottomTab.HOME), AppRoutePersistence.decode(listOf("ACTIVE_CHAT", "   ")))
        assertEquals(AppRoute.MainTab(BottomTab.HOME), AppRoutePersistence.decode(listOf("PROJECT_WORKSPACE", "   ")))
        assertEquals(AppRoute.MainTab(BottomTab.HOME), AppRoutePersistence.decode(listOf("MAIN_TAB", "INVALID_TAB")))
    }
}
