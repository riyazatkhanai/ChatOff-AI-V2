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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Info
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
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.chatoff.ai.R
import com.chatoff.ai.ai.StudentQuizTestEngine
import com.chatoff.ai.domain.model.CompletedTestAttempt
import com.chatoff.ai.domain.model.EvaluationStatus
import com.chatoff.ai.domain.model.ExamExportDocType
import com.chatoff.ai.domain.model.ExamQuestion
import com.chatoff.ai.domain.model.ExamQuestionType
import com.chatoff.ai.domain.model.ExamResultReviewFilter
import com.chatoff.ai.domain.model.GeneratedTestPaper
import com.chatoff.ai.domain.model.LearningLanguageOption
import com.chatoff.ai.domain.model.QuestionEvaluation
import com.chatoff.ai.domain.model.QuizDifficultyOption
import com.chatoff.ai.domain.model.QuizQuestionCountOption
import com.chatoff.ai.domain.model.QuizQuestionTypeOption
import com.chatoff.ai.domain.model.QuizTimeLimitOption
import com.chatoff.ai.domain.model.StudentAccentTone
import com.chatoff.ai.domain.model.StudentLearningZoneModule
import com.chatoff.ai.domain.model.StudentLearningZoneValidator
import com.chatoff.ai.domain.model.StudentQuestionAnswer
import com.chatoff.ai.export.AnswerExportComposer
import com.chatoff.ai.export.ExportFormat
import com.chatoff.ai.ui.components.EducationBoardSelectorBlock
import com.chatoff.ai.ui.components.EducationLevelSelectorBlock
import com.chatoff.ai.ui.components.MarkdownMessageText
import com.chatoff.ai.ui.components.StudentFormCardSection
import com.chatoff.ai.ui.components.StudentInlineErrorText
import com.chatoff.ai.ui.components.StudentOptionChipGroup
import com.chatoff.ai.ui.components.StudentZoneTopAppBar
import com.chatoff.ai.ui.components.SubjectAndTopicInputsBlock
import com.chatoff.ai.ui.components.studentAccentColors
import com.chatoff.ai.ui.viewmodel.QuizTestUiStage
import com.chatoff.ai.ui.viewmodel.StudentLearningZoneUiState
import com.chatoff.ai.ui.viewmodel.StudentLearningZoneViewModel

/**
 * Complete Module 02 (Quiz & Test) router:
 * - SETUP: Full exam configuration + Saved Tests & Past Results
 * - GENERATING: Live AI question paper generation with Stop
 * - TAKING_EXAM: Complete interactive examination screen with all 5 question types, palette & lifecycle-safe timer
 * - SUBMITTING: Deterministic + AI rubric evaluation state
 * - RESULT: Immediate Score Summary, Detailed Mistake Review, Retry, and 3-Document PDF/Word Export & Sharesheet
 */
@Composable
fun QuizTestModuleScreen(
    uiState: StudentLearningZoneUiState,
    studentViewModel: StudentLearningZoneViewModel,
    isDeviceOnline: Boolean = true,
    onBackToDashboard: () -> Unit
) {
    when (uiState.quizTestSession.stage) {
        QuizTestUiStage.SETUP -> QuizTestSetupScreen(
            uiState = uiState,
            studentViewModel = studentViewModel,
            isDeviceOnline = isDeviceOnline,
            onBackToDashboard = onBackToDashboard
        )

        QuizTestUiStage.GENERATING -> QuizTestLoadingScreen(
            title = "Generating Examination Paper",
            message = uiState.quizTestSession.statusMessage
                ?: "Building unique syllabus-aligned questions, options, answer key, and explanations...",
            onStop = { studentViewModel.stopQuizGeneration() }
        )

        QuizTestUiStage.TAKING_EXAM -> QuizTestExamAttemptScreen(
            uiState = uiState,
            studentViewModel = studentViewModel
        )

        QuizTestUiStage.SUBMITTING -> QuizTestLoadingScreen(
            title = "Evaluating Your Test",
            message = uiState.quizTestSession.statusMessage ?: "Checking answers and calculating your score...",
            onStop = null
        )

        QuizTestUiStage.RESULT -> QuizTestResultScreen(
            uiState = uiState,
            studentViewModel = studentViewModel,
            onBackToSetup = { studentViewModel.startNewTestSetup() }
        )
    }
}

