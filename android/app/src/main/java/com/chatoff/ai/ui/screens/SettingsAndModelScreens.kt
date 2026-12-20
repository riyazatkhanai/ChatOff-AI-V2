package com.chatoff.ai.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.chatoff.ai.BuildConfig
import com.chatoff.ai.domain.model.GeminiServiceState
import com.chatoff.ai.domain.model.TextScaleOption
import com.chatoff.ai.domain.model.ThemeMode
import com.chatoff.ai.ui.viewmodel.ChatoffUiState

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(
    uiState: ChatoffUiState,
    onBack: () -> Unit,
    onThemeChange: (ThemeMode) -> Unit,
    onTextScaleChange: (TextScaleOption) -> Unit,
    onRefreshStatus: () -> Unit,
    onClearAllChats: () -> Unit
) {
    var showClearDialog by remember { mutableStateOf(false) }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            Column {
                TopAppBar(
                    expandedHeight = 56.dp,
                    colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.surface),
                    navigationIcon = {
                        IconButton(onClick = onBack) {
                            Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Back")
                        }
                    },
                    title = { Text("Settings", style = MaterialTheme.typography.titleLarge) }
                )
                HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)
            }
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            // CHATOFF AI Service Status
            SettingsCard(title = "CHATOFF AI Service") {
                val (statusTitle, statusDetail) = when (val s = uiState.serviceState) {
                    is GeminiServiceState.Online -> Pair(
                        com.chatoff.ai.brand.ChatoffBranding.STATUS_ONLINE_DETAIL,
                        "Connected and ready for text, visual learning, document study, and Real-Time Voice."
                    )
                    GeminiServiceState.Offline -> Pair(
                        com.chatoff.ai.brand.ChatoffBranding.STATUS_OFFLINE,
                        "Connect to Wi-Fi or mobile data to use CHATOFF AI."
                    )
                    GeminiServiceState.Checking -> Pair(
                        com.chatoff.ai.brand.ChatoffBranding.STATUS_CHECKING,
                        "Checking CHATOFF AI connection readiness."
                    )
                    is GeminiServiceState.Error -> Pair(
                        "Service Attention Needed",
                        s.message
                    )
                }

                Text(
                    text = statusTitle,
                    style = MaterialTheme.typography.titleMedium,
                    color = if (uiState.serviceState is GeminiServiceState.Online) {
                        MaterialTheme.colorScheme.primary
                    } else if (uiState.serviceState is GeminiServiceState.Offline || uiState.serviceState is GeminiServiceState.Error) {
                        MaterialTheme.colorScheme.error
                    } else {
                        MaterialTheme.colorScheme.onSurface
                    }
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = statusDetail,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = if (uiState.isDeviceOnline) {
                        "Device Network: Connected"
                    } else {
                        "Device Network: Offline — enable Wi-Fi or mobile data and tap Test Connection."
                    },
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )

                Spacer(modifier = Modifier.height(12.dp))
                Button(
                    onClick = onRefreshStatus,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Text("Test Connection")
                }
            }

            // Network Notes
            SettingsCard(title = "Network & Connectivity Notes") {
                Text(
                    text = "• Ensure Wi-Fi or mobile data is active before sending a message or starting Real-Time Voice.\n" +
                        "• If CHATOFF AI temporarily reaches its request limit, wait briefly before retrying.\n" +
                        "• Saved chat history, projects, and exported documents remain readable locally even when offline.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            // Appearance
            SettingsCard(title = "Appearance") {
                Text("Theme", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(modifier = Modifier.height(6.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    ThemeMode.entries.forEach { mode ->
                        FilterChip(
                            selected = uiState.preferences.themeMode == mode,
                            onClick = { onThemeChange(mode) },
                            label = { Text(mode.name.lowercase().replaceFirstChar { it.uppercase() }) }
                        )
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))
                Text("Text Size", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(modifier = Modifier.height(6.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TextScaleOption.entries.forEach { option ->
                        FilterChip(
                            selected = uiState.preferences.textScale == option,
                            onClick = { onTextScaleChange(option) },
                            label = { Text(option.label) }
                        )
                    }
                }
            }

            // Chat History & Local Storage
            SettingsCard(title = "Chat History Management") {
                Text(
                    text = "Saved conversations on device: ${uiState.conversations.size}",
                    style = MaterialTheme.typography.bodyLarge
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "All conversations (Start New Chat and six learning subjects) are saved locally in Room SQLite. Stored history is never uploaded automatically. Clearing app data or deleting chats erases them permanently.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Spacer(modifier = Modifier.height(12.dp))
                OutlinedButton(
                    onClick = { showClearDialog = true },
                    enabled = uiState.conversations.isNotEmpty(),
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Text("Clear All Chats", color = MaterialTheme.colorScheme.error)
                }
            }

            // Privacy Information
            SettingsCard(title = "Privacy & Security") {
                Text(
                    text = "Local History · Encrypted HTTPS · No Ads or Trackers",
                    style = MaterialTheme.typography.titleMedium
                )
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = "Your chat history is stored privately on your Android device in Room SQLite. Only the active conversation context you submit is sent securely over HTTPS to generate educational responses. No advertising or tracking SDKs are included.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            // About
            SettingsCard(title = "About CHATOFF AI") {
                Text("CHATOFF AI v${BuildConfig.VERSION_NAME}", style = MaterialTheme.typography.titleMedium)
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "${com.chatoff.ai.brand.ChatoffBranding.TAGLINE}\n" +
                        "Developer: ${com.chatoff.ai.brand.ChatoffBranding.DEVELOPER_NAME} (${com.chatoff.ai.brand.ChatoffBranding.DEVELOPER_DESIGNATION})\n" +
                        "Underlying AI Technology: Google Gemini (via Firebase AI Logic)\n" +
                        "Storage: Room SQLite · DataStore Preferences",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }

    if (showClearDialog) {
        AlertDialog(
            onDismissRequest = { showClearDialog = false },
            title = { Text("Clear All Local Chats?") },
            text = {
                Text("This permanently erases all ${uiState.conversations.size} conversations from this device. They cannot be recovered.")
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        onClearAllChats()
                        showClearDialog = false
                    }
                ) { Text("Clear All", color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = {
                TextButton(onClick = { showClearDialog = false }) { Text("Cancel") }
            }
        )
    }
}

@Composable
private fun SettingsCard(
    title: String,
    content: @Composable () -> Unit
) {
    Surface(
        shape = RoundedCornerShape(18.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                color = MaterialTheme.colorScheme.onSurface
            )
            Spacer(modifier = Modifier.height(10.dp))
            content()
        }
    }
}
