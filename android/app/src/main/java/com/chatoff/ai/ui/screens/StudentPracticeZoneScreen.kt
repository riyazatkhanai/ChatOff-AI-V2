package com.chatoff.ai.ui.screens

import androidx.compose.foundation.BorderStroke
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
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Refresh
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
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chatoff.ai.R
import com.chatoff.ai.domain.model.ExamQuestionType
import com.chatoff.ai.domain.model.LearningLanguageOption
import com.chatoff.ai.domain.model.PracticeAnswerState
import com.chatoff.ai.domain.model.QuizDifficultyOption
import com.chatoff.ai.domain.model.StudentAccentTone
import com.chatoff.ai.domain.model.StudentLearningZoneModule
import com.chatoff.ai.ui.components.EducationBoardSelectorBlock
import com.chatoff.ai.ui.components.EducationLevelSelectorBlock
import com.chatoff.ai.ui.components.MarkdownMessageText
import com.chatoff.ai.ui.components.StudentFormCardSection
import com.chatoff.ai.ui.components.StudentOptionChipGroup
import com.chatoff.ai.ui.components.StudentZoneTopAppBar
import com.chatoff.ai.ui.components.SubjectAndTopicInputsBlock
import com.chatoff.ai.ui.components.studentAccentColors
import com.chatoff.ai.ui.viewmodel.PracticeUiStage
import com.chatoff.ai.ui.viewmodel.StudentLearningZoneUiState
import com.chatoff.ai.ui.viewmodel.StudentLearningZoneViewModel

/**
 * Complete native Compose UI for Module 03: Practice Zone.
 * Supports AI topic drill generation, immediate answer verification & explanation,
 * Retry Incorrect Questions, and permanent Room persistence.
 */
