package com.chatoff.ai.ui.components

import androidx.annotation.DrawableRes
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.Warning
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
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
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chatoff.ai.R
import com.chatoff.ai.domain.model.EducationBoardOption
import com.chatoff.ai.domain.model.EducationLevelOption
import com.chatoff.ai.domain.model.StudentAccentTone
import com.chatoff.ai.domain.model.StudentLearningZoneMeta
import com.chatoff.ai.domain.model.StudentLearningZoneModule
import com.chatoff.ai.ui.theme.LocalChatoffDarkTheme

/**
 * Canonical CHATOFF AI emerald accent tokens for Student Learning Zone.
 * Preserves the [StudentAccentTone] parameter for API compatibility while keeping
 * every Student Learning Zone screen harmonized with CHATOFF AI's emerald/mint identity
 * in both Light and Dark themes.
 */
data class StudentAccentColors(
    val accent: Color,
    val container: Color,
    val border: Color,
    val onAccent: Color
)

@Composable
fun studentAccentColors(tone: StudentAccentTone): StudentAccentColors {
    val isDark = LocalChatoffDarkTheme.current
    val scheme = MaterialTheme.colorScheme
    val emeraldBorder = if (isDark) Color(0xFF1F5445) else Color(0xFFA7F3D0)
    return when (tone) {
        StudentAccentTone.BLUE,
        StudentAccentTone.EMERALD,
        StudentAccentTone.PURPLE,
        StudentAccentTone.ORANGE -> StudentAccentColors(
            accent = scheme.primary,
            container = scheme.primaryContainer,
            border = emeraldBorder,
            onAccent = scheme.onPrimary
        )
    }
}

@DrawableRes
fun studentModuleIconRes(module: StudentLearningZoneModule): Int = when (module) {
    StudentLearningZoneModule.STUDY_NOTES -> R.drawable.ic_student_study_notes
    StudentLearningZoneModule.QUIZ_AND_TEST -> R.drawable.ic_student_quiz_test
    StudentLearningZoneModule.PRACTICE_ZONE -> R.drawable.ic_student_practice_zone
    StudentLearningZoneModule.MY_PROGRESS -> R.drawable.ic_student_progress
    StudentLearningZoneModule.AI_STUDY_COMPANION -> R.drawable.ic_student_companion
    StudentLearningZoneModule.MY_LEARNING_HISTORY -> R.drawable.ic_student_history
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun StudentZoneTopAppBar(
    title: String,
    @DrawableRes iconRes: Int,
    accentTone: StudentAccentTone,
    backContentDescription: String,
    onBack: () -> Unit,
    onReset: (() -> Unit)? = null,
    onOpenSettings: (() -> Unit)? = null
) {
    val accent = studentAccentColors(accentTone)
    Column {
        TopAppBar(
            expandedHeight = 56.dp,
            colors = TopAppBarDefaults.topAppBarColors(
                containerColor = MaterialTheme.colorScheme.surface
            ),
            navigationIcon = {
                IconButton(onClick = onBack) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Outlined.ArrowBack,
                        contentDescription = backContentDescription,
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
                                color = accent.container,
                                shape = RoundedCornerShape(10.dp)
                            ),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            painter = painterResource(iconRes),
                            contentDescription = null,
                            tint = accent.accent,
                            modifier = Modifier.size(18.dp)
                        )
                    }
                    Spacer(modifier = Modifier.width(10.dp))
                    Text(
                        text = title,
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
                if (onReset != null) {
                    IconButton(onClick = onReset) {
                        Icon(
                            imageVector = Icons.Outlined.Refresh,
                            contentDescription = "Reset form",
                            tint = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
                if (onOpenSettings != null) {
                    IconButton(onClick = onOpenSettings) {
                        Icon(
                            imageVector = Icons.Outlined.Settings,
                            contentDescription = "Settings",
                            tint = MaterialTheme.colorScheme.onSurface
                        )
                    }
                }
            }
        )
        HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)
    }
}

@Composable
fun StudentFormCardSection(
    title: String,
    subtitle: String? = null,
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit
) {
    Card(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp)
        ) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium.copy(
                    fontWeight = FontWeight.Bold,
                    fontSize = 16.sp
                ),
                color = MaterialTheme.colorScheme.onSurface
            )
            if (!subtitle.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(3.dp))
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.bodySmall.copy(lineHeight = 18.sp),
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            Spacer(modifier = Modifier.height(14.dp))
            content()
        }
    }
}

@Composable
fun StudentInlineErrorText(
    message: String?,
    modifier: Modifier = Modifier
) {
    if (message.isNullOrBlank()) return
    Row(
        modifier = modifier.padding(top = 6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            imageVector = Icons.Outlined.Warning,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.error,
            modifier = Modifier.size(15.dp)
        )
        Spacer(modifier = Modifier.width(6.dp))
        Text(
            text = message,
            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium),
            color = MaterialTheme.colorScheme.error
        )
    }
}

