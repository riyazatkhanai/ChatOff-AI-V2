package com.chatoff.ai.ui.screens

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.runtime.LaunchedEffect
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
import com.chatoff.ai.domain.model.AttachmentType
import com.chatoff.ai.domain.model.ChatAttachment
import com.chatoff.ai.domain.model.Conversation
import com.chatoff.ai.domain.model.Project
import com.chatoff.ai.domain.model.Subject
import com.chatoff.ai.ui.components.ConversationThreeDotMenu
import com.chatoff.ai.ui.components.DeleteProjectDialog
import com.chatoff.ai.ui.components.MoveConversationToProjectDialog
import com.chatoff.ai.ui.components.ProjectEditorDialog
import com.chatoff.ai.ui.components.projectAccentColor
import com.chatoff.ai.ui.components.projectIconRes
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val SUPPORTED_PROJECT_FILE_MIMES = arrayOf(
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProjectWorkspaceScreen(
    project: Project,
    allProjects: List<Project>,
    conversations: List<Conversation>,
    projectFiles: List<ChatAttachment>,
    isUploadingFile: Boolean,
    fileStatusMessage: String?,
    onClearFileStatus: () -> Unit,
    onBack: () -> Unit,
    onUpdateProject: (name: String, description: String, instructions: String, iconKey: String, colorKey: String) -> Unit,
    onDeleteProject: (deleteConversations: Boolean) -> Unit,
    onUploadFiles: (List<Uri>) -> Unit,
    onDeleteProjectFile: (ChatAttachment) -> Unit,
    onStartNewChatInProject: (Subject) -> Unit,
    onOpenConversation: (String) -> Unit,
    onMoveConversationToProject: (String, String?) -> Unit,
    onRenameConversation: (String, String) -> Unit,
    onDeleteConversation: (String) -> Unit,
    onCreateProject: (name: String, description: String, instructions: String, iconKey: String, colorKey: String) -> Unit
) {
    val snackbarHostState = remember { SnackbarHostState() }
    val accentColor = projectAccentColor(project.colorKey)

    var showEditProjectDialog by remember { mutableStateOf(false) }
    var showDeleteProjectDialog by remember { mutableStateOf(false) }
    var showCreateOtherProjectDialog by remember { mutableStateOf(false) }
    var showSubjectPickerDialog by remember { mutableStateOf(false) }
    var movingTarget by remember { mutableStateOf<Conversation?>(null) }
    var renamingTarget by remember { mutableStateOf<Conversation?>(null) }
    var renameDraft by remember { mutableStateOf("") }
    var deletingTarget by remember { mutableStateOf<Conversation?>(null) }

    val filePickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenMultipleDocuments()
    ) { uris ->
        if (uris.isNotEmpty()) {
            onUploadFiles(uris)
        }
    }

    LaunchedEffect(fileStatusMessage) {
        if (!fileStatusMessage.isNullOrBlank()) {
            snackbarHostState.showSnackbar(fileStatusMessage)
            onClearFileStatus()
        }
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snackbarHostState) },
        contentWindowInsets = WindowInsets.safeDrawing.only(
            WindowInsetsSides.Top + WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom
        ),
        topBar = {
            ProjectWorkspaceTopBar(
                project = project,
                accentColor = accentColor,
                conversationCount = conversations.size,
                fileCount = projectFiles.size,
                onBack = onBack,
                onEditProject = { showEditProjectDialog = true },
                onDeleteProject = { showDeleteProjectDialog = true }
            )
        }
    ) { innerPadding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            item(key = "overview") {
                ProjectOverviewSection(
                    description = project.description,
                    onStartNewChat = { onStartNewChatInProject(Subject.START_NEW_CHAT) },
                    onPickTeacher = { showSubjectPickerDialog = true }
                )
            }

            item(key = "instructions") {
                ProjectInstructionsSection(
                    instructions = project.instructions,
                    accentColor = accentColor,
                    onEditInstructions = { showEditProjectDialog = true }
                )
            }

            item(key = "files") {
                ProjectReferenceFilesSection(
                    projectFiles = projectFiles,
                    accentColor = accentColor,
                    isUploadingFile = isUploadingFile,
                    onUploadClick = { filePickerLauncher.launch(SUPPORTED_PROJECT_FILE_MIMES) },
                    onDeleteProjectFile = onDeleteProjectFile
                )
            }

            item(key = "chats_header") {
                Text(
                    text = "Project Chats (${conversations.size})",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = MaterialTheme.colorScheme.onSurface
                )
            }

            if (conversations.isEmpty()) {
                item(key = "chats_empty") {
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(
                            text = "No chats in this project yet. Tap \"New Project Chat\" above or move any existing conversation into this project from its three-dot menu.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(16.dp)
                        )
                    }
                }
            } else {
                items(conversations, key = { it.id }) { conv ->
                    ProjectConversationItemCard(
                        conversation = conv,
                        accentColor = accentColor,
                        onOpen = { onOpenConversation(conv.id) },
                        onMoveToProject = { movingTarget = conv },
                        onRemoveFromProject = { onMoveConversationToProject(conv.id, null) },
                        onRename = {
                            renamingTarget = conv
                            renameDraft = conv.title
                        },
                        onDelete = { deletingTarget = conv }
                    )
                }
            }
        }
    }

    ProjectWorkspaceDialogs(
        project = project,
        allProjects = allProjects,
        showEditProjectDialog = showEditProjectDialog,
        showDeleteProjectDialog = showDeleteProjectDialog,
        showCreateOtherProjectDialog = showCreateOtherProjectDialog,
        showSubjectPickerDialog = showSubjectPickerDialog,
        movingTarget = movingTarget,
        renamingTarget = renamingTarget,
        renameDraft = renameDraft,
        deletingTarget = deletingTarget,
        onDismissEditProject = { showEditProjectDialog = false },
        onSaveProject = { name, desc, instr, icon, color ->
            onUpdateProject(name, desc, instr, icon, color)
            showEditProjectDialog = false
        },
        onDismissDeleteProject = { showDeleteProjectDialog = false },
        onConfirmDeleteProject = { deleteConvs ->
            onDeleteProject(deleteConvs)
            onBack()
        },
        onDismissCreateOtherProject = { showCreateOtherProjectDialog = false },
        onConfirmCreateOtherProject = { name, desc, instr, icon, color ->
            onCreateProject(name, desc, instr, icon, color)
            showCreateOtherProjectDialog = false
        },
        onDismissSubjectPicker = { showSubjectPickerDialog = false },
        onSelectSubject = { subject ->
            showSubjectPickerDialog = false
            onStartNewChatInProject(subject)
        },
        onDismissMovingTarget = { movingTarget = null },
        onSelectProjectForMove = { convId, projectId -> onMoveConversationToProject(convId, projectId) },
        onRequestCreateOtherProject = { showCreateOtherProjectDialog = true },
        onRenameDraftChange = { renameDraft = it },
        onDismissRenamingTarget = { renamingTarget = null },
        onConfirmRename = { convId, newTitle ->
            onRenameConversation(convId, newTitle)
            renamingTarget = null
        },
        onDismissDeletingTarget = { deletingTarget = null },
        onConfirmDeleteConversation = { convId ->
            onDeleteConversation(convId)
            deletingTarget = null
        }
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ProjectWorkspaceTopBar(
    project: Project,
    accentColor: androidx.compose.ui.graphics.Color,
    conversationCount: Int,
    fileCount: Int,
    onBack: () -> Unit,
    onEditProject: () -> Unit,
    onDeleteProject: () -> Unit
) {
    Column {
        TopAppBar(
            expandedHeight = 56.dp,
            colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.surface),
            navigationIcon = {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Back")
                }
            },
            title = {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        modifier = Modifier
                            .size(36.dp)
                            .background(accentColor.copy(alpha = 0.16f), RoundedCornerShape(10.dp)),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            painter = painterResource(projectIconRes(project.iconKey)),
                            contentDescription = null,
                            tint = accentColor,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                    Spacer(modifier = Modifier.width(10.dp))
                    Column(modifier = Modifier.weight(1f, fill = false)) {
                        Text(
                            text = project.name,
                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = "Project Workspace · $conversationCount chats · $fileCount files",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            },
            actions = {
                IconButton(onClick = onEditProject) {
                    Icon(Icons.Outlined.Edit, contentDescription = "Edit project")
                }
                IconButton(onClick = onDeleteProject) {
                    Icon(
                        Icons.Outlined.Delete,
                        contentDescription = "Delete project",
                        tint = MaterialTheme.colorScheme.error
                    )
                }
            }
        )
        HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)
    }
}