@Composable
fun PracticeZoneModuleScreen(
    uiState: StudentLearningZoneUiState,
    studentViewModel: StudentLearningZoneViewModel,
    isDeviceOnline: Boolean = true,
    onBackToDashboard: () -> Unit
) {
    when (uiState.practiceSession.stage) {
        PracticeUiStage.SETUP -> PracticeZoneSetupScreen(
            uiState = uiState,
            studentViewModel = studentViewModel,
            isDeviceOnline = isDeviceOnline,
            onBackToDashboard = onBackToDashboard
        )

        PracticeUiStage.GENERATING -> PracticeGeneratingScreen(
            message = uiState.practiceSession.statusMessage ?: "Generating practice questions...",
            onStop = { studentViewModel.stopPracticeGeneration() }
        )

        PracticeUiStage.PRACTICING -> PracticeDrillActiveScreen(
            uiState = uiState,
            studentViewModel = studentViewModel
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PracticeZoneSetupScreen(
    uiState: StudentLearningZoneUiState,
    studentViewModel: StudentLearningZoneViewModel,
    isDeviceOnline: Boolean,
    onBackToDashboard: () -> Unit
) {
    val form = uiState.practiceForm
    val emerald = studentAccentColors(StudentAccentTone.EMERALD)
    val difficultyChoices = listOf(
        QuizDifficultyOption.EASY,
        QuizDifficultyOption.MEDIUM,
        QuizDifficultyOption.HARD,
        QuizDifficultyOption.ADVANCED
    )
    val countChoices = listOf(5, 8, 10, 12)

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets.safeDrawing.only(
            WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom
        ),
        topBar = {
            StudentZoneTopAppBar(
                title = StudentLearningZoneModule.PRACTICE_ZONE.title,
                iconRes = R.drawable.ic_student_practice_zone,
                accentTone = StudentAccentTone.EMERALD,
                backContentDescription = "Back to Student Learning Zone",
                onBack = onBackToDashboard,
                onReset = { studentViewModel.resetPracticeForm() }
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
            Column {
                Text(
                    text = "03 · Topic Mastery Drills",
                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = emerald.accent
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "Interactive Practice Zone",
                    style = MaterialTheme.typography.headlineSmall.copy(
                        fontWeight = FontWeight.Bold,
                        fontSize = 23.sp
                    ),
                    color = MaterialTheme.colorScheme.onBackground
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "Practice one question at a time with instant answer checks, clear explanations, and targeted retry of missed questions.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            if (!isDeviceOnline) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = MaterialTheme.colorScheme.errorContainer,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "You are offline. Reconnect to generate a new AI practice drill. Saved practice sessions below work offline.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onErrorContainer,
                        modifier = Modifier.padding(12.dp)
                    )
                }
            }

            if (!uiState.practiceFormError.isNullOrBlank()) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = MaterialTheme.colorScheme.errorContainer,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = uiState.practiceFormError,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onErrorContainer,
                        modifier = Modifier.padding(12.dp)
                    )
                }
            }

            StudentFormCardSection(
                title = "Class & Curriculum",
                subtitle = "Select your class level and curriculum board."
            ) {
                EducationLevelSelectorBlock(
                    selectedLevel = form.educationLevel,
                    customLevel = form.customEducationLevel,
                    customLevelError = null,
                    accentTone = StudentAccentTone.EMERALD,
                    onSelectLevel = { studentViewModel.updatePracticeEducationLevel(it) },
                    onCustomLevelChange = { studentViewModel.updatePracticeCustomEducationLevel(it) }
                )
                Spacer(modifier = Modifier.height(14.dp))
                EducationBoardSelectorBlock(
                    selectedBoard = form.educationBoard,
                    customBoard = form.customEducationBoard,
                    customBoardError = null,
                    accentTone = StudentAccentTone.EMERALD,
                    onSelectBoard = { studentViewModel.updatePracticeEducationBoard(it) },
                    onCustomBoardChange = { studentViewModel.updatePracticeCustomEducationBoard(it) }
                )
            }

            StudentFormCardSection(
                title = "Topic & Practice Settings",
                subtitle = "Choose the subject, topic, difficulty, question count, and language."
            ) {
                SubjectAndTopicInputsBlock(
                    subject = form.subject,
                    subjectError = null,
                    topic = form.topic,
                    topicError = null,
                    accentTone = StudentAccentTone.EMERALD,
                    onSubjectChange = { studentViewModel.updatePracticeSubject(it) },
                    onTopicChange = { studentViewModel.updatePracticeTopic(it) }
                )
                Spacer(modifier = Modifier.height(14.dp))
                StudentOptionChipGroup(
                    label = "Difficulty",
                    options = difficultyChoices,
                    selectedOption = form.difficultyOption,
                    optionLabel = { it.displayLabel },
                    accentTone = StudentAccentTone.EMERALD,
                    onSelectOption = { studentViewModel.updatePracticeDifficulty(it) }
                )
                Spacer(modifier = Modifier.height(14.dp))
                Text(
                    text = "Questions in Drill",
                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                    color = MaterialTheme.colorScheme.onSurface
                )
                Spacer(modifier = Modifier.height(8.dp))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    countChoices.forEach { count ->
                        val selected = form.questionCount == count
                        FilterChip(
                            selected = selected,
                            onClick = { studentViewModel.updatePracticeQuestionCount(count) },
                            label = { Text("$count Questions") },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = emerald.container,
                                selectedLabelColor = emerald.accent
                            )
                        )
                    }
                }
                Spacer(modifier = Modifier.height(14.dp))
                StudentOptionChipGroup(
                    label = "Language",
                    options = LearningLanguageOption.entries,
                    selectedOption = form.language,
                    optionLabel = { it.displayLabel },
                    accentTone = StudentAccentTone.EMERALD,
                    onSelectOption = { studentViewModel.updatePracticeLanguage(it) }
                )
            }

            Button(
                onClick = { studentViewModel.generatePracticeSet() },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(54.dp),
                shape = RoundedCornerShape(16.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = emerald.accent,
                    contentColor = emerald.onAccent
                )
            ) {
                Text(
                    text = "Start Practice Drill",
                    style = MaterialTheme.typography.titleMedium.copy(
                        fontWeight = FontWeight.Bold,
                        fontSize = 16.sp
                    )
                )
            }

            if (uiState.savedPracticeSessions.isNotEmpty()) {
                StudentFormCardSection(
                    title = "Saved Practice Sessions (${uiState.savedPracticeSessions.size})",
                    subtitle = "Continue or review your previous topic drills offline."
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        uiState.savedPracticeSessions.take(6).forEach { saved ->
                            Surface(
                                onClick = { studentViewModel.openSavedPracticeSession(saved) },
                                shape = RoundedCornerShape(14.dp),
                                color = MaterialTheme.colorScheme.background,
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(12.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = saved.title,
                                            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Bold),
                                            color = MaterialTheme.colorScheme.onSurface,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Text(
                                            text = "${saved.correctCount}/${saved.attemptedCount} correct (${saved.accuracyPercentage}% accuracy)",
                                            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                                            color = emerald.accent
                                        )
                                        Text(
                                            text = saved.subtitle,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                    IconButton(
                                        onClick = { studentViewModel.deleteSavedPracticeSession(saved.id) },
                                        modifier = Modifier.size(34.dp)
                                    ) {
                                        Icon(
                                            imageVector = Icons.Outlined.Close,
                                            contentDescription = "Delete practice session",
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

            Spacer(modifier = Modifier.height(12.dp))
        }
    }
}

@Composable
private fun PracticeGeneratingScreen(
    message: String,
    onStop: () -> Unit
) {
    val emerald = studentAccentColors(StudentAccentTone.EMERALD)
    Scaffold(containerColor = MaterialTheme.colorScheme.background) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(24.dp),
            contentAlignment = Alignment.Center
        ) {
            Card(
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.2.dp, emerald.border),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    CircularProgressIndicator(color = emerald.accent, modifier = Modifier.size(40.dp))
                    Text(
                        text = "Building Your Practice Drill",
                        style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold)
                    )
                    Text(
                        text = message,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    OutlinedButton(onClick = onStop, shape = RoundedCornerShape(12.dp)) {
                        Text("Cancel")
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PracticeDrillActiveScreen(
    uiState: StudentLearningZoneUiState,
    studentViewModel: StudentLearningZoneViewModel
) {
    val session = uiState.practiceSession
    val visible = session.visibleQuestions
    val currentQuestion = session.currentQuestion ?: return
    val answerState = session.answersByQuestionId[currentQuestion.id] ?: PracticeAnswerState()
    val emerald = studentAccentColors(StudentAccentTone.EMERALD)
    val isUrdu = session.language == LearningLanguageOption.URDU

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets.safeDrawing.only(
            WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom
        ),
        topBar = {
            Column {
                TopAppBar(
                    expandedHeight = 56.dp,
                    colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.surface),
                    navigationIcon = {
                        IconButton(onClick = { studentViewModel.backToPracticeSetup() }) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Outlined.ArrowBack,
                                contentDescription = "Back to Practice Setup",
                                tint = MaterialTheme.colorScheme.onSurface
                            )
                        }
                    },
                    title = {
                        Column {
                            Text(
                                text = session.title.ifBlank { "Practice Drill" },
                                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = "Q ${session.currentIndex + 1}/${visible.size} · Correct ${session.correctCount} · Incorrect ${session.incorrectCount}",
                                style = MaterialTheme.typography.labelSmall,
                                color = emerald.accent
                            )
                        }
                    },
                    actions = {
                        FilledTonalButton(
                            onClick = { studentViewModel.saveCurrentPracticeSession() },
                            enabled = !session.isSaving,
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.padding(end = 8.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Check,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(4.dp))
                            Text(if (session.isSaving) "Saving" else "Save")
                        }
                    }
                )
                HorizontalDivider(color = MaterialTheme.colorScheme.outline)
            }
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            if (!session.statusMessage.isNullOrBlank()) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = emerald.container,
                    border = BorderStroke(1.dp, emerald.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = session.statusMessage,
                        style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                        color = emerald.accent,
                        modifier = Modifier.padding(10.dp)
                    )
                }
            }

            // Question Strip
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                visible.forEachIndexed { idx, q ->
                    val st = session.answersByQuestionId[q.id]
                    val isCurrent = idx == session.currentIndex
                    val bg = when {
                        isCurrent -> emerald.accent
                        st?.isChecked == true && st.isCorrect -> emerald.container
                        st?.isChecked == true && !st.isCorrect -> MaterialTheme.colorScheme.errorContainer
                        else -> MaterialTheme.colorScheme.surface
                    }
                    val fg = when {
                        isCurrent -> emerald.onAccent
                        st?.isChecked == true && st.isCorrect -> emerald.accent
                        st?.isChecked == true && !st.isCorrect -> MaterialTheme.colorScheme.error
                        else -> MaterialTheme.colorScheme.onSurface
                    }
                    Surface(
                        onClick = { studentViewModel.selectPracticeQuestion(idx) },
                        shape = RoundedCornerShape(10.dp),
                        color = bg,
                        border = BorderStroke(1.dp, if (isCurrent) emerald.accent else MaterialTheme.colorScheme.outline)
                    ) {
                        Box(modifier = Modifier.size(36.dp), contentAlignment = Alignment.Center) {
                            Text(
                                text = "${idx + 1}",
                                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                                color = fg
                            )
                        }
                    }
                }
            }

            // Question Card
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.1.dp, emerald.border)
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Text(
                        text = "Question ${session.currentIndex + 1} · ${currentQuestion.type.displayLabel}",
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
                        color = emerald.accent
                    )

                    val dir = if (isUrdu) LayoutDirection.Rtl else LayoutDirection.Ltr
                    CompositionLocalProvider(LocalLayoutDirection provides dir) {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            MarkdownMessageText(
                                markdown = currentQuestion.text,
                                textColor = MaterialTheme.colorScheme.onSurface,
                                isUserBubble = false,
                                isStreaming = false,
                                modifier = Modifier.fillMaxWidth()
                            )

                            if (currentQuestion.type == ExamQuestionType.MCQ || currentQuestion.type == ExamQuestionType.TRUE_FALSE) {
                                currentQuestion.options.forEach { option ->
                                    val selected = answerState.selectedAnswer == option
                                    Surface(
                                        onClick = {
                                            studentViewModel.updatePracticeDraftAnswer(currentQuestion.id, option)
                                        },
                                        shape = RoundedCornerShape(12.dp),
                                        color = if (selected) emerald.container else MaterialTheme.colorScheme.background,
                                        border = BorderStroke(
                                            if (selected) 1.5.dp else 1.dp,
                                            if (selected) emerald.accent else MaterialTheme.colorScheme.outline
                                        ),
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 10.dp),
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            RadioButton(
                                                selected = selected,
                                                onClick = {
                                                    studentViewModel.updatePracticeDraftAnswer(currentQuestion.id, option)
                                                },
                                                colors = RadioButtonDefaults.colors(selectedColor = emerald.accent)
                                            )
                                            Spacer(modifier = Modifier.width(6.dp))
                                            Text(
                                                text = option,
                                                style = MaterialTheme.typography.bodyMedium,
                                                color = MaterialTheme.colorScheme.onSurface
                                            )
                                        }
                                    }
                                }
                            } else {
                                OutlinedTextField(
                                    value = answerState.selectedAnswer,
                                    onValueChange = {
                                        studentViewModel.updatePracticeDraftAnswer(currentQuestion.id, it)
                                    },
                                    modifier = Modifier.fillMaxWidth(),
                                    label = { Text("Your Answer") },
                                    singleLine = true,
                                    shape = RoundedCornerShape(14.dp)
                                )
                            }

                            Button(
                                onClick = { studentViewModel.checkPracticeAnswer(currentQuestion.id) },
                                enabled = answerState.selectedAnswer.isNotBlank() && !answerState.isChecked,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(12.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = emerald.accent,
                                    contentColor = emerald.onAccent
                                )
                            ) {
                                Text("Check Answer", fontWeight = FontWeight.Bold)
                            }

                            // Instant Feedback & Explanation
                            if (answerState.isChecked) {
                                val fbBg = if (answerState.isCorrect) emerald.container else MaterialTheme.colorScheme.errorContainer
                                val fbFg = if (answerState.isCorrect) emerald.accent else MaterialTheme.colorScheme.error
                                Surface(
                                    shape = RoundedCornerShape(14.dp),
                                    color = fbBg,
                                    border = BorderStroke(1.dp, fbFg.copy(alpha = 0.4f)),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Column(
                                        modifier = Modifier.padding(12.dp),
                                        verticalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        Text(
                                            text = if (answerState.isCorrect) "Correct Answer!" else "Incorrect — Correct Answer: ${currentQuestion.correctAnswer}",
                                            style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                                            color = fbFg
                                        )
                                        MarkdownMessageText(
                                            markdown = currentQuestion.explanation,
                                            textColor = MaterialTheme.colorScheme.onSurface,
                                            isUserBubble = false,
                                            isStreaming = false,
                                            modifier = Modifier.fillMaxWidth()
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Retry Incorrect Questions Action
            if (session.incorrectCount > 0) {
                OutlinedButton(
                    onClick = { studentViewModel.retryIncorrectPracticeQuestions() },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Refresh,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = "Retry Incorrect Questions (${session.incorrectCount})",
                        fontWeight = FontWeight.SemiBold,
                        color = emerald.accent
                    )
                }
            }

            // Prev / Next Controls
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedButton(
                    onClick = { studentViewModel.selectPracticeQuestion(session.currentIndex - 1) },
                    enabled = session.currentIndex > 0,
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Text("Previous")
                }
                Button(
                    onClick = { studentViewModel.selectPracticeQuestion(session.currentIndex + 1) },
                    enabled = session.currentIndex < visible.lastIndex,
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = emerald.accent,
                        contentColor = emerald.onAccent
                    )
                ) {
                    Text("Next", fontWeight = FontWeight.Bold)
                }
            }

            Spacer(modifier = Modifier.height(12.dp))
        }
    }
}
