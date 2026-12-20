package com.chatoff.ai.ai

import com.chatoff.ai.domain.model.EducationLevelOption
import com.chatoff.ai.domain.model.LearningLanguageOption
import com.chatoff.ai.domain.model.StudentLearningZoneValidator
import com.chatoff.ai.domain.model.StudyNotesFormState
import com.chatoff.ai.domain.model.StudyNotesValidationResult
import com.chatoff.ai.domain.model.ValidatedStudyNotesConfig

enum class StudyNotesReadingTab(val label: String) {
    COMPLETE("Complete Notes"),
    NOTES("Study Notes"),
    EXERCISES("Practice Exercises"),
    SOLUTIONS("Answer Key & Solutions")
}

enum class StudyNotesPedagogicalBand {
    PRIMARY,
    MIDDLE,
    SECONDARY_BOARD,
    HIGHER_SECONDARY,
    HIGHER_EDUCATION,
    CUSTOM
}

data class PedagogicalLevelProfile(
    val band: StudyNotesPedagogicalBand,
    val guidance: String
)

data class StudyNotesLanguageProfile(
    val isRtl: Boolean,
    val exerciseSectionTitle: String,
    val solutionsSectionTitle: String,
    val instructionBlock: String
)

data class StudyNotesPromptPayload(
    val config: ValidatedStudyNotesConfig,
    val suggestedTitle: String,
    val suggestedSubtitle: String,
    val systemInstructions: String,
    val userPrompt: String,
    val isRtl: Boolean,
    val exerciseSectionTitle: String,
    val solutionsSectionTitle: String
)

data class StudyNotesSplitDocument(
    val fullMarkdown: String,
    val notesMarkdown: String,
    val exercisesMarkdown: String,
    val solutionsMarkdown: String,
    val hasExercises: Boolean,
    val hasSolutions: Boolean
)

/**
 * Dedicated CHATOFF AI Student Learning Zone Study Notes Prompt Architecture & Section Parser.
 *
 * Strictly isolated from Teacher Toolkit prompts and the 7 subject-specific chat prompts.
 * Mirrors the pedagogically calibrated 6-band level adaptation, 3-language guidance,
 * 17 structured teaching sections, 10 board-style exercise categories, and honest curriculum
 * framing used across CHATOFF AI.
 */
object StudentStudyNotesPrompts {

    const val MAX_CUSTOM_LEVEL_LENGTH = 120
    const val MAX_CUSTOM_BOARD_LENGTH = 120
    const val MAX_SUBJECT_LENGTH = 120
    const val MAX_TOPIC_LENGTH = 200

    private val CONTROL_CHARS_REGEX = Regex("[\\u0000-\\u001F\\u007F]")
    private val MULTISPACE_REGEX = Regex("\\s+")

    private val EXERCISES_HEADING_REGEX = Regex(
        pattern = "^#{1,3}\\s+(?:(?:\\d+[.)]\\s*)?(?:practice\\s+exercises?|board[\\s-]style\\s+practice\\s+exercises?|exercises?\\s*(?:&|and)?\\s*practice|अभ्यास\\s*प्रश्न|مشقی\\s*سوالات))",
        option = RegexOption.IGNORE_CASE
    )

    private val SOLUTIONS_HEADING_REGEX = Regex(
        pattern = "^#{1,3}\\s+(?:(?:\\d+[.)]\\s*)?(?:answer\\s+key(?:\\s*(?:&|and)\\s*(?:detailed\\s+)?solutions?)?|detailed\\s+solutions?|solutions?\\s*(?:&|and)\\s*answer\\s+key|उत्तर\\s*कुंजी|جوابی\\s*کلید))",
        option = RegexOption.IGNORE_CASE
    )

    fun sanitizeSingleLine(raw: String, maxLength: Int): String =
        raw.replace(CONTROL_CHARS_REGEX, " ")
            .replace(MULTISPACE_REGEX, " ")
            .trim()
            .take(maxLength)

