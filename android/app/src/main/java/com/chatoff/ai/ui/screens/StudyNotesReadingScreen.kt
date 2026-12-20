package com.chatoff.ai.ui.screens

import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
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
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chatoff.ai.R
import com.chatoff.ai.ai.StudentStudyNotesPrompts
import com.chatoff.ai.ai.StudyNotesReadingTab
import com.chatoff.ai.domain.model.LearningLanguageOption
import com.chatoff.ai.domain.model.StudentAccentTone
import com.chatoff.ai.export.AnswerExportComposer
import com.chatoff.ai.export.ExportFormat
import com.chatoff.ai.ui.components.MarkdownMessageText
import com.chatoff.ai.ui.components.studentAccentColors
import com.chatoff.ai.ui.viewmodel.StudentLearningZoneUiState
import com.chatoff.ai.ui.viewmodel.StudentLearningZoneViewModel
import com.chatoff.ai.ui.viewmodel.StudyNotesSessionStatus
import kotlinx.coroutines.delay

/**
 * Native Jetpack Compose Study Notes Reading Screen for CHATOFF AI Student Learning Zone.
 *
 * Features:
 * - Clean LTR top navigation bar, metadata header, and 4 section tabs
 *   (Complete Notes, Study Notes, Practice Exercises, Answer Key & Solutions)
 * - Reuses CHATOFF AI's existing [MarkdownMessageText] + offline MathJax 3 renderer
 * - Scopes RTL layout direction ONLY to the reading content container when Urdu is selected
 * - Supports live streaming, Stop, Regenerate, Retry, Copy Section / Copy All,
 *   permanent Room Save/Delete, and Android SAF PDF/Word export + Share
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun StudyNotesReadingScreen(
    uiState: StudentLearningZoneUiState,
    studentViewModel: StudentLearningZoneViewModel,
    isDeviceOnline: Boolean,
    onBackToSetup: () -> Unit
) {
    val session = uiState.studyNotesSession
    val emerald = studentAccentColors(StudentAccentTone.EMERALD)
    val context = LocalContext.current
    val clipboardManager = LocalClipboardManager.current

    val splitDoc = remember(session.markdown) {
        StudentStudyNotesPrompts.splitDocument(session.markdown)
    }

    val activeTabMarkdown = remember(splitDoc, session.activeTab) {
        when (session.activeTab) {
            StudyNotesReadingTab.COMPLETE -> splitDoc.fullMarkdown
            StudyNotesReadingTab.NOTES -> splitDoc.notesMarkdown
            StudyNotesReadingTab.EXERCISES -> splitDoc.exercisesMarkdown
            StudyNotesReadingTab.SOLUTIONS -> splitDoc.solutionsMarkdown
        }
    }

    val isUrduContent = session.activeConfig?.language == LearningLanguageOption.URDU
    var copiedLabel by remember { mutableStateOf<String?>(null) }
    var showDeleteDialog by remember { mutableStateOf(false) }

    LaunchedEffect(copiedLabel) {
        if (copiedLabel != null) {
            delay(2200L)
            copiedLabel = null
        }
    }

    // Android Storage Access Framework (SAF) launchers for reliable PDF & Word saving
    val pdfCreateLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument(ExportFormat.PDF.mimeType)
    ) { uri ->
        if (uri != null) {
            studentViewModel.exportStudyNotesToUri(uri, ExportFormat.PDF)
        } else {
            studentViewModel.onStudyNotesExportCancelled(ExportFormat.PDF)
        }
    }

    val docxCreateLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument(ExportFormat.DOCX.mimeType)
    ) { uri ->
        if (uri != null) {
            studentViewModel.exportStudyNotesToUri(uri, ExportFormat.DOCX)
        } else {
            studentViewModel.onStudyNotesExportCancelled(ExportFormat.DOCX)
        }
    }

    val launchSafExport: (ExportFormat) -> Unit = { format ->
        val suggestedFileName = AnswerExportComposer.buildSuggestedFileName(
            title = session.documentTitle.ifBlank { "Study Notes" },
            format = format
        )
        runCatching {
            when (format) {
                ExportFormat.PDF -> pdfCreateLauncher.launch(suggestedFileName)
                ExportFormat.DOCX -> docxCreateLauncher.launch(suggestedFileName)
            }
        }.onFailure {
            // Fallback to MediaStore Downloads if SAF document picker is unavailable
            studentViewModel.exportStudyNotesToDownloads(format)
        }
    }

    if (showDeleteDialog && session.activeSavedNoteId != null) {
        AlertDialog(
            onDismissRequest = { showDeleteDialog = false },
            title = { Text("Delete Saved Study Notes?") },
            text = {
                Text("This will remove \"${session.documentTitle}\" from your saved library on this device.")
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        val idToDelete = session.activeSavedNoteId
                        showDeleteDialog = false
                        studentViewModel.deleteSavedStudyNote(idToDelete)
                    }
                ) {
                    Text("Delete", color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.SemiBold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showDeleteDialog = false }) {
                    Text("Cancel")
                }
            }
        )
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets.safeDrawing.only(
            WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom
        ),
        topBar = {
            Column {
                TopAppBar(
                    expandedHeight = 56.dp,
                    colors = TopAppBarDefaults.topAppBarColors(
                        containerColor = MaterialTheme.colorScheme.surface
                    ),
                    navigationIcon = {
                        IconButton(onClick = onBackToSetup) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Outlined.ArrowBack,
                                contentDescription = "Back to Study Notes Setup",
                                tint = MaterialTheme.colorScheme.onSurface
                            )
                        }
                    },
                    title = {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(
                                modifier = Modifier
                                    .size(32.dp)
                                    .background(
                                        color = emerald.container,
                                        shape = RoundedCornerShape(10.dp)
                                    ),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    painter = painterResource(R.drawable.ic_student_study_notes),
                                    contentDescription = null,
                                    tint = emerald.accent,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                            Spacer(modifier = Modifier.width(10.dp))
                            Text(
                                text = "Study Notes Reader",
                                style = MaterialTheme.typography.titleMedium.copy(
                                    fontSize = 17.sp,
                                    fontWeight = FontWeight.Bold
                                ),
                                color = MaterialTheme.colorScheme.onSurface,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    },
                    actions = {
                        if (session.isGenerating) {
                            TextButton(onClick = { studentViewModel.stopStudyNotesGeneration() }) {
                                Icon(
                                    painter = painterResource(R.drawable.ic_stop),
                                    contentDescription = "Stop generating",
                                    tint = MaterialTheme.colorScheme.error,
                                    modifier = Modifier.size(16.dp)
                                )
                                Spacer(modifier = Modifier.width(4.dp))
                                Text(
                                    text = "Stop",
                                    color = MaterialTheme.colorScheme.error,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                        } else {
                            IconButton(
                                onClick = { studentViewModel.regenerateStudyNotes() },
                                enabled = isDeviceOnline
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.Refresh,
                                    contentDescription = "Regenerate study notes",
                                    tint = if (isDeviceOnline) {
                                        emerald.accent
                                    } else {
                                        MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.45f)
                                    }
                                )
                            }
                        }
                    }
                )
                HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)
            }
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            // 1. Metadata Header Card
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, emerald.border),
                elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "CHATOFF AI · Study Notes",
                            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                            color = emerald.accent
                        )
                        if (session.activeSavedNoteId != null) {
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = emerald.container
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Icon(
                                        imageVector = Icons.Outlined.CheckCircle,
                                        contentDescription = null,
                                        tint = emerald.accent,
                                        modifier = Modifier.size(14.dp)
                                    )
                                    Text(
                                        text = "Saved",
                                        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                                        color = emerald.accent
                                    )
                                }
                            }
                        }
                    }

                    Text(
                        text = session.documentTitle.ifBlank { "Study Notes" },
                        style = MaterialTheme.typography.titleLarge.copy(
                            fontSize = 20.sp,
                            lineHeight = 26.sp,
                            fontWeight = FontWeight.Bold
                        ),
                        color = MaterialTheme.colorScheme.onSurface
                    )

                    val config = session.activeConfig
                    if (config != null) {
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            StudyNotesMetaChip(label = config.effectiveEducationLevel)
                            StudyNotesMetaChip(label = config.effectiveEducationBoard)
                            StudyNotesMetaChip(label = config.subject)
                            StudyNotesMetaChip(label = config.language.displayLabel)
                        }
                    } else if (session.documentSubtitle.isNotBlank()) {
                        Text(
                            text = session.documentSubtitle,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }

            // 2. Live Generating / Streaming Banner (Honest status — no fake %)
            if (session.isGenerating) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = emerald.container,
                    border = BorderStroke(1.dp, emerald.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            CircularProgressIndicator(
                                strokeWidth = 2.4.dp,
                                color = emerald.accent,
                                modifier = Modifier.size(18.dp)
                            )
                            Text(
                                text = if (session.status == StudyNotesSessionStatus.STREAMING) {
                                    "Streaming study notes..."
                                } else {
                                    "Generating teacher-depth study notes..."
                                },
                                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                                color = emerald.accent
                            )
                        }
                        TextButton(onClick = { studentViewModel.stopStudyNotesGeneration() }) {
                            Text(
                                text = "Stop",
                                color = MaterialTheme.colorScheme.error,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }
            }

            // 3. Error State with Retry
            if (!session.errorMessage.isNullOrBlank()) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = MaterialTheme.colorScheme.errorContainer,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.Top,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Warning,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.onErrorContainer,
                                modifier = Modifier.size(18.dp)
                            )
                            Text(
                                text = session.errorMessage,
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onErrorContainer,
                                modifier = Modifier.weight(1f)
                            )
                        }
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Button(
                                onClick = { studentViewModel.retryStudyNotesGeneration() },
                                enabled = !session.isGenerating,
                                shape = RoundedCornerShape(12.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = emerald.accent,
                                    contentColor = emerald.onAccent
                                )
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.Refresh,
                                    contentDescription = null,
                                    modifier = Modifier.size(16.dp)
                                )
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Retry", fontWeight = FontWeight.SemiBold)
                            }
                            OutlinedButton(
                                onClick = onBackToSetup,
                                shape = RoundedCornerShape(12.dp)
                            ) {
                                Text("Edit Details")
                            }
                        }
                    }
                }
            }

            // 4. Status / Copy / Save Banner
            val infoBanner = copiedLabel ?: session.statusMessage
            if (!infoBanner.isNullOrBlank()) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = emerald.container,
                    border = BorderStroke(1.dp, emerald.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 9.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = infoBanner,
                            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                            color = emerald.accent,
                            modifier = Modifier.weight(1f)
                        )
                        if (copiedLabel == null) {
                            IconButton(
                                onClick = { studentViewModel.clearStudyNotesStatusMessage() },
                                modifier = Modifier.size(26.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.Close,
                                    contentDescription = "Dismiss message",
                                    tint = emerald.accent,
                                    modifier = Modifier.size(16.dp)
                                )
                            }
                        }
                    }
                }
            }

            // 5. Export Progress / Success / Error Banner
            if (session.isExporting) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        CircularProgressIndicator(
                            strokeWidth = 2.dp,
                            color = emerald.accent,
                            modifier = Modifier.size(16.dp)
                        )
                        Text(
                            text = "Exporting Study Notes document...",
                            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium),
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            } else if (session.lastExportResult != null) {
                val exported = session.lastExportResult
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = emerald.container,
                    border = BorderStroke(1.dp, emerald.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = "Exported: ${exported.fileName}",
                            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                            color = emerald.accent,
                            modifier = Modifier.weight(1f),
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                        TextButton(
                            onClick = {
                                studentViewModel.buildStudyNotesShareIntent(exported)?.let { intent ->
                                    runCatching {
                                        context.startActivity(
                                            Intent.createChooser(intent, "Share ${exported.fileName}")
                                        )
                                    }
                                }
                            }
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Share,
                                contentDescription = "Share exported file",
                                tint = emerald.accent,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Share", color = emerald.accent, fontWeight = FontWeight.SemiBold)
                        }
                        IconButton(
                            onClick = { studentViewModel.clearStudyNotesExportStatus() },
                            modifier = Modifier.size(26.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Close,
                                contentDescription = "Dismiss export notice",
                                tint = emerald.accent,
                                modifier = Modifier.size(16.dp)
                            )
                        }
                    }
                }
            } else if (!session.exportErrorMessage.isNullOrBlank()) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = MaterialTheme.colorScheme.errorContainer,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = session.exportErrorMessage,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onErrorContainer,
                            modifier = Modifier.weight(1f)
                        )
                        IconButton(
                            onClick = { studentViewModel.clearStudyNotesExportStatus() },
                            modifier = Modifier.size(26.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Close,
                                contentDescription = "Dismiss export error",
                                tint = MaterialTheme.colorScheme.onErrorContainer,
                                modifier = Modifier.size(16.dp)
                            )
                        }
                    }
                }
            }

            // 6. Action Bar (Save, Copy Tab, Copy All, Export PDF, Export Word, Regenerate, Delete)
            if (session.hasContent) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    FilledTonalButton(
                        onClick = { studentViewModel.saveCurrentStudyNotes() },
                        enabled = !session.isGenerating && !session.isSaving,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.heightIn(min = 40.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Check,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = when {
                                session.isSaving -> "Saving..."
                                session.activeSavedNoteId != null -> "Update Saved"
                                else -> "Save Notes"
                            },
                            fontWeight = FontWeight.SemiBold
                        )
                    }

                    OutlinedButton(
                        onClick = {
                            val textToCopy = activeTabMarkdown.ifBlank { session.markdown }
                            clipboardManager.setText(AnnotatedString(textToCopy))
                            copiedLabel = if (session.activeTab == StudyNotesReadingTab.COMPLETE) {
                                "Complete study notes copied."
                            } else {
                                "${session.activeTab.label} copied."
                            }
                        },
                        enabled = session.hasContent,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.heightIn(min = 40.dp)
                    ) {
                        Icon(
                            painter = painterResource(R.drawable.ic_copy),
                            contentDescription = null,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            if (session.activeTab == StudyNotesReadingTab.COMPLETE) {
                                "Copy All"
                            } else {
                                "Copy Tab"
                            }
                        )
                    }

                    if (session.activeTab != StudyNotesReadingTab.COMPLETE) {
                        OutlinedButton(
                            onClick = {
                                clipboardManager.setText(AnnotatedString(session.markdown))
                                copiedLabel = "Complete study notes copied."
                            },
                            enabled = session.hasContent,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.heightIn(min = 40.dp)
                        ) {
                            Text("Copy Complete")
                        }
                    }

                    OutlinedButton(
                        onClick = { launchSafExport(ExportFormat.PDF) },
                        enabled = !session.isGenerating && !session.isExporting,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.heightIn(min = 40.dp)
                    ) {
                        Icon(
                            painter = painterResource(R.drawable.ic_download),
                            contentDescription = null,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Export PDF")
                    }

                    OutlinedButton(
                        onClick = { launchSafExport(ExportFormat.DOCX) },
                        enabled = !session.isGenerating && !session.isExporting,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.heightIn(min = 40.dp)
                    ) {
                        Icon(
                            painter = painterResource(R.drawable.ic_document),
                            contentDescription = null,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Export Word")
                    }

                    OutlinedButton(
                        onClick = { studentViewModel.regenerateStudyNotes() },
                        enabled = !session.isGenerating && isDeviceOnline,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.heightIn(min = 40.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Refresh,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Regenerate")
                    }

                    if (session.activeSavedNoteId != null) {
                        OutlinedButton(
                            onClick = { showDeleteDialog = true },
                            enabled = !session.isGenerating,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.heightIn(min = 40.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Delete,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.error,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Delete", color = MaterialTheme.colorScheme.error)
                        }
                    }
                }
            }

            // 7. Four Section Tabs (Complete Notes | Study Notes | Practice Exercises | Answer Key & Solutions)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                StudyNotesReadingTab.entries.forEach { tab ->
                    val isSelected = session.activeTab == tab
                    FilterChip(
                        selected = isSelected,
                        onClick = { studentViewModel.selectStudyNotesTab(tab) },
                        label = {
                            Text(
                                text = tab.label,
                                style = MaterialTheme.typography.labelLarge.copy(
                                    fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium
                                )
                            )
                        },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = emerald.container,
                            selectedLabelColor = emerald.accent
                        )
                    )
                }
            }

            // 8. Reading Surface (Reuses CHATOFF AI's MarkdownMessageText + offline MathJax 3)
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(18.dp)
                ) {
                    when {
                        activeTabMarkdown.isNotBlank() -> {
                            val contentDirection = if (isUrduContent) {
                                LayoutDirection.Rtl
                            } else {
                                LayoutDirection.Ltr
                            }
                            CompositionLocalProvider(LocalLayoutDirection provides contentDirection) {
                                MarkdownMessageText(
                                    markdown = activeTabMarkdown,
                                    textColor = MaterialTheme.colorScheme.onSurface,
                                    isUserBubble = false,
                                    isStreaming = session.isGenerating,
                                    modifier = Modifier.fillMaxWidth()
                                )
                            }
                        }

                        session.isGenerating -> {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 24.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                CircularProgressIndicator(
                                    color = emerald.accent,
                                    strokeWidth = 3.dp,
                                    modifier = Modifier.size(30.dp)
                                )
                                Text(
                                    text = if (session.activeTab == StudyNotesReadingTab.COMPLETE || session.activeTab == StudyNotesReadingTab.NOTES) {
                                        "Preparing structured study notes, examples, and board-style exercises..."
                                    } else {
                                        "Waiting for the ${session.activeTab.label} section to stream..."
                                    },
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }

                        session.hasContent -> {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 20.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Text(
                                    text = "${session.activeTab.label} section was not separated in this response.",
                                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                                    color = MaterialTheme.colorScheme.onSurface
                                )
                                Text(
                                    text = "View the full generated content under Complete Notes, or tap Regenerate for a fresh structured version.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                TextButton(
                                    onClick = { studentViewModel.selectStudyNotesTab(StudyNotesReadingTab.COMPLETE) }
                                ) {
                                    Text(
                                        text = "Switch to Complete Notes",
                                        color = emerald.accent,
                                        fontWeight = FontWeight.SemiBold
                                    )
                                }
                            }
                        }

                        else -> {
                            Text(
                                text = "No study notes content loaded yet. Go back to Study Notes Setup or tap Retry.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}

@Composable
private fun StudyNotesMetaChip(label: String) {
    Surface(
        shape = RoundedCornerShape(8.dp),
        color = MaterialTheme.colorScheme.surfaceVariant,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Medium),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}
