package com.chatoff.ai.ai

import com.chatoff.ai.domain.model.TeacherToolkitModule
import org.json.JSONArray
import org.json.JSONObject

data class ToolkitPromptRequest(
    val module: TeacherToolkitModule,
    val systemInstructions: String,
    val userPrompt: String,
    val suggestedTitle: String,
    val suggestedSubtitle: String,
    val inputsJson: String
)

sealed interface ToolkitValidationResult {
    data class Valid(val request: ToolkitPromptRequest) : ToolkitValidationResult
    data class Invalid(val message: String) : ToolkitValidationResult
}

object TeacherToolkitPrompts {

    val WORKSHEET_DIFFICULTIES = listOf("Easy", "Medium", "Hard", "Mixed")
    val QUESTION_PAPER_TYPES = listOf(
        "MCQs",
        "Fill in the Blanks",
        "Short Answer",
        "Long Answer",
        "Case / Application"
    )
    val TEACHING_SUPPORT_FOCUSES = listOf(
        "Complete Teaching Guide",
        "Concept Explanation",
        "Teaching Strategies",
        "Examples & Analogies",
        "Classroom Activities"
    )
    val ACADEMIC_PLAN_SCOPES = listOf(
        "Full Academic Year",
        "Term 1",
        "Term 2",
        "Monthly Breakdown"
    )

    private const val BASE_TOOLKIT_RULE = """You are CHATOFF AI Teacher Toolkit, an expert curriculum designer, classroom pedagogy specialist, and academic assessment assistant for teachers.
GENERAL FORMATTING & QUALITY STANDARDS:
- Produce clean, well-structured, classroom-ready Markdown with clear headings (##, ###), concise bullet points, numbered items, and Markdown tables where helpful.
- Use clear mathematical notation (${'$'}...${'$'} for inline math, ${'$'}${'$'}...${'$'}${'$'} for display equations) whenever mathematics or science formulas appear.
- Write directly as ready-to-use teaching material. Do NOT include conversational filler before or after the deliverable.
- Never fabricate placeholder blanks where real content should be generated."""

    private fun moduleSystemInstructions(module: TeacherToolkitModule): String = when (module) {
        TeacherToolkitModule.LESSON_PLAN_CREATOR -> """$BASE_TOOLKIT_RULE

MODULE ROLE: LESSON PLAN CREATOR
Produce a complete, immediately teachable lesson plan containing:
1. Lesson Overview table (Class/Grade, Subject, Topic, Duration)
2. Measurable Learning Objectives
3. Required Teaching Materials & Preparation
4. Timed Instructional Sequence (Warm-Up, Direct Instruction, Guided Practice, Student Activity, Closure) with minute allocations summing strictly to the requested duration
5. Differentiation Strategies (Support & Extension)
6. Formative Assessment Check & Homework Assignment"""

        TeacherToolkitModule.WORKSHEET_GENERATOR -> """$BASE_TOOLKIT_RULE

MODULE ROLE: WORKSHEET GENERATOR
Produce a clean, classroom-ready student worksheet containing:
1. Printable Student Header (Class, Subject, Topic, Difficulty, Name / Roll No. / Date lines)
2. Clear Student Instructions
3. Exact requested number of well-crafted, grade-appropriate exercises and questions organized logically
4. If requested, a clearly separated "## Teacher Answer Key" section at the end with concise, accurate solutions."""

        TeacherToolkitModule.QUESTION_PAPER_GENERATOR -> """$BASE_TOOLKIT_RULE

MODULE ROLE: QUESTION PAPER GENERATOR
Produce a formal, print-ready examination paper containing:
1. Formal Examination Header (Class, Subject, Chapters Covered, Maximum Marks, Time Allowed)
2. General Instructions for Candidates
3. Marks Distribution Blueprint Table whose section totals sum strictly to the requested Total Marks
4. Properly divided Sections containing only the selected question types, with explicit marks next to every question
5. If requested, a clearly separated "## Marking Scheme & Model Answers" section matching the paper."""

        TeacherToolkitModule.TEACHING_ASSISTANT -> """$BASE_TOOLKIT_RULE

MODULE ROLE: TEACHING ASSISTANT
Act as a master educator supporting a fellow teacher. Provide practical, classroom-tested guidance containing:
1. Clear Concept Breakdown tailored to the class level
2. Practical Teaching Strategies & Step-by-Step Delivery Approach
3. Relatable Real-World Examples & Analogies
4. Common Student Misconceptions & How to Correct Them
5. Engaging Classroom Activities with estimated time
6. Quick Check-for-Understanding Questions for class."""

        TeacherToolkitModule.ASSESSMENT_EVALUATION -> """$BASE_TOOLKIT_RULE

MODULE ROLE: ASSESSMENT & EVALUATION
Evaluate the student's actual submitted response fairly, transparently, and strictly against the provided Answer Key / Marking Criteria.
Your report MUST contain:
1. Evaluation Summary (**Marks Awarded: X / Max Marks**, Performance Band)
2. **Evaluation Basis & Rubric Breakdown Table** mapping each criterion / key point to Max Marks, Marks Awarded, and Evidence from Student Answer
3. Specific Corrections & Missing Concepts
4. Student Strengths
5. Constructive, Encouraging Student Feedback & Next Study Steps.
Never invent points the student did not write, and never exceed Max Marks."""

        TeacherToolkitModule.ACADEMIC_PLANNER -> """$BASE_TOOLKIT_RULE

MODULE ROLE: ACADEMIC PLANNER
Create a realistic, well-paced academic teaching schedule covering ALL provided subjects and syllabus topics within the exact available teaching days.
Your plan MUST contain:
1. Academic Plan Overview Table
2. Structured Pacing Schedule Table allocating all listed topics plus revision/assessment buffer days within the exact available teaching days
3. Key Academic Milestones & Assessment Checkpoints
4. Practical Syllabus Pacing & Buffer Recommendations."""
    }