    fun describePedagogicalLevel(
        level: EducationLevelOption,
        effectiveLevelLabel: String
    ): PedagogicalLevelProfile = when (level) {
        EducationLevelOption.CLASS_1,
        EducationLevelOption.CLASS_2,
        EducationLevelOption.CLASS_3,
        EducationLevelOption.CLASS_4,
        EducationLevelOption.CLASS_5 -> PedagogicalLevelProfile(
            band = StudyNotesPedagogicalBand.PRIMARY,
            guidance = listOf(
                "Target Level: Primary School ($effectiveLevelLabel).",
                "- Tone & Vocabulary: Warm, gentle, encouraging, and crystal clear. Use short sentences and everyday words a primary school student immediately understands.",
                "- Explanation Style: Teach through familiar home, classroom, playground, and nature observations. Avoid unnecessary university jargon or complex algebraic derivations.",
                "- Math & Science Depth: Keep calculations simple, concrete, and carefully walked through one tiny step at a time.",
                "- Exercises: Age-appropriate, clear, engaging board-style practice questions (skip overly abstract HOTS jargon while keeping gentle thinking questions)."
            ).joinToString("\n")
        )

        EducationLevelOption.CLASS_6,
        EducationLevelOption.CLASS_7,
        EducationLevelOption.CLASS_8 -> PedagogicalLevelProfile(
            band = StudyNotesPedagogicalBand.MIDDLE,
            guidance = listOf(
                "Target Level: Middle School ($effectiveLevelLabel).",
                "- Tone & Vocabulary: Friendly, structured school-textbook teacher style. Introduce core academic terms clearly and explain every new term in plain language immediately.",
                "- Explanation Style: Build intuitively from everyday experiences to textbook definitions, clear principles, labeled diagrams/tables, and worked examples.",
                "- Math & Science Depth: Show formulas clearly, define every symbol and unit, and work out every algebraic or numerical step cleanly without skipping intermediate steps.",
                "- Exercises: Complete middle-school board-style practice set with balanced conceptual, numerical, short-answer, and reasoning questions."
            ).joinToString("\n")
        )

        EducationLevelOption.CLASS_9,
        EducationLevelOption.CLASS_10 -> PedagogicalLevelProfile(
            band = StudyNotesPedagogicalBand.SECONDARY_BOARD,
            guidance = listOf(
                "Target Level: Secondary / Board Exam Level ($effectiveLevelLabel).",
                "- Tone & Vocabulary: Authoritative, clear, board-examination-focused classroom teacher depth. Use accurate syllabus terminology and formal definitions expected by board examiners.",
                "- Explanation Style: Cover laws, derivations/reasoning, formulas, SI units, graphical/circuit/process diagrams, structured comparisons, and scoring exam tips.",
                "- Math & Science Depth: Full formula explanations, dimensional/unit discipline, multi-step board-level numericals with Given -> Formula -> Substitution -> Calculation -> Answer with Unit.",
                "- Exercises: Rigorous board-style practice questions across objective, short/long descriptive, application, competency-based, and HOTS categories."
            ).joinToString("\n")
        )

        EducationLevelOption.CLASS_11,
        EducationLevelOption.CLASS_12 -> PedagogicalLevelProfile(
            band = StudyNotesPedagogicalBand.HIGHER_SECONDARY,
            guidance = listOf(
                "Target Level: Higher Secondary / Senior Board Level ($effectiveLevelLabel).",
                "- Tone & Vocabulary: Analytical, rigorous, conceptually deep senior-secondary teaching style.",
                "- Explanation Style: Include formal definitions, derivations, mathematical relationships, edge cases, limiting conditions, graphical analysis, and cross-topic connections.",
                "- Math & Science Depth: Complete symbolic precision in LaTeX, unit analysis, multi-step analytical and numerical problem solving, and exam-relevant distinctions.",
                "- Exercises: High-standard board-style practice questions including assertion/competency, derivation/analytical, numerical, and HOTS problems."
            ).joinToString("\n")
        )

        EducationLevelOption.DIPLOMA,
        EducationLevelOption.UNDERGRADUATE,
        EducationLevelOption.POSTGRADUATE,
        EducationLevelOption.COLLEGE_UNIVERSITY -> PedagogicalLevelProfile(
            band = StudyNotesPedagogicalBand.HIGHER_EDUCATION,
            guidance = listOf(
                "Target Level: Higher Education ($effectiveLevelLabel).",
                "- Tone & Vocabulary: Academic, scholarly, precise, and structured for college/university mastery.",
                "- Explanation Style: Emphasize theoretical foundations, formal frameworks, mathematical or analytical formulations, practical engineering/scientific/domain applications, and critical distinctions.",
                "- Math & Science Depth: Rigorous notation, derivations, boundary conditions, worked academic problems, and structured analytical tables.",
                "- Exercises: University-style practice exercises spanning conceptual checks, analytical problems, case/application questions, and higher-order synthesis."
            ).joinToString("\n")
        )

        EducationLevelOption.OTHER_CUSTOM -> PedagogicalLevelProfile(
            band = StudyNotesPedagogicalBand.CUSTOM,
            guidance = listOf(
                "Target Level: Custom Academic Level ($effectiveLevelLabel).",
                "- Calibrate tone, vocabulary, conceptual rigor, and exercise complexity accurately to match \"$effectiveLevelLabel\".",
                "- Maintain crystal-clear teacher-depth explanations, clean step-by-step workings, and accurate curriculum-style practice questions."
            ).joinToString("\n")
        )
    }

