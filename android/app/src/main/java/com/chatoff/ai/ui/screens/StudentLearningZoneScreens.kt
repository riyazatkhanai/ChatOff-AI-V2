package com.chatoff.ai.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chatoff.ai.R
import com.chatoff.ai.data.repository.SavedStudentStudyNote
import com.chatoff.ai.domain.model.LearningLanguageOption
import com.chatoff.ai.domain.model.StudentAccentTone
import com.chatoff.ai.domain.model.StudentLearningZoneMeta
import com.chatoff.ai.domain.model.StudentLearningZoneModule
import com.chatoff.ai.ui.components.EducationBoardSelectorBlock
import com.chatoff.ai.ui.components.EducationLevelSelectorBlock
import com.chatoff.ai.ui.components.StudentFormCardSection
import com.chatoff.ai.ui.components.StudentOptionChipGroup
import com.chatoff.ai.ui.components.StudentZoneTopAppBar
import com.chatoff.ai.ui.components.SubjectAndTopicInputsBlock
import com.chatoff.ai.ui.components.studentAccentColors
import com.chatoff.ai.ui.components.studentModuleIconRes
import com.chatoff.ai.ui.viewmodel.StudentLearningZoneUiState
import com.chatoff.ai.ui.viewmodel.StudentLearningZoneViewModel

// =============================================================================
// 1. HOME PAGE ENTRY CARD
// =============================================================================

/**
 * Full-width Student Learning Zone entry card placed on the CHATOFF AI Home Page
 * immediately below Start New Chat and above Learning Subjects.
 */
@Composable
fun StudentLearningZoneHomeCard(
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val emerald = studentAccentColors(StudentAccentTone.EMERALD)

    Card(
        onClick = onClick,
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.2.dp, emerald.border),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp, pressedElevation = 1.dp)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 18.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .size(50.dp)
                    .background(
                        color = emerald.container,
                        shape = RoundedCornerShape(15.dp)
                    ),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    painter = painterResource(R.drawable.ic_student_learning_zone),
                    contentDescription = StudentLearningZoneMeta.TITLE,
                    tint = emerald.accent,
                    modifier = Modifier.size(25.dp)
                )
            }
            Spacer(modifier = Modifier.width(14.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = StudentLearningZoneMeta.TITLE,
                    style = MaterialTheme.typography.titleMedium.copy(
                        fontWeight = FontWeight.Bold,
                        fontSize = 16.5.sp
                    ),
                    color = MaterialTheme.colorScheme.onSurface
                )
                Spacer(modifier = Modifier.height(2.dp))
                Text(
                    text = StudentLearningZoneMeta.HOME_SUBTITLE,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
                Spacer(modifier = Modifier.height(5.dp))
                Text(
                    text = StudentLearningZoneMeta.HOME_TAGLINE,
                    style = MaterialTheme.typography.labelMedium.copy(
                        fontWeight = FontWeight.SemiBold,
                        letterSpacing = 0.1.sp
                    ),
                    color = emerald.accent,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }
            Spacer(modifier = Modifier.width(8.dp))
            Surface(
                shape = RoundedCornerShape(10.dp),
                color = emerald.container
            ) {
                Box(
                    modifier = Modifier.size(32.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                        contentDescription = "Open Student Learning Zone",
                        tint = emerald.accent,
                        modifier = Modifier.size(22.dp)
                    )
                }
            }
        }
    }
}

// =============================================================================
// 2. STUDENT LEARNING ZONE DASHBOARD
// =============================================================================

