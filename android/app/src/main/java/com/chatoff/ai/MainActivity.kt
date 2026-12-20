package com.chatoff.ai

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.chatoff.ai.ui.navigation.ChatoffAppRoot
import com.chatoff.ai.ui.theme.ChatoffTheme
import com.chatoff.ai.ui.viewmodel.ChatoffViewModel
import com.chatoff.ai.ui.viewmodel.StudentLearningZoneViewModel

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val appContainer = (application as ChatoffApplication).container

        setContent {
            val viewModel: ChatoffViewModel = viewModel(
                factory = ChatoffViewModel.provideFactory(appContainer)
            )
            val studentLearningZoneViewModel: StudentLearningZoneViewModel = viewModel(
                factory = StudentLearningZoneViewModel.provideFactory(appContainer)
            )
            val uiState by viewModel.uiState.collectAsStateWithLifecycle()

            ChatoffTheme(
                themeMode = uiState.preferences.themeMode,
                textScale = uiState.preferences.textScale
            ) {
                ChatoffAppRoot(
                    viewModel = viewModel,
                    uiState = uiState,
                    studentLearningZoneViewModel = studentLearningZoneViewModel
                )
            }
        }
    }
}