    fun describeLanguageInstructions(language: LearningLanguageOption): StudyNotesLanguageProfile =
        when (language) {
            LearningLanguageOption.HINDI -> StudyNotesLanguageProfile(
                isRtl = false,
                exerciseSectionTitle = "अभ्यास प्रश्न (Practice Exercises)",
                solutionsSectionTitle = "उत्तर कुंजी एवं विस्तृत समाधान (Answer Key and Detailed Solutions)",
                instructionBlock = listOf(
                    "LANGUAGE REQUIREMENT — HINDI (देवनागरी लिपि):",
                    "- Write the ENTIRE study notes document—title, headings, explanations, definitions, solved examples, tables, practice exercises, and answer key—in clear, natural, textbook-standard Hindi (Devanagari script).",
                    "- Keep standard scientific/mathematical terms accurate in Hindi, and include the standard English technical term in parentheses on first use where helpful (e.g., विद्युत धारा (Electric Current), प्रतिरोध (Resistance)).",
                    "- Keep all mathematical equations, formulas, SI units, and algebraic steps in clean LaTeX (`\$...\$` inline, `\$\$...\$\$` display) so MathJax renders them sharply.",
                    "- Use clear Hindi headings and ensure the two final major sections are headed exactly:",
                    "  `## अभ्यास प्रश्न (Practice Exercises)`",
                    "  `## उत्तर कुंजी एवं विस्तृत समाधान (Answer Key and Detailed Solutions)`"
                ).joinToString("\n")
            )

            LearningLanguageOption.URDU -> StudyNotesLanguageProfile(
                isRtl = true,
                exerciseSectionTitle = "مشقی سوالات (Practice Exercises)",
                solutionsSectionTitle = "جوابی کلید اور تفصیلی حل (Answer Key and Detailed Solutions)",
                instructionBlock = listOf(
                    "LANGUAGE REQUIREMENT — URDU (اردو رسم الخط):",
                    "- Write the ENTIRE study notes document—title, headings, explanations, definitions, solved examples, tables, practice exercises, and answer key—in clear, natural, textbook-standard Urdu script.",
                    "- Keep standard scientific/mathematical terms accurate in Urdu, and include the standard English technical term in parentheses on first use where helpful (e.g., قوت (Force), دباؤ (Pressure)).",
                    "- Keep all mathematical equations, formulas, SI units, and algebraic steps in clean LaTeX (`\$...\$` inline, `\$\$...\$\$` display) so MathJax renders them cleanly left-to-right inside Urdu right-to-left text.",
                    "- Do NOT write Roman Urdu; write genuine Urdu script throughout.",
                    "- Ensure the two final major sections are headed exactly:",
                    "  `## مشقی سوالات (Practice Exercises)`",
                    "  `## جوابی کلید اور تفصیلی حل (Answer Key and Detailed Solutions)`"
                ).joinToString("\n")
            )

            LearningLanguageOption.ENGLISH -> StudyNotesLanguageProfile(
                isRtl = false,
                exerciseSectionTitle = "Practice Exercises",
                solutionsSectionTitle = "Answer Key and Detailed Solutions",
                instructionBlock = listOf(
                    "LANGUAGE REQUIREMENT — ENGLISH:",
                    "- Write the ENTIRE study notes document in crisp, natural, student-friendly academic English calibrated to the student's exact class level.",
                    "- Keep all mathematical equations, formulas, SI units, and algebraic steps in clean LaTeX (`\$...\$` inline, `\$\$...\$\$` display).",
                    "- Ensure the two final major sections are headed exactly:",
                    "  `## Practice Exercises`",
                    "  `## Answer Key and Detailed Solutions`"
                ).joinToString("\n")
            )
        }

    fun buildTitle(config: ValidatedStudyNotesConfig): String =
        "${config.topic} — ${config.subject} Study Notes"

    fun buildSubtitle(config: ValidatedStudyNotesConfig): String =
        "${config.effectiveEducationLevel} · ${config.effectiveEducationBoard} · ${config.language.displayLabel}"