@Composable
fun StudentLearningZoneDashboardScreen(
    onBackToHome: () -> Unit,
    onOpenSettings: () -> Unit,
    onSelectModule: (StudentLearningZoneModule) -> Unit
) {
    val emerald = studentAccentColors(StudentAccentTone.EMERALD)

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets.safeDrawing.only(
            WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom
        ),
        topBar = {
            StudentZoneTopAppBar(
                title = StudentLearningZoneMeta.TITLE,
                iconRes = R.drawable.ic_student_learning_zone,
                accentTone = StudentAccentTone.EMERALD,
                backContentDescription = "Back to Home",
                onBack = onBackToHome,
                onOpenSettings = onOpenSettings
            )
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 20.dp)
        ) {
            // Calm student welcome header card
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, emerald.border),
                elevation = CardDefaults.cardElevation(defaultElevation = 1.dp)
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(18.dp)
                ) {
                    Text(
                        text = StudentLearningZoneMeta.HOME_TAGLINE,
                        style = MaterialTheme.typography.labelMedium.copy(
                            fontWeight = FontWeight.SemiBold
                        ),
                        color = emerald.accent
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = StudentLearningZoneMeta.TITLE,
                        style = MaterialTheme.typography.headlineMedium.copy(
                            fontSize = 25.sp,
                            lineHeight = 30.sp,
                            letterSpacing = (-0.3).sp,
                            fontWeight = FontWeight.Bold
                        ),
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = StudentLearningZoneMeta.DASHBOARD_SUBTITLE,
                        style = MaterialTheme.typography.bodyMedium.copy(
                            fontSize = 14.5.sp,
                            lineHeight = 21.sp
                        ),
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            Spacer(modifier = Modifier.height(22.dp))

            // Primary Modules Section (Highest Visual Priority: 01 Study Notes & 02 Quiz & Test)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = StudentLearningZoneMeta.PRIMARY_SECTION_LABEL,
                    style = MaterialTheme.typography.titleSmall.copy(
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 0.2.sp
                    ),
                    color = MaterialTheme.colorScheme.onBackground
                )
                Text(
                    text = "Core Priority",
                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = emerald.accent
                )
            }

            Spacer(modifier = Modifier.height(12.dp))

            BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
                val isWide = maxWidth >= 640.dp
                if (isWide) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(IntrinsicSize.Max),
                        horizontalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        StudentLearningZoneModule.primaryModules.forEach { module ->
                            PrimaryStudentModuleCard(
                                module = module,
                                modifier = Modifier
                                    .weight(1f)
                                    .fillMaxHeight(),
                                onClick = { onSelectModule(module) }
                            )
                        }
                    }
                } else {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        StudentLearningZoneModule.primaryModules.forEach { module ->
                            PrimaryStudentModuleCard(
                                module = module,
                                modifier = Modifier.fillMaxWidth(),
                                onClick = { onSelectModule(module) }
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(24.dp))

            // Additional Modules Section (03..06)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = StudentLearningZoneMeta.ADDITIONAL_SECTION_LABEL,
                    style = MaterialTheme.typography.titleSmall.copy(
                        fontWeight = FontWeight.SemiBold,
                        letterSpacing = 0.2.sp
                    ),
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Text(
                    text = "${StudentLearningZoneModule.additionalModules.size} tools",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            Spacer(modifier = Modifier.height(12.dp))

            BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
                val columns = if (maxWidth >= 600.dp) 2 else 1
                val spacing = 12.dp
                if (columns == 1) {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(spacing)
                    ) {
                        StudentLearningZoneModule.additionalModules.forEach { module ->
                            AdditionalStudentModuleCard(
                                module = module,
                                modifier = Modifier.fillMaxWidth(),
                                onClick = { onSelectModule(module) }
                            )
                        }
                    }
                } else {
                    val rows = StudentLearningZoneModule.additionalModules.chunked(columns)
                    Column(verticalArrangement = Arrangement.spacedBy(spacing)) {
                        rows.forEach { rowModules ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(IntrinsicSize.Max),
                                horizontalArrangement = Arrangement.spacedBy(spacing)
                            ) {
                                rowModules.forEach { module ->
                                    AdditionalStudentModuleCard(
                                        module = module,
                                        modifier = Modifier
                                            .weight(1f)
                                            .fillMaxHeight(),
                                        onClick = { onSelectModule(module) }
                                    )
                                }
                                repeat(columns - rowModules.size) {
                                    Spacer(modifier = Modifier.weight(1f))
                                }
                            }
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(24.dp))
        }
    }
}

