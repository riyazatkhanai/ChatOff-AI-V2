package com.chatoff.ai.domain.model

object TeacherToolkitMeta {
    const val TITLE = "Teacher Toolkit"
    const val HOME_SUBTITLE = "Your AI-Powered Teaching Workspace"
    const val HOME_SUPPORTING_TEXT = "Plan · Create · Teach · Evaluate"
    const val DASHBOARD_SUBTITLE = "Everything you need to plan, create and teach better."
}

data class TeacherToolkitWorkspaceArea(
    val title: String,
    val detail: String
)

data class TeacherToolkitSavedItem(
    val id: String,
    val module: TeacherToolkitModule,
    val title: String,
    val subtitle: String,
    val inputsJson: String,
    val content: String,
    val createdAt: Long,
    val updatedAt: Long
)

enum class TeacherToolkitModule(
    val routeKey: String,
    val title: String,
    val description: String,
    val categoryLabel: String,
    val workspaceTitle: String,
    val emptyStateHeadline: String,
    val emptyStateDetail: String,
    val workspaceSectionHeading: String,
    val actionLabel: String,
    val savedItemLabel: String,
    val workspaceAreas: List<TeacherToolkitWorkspaceArea>
) {
    LESSON_PLAN_CREATOR(
        routeKey = "lesson_plan_creator",
        title = "Lesson Plan Creator",
        description = "Create structured lesson plans with learning objectives, teaching activities and assessment.",
        categoryLabel = "Instructional Planning",
        workspaceTitle = "Lesson Plan Workspace",
        emptyStateHeadline = "Ready to create a lesson plan",
        emptyStateDetail = "Enter the class, subject, topic, duration, and learning objectives to generate an editable, export-ready lesson plan.",
        workspaceSectionHeading = "Lesson Plan Structure",
        actionLabel = "Generate Lesson Plan",
        savedItemLabel = "Lesson Plan",
        workspaceAreas = listOf(
            TeacherToolkitWorkspaceArea(
                title = "Lesson Profile & Objectives",
                detail = "Class level, subject alignment, and measurable learning outcomes."
            ),
            TeacherToolkitWorkspaceArea(
                title = "Classroom Flow & Activities",
                detail = "Timed instructional stages, guided examples, and student engagement tasks."
            ),
            TeacherToolkitWorkspaceArea(
                title = "Checks for Understanding & Wrap-Up",
                detail = "Formative exit questions, recap points, and homework assignments."
            )
        )
    ),
    WORKSHEET_GENERATOR(
        routeKey = "worksheet_generator",
        title = "Worksheet Generator",
        description = "Create classroom worksheets, homework, exercises and practice activities.",
        categoryLabel = "Practice & Homework Design",
        workspaceTitle = "Worksheet Builder Workspace",
        emptyStateHeadline = "Ready to generate a worksheet",
        emptyStateDetail = "Choose the class, subject, topic, difficulty, and question count to generate a printable worksheet with optional answer key.",
        workspaceSectionHeading = "Worksheet Components",
        actionLabel = "Generate Worksheet",
        savedItemLabel = "Worksheet",
        workspaceAreas = listOf(
            TeacherToolkitWorkspaceArea(
                title = "Topic & Difficulty Scope",
                detail = "Chapter focus, grade-appropriate phrasing, and tiered difficulty levels."
            ),
            TeacherToolkitWorkspaceArea(
                title = "Exercise & Practice Sets",
                detail = "Fill-in-the-blanks, worked exercises, and skill-building classroom prompts."
            ),
            TeacherToolkitWorkspaceArea(
                title = "Answer Key & Print Layout",
                detail = "Teacher reference solutions formatted cleanly for classroom distribution."
            )
        )
    ),
    QUESTION_PAPER_GENERATOR(
        routeKey = "question_paper_generator",
        title = "Question Paper Generator",
        description = "Prepare structured question papers with different question types and marking schemes.",
        categoryLabel = "Examination Design",
        workspaceTitle = "Question Paper Workspace",
        emptyStateHeadline = "Ready to prepare a question paper",
        emptyStateDetail = "Specify class, subject, chapters, marks, duration, and question types to generate a balanced exam paper and marking scheme.",
        workspaceSectionHeading = "Question Paper Structure",
        actionLabel = "Generate Question Paper",
        savedItemLabel = "Question Paper",
        workspaceAreas = listOf(
            TeacherToolkitWorkspaceArea(
                title = "Exam Blueprint & Weightage",
                detail = "Total marks, time duration, chapter coverage, and difficulty balance."
            ),
            TeacherToolkitWorkspaceArea(
                title = "Section-Wise Question Mix",
                detail = "Objective MCQs, short-answer items, and structured long-form questions."
            ),
            TeacherToolkitWorkspaceArea(
                title = "Marking Scheme & Model Answers",
                detail = "Step-wise mark allocation and expected key points for fair evaluation."
            )
        )
    ),
    TEACHING_ASSISTANT(
        routeKey = "teaching_assistant",
        title = "Teaching Assistant",
        description = "Explain difficult concepts with simple examples, diagrams and classroom activities.",
        categoryLabel = "Classroom Explanation Support",
        workspaceTitle = "Classroom Teaching Workspace",
        emptyStateHeadline = "Ready to support your lesson",
        emptyStateDetail = "Enter a difficult concept or classroom challenge to receive clear explanations, teaching strategies, analogies, and activities.",
        workspaceSectionHeading = "Teaching Support Areas",
        actionLabel = "Get Teaching Support",
        savedItemLabel = "Teaching Guide",
        workspaceAreas = listOf(
            TeacherToolkitWorkspaceArea(
                title = "Step-by-Step Concept Breakdowns",
                detail = "Clear progressions that unpack challenging ideas for mixed-ability classes."
            ),
            TeacherToolkitWorkspaceArea(
                title = "Examples & Visual Analogies",
                detail = "Relatable everyday scenarios and board-ready diagram ideas."
            ),
            TeacherToolkitWorkspaceArea(
                title = "Classroom Discussion Prompts",
                detail = "Quick questions and hands-on mini-activities to keep students engaged."
            )
        )
    ),
    ASSESSMENT_EVALUATION(
        routeKey = "assessment_evaluation",
        title = "Assessment & Evaluation",
        description = "Evaluate answers, prepare marking schemes and generate constructive feedback.",
        categoryLabel = "Grading & Feedback Workspace",
        workspaceTitle = "Assessment & Evaluation Workspace",
        emptyStateHeadline = "Ready to evaluate a student answer",
        emptyStateDetail = "Enter your answer key or rubric alongside the student response to get transparent marks, corrections, and constructive feedback.",
        workspaceSectionHeading = "Evaluation Workflow",
        actionLabel = "Evaluate Student Answer",
        savedItemLabel = "Evaluation",
        workspaceAreas = listOf(
            TeacherToolkitWorkspaceArea(
                title = "Grading Rubrics & Criteria",
                detail = "Clear scoring bands and skill indicators for objective assessment."
            ),
            TeacherToolkitWorkspaceArea(
                title = "Answer Evaluation Guidance",
                detail = "Consistent partial-credit benchmarks and common misconception checks."
            ),
            TeacherToolkitWorkspaceArea(
                title = "Constructive Student Feedback",
                detail = "Actionable strengths and targeted improvement notes for learners."
            )
        )
    ),
    ACADEMIC_PLANNER(
        routeKey = "academic_planner",
        title = "Academic Planner",
        description = "Organize teaching schedules, academic calendars and syllabus progress.",
        categoryLabel = "Curriculum & Schedule Organization",
        workspaceTitle = "Academic Planning Workspace",
        emptyStateHeadline = "Ready to build an academic schedule",
        emptyStateDetail = "Provide the academic year, subjects, syllabus topics, and available teaching days to create an editable pacing schedule.",
        workspaceSectionHeading = "Planning Scope",
        actionLabel = "Create Academic Schedule",
        savedItemLabel = "Academic Plan",
        workspaceAreas = listOf(
            TeacherToolkitWorkspaceArea(
                title = "Weekly & Term Teaching Schedule",
                detail = "Period-by-period pacing across subjects, labs, and classroom sessions."
            ),
            TeacherToolkitWorkspaceArea(
                title = "Syllabus Pacing Milestones",
                detail = "Unit completion targets and chapter progress checkpoints across the term."
            ),
            TeacherToolkitWorkspaceArea(
                title = "Revision & Assessment Calendar",
                detail = "Planned review windows, quizzes, and exam preparation schedules."
            )
        )
    );

    companion object {
        fun fromRouteKey(key: String?): TeacherToolkitModule? =
            entries.firstOrNull {
                it.routeKey.equals(key?.trim(), ignoreCase = true) ||
                    it.name.equals(key?.trim(), ignoreCase = true)
            }
    }
}