@Composable
private fun ProjectOverviewSection(
    description: String,
    onStartNewChat: () -> Unit,
    onPickTeacher: () -> Unit
) {
    Surface(
        shape = RoundedCornerShape(18.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            if (description.isNotBlank()) {
                Text(
                    text = description,
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurface
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Button(
                    onClick = onStartNewChat,
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("New Project Chat")
                }
                OutlinedButton(
                    onClick = onPickTeacher,
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Text("Pick Teacher")
                }
            }
        }
    }
}

@Composable
private fun ProjectInstructionsSection(
    instructions: String,
    accentColor: androidx.compose.ui.graphics.Color,
    onEditInstructions: () -> Unit
) {
    Surface(
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = "Project Instructions",
                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                    color = accentColor
                )
                TextButton(onClick = onEditInstructions) {
                    Text(if (instructions.isBlank()) "Add" else "Edit")
                }
            }
            Text(
                text = instructions.ifBlank {
                    "No custom project instructions yet. Add rules like \"Explain at Grade 10 level with step-by-step solved numericals\" to automatically guide every chat inside this project."
                },
                style = MaterialTheme.typography.bodyMedium,
                color = if (instructions.isBlank()) {
                    MaterialTheme.colorScheme.onSurfaceVariant
                } else {
                    MaterialTheme.colorScheme.onSurface
                }
            )
        }
    }
}