    fun validateLessonPlan(
        classGrade: String,
        subject: String,
        topic: String,
        duration: String,
        learningObjectives: String,
        additionalNotes: String
    ): ToolkitValidationResult {
        val c = classGrade.trim()
        val s = subject.trim()
        val t = topic.trim()
        val d = duration.trim()
        val o = learningObjectives.trim()
        val n = additionalNotes.trim()
        if (c.isEmpty() || s.isEmpty() || t.isEmpty() || d.isEmpty() || o.isEmpty()) {
            return ToolkitValidationResult.Invalid(
                "Please fill in Class, Subject, Topic, Duration, and Learning Objectives."
            )
        }
        val prompt = buildString {
            appendLine("Create a structured, classroom-ready lesson plan with these exact parameters:")
            appendLine("- Class / Grade: $c")
            appendLine("- Subject: $s")
            appendLine("- Lesson Topic: $t")
            appendLine("- Lesson Duration: $d")
            appendLine("- Learning Objectives:\n$o")
            if (n.isNotEmpty()) appendLine("- Additional Teacher Notes:\n$n")
        }
        val json = JSONObject().apply {
            put("classGrade", c)
            put("subject", s)
            put("topic", t)
            put("duration", d)
            put("learningObjectives", o)
            put("additionalNotes", n)
        }.toString()
        return ToolkitValidationResult.Valid(
            ToolkitPromptRequest(
                module = TeacherToolkitModule.LESSON_PLAN_CREATOR,
                systemInstructions = moduleSystemInstructions(TeacherToolkitModule.LESSON_PLAN_CREATOR),
                userPrompt = prompt.trim(),
                suggestedTitle = "Lesson Plan: $t",
                suggestedSubtitle = "$c · $s · $d",
                inputsJson = json
            )
        )
    }

    fun validateWorksheet(
        classGrade: String,
        subject: String,
        topic: String,
        difficulty: String,
        questionCountText: String,
        includeAnswerKey: Boolean,
        additionalNotes: String
    ): ToolkitValidationResult {
        val c = classGrade.trim()
        val s = subject.trim()
        val t = topic.trim()
        val count = questionCountText.trim().toIntOrNull()
        val diff = difficulty.trim().ifEmpty { "Medium" }
        val notes = additionalNotes.trim()
        if (c.isEmpty() || s.isEmpty() || t.isEmpty()) {
            return ToolkitValidationResult.Invalid("Please enter Class, Subject, and Topic.")
        }
        if (count == null || count !in 1..40) {
            return ToolkitValidationResult.Invalid("Enter a question count between 1 and 40.")
        }
        val prompt = buildString {
            appendLine("Generate a complete, classroom-ready worksheet with these exact specifications:")
            appendLine("- Class / Grade: $c")
            appendLine("- Subject: $s")
            appendLine("- Topic: $t")
            appendLine("- Difficulty Level: $diff")
            appendLine("- Exact Number of Questions: $count")
            appendLine("- Include Teacher Answer Key at the end: ${if (includeAnswerKey) "Yes" else "No"}")
            if (notes.isNotEmpty()) appendLine("- Special Instructions:\n$notes")
        }
        val json = JSONObject().apply {
            put("classGrade", c)
            put("subject", s)
            put("topic", t)
            put("difficulty", diff)
            put("questionCount", count)
            put("includeAnswerKey", includeAnswerKey)
            put("additionalNotes", notes)
        }.toString()
        return ToolkitValidationResult.Valid(
            ToolkitPromptRequest(
                module = TeacherToolkitModule.WORKSHEET_GENERATOR,
                systemInstructions = moduleSystemInstructions(TeacherToolkitModule.WORKSHEET_GENERATOR),
                userPrompt = prompt.trim(),
                suggestedTitle = "Worksheet: $t",
                suggestedSubtitle = "$c · $s · $diff ($count Qs)",
                inputsJson = json
            )
        )
    }