    fun validateAndBuildPrompt(
        form: StudyNotesFormState
    ): Pair<StudyNotesPromptPayload?, StudyNotesValidationResult> {
        val sanitizedForm = form.copy(
            customEducationLevel = sanitizeSingleLine(form.customEducationLevel, MAX_CUSTOM_LEVEL_LENGTH),
            customEducationBoard = sanitizeSingleLine(form.customEducationBoard, MAX_CUSTOM_BOARD_LENGTH),
            subject = sanitizeSingleLine(form.subject, MAX_SUBJECT_LENGTH),
            topic = sanitizeSingleLine(form.topic, MAX_TOPIC_LENGTH)
        )
        val validation = StudentLearningZoneValidator.validateStudyNotes(sanitizedForm)
        val config = validation.validatedConfig
        if (!validation.isValid || config == null) {
            return null to validation
        }
        return buildPrompt(config) to validation
    }

    fun buildPrompt(config: ValidatedStudyNotesConfig): StudyNotesPromptPayload {
        val levelProfile = describePedagogicalLevel(config.educationLevel, config.effectiveEducationLevel)
        val languageProfile = describeLanguageInstructions(config.language)

        val systemInstructions = listOf(
            "You are CHATOFF AI, an expert, patient, deeply knowledgeable classroom teacher writing comprehensive, textbook-quality Study Notes for a student inside the CHATOFF AI Student Learning Zone.",
            "",
            "CORE EDUCATIONAL MISSION:",
            "- Teach the topic thoroughly so a student reading these notes can genuinely understand every concept from scratch, solve problems independently, avoid common exam traps, and revise confidently.",
            "- Keep every section crisp, rich, and well-paced (high educational density without repetitive padding) so the entire 17-section notes, board-style exercises, and complete answer key finish cleanly.",
            "- Write real, complete, rich educational content — NEVER write placeholders, meta-commentary about AI, or filler.",
            "- NEVER claim that practice questions are official past-year board examination papers. Always frame them honestly as board-style practice questions aligned to the curriculum.",
            "",
            "LEVEL ADAPTATION (MANDATORY):",
            levelProfile.guidance,
            "",
            languageProfile.instructionBlock,
            "",
            "MATHEMATICAL, SCIENTIFIC & VISUAL FORMATTING RULES:",
            "- Format EVERY mathematical expression, variable equation, fraction, exponent, and formula using valid LaTeX: inline `\$ ... \$` and centered display `\$\$ ... \$\$`.",
            "- Whenever a formula is introduced, immediately define every symbol clearly along with its SI / standard unit.",
            "- In every solved numerical or algebraic example, NEVER skip steps. Show: Given / What to Find -> Formula / Rule -> Step-by-Step Substitution & Calculation -> Final Answer with Unit.",
            "- Use clean Markdown tables for comparisons, formulas, properties, or classification summaries.",
            "- Where a diagram helps understanding (such as circuits, force diagrams, life processes, flowcharts, or number lines), include a clean, labeled text/ASCII diagram inside a fenced code block (```text ... ```) or a structured labeled breakdown.",
            "- Use clean Markdown headings (`#`, `##`, `###`), bullet points, bold key terms, and clear spacing so the notes read beautifully on mobile and tablet screens AND export cleanly to PDF and Microsoft Word (.docx).",
            "- Do NOT use raw HTML tags (like `<table>`, `<div>`, `<br>`) in the Markdown.",
            "",
            "COMPREHENSIVE STUDY NOTES STRUCTURE:",
            "Cover the following 17 teaching sections naturally and thoroughly (adapt section emphasis cleanly to the subject/topic without forcing irrelevant content; translate section headings into the requested learning language when Hindi or Urdu is chosen):",
            "1. Topic Introduction",
            "2. Learning Objectives",
            "3. Prerequisite Knowledge",
            "4. Basic Concepts",
            "5. Important Definitions",
            "6. Detailed Concept-by-Concept Explanation",
            "7. Step-by-Step Explanation",
            "8. Easy Examples",
            "9. Real-Life Applications",
            "10. Solved Examples (step-by-step worked problems / numericals where relevant)",
            "11. Important Terms and Keywords",
            "12. Tables and Diagrams Where Relevant",
            "13. Connections Between Concepts",
            "14. Common Misconceptions",
            "15. Important Examination Points",
            "16. Quick Revision Notes",
            "17. Memory Tricks",
            "",
            "BOARD-STYLE PRACTICE EXERCISES & SEPARATE ANSWER KEY (MANDATORY):",
            "- After completing the study notes sections, add a clear major section headed `## ${languageProfile.exerciseSectionTitle}`.",
            "- Explicitly note in one short line that these are board-style practice questions designed to match the curriculum pattern.",
            "- Include relevant question categories suited to the class level and topic from: (1) Multiple Choice Questions (MCQs), (2) Fill in the Blanks, (3) True or False, (4) Match the Following (as a clean Markdown table), (5) Very Short Answer Questions, (6) Short Answer Questions, (7) Long Answer Questions, (8) Application-Based Questions, (9) Competency-Based Questions, (10) Higher Order Thinking Skills (HOTS).",
            "- Do NOT reveal answers inside the Practice Exercises section.",
            "- Then add a completely separate final major section headed `## ${languageProfile.solutionsSectionTitle}`.",
            "- Provide clear answers and concise step-by-step explanations for EVERY exercise question, explaining WHY each answer is correct so the student learns from checking their work."
        ).joinToString("\n")

        val userPrompt = listOf(
            "Please generate complete, teacher-depth Study Notes with board-style Practice Exercises and a separate Answer Key & Detailed Solutions for the following academic request:",
            "",
            "- Education Level / Class: ${config.effectiveEducationLevel}",
            "- Education Board / Curriculum: ${config.effectiveEducationBoard}",
            "- Subject: ${config.subject}",
            "- Lesson / Topic: ${config.topic}",
            "- Learning Language: ${config.language.displayLabel}",
            "",
            "Start directly with a clean `#` document title for the topic (no preamble like \"Sure, here are your notes\") and deliver the complete, well-structured notes through the final Answer Key & Detailed Solutions section."
        ).joinToString("\n")

        return StudyNotesPromptPayload(
            config = config,
            suggestedTitle = buildTitle(config),
            suggestedSubtitle = buildSubtitle(config),
            systemInstructions = systemInstructions,
            userPrompt = userPrompt,
            isRtl = languageProfile.isRtl,
            exerciseSectionTitle = languageProfile.exerciseSectionTitle,
            solutionsSectionTitle = languageProfile.solutionsSectionTitle
        )
    }