@Composable
private fun ProjectReferenceFilesSection(
    projectFiles: List<ChatAttachment>,
    accentColor: androidx.compose.ui.graphics.Color,
    isUploadingFile: Boolean,
    onUploadClick: () -> Unit,
    onDeleteProjectFile: (ChatAttachment) -> Unit
) {
    Surface(
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Project Reference Files (${projectFiles.size})",
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    Text(
                        text = "PDFs, Word (.docx), and study images indexed for chats in this project",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                if (isUploadingFile) {
                    CircularProgressIndicator(modifier = Modifier.size(22.dp), strokeWidth = 2.dp)
                } else {
                    OutlinedButton(
                        onClick = onUploadClick,
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Icon(
                            painter = painterResource(R.drawable.ic_attach_file),
                            contentDescription = null,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Upload")
                    }
                }
            }

            if (projectFiles.isEmpty()) {
                Text(
                    text = "No reference files uploaded yet.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            } else {
                projectFiles.forEach { file ->
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = MaterialTheme.colorScheme.background,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                painter = painterResource(
                                    if (file.type == AttachmentType.IMAGE) R.drawable.ic_image else R.drawable.ic_document
                                ),
                                contentDescription = null,
                                tint = accentColor,
                                modifier = Modifier.size(20.dp)
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = file.fileName,
                                    style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                val sizeKb = (file.fileSizeBytes / 1024L).coerceAtLeast(1L)
                                val pageNote = if (file.pageCount > 0) " · ${file.pageCount}p" else ""
                                Text(
                                    text = "${file.type.displayLabel} · ${sizeKb} KB$pageNote",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            IconButton(
                                onClick = { onDeleteProjectFile(file) },
                                modifier = Modifier.size(32.dp)
                            ) {
                                Icon(
                                    Icons.Outlined.Delete,
                                    contentDescription = "Remove file",
                                    tint = MaterialTheme.colorScheme.error,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ProjectConversationItemCard(
    conversation: Conversation,
    accentColor: androidx.compose.ui.graphics.Color,
    onOpen: () -> Unit,
    onMoveToProject: () -> Unit,
    onRemoveFromProject: () -> Unit,
    onRename: () -> Unit,
    onDelete: () -> Unit
) {
    val dateStr = remember(conversation.updatedAt) {
        SimpleDateFormat("MMM d, h:mm a", Locale.getDefault()).format(Date(conversation.updatedAt))
    }
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onOpen)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .background(accentColor.copy(alpha = 0.14f), RoundedCornerShape(10.dp)),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    painter = painterResource(subjectIconRes(conversation.subject)),
                    contentDescription = null,
                    tint = accentColor,
                    modifier = Modifier.size(20.dp)
                )
            }
            Spacer(modifier = Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = conversation.title,
                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = "${conversation.subject.displayName} · $dateStr",
                    style = MaterialTheme.typography.labelMedium,
                    color = accentColor
                )
                if (conversation.lastMessagePreview.isNotBlank()) {
                    Text(
                        text = conversation.lastMessagePreview,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
            ConversationThreeDotMenu(
                conversation = conversation,
                onMoveToProject = onMoveToProject,
                onRemoveFromProject = onRemoveFromProject,
                onRename = onRename,
                onDelete = onDelete
            )
        }
    }
}

@Composable
private fun ProjectWorkspaceDialogs(
    project: Project,
    allProjects: List<Project>,
    showEditProjectDialog: Boolean,
    showDeleteProjectDialog: Boolean,
    showCreateOtherProjectDialog: Boolean,
    showSubjectPickerDialog: Boolean,
    movingTarget: Conversation?,
    renamingTarget: Conversation?,
    renameDraft: String,
    deletingTarget: Conversation?,
    onDismissEditProject: () -> Unit,
    onSaveProject: (name: String, description: String, instructions: String, iconKey: String, colorKey: String) -> Unit,
    onDismissDeleteProject: () -> Unit,
    onConfirmDeleteProject: (deleteConversations: Boolean) -> Unit,
    onDismissCreateOtherProject: () -> Unit,
    onConfirmCreateOtherProject: (name: String, description: String, instructions: String, iconKey: String, colorKey: String) -> Unit,
    onDismissSubjectPicker: () -> Unit,
    onSelectSubject: (Subject) -> Unit,
    onDismissMovingTarget: () -> Unit,
    onSelectProjectForMove: (conversationId: String, projectId: String?) -> Unit,
    onRequestCreateOtherProject: () -> Unit,
    onRenameDraftChange: (String) -> Unit,
    onDismissRenamingTarget: () -> Unit,
    onConfirmRename: (conversationId: String, newTitle: String) -> Unit,
    onDismissDeletingTarget: () -> Unit,
    onConfirmDeleteConversation: (conversationId: String) -> Unit
) {
    if (showEditProjectDialog) {
        ProjectEditorDialog(
            existingProject = project,
            onDismiss = onDismissEditProject,
            onSave = onSaveProject
        )
    }

    if (showDeleteProjectDialog) {
        DeleteProjectDialog(
            project = project,
            onDismiss = onDismissDeleteProject,
            onConfirmDelete = onConfirmDeleteProject
        )
    }

    if (showCreateOtherProjectDialog) {
        ProjectEditorDialog(
            existingProject = null,
            onDismiss = onDismissCreateOtherProject,
            onSave = onConfirmCreateOtherProject
        )
    }

    if (showSubjectPickerDialog) {
        AlertDialog(
            onDismissRequest = onDismissSubjectPicker,
            title = { Text("Start Chat in ${project.name}") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Subject.entries.forEach { subject ->
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = MaterialTheme.colorScheme.background,
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { onSelectSubject(subject) }
                        ) {
                            Row(
                                modifier = Modifier.padding(10.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(
                                    painter = painterResource(subjectIconRes(subject)),
                                    contentDescription = null,
                                    tint = MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.size(18.dp)
                                )
                                Spacer(modifier = Modifier.width(10.dp))
                                Text(
                                    text = subject.displayName,
                                    style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium)
                                )
                            }
                        }
                    }
                }
            },
            confirmButton = {},
            dismissButton = {
                TextButton(onClick = onDismissSubjectPicker) { Text("Cancel") }
            }
        )
    }

    movingTarget?.let { target ->
        MoveConversationToProjectDialog(
            conversation = target,
            projects = allProjects,
            onDismiss = onDismissMovingTarget,
            onSelectProject = { projectId -> onSelectProjectForMove(target.id, projectId) },
            onRequestCreateProject = onRequestCreateOtherProject
        )
    }

    renamingTarget?.let { target ->
        AlertDialog(
            onDismissRequest = onDismissRenamingTarget,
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
                TextButton(onClick = { onConfirmRename(target.id, renameDraft) }) { Text("Save") }
            },
            dismissButton = {
                TextButton(onClick = onDismissRenamingTarget) { Text("Cancel") }
            }
        )
    }

    deletingTarget?.let { target ->
        AlertDialog(
            onDismissRequest = onDismissDeletingTarget,
            title = { Text("Delete Conversation?") },
            text = { Text("Permanently delete \"${target.title}\" from device storage?") },
            confirmButton = {
                TextButton(onClick = { onConfirmDeleteConversation(target.id) }) {
                    Text("Delete", color = MaterialTheme.colorScheme.error)
                }
            },
            dismissButton = {
                TextButton(onClick = onDismissDeletingTarget) { Text("Cancel") }
            }
        )
    }
}