// =============================================================================
// 1. QUIZ & TEST SETUP SCREEN
// =============================================================================

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun QuizTestSetupScreen(
    uiState: StudentLearningZoneUiState,
    studentViewModel: StudentLearningZoneViewModel,
    isDeviceOnline: Boolean,
    onBackToDashboard: () -> Unit
) {
    val form = uiState.quizTestForm
    val validation = uiState.quizTestValidation
    val showErrors = uiState.showQuizTestErrors
    val session = uiState.quizTestSession
    val emerald = studentAccentColors(StudentAccentTone.EMERALD)

    val resolvedCount = StudentLearningZoneValidator
        .resolveQuestionCount(form.questionCountOption, form.customQuestionCount)
        .first
    val marksPresets = StudentLearningZoneValidator.suggestedMarksPresets(resolvedCount)
    val liveMarksCheck = StudentLearningZoneValidator.validateMarksConsistency(
        form.totalMarksInput,
        resolvedCount
    )

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets.safeDrawing.only(
            WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom
        ),
        topBar = {
            StudentZoneTopAppBar(
                title = StudentLearningZoneModule.QUIZ_AND_TEST.title,
                iconRes = R.drawable.ic_student_quiz_test,
                accentTone = StudentAccentTone.EMERALD,
                backContentDescription = "Back to Student Learning Zone",
                onBack = onBackToDashboard,
                onReset = { studentViewModel.resetQuizTestForm() }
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
                    text = "02 · Primary Examination Module",
                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = emerald.accent
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "Quiz & Test Exam Builder",
                    style = MaterialTheme.typography.headlineSmall.copy(
                        fontWeight = FontWeight.Bold,
                        fontSize = 23.sp
                    ),
                    color = MaterialTheme.colorScheme.onBackground
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "Generate curriculum-aligned AI tests, take them interactively with a live timer, review every mistake, and export PDF or Word exam papers.",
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
                        text = "You are offline. Reconnect to generate a new AI test. Saved tests and past results below remain available offline.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onErrorContainer,
                        modifier = Modifier.padding(12.dp)
                    )
                }
            }

            if (!session.errorMessage.isNullOrBlank()) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = MaterialTheme.colorScheme.errorContainer,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Warning,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.error,
                            modifier = Modifier.size(18.dp)
                        )
                        Text(
                            text = session.errorMessage,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onErrorContainer,
                            modifier = Modifier.weight(1f)
                        )
                        IconButton(
                            onClick = { studentViewModel.clearQuizStatusMessage() },
                            modifier = Modifier.size(28.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Close,
                                contentDescription = "Dismiss error",
                                tint = MaterialTheme.colorScheme.onErrorContainer,
                                modifier = Modifier.size(16.dp)
                            )
                        }
                    }
                }
            }

            // Academic Context
            StudentFormCardSection(
                title = "Academic Context",
                subtitle = "Match exam rigor and syllabus terminology to your class and board."
            ) {
                EducationLevelSelectorBlock(
                    selectedLevel = form.educationLevel,
                    customLevel = form.customEducationLevel,
                    customLevelError = if (showErrors) validation.customEducationLevelError else null,
                    accentTone = StudentAccentTone.EMERALD,
                    onSelectLevel = { studentViewModel.updateQuizEducationLevel(it) },
                    onCustomLevelChange = { studentViewModel.updateQuizCustomEducationLevel(it) }
                )

                Spacer(modifier = Modifier.height(16.dp))

                EducationBoardSelectorBlock(
                    selectedBoard = form.educationBoard,
                    customBoard = form.customEducationBoard,
                    customBoardError = if (showErrors) validation.customEducationBoardError else null,
                    accentTone = StudentAccentTone.EMERALD,
                    onSelectBoard = { studentViewModel.updateQuizEducationBoard(it) },
                    onCustomBoardChange = { studentViewModel.updateQuizCustomEducationBoard(it) }
                )
            }

            // Subject, Topic & Language
            StudentFormCardSection(
                title = "Subject, Topic & Language",
                subtitle = "Enter the subject and chapter to test, and select your exam language."
            ) {
                SubjectAndTopicInputsBlock(
                    subject = form.subject,
                    subjectError = if (showErrors) validation.subjectError else null,
                    topic = form.topic,
                    topicError = if (showErrors) validation.topicError else null,
                    accentTone = StudentAccentTone.EMERALD,
                    onSubjectChange = { studentViewModel.updateQuizSubject(it) },
                    onTopicChange = { studentViewModel.updateQuizTopic(it) }
                )

                Spacer(modifier = Modifier.height(14.dp))

                StudentOptionChipGroup(
                    label = "Exam Language",
                    options = LearningLanguageOption.entries,
                    selectedOption = form.language,
                    optionLabel = { it.displayLabel },
                    accentTone = StudentAccentTone.EMERALD,
                    onSelectOption = { studentViewModel.updateQuizLanguage(it) }
                )
            }

            // Question Settings
            StudentFormCardSection(
                title = "Question Settings",
                subtitle = "Choose question count, difficulty standard, and question format."
            ) {
                StudentOptionChipGroup(
                    label = "Number of Questions",
                    options = QuizQuestionCountOption.entries,
                    selectedOption = form.questionCountOption,
                    optionLabel = { it.displayLabel },
                    accentTone = StudentAccentTone.EMERALD,
                    onSelectOption = { studentViewModel.updateQuizQuestionCountOption(it) }
                )

                if (form.questionCountOption == QuizQuestionCountOption.CUSTOM) {
                    Spacer(modifier = Modifier.height(10.dp))
                    OutlinedTextField(
                        value = form.customQuestionCount,
                        onValueChange = { studentViewModel.updateQuizCustomQuestionCount(it) },
                        modifier = Modifier.fillMaxWidth(),
                        label = { Text("Custom Question Count (1–200) *") },
                        placeholder = { Text("e.g., 12, 35, 60") },
                        singleLine = true,
                        isError = showErrors && !validation.customQuestionCountError.isNullOrBlank(),
                        shape = RoundedCornerShape(14.dp),
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Number,
                            imeAction = ImeAction.Next
                        )
                    )
                    StudentInlineErrorText(
                        message = if (showErrors) validation.customQuestionCountError else null
                    )
                }

                Spacer(modifier = Modifier.height(16.dp))

                StudentOptionChipGroup(
                    label = "Difficulty Level",
                    options = QuizDifficultyOption.entries,
                    selectedOption = form.difficultyOption,
                    optionLabel = { it.displayLabel },
                    accentTone = StudentAccentTone.EMERALD,
                    onSelectOption = { studentViewModel.updateQuizDifficultyOption(it) }
                )

                if (form.difficultyOption.requiresCustomInput) {
                    Spacer(modifier = Modifier.height(10.dp))
                    OutlinedTextField(
                        value = form.customDifficulty,
                        onValueChange = { studentViewModel.updateQuizCustomDifficulty(it) },
                        modifier = Modifier.fillMaxWidth(),
                        label = { Text("Custom Difficulty Level *") },
                        placeholder = { Text("e.g., Conceptual Board Level") },
                        singleLine = true,
                        isError = showErrors && !validation.customDifficultyError.isNullOrBlank(),
                        shape = RoundedCornerShape(14.dp),
                        keyboardOptions = KeyboardOptions(
                            capitalization = KeyboardCapitalization.Sentences,
                            imeAction = ImeAction.Next
                        )
                    )
                    StudentInlineErrorText(
                        message = if (showErrors) validation.customDifficultyError else null
                    )
                }

                Spacer(modifier = Modifier.height(16.dp))

                StudentOptionChipGroup(
                    label = "Question Type",
                    options = QuizQuestionTypeOption.entries,
                    selectedOption = form.questionType,
                    optionLabel = { it.displayLabel },
                    accentTone = StudentAccentTone.EMERALD,
                    onSelectOption = { studentViewModel.updateQuizQuestionType(it) }
                )
            }

            // Scoring, Negative Marking & Time Limit
            StudentFormCardSection(
                title = "Marks, Negative Marking & Timer",
                subtitle = "Configure exam marks, optional negative marking for wrong answers, and countdown timer."
            ) {
                Text(
                    text = "Total Marks *",
                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                    color = MaterialTheme.colorScheme.onSurface
                )
                Spacer(modifier = Modifier.height(8.dp))
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    marksPresets.forEach { preset ->
                        val selected = form.totalMarksInput.trim() == preset.toString()
                        FilterChip(
                            selected = selected,
                            onClick = { studentViewModel.updateQuizTotalMarks(preset.toString()) },
                            label = {
                                Text(
                                    text = "$preset Marks",
                                    style = MaterialTheme.typography.labelLarge.copy(
                                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium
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

                Spacer(modifier = Modifier.height(10.dp))

                OutlinedTextField(
                    value = form.totalMarksInput,
                    onValueChange = { studentViewModel.updateQuizTotalMarks(it) },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Enter Total Marks") },
                    placeholder = { Text("e.g., 10, 20, 50, 100") },
                    singleLine = true,
                    isError = (showErrors && !validation.totalMarksError.isNullOrBlank()) ||
                        (form.totalMarksInput.isNotBlank() && liveMarksCheck.second != null),
                    shape = RoundedCornerShape(14.dp),
                    keyboardOptions = KeyboardOptions(
                        keyboardType = KeyboardType.Number,
                        imeAction = ImeAction.Next
                    )
                )

                val marksErrorToShow = when {
                    showErrors && !validation.totalMarksError.isNullOrBlank() -> validation.totalMarksError
                    form.totalMarksInput.isNotBlank() && liveMarksCheck.second != null -> liveMarksCheck.second
                    else -> null
                }

                if (marksErrorToShow != null) {
                    StudentInlineErrorText(message = marksErrorToShow)
                } else if (liveMarksCheck.first != null) {
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = "Scoring: ${liveMarksCheck.first!!.second}",
                        style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium),
                        color = emerald.accent
                    )
                }

                Spacer(modifier = Modifier.height(14.dp))
                HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.6f))
                Spacer(modifier = Modifier.height(12.dp))

                // Optional Negative Marking toggle
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Negative Marking (Optional)",
                            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                            color = MaterialTheme.colorScheme.onSurface
                        )
                        Text(
                            text = "Deduct marks for incorrect answers only (unanswered = 0 penalty).",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    Switch(
                        checked = form.negativeMarkingEnabled,
                        onCheckedChange = { studentViewModel.updateQuizNegativeMarking(it) },
                        colors = SwitchDefaults.colors(
                            checkedThumbColor = emerald.onAccent,
                            checkedTrackColor = emerald.accent
                        )
                    )
                }

                if (form.negativeMarkingEnabled) {
                    Spacer(modifier = Modifier.height(10.dp))
                    OutlinedTextField(
                        value = form.negativeMarkPenaltyInput,
                        onValueChange = { studentViewModel.updateQuizNegativePenalty(it) },
                        modifier = Modifier.fillMaxWidth(),
                        label = { Text("Marks Deducted Per Wrong Answer") },
                        placeholder = { Text("e.g., 0.25, 0.5, 1") },
                        singleLine = true,
                        isError = showErrors && !validation.negativeMarkPenaltyError.isNullOrBlank(),
                        shape = RoundedCornerShape(14.dp),
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Decimal,
                            imeAction = ImeAction.Next
                        )
                    )
                    if (showErrors) {
                        StudentInlineErrorText(validation.negativeMarkPenaltyError)
                    }
                }

                Spacer(modifier = Modifier.height(16.dp))

                StudentOptionChipGroup(
                    label = "Time Limit",
                    options = QuizTimeLimitOption.entries,
                    selectedOption = form.timeLimitOption,
                    optionLabel = { it.displayLabel },
                    accentTone = StudentAccentTone.EMERALD,
                    onSelectOption = { studentViewModel.updateQuizTimeLimitOption(it) }
                )

                if (form.timeLimitOption == QuizTimeLimitOption.CUSTOM) {
                    Spacer(modifier = Modifier.height(10.dp))
                    OutlinedTextField(
                        value = form.customTimeLimitMinutes,
                        onValueChange = { studentViewModel.updateQuizCustomTimeLimitMinutes(it) },
                        modifier = Modifier.fillMaxWidth(),
                        label = { Text("Custom Duration in Minutes (1–360) *") },
                        placeholder = { Text("e.g., 25, 90, 120") },
                        singleLine = true,
                        isError = showErrors && !validation.customTimeLimitError.isNullOrBlank(),
                        shape = RoundedCornerShape(14.dp),
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Number,
                            imeAction = ImeAction.Done
                        )
                    )
                    StudentInlineErrorText(
                        message = if (showErrors) validation.customTimeLimitError else null
                    )
                }
            }

            // Primary Action CTA: Real AI Test Generation & Launch Exam
            Button(
                onClick = { studentViewModel.generateQuizTest() },
                enabled = !session.isGenerating,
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
                    text = "Generate & Start Test",
                    style = MaterialTheme.typography.titleMedium.copy(
                        fontWeight = FontWeight.Bold,
                        fontSize = 16.sp
                    )
                )
            }

            // Saved Test Papers (Offline Retake)
            if (uiState.savedTestPapers.isNotEmpty()) {
                SavedTestPapersSection(
                    papers = uiState.savedTestPapers.take(5),
                    onStartPaper = { studentViewModel.openSavedTestPaper(it) },
                    onDeletePaper = { studentViewModel.deleteSavedTestPaper(it) }
                )
            }

            // Past Completed Test Results
            if (uiState.savedTestAttempts.isNotEmpty()) {
                SavedTestAttemptsSection(
                    attempts = uiState.savedTestAttempts.take(5),
                    onOpenAttempt = { studentViewModel.openSavedTestAttempt(it) },
                    onDeleteAttempt = { studentViewModel.deleteSavedTestAttempt(it) }
                )
            }

            Spacer(modifier = Modifier.height(12.dp))
        }
    }
}

