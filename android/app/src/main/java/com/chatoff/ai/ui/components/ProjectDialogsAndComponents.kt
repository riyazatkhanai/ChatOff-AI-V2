package com.chatoff.ai.ui.components

import androidx.annotation.DrawableRes
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.chatoff.ai.R
import com.chatoff.ai.domain.model.Conversation
import com.chatoff.ai.domain.model.Project
import com.chatoff.ai.domain.model.ProjectColorOption
import com.chatoff.ai.domain.model.ProjectIconOption
import com.chatoff.ai.export.AnswerTopicSection
import com.chatoff.ai.export.DocPageSize
import com.chatoff.ai.export.ExportFormat
import com.chatoff.ai.export.ExportScope
import com.chatoff.ai.export.ExportedDocumentResult
import com.chatoff.ai.ui.viewmodel.ExportUiState

@DrawableRes
fun projectIconRes(iconKey: String?): Int = when (ProjectIconOption.fromKey(iconKey)) {
    ProjectIconOption.FOLDER -> R.drawable.ic_folder
    ProjectIconOption.BOOK -> R.drawable.ic_general_knowledge
    ProjectIconOption.MATH -> R.drawable.ic_math
    ProjectIconOption.SCIENCE -> R.drawable.ic_science
    ProjectIconOption.LANGUAGE -> R.drawable.ic_grammar
    ProjectIconOption.COMPUTER -> R.drawable.ic_computer
    ProjectIconOption.IDEA -> R.drawable.ic_sparkles
    ProjectIconOption.STAR -> R.drawable.ic_start_chat
}

fun projectAccentColor(colorKey: String?): Color =
    Color(ProjectColorOption.fromKey(colorKey).hexArgb)

/**
 * Mandatory three-dot menu for every conversation across Sidebar, Chats, History, and Project Workspace.
 */
@Composable
fun ConversationThreeDotMenu(
    conversation: Conversation,
    onMoveToProject: () -> Unit,
    onRemoveFromProject: () -> Unit,
    onRename: () -> Unit,
    onDelete: () -> Unit
) {
    var expanded by remember { mutableStateOf(false) }

    Box {
        IconButton(
            onClick = { expanded = true },
            modifier = Modifier.size(36.dp)
        ) {
            Icon(
                imageVector = Icons.Outlined.MoreVert,
                contentDescription = "Conversation options",
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(20.dp)
            )
        }
        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false }
        ) {
            DropdownMenuItem(
                text = { Text("Move to Project") },
                leadingIcon = {
                    Icon(
                        painter = painterResource(R.drawable.ic_folder),
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                },
                onClick = {
                    expanded = false
                    onMoveToProject()
                }
            )
            if (conversation.projectId != null) {
                DropdownMenuItem(
                    text = { Text("Remove from Project") },
                    leadingIcon = {
                        Icon(
                            imageVector = Icons.Outlined.Close,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp)
                        )
                    },
                    onClick = {
                        expanded = false
                        onRemoveFromProject()
                    }
                )
            }
            DropdownMenuItem(
                text = { Text("Rename Chat") },
                leadingIcon = {
                    Icon(
                        imageVector = Icons.Outlined.Edit,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                },
                onClick = {
                    expanded = false
                    onRename()
                }
            )
            HorizontalDivider()
            DropdownMenuItem(
                text = { Text("Delete Chat", color = MaterialTheme.colorScheme.error) },
                leadingIcon = {
                    Icon(
                        imageVector = Icons.Outlined.Delete,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.error,
                        modifier = Modifier.size(18.dp)
                    )
                },
                onClick = {
                    expanded = false
                    onDelete()
                }
            )
        }
    }
}

