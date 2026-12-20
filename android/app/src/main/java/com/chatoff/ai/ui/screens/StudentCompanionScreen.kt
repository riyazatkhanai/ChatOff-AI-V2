package com.chatoff.ai.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chatoff.ai.R
import com.chatoff.ai.domain.model.CompanionStudyMode
import com.chatoff.ai.domain.model.LearningLanguageOption
import com.chatoff.ai.domain.model.StudentAccentTone
import com.chatoff.ai.domain.model.StudentLearningZoneModule
import com.chatoff.ai.ui.components.EducationBoardSelectorBlock
import com.chatoff.ai.ui.components.EducationLevelSelectorBlock
import com.chatoff.ai.ui.components.MarkdownMessageText
import com.chatoff.ai.ui.components.StudentOptionChipGroup
import com.chatoff.ai.ui.components.StudentZoneTopAppBar
import com.chatoff.ai.ui.components.studentAccentColors
import com.chatoff.ai.ui.viewmodel.StudentLearningZoneUiState
import com.chatoff.ai.ui.viewmodel.StudentLearningZoneViewModel

/**
 * Complete native Compose UI for Module 05: AI Study Companion.
 * Real streaming multi-turn curriculum tutor using AiChatClient, MathJax 3 rendering,
 * English / Hindi / Urdu support, study mode selectors, and permanent Room session persistence.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AiStudyCompanionModuleScreen(
    uiState: StudentLearningZoneUiState,
    studentViewModel: StudentLearningZoneViewModel,
    isDeviceOnline: Boolean = true,
    onBackToDashboard: () -> Unit
) {
    val session = uiState.companionSession
    val emerald = studentAccentColors(StudentAccentTone.EMERALD)
    var promptInput by remember { mutableStateOf("") }
    var showContextPanel by remember { mutableStateOf(session.messages.isEmpty()) }
    var showSavedSessions by remember { mutableStateOf(false) }
    val listState = rememberLazyListState()

    val isUrdu = session.language == LearningLanguageOption.URDU

    LaunchedEffect(session.messages.size, session.streamingAssistantText.length) {
        val total = session.messages.size + if (session.streamingAssistantText.isNotBlank()) 1 else 0
        if (total > 0) {
            listState.animateScrollToItem(total)
        }
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets.safeDrawing.only(
            WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom
        ),
        topBar = {
            StudentZoneTopAppBar(
                title = StudentLearningZoneModule.AI_STUDY_COMPANION.title,
                iconRes = R.drawable.ic_student_companion,
                accentTone = StudentAccentTone.EMERALD,
                backContentDescription = "Back to Student Learning Zone",
                onBack = onBackToDashboard
            )
        },
        bottomBar = {
            Surface(
                color = MaterialTheme.colorScheme.surface,
                shadowElevation = 2.dp
            ) {
                Column(modifier = Modifier.imePadding()) {
                    HorizontalDivider(color = MaterialTheme.colorScheme.outline)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        OutlinedTextField(
                            value = promptInput,
                            onValueChange = { promptInput = it },
                            modifier = Modifier.weight(1f),
                            placeholder = {
                                Text("Ask a doubt in ${session.subject.ifBlank { "any subject" }}...")
                            },
                            maxLines = 4,
                            shape = RoundedCornerShape(16.dp)
                        )
                        if (session.isGenerating) {
                            IconButton(onClick = { studentViewModel.stopCompanionGeneration() }) {
                                Icon(
                                    painter = painterResource(R.drawable.ic_stop),
                                    contentDescription = "Stop generating",
                                    tint = MaterialTheme.colorScheme.error,
                                    modifier = Modifier.size(22.dp)
                                )
                            }
                        } else {
                            Button(
                                onClick = {
                                    val toSend = promptInput.trim()
                                    if (toSend.isNotEmpty() && studentViewModel.sendCompanionMessage(toSend)) {
                                        promptInput = ""
                                        showContextPanel = false
                                    }
                                },
                                enabled = promptInput.isNotBlank() && isDeviceOnline,
                                shape = RoundedCornerShape(14.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = emerald.accent,
                                    contentColor = emerald.onAccent
                                )
                            ) {
                                Icon(
                                    imageVector = Icons.AutoMirrored.Outlined.Send,
                                    contentDescription = "Send doubt",
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    ) { innerPadding ->
        LazyColumn(
            state = listState,
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(horizontal = 14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            item(key = "companion_header") {
                Spacer(modifier = Modifier.height(10.dp))
                // Compact context summary + toggles
                Card(
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    border = BorderStroke(1.dp, emerald.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "${session.effectiveEducationLevel} · ${session.effectiveEducationBoard}",
                                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                                    color = emerald.accent
                                )
                                Text(
                                    text = "${session.subject.ifBlank { "General" }} · ${session.language.displayLabel} · ${session.mode.displayLabel}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                IconButton(
                                    onClick = { showContextPanel = !showContextPanel },
                                    modifier = Modifier.size(34.dp)
                                ) {
                                    Icon(
                                        imageVector = Icons.Outlined.Settings,
                                        contentDescription = "Study context",
                                        tint = emerald.accent,
                                        modifier = Modifier.size(19.dp)
                                    )
                                }
                                IconButton(
                                    onClick = { studentViewModel.startNewCompanionSession() },
                                    modifier = Modifier.size(34.dp)
                                ) {
                                    Icon(
                                        imageVector = Icons.Outlined.Add,
                                        contentDescription = "New session",
                                        tint = emerald.accent,
                                        modifier = Modifier.size(20.dp)
                                    )
                                }
                            }
                        }

                        if (uiState.savedCompanionSessions.isNotEmpty()) {
                            TextButton(
                                onClick = { showSavedSessions = !showSavedSessions },
                                modifier = Modifier.align(Alignment.Start)
                            ) {
                                Text(
                                    text = if (showSavedSessions) {
                                        "Hide Saved Chats (${uiState.savedCompanionSessions.size})"
                                    } else {
                                        "Saved Companion Chats (${uiState.savedCompanionSessions.size})"
                                    },
                                    color = emerald.accent,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                        }

                        if (showSavedSessions && uiState.savedCompanionSessions.isNotEmpty()) {
                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                uiState.savedCompanionSessions.take(6).forEach { saved ->
                                    Surface(
                                        onClick = {
                                            studentViewModel.openSavedCompanionSession(saved)
                                            showSavedSessions = false
                                            showContextPanel = false
                                        },
                                        shape = RoundedCornerShape(10.dp),
                                        color = MaterialTheme.colorScheme.background,
                                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(horizontal = 10.dp, vertical = 8.dp),
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Column(modifier = Modifier.weight(1f)) {
                                                Text(
                                                    text = saved.title,
                                                    style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Bold),
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis
                                                )
                                                Text(
                                                    text = "${saved.messages.size} msgs · ${saved.subtitle}",
                                                    style = MaterialTheme.typography.labelSmall,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis
                                                )
                                            }
                                            IconButton(
                                                onClick = { studentViewModel.deleteSavedCompanionSession(saved.id) },
                                                modifier = Modifier.size(28.dp)
                                            ) {
                                                Icon(
                                                    imageVector = Icons.Outlined.Close,
                                                    contentDescription = "Delete chat",
                                                    modifier = Modifier.size(16.dp)
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        if (showContextPanel) {
                            HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.6f))
                            EducationLevelSelectorBlock(
                                selectedLevel = session.educationLevel,
                                customLevel = session.customEducationLevel,
                                customLevelError = null,
                                accentTone = StudentAccentTone.EMERALD,
                                onSelectLevel = { studentViewModel.updateCompanionEducationLevel(it) },
                                onCustomLevelChange = { studentViewModel.updateCompanionCustomEducationLevel(it) }
                            )
                            EducationBoardSelectorBlock(
                                selectedBoard = session.educationBoard,
                                customBoard = session.customEducationBoard,
                                customBoardError = null,
                                accentTone = StudentAccentTone.EMERALD,
                                onSelectBoard = { studentViewModel.updateCompanionEducationBoard(it) },
                                onCustomBoardChange = { studentViewModel.updateCompanionCustomEducationBoard(it) }
                            )
                            OutlinedTextField(
                                value = session.subject,
                                onValueChange = { studentViewModel.updateCompanionSubject(it) },
                                modifier = Modifier.fillMaxWidth(),
                                label = { Text("Subject Focus") },
                                placeholder = { Text("e.g., Mathematics, Physics, History") },
                                singleLine = true,
                                shape = RoundedCornerShape(12.dp)
                            )
                            StudentOptionChipGroup(
                                label = "Language",
                                options = LearningLanguageOption.entries,
                                selectedOption = session.language,
                                optionLabel = { it.displayLabel },
                                accentTone = StudentAccentTone.EMERALD,
                                onSelectOption = { studentViewModel.updateCompanionLanguage(it) }
                            )
                            StudentOptionChipGroup(
                                label = "Study Mode",
                                options = CompanionStudyMode.entries,
                                selectedOption = session.mode,
                                optionLabel = { it.displayLabel },
                                accentTone = StudentAccentTone.EMERALD,
                                onSelectOption = { studentViewModel.updateCompanionMode(it) }
                            )
                        }
                    }
                }

                if (!isDeviceOnline) {
                    Spacer(modifier = Modifier.height(8.dp))
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = MaterialTheme.colorScheme.errorContainer,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(
                            text = "You are offline. Reconnect to ask new questions. Saved sessions remain readable offline.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onErrorContainer,
                            modifier = Modifier.padding(10.dp)
                        )
                    }
                }

                if (!session.errorMessage.isNullOrBlank()) {
                    Spacer(modifier = Modifier.height(8.dp))
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = MaterialTheme.colorScheme.errorContainer,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                text = session.errorMessage,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onErrorContainer,
                                modifier = Modifier.weight(1f)
                            )
                            TextButton(onClick = { studentViewModel.retryLastCompanionMessage() }) {
                                Icon(
                                    imageVector = Icons.Outlined.Refresh,
                                    contentDescription = null,
                                    modifier = Modifier.size(15.dp)
                                )
                                Spacer(modifier = Modifier.width(4.dp))
                                Text("Retry", fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }

                // Quick starter prompts when conversation is empty
                if (session.messages.isEmpty()) {
                    Spacer(modifier = Modifier.height(10.dp))
                    Text(
                        text = "Try asking:",
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    val starters = listOf(
                        "Explain quadratic equations step by step with 2 examples",
                        "What is the difference between mitosis and meiosis?",
                        "Give me 3 quick practice doubts on Newton's laws of motion"
                    )
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        starters.forEach { starter ->
                            FilterChip(
                                selected = false,
                                onClick = {
                                    if (isDeviceOnline) {
                                        studentViewModel.sendCompanionMessage(starter)
                                        showContextPanel = false
                                    }
                                },
                                label = { Text(starter, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                                colors = FilterChipDefaults.filterChipColors()
                            )
                        }
                    }
                }
            }

            items(session.messages, key = { it.id }) { msg ->
                val bubbleBg = if (msg.isUser) emerald.accent else MaterialTheme.colorScheme.surface
                val bubbleFg = if (msg.isUser) emerald.onAccent else MaterialTheme.colorScheme.onSurface
                val dir = if (isUrdu && !msg.isUser) LayoutDirection.Rtl else LayoutDirection.Ltr

                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = bubbleBg,
                    border = if (msg.isUser) null else BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Text(
                            text = if (msg.isUser) "You" else "AI Study Companion",
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                            color = if (msg.isUser) emerald.onAccent.copy(alpha = 0.85f) else emerald.accent
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        CompositionLocalProvider(LocalLayoutDirection provides dir) {
                            if (msg.isUser) {
                                Text(
                                    text = msg.content,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = bubbleFg
                                )
                            } else {
                                MarkdownMessageText(
                                    markdown = msg.content,
                                    textColor = bubbleFg,
                                    isUserBubble = false,
                                    isStreaming = false,
                                    modifier = Modifier.fillMaxWidth()
                                )
                            }
                        }
                    }
                }
            }

            if (session.isGenerating) {
                item(key = "streaming_assistant") {
                    val dir = if (isUrdu) LayoutDirection.Rtl else LayoutDirection.Ltr
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, emerald.border),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(14.dp)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                CircularProgressIndicator(
                                    color = emerald.accent,
                                    strokeWidth = 2.dp,
                                    modifier = Modifier.size(14.dp)
                                )
                                Text(
                                    text = "AI Study Companion is thinking...",
                                    style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                                    color = emerald.accent
                                )
                            }
                            if (session.streamingAssistantText.isNotBlank()) {
                                Spacer(modifier = Modifier.height(6.dp))
                                CompositionLocalProvider(LocalLayoutDirection provides dir) {
                                    MarkdownMessageText(
                                        markdown = session.streamingAssistantText,
                                        textColor = MaterialTheme.colorScheme.onSurface,
                                        isUserBubble = false,
                                        isStreaming = true,
                                        modifier = Modifier.fillMaxWidth()
                                    )
                                }
                            }
                        }
                    }
                }
            }

            item(key = "bottom_spacer") {
                Spacer(modifier = Modifier.height(14.dp))
            }
        }
    }
}