@Composable
private fun PrimaryStudentModuleCard(
    module: StudentLearningZoneModule,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    val accent = studentAccentColors(module.accentTone)
    Card(
        onClick = onClick,
        modifier = modifier.defaultMinSize(minHeight = 166.dp),
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.3.dp, accent.border),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp, pressedElevation = 1.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(18.dp),
            verticalArrangement = Arrangement.SpaceBetween
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top
            ) {
                Box(
                    modifier = Modifier
                        .size(48.dp)
                        .background(
                            color = accent.container,
                            shape = RoundedCornerShape(14.dp)
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        painter = painterResource(studentModuleIconRes(module)),
                        contentDescription = module.title,
                        tint = accent.accent,
                        modifier = Modifier.size(24.dp)
                    )
                }
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = accent.container
                ) {
                    Text(
                        text = "${module.code} · Primary",
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
                        color = accent.accent,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                    )
                }
            }

            Spacer(modifier = Modifier.height(14.dp))

            Text(
                text = module.title,
                style = MaterialTheme.typography.titleLarge.copy(
                    fontSize = 19.sp,
                    fontWeight = FontWeight.Bold
                ),
                color = MaterialTheme.colorScheme.onSurface
            )
            Spacer(modifier = Modifier.height(5.dp))
            Text(
                text = module.subtitle,
                style = MaterialTheme.typography.bodyMedium.copy(
                    fontSize = 14.sp,
                    lineHeight = 20.sp
                ),
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            Spacer(modifier = Modifier.height(14.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Configure & Open",
                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                    color = accent.accent
                )
                Icon(
                    imageVector = Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                    contentDescription = null,
                    tint = accent.accent,
                    modifier = Modifier.size(20.dp)
                )
            }
        }
    }
}

@Composable
private fun AdditionalStudentModuleCard(
    module: StudentLearningZoneModule,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    val accent = studentAccentColors(module.accentTone)
    Card(
        onClick = onClick,
        modifier = modifier.defaultMinSize(minHeight = 112.dp),
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .size(44.dp)
                    .background(
                        color = accent.container,
                        shape = RoundedCornerShape(13.dp)
                    ),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    painter = painterResource(studentModuleIconRes(module)),
                    contentDescription = module.title,
                    tint = accent.accent,
                    modifier = Modifier.size(22.dp)
                )
            }
            Spacer(modifier = Modifier.width(14.dp))
            Column(modifier = Modifier.weight(1f)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text(
                        text = "${module.code}. ${module.title}",
                        style = MaterialTheme.typography.titleMedium.copy(
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 15.5.sp
                        ),
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Spacer(modifier = Modifier.height(3.dp))
                Text(
                    text = module.subtitle,
                    style = MaterialTheme.typography.bodySmall.copy(
                        fontSize = 13.sp,
                        lineHeight = 18.sp
                    ),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis
                )
            }
            Spacer(modifier = Modifier.width(8.dp))
            Icon(
                imageVector = Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                contentDescription = "Open ${module.title}",
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(20.dp)
            )
        }
    }
}

// =============================================================================
// 3. MODULE ROUTER & PRIMARY MODULE 01: STUDY NOTES INPUT SCREEN
// =============================================================================

@Composable
fun StudentLearningZoneModuleScreen(
    module: StudentLearningZoneModule,
    uiState: StudentLearningZoneUiState,
    studentViewModel: StudentLearningZoneViewModel,
    isDeviceOnline: Boolean = true,
    onBackToDashboard: () -> Unit,
    onSelectModule: (StudentLearningZoneModule) -> Unit
) {
    when (module) {
        StudentLearningZoneModule.STUDY_NOTES -> StudyNotesInputScreen(
            uiState = uiState,
            studentViewModel = studentViewModel,
            isDeviceOnline = isDeviceOnline,
            onBackToDashboard = onBackToDashboard
        )

        StudentLearningZoneModule.QUIZ_AND_TEST -> QuizTestModuleScreen(
            uiState = uiState,
            studentViewModel = studentViewModel,
            isDeviceOnline = isDeviceOnline,
            onBackToDashboard = onBackToDashboard
        )

        StudentLearningZoneModule.PRACTICE_ZONE -> PracticeZoneModuleScreen(
            uiState = uiState,
            studentViewModel = studentViewModel,
            isDeviceOnline = isDeviceOnline,
            onBackToDashboard = onBackToDashboard
        )

        StudentLearningZoneModule.MY_PROGRESS -> MyProgressModuleScreen(
            uiState = uiState,
            onBackToDashboard = onBackToDashboard,
            onOpenQuizAndTest = { onSelectModule(StudentLearningZoneModule.QUIZ_AND_TEST) },
            onOpenPracticeZone = { onSelectModule(StudentLearningZoneModule.PRACTICE_ZONE) }
        )

        StudentLearningZoneModule.AI_STUDY_COMPANION -> AiStudyCompanionModuleScreen(
            uiState = uiState,
            studentViewModel = studentViewModel,
            isDeviceOnline = isDeviceOnline,
            onBackToDashboard = onBackToDashboard
        )

        StudentLearningZoneModule.MY_LEARNING_HISTORY -> MyLearningHistoryModuleScreen(
            uiState = uiState,
            studentViewModel = studentViewModel,
            onBackToDashboard = onBackToDashboard,
            onNavigateToModule = onSelectModule
        )
    }
}

