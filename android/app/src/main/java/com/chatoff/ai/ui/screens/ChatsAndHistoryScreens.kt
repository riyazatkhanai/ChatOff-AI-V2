package com.chatoff.ai.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Menu
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.chatoff.ai.R
import com.chatoff.ai.domain.model.Conversation
import com.chatoff.ai.domain.model.Project
import com.chatoff.ai.ui.components.ConversationThreeDotMenu
import com.chatoff.ai.ui.components.MoveConversationToProjectDialog
import com.chatoff.ai.ui.components.ProjectEditorDialog
import com.chatoff.ai.ui.components.projectAccentColor
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private enum class HistoryScopeFilter(val label: String) {
    ALL("All Chats"),
    GENERAL("General History")
}

/**
 * Single consolidated History screen (replaces the previous duplicate Chats + History tabs).
 * Preserves every existing conversation, supports full-text search, All vs. General History
 * filtering, and the mandatory three-dot menu (Move to Project, Remove from Project, Rename, Delete).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HistoryScreen(
    modifier: Modifier = Modifier,
    conversations: List<Conversation>,
    projects: List<Project> = emptyList(),
    searchQuery: String,
    onSearchChange: (String) -> Unit,
    onOpenDrawer: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenConversation: (String) -> Unit,
    onStartNewFromHome: (() -> Unit)? = null,
    onMoveConversationToProject: (String, String?) -> Unit = { _, _ -> },
    onCreateProject: (name: String, description: String, instructions: String, iconKey: String, colorKey: String) -> Unit = { _, _, _, _, _ -> },
    onRenameConversation: (String, String) -> Unit,
    onDeleteConversation: (String) -> Unit
) {
    var scopeFilter by remember { mutableStateOf(HistoryScopeFilter.ALL) }
    var moving by remember { mutableStateOf<Conversation?>(null) }
    var showCreateProject by remember { mutableStateOf(false) }
    var renaming by remember { mutableStateOf<Conversation?>(null) }
    var renameText by remember { mutableStateOf("") }
    var deleting by remember { mutableStateOf<Conversation?>(null) }

    val projectById = remember(projects) { projects.associateBy { it.id } }
    val filteredConversations = remember(conversations, scopeFilter) {
        when (scopeFilter) {
            HistoryScopeFilter.ALL -> conversations
            HistoryScopeFilter.GENERAL -> conversations.filter { it.projectId == null }
        }
    }

    Column(modifier = modifier.fillMaxSize()) {
        TopAppBar(
            expandedHeight = 56.dp,
            colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.surface),
            navigationIcon = {
                IconButton(onClick = onOpenDrawer) {
                    Icon(Icons.Outlined.Menu, contentDescription = "Open sidebar")
                }
            },
            title = { Text("History", style = MaterialTheme.typography.titleLarge) },
            actions = {
                IconButton(onClick = onOpenSettings) {
                    Icon(Icons.Outlined.Settings, contentDescription = "Settings")
                }
            }
        )
        HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)

        OutlinedTextField(
            value = searchQuery,
            onValueChange = onSearchChange,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 8.dp),
            singleLine = true,
            placeholder = { Text("Search saved conversations & messages") },
            leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null) },
            shape = RoundedCornerShape(16.dp)
        )

        if (projects.isNotEmpty() || conversations.any { it.projectId != null }) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 2.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                HistoryScopeFilter.entries.forEach { filter ->
                    FilterChip(
                        selected = scopeFilter == filter,
                        onClick = { scopeFilter = filter },
                        label = { Text(filter.label) }
                    )
                }
            }
        }

        if (filteredConversations.isEmpty()) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(24.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text(
                    text = when {
                        searchQuery.isNotBlank() -> "No results for \"$searchQuery\"."
                        scopeFilter == HistoryScopeFilter.GENERAL && conversations.isNotEmpty() ->
                            "All your conversations are currently organized inside Projects."
                        else -> "No conversations saved on this device yet."
                    },
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                if (onStartNewFromHome != null && conversations.isEmpty()) {
                    Spacer(modifier = Modifier.height(16.dp))
                    Button(onClick = onStartNewFromHome, shape = RoundedCornerShape(14.dp)) {
                        Text("Go to Home")
                    }
                }
            }
        } else {
            LazyColumn(
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.fillMaxSize()
            ) {
                items(filteredConversations, key = { it.id }) { conv ->
                    val dateStr = remember(conv.updatedAt) {
                        SimpleDateFormat("MMM d, h:mm a", Locale.getDefault()).format(Date(conv.updatedAt))
                    }
                    val linkedProject = conv.projectId?.let { projectById[it] }
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { onOpenConversation(conv.id) }
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(start = 14.dp, end = 6.dp, top = 12.dp, bottom = 12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(40.dp)
                                    .background(
                                        color = MaterialTheme.colorScheme.primaryContainer,
                                        shape = RoundedCornerShape(12.dp)
                                    ),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    painter = painterResource(subjectIconRes(conv.subject)),
                                    contentDescription = null,
                                    tint = MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                            Spacer(modifier = Modifier.width(12.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = conv.title,
                                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Spacer(modifier = Modifier.height(2.dp))
                                Text(
                                    text = "${conv.subject.displayName} · $dateStr",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.primary
                                )
                                if (linkedProject != null) {
                                    Spacer(modifier = Modifier.height(3.dp))
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Icon(
                                            painter = painterResource(R.drawable.ic_folder),
                                            contentDescription = null,
                                            tint = projectAccentColor(linkedProject.colorKey),
                                            modifier = Modifier.size(13.dp)
                                        )
                                        Spacer(modifier = Modifier.width(4.dp))
                                        Text(
                                            text = linkedProject.name,
                                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Medium),
                                            color = projectAccentColor(linkedProject.colorKey),
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }
                                if (conv.lastMessagePreview.isNotBlank()) {
                                    Spacer(modifier = Modifier.height(4.dp))
                                    Text(
                                        text = conv.lastMessagePreview,
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                            ConversationThreeDotMenu(
                                conversation = conv,
                                onMoveToProject = { moving = conv },
                                onRemoveFromProject = { onMoveConversationToProject(conv.id, null) },
                                onRename = {
                                    renaming = conv
                                    renameText = conv.title
                                },
                                onDelete = { deleting = conv }
                            )
                        }
                    }
                }
            }
        }
    }

    if (showCreateProject) {
        ProjectEditorDialog(
            existingProject = null,
            onDismiss = { showCreateProject = false },
            onSave = { name, desc, instr, icon, color ->
                onCreateProject(name, desc, instr, icon, color)
                showCreateProject = false
            }
        )
    }

    moving?.let { target ->
        MoveConversationToProjectDialog(
            conversation = target,
            projects = projects,
            onDismiss = { moving = null },
            onSelectProject = { projectId -> onMoveConversationToProject(target.id, projectId) },
            onRequestCreateProject = { showCreateProject = true }
        )
    }

    renaming?.let { target ->
        AlertDialog(
            onDismissRequest = { renaming = null },
            title = { Text("Rename Conversation") },
            text = {
                OutlinedTextField(
                    value = renameText,
                    onValueChange = { renameText = it },
                    singleLine = true
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        onRenameConversation(target.id, renameText)
                        renaming = null
                    }
                ) { Text("Save") }
            },
            dismissButton = {
                TextButton(onClick = { renaming = null }) { Text("Cancel") }
            }
        )
    }

    deleting?.let { target ->
        AlertDialog(
            onDismissRequest = { deleting = null },
            title = { Text("Delete Conversation?") },
            text = { Text("Permanently delete \"${target.title}\" from device storage?") },
            confirmButton = {
                TextButton(
                    onClick = {
                        onDeleteConversation(target.id)
                        deleting = null
                    }
                ) { Text("Delete", color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = {
                TextButton(onClick = { deleting = null }) { Text("Cancel") }
            }
        )
    }
}