    fun validateQuestionPaper(
        classGrade: String,
        subject: String,
        chapters: String,
        totalMarksText: String,
        duration: String,
        questionTypes: List<String>,
        includeMarkingScheme: Boolean
    ): ToolkitValidationResult {
        val c = classGrade.trim()
        val s = subject.trim()
        val ch = chapters.trim()
        val marks = totalMarksText.trim().toIntOrNull()
        val dur = duration.trim()
        if (c.isEmpty() || s.isEmpty() || ch.isEmpty() || dur.isEmpty()) {
            return ToolkitValidationResult.Invalid(
                "Please fill in Class, Subject, Chapters, and Exam Duration."
            )
        }
        if (marks == null || marks !in 5..200) {
            return ToolkitValidationResult.Invalid("Enter total marks between 5 and 200.")
        }
        if (questionTypes.isEmpty()) {
            return ToolkitValidationResult.Invalid("Select at least one question type.")
        }
        val prompt = buildString {
            appendLine("Prepare a formal, print-ready examination question paper with these exact requirements:")
            appendLine("- Class / Grade: $c")
            appendLine("- Subject: $s")
            appendLine("- Chapters / Units Covered: $ch")
            appendLine("- Total Maximum Marks: $marks")
            appendLine("- Exam Duration: $dur")
            appendLine("- Selected Question Types: ${questionTypes.joinToString(", ")}")
            appendLine("- Include Marking Scheme & Model Answers: ${if (includeMarkingScheme) "Yes" else "No"}")
            appendLine("IMPORTANT: Ensure the marks across all sections add up strictly to $marks marks.")
        }
        val json = JSONObject().apply {
            put("classGrade", c)
            put("subject", s)
            put("chapters", ch)
            put("totalMarks", marks)
            put("duration", dur)
            put("questionTypes", JSONArray(questionTypes))
            put("includeMarkingScheme", includeMarkingScheme)
        }.toString()
        return ToolkitValidationResult.Valid(
            ToolkitPromptRequest(
                module = TeacherToolkitModule.QUESTION_PAPER_GENERATOR,
                systemInstructions = moduleSystemInstructions(TeacherToolkitModule.QUESTION_PAPER_GENERATOR),
                userPrompt = prompt.trim(),
                suggestedTitle = "$s Question Paper ($c)",
                suggestedSubtitle = "$marks Marks · $dur",
                inputsJson = json
            )
        )
    }

    fun validateTeachingAssistant(
        topicOrProblem: String,
        classGrade: String,
        subject: String,
        supportFocus: String
    ): ToolkitValidationResult {
        val tp = topicOrProblem.trim()
        val c = classGrade.trim()
        val s = subject.trim()
        val f = supportFocus.trim().ifEmpty { "Complete Teaching Guide" }
        if (tp.isEmpty()) {
            return ToolkitValidationResult.Invalid("Please enter a teaching topic or classroom problem.")
        }
        val prompt = buildString {
            appendLine("Provide practical classroom teaching guidance for the following:")
            appendLine("- Topic or Classroom Problem:\n$tp")
            if (c.isNotEmpty()) appendLine("- Class / Grade Level: $c")
            if (s.isNotEmpty()) appendLine("- Subject: $s")
            appendLine("- Primary Support Focus: $f")
        }
        val json = JSONObject().apply {
            put("topicOrProblem", tp)
            put("classGrade", c)
            put("subject", s)
            put("supportFocus", f)
        }.toString()
        val shortTopic = tp.replace(Regex("\\s+"), " ").take(48)
        val subtitle = listOf(c, s, f).filter { it.isNotEmpty() }.joinToString(" · ")
        return ToolkitValidationResult.Valid(
            ToolkitPromptRequest(
                module = TeacherToolkitModule.TEACHING_ASSISTANT,
                systemInstructions = moduleSystemInstructions(TeacherToolkitModule.TEACHING_ASSISTANT),
                userPrompt = prompt.trim(),
                suggestedTitle = "Teaching Guide: $shortTopic",
                suggestedSubtitle = subtitle,
                inputsJson = json
            )
        )
    }

