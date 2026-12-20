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
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chatoff.ai.R
import com.chatoff.ai.domain.model.LearningHistoryDateFilter
import com.chatoff.ai.domain.model.LearningHistoryEntry
import com.chatoff.ai.domain.model.LearningHistoryModuleFilter
import com.chatoff.ai.domain.model.StudentAccentTone
import com.chatoff.ai.domain.model.StudentLearningZoneModule
import com.chatoff.ai.ui.components.StudentFormCardSection
import com.chatoff.ai.ui.components.StudentZoneTopAppBar
import com.chatoff.ai.ui.components.studentAccentColors
import com.chatoff.ai.ui.viewmodel.StudentLearningZoneUiState
import com.chatoff.ai.ui.viewmodel.StudentLearningZoneViewModel
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

// =============================================================================
// MODULE 04: MY PROGRESS (100% REAL COMPUTED METRICS)
// =============================================================================

@Composable
fun MyProgressModuleScreen(
    uiState: StudentLearningZoneUiState,
    onBackToDashboard: () -> Unit,
    onOpenQuizAndTest: () -> Unit,
    onOpenPracticeZone: () -> Unit
) {
    val progress = uiState.progressSummary
    val emerald = studentAccentColors(StudentAccentTone.EMERALD)

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets.safeDrawing.only(
            WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom
        ),
        topBar = {
            StudentZoneTopAppBar(
                title = StudentLearningZoneModule.MY_PROGRESS.title,
                iconRes = R.drawable.ic_student_progress,
                accentTone = StudentAccentTone.EMERALD,
                backContentDescription = "Back to Student Learning Zone",
                onBack = onBackToDashboard
            )
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 18.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            if (!progress.hasAnyActivity) {
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    border = BorderStroke(1.2.dp, emerald.border)
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(20.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Info,
                                contentDescription = null,
                                tint = emerald.accent,
                                modifier = Modifier.size(22.dp)
                            )
                            Text(
                                text = "No Recorded Attempts Yet",
                                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                                color = MaterialTheme.colorScheme.onSurface
                            )
                        }
                        Text(
                            text = "Complete a Quiz & Test or Practice Zone drill to see your real accuracy, subject-wise performance, strong topics, and improvement areas here. No sample or fake metrics are shown.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Button(
                            onClick = onOpenQuizAndTest,
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = emerald.accent,
                                contentColor = emerald.onAccent
                            )
                        ) {
                            Text("Start a Quiz & Test", fontWeight = FontWeight.Bold)
                        }
                        OutlinedButton(
                            onClick = onOpenPracticeZone,
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp)
                        ) {
                            Text("Start Practice Drill", fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            } else {
                // Overall Summary KPIs
                StudentFormCardSection(
                    title = "Overall Performance",
                    subtitle = "Calculated directly from your saved test attempts and practice drills."
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        ProgressStatBox("Tests Taken", "${progress.totalTestsAttempted}", Modifier.weight(1f))
                        ProgressStatBox("Practice Drills", "${progress.totalPracticeSessions}", Modifier.weight(1f))
                        ProgressStatBox("Accuracy", "${progress.overallAccuracyPercentage}%", Modifier.weight(1f))
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        ProgressStatBox("Questions", "${progress.totalQuestionsAttempted}", Modifier.weight(1f))
                        ProgressStatBox("Correct", "${progress.totalCorrectAnswers}", Modifier.weight(1f))
                        ProgressStatBox("Incorrect", "${progress.totalIncorrectAnswers}", Modifier.weight(1f))
                    }
                    if (progress.totalTestsAttempted > 0) {
                        Spacer(modifier = Modifier.height(8.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            ProgressStatBox("Avg Test Score", "${progress.averageTestScorePercentage}%", Modifier.weight(1f))
                            ProgressStatBox("Best Test Score", "${progress.bestTestScorePercentage}%", Modifier.weight(1f))
                        }
                    }
                }

                // Subject-wise Performance
                if (progress.subjectStats.isNotEmpty()) {
                    StudentFormCardSection(
                        title = "Subject-Wise Performance",
                        subtitle = "Accuracy and activity breakdown across each studied subject."
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            progress.subjectStats.forEach { stat ->
                                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Text(
                                            text = stat.subject,
                                            style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                                            color = MaterialTheme.colorScheme.onSurface
                                        )
                                        Text(
                                            text = "${stat.accuracyPercentage}% accuracy",
                                            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
                                            color = emerald.accent
                                        )
                                    }
                                    LinearProgressIndicator(
                                        progress = { (stat.accuracyPercentage / 100.0).toFloat().coerceIn(0f, 1f) },
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(7.dp),
                                        color = emerald.accent,
                                        trackColor = emerald.container
                                    )
                                    Text(
                                        text = "${stat.testsCount} test(s) · ${stat.practiceSessionsCount} practice · ${stat.correctAnswers}/${stat.questionsAttempted} correct" +
                                            if (stat.averageTestPercentage != null) " · Avg test ${stat.averageTestPercentage}%" else "",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        }
                    }
                }

                // Strong Topics & Areas Needing Improvement
                if (progress.strongTopics.isNotEmpty()) {
                    StudentFormCardSection(
                        title = "Strong Topics (75%+ Accuracy)",
                        subtitle = "Chapters where your performance is consistently strong."
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            progress.strongTopics.forEach { item ->
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = item.topic,
                                            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold)
                                        )
                                        Text(
                                            text = "${item.subject} · ${item.correctAnswers}/${item.questionsAttempted} correct",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    Text(
                                        text = "${item.accuracyPercentage}%",
                                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                                        color = emerald.accent
                                    )
                                }
                            }
                        }
                    }
                }

                if (progress.weakTopics.isNotEmpty()) {
                    StudentFormCardSection(
                        title = "Topics Needing Improvement (< 75%)",
                        subtitle = "Focus your next study notes and practice drills on these topics."
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            progress.weakTopics.forEach { item ->
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = item.topic,
                                            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold)
                                        )
                                        Text(
                                            text = "${item.subject} · ${item.correctAnswers}/${item.questionsAttempted} correct",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    Text(
                                        text = "${item.accuracyPercentage}%",
                                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                                        color = MaterialTheme.colorScheme.error
                                    )
                                }
                            }
                        }
                    }
                }

                // Performance Over Time
                if (progress.performanceOverTime.isNotEmpty()) {
                    StudentFormCardSection(
                        title = "Performance Over Time",
                        subtitle = "Chronological score progression across your latest attempts."
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            progress.performanceOverTime.forEach { point ->
                                Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Text(
                                            text = "${if (point.isTest) "Test" else "Practice"}: ${point.label}",
                                            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.weight(1f)
                                        )
                                        Text(
                                            text = "${point.percentage}%",
                                            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
                                            color = emerald.accent
                                        )
                                    }
                                    LinearProgressIndicator(
                                        progress = { (point.percentage / 100.0).toFloat().coerceIn(0f, 1f) },
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(6.dp),
                                        color = emerald.accent,
                                        trackColor = emerald.container
                                    )
                                }
                            }
                        }
                    }
                }

                // Recent Learning Activity
                if (progress.recentActivities.isNotEmpty()) {
                    StudentFormCardSection(
                        title = "Recent Activity",
                        subtitle = "Your latest completed tests and practice drills."
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            progress.recentActivities.forEachIndexed { idx, act ->
                                if (idx > 0) HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.5f))
                                Column {
                                    Text(
                                        text = "${act.typeLabel} · ${act.subject}",
                                        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                                        color = emerald.accent
                                    )
                                    Text(
                                        text = act.title,
                                        style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold)
                                    )
                                    Text(
                                        text = "${act.summary} · ${formatHistoryDate(act.timestamp)}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        }
                    }
                }
            }
            Spacer(modifier = Modifier.height(12.dp))
        }
    }
}