@Composable
private fun SavedTestPapersSection(
    papers: List<GeneratedTestPaper>,
    onStartPaper: (GeneratedTestPaper) -> Unit,
    onDeletePaper: (String) -> Unit
) {
    val emerald = studentAccentColors(StudentAccentTone.EMERALD)
    StudentFormCardSection(
        title = "Saved Test Papers (${papers.size})",
        subtitle = "Retake any generated examination paper offline anytime."
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            papers.forEach { paper ->
                Surface(
                    onClick = { onStartPaper(paper) },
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
                                text = paper.title,
                                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Bold),
                                color = MaterialTheme.colorScheme.onSurface,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = "${paper.questions.size} Qs · ${StudentQuizTestEngine.formatMarks(paper.totalMarks)} Marks · ${paper.timeLimitDisplay}",
                                style = MaterialTheme.typography.bodySmall,
                                color = emerald.accent
                            )
                            Text(
                                text = paper.subtitle,
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        IconButton(
                            onClick = { onDeletePaper(paper.id) },
                            modifier = Modifier.size(34.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Close,
                                contentDescription = "Delete test paper",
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

@Composable
private fun SavedTestAttemptsSection(
    attempts: List<CompletedTestAttempt>,
    onOpenAttempt: (CompletedTestAttempt) -> Unit,
    onDeleteAttempt: (String) -> Unit
) {
    val emerald = studentAccentColors(StudentAccentTone.EMERALD)
    StudentFormCardSection(
        title = "Recent Test Results (${attempts.size})",
        subtitle = "Review your scores, mistake explanations, and export PDF/Word reports."
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            attempts.forEach { attempt ->
                Surface(
                    onClick = { onOpenAttempt(attempt) },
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
                                text = attempt.title,
                                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Bold),
                                color = MaterialTheme.colorScheme.onSurface,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = "Score ${StudentQuizTestEngine.formatMarks(attempt.marksObtained)}/${StudentQuizTestEngine.formatMarks(attempt.totalMarks)} (${attempt.percentage}%) · ${attempt.correctCount}/${attempt.totalQuestions} correct",
                                style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                                color = emerald.accent
                            )
                        }
                        IconButton(
                            onClick = { onDeleteAttempt(attempt.id) },
                            modifier = Modifier.size(34.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Close,
                                contentDescription = "Delete test result",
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

// =============================================================================
// 2. LOADING / GENERATING / EVALUATING SCREEN
// =============================================================================

@Composable
private fun QuizTestLoadingScreen(
    title: String,
    message: String,
    onStop: (() -> Unit)?
) {
    val emerald = studentAccentColors(StudentAccentTone.EMERALD)
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets.safeDrawing.only(
            WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom
        )
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(24.dp),
            contentAlignment = Alignment.Center
        ) {
            Card(
                shape = RoundedCornerShape(22.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.2.dp, emerald.border),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    CircularProgressIndicator(
                        color = emerald.accent,
                        strokeWidth = 3.5.dp,
                        modifier = Modifier.size(44.dp)
                    )
                    Text(
                        text = title,
                        style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold),
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    Text(
                        text = message,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    if (onStop != null) {
                        Spacer(modifier = Modifier.height(4.dp))
                        OutlinedButton(
                            onClick = onStop,
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Icon(
                                painter = painterResource(R.drawable.ic_stop),
                                contentDescription = null,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Cancel Generation", fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }
    }
}

// =============================================================================
// 3. INTERACTIVE IN-APP EXAM ATTEMPT SCREEN
// =============================================================================

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun QuizTestExamAttemptScreen(
    uiState: StudentLearningZoneUiState,
    studentViewModel: StudentLearningZoneViewModel
) {
    val session = uiState.quizTestSession
    val paper = session.activePaper ?: return
    val currentQuestion = session.currentQuestion ?: return
    val currentAnswer = session.answersByQuestionId[currentQuestion.id]
        ?: StudentQuestionAnswer(questionId = currentQuestion.id)
    val emerald = studentAccentColors(StudentAccentTone.EMERALD)

    var showSubmitDialog by remember { mutableStateOf(false) }
    var showLeaveDialog by remember { mutableStateOf(false) }

    // Reconcile wall-clock countdown timer whenever the app returns to foreground
    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                studentViewModel.reconcileExamTimer()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    if (showSubmitDialog) {
        AlertDialog(
            onDismissRequest = { showSubmitDialog = false },
            title = { Text("Submit Test Now?", fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Answered: ${session.answeredCount} of ${paper.questions.size}")
                    Text("Unanswered: ${session.unansweredCount}")
                    if (session.markedForReviewCount > 0) {
                        Text("Marked for review: ${session.markedForReviewCount}")
                    }
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = if (session.unansweredCount > 0) {
                            "You still have ${session.unansweredCount} unanswered question(s). Once submitted, your answers will be evaluated immediately."
                        } else {
                            "All questions are answered. Submit now to see your score and detailed explanations."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        showSubmitDialog = false
                        studentViewModel.submitQuizTest(autoSubmitted = false)
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = emerald.accent,
                        contentColor = emerald.onAccent
                    )
                ) {
                    Text("Submit Test", fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showSubmitDialog = false }) {
                    Text("Continue Exam")
                }
            }
        )
    }

    if (showLeaveDialog) {
        AlertDialog(
            onDismissRequest = { showLeaveDialog = false },
            title = { Text("Exit Active Exam?", fontWeight = FontWeight.Bold) },
            text = {
                Text("Your current unsubmitted attempt will be discarded. You can still restart this saved test paper later.")
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        showLeaveDialog = false
                        studentViewModel.startNewTestSetup()
                    }
                ) {
                    Text("Exit Exam", color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showLeaveDialog = false }) {
                    Text("Stay")
                }
            }
        )
    }

    val isUrduContent = paper.language == LearningLanguageOption.URDU
    val remainingSec = session.remainingSeconds
    val isLowTime = remainingSec != null && remainingSec <= 60L

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets.safeDrawing.only(
            WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom
        ),
        topBar = {
            Column {
                TopAppBar(
                    expandedHeight = 58.dp,
                    colors = TopAppBarDefaults.topAppBarColors(
                        containerColor = MaterialTheme.colorScheme.surface
                    ),
                    navigationIcon = {
                        IconButton(onClick = { showLeaveDialog = true }) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Outlined.ArrowBack,
                                contentDescription = "Exit Exam",
                                tint = MaterialTheme.colorScheme.onSurface
                            )
                        }
                    },
                    title = {
                        Column {
                            Text(
                                text = paper.title,
                                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                            Text(
                                text = "Q ${session.currentQuestionIndex + 1}/${paper.questions.size} · Answered ${session.answeredCount}/${paper.questions.size}",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    },
                    actions = {
                        if (remainingSec != null) {
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = if (isLowTime) {
                                    MaterialTheme.colorScheme.errorContainer
                                } else {
                                    emerald.container
                                },
                                border = BorderStroke(
                                    1.dp,
                                    if (isLowTime) MaterialTheme.colorScheme.error else emerald.border
                                ),
                                modifier = Modifier.padding(end = 8.dp)
                            ) {
                                Text(
                                    text = StudentQuizTestEngine.formatCountdown(remainingSec),
                                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                                    color = if (isLowTime) MaterialTheme.colorScheme.error else emerald.accent,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                                )
                            }
                        }
                        TextButton(onClick = { showSubmitDialog = true }) {
                            Text(
                                text = "Submit",
                                color = emerald.accent,
                                fontWeight = FontWeight.Bold
                            )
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
            if (!session.warningMessage.isNullOrBlank()) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = emerald.container,
                    border = BorderStroke(1.dp, emerald.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Info,
                            contentDescription = null,
                            tint = emerald.accent,
                            modifier = Modifier.size(16.dp)
                        )
                        Text(
                            text = session.warningMessage,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurface,
                            modifier = Modifier.weight(1f)
                        )
                    }
                }
            }

            // Question Palette Strip
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = "Question Palette",
                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    paper.questions.forEachIndexed { idx, q ->
                        val ans = session.answersByQuestionId[q.id]
                        val isCurrent = idx == session.currentQuestionIndex
                        val isAnswered = ans?.isAnswered(q) == true
                        val isMarked = ans?.markedForReview == true
                        val bg = when {
                            isCurrent -> emerald.accent
                            isAnswered -> emerald.container
                            else -> MaterialTheme.colorScheme.surface
                        }
                        val fg = when {
                            isCurrent -> emerald.onAccent
                            isAnswered -> emerald.accent
                            else -> MaterialTheme.colorScheme.onSurface
                        }
                        val borderColor = when {
                            isMarked -> MaterialTheme.colorScheme.error
                            isCurrent -> emerald.accent
                            isAnswered -> emerald.border
                            else -> MaterialTheme.colorScheme.outline
                        }
                        Surface(
                            onClick = { studentViewModel.selectExamQuestion(idx) },
                            shape = RoundedCornerShape(10.dp),
                            color = bg,
                            border = BorderStroke(if (isMarked || isCurrent) 1.5.dp else 1.dp, borderColor)
                        ) {
                            Box(
                                modifier = Modifier.size(38.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = if (isMarked) "${idx + 1}*" else "${idx + 1}",
                                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                                    color = fg
                                )
                            }
                        }
                    }
                }
            }

            // Active Question Card (Scoped RTL for Urdu only)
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
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = emerald.container
                        ) {
                            Text(
                                text = "Q${currentQuestion.number} · ${currentQuestion.type.displayLabel}",
                                style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
                                color = emerald.accent,
                                modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp)
                            )
                        }
                        Text(
                            text = "${StudentQuizTestEngine.formatMarks(currentQuestion.marks)} ${if (currentQuestion.marks == 1.0) "Mark" else "Marks"}",
                            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }

                    val contentDirection = if (isUrduContent) LayoutDirection.Rtl else LayoutDirection.Ltr
                    CompositionLocalProvider(LocalLayoutDirection provides contentDirection) {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            MarkdownMessageText(
                                markdown = currentQuestion.text,
                                textColor = MaterialTheme.colorScheme.onSurface,
                                isUserBubble = false,
                                isStreaming = false,
                                modifier = Modifier.fillMaxWidth()
                            )

                            ExamQuestionInteractiveInput(
                                question = currentQuestion,
                                currentAnswer = currentAnswer,
                                onSelectText = { studentViewModel.recordExamTextAnswer(currentQuestion.id, it) },
                                onSelectMatch = { left, right ->
                                    studentViewModel.recordExamMatchSelection(currentQuestion.id, left, right)
                                }
                            )
                        }
                    }

                    HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.6f))

                    // Mark for Review & Clear Answer controls
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        FilterChip(
                            selected = currentAnswer.markedForReview,
                            onClick = { studentViewModel.toggleExamMarkForReview(currentQuestion.id) },
                            label = {
                                Text(
                                    text = if (currentAnswer.markedForReview) "Marked for Review" else "Mark for Review",
                                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold)
                                )
                            },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = MaterialTheme.colorScheme.errorContainer,
                                selectedLabelColor = MaterialTheme.colorScheme.error
                            )
                        )
                        TextButton(
                            onClick = { studentViewModel.clearExamAnswer(currentQuestion.id) },
                            enabled = currentAnswer.isAnswered(currentQuestion)
                        ) {
                            Text("Clear Answer")
                        }
                    }
                }
            }

            // Bottom Navigation Row (Previous / Next / Submit)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedButton(
                    onClick = { studentViewModel.previousExamQuestion() },
                    enabled = session.currentQuestionIndex > 0,
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Text("Previous", fontWeight = FontWeight.SemiBold)
                }

                val isLastQuestion = session.currentQuestionIndex >= paper.questions.lastIndex
                Button(
                    onClick = {
                        if (isLastQuestion) {
                            showSubmitDialog = true
                        } else {
                            studentViewModel.nextExamQuestion()
                        }
                    },
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = emerald.accent,
                        contentColor = emerald.onAccent
                    )
                ) {
                    Text(
                        text = if (isLastQuestion) "Submit Test" else "Next",
                        fontWeight = FontWeight.Bold
                    )
                }
            }

            Spacer(modifier = Modifier.height(12.dp))
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ExamQuestionInteractiveInput(
    question: ExamQuestion,
    currentAnswer: StudentQuestionAnswer,
    onSelectText: (String) -> Unit,
    onSelectMatch: (leftItem: String, rightChoice: String) -> Unit
) {
    val emerald = studentAccentColors(StudentAccentTone.EMERALD)

    when (question.type) {
        ExamQuestionType.MCQ, ExamQuestionType.TRUE_FALSE -> {
            val letters = listOf("A", "B", "C", "D", "E", "F")
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                question.options.forEachIndexed { idx, option ->
                    val selected = currentAnswer.selectedText == option
                    val labelPrefix = if (question.type == ExamQuestionType.MCQ) {
                        "${letters.getOrElse(idx) { "${idx + 1}" }}. "
                    } else {
                        ""
                    }
                    Surface(
                        onClick = { onSelectText(option) },
                        shape = RoundedCornerShape(14.dp),
                        color = if (selected) emerald.container else MaterialTheme.colorScheme.background,
                        border = BorderStroke(
                            width = if (selected) 1.6.dp else 1.dp,
                            color = if (selected) emerald.accent else MaterialTheme.colorScheme.outline
                        ),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 10.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            RadioButton(
                                selected = selected,
                                onClick = { onSelectText(option) },
                                colors = RadioButtonDefaults.colors(selectedColor = emerald.accent)
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(
                                text = "$labelPrefix$option",
                                style = MaterialTheme.typography.bodyMedium.copy(
                                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal
                                ),
                                color = MaterialTheme.colorScheme.onSurface,
                                modifier = Modifier.weight(1f)
                            )
                        }
                    }
                }
            }
        }

        ExamQuestionType.FILL_IN_THE_BLANKS -> {
            OutlinedTextField(
                value = currentAnswer.selectedText,
                onValueChange = onSelectText,
                modifier = Modifier.fillMaxWidth(),
                label = { Text("Type your answer") },
                placeholder = { Text("Enter the exact missing word, term, or number") },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.Sentences,
                    imeAction = ImeAction.Done
                )
            )
        }

        ExamQuestionType.MATCH_THE_FOLLOWING -> {
            val rightChoices = question.matchRightChoices.ifEmpty { question.matchPairs.map { it.right } }
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    text = "Select the matching Column B item for each Column A row:",
                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                question.matchPairs.forEachIndexed { idx, pair ->
                    val chosen = currentAnswer.matchSelections[pair.left].orEmpty()
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = MaterialTheme.colorScheme.background,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Text(
                                text = "${idx + 1}. ${pair.left}",
                                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Bold),
                                color = MaterialTheme.colorScheme.onSurface
                            )
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                rightChoices.forEach { choice ->
                                    val selected = chosen == choice
                                    FilterChip(
                                        selected = selected,
                                        onClick = {
                                            onSelectMatch(pair.left, if (selected) "" else choice)
                                        },
                                        label = {
                                            Text(
                                                text = choice,
                                                style = MaterialTheme.typography.labelMedium
                                            )
                                        },
                                        colors = FilterChipDefaults.filterChipColors(
                                            selectedContainerColor = emerald.container,
                                            selectedLabelColor = emerald.accent
                                        )
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        ExamQuestionType.SHORT_ANSWER -> {
            OutlinedTextField(
                value = currentAnswer.selectedText,
                onValueChange = onSelectText,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(140.dp),
                label = { Text("Write your short answer") },
                placeholder = { Text("Explain clearly in 2–4 sentences...") },
                maxLines = 6,
                shape = RoundedCornerShape(14.dp),
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.Sentences
                )
            )
        }
    }
}