    fun validateAssessmentEvaluation(
        subjectAndTopic: String,
        studentName: String,
        maxMarksText: String,
        answerKeyOrCriteria: String,
        studentAnswer: String
    ): ToolkitValidationResult {
        val ctx = subjectAndTopic.trim()
        val student = studentName.trim()
        val marks = maxMarksText.trim().toIntOrNull()
        val criteria = answerKeyOrCriteria.trim()
        val answer = studentAnswer.trim()
        if (marks == null || marks !in 1..200) {
            return ToolkitValidationResult.Invalid("Enter maximum marks between 1 and 200.")
        }
        if (criteria.isEmpty() || answer.isEmpty()) {
            return ToolkitValidationResult.Invalid(
                "Please enter both the Answer Key / Marking Criteria and the Student Answer."
            )
        }
        val prompt = buildString {
            appendLine("Evaluate the following student submission strictly against the provided marking criteria:")
            if (ctx.isNotEmpty()) appendLine("- Subject / Question Context: $ctx")
            if (student.isNotEmpty()) appendLine("- Student Name / ID: $student")
            appendLine("- Maximum Marks: $marks")
            appendLine("\n### Teacher Answer Key / Marking Criteria:\n$criteria")
            appendLine("\n### Student Answer to Evaluate:\n$answer")
        }
        val json = JSONObject().apply {
            put("subjectAndTopic", ctx)
            put("studentName", student)
            put("maxMarks", marks)
            put("answerKeyOrCriteria", criteria)
            put("studentAnswer", answer)
        }.toString()
        val target = student.ifEmpty { ctx.ifEmpty { "Student Response" } }
        return ToolkitValidationResult.Valid(
            ToolkitPromptRequest(
                module = TeacherToolkitModule.ASSESSMENT_EVALUATION,
                systemInstructions = moduleSystemInstructions(TeacherToolkitModule.ASSESSMENT_EVALUATION),
                userPrompt = prompt.trim(),
                suggestedTitle = "Evaluation: $target",
                suggestedSubtitle = listOf(ctx, "Out of $marks Marks").filter { it.isNotEmpty() }.joinToString(" · "),
                inputsJson = json
            )
        )
    }

    fun validateAcademicPlanner(
        academicYear: String,
        classGrade: String,
        subjects: String,
        syllabusTopics: String,
        availableDaysText: String,
        planScope: String
    ): ToolkitValidationResult {
        val yr = academicYear.trim()
        val c = classGrade.trim()
        val subj = subjects.trim()
        val topics = syllabusTopics.trim()
        val days = availableDaysText.trim().toIntOrNull()
        val scope = planScope.trim().ifEmpty { "Full Academic Year" }
        if (yr.isEmpty() || subj.isEmpty() || topics.isEmpty()) {
            return ToolkitValidationResult.Invalid(
                "Please enter Academic Year, Subjects, and Syllabus Topics."
            )
        }
        if (days == null || days !in 5..365) {
            return ToolkitValidationResult.Invalid("Enter available teaching days between 5 and 365.")
        }
        val prompt = buildString {
            appendLine("Create an organized, realistic academic teaching schedule with these exact parameters:")
            appendLine("- Academic Year: $yr")
            if (c.isNotEmpty()) appendLine("- Class / Grade: $c")
            appendLine("- Planning Scope: $scope")
            appendLine("- Subjects: $subj")
            appendLine("- Available Teaching Days: $days days")
            appendLine("- Syllabus Topics / Chapters to Cover:\n$topics")
            appendLine("IMPORTANT: Allocate all listed topics plus revision/assessment days accurately within $days total teaching days.")
        }
        val json = JSONObject().apply {
            put("academicYear", yr)
            put("classGrade", c)
            put("subjects", subj)
            put("syllabusTopics", topics)
            put("availableTeachingDays", days)
            put("planScope", scope)
        }.toString()
        val titleSuffix = if (c.isNotEmpty()) " ($c)" else ""
        return ToolkitValidationResult.Valid(
            ToolkitPromptRequest(
                module = TeacherToolkitModule.ACADEMIC_PLANNER,
                systemInstructions = moduleSystemInstructions(TeacherToolkitModule.ACADEMIC_PLANNER),
                userPrompt = prompt.trim(),
                suggestedTitle = "Academic Plan $yr$titleSuffix",
                suggestedSubtitle = "${subj.take(45)} · $days Teaching Days",
                inputsJson = json
            )
        )
    }
}