@Composable
private fun ProgressStatBox(
    label: String,
    value: String,
    modifier: Modifier = Modifier
) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.background,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
    ) {
        Column(
            modifier = Modifier.padding(vertical = 10.dp, horizontal = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(
                text = value,
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                color = MaterialTheme.colorScheme.onSurface
            )
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1
            )
        }
    }
}

// =============================================================================
// MODULE 06: MY LEARNING HISTORY (UNIFIED OFFLINE ARCHIVE)
// =============================================================================

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MyLearningHistoryModuleScreen(
    uiState: StudentLearningZoneUiState,
    studentViewModel: StudentLearningZoneViewModel,
    onBackToDashboard: () -> Unit,
    onNavigateToModule: (StudentLearningZoneModule) -> Unit
) {
    val emerald = studentAccentColors(StudentAccentTone.EMERALD)
    val filter = uiState.historyFilter
    var pendingDelete by remember { mutableStateOf<LearningHistoryEntry?>(null) }

    val filteredEntries = remember(
        uiState.savedStudyNotes,
        uiState.savedTestPapers,
        uiState.savedTestAttempts,
        uiState.savedPracticeSessions,
        uiState.savedCompanionSessions,
        filter
    ) {
        studentViewModel.buildUnifiedHistoryEntries(uiState)
    }

    val availableSubjects = remember(
        uiState.savedStudyNotes,
        uiState.savedTestPapers,
        uiState.savedTestAttempts,
        uiState.savedPracticeSessions,
        uiState.savedCompanionSessions
    ) {
        val set = LinkedHashSet<String>()
        set.add("All Subjects")
        uiState.savedStudyNotes.forEach { if (it.subject.isNotBlank()) set.add(it.subject.trim()) }
        uiState.savedTestPapers.forEach { if (it.subject.isNotBlank()) set.add(it.subject.trim()) }
        uiState.savedTestAttempts.forEach { if (it.subject.isNotBlank()) set.add(it.subject.trim()) }
        uiState.savedPracticeSessions.forEach { if (it.subject.isNotBlank()) set.add(it.subject.trim()) }
        uiState.savedCompanionSessions.forEach { if (it.subject.isNotBlank()) set.add(it.subject.trim()) }
        set.toList()
    }

    val availableLevels = remember(
        uiState.savedStudyNotes,
        uiState.savedTestPapers,
        uiState.savedTestAttempts,
        uiState.savedPracticeSessions,
        uiState.savedCompanionSessions
    ) {
        val set = LinkedHashSet<String>()
        set.add("All Classes")
        uiState.savedStudyNotes.forEach { if (it.educationLevel.isNotBlank()) set.add(it.educationLevel.trim()) }
        uiState.savedTestPapers.forEach { if (it.educationLevel.isNotBlank()) set.add(it.educationLevel.trim()) }
        uiState.savedTestAttempts.forEach { if (it.educationLevel.isNotBlank()) set.add(it.educationLevel.trim()) }
        uiState.savedPracticeSessions.forEach { if (it.educationLevel.isNotBlank()) set.add(it.educationLevel.trim()) }
        uiState.savedCompanionSessions.forEach { if (it.educationLevel.isNotBlank()) set.add(it.educationLevel.trim()) }
        set.toList()
    }

    if (pendingDelete != null) {
        val target = pendingDelete!!
        AlertDialog(
            onDismissRequest = { pendingDelete = null },
            title = { Text("Delete Saved Item?", fontWeight = FontWeight.Bold) },
            text = { Text("Remove \"${target.title}\" permanently from this device?") },
            confirmButton = {
                TextButton(
                    onClick = {
                        studentViewModel.deleteHistoryEntry(target)
                        pendingDelete = null
                    }
                ) {
                    Text("Delete", color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { pendingDelete = null }) { Text("Cancel") }
            }
        )
    }

    val reopenEntry: (LearningHistoryEntry) -> Unit = { entry ->
        when (entry.moduleFilter) {
            LearningHistoryModuleFilter.STUDY_NOTES -> {
                uiState.savedStudyNotes.firstOrNull { it.id == entry.id }?.let { note ->
                    studentViewModel.openSavedStudyNote(note)
                    onNavigateToModule(StudentLearningZoneModule.STUDY_NOTES)
                }
            }
            LearningHistoryModuleFilter.TEST_PAPERS -> {
                uiState.savedTestPapers.firstOrNull { it.id == entry.id }?.let { paper ->
                    studentViewModel.openSavedTestPaper(paper)
                    onNavigateToModule(StudentLearningZoneModule.QUIZ_AND_TEST)
                }
            }
            LearningHistoryModuleFilter.TEST_RESULTS -> {
                uiState.savedTestAttempts.firstOrNull { it.id == entry.id }?.let { attempt ->
                    studentViewModel.openSavedTestAttempt(attempt)
                    onNavigateToModule(StudentLearningZoneModule.QUIZ_AND_TEST)
                }
            }
            LearningHistoryModuleFilter.PRACTICE -> {
                uiState.savedPracticeSessions.firstOrNull { it.id == entry.id }?.let { session ->
                    studentViewModel.openSavedPracticeSession(session)
                    onNavigateToModule(StudentLearningZoneModule.PRACTICE_ZONE)
                }
            }
            LearningHistoryModuleFilter.COMPANION -> {
                uiState.savedCompanionSessions.firstOrNull { it.id == entry.id }?.let { comp ->
                    studentViewModel.openSavedCompanionSession(comp)
                    onNavigateToModule(StudentLearningZoneModule.AI_STUDY_COMPANION)
                }
            }
            LearningHistoryModuleFilter.ALL -> Unit
        }
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets.safeDrawing.only(
            WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom
        ),
        topBar = {
            StudentZoneTopAppBar(
                title = StudentLearningZoneModule.MY_LEARNING_HISTORY.title,
                iconRes = R.drawable.ic_student_history,
                accentTone = StudentAccentTone.EMERALD,
                backContentDescription = "Back to Student Learning Zone",
                onBack = onBackToDashboard,
                onReset = { studentViewModel.resetHistoryFilters() }
            )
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
            // Search Box
            OutlinedTextField(
                value = filter.searchQuery,
                onValueChange = { studentViewModel.updateHistorySearchQuery(it) },
                modifier = Modifier.fillMaxWidth(),
                label = { Text("Search notes, tests, results, practice & chats") },
                leadingIcon = {
                    Icon(
                        imageVector = Icons.Outlined.Search,
                        contentDescription = null,
                        tint = emerald.accent
                    )
                },
                trailingIcon = {
                    if (filter.searchQuery.isNotEmpty()) {
                        IconButton(onClick = { studentViewModel.updateHistorySearchQuery("") }) {
                            Icon(imageVector = Icons.Outlined.Close, contentDescription = "Clear search")
                        }
                    }
                },
                singleLine = true,
                shape = RoundedCornerShape(14.dp)
            )

            // Module Filter Chips
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                LearningHistoryModuleFilter.entries.forEach { mod ->
                    val selected = filter.moduleFilter == mod
                    FilterChip(
                        selected = selected,
                        onClick = { studentViewModel.updateHistoryModuleFilter(mod) },
                        label = { Text(mod.label, fontSize = 12.sp) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = emerald.container,
                            selectedLabelColor = emerald.accent
                        )
                    )
                }
            }

            // Date Filter Chips
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                LearningHistoryDateFilter.entries.forEach { df ->
                    val selected = filter.dateFilter == df
                    FilterChip(
                        selected = selected,
                        onClick = { studentViewModel.updateHistoryDateFilter(df) },
                        label = { Text(df.label, fontSize = 12.sp) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = emerald.container,
                            selectedLabelColor = emerald.accent
                        )
                    )
                }
            }

            // Subject Filter Chips (when multiple subjects exist)
            if (availableSubjects.size > 1) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    availableSubjects.take(8).forEach { subj ->
                        val selected = filter.subjectFilter.equals(subj, ignoreCase = true)
                        FilterChip(
                            selected = selected,
                            onClick = { studentViewModel.updateHistorySubjectFilter(subj) },
                            label = { Text(subj, fontSize = 12.sp) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = emerald.container,
                                selectedLabelColor = emerald.accent
                            )
                        )
                    }
                }
            }

            // Class/Level Filter Chips (when multiple classes exist)
            if (availableLevels.size > 1) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    availableLevels.take(8).forEach { lvl ->
                        val selected = filter.educationLevelFilter.equals(lvl, ignoreCase = true)
                        FilterChip(
                            selected = selected,
                            onClick = { studentViewModel.updateHistoryLevelFilter(lvl) },
                            label = { Text(lvl, fontSize = 12.sp) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = emerald.container,
                                selectedLabelColor = emerald.accent
                            )
                        )
                    }
                }
            }

            // Archive Count
            Text(
                text = "${filteredEntries.size} saved record(s) available offline",
                style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            if (filteredEntries.isEmpty()) {
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(18.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                ) {
                    Column(
                        modifier = Modifier.padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            text = "No Saved Learning Records Found",
                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold)
                        )
                        Text(
                            text = "Study notes, test papers, evaluated results, practice drills, and AI Study Companion sessions saved on your device will appear here automatically.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                onClick = { onNavigateToModule(StudentLearningZoneModule.STUDY_NOTES) },
                                shape = RoundedCornerShape(12.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = emerald.accent,
                                    contentColor = emerald.onAccent
                                )
                            ) {
                                Text("Study Notes")
                            }
                            OutlinedButton(
                                onClick = { onNavigateToModule(StudentLearningZoneModule.QUIZ_AND_TEST) },
                                shape = RoundedCornerShape(12.dp)
                            ) {
                                Text("Quiz & Test")
                            }
                        }
                    }
                }
            } else {
                filteredEntries.forEach { entry ->
                    Card(
                        onClick = { reopenEntry(entry) },
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(16.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(
                                modifier = Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(3.dp)
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Surface(
                                        shape = RoundedCornerShape(6.dp),
                                        color = emerald.container
                                    ) {
                                        Text(
                                            text = entry.moduleFilter.label,
                                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                                            color = emerald.accent,
                                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                        )
                                    }
                                    Text(
                                        text = formatHistoryDate(entry.timestamp),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                Text(
                                    text = entry.title,
                                    style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Bold),
                                    color = MaterialTheme.colorScheme.onSurface,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    text = entry.summary,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = emerald.accent,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    text = "${entry.subject} · ${entry.subtitle}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                            Spacer(modifier = Modifier.width(6.dp))
                            IconButton(
                                onClick = { pendingDelete = entry },
                                modifier = Modifier.size(34.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.Delete,
                                    contentDescription = "Delete ${entry.title}",
                                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(12.dp))
        }
    }
}

private fun formatHistoryDate(epochMs: Long): String {
    if (epochMs <= 0L) return ""
    return runCatching {
        SimpleDateFormat("dd MMM, hh:mm a", Locale.getDefault()).format(Date(epochMs))
    }.getOrDefault("")
}