    /**
     * Splits a generated Study Notes Markdown document into logical reading tabs
     * (Complete Notes, Study Notes, Practice Exercises, Answer Key & Solutions)
     * without losing or altering a single line of the original text.
     */
    fun splitDocument(markdown: String): StudyNotesSplitDocument {
        val normalized = markdown.replace("\r\n", "\n").trim()
        if (normalized.isEmpty()) {
            return StudyNotesSplitDocument(
                fullMarkdown = "",
                notesMarkdown = "",
                exercisesMarkdown = "",
                solutionsMarkdown = "",
                hasExercises = false,
                hasSolutions = false
            )
        }

        val lines = normalized.split("\n")
        var exercisesIdx = -1
        var solutionsIdx = -1
        var inFence = false

        for (i in lines.indices) {
            val trimmed = lines[i].trim()
            if (trimmed.startsWith("```")) {
                inFence = !inFence
                continue
            }
            if (inFence) continue

            if (exercisesIdx == -1 && EXERCISES_HEADING_REGEX.containsMatchIn(trimmed)) {
                exercisesIdx = i
                continue
            }
            if (
                solutionsIdx == -1 &&
                SOLUTIONS_HEADING_REGEX.containsMatchIn(trimmed) &&
                (exercisesIdx == -1 || i > exercisesIdx)
            ) {
                solutionsIdx = i
            }
        }

        val notesEnd = when {
            exercisesIdx != -1 -> exercisesIdx
            solutionsIdx != -1 -> solutionsIdx
            else -> lines.size
        }
        val notesMarkdown = lines.subList(0, notesEnd).joinToString("\n").trim()

        val exercisesMarkdown = if (exercisesIdx != -1) {
            val exEnd = if (solutionsIdx != -1) solutionsIdx else lines.size
            lines.subList(exercisesIdx, exEnd).joinToString("\n").trim()
        } else {
            ""
        }

        val solutionsMarkdown = if (solutionsIdx != -1) {
            lines.subList(solutionsIdx, lines.size).joinToString("\n").trim()
        } else {
            ""
        }

        return StudyNotesSplitDocument(
            fullMarkdown = normalized,
            notesMarkdown = notesMarkdown.ifEmpty { normalized },
            exercisesMarkdown = exercisesMarkdown,
            solutionsMarkdown = solutionsMarkdown,
            hasExercises = exercisesMarkdown.isNotEmpty(),
            hasSolutions = solutionsMarkdown.isNotEmpty()
        )
    }
}