// =============================================================================
// 4. IMMEDIATE RESULT, DETAILED REVIEW & 3-DOCUMENT EXPORT / SHARE SCREEN
// =============================================================================

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun QuizTestResultScreen(
    uiState: StudentLearningZoneUiState,
    studentViewModel: StudentLearningZoneViewModel,
    onBackToSetup: () -> Unit
) {
    val session = uiState.quizTestSession
    val attempt = session.completedAttempt ?: return
    val paper = session.activePaper
    val emerald = studentAccentColors(StudentAccentTone.EMERALD)
    val context = LocalContext.current

    var pendingExportDocType by remember { mutableStateOf(ExamExportDocType.RESULT_REPORT) }

    val pdfCreateLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument(ExportFormat.PDF.mimeType)
    ) { uri ->
        if (uri != null) {
            studentViewModel.exportExamDocumentToUri(uri, pendingExportDocType, ExportFormat.PDF)
        } else {
            studentViewModel.onExamExportCancelled(ExportFormat.PDF)
        }
    }

    val docxCreateLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument(ExportFormat.DOCX.mimeType)
    ) { uri ->
        if (uri != null) {
            studentViewModel.exportExamDocumentToUri(uri, pendingExportDocType, ExportFormat.DOCX)
        } else {
            studentViewModel.onExamExportCancelled(ExportFormat.DOCX)
        }
    }

    val launchExamExport: (ExamExportDocType, ExportFormat) -> Unit = { docType, format ->
        pendingExportDocType = docType
        val suggestedName = AnswerExportComposer.buildSuggestedFileName(
            title = "${attempt.title}_${docType.filePrefix}",
            format = format
        )
        runCatching {
            when (format) {
                ExportFormat.PDF -> pdfCreateLauncher.launch(suggestedName)
                ExportFormat.DOCX -> docxCreateLauncher.launch(suggestedName)
            }
        }.onFailure {
            studentViewModel.exportExamDocumentToDownloads(docType, format)
        }
    }

    val filteredEvaluations = remember(attempt.evaluations, session.reviewFilter) {
        when (session.reviewFilter) {
            ExamResultReviewFilter.ALL -> attempt.evaluations
            ExamResultReviewFilter.INCORRECT -> attempt.evaluations.filter {
                it.status != EvaluationStatus.CORRECT
            }
        }
    }

    val isUrduContent = attempt.language == LearningLanguageOption.URDU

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
                                contentDescription = "Back to Quiz Setup",
                                tint = MaterialTheme.colorScheme.onSurface
                            )
                        }
                    },
                    title = {
                        Text(
                            text = "Test Result & Review",
                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                            color = MaterialTheme.colorScheme.onSurface
                        )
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
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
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
                        modifier = Modifier.padding(12.dp)
                    )
                }
            }

            // Score Summary Hero Card
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.3.dp, emerald.border)
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Text(
                        text = attempt.title,
                        style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    Text(
                        text = attempt.subtitle,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        ScoreMetricTile(
                            label = "Score",
                            value = "${StudentQuizTestEngine.formatMarks(attempt.marksObtained)}/${StudentQuizTestEngine.formatMarks(attempt.totalMarks)}",
                            modifier = Modifier.weight(1f)
                        )
                        ScoreMetricTile(
                            label = "Percentage",
                            value = "${attempt.percentage}%",
                            modifier = Modifier.weight(1f)
                        )
                        ScoreMetricTile(
                            label = "Accuracy",
                            value = "${attempt.accuracyPercentage}%",
                            modifier = Modifier.weight(1f)
                        )
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        ScoreMetricTile(
                            label = "Correct",
                            value = "${attempt.correctCount}",
                            modifier = Modifier.weight(1f)
                        )
                        ScoreMetricTile(
                            label = "Incorrect",
                            value = "${attempt.incorrectCount}",
                            modifier = Modifier.weight(1f)
                        )
                        ScoreMetricTile(
                            label = "Skipped",
                            value = "${attempt.unansweredCount}",
                            modifier = Modifier.weight(1f)
                        )
                        ScoreMetricTile(
                            label = "Time",
                            value = StudentQuizTestEngine.formatDuration(attempt.timeTakenSeconds),
                            modifier = Modifier.weight(1.2f)
                        )
                    }

                    if (attempt.pendingEvaluationCount > 0) {
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = MaterialTheme.colorScheme.secondaryContainer,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = "${attempt.pendingEvaluationCount} short-answer question(s) are marked Pending AI Evaluation. Compare them with the model answers below.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSecondaryContainer,
                                modifier = Modifier.padding(10.dp)
                            )
                        }
                    }

                    // Primary Retry / New Test Buttons
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        if (paper != null && paper.questions.isNotEmpty()) {
                            Button(
                                onClick = { studentViewModel.retrySameTest() },
                                modifier = Modifier.weight(1f),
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
                                Text("Retry Test", fontWeight = FontWeight.Bold)
                            }
                        }
                        OutlinedButton(
                            onClick = onBackToSetup,
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Text("Generate New Test", fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }

            // Export & Share Panel (PDF & Word for all 3 Document Types)
            StudentFormCardSection(
                title = "Export & Share Documents (PDF & Word)",
                subtitle = "Save A4 printable documents via Android storage or share directly using the Android Sharesheet."
            ) {
                if (session.isExporting) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        modifier = Modifier.padding(vertical = 8.dp)
                    ) {
                        CircularProgressIndicator(
                            color = emerald.accent,
                            strokeWidth = 2.5.dp,
                            modifier = Modifier.size(20.dp)
                        )
                        Text(
                            text = "Exporting ${session.activeExportDocType?.label ?: "document"}...",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                    }
                }

                if (session.lastExportResult != null) {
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
                                .padding(10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "Export Ready",
                                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
                                    color = emerald.accent
                                )
                                Text(
                                    text = exported.fileName,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurface,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                            FilledTonalButton(
                                onClick = {
                                    val shareIntent = studentViewModel.buildExamShareIntent(exported)
                                    if (shareIntent != null) {
                                        runCatching {
                                            context.startActivity(
                                                Intent.createChooser(shareIntent, "Share ${exported.fileName}")
                                            )
                                        }
                                    }
                                },
                                shape = RoundedCornerShape(10.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.Share,
                                    contentDescription = null,
                                    modifier = Modifier.size(16.dp)
                                )
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Share", fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                    Spacer(modifier = Modifier.height(10.dp))
                }

                if (!session.exportErrorMessage.isNullOrBlank()) {
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = MaterialTheme.colorScheme.errorContainer,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(bottom = 10.dp)
                    ) {
                        Text(
                            text = session.exportErrorMessage,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onErrorContainer,
                            modifier = Modifier.padding(10.dp)
                        )
                    }
                }

                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    ExamExportDocType.entries.forEach { docType ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                text = docType.label,
                                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                                color = MaterialTheme.colorScheme.onSurface,
                                modifier = Modifier.weight(1f)
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                OutlinedButton(
                                    onClick = { launchExamExport(docType, ExportFormat.PDF) },
                                    enabled = !session.isExporting,
                                    shape = RoundedCornerShape(10.dp)
                                ) {
                                    Text("PDF", fontWeight = FontWeight.SemiBold)
                                }
                                OutlinedButton(
                                    onClick = { launchExamExport(docType, ExportFormat.DOCX) },
                                    enabled = !session.isExporting,
                                    shape = RoundedCornerShape(10.dp)
                                ) {
                                    Text("Word", fontWeight = FontWeight.SemiBold)
                                }
                            }
                        }
                    }
                }
            }

            // Question-by-Question Review Header + Filter
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Detailed Review (${filteredEvaluations.size})",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                    color = MaterialTheme.colorScheme.onBackground
                )
            }

            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ExamResultReviewFilter.entries.forEach { filter ->
                    val selected = session.reviewFilter == filter
                    FilterChip(
                        selected = selected,
                        onClick = { studentViewModel.setExamResultReviewFilter(filter) },
                        label = {
                            Text(
                                text = filter.label,
                                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium
                            )
                        },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = emerald.container,
                            selectedLabelColor = emerald.accent
                        )
                    )
                }
            }

            if (filteredEvaluations.isEmpty()) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = emerald.container,
                    border = BorderStroke(1.dp, emerald.border),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "Excellent! No incorrect or unanswered questions to review.",
                        style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = emerald.accent,
                        modifier = Modifier.padding(14.dp)
                    )
                }
            } else {
                filteredEvaluations.forEach { evaluation ->
                    QuestionEvaluationCard(
                        evaluation = evaluation,
                        isUrdu = isUrduContent
                    )
                }
            }

            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}