@Composable
fun StudyNotesInputScreen(
    uiState: StudentLearningZoneUiState,
    studentViewModel: StudentLearningZoneViewModel,
    isDeviceOnline: Boolean = true,
    onBackToDashboard: () -> Unit
) {
    val session = uiState.studyNotesSession
    if (session.isReadingView) {
        StudyNotesReadingScreen(
            uiState = uiState,
            studentViewModel = studentViewModel,
            isDeviceOnline = isDeviceOnline,
            onBackToSetup = { studentViewModel.backToStudyNotesSetup() }
        )
        return
    }

    val form = uiState.studyNotesForm
    val validation = uiState.studyNotesValidation
    val showErrors = uiState.showStudyNotesErrors
    val accent = studentAccentColors(StudentAccentTone.EMERALD)

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets.safeDrawing.only(
            WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom
        ),
        topBar = {
            StudentZoneTopAppBar(
                title = StudentLearningZoneModule.STUDY_NOTES.title,
                iconRes = R.drawable.ic_student_study_notes,
                accentTone = StudentAccentTone.EMERALD,
                backContentDescription = "Back to Student Learning Zone",
                onBack = onBackToDashboard,
                onReset = { studentViewModel.resetStudyNotesForm() }
            )
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 18.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            // Header introduction
            Column {
                Text(
                    text = "01 · Primary Module",
                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = accent.accent
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "Study Notes Setup",
                    style = MaterialTheme.typography.headlineSmall.copy(
                        fontWeight = FontWeight.Bold,
                        fontSize = 23.sp
                    ),
                    color = MaterialTheme.colorScheme.onBackground
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "Generate textbook-quality study notes, worked examples, board-style practice exercises, and detailed solutions tailored to your class and board.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            // Resume active reading session banner if notes were just generated
            if (session.hasContent) {
                Card(
                    onClick = { studentViewModel.openActiveReadingSessionIfAvailable() },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = accent.container),
                    border = BorderStroke(1.dp, accent.border),
                    elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Current Study Notes Ready",
                                style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
                                color = accent.accent
                            )
                            Text(
                                text = session.documentTitle.ifBlank { "Open generated study notes" },
                                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                                color = MaterialTheme.colorScheme.onSurface,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        Icon(
                            imageVector = Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                            contentDescription = "Open current study notes",
                            tint = accent.accent,
                            modifier = Modifier.size(22.dp)
                        )
                    }
                }
            }

            if (!isDeviceOnline) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = MaterialTheme.colorScheme.errorContainer,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "You are offline. Reconnect to generate new AI Study Notes. Saved notes below remain available offline.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onErrorContainer,
                        modifier = Modifier.padding(12.dp)
                    )
                }
            }

            // Section A & B: Education Level & Board
            StudentFormCardSection(
                title = "Academic Context",
                subtitle = "Choose your class or degree level and curriculum board so notes match your syllabus depth."
            ) {
                EducationLevelSelectorBlock(
                    selectedLevel = form.educationLevel,
                    customLevel = form.customEducationLevel,
                    customLevelError = if (showErrors) validation.customEducationLevelError else null,
                    accentTone = StudentAccentTone.EMERALD,
                    onSelectLevel = { studentViewModel.updateStudyNotesEducationLevel(it) },
                    onCustomLevelChange = { studentViewModel.updateStudyNotesCustomEducationLevel(it) }
                )

                Spacer(modifier = Modifier.height(16.dp))

                EducationBoardSelectorBlock(
                    selectedBoard = form.educationBoard,
                    customBoard = form.customEducationBoard,
                    customBoardError = if (showErrors) validation.customEducationBoardError else null,
                    accentTone = StudentAccentTone.EMERALD,
                    onSelectBoard = { studentViewModel.updateStudyNotesEducationBoard(it) },
                    onCustomBoardChange = { studentViewModel.updateStudyNotesCustomEducationBoard(it) }
                )
            }

            // Section C & D: Subject & Lesson / Topic
            StudentFormCardSection(
                title = "Subject & Lesson",
                subtitle = "Enter the subject and exact chapter or topic you want to learn."
            ) {
                SubjectAndTopicInputsBlock(
                    subject = form.subject,
                    subjectError = if (showErrors) validation.subjectError else null,
                    topic = form.topic,
                    topicError = if (showErrors) validation.topicError else null,
                    accentTone = StudentAccentTone.EMERALD,
                    onSubjectChange = { studentViewModel.updateStudyNotesSubject(it) },
                    onTopicChange = { studentViewModel.updateStudyNotesTopic(it) }
                )
            }

            // Section E: Optional Learning Language
            StudentFormCardSection(
                title = "Learning Language (Optional)",
                subtitle = "Select English, Hindi, or Urdu for explanations, definitions, and practice exercises."
            ) {
                StudentOptionChipGroup(
                    label = "Preferred Language",
                    options = LearningLanguageOption.entries,
                    selectedOption = form.language,
                    optionLabel = { it.displayLabel },
                    accentTone = StudentAccentTone.EMERALD,
                    onSelectOption = { studentViewModel.updateStudyNotesLanguage(it) }
                )
            }

            // Primary Action Button — Real AI Study Notes Generation
            Button(
                onClick = { studentViewModel.generateStudyNotes() },
                enabled = !session.isGenerating,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(54.dp),
                shape = RoundedCornerShape(16.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = accent.accent,
                    contentColor = accent.onAccent
                )
            ) {
                if (session.isGenerating) {
                    CircularProgressIndicator(
                        strokeWidth = 2.dp,
                        color = accent.onAccent,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(10.dp))
                    Text(
                        text = "Generating Study Notes...",
                        style = MaterialTheme.typography.titleMedium.copy(
                            fontWeight = FontWeight.Bold,
                            fontSize = 16.sp
                        )
                    )
                } else {
                    Text(
                        text = "Generate Study Notes",
                        style = MaterialTheme.typography.titleMedium.copy(
                            fontWeight = FontWeight.Bold,
                            fontSize = 16.sp
                        )
                    )
                }
            }

            // Permanently Saved Study Notes Library (Room Database)
            if (uiState.savedStudyNotes.isNotEmpty()) {
                SavedStudyNotesLibraryCard(
                    savedNotes = uiState.savedStudyNotes,
                    onOpenNote = { note -> studentViewModel.openSavedStudyNote(note) },
                    onDeleteNote = { noteId -> studentViewModel.deleteSavedStudyNote(noteId) }
                )
            }

            Spacer(modifier = Modifier.height(12.dp))
        }
    }
}

@Composable
private fun SavedStudyNotesLibraryCard(
    savedNotes: List<SavedStudentStudyNote>,
    onOpenNote: (SavedStudentStudyNote) -> Unit,
    onDeleteNote: (String) -> Unit
) {
    val emerald = studentAccentColors(StudentAccentTone.EMERALD)

    StudentFormCardSection(
        title = "Saved Study Notes (${savedNotes.size})",
        subtitle = "Saved permanently on your device. Reopen offline anytime or export to PDF and Word."
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            savedNotes.forEach { note ->
                Surface(
                    onClick = { onOpenNote(note) },
                    shape = RoundedCornerShape(14.dp),
                    color = MaterialTheme.colorScheme.background,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box(
                            modifier = Modifier
                                .size(38.dp)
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
                                modifier = Modifier.size(19.dp)
                            )
                        }
                        Spacer(modifier = Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = note.title,
                                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Bold),
                                color = MaterialTheme.colorScheme.onSurface,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Spacer(modifier = Modifier.height(2.dp))
                            Text(
                                text = "${note.subject} · ${note.subtitle}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        IconButton(
                            onClick = { onDeleteNote(note.id) },
                            modifier = Modifier.size(34.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Close,
                                contentDescription = "Delete ${note.title}",
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}