@Composable
fun ProjectEditorDialog(
    existingProject: Project? = null,
    onDismiss: () -> Unit,
    onSave: (name: String, description: String, instructions: String, iconKey: String, colorKey: String) -> Unit
) {
    var name by remember(existingProject?.id) { mutableStateOf(existingProject?.name.orEmpty()) }
    var description by remember(existingProject?.id) { mutableStateOf(existingProject?.description.orEmpty()) }
    var instructions by remember(existingProject?.id) { mutableStateOf(existingProject?.instructions.orEmpty()) }
    var iconKey by remember(existingProject?.id) {
        mutableStateOf(existingProject?.iconKey ?: ProjectIconOption.FOLDER.key)
    }
    var colorKey by remember(existingProject?.id) {
        mutableStateOf(existingProject?.colorKey ?: ProjectColorOption.EMERALD.key)
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(if (existingProject == null) "Create Project" else "Edit Project")
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Project name") },
                    placeholder = { Text("e.g., Grade 10 Physics Exam Prep") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = description,
                    onValueChange = { description = it },
                    label = { Text("Description (optional)") },
                    placeholder = { Text("Short goal or syllabus focus") },
                    maxLines = 2,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = instructions,
                    onValueChange = { instructions = it },
                    label = { Text("Project Instructions (optional)") },
                    placeholder = { Text("e.g., Always explain in simple English with solved numericals and exam tips.") },
                    minLines = 3,
                    maxLines = 5,
                    modifier = Modifier.fillMaxWidth()
                )

                Text(
                    text = "Icon",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    val accent = projectAccentColor(colorKey)
                    ProjectIconOption.entries.forEach { opt ->
                        val selected = opt.key == iconKey
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = if (selected) accent.copy(alpha = 0.16f) else MaterialTheme.colorScheme.surface,
                            border = BorderStroke(
                                width = if (selected) 2.dp else 1.dp,
                                color = if (selected) accent else MaterialTheme.colorScheme.outline
                            ),
                            modifier = Modifier
                                .size(40.dp)
                                .clickable { iconKey = opt.key }
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    painter = painterResource(projectIconRes(opt.key)),
                                    contentDescription = opt.label,
                                    tint = if (selected) accent else MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                        }
                    }
                }

                Text(
                    text = "Accent Color",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    ProjectColorOption.entries.forEach { opt ->
                        val swatch = Color(opt.hexArgb)
                        val selected = opt.key == colorKey
                        Box(
                            modifier = Modifier
                                .size(30.dp)
                                .clip(CircleShape)
                                .background(swatch)
                                .clickable { colorKey = opt.key },
                            contentAlignment = Alignment.Center
                        ) {
                            if (selected) {
                                Icon(
                                    imageVector = Icons.Outlined.Check,
                                    contentDescription = opt.label,
                                    tint = Color.White,
                                    modifier = Modifier.size(16.dp)
                                )
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    if (name.isNotBlank()) {
                        onSave(name.trim(), description.trim(), instructions.trim(), iconKey, colorKey)
                    }
                },
                enabled = name.isNotBlank()
            ) {
                Text(if (existingProject == null) "Create" else "Save")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

@Composable
fun MoveConversationToProjectDialog(
    conversation: Conversation,
    projects: List<Project>,
    onDismiss: () -> Unit,
    onSelectProject: (String?) -> Unit,
    onRequestCreateProject: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Move to Project") },
        text = {
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text(
                    text = "Choose a workspace for \"${conversation.title}\":",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )

                if (projects.isEmpty()) {
                    Text(
                        text = "No projects yet. Create your first project workspace to organize related chats and study files.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(vertical = 8.dp)
                    )
                } else {
                    LazyColumn(
                        modifier = Modifier.heightIn(max = 260.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        if (conversation.projectId != null) {
                            item(key = "remove_project") {
                                Surface(
                                    shape = RoundedCornerShape(12.dp),
                                    color = MaterialTheme.colorScheme.background,
                                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable {
                                            onSelectProject(null)
                                            onDismiss()
                                        }
                                ) {
                                    Row(
                                        modifier = Modifier.padding(12.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Icon(
                                            imageVector = Icons.Outlined.Close,
                                            contentDescription = null,
                                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                            modifier = Modifier.size(18.dp)
                                        )
                                        Spacer(modifier = Modifier.width(10.dp))
                                        Text(
                                            text = "Remove from Project (General Chats)",
                                            style = MaterialTheme.typography.bodyMedium
                                        )
                                    }
                                }
                            }
                        }

                        items(projects, key = { it.id }) { project ->
                            val isCurrent = conversation.projectId == project.id
                            val accent = projectAccentColor(project.colorKey)
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = if (isCurrent) accent.copy(alpha = 0.14f) else MaterialTheme.colorScheme.surface,
                                border = BorderStroke(
                                    width = if (isCurrent) 1.5.dp else 1.dp,
                                    color = if (isCurrent) accent else MaterialTheme.colorScheme.outline
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        onSelectProject(project.id)
                                        onDismiss()
                                    }
                            ) {
                                Row(
                                    modifier = Modifier.padding(12.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(32.dp)
                                            .background(accent.copy(alpha = 0.16f), RoundedCornerShape(8.dp)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(
                                            painter = painterResource(projectIconRes(project.iconKey)),
                                            contentDescription = null,
                                            tint = accent,
                                            modifier = Modifier.size(18.dp)
                                        )
                                    }
                                    Spacer(modifier = Modifier.width(10.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = project.name,
                                            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Text(
                                            text = "${project.conversationCount} chats · ${project.fileCount} files",
                                            style = MaterialTheme.typography.labelMedium,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    if (isCurrent) {
                                        Icon(
                                            imageVector = Icons.Outlined.Check,
                                            contentDescription = "Current project",
                                            tint = accent,
                                            modifier = Modifier.size(18.dp)
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                Spacer(modifier = Modifier.height(4.dp))
                OutlinedButton(
                    onClick = {
                        onDismiss()
                        onRequestCreateProject()
                    },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Create New Project")
                }
            }
        },
        confirmButton = {},
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Close") }
        }
    )
}

@Composable
fun DeleteProjectDialog(
    project: Project,
    onDismiss: () -> Unit,
    onConfirmDelete: (deleteConversations: Boolean) -> Unit
) {
    var alsoDeleteChats by remember { mutableStateOf(false) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Delete Project?") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "Delete \"${project.name}\" and its uploaded project reference files? By default, all conversations inside this project are safely preserved in your general chat history."
                )
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { alsoDeleteChats = !alsoDeleteChats }
                ) {
                    Checkbox(
                        checked = alsoDeleteChats,
                        onCheckedChange = { alsoDeleteChats = it }
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = "Also permanently delete conversations inside this project",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.error
                    )
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = {
                    onConfirmDelete(alsoDeleteChats)
                    onDismiss()
                }
            ) {
                Text("Delete Project", color = MaterialTheme.colorScheme.error)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DocumentExportSheet(
    initialTitle: String,
    subtitle: String,
    markdownContent: String,
    scope: ExportScope = ExportScope.SINGLE_ANSWER,
    topics: List<AnswerTopicSection> = emptyList(),
    exportUiState: ExportUiState,
    onExport: (title: String, markdown: String, format: ExportFormat, pageSize: DocPageSize, scope: ExportScope) -> Unit,
    onSharePdfNow: (title: String, markdown: String, pageSize: DocPageSize, scope: ExportScope) -> Unit = { _, _, _, _ -> },
    onShare: (ExportedDocumentResult) -> Unit,
    onRegenerate: (title: String) -> Unit,
    onDismiss: () -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var selectedTopicId by remember(markdownContent) { mutableStateOf<String?>(null) }
    val selectedTopic = remember(selectedTopicId, topics) {
        selectedTopicId?.let { id -> topics.firstOrNull { it.id == id } }
    }
    val effectiveScope = if (selectedTopic != null) ExportScope.SELECTED_TOPIC else scope
    val effectiveMarkdown = selectedTopic?.markdown ?: markdownContent
    var title by remember(initialTitle, selectedTopicId) {
        mutableStateOf(
            selectedTopic?.heading?.takeIf { it.isNotBlank() }
                ?: initialTitle.ifBlank { "Study Notes" }
        )
    }
    var pageSize by remember { mutableStateOf(DocPageSize.A4) }
    var showPreview by remember { mutableStateOf(false) }

    val sheetHeading = when (effectiveScope) {
        ExportScope.SINGLE_ANSWER -> "Export Answer"
        ExportScope.SELECTED_TOPIC -> "Export Selected Topic"
        ExportScope.SELECTED_ANSWERS -> "Export Selected Answers"
        ExportScope.FULL_CONVERSATION -> "Export Full Conversation"
    }
    val scopeNoticeText = when (effectiveScope) {
        ExportScope.SINGLE_ANSWER -> "Exporting this assistant answer only. User questions and other chat messages are excluded."
        ExportScope.SELECTED_TOPIC -> "Exporting only the selected educational topic section. User questions are excluded."
        ExportScope.SELECTED_ANSWERS -> "Exporting your selected assistant answers only. User questions are excluded."
        ExportScope.FULL_CONVERSATION -> "Full conversation transcript selected. This export includes both student questions and AI answers."
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .navigationBarsPadding()
                .imePadding()
                .padding(horizontal = 16.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(
                text = sheetHeading,
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onSurface
            )

            // Explicit scope banner so user always knows whether questions are excluded or included
            val isFullConv = effectiveScope == ExportScope.FULL_CONVERSATION
            Surface(
                shape = RoundedCornerShape(10.dp),
                color = if (isFullConv) {
                    MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.7f)
                } else {
                    MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f)
                },
                border = BorderStroke(
                    1.dp,
                    if (isFullConv) MaterialTheme.colorScheme.outline else MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)
                ),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                    Text(
                        text = effectiveScope.badgeLabel,
                        style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                        color = if (isFullConv) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.primary
                    )
                    Text(
                        text = scopeNoticeText,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            if (scope == ExportScope.SINGLE_ANSWER && topics.size >= 2) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        text = "Choose content to export:",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        FilterChip(
                            selected = selectedTopicId == null,
                            onClick = { selectedTopicId = null },
                            label = { Text("Entire Answer") }
                        )
                        topics.forEach { topic ->
                            FilterChip(
                                selected = selectedTopicId == topic.id,
                                onClick = { selectedTopicId = topic.id },
                                label = {
                                    Text(
                                        text = topic.heading,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            )
                        }
                    }
                }
            }

            OutlinedTextField(
                value = title,
                onValueChange = { title = it },
                label = { Text("Document title") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text(
                    text = "Page size:",
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                FilterChip(
                    selected = pageSize == DocPageSize.A4,
                    onClick = { pageSize = DocPageSize.A4 },
                    label = { Text("A4") }
                )
                FilterChip(
                    selected = pageSize == DocPageSize.LETTER,
                    onClick = { pageSize = DocPageSize.LETTER },
                    label = { Text("US Letter") }
                )
                Spacer(modifier = Modifier.weight(1f))
                TextButton(onClick = { showPreview = !showPreview }) {
                    Text(if (showPreview) "Hide Preview" else "Preview")
                }
            }

            if (showPreview) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = MaterialTheme.colorScheme.background,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 260.dp)
                ) {
                    Column(
                        modifier = Modifier
                            .verticalScroll(rememberScrollState())
                            .padding(14.dp)
                    ) {
                        Text(
                            text = title.ifBlank { "Study Notes" },
                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                            color = MaterialTheme.colorScheme.primary
                        )
                        if (subtitle.isNotBlank() && selectedTopic == null) {
                            Text(
                                text = subtitle,
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        HorizontalDivider()
                        Spacer(modifier = Modifier.height(8.dp))
                        MarkdownMessageText(
                            markdown = effectiveMarkdown,
                            textColor = MaterialTheme.colorScheme.onSurface,
                            isUserBubble = false
                        )
                    }
                }
            }

            if (exportUiState.isExporting) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.padding(vertical = 4.dp)
                ) {
                    CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
                    Text(
                        text = "Building & validating document...",
                        style = MaterialTheme.typography.bodyMedium
                    )
                }
            }

            exportUiState.statusMessage?.let { status ->
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = status,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.padding(12.dp)
                    )
                }
            }

            exportUiState.errorMessage?.let { err ->
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.5f),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = err,
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.padding(12.dp)
                    )
                }
            }

            exportUiState.lastResult?.let { result ->
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.65f),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(12.dp)) {
                        Text(
                            text = "Ready (${result.format.label}): ${result.fileName}",
                            style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                            color = MaterialTheme.colorScheme.onSurface
                        )
                        Text(
                            text = result.savedDisplayLocation,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        Button(
                            onClick = { onShare(result) },
                            shape = RoundedCornerShape(10.dp)
                        ) {
                            Icon(Icons.Outlined.Share, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Share / Open File")
                        }
                    }
                }
            }

            val cleanTitle = title.trim().ifBlank { "Study Notes" }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Button(
                    onClick = {
                        onExport(cleanTitle, effectiveMarkdown, ExportFormat.DOCX, pageSize, effectiveScope)
                    },
                    enabled = !exportUiState.isExporting,
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Icon(
                        painter = painterResource(R.drawable.ic_download),
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Download Word")
                }
                Button(
                    onClick = {
                        onExport(cleanTitle, effectiveMarkdown, ExportFormat.PDF, pageSize, effectiveScope)
                    },
                    enabled = !exportUiState.isExporting,
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Icon(
                        painter = painterResource(R.drawable.ic_document),
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Download PDF")
                }
            }

            OutlinedButton(
                onClick = {
                    onSharePdfNow(cleanTitle, effectiveMarkdown, pageSize, effectiveScope)
                },
                enabled = !exportUiState.isExporting,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(12.dp)
            ) {
                Icon(Icons.Outlined.Share, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    if (effectiveScope == ExportScope.FULL_CONVERSATION) {
                        "Share Full Conversation as PDF"
                    } else {
                        "Share Answer as PDF"
                    }
                )
            }

            if (effectiveScope != ExportScope.FULL_CONVERSATION) {
                TextButton(
                    onClick = {
                        onRegenerate(cleanTitle)
                        onDismiss()
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Outlined.Refresh, contentDescription = null, modifier = Modifier.size(17.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Regenerate as Structured Document")
                }
            }
        }
    }
}