/**
 * Accessible picker field backed by a Material 3 ModalBottomSheet.
 * Ideal for long structured lists (17 Education Levels, 7 Education Boards) on mobile & tablet screens.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun <T> StudentSelectorField(
    label: String,
    selectedValue: String,
    sheetTitle: String,
    sheetSubtitle: String,
    options: List<T>,
    optionLabel: (T) -> String,
    selectedOption: T,
    accentTone: StudentAccentTone,
    onSelectOption: (T) -> Unit,
    modifier: Modifier = Modifier
) {
    var sheetVisible by remember { mutableStateOf(false) }
    val accent = studentAccentColors(accentTone)

    Column(modifier = modifier.fillMaxWidth()) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
            color = MaterialTheme.colorScheme.onSurface
        )
        Spacer(modifier = Modifier.height(6.dp))
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 52.dp)
                .clip(RoundedCornerShape(14.dp))
                .clickable(role = Role.DropdownList) { sheetVisible = true },
            shape = RoundedCornerShape(14.dp),
            color = MaterialTheme.colorScheme.background,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = selectedValue,
                    style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.Medium),
                    color = MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.weight(1f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Spacer(modifier = Modifier.width(8.dp))
                Icon(
                    imageVector = Icons.Outlined.KeyboardArrowDown,
                    contentDescription = "Choose $label",
                    tint = accent.accent,
                    modifier = Modifier.size(22.dp)
                )
            }
        }
    }

    if (sheetVisible) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { sheetVisible = false },
            sheetState = sheetState,
            containerColor = MaterialTheme.colorScheme.surface
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 16.dp)
                    .padding(bottom = 20.dp)
            ) {
                Text(
                    text = sheetTitle,
                    style = MaterialTheme.typography.titleMedium.copy(
                        fontWeight = FontWeight.Bold,
                        fontSize = 18.sp
                    ),
                    color = MaterialTheme.colorScheme.onSurface
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = sheetSubtitle,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Spacer(modifier = Modifier.height(12.dp))
                HorizontalDivider(color = MaterialTheme.colorScheme.outline)
                Spacer(modifier = Modifier.height(8.dp))
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 420.dp)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    options.forEach { option ->
                        val isSelected = option == selectedOption
                        Surface(
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .clickable(role = Role.RadioButton) {
                                    onSelectOption(option)
                                    sheetVisible = false
                                },
                            shape = RoundedCornerShape(12.dp),
                            color = if (isSelected) accent.container else MaterialTheme.colorScheme.surface,
                            border = BorderStroke(
                                width = 1.dp,
                                color = if (isSelected) accent.border else MaterialTheme.colorScheme.outline.copy(alpha = 0.6f)
                            )
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 14.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    text = optionLabel(option),
                                    style = MaterialTheme.typography.bodyLarge.copy(
                                        fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Normal
                                    ),
                                    color = if (isSelected) accent.accent else MaterialTheme.colorScheme.onSurface,
                                    modifier = Modifier.weight(1f)
                                )
                                if (isSelected) {
                                    Icon(
                                        imageVector = Icons.Outlined.Check,
                                        contentDescription = "Selected",
                                        tint = accent.accent,
                                        modifier = Modifier.size(20.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun EducationLevelSelectorBlock(
    selectedLevel: EducationLevelOption,
    customLevel: String,
    customLevelError: String?,
    accentTone: StudentAccentTone,
    onSelectLevel: (EducationLevelOption) -> Unit,
    onCustomLevelChange: (String) -> Unit
) {
    StudentSelectorField(
        label = "Education Level / Class",
        selectedValue = selectedLevel.displayLabel,
        sheetTitle = "Select Education Level / Class",
        sheetSubtitle = "Choose Class 1–12, college/university level, or enter a custom level.",
        options = EducationLevelOption.entries,
        optionLabel = { it.displayLabel },
        selectedOption = selectedLevel,
        accentTone = accentTone,
        onSelectOption = onSelectLevel
    )

    if (selectedLevel.requiresCustomInput) {
        Spacer(modifier = Modifier.height(10.dp))
        OutlinedTextField(
            value = customLevel,
            onValueChange = onCustomLevelChange,
            modifier = Modifier.fillMaxWidth(),
            label = { Text("Custom Class / Education Level *") },
            placeholder = { Text("e.g., B.Sc. Semester 2, Foundation Year, JEE Aspirant") },
            singleLine = true,
            isError = !customLevelError.isNullOrBlank(),
            shape = RoundedCornerShape(14.dp),
            keyboardOptions = KeyboardOptions(
                capitalization = KeyboardCapitalization.Words,
                imeAction = ImeAction.Next
            )
        )
        StudentInlineErrorText(message = customLevelError)
    }
}

@Composable
fun EducationBoardSelectorBlock(
    selectedBoard: EducationBoardOption,
    customBoard: String,
    customBoardError: String?,
    accentTone: StudentAccentTone,
    onSelectBoard: (EducationBoardOption) -> Unit,
    onCustomBoardChange: (String) -> Unit
) {
    StudentSelectorField(
        label = "Education Board / Curriculum",
        selectedValue = selectedBoard.displayLabel,
        sheetTitle = "Select Education Board / Curriculum",
        sheetSubtitle = "Align terminology, syllabus scope, and question styles with your board.",
        options = EducationBoardOption.entries,
        optionLabel = { it.displayLabel },
        selectedOption = selectedBoard,
        accentTone = accentTone,
        onSelectOption = onSelectBoard
    )

    if (selectedBoard.supportsCustomInput) {
        Spacer(modifier = Modifier.height(10.dp))
        val isRequired = selectedBoard.requiresCustomInput
        OutlinedTextField(
            value = customBoard,
            onValueChange = onCustomBoardChange,
            modifier = Modifier.fillMaxWidth(),
            label = {
                Text(
                    if (isRequired) {
                        "Custom Board / Curriculum *"
                    } else {
                        "Specify Board Name (Optional)"
                    }
                )
            },
            placeholder = {
                Text(
                    when (selectedBoard) {
                        EducationBoardOption.OTHER_STATE_BOARD -> "e.g., Karnataka SSLC, Tamil Nadu State Board, UP Board"
                        EducationBoardOption.OTHER_NATIONAL_INTERNATIONAL -> "e.g., Cambridge IGCSE, IB MYP, NIOS"
                        else -> "e.g., Autonomous University Syllabus, NCERT Foundation"
                    }
                )
            },
            singleLine = true,
            isError = !customBoardError.isNullOrBlank(),
            shape = RoundedCornerShape(14.dp),
            keyboardOptions = KeyboardOptions(
                capitalization = KeyboardCapitalization.Words,
                imeAction = ImeAction.Next
            )
        )
        StudentInlineErrorText(message = customBoardError)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SubjectAndTopicInputsBlock(
    subject: String,
    subjectError: String?,
    topic: String,
    topicError: String?,
    accentTone: StudentAccentTone,
    onSubjectChange: (String) -> Unit,
    onTopicChange: (String) -> Unit
) {
    val accent = studentAccentColors(accentTone)

    OutlinedTextField(
        value = subject,
        onValueChange = onSubjectChange,
        modifier = Modifier.fillMaxWidth(),
        label = { Text("Subject *") },
        placeholder = { Text("e.g., Science, Mathematics, English, Physics, History") },
        singleLine = true,
        isError = !subjectError.isNullOrBlank(),
        shape = RoundedCornerShape(14.dp),
        keyboardOptions = KeyboardOptions(
            capitalization = KeyboardCapitalization.Words,
            imeAction = ImeAction.Next
        )
    )
    StudentInlineErrorText(message = subjectError)

    Spacer(modifier = Modifier.height(8.dp))
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        StudentLearningZoneMeta.SUBJECT_EXAMPLES.take(6).forEach { example ->
            val selected = subject.trim().equals(example, ignoreCase = true)
            FilterChip(
                selected = selected,
                onClick = { onSubjectChange(example) },
                label = {
                    Text(
                        text = example,
                        style = MaterialTheme.typography.labelMedium
                    )
                },
                colors = FilterChipDefaults.filterChipColors(
                    selectedContainerColor = accent.container,
                    selectedLabelColor = accent.accent
                )
            )
        }
    }

    Spacer(modifier = Modifier.height(14.dp))

    OutlinedTextField(
        value = topic,
        onValueChange = onTopicChange,
        modifier = Modifier.fillMaxWidth(),
        label = { Text("Lesson / Topic *") },
        placeholder = { Text("Example: ${StudentLearningZoneMeta.TOPIC_EXAMPLE}") },
        singleLine = true,
        isError = !topicError.isNullOrBlank(),
        shape = RoundedCornerShape(14.dp),
        keyboardOptions = KeyboardOptions(
            capitalization = KeyboardCapitalization.Sentences,
            imeAction = ImeAction.Done
        )
    )
    StudentInlineErrorText(message = topicError)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun <T> StudentOptionChipGroup(
    label: String,
    options: List<T>,
    selectedOption: T,
    optionLabel: (T) -> String,
    accentTone: StudentAccentTone,
    onSelectOption: (T) -> Unit,
    helperText: String? = null
) {
    val accent = studentAccentColors(accentTone)
    Column(modifier = Modifier.fillMaxWidth()) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
            color = MaterialTheme.colorScheme.onSurface
        )
        if (!helperText.isNullOrBlank()) {
            Spacer(modifier = Modifier.height(2.dp))
            Text(
                text = helperText,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        Spacer(modifier = Modifier.height(8.dp))
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            options.forEach { option ->
                val isSelected = option == selectedOption
                FilterChip(
                    selected = isSelected,
                    onClick = { onSelectOption(option) },
                    label = {
                        Text(
                            text = optionLabel(option),
                            style = MaterialTheme.typography.labelLarge.copy(
                                fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Medium
                            )
                        )
                    },
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = accent.container,
                        selectedLabelColor = accent.accent
                    )
                )
            }
        }
    }
}

@Composable
fun StudentSummaryRow(
    label: String,
    value: String
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.Top
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.weight(0.42f)
        )
        Spacer(modifier = Modifier.width(12.dp))
        Text(
            text = value,
            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
            color = MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.weight(0.58f)
        )
    }
}
