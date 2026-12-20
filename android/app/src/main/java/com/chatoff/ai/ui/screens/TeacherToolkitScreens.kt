package com.chatoff.ai.ui.screens

import android.content.Intent
import androidx.annotation.DrawableRes
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.heightIn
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
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chatoff.ai.R
import com.chatoff.ai.ai.TeacherToolkitPrompts
import com.chatoff.ai.ai.ToolkitPromptRequest
import com.chatoff.ai.ai.ToolkitValidationResult
import com.chatoff.ai.domain.model.TeacherToolkitMeta
import com.chatoff.ai.domain.model.TeacherToolkitModule
import com.chatoff.ai.domain.model.TeacherToolkitSavedItem
import com.chatoff.ai.export.ExportedDocumentResult
import com.chatoff.ai.ui.components.MarkdownMessageText
import com.chatoff.ai.ui.viewmodel.ExportUiState
import com.chatoff.ai.ui.viewmodel.TeacherToolkitSessionState
import org.json.JSONObject
import java.text.DateFormat
import java.util.Date

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TeacherToolkitDashboardScreen(
    savedItems: List<TeacherToolkitSavedItem> = emptyList(),
    onBackToHome: () -> Unit,
    onOpenSettings: () -> Unit,
    onSelectModule: (TeacherToolkitModule) -> Unit
) {
    val savedCounts = remember(savedItems) {
        savedItems.groupingBy { it.module }.eachCount()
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
                        IconButton(onClick = onBackToHome) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Outlined.ArrowBack,
                                contentDescription = "Back to Home",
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
                                        color = MaterialTheme.colorScheme.primaryContainer,
                                        shape = RoundedCornerShape(10.dp)
                                    ),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    painter = painterResource(R.drawable.ic_teacher_toolkit),
                                    contentDescription = null,
                                    tint = MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                            Spacer(modifier = Modifier.width(10.dp))
                            Text(
                                text = TeacherToolkitMeta.TITLE,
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
                        IconButton(onClick = onOpenSettings) {
                            Icon(
                                imageVector = Icons.Outlined.Settings,
                                contentDescription = "Settings",
                                tint = MaterialTheme.colorScheme.onSurface
                            )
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
                .padding(horizontal = 16.dp, vertical = 20.dp)
        ) {
            Text(
                text = "CHATOFF AI · ${TeacherToolkitMeta.HOME_SUPPORTING_TEXT}",
                style = MaterialTheme.typography.labelMedium.copy(
                    fontWeight = FontWeight.SemiBold
                ),
                color = MaterialTheme.colorScheme.primary
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = TeacherToolkitMeta.TITLE,
                style = MaterialTheme.typography.headlineMedium.copy(
                    fontSize = 26.sp,
                    lineHeight = 31.sp,
                    letterSpacing = (-0.4).sp,
                    fontWeight = FontWeight.Bold
                ),
                color = MaterialTheme.colorScheme.onBackground
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = TeacherToolkitMeta.DASHBOARD_SUBTITLE,
                style = MaterialTheme.typography.bodyLarge.copy(
                    fontSize = 15.sp,
                    lineHeight = 22.sp
                ),
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            Spacer(modifier = Modifier.height(22.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Teaching Modules",
                    style = MaterialTheme.typography.titleSmall.copy(
                        fontWeight = FontWeight.SemiBold,
                        letterSpacing = 0.2.sp
                    ),
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Text(
                    text = "${TeacherToolkitModule.entries.size} modules",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            Spacer(modifier = Modifier.height(12.dp))

            BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
                val columns = when {
                    maxWidth >= 900.dp -> 3
                    maxWidth >= 600.dp -> 2
                    else -> 1
                }
                val cardSpacing = if (columns == 1) 12.dp else 14.dp

                if (columns == 1) {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(cardSpacing)
                    ) {
                        TeacherToolkitModule.entries.forEach { module ->
                            TeacherToolkitModuleCard(
                                module = module,
                                savedCount = savedCounts[module] ?: 0,
                                modifier = Modifier.fillMaxWidth(),
                                onClick = { onSelectModule(module) }
                            )
                        }
                    }
                } else {
                    val rows = TeacherToolkitModule.entries.chunked(columns)
                    Column(verticalArrangement = Arrangement.spacedBy(cardSpacing)) {
                        rows.forEach { rowModules ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(IntrinsicSize.Max),
                                horizontalArrangement = Arrangement.spacedBy(cardSpacing)
                            ) {
                                rowModules.forEach { module ->
                                    TeacherToolkitModuleCard(
                                        module = module,
                                        savedCount = savedCounts[module] ?: 0,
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
private fun TeacherToolkitModuleCard(
    module: TeacherToolkitModule,
    savedCount: Int,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    Card(
        onClick = onClick,
        modifier = modifier.defaultMinSize(minHeight = 152.dp),
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp, pressedElevation = 0.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(18.dp),
            verticalArrangement = Arrangement.Top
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
                            color = MaterialTheme.colorScheme.primaryContainer,
                            shape = RoundedCornerShape(14.dp)
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        painter = painterResource(teacherToolkitModuleIconRes(module)),
                        contentDescription = module.title,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(24.dp)
                    )
                }
                Icon(
                    imageVector = Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier
                        .padding(top = 2.dp)
                        .size(20.dp)
                )
            }

            Spacer(modifier = Modifier.height(14.dp))

            Text(
                text = module.title,
                style = MaterialTheme.typography.titleMedium.copy(
                    fontWeight = FontWeight.SemiBold,
                    lineHeight = 21.sp
                ),
                color = MaterialTheme.colorScheme.onSurface
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = module.description,
                style = MaterialTheme.typography.bodyMedium.copy(
                    fontSize = 13.5.sp,
                    lineHeight = 20.sp
                ),
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            if (savedCount > 0) {
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = "$savedCount saved",
                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = MaterialTheme.colorScheme.primary
                )
            }
        }
    }
}

private data class ToolkitModuleCallbacks(
    val sessionState: TeacherToolkitSessionState,
    val savedItems: List<TeacherToolkitSavedItem>,
    val exportUiState: ExportUiState,
    val isDeviceOnline: Boolean,
    val onBackToToolkit: () -> Unit,
    val onGenerate: (ToolkitPromptRequest) -> Unit,
    val onStopGeneration: () -> Unit,
    val onUpdateDraft: (String, String) -> Unit,
    val onSaveItem: (String, String, String, String) -> Unit,
    val onOpenSavedItem: (TeacherToolkitSavedItem) -> Unit,
    val onDeleteSavedItem: (String) -> Unit,
    val onClearStatus: () -> Unit,
    val onExportPdf: (String, String, String) -> Unit,
    val onExportDocx: (String, String, String) -> Unit,
    val onBuildShareIntent: (ExportedDocumentResult) -> Intent?,
    val onClearExportState: () -> Unit
)

@Composable
fun TeacherToolkitModuleEntryScreen(
    module: TeacherToolkitModule,
    sessionState: TeacherToolkitSessionState = TeacherToolkitSessionState(activeModule = module),
    savedItems: List<TeacherToolkitSavedItem> = emptyList(),
    exportUiState: ExportUiState = ExportUiState(),
    isDeviceOnline: Boolean = true,
    onBackToToolkit: () -> Unit,
    onGenerate: (ToolkitPromptRequest) -> Unit = {},
    onStopGeneration: () -> Unit = {},
    onUpdateDraft: (String, String) -> Unit = { _, _ -> },
    onSaveItem: (String, String, String, String) -> Unit = { _, _, _, _ -> },
    onOpenSavedItem: (TeacherToolkitSavedItem) -> Unit = {},
    onDeleteSavedItem: (String) -> Unit = {},
    onClearStatus: () -> Unit = {},
    onExportPdf: (String, String, String) -> Unit = { _, _, _ -> },
    onExportDocx: (String, String, String) -> Unit = { _, _, _ -> },
    onBuildShareIntent: (ExportedDocumentResult) -> Intent? = { null },
    onClearExportState: () -> Unit = {}
) {
    val callbacks = ToolkitModuleCallbacks(
        sessionState = sessionState,
        savedItems = savedItems,
        exportUiState = exportUiState,
        isDeviceOnline = isDeviceOnline,
        onBackToToolkit = onBackToToolkit,
        onGenerate = onGenerate,
        onStopGeneration = onStopGeneration,
        onUpdateDraft = onUpdateDraft,
        onSaveItem = onSaveItem,
        onOpenSavedItem = onOpenSavedItem,
        onDeleteSavedItem = onDeleteSavedItem,
        onClearStatus = onClearStatus,
        onExportPdf = onExportPdf,
        onExportDocx = onExportDocx,
        onBuildShareIntent = onBuildShareIntent,
        onClearExportState = onClearExportState
    )
    when (module) {
        TeacherToolkitModule.LESSON_PLAN_CREATOR -> LessonPlanCreatorScreen(callbacks)
        TeacherToolkitModule.WORKSHEET_GENERATOR -> WorksheetGeneratorScreen(callbacks)
        TeacherToolkitModule.QUESTION_PAPER_GENERATOR -> QuestionPaperGeneratorScreen(callbacks)
        TeacherToolkitModule.TEACHING_ASSISTANT -> TeachingAssistantScreen(callbacks)
        TeacherToolkitModule.ASSESSMENT_EVALUATION -> AssessmentEvaluationScreen(callbacks)
        TeacherToolkitModule.ACADEMIC_PLANNER -> AcademicPlannerScreen(callbacks)
    }
}

@Composable
private fun LessonPlanCreatorScreen(cb: ToolkitModuleCallbacks) {
    var classGrade by rememberSaveable { mutableStateOf("") }
    var subject by rememberSaveable { mutableStateOf("") }
    var topic by rememberSaveable { mutableStateOf("") }
    var duration by rememberSaveable { mutableStateOf("45 minutes") }
    var learningObjectives by rememberSaveable { mutableStateOf("") }
    var additionalNotes by rememberSaveable { mutableStateOf("") }
    var validationError by remember { mutableStateOf<String?>(null) }

    val buildValidation = {
        TeacherToolkitPrompts.validateLessonPlan(
            classGrade = classGrade,
            subject = subject,
            topic = topic,
            duration = duration,
            learningObjectives = learningObjectives,
            additionalNotes = additionalNotes
        )
    }

    TeacherToolkitWorkingShell(
        module = TeacherToolkitModule.LESSON_PLAN_CREATOR,
        cb = cb,
        validationError = validationError,
        onTriggerGenerate = {
            when (val res = buildValidation()) {
                is ToolkitValidationResult.Invalid -> validationError = res.message
                is ToolkitValidationResult.Valid -> {
                    validationError = null
                    cb.onGenerate(res.request)
                }
            }
        },
        onRestoreSavedInputs = { item ->
            parseJsonSafely(item.inputsJson)?.let { obj ->
                classGrade = obj.optString("classGrade", classGrade)
                subject = obj.optString("subject", subject)
                topic = obj.optString("topic", topic)
                duration = obj.optString("duration", duration)
                learningObjectives = obj.optString("learningObjectives", learningObjectives)
                additionalNotes = obj.optString("additionalNotes", additionalNotes)
            }
            validationError = null
        },
        currentInputsJsonProvider = {
            JSONObject().apply {
                put("classGrade", classGrade.trim())
                put("subject", subject.trim())
                put("topic", topic.trim())
                put("duration", duration.trim())
                put("learningObjectives", learningObjectives.trim())
                put("additionalNotes", additionalNotes.trim())
            }.toString()
        }
    ) {
        ToolkitField("Class / Grade *", classGrade, { classGrade = it }, "e.g., Grade 8 or Class 10")
        ToolkitField("Subject *", subject, { subject = it }, "e.g., Biology, Mathematics")
        ToolkitField("Lesson Topic *", topic, { topic = it }, "e.g., Photosynthesis & Leaf Structure")
        ToolkitField("Duration *", duration, { duration = it }, "e.g., 45 minutes")
        ToolkitField(
            label = "Learning Objectives *",
            value = learningObjectives,
            onValueChange = { learningObjectives = it },
            placeholder = "List 2-4 measurable goals students should achieve by the end of the lesson.",
            singleLine = false,
            minLines = 3
        )
        ToolkitField(
            label = "Additional Notes (Optional)",
            value = additionalNotes,
            onValueChange = { additionalNotes = it },
            placeholder = "Available lab equipment, student ability mix, or curriculum board.",
            singleLine = false,
            minLines = 2
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun WorksheetGeneratorScreen(cb: ToolkitModuleCallbacks) {
    var classGrade by rememberSaveable { mutableStateOf("") }
    var subject by rememberSaveable { mutableStateOf("") }
    var topic by rememberSaveable { mutableStateOf("") }
    var difficulty by rememberSaveable { mutableStateOf("Medium") }
    var questionCount by rememberSaveable { mutableStateOf("10") }
    var includeAnswerKey by rememberSaveable { mutableStateOf(true) }
    var additionalNotes by rememberSaveable { mutableStateOf("") }
    var validationError by remember { mutableStateOf<String?>(null) }

    val buildValidation = {
        TeacherToolkitPrompts.validateWorksheet(
            classGrade = classGrade,
            subject = subject,
            topic = topic,
            difficulty = difficulty,
            questionCountText = questionCount,
            includeAnswerKey = includeAnswerKey,
            additionalNotes = additionalNotes
        )
    }

    TeacherToolkitWorkingShell(
        module = TeacherToolkitModule.WORKSHEET_GENERATOR,
        cb = cb,
        validationError = validationError,
        onTriggerGenerate = {
            when (val res = buildValidation()) {
                is ToolkitValidationResult.Invalid -> validationError = res.message
                is ToolkitValidationResult.Valid -> {
                    validationError = null
                    cb.onGenerate(res.request)
                }
            }
        },
        onRestoreSavedInputs = { item ->
            parseJsonSafely(item.inputsJson)?.let { obj ->
                classGrade = obj.optString("classGrade", classGrade)
                subject = obj.optString("subject", subject)
                topic = obj.optString("topic", topic)
                difficulty = obj.optString("difficulty", difficulty)
                questionCount = obj.optInt("questionCount", 10).toString()
                includeAnswerKey = obj.optBoolean("includeAnswerKey", true)
                additionalNotes = obj.optString("additionalNotes", additionalNotes)
            }
            validationError = null
        },
        currentInputsJsonProvider = {
            JSONObject().apply {
                put("classGrade", classGrade.trim())
                put("subject", subject.trim())
                put("topic", topic.trim())
                put("difficulty", difficulty)
                put("questionCount", questionCount.trim().toIntOrNull() ?: 10)
                put("includeAnswerKey", includeAnswerKey)
                put("additionalNotes", additionalNotes.trim())
            }.toString()
        }
    ) {
        ToolkitField("Class / Grade *", classGrade, { classGrade = it }, "e.g., Grade 7")
        ToolkitField("Subject *", subject, { subject = it }, "e.g., Mathematics")
        ToolkitField("Topic *", topic, { topic = it }, "e.g., Linear Equations in One Variable")

        Text(
            text = "Difficulty *",
            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
            color = MaterialTheme.colorScheme.onSurface
        )
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            TeacherToolkitPrompts.WORKSHEET_DIFFICULTIES.forEach { option ->
                FilterChip(
                    selected = difficulty == option,
                    onClick = { difficulty = option },
                    label = { Text(option) }
                )
            }
        }

        ToolkitField(
            label = "Question Count (1-40) *",
            value = questionCount,
            onValueChange = { questionCount = it.filter { ch -> ch.isDigit() } },
            placeholder = "10",
            keyboardType = KeyboardType.Number
        )

        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = "Include Teacher Answer Key",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurface
            )
            Switch(
                checked = includeAnswerKey,
                onCheckedChange = { includeAnswerKey = it }
            )
        }

        ToolkitField(
            label = "Special Instructions (Optional)",
            value = additionalNotes,
            onValueChange = { additionalNotes = it },
            placeholder = "e.g., Include word problems or fill-in-the-blanks.",
            singleLine = false,
            minLines = 2
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun QuestionPaperGeneratorScreen(cb: ToolkitModuleCallbacks) {
    var classGrade by rememberSaveable { mutableStateOf("") }
    var subject by rememberSaveable { mutableStateOf("") }
    var chapters by rememberSaveable { mutableStateOf("") }
    var totalMarks by rememberSaveable { mutableStateOf("50") }
    var duration by rememberSaveable { mutableStateOf("2 hours") }
    var selectedTypes by rememberSaveable { mutableStateOf(listOf("MCQs", "Short Answer", "Long Answer")) }
    var includeMarkingScheme by rememberSaveable { mutableStateOf(true) }
    var validationError by remember { mutableStateOf<String?>(null) }

    val buildValidation = {
        TeacherToolkitPrompts.validateQuestionPaper(
            classGrade = classGrade,
            subject = subject,
            chapters = chapters,
            totalMarksText = totalMarks,
            duration = duration,
            questionTypes = selectedTypes,
            includeMarkingScheme = includeMarkingScheme
        )
    }

    TeacherToolkitWorkingShell(
        module = TeacherToolkitModule.QUESTION_PAPER_GENERATOR,
        cb = cb,
        validationError = validationError,
        onTriggerGenerate = {
            when (val res = buildValidation()) {
                is ToolkitValidationResult.Invalid -> validationError = res.message
                is ToolkitValidationResult.Valid -> {
                    validationError = null
                    cb.onGenerate(res.request)
                }
            }
        },
        onRestoreSavedInputs = { item ->
            parseJsonSafely(item.inputsJson)?.let { obj ->
                classGrade = obj.optString("classGrade", classGrade)
                subject = obj.optString("subject", subject)
                chapters = obj.optString("chapters", chapters)
                totalMarks = obj.optInt("totalMarks", 50).toString()
                duration = obj.optString("duration", duration)
                includeMarkingScheme = obj.optBoolean("includeMarkingScheme", true)
                val arr = obj.optJSONArray("questionTypes")
                if (arr != null && arr.length() > 0) {
                    val list = mutableListOf<String>()
                    for (i in 0 until arr.length()) {
                        arr.optString(i).takeIf { it.isNotBlank() }?.let { list.add(it) }
                    }
                    if (list.isNotEmpty()) selectedTypes = list
                }
            }
            validationError = null
        },
        currentInputsJsonProvider = {
            JSONObject().apply {
                put("classGrade", classGrade.trim())
                put("subject", subject.trim())
                put("chapters", chapters.trim())
                put("totalMarks", totalMarks.trim().toIntOrNull() ?: 50)
                put("duration", duration.trim())
                put("questionTypes", org.json.JSONArray(selectedTypes))
                put("includeMarkingScheme", includeMarkingScheme)
            }.toString()
        }
    ) {
        ToolkitField("Class / Grade *", classGrade, { classGrade = it }, "e.g., Grade 10")
        ToolkitField("Subject *", subject, { subject = it }, "e.g., Physics")
        ToolkitField(
            label = "Chapters / Units Covered *",
            value = chapters,
            onValueChange = { chapters = it },
            placeholder = "e.g., Ch 1: Light Reflection & Refraction, Ch 2: Electricity",
            singleLine = false,
            minLines = 2
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Box(modifier = Modifier.weight(1f)) {
                ToolkitField(
                    label = "Total Marks *",
                    value = totalMarks,
                    onValueChange = { totalMarks = it.filter { ch -> ch.isDigit() } },
                    placeholder = "50",
                    keyboardType = KeyboardType.Number
                )
            }
            Box(modifier = Modifier.weight(1f)) {
                ToolkitField(
                    label = "Duration *",
                    value = duration,
                    onValueChange = { duration = it },
                    placeholder = "2 hours"
                )
            }
        }

        Text(
            text = "Question Types *",
            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
            color = MaterialTheme.colorScheme.onSurface
        )
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            TeacherToolkitPrompts.QUESTION_PAPER_TYPES.forEach { typeLabel ->
                val isSelected = selectedTypes.contains(typeLabel)
                FilterChip(
                    selected = isSelected,
                    onClick = {
                        selectedTypes = if (isSelected) {
                            selectedTypes.filterNot { it == typeLabel }
                        } else {
                            selectedTypes + typeLabel
                        }
                    },
                    label = { Text(typeLabel) }
                )
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = "Include Marking Scheme & Model Answers",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurface
            )
            Switch(
                checked = includeMarkingScheme,
                onCheckedChange = { includeMarkingScheme = it }
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TeachingAssistantScreen(cb: ToolkitModuleCallbacks) {
    var topicOrProblem by rememberSaveable { mutableStateOf("") }
    var classGrade by rememberSaveable { mutableStateOf("") }
    var subject by rememberSaveable { mutableStateOf("") }
    var supportFocus by rememberSaveable { mutableStateOf("Complete Teaching Guide") }
    var validationError by remember { mutableStateOf<String?>(null) }

    val buildValidation = {
        TeacherToolkitPrompts.validateTeachingAssistant(
            topicOrProblem = topicOrProblem,
            classGrade = classGrade,
            subject = subject,
            supportFocus = supportFocus
        )
    }

    TeacherToolkitWorkingShell(
        module = TeacherToolkitModule.TEACHING_ASSISTANT,
        cb = cb,
        validationError = validationError,
        onTriggerGenerate = {
            when (val res = buildValidation()) {
                is ToolkitValidationResult.Invalid -> validationError = res.message
                is ToolkitValidationResult.Valid -> {
                    validationError = null
                    cb.onGenerate(res.request)
                }
            }
        },
        onRestoreSavedInputs = { item ->
            parseJsonSafely(item.inputsJson)?.let { obj ->
                topicOrProblem = obj.optString("topicOrProblem", topicOrProblem)
                classGrade = obj.optString("classGrade", classGrade)
                subject = obj.optString("subject", subject)
                supportFocus = obj.optString("supportFocus", supportFocus)
            }
            validationError = null
        },
        currentInputsJsonProvider = {
            JSONObject().apply {
                put("topicOrProblem", topicOrProblem.trim())
                put("classGrade", classGrade.trim())
                put("subject", subject.trim())
                put("supportFocus", supportFocus)
            }.toString()
        }
    ) {
        ToolkitField(
            label = "Teaching Topic or Classroom Problem *",
            value = topicOrProblem,
            onValueChange = { topicOrProblem = it },
            placeholder = "e.g., Students confuse mitosis and meiosis. How can I teach the difference clearly?",
            singleLine = false,
            minLines = 3
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Box(modifier = Modifier.weight(1f)) {
                ToolkitField("Class (Optional)", classGrade, { classGrade = it }, "e.g., Grade 9")
            }
            Box(modifier = Modifier.weight(1f)) {
                ToolkitField("Subject (Optional)", subject, { subject = it }, "e.g., Biology")
            }
        }
        Text(
            text = "Support Focus",
            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
            color = MaterialTheme.colorScheme.onSurface
        )
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            TeacherToolkitPrompts.TEACHING_SUPPORT_FOCUSES.forEach { focusOption ->
                FilterChip(
                    selected = supportFocus == focusOption,
                    onClick = { supportFocus = focusOption },
                    label = { Text(focusOption) }
                )
            }
        }
    }
}

@Composable
private fun AssessmentEvaluationScreen(cb: ToolkitModuleCallbacks) {
    var subjectAndTopic by rememberSaveable { mutableStateOf("") }
    var studentName by rememberSaveable { mutableStateOf("") }
    var maxMarks by rememberSaveable { mutableStateOf("10") }
    var answerKeyOrCriteria by rememberSaveable { mutableStateOf("") }
    var studentAnswer by rememberSaveable { mutableStateOf("") }
    var validationError by remember { mutableStateOf<String?>(null) }

    val buildValidation = {
        TeacherToolkitPrompts.validateAssessmentEvaluation(
            subjectAndTopic = subjectAndTopic,
            studentName = studentName,
            maxMarksText = maxMarks,
            answerKeyOrCriteria = answerKeyOrCriteria,
            studentAnswer = studentAnswer
        )
    }

    TeacherToolkitWorkingShell(
        module = TeacherToolkitModule.ASSESSMENT_EVALUATION,
        cb = cb,
        validationError = validationError,
        onTriggerGenerate = {
            when (val res = buildValidation()) {
                is ToolkitValidationResult.Invalid -> validationError = res.message
                is ToolkitValidationResult.Valid -> {
                    validationError = null
                    cb.onGenerate(res.request)
                }
            }
        },
        onRestoreSavedInputs = { item ->
            parseJsonSafely(item.inputsJson)?.let { obj ->
                subjectAndTopic = obj.optString("subjectAndTopic", subjectAndTopic)
                studentName = obj.optString("studentName", studentName)
                maxMarks = obj.optInt("maxMarks", 10).toString()
                answerKeyOrCriteria = obj.optString("answerKeyOrCriteria", answerKeyOrCriteria)
                studentAnswer = obj.optString("studentAnswer", studentAnswer)
            }
            validationError = null
        },
        currentInputsJsonProvider = {
            JSONObject().apply {
                put("subjectAndTopic", subjectAndTopic.trim())
                put("studentName", studentName.trim())
                put("maxMarks", maxMarks.trim().toIntOrNull() ?: 10)
                put("answerKeyOrCriteria", answerKeyOrCriteria.trim())
                put("studentAnswer", studentAnswer.trim())
            }.toString()
        }
    ) {
        ToolkitField("Subject / Topic (Optional)", subjectAndTopic, { subjectAndTopic = it }, "e.g., Grade 9 Science — Osmosis")
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Box(modifier = Modifier.weight(1f)) {
                ToolkitField("Student Name (Optional)", studentName, { studentName = it }, "e.g., Amina K.")
            }
            Box(modifier = Modifier.weight(1f)) {
                ToolkitField(
                    label = "Max Marks *",
                    value = maxMarks,
                    onValueChange = { maxMarks = it.filter { ch -> ch.isDigit() } },
                    placeholder = "10",
                    keyboardType = KeyboardType.Number
                )
            }
        }
        ToolkitField(
            label = "Answer Key / Marking Criteria *",
            value = answerKeyOrCriteria,
            onValueChange = { answerKeyOrCriteria = it },
            placeholder = "Enter expected key points and mark allocation (e.g., 2 marks definition, 3 marks diagram/example).",
            singleLine = false,
            minLines = 3
        )
        ToolkitField(
            label = "Student Answer *",
            value = studentAnswer,
            onValueChange = { studentAnswer = it },
            placeholder = "Paste or type the student's written answer here for transparent grading.",
            singleLine = false,
            minLines = 4
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AcademicPlannerScreen(cb: ToolkitModuleCallbacks) {
    var academicYear by rememberSaveable { mutableStateOf("2025-2026") }
    var classGrade by rememberSaveable { mutableStateOf("") }
    var subjects by rememberSaveable { mutableStateOf("") }
    var availableTeachingDays by rememberSaveable { mutableStateOf("90") }
    var planScope by rememberSaveable { mutableStateOf("Full Academic Year") }
    var syllabusTopics by rememberSaveable { mutableStateOf("") }
    var validationError by remember { mutableStateOf<String?>(null) }

    val buildValidation = {
        TeacherToolkitPrompts.validateAcademicPlanner(
            academicYear = academicYear,
            classGrade = classGrade,
            subjects = subjects,
            syllabusTopics = syllabusTopics,
            availableDaysText = availableTeachingDays,
            planScope = planScope
        )
    }

    TeacherToolkitWorkingShell(
        module = TeacherToolkitModule.ACADEMIC_PLANNER,
        cb = cb,
        validationError = validationError,
        onTriggerGenerate = {
            when (val res = buildValidation()) {
                is ToolkitValidationResult.Invalid -> validationError = res.message
                is ToolkitValidationResult.Valid -> {
                    validationError = null
                    cb.onGenerate(res.request)
                }
            }
        },
        onRestoreSavedInputs = { item ->
            parseJsonSafely(item.inputsJson)?.let { obj ->
                academicYear = obj.optString("academicYear", academicYear)
                classGrade = obj.optString("classGrade", classGrade)
                subjects = obj.optString("subjects", subjects)
                syllabusTopics = obj.optString("syllabusTopics", syllabusTopics)
                availableTeachingDays = obj.optInt("availableTeachingDays", 90).toString()
                planScope = obj.optString("planScope", planScope)
            }
            validationError = null
        },
        currentInputsJsonProvider = {
            JSONObject().apply {
                put("academicYear", academicYear.trim())
                put("classGrade", classGrade.trim())
                put("subjects", subjects.trim())
                put("syllabusTopics", syllabusTopics.trim())
                put("availableTeachingDays", availableTeachingDays.trim().toIntOrNull() ?: 90)
                put("planScope", planScope)
            }.toString()
        }
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Box(modifier = Modifier.weight(1f)) {
                ToolkitField("Academic Year *", academicYear, { academicYear = it }, "e.g., 2025-2026")
            }
            Box(modifier = Modifier.weight(1f)) {
                ToolkitField(
                    label = "Teaching Days *",
                    value = availableTeachingDays,
                    onValueChange = { availableTeachingDays = it.filter { ch -> ch.isDigit() } },
                    placeholder = "90",
                    keyboardType = KeyboardType.Number
                )
            }
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Box(modifier = Modifier.weight(1f)) {
                ToolkitField("Class (Optional)", classGrade, { classGrade = it }, "e.g., Grade 10")
            }
            Box(modifier = Modifier.weight(1f)) {
                ToolkitField("Subjects *", subjects, { subjects = it }, "e.g., Physics, Chemistry")
            }
        }
        Text(
            text = "Planning Scope",
            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
            color = MaterialTheme.colorScheme.onSurface
        )
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            TeacherToolkitPrompts.ACADEMIC_PLAN_SCOPES.forEach { scopeOption ->
                FilterChip(
                    selected = planScope == scopeOption,
                    onClick = { planScope = scopeOption },
                    label = { Text(scopeOption) }
                )
            }
        }
        ToolkitField(
            label = "Syllabus Topics / Chapters *",
            value = syllabusTopics,
            onValueChange = { syllabusTopics = it },
            placeholder = "List chapters or units to schedule across your available teaching days.",
            singleLine = false,
            minLines = 4
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun TeacherToolkitWorkingShell(
    module: TeacherToolkitModule,
    cb: ToolkitModuleCallbacks,
    validationError: String?,
    onTriggerGenerate: () -> Unit,
    onRestoreSavedInputs: (TeacherToolkitSavedItem) -> Unit,
    currentInputsJsonProvider: () -> String,
    formFields: @Composable () -> Unit
) {
    val activeSession = remember(cb.sessionState, module) {
        if (cb.sessionState.activeModule == module) cb.sessionState else TeacherToolkitSessionState(activeModule = module)
    }
    var isEditingMarkdown by remember(module) { mutableStateOf(false) }
    var copiedNotice by remember(module) { mutableStateOf(false) }
    val clipboardManager = LocalClipboardManager.current
    val context = LocalContext.current

    LaunchedEffect(activeSession.isGenerating) {
        if (activeSession.isGenerating) {
            isEditingMarkdown = false
        }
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
                        IconButton(onClick = cb.onBackToToolkit) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Outlined.ArrowBack,
                                contentDescription = "Back to Teacher Toolkit",
                                tint = MaterialTheme.colorScheme.primary
                            )
                        }
                    },
                    title = {
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .clickable(role = Role.Button, onClick = cb.onBackToToolkit)
                                .heightIn(min = 44.dp)
                                .padding(horizontal = 4.dp),
                            contentAlignment = Alignment.CenterStart
                        ) {
                            Text(
                                text = "Back to Teacher Toolkit",
                                style = MaterialTheme.typography.labelLarge.copy(
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.SemiBold
                                ),
                                color = MaterialTheme.colorScheme.primary,
                                maxLines = 1,
                                softWrap = false,
                                overflow = TextOverflow.Ellipsis
                            )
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
                .padding(horizontal = 16.dp, vertical = 18.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            // Module Header Card
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    verticalAlignment = Alignment.Top
                ) {
                    Box(
                        modifier = Modifier
                            .size(46.dp)
                            .background(
                                color = MaterialTheme.colorScheme.primaryContainer,
                                shape = RoundedCornerShape(13.dp)
                            ),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            painter = painterResource(teacherToolkitModuleIconRes(module)),
                            contentDescription = module.title,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(23.dp)
                        )
                    }
                    Spacer(modifier = Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = module.categoryLabel,
                            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                            color = MaterialTheme.colorScheme.primary
                        )
                        Spacer(modifier = Modifier.height(2.dp))
                        Text(
                            text = module.title,
                            style = MaterialTheme.typography.headlineSmall.copy(
                                fontSize = 20.sp,
                                lineHeight = 25.sp,
                                fontWeight = FontWeight.Bold
                            ),
                            color = MaterialTheme.colorScheme.onSurface
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = module.description,
                            style = MaterialTheme.typography.bodySmall.copy(
                                fontSize = 13.sp,
                                lineHeight = 19.sp
                            ),
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }

            // Input Form Card
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Text(
                        text = module.workspaceTitle,
                        style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                        color = MaterialTheme.colorScheme.onSurface
                    )

                    formFields()

                    if (!cb.isDeviceOnline) {
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = MaterialTheme.colorScheme.errorContainer,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = "You are offline. Reconnect to generate content with CHATOFF AI.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onErrorContainer,
                                modifier = Modifier.padding(12.dp)
                            )
                        }
                    }

                    val displayError = validationError ?: activeSession.errorMessage
                    if (!displayError.isNullOrBlank()) {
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
                                    text = displayError,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onErrorContainer,
                                    modifier = Modifier.weight(1f)
                                )
                                IconButton(
                                    onClick = cb.onClearStatus,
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

                    if (activeSession.isGenerating) {
                        OutlinedButton(
                            onClick = cb.onStopGeneration,
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp)
                        ) {
                            CircularProgressIndicator(
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("Stop Generating", fontWeight = FontWeight.SemiBold)
                        }
                    } else {
                        Button(
                            onClick = onTriggerGenerate,
                            enabled = cb.isDeviceOnline,
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp)
                        ) {
                            Text(
                                text = module.actionLabel,
                                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold)
                            )
                        }
                    }
                }
            }

            // Generated Output Preview & Editor Card
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    val hasContent = activeSession.content.isNotBlank()

                    if (!hasContent && !activeSession.isGenerating) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 16.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Text(
                                text = module.emptyStateHeadline,
                                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                                color = MaterialTheme.colorScheme.onSurface
                            )
                            Text(
                                text = module.emptyStateDetail,
                                style = MaterialTheme.typography.bodySmall.copy(lineHeight = 19.sp),
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    } else {
                        // Document Title Input + Preview / Edit Toggle
                        OutlinedTextField(
                            value = activeSession.title.ifBlank { module.title },
                            onValueChange = { newTitle ->
                                cb.onUpdateDraft(newTitle, activeSession.content)
                            },
                            label = { Text("Document Title") },
                            singleLine = true,
                            enabled = !activeSession.isGenerating,
                            modifier = Modifier.fillMaxWidth()
                        )

                        // Action Bar: Preview/Edit, Regenerate, Save, Copy, Export PDF, Export Word
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            FilterChip(
                                selected = isEditingMarkdown,
                                enabled = !activeSession.isGenerating,
                                onClick = { isEditingMarkdown = !isEditingMarkdown },
                                leadingIcon = {
                                    Icon(
                                        imageVector = if (isEditingMarkdown) Icons.Outlined.Check else Icons.Outlined.Edit,
                                        contentDescription = null,
                                        modifier = Modifier.size(16.dp)
                                    )
                                },
                                label = { Text(if (isEditingMarkdown) "Preview" else "Edit") }
                            )

                            FilledTonalButton(
                                onClick = onTriggerGenerate,
                                enabled = !activeSession.isGenerating && cb.isDeviceOnline,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.heightIn(min = 38.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.Refresh,
                                    contentDescription = null,
                                    modifier = Modifier.size(16.dp)
                                )
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Regenerate")
                            }

                            FilledTonalButton(
                                onClick = {
                                    cb.onSaveItem(
                                        activeSession.title.ifBlank { module.title },
                                        activeSession.subtitle,
                                        activeSession.inputsJson.ifBlank { currentInputsJsonProvider() },
                                        activeSession.content
                                    )
                                },
                                enabled = !activeSession.isGenerating && hasContent,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.heightIn(min = 38.dp)
                            ) {
                                Text(if (activeSession.activeSavedId != null) "Update Saved" else "Save")
                            }

                            OutlinedButton(
                                onClick = {
                                    clipboardManager.setText(AnnotatedString(activeSession.content))
                                    copiedNotice = true
                                },
                                enabled = hasContent,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.heightIn(min = 38.dp)
                            ) {
                                Text(if (copiedNotice) "Copied" else "Copy")
                            }

                            OutlinedButton(
                                onClick = {
                                    cb.onExportPdf(
                                        activeSession.title.ifBlank { module.title },
                                        activeSession.subtitle.ifBlank { module.title },
                                        activeSession.content
                                    )
                                },
                                enabled = !activeSession.isGenerating && hasContent && !cb.exportUiState.isExporting,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.heightIn(min = 38.dp)
                            ) {
                                Text("Export PDF")
                            }

                            OutlinedButton(
                                onClick = {
                                    cb.onExportDocx(
                                        activeSession.title.ifBlank { module.title },
                                        activeSession.subtitle.ifBlank { module.title },
                                        activeSession.content
                                    )
                                },
                                enabled = !activeSession.isGenerating && hasContent && !cb.exportUiState.isExporting,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.heightIn(min = 38.dp)
                            ) {
                                Text("Export Word")
                            }
                        }

                        // Status Banners (Saved / Export feedback)
                        if (!activeSession.statusMessage.isNullOrBlank()) {
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = MaterialTheme.colorScheme.primaryContainer,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    text = activeSession.statusMessage,
                                    style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium),
                                    color = MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.padding(10.dp)
                                )
                            }
                        }

                        if (cb.exportUiState.isExporting) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                CircularProgressIndicator(
                                    strokeWidth = 2.dp,
                                    modifier = Modifier.size(16.dp)
                                )
                                Text(
                                    text = "Exporting document...",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        } else if (cb.exportUiState.lastResult != null) {
                            val exported = cb.exportUiState.lastResult
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = MaterialTheme.colorScheme.primaryContainer,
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
                                        color = MaterialTheme.colorScheme.primary,
                                        modifier = Modifier.weight(1f),
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    TextButton(
                                        onClick = {
                                            cb.onBuildShareIntent(exported)?.let { intent ->
                                                runCatching {
                                                    context.startActivity(Intent.createChooser(intent, "Share ${exported.fileName}"))
                                                }
                                            }
                                        }
                                    ) {
                                        Icon(
                                            imageVector = Icons.Outlined.Share,
                                            contentDescription = "Share exported file",
                                            modifier = Modifier.size(16.dp)
                                        )
                                        Spacer(modifier = Modifier.width(4.dp))
                                        Text("Share")
                                    }
                                    IconButton(
                                        onClick = cb.onClearExportState,
                                        modifier = Modifier.size(28.dp)
                                    ) {
                                        Icon(
                                            imageVector = Icons.Outlined.Close,
                                            contentDescription = "Dismiss export banner",
                                            modifier = Modifier.size(16.dp)
                                        )
                                    }
                                }
                            }
                        } else if (!cb.exportUiState.errorMessage.isNullOrBlank()) {
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = MaterialTheme.colorScheme.errorContainer,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    text = cb.exportUiState.errorMessage,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onErrorContainer,
                                    modifier = Modifier.padding(10.dp)
                                )
                            }
                        }

                        HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)

                        if (activeSession.isGenerating && activeSession.content.isBlank()) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 20.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                CircularProgressIndicator(
                                    strokeWidth = 2.dp,
                                    modifier = Modifier.size(18.dp)
                                )
                                Text(
                                    text = "Generating ${module.savedItemLabel.lowercase()}...",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        } else if (isEditingMarkdown) {
                            OutlinedTextField(
                                value = activeSession.content,
                                onValueChange = { updated ->
                                    cb.onUpdateDraft(activeSession.title.ifBlank { module.title }, updated)
                                },
                                label = { Text("Editable Markdown Content") },
                                minLines = 10,
                                modifier = Modifier.fillMaxWidth()
                            )
                        } else {
                            MarkdownMessageText(
                                markdown = activeSession.content,
                                textColor = MaterialTheme.colorScheme.onSurface,
                                isUserBubble = false,
                                isStreaming = activeSession.isGenerating,
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                    }
                }
            }

            // Saved Items Card
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Saved ${module.savedItemLabel}s",
                            style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                            color = MaterialTheme.colorScheme.onSurface
                        )
                        Text(
                            text = "${cb.savedItems.size}",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }

                    if (cb.savedItems.isEmpty()) {
                        Text(
                            text = "Nothing saved yet. Generate and tap Save to reopen or export later.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    } else {
                        cb.savedItems.forEach { item ->
                            val isSelected = activeSession.activeSavedId == item.id
                            val dateLabel = remember(item.updatedAt) {
                                DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT)
                                    .format(Date(item.updatedAt))
                            }
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = if (isSelected) {
                                    MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f)
                                } else {
                                    MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f)
                                },
                                border = BorderStroke(
                                    1.dp,
                                    if (isSelected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline
                                ),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable {
                                            copiedNotice = false
                                            onRestoreSavedInputs(item)
                                            cb.onOpenSavedItem(item)
                                        }
                                        .padding(horizontal = 12.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = item.title,
                                            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                                            color = MaterialTheme.colorScheme.onSurface,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        if (item.subtitle.isNotBlank()) {
                                            Text(
                                                text = item.subtitle,
                                                style = MaterialTheme.typography.bodySmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }
                                        Text(
                                            text = dateLabel,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    IconButton(
                                        onClick = { cb.onDeleteSavedItem(item.id) }
                                    ) {
                                        Icon(
                                            imageVector = Icons.Outlined.Delete,
                                            contentDescription = "Delete saved item",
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

            // Footer Back Action
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.End
            ) {
                FilledTonalButton(
                    onClick = cb.onBackToToolkit,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.heightIn(min = 44.dp),
                    colors = ButtonDefaults.filledTonalButtonColors(
                        containerColor = MaterialTheme.colorScheme.primaryContainer,
                        contentColor = MaterialTheme.colorScheme.primary
                    )
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Outlined.ArrowBack,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = "Back to Teacher Toolkit",
                        style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                        maxLines = 1,
                        softWrap = false
                    )
                }
            }

            Spacer(modifier = Modifier.height(12.dp))
        }
    }
}

@Composable
private fun ToolkitField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    singleLine: Boolean = true,
    minLines: Int = 1,
    keyboardType: KeyboardType = KeyboardType.Text
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        placeholder = { Text(placeholder) },
        singleLine = singleLine,
        minLines = minLines,
        keyboardOptions = KeyboardOptions(keyboardType = keyboardType),
        shape = RoundedCornerShape(12.dp),
        modifier = Modifier.fillMaxWidth()
    )
}

private fun parseJsonSafely(raw: String): JSONObject? =
    runCatching { JSONObject(raw) }.getOrNull()

@DrawableRes
fun teacherToolkitModuleIconRes(module: TeacherToolkitModule): Int = when (module) {
    TeacherToolkitModule.LESSON_PLAN_CREATOR -> R.drawable.ic_teacher_lesson_plan
    TeacherToolkitModule.WORKSHEET_GENERATOR -> R.drawable.ic_document
    TeacherToolkitModule.QUESTION_PAPER_GENERATOR -> R.drawable.ic_teacher_question_paper
    TeacherToolkitModule.TEACHING_ASSISTANT -> R.drawable.ic_teacher_presentation
    TeacherToolkitModule.ASSESSMENT_EVALUATION -> R.drawable.ic_teacher_assessment
    TeacherToolkitModule.ACADEMIC_PLANNER -> R.drawable.ic_teacher_calendar
}
