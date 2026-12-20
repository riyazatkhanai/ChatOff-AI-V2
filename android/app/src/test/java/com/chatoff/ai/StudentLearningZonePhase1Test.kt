package com.chatoff.ai

import com.chatoff.ai.domain.model.EducationBoardOption
import com.chatoff.ai.domain.model.EducationLevelOption
import com.chatoff.ai.domain.model.LearningLanguageOption
import com.chatoff.ai.domain.model.QuizDifficultyOption
import com.chatoff.ai.domain.model.QuizQuestionCountOption
import com.chatoff.ai.domain.model.QuizQuestionTypeOption
import com.chatoff.ai.domain.model.QuizTestFormState
import com.chatoff.ai.domain.model.QuizTimeLimitOption
import com.chatoff.ai.domain.model.StudentExportTargetType
import com.chatoff.ai.domain.model.StudentLearningZoneMeta
import com.chatoff.ai.domain.model.StudentLearningZoneModule
import com.chatoff.ai.domain.model.StudentLearningZoneValidator
import com.chatoff.ai.domain.model.StudyNotesArchitectureSpec
import com.chatoff.ai.domain.model.StudyNotesFormState
import com.chatoff.ai.export.ExportFormat
import com.chatoff.ai.ui.viewmodel.StudentLearningZoneViewModel
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class StudentLearningZonePhase1Test {

    @Test
    fun brandingMetadataMatchesStudentLearningZoneSpecification() {
        assertEquals("Student Learning Zone", StudentLearningZoneMeta.TITLE)
        assertEquals("Your AI-Powered Learning Workspace", StudentLearningZoneMeta.HOME_SUBTITLE)
        assertEquals(
            "Learn · Understand · Practice · Evaluate · Improve",
            StudentLearningZoneMeta.HOME_TAGLINE
        )
    }

    @Test
    fun dashboardContainsAllSixModulesWithCorrectPrimaryPriority() {
        assertEquals(6, StudentLearningZoneModule.entries.size)
        assertEquals(
            listOf(
                StudentLearningZoneModule.STUDY_NOTES,
                StudentLearningZoneModule.QUIZ_AND_TEST
            ),
            StudentLearningZoneModule.primaryModules
        )
        assertEquals(
            listOf(
                StudentLearningZoneModule.PRACTICE_ZONE,
                StudentLearningZoneModule.MY_PROGRESS,
                StudentLearningZoneModule.AI_STUDY_COMPANION,
                StudentLearningZoneModule.MY_LEARNING_HISTORY
            ),
            StudentLearningZoneModule.additionalModules
        )

        StudentLearningZoneModule.entries.forEach { module ->
            assertEquals(module, StudentLearningZoneModule.fromRouteKey(module.routeKey))
        }
        assertNull(StudentLearningZoneModule.fromRouteKey("nonexistent"))
    }

    @Test
    fun educationLevelsBoardsAndLanguagesCoverFullCurriculumSpectrum() {
        assertEquals(17, EducationLevelOption.entries.size)
        assertEquals("Class 1", EducationLevelOption.CLASS_1.displayLabel)
        assertEquals("Class 12", EducationLevelOption.CLASS_12.displayLabel)
        assertTrue(EducationLevelOption.OTHER_CUSTOM.requiresCustomInput)

        assertEquals(7, EducationBoardOption.entries.size)
        assertTrue(EducationBoardOption.CUSTOM.requiresCustomInput)
        assertTrue(EducationBoardOption.OTHER_STATE_BOARD.supportsCustomInput)
        assertTrue(EducationBoardOption.OTHER_NATIONAL_INTERNATIONAL.supportsCustomInput)

        assertEquals(
            listOf("English", "Hindi", "Urdu"),
            LearningLanguageOption.entries.map { it.displayLabel }
        )
    }

    @Test
    fun studyNotesValidationRejectsMissingRequiredFieldsAndAcceptsValidConfigs() {
        val emptyResult = StudentLearningZoneValidator.validateStudyNotes(
            StudyNotesFormState(
                educationLevel = EducationLevelOption.OTHER_CUSTOM,
                customEducationLevel = "  ",
                educationBoard = EducationBoardOption.CUSTOM,
                customEducationBoard = "",
                subject = "",
                topic = "   "
            )
        )
        assertFalse(emptyResult.isValid)
        assertNotNull(emptyResult.customEducationLevelError)
        assertNotNull(emptyResult.customEducationBoardError)
        assertNotNull(emptyResult.subjectError)
        assertNotNull(emptyResult.topicError)
        assertNull(emptyResult.validatedConfig)

        val validResult = StudentLearningZoneValidator.validateStudyNotes(
            StudyNotesFormState(
                educationLevel = EducationLevelOption.CLASS_8,
                educationBoard = EducationBoardOption.MAHARASHTRA_STATE_BOARD,
                subject = "Science",
                topic = "Force and Pressure",
                language = LearningLanguageOption.HINDI
            )
        )
        assertTrue(validResult.isValid)
        assertNotNull(validResult.validatedConfig)
        assertEquals("Class 8", validResult.validatedConfig?.effectiveEducationLevel)
        assertEquals("Maharashtra State Board", validResult.validatedConfig?.effectiveEducationBoard)
        assertEquals("Science", validResult.validatedConfig?.subject)
        assertEquals("Force and Pressure", validResult.validatedConfig?.topic)
        assertEquals(LearningLanguageOption.HINDI, validResult.validatedConfig?.language)
    }

    @Test
    fun quizTestValidationEnforcesQuestionCountMarksConsistencyDifficultyAndTimeLimit() {
        val inconsistentMarks = StudentLearningZoneValidator.validateQuizTest(
            QuizTestFormState(
                educationLevel = EducationLevelOption.CLASS_10,
                educationBoard = EducationBoardOption.CBSE,
                subject = "Mathematics",
                topic = "Quadratic Equations",
                questionCountOption = QuizQuestionCountOption.Q10,
                difficultyOption = QuizDifficultyOption.OLYMPIAD,
                questionType = QuizQuestionTypeOption.MIXED_OBJECTIVE,
                totalMarksInput = "13",
                timeLimitOption = QuizTimeLimitOption.MIN_30
            )
        )
        assertFalse(inconsistentMarks.isValid)
        assertNotNull(inconsistentMarks.totalMarksError)

        val invalidCustoms = StudentLearningZoneValidator.validateQuizTest(
            QuizTestFormState(
                educationLevel = EducationLevelOption.CLASS_10,
                educationBoard = EducationBoardOption.ICSE,
                subject = "Physics",
                topic = "Light Reflection",
                questionCountOption = QuizQuestionCountOption.CUSTOM,
                customQuestionCount = "0",
                difficultyOption = QuizDifficultyOption.CUSTOM,
                customDifficulty = "  ",
                totalMarksInput = "20",
                timeLimitOption = QuizTimeLimitOption.CUSTOM,
                customTimeLimitMinutes = "500"
            )
        )
        assertFalse(invalidCustoms.isValid)
        assertNotNull(invalidCustoms.customQuestionCountError)
        assertNotNull(invalidCustoms.customDifficultyError)
        assertNotNull(invalidCustoms.customTimeLimitError)

        val validQuiz = StudentLearningZoneValidator.validateQuizTest(
            QuizTestFormState(
                educationLevel = EducationLevelOption.CLASS_9,
                educationBoard = EducationBoardOption.OTHER_STATE_BOARD,
                customEducationBoard = "Karnataka SSLC",
                subject = "Science",
                topic = "Force and Pressure",
                questionCountOption = QuizQuestionCountOption.Q20,
                difficultyOption = QuizDifficultyOption.HARD,
                questionType = QuizQuestionTypeOption.MCQ,
                totalMarksInput = "30",
                timeLimitOption = QuizTimeLimitOption.CUSTOM,
                customTimeLimitMinutes = "25"
            )
        )
        assertTrue(validQuiz.isValid)
        val config = validQuiz.validatedConfig!!
        assertEquals("Other State Board (Karnataka SSLC)", config.effectiveEducationBoard)
        assertEquals(20, config.questionCount)
        assertEquals(30, config.totalMarks)
        assertEquals("1.5 marks per question", config.marksPerQuestionDisplay)
        assertEquals(25, config.timeLimitMinutes)
        assertEquals("25 Minutes", config.timeLimitDisplay)
    }

    @Test
    fun viewModelPersistsFormStateAndAutoSyncsDefaultMarksOnQuestionCountChange() {
        val viewModel = StudentLearningZoneViewModel()

        assertFalse(viewModel.submitStudyNotesConfiguration())
        assertTrue(viewModel.uiState.value.showStudyNotesErrors)

        viewModel.updateStudyNotesSubject("Science")
        viewModel.updateStudyNotesTopic("Force and Pressure")
        assertTrue(viewModel.submitStudyNotesConfiguration())
        assertNotNull(viewModel.uiState.value.submittedStudyNotesConfig)

        viewModel.updateQuizQuestionCountOption(QuizQuestionCountOption.Q30)
        assertEquals("30", viewModel.uiState.value.quizTestForm.totalMarksInput)

        viewModel.updateQuizSubject("Mathematics")
        viewModel.updateQuizTopic("Linear Equations")
        assertTrue(viewModel.submitQuizTestConfiguration())
        assertEquals(30, viewModel.uiState.value.submittedQuizTestConfig?.totalMarks)
        assertEquals(
            "1 mark per question",
            viewModel.uiState.value.submittedQuizTestConfig?.marksPerQuestionDisplay
        )

        viewModel.resetQuizTestForm()
        assertNull(viewModel.uiState.value.submittedQuizTestConfig)
        assertEquals("", viewModel.uiState.value.quizTestForm.subject)
    }

    @Test
    fun futureReadyPhase2StudyNotesAndExportContractsAreComplete() {
        assertEquals(17, StudyNotesArchitectureSpec.REQUIRED_TEACHING_SECTIONS.size)
        assertEquals(10, StudyNotesArchitectureSpec.BOARD_ALIGNED_EXERCISE_CATEGORIES.size)
        StudentExportTargetType.entries.forEach { target ->
            assertEquals(listOf(ExportFormat.PDF, ExportFormat.DOCX), target.supportedFormats)
        }
    }
}