@Composable
private fun ScoreMetricTile(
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
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 10.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(
                text = value,
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Spacer(modifier = Modifier.height(2.dp))
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1
            )
        }
    }
}

@Composable
private fun QuestionEvaluationCard(
    evaluation: QuestionEvaluation,
    isUrdu: Boolean
) {
    val emerald = studentAccentColors(StudentAccentTone.EMERALD)
    val statusBg = when (evaluation.status) {
        EvaluationStatus.CORRECT -> emerald.container
        EvaluationStatus.INCORRECT -> MaterialTheme.colorScheme.errorContainer
        EvaluationStatus.UNANSWERED, EvaluationStatus.PARTIAL, EvaluationStatus.PENDING_AI_EVALUATION ->
            MaterialTheme.colorScheme.secondaryContainer
    }
    val statusFg = when (evaluation.status) {
        EvaluationStatus.CORRECT -> emerald.accent
        EvaluationStatus.INCORRECT -> MaterialTheme.colorScheme.error
        EvaluationStatus.UNANSWERED, EvaluationStatus.PARTIAL, EvaluationStatus.PENDING_AI_EVALUATION ->
            MaterialTheme.colorScheme.onSecondaryContainer
    }

    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Surface(shape = RoundedCornerShape(8.dp), color = statusBg) {
                    Text(
                        text = "Q${evaluation.questionNumber} · ${evaluation.status.displayLabel}",
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
                        color = statusFg,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                    )
                }
                Text(
                    text = "${StudentQuizTestEngine.formatMarks(evaluation.marksAwarded)} / ${StudentQuizTestEngine.formatMarks(evaluation.maxMarks)} marks",
                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = statusFg
                )
            }

            val dir = if (isUrdu) LayoutDirection.Rtl else LayoutDirection.Ltr
            CompositionLocalProvider(LocalLayoutDirection provides dir) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    MarkdownMessageText(
                        markdown = evaluation.questionText,
                        textColor = MaterialTheme.colorScheme.onSurface,
                        isUserBubble = false,
                        isStreaming = false,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Text(
                        text = "Your Answer: ${evaluation.studentAnswerDisplay}",
                        style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                        color = statusFg
                    )
                    Text(
                        text = "Correct Answer: ${evaluation.correctAnswerDisplay}",
                        style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                        color = emerald.accent
                    )
                    if (evaluation.evaluationNote.isNotBlank()) {
                        Text(
                            text = evaluation.evaluationNote,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.5f))
                    Text(
                        text = "Explanation:",
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    MarkdownMessageText(
                        markdown = evaluation.explanation,
                        textColor = MaterialTheme.colorScheme.onSurfaceVariant,
                        isUserBubble = false,
                        isStreaming = false,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }
        }
    }
}
