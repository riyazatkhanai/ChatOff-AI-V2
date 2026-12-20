/**
 * CHATOFF AI — Student Learning Zone (Phase 2)
 * Dedicated AI Study Notes Prompt Architecture, Server/Client Validator & Section Parser.
 *
 * Strictly isolated from Teacher Toolkit prompts and the 7 subject-specific chat prompts.
 */

import {
  EDUCATION_BOARD_OPTIONS,
  EDUCATION_LEVEL_OPTIONS,
  LEARNING_LANGUAGE_OPTIONS,
  validateStudyNotesForm,
  type EducationBoardId,
  type EducationLevelId,
  type LearningLanguageId,
  type StudyNotesFormState,
  type ValidatedStudyNotesConfig,
} from '../data/studentLearningZone.ts';

export interface StudyNotesGenerationPayload {
  educationLevel: EducationLevelId;
  customEducationLevel?: string;
  educationBoard: EducationBoardId;
  customEducationBoard?: string;
  subject: string;
  topic: string;
  language: LearningLanguageId;
}

export interface BuiltStudyNotesPrompt {
  config: ValidatedStudyNotesConfig;
  suggestedTitle: string;
  suggestedSubtitle: string;
  systemInstruction: string;
  userPrompt: string;
}

export type StudyNotesPromptValidationResult =
  | { ok: true; data: BuiltStudyNotesPrompt }
  | { ok: false; error: string };

export const STUDY_NOTES_FIELD_LIMITS = {
  MAX_CUSTOM_LEVEL_LENGTH: 120,
  MAX_CUSTOM_BOARD_LENGTH: 120,
  MAX_SUBJECT_LENGTH: 120,
  MAX_TOPIC_LENGTH: 200,
} as const;

const VALID_LEVEL_IDS = new Set<string>(EDUCATION_LEVEL_OPTIONS.map((opt) => opt.id));
const VALID_BOARD_IDS = new Set<string>(EDUCATION_BOARD_OPTIONS.map((opt) => opt.id));
const VALID_LANGUAGE_IDS = new Set<string>(LEARNING_LANGUAGE_OPTIONS.map((opt) => opt.id));

function sanitizeLineText(raw: unknown, maxLength: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * Class / education-level adaptation matrix so Class 5, Class 6, Class 8, Class 10,
 * Class 12, and University study notes genuinely differ in tone, vocabulary, depth,
 * and mathematical/conceptual rigor.
 */
export function describePedagogicalLevel(
  levelId: EducationLevelId,
  effectiveLevelLabel: string
): {
  band: 'primary' | 'middle' | 'secondary_board' | 'higher_secondary' | 'higher_education' | 'custom';
  guidance: string;
} {
  switch (levelId) {
    case 'CLASS_1':
    case 'CLASS_2':
    case 'CLASS_3':
    case 'CLASS_4':
    case 'CLASS_5':
      return {
        band: 'primary',
        guidance: [
          `Target Level: Primary School (${effectiveLevelLabel}).`,
          '- Tone & Vocabulary: Warm, gentle, encouraging, and crystal clear. Use short sentences and everyday words a primary school student immediately understands.',
          '- Explanation Style: Teach through familiar home, classroom, playground, and nature observations. Avoid unnecessary university jargon or complex algebraic derivations.',
          '- Math & Science Depth: Keep calculations simple, concrete, and carefully walked through one tiny step at a time.',
          '- Exercises: Age-appropriate, clear, engaging board-style practice questions (skip overly abstract HOTS jargon while keeping gentle thinking questions).',
        ].join('\n'),
      };

    case 'CLASS_6':
    case 'CLASS_7':
    case 'CLASS_8':
      return {
        band: 'middle',
        guidance: [
          `Target Level: Middle School (${effectiveLevelLabel}).`,
          '- Tone & Vocabulary: Friendly, structured school-textbook teacher style. Introduce core academic terms clearly and explain every new term in plain language immediately.',
          '- Explanation Style: Build intuitively from everyday experiences to textbook definitions, clear principles, labeled diagrams/tables, and worked examples.',
          '- Math & Science Depth: Show formulas clearly, define every symbol and unit, and work out every algebraic or numerical step cleanly without skipping intermediate steps.',
          '- Exercises: Complete middle-school board-style practice set with balanced conceptual, numerical, short-answer, and reasoning questions.',
        ].join('\n'),
      };

    case 'CLASS_9':
    case 'CLASS_10':
      return {
        band: 'secondary_board',
        guidance: [
          `Target Level: Secondary / Board Exam Level (${effectiveLevelLabel}).`,
          '- Tone & Vocabulary: Authoritative, clear, board-examination-focused classroom teacher depth. Use accurate syllabus terminology and formal definitions expected by board examiners.',
          '- Explanation Style: Cover laws, derivations/reasoning, formulas, SI units, graphical/circuit/process diagrams, structured comparisons, and scoring exam tips.',
          '- Math & Science Depth: Full formula explanations, dimensional/unit discipline, multi-step board-level numericals with Given → Formula → Substitution → Calculation → Answer with Unit.',
          '- Exercises: Rigorous board-style practice questions across objective, short/long descriptive, application, competency-based, and HOTS categories.',
        ].join('\n'),
      };

    case 'CLASS_11':
    case 'CLASS_12':
      return {
        band: 'higher_secondary',
        guidance: [
          `Target Level: Higher Secondary / Senior Board Level (${effectiveLevelLabel}).`,
          '- Tone & Vocabulary: Analytical, rigorous, conceptually deep senior-secondary teaching style.',
          '- Explanation Style: Include formal definitions, derivations, mathematical relationships, edge cases, limiting conditions, graphical analysis, and cross-topic connections.',
          '- Math & Science Depth: Complete symbolic precision in LaTeX, unit analysis, multi-step analytical and numerical problem solving, and exam-relevant distinctions.',
          '- Exercises: High-standard board-style practice questions including assertion/competency, derivation/analytical, numerical, and HOTS problems.',
        ].join('\n'),
      };

    case 'DIPLOMA':
    case 'UNDERGRADUATE':
    case 'POSTGRADUATE':
    case 'COLLEGE_UNIVERSITY':
      return {
        band: 'higher_education',
        guidance: [
          `Target Level: Higher Education (${effectiveLevelLabel}).`,
          '- Tone & Vocabulary: Academic, scholarly, precise, and structured for college/university mastery.',
          '- Explanation Style: Emphasize theoretical foundations, formal frameworks, mathematical or analytical formulations, practical engineering/scientific/domain applications, and critical distinctions.',
          '- Math & Science Depth: Rigorous notation, derivations, boundary conditions, worked academic problems, and structured analytical tables.',
          '- Exercises: University-style practice exercises spanning conceptual checks, analytical problems, case/application questions, and higher-order synthesis.',
        ].join('\n'),
      };

    case 'OTHER_CUSTOM':
    default:
      return {
        band: 'custom',
        guidance: [
          `Target Level: Custom Academic Level (${effectiveLevelLabel}).`,
          `- Calibrate tone, vocabulary, conceptual rigor, and exercise complexity accurately to match "${effectiveLevelLabel}".`,
          '- Maintain crystal-clear teacher-depth explanations, clean step-by-step workings, and accurate curriculum-style practice questions.',
        ].join('\n'),
      };
  }
}

export function describeLanguageInstructions(language: LearningLanguageId): {
  isRtl: boolean;
  exerciseSectionTitle: string;
  solutionsSectionTitle: string;
  instructionBlock: string;
} {
  switch (language) {
    case 'HINDI':
      return {
        isRtl: false,
        exerciseSectionTitle: 'अभ्यास प्रश्न (Practice Exercises)',
        solutionsSectionTitle: 'उत्तर कुंजी एवं विस्तृत समाधान (Answer Key and Detailed Solutions)',
        instructionBlock: [
          'LANGUAGE REQUIREMENT — HINDI (देवनागरी लिपि):',
          '- Write the ENTIRE study notes document—title, headings, explanations, definitions, solved examples, tables, practice exercises, and answer key—in clear, natural, textbook-standard Hindi (Devanagari script).',
          '- Keep standard scientific/mathematical terms accurate in Hindi, and include the standard English technical term in parentheses on first use where helpful (e.g., विद्युत धारा (Electric Current), प्रतिरोध (Resistance)).',
          '- Keep all mathematical equations, formulas, SI units, and algebraic steps in clean LaTeX (`$...$` inline, `$$...$$` display) so MathJax renders them sharply.',
          '- Use clear Hindi headings and ensure the two final major sections are headed exactly:',
          '  `## अभ्यास प्रश्न (Practice Exercises)`',
          '  `## उत्तर कुंजी एवं विस्तृत समाधान (Answer Key and Detailed Solutions)`',
        ].join('\n'),
      };

    case 'URDU':
      return {
        isRtl: true,
        exerciseSectionTitle: 'مشقی سوالات (Practice Exercises)',
        solutionsSectionTitle: 'جوابی کلید اور تفصیلی حل (Answer Key and Detailed Solutions)',
        instructionBlock: [
          'LANGUAGE REQUIREMENT — URDU (اردو رسم الخط):',
          '- Write the ENTIRE study notes document—title, headings, explanations, definitions, solved examples, tables, practice exercises, and answer key—in clear, natural, textbook-standard Urdu script.',
          '- Keep standard scientific/mathematical terms accurate in Urdu, and include the standard English technical term in parentheses on first use where helpful (e.g., قوت (Force), دباؤ (Pressure)).',
          '- Keep all mathematical equations, formulas, SI units, and algebraic steps in clean LaTeX (`$...$` inline, `$$...$$` display) so MathJax renders them cleanly left-to-right inside Urdu right-to-left text.',
          '- Do NOT write Roman Urdu; write genuine Urdu script throughout.',
          '- Ensure the two final major sections are headed exactly:',
          '  `## مشقی سوالات (Practice Exercises)`',
          '  `## جوابی کلید اور تفصیلی حل (Answer Key and Detailed Solutions)`',
        ].join('\n'),
      };

    case 'ENGLISH':
    default:
      return {
        isRtl: false,
        exerciseSectionTitle: 'Practice Exercises',
        solutionsSectionTitle: 'Answer Key and Detailed Solutions',
        instructionBlock: [
          'LANGUAGE REQUIREMENT — ENGLISH:',
          '- Write the ENTIRE study notes document in crisp, natural, student-friendly academic English calibrated to the student’s exact class level.',
          '- Keep all mathematical equations, formulas, SI units, and algebraic steps in clean LaTeX (`$...$` inline, `$$...$$` display).',
          '- Ensure the two final major sections are headed exactly:',
          '  `## Practice Exercises`',
          '  `## Answer Key and Detailed Solutions`',
        ].join('\n'),
      };
  }
}

export function buildStudyNotesTitle(config: ValidatedStudyNotesConfig): string {
  return `${config.topic} — ${config.subject} Study Notes`;
}

export function buildStudyNotesSubtitle(config: ValidatedStudyNotesConfig): string {
  return `${config.effectiveEducationLevel} · ${config.effectiveEducationBoard} · ${config.languageLabel}`;
}

/**
 * Validates raw Study Notes request payload (both client and server) and constructs
 * the dedicated CHATOFF AI Student Learning Zone Study Notes system + user prompt.
 */
export function validateAndBuildStudyNotesPrompt(
  rawPayload: unknown
): StudyNotesPromptValidationResult {
  if (!rawPayload || typeof rawPayload !== 'object') {
    return { ok: false, error: 'Please provide valid Study Notes details.' };
  }

  const obj = rawPayload as Record<string, unknown>;
  const educationLevel = typeof obj.educationLevel === 'string' ? obj.educationLevel.trim() : '';
  const educationBoard = typeof obj.educationBoard === 'string' ? obj.educationBoard.trim() : '';
  const language = typeof obj.language === 'string' ? obj.language.trim() : 'ENGLISH';

  if (!VALID_LEVEL_IDS.has(educationLevel)) {
    return { ok: false, error: 'Please select a valid Education Level / Class.' };
  }
  if (!VALID_BOARD_IDS.has(educationBoard)) {
    return { ok: false, error: 'Please select a valid Education Board / Curriculum.' };
  }
  if (!VALID_LANGUAGE_IDS.has(language)) {
    return { ok: false, error: 'Please select English, Hindi, or Urdu as the learning language.' };
  }

  const formState: StudyNotesFormState = {
    educationLevel: educationLevel as EducationLevelId,
    customEducationLevel: sanitizeLineText(
      obj.customEducationLevel,
      STUDY_NOTES_FIELD_LIMITS.MAX_CUSTOM_LEVEL_LENGTH
    ),
    educationBoard: educationBoard as EducationBoardId,
    customEducationBoard: sanitizeLineText(
      obj.customEducationBoard,
      STUDY_NOTES_FIELD_LIMITS.MAX_CUSTOM_BOARD_LENGTH
    ),
    subject: sanitizeLineText(obj.subject, STUDY_NOTES_FIELD_LIMITS.MAX_SUBJECT_LENGTH),
    topic: sanitizeLineText(obj.topic, STUDY_NOTES_FIELD_LIMITS.MAX_TOPIC_LENGTH),
    language: language as LearningLanguageId,
  };

  const validation = validateStudyNotesForm(formState);
  if (!validation.isValid || !validation.validatedConfig) {
    const firstError =
      validation.customEducationLevelError ||
      validation.customEducationBoardError ||
      validation.subjectError ||
      validation.topicError ||
      'Please complete all required Study Notes fields.';
    return { ok: false, error: firstError };
  }

  const config = validation.validatedConfig;
  const levelInfo = describePedagogicalLevel(formState.educationLevel, config.effectiveEducationLevel);
  const langInfo = describeLanguageInstructions(config.language);

  const systemInstruction = [
    'You are CHATOFF AI, an expert, patient, deeply knowledgeable classroom teacher writing comprehensive, textbook-quality Study Notes for a student inside the CHATOFF AI Student Learning Zone.',
    '',
    'CORE EDUCATIONAL MISSION:',
    '- Teach the topic thoroughly so a student reading these notes can genuinely understand every concept from scratch, solve problems independently, avoid common exam traps, and revise confidently.',
    '- Keep every section crisp, rich, and well-paced (high educational density without repetitive padding) so the entire 17-section notes, board-style exercises, and complete answer key finish cleanly.',
    '- Write real, complete, rich educational content — NEVER write placeholders, meta-commentary about AI, or filler.',
    '- NEVER claim that practice questions are official past-year board examination papers. Always frame them honestly as board-style practice questions aligned to the curriculum.',
    '',
    'LEVEL ADAPTATION (MANDATORY):',
    levelInfo.guidance,
    '',
    langInfo.instructionBlock,
    '',
    'MATHEMATICAL, SCIENTIFIC & VISUAL FORMATTING RULES:',
    '- Format EVERY mathematical expression, variable equation, fraction, exponent, and formula using valid LaTeX: inline `$ ... $` and centered display `$$ ... $$`.',
    '- Whenever a formula is introduced, immediately define every symbol clearly along with its SI / standard unit.',
    '- In every solved numerical or algebraic example, NEVER skip steps. Show: Given / What to Find → Formula / Rule → Step-by-Step Substitution & Calculation → Final Answer with Unit.',
    '- Use clean Markdown tables for comparisons, formulas, properties, or classification summaries.',
    '- Where a diagram helps understanding (such as circuits, force diagrams, life processes, flowcharts, or number lines), include a clean, labeled text/ASCII diagram inside a fenced code block (```text ... ```) or a structured labeled breakdown.',
    '- Use clean Markdown headings (`#`, `##`, `###`), bullet points, bold key terms, and clear spacing so the notes read beautifully on mobile and desktop AND export cleanly to PDF and Microsoft Word (.docx).',
    '- Do NOT use raw HTML tags (like `<table>`, `<div>`, `<br>`) in the Markdown.',
    '',
    'COMPREHENSIVE STUDY NOTES STRUCTURE:',
    'Cover the following 17 teaching sections naturally and thoroughly (adapt section emphasis cleanly to the subject/topic without forcing irrelevant content; translate section headings into the requested learning language when Hindi or Urdu is chosen):',
    '1. Topic Introduction',
    '2. Learning Objectives',
    '3. Prerequisite Knowledge',
    '4. Basic Concepts',
    '5. Important Definitions',
    '6. Detailed Concept-by-Concept Explanation',
    '7. Step-by-Step Explanation',
    '8. Easy Examples',
    '9. Real-Life Applications',
    '10. Solved Examples (step-by-step worked problems / numericals where relevant)',
    '11. Important Terms and Keywords',
    '12. Tables and Diagrams Where Relevant',
    '13. Connections Between Concepts',
    '14. Common Misconceptions',
    '15. Important Examination Points',
    '16. Quick Revision Notes',
    '17. Memory Tricks',
    '',
    'BOARD-STYLE PRACTICE EXERCISES & SEPARATE ANSWER KEY (MANDATORY):',
    `- After completing the study notes sections, add a clear major section headed \`## ${langInfo.exerciseSectionTitle}\`.`,
    '- Explicitly note in one short line that these are board-style practice questions designed to match the curriculum pattern.',
    '- Include relevant question categories suited to the class level and topic from: (1) Multiple Choice Questions (MCQs), (2) Fill in the Blanks, (3) True or False, (4) Match the Following (as a clean Markdown table), (5) Very Short Answer Questions, (6) Short Answer Questions, (7) Long Answer Questions, (8) Application-Based Questions, (9) Competency-Based Questions, (10) Higher Order Thinking Skills (HOTS).',
    '- Do NOT reveal answers inside the Practice Exercises section.',
    `- Then add a completely separate final major section headed \`## ${langInfo.solutionsSectionTitle}\`.`,
    '- Provide clear answers and concise step-by-step explanations for EVERY exercise question, explaining WHY each answer is correct so the student learns from checking their work.',
  ].join('\n');

  const userPrompt = [
    'Please generate complete, teacher-depth Study Notes with board-style Practice Exercises and a separate Answer Key & Detailed Solutions for the following academic request:',
    '',
    `- Education Level / Class: ${config.effectiveEducationLevel}`,
    `- Education Board / Curriculum: ${config.effectiveEducationBoard}`,
    `- Subject: ${config.subject}`,
    `- Lesson / Topic: ${config.topic}`,
    `- Learning Language: ${config.languageLabel}`,
    '',
    'Start directly with a clean `#` document title for the topic (no preamble like "Sure, here are your notes") and deliver the complete, well-structured notes through the final Answer Key & Detailed Solutions section.',
  ].join('\n');

  return {
    ok: true,
    data: {
      config,
      suggestedTitle: buildStudyNotesTitle(config),
      suggestedSubtitle: buildStudyNotesSubtitle(config),
      systemInstruction,
      userPrompt,
    },
  };
}

// =============================================================================
// Study Notes Document Section Splitter (English / Hindi / Urdu resilient)
// =============================================================================

export interface SplitStudyNotesDocument {
  fullMarkdown: string;
  notesMarkdown: string;
  exercisesMarkdown: string;
  solutionsMarkdown: string;
  hasExercises: boolean;
  hasSolutions: boolean;
}

const EXERCISES_HEADING_PATTERN =
  /^#{1,3}\s+(?:(?:\d+[.)]\s*)?(?:practice\s+exercises?|board[\s-]style\s+practice\s+exercises?|exercises?\s*(?:&|and)?\s*practice|अभ्यास\s*प्रश्न|مشقی\s*سوالات))/i;

const SOLUTIONS_HEADING_PATTERN =
  /^#{1,3}\s+(?:(?:\d+[.)]\s*)?(?:answer\s+key(?:\s*(?:&|and)\s*(?:detailed\s+)?solutions?)?|detailed\s+solutions?|solutions?\s*(?:&|and)\s*answer\s+key|उत्तर\s*कुंजी|جوابی\s*کلید))/i;

/**
 * Splits a generated Study Notes Markdown document into logical reading tabs
 * (Complete Document, Study Notes, Practice Exercises, Answer Key & Solutions)
 * without ever losing or modifying a single line of the original text.
 */
export function splitStudyNotesDocument(markdown: string): SplitStudyNotesDocument {
  const normalized = markdown.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return {
      fullMarkdown: '',
      notesMarkdown: '',
      exercisesMarkdown: '',
      solutionsMarkdown: '',
      hasExercises: false,
      hasSolutions: false,
    };
  }

  const lines = normalized.split('\n');
  let exercisesIdx = -1;
  let solutionsIdx = -1;
  let inFence = false;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    if (exercisesIdx === -1 && EXERCISES_HEADING_PATTERN.test(trimmed)) {
      exercisesIdx = i;
      continue;
    }
    if (
      solutionsIdx === -1 &&
      SOLUTIONS_HEADING_PATTERN.test(trimmed) &&
      (exercisesIdx === -1 || i > exercisesIdx)
    ) {
      solutionsIdx = i;
    }
  }

  const notesEnd =
    exercisesIdx !== -1 ? exercisesIdx : solutionsIdx !== -1 ? solutionsIdx : lines.length;
  const notesMarkdown = lines.slice(0, notesEnd).join('\n').trim();

  let exercisesMarkdown = '';
  if (exercisesIdx !== -1) {
    const exEnd = solutionsIdx !== -1 ? solutionsIdx : lines.length;
    exercisesMarkdown = lines.slice(exercisesIdx, exEnd).join('\n').trim();
  }

  let solutionsMarkdown = '';
  if (solutionsIdx !== -1) {
    solutionsMarkdown = lines.slice(solutionsIdx).join('\n').trim();
  }

  return {
    fullMarkdown: normalized,
    notesMarkdown: notesMarkdown || normalized,
    exercisesMarkdown,
    solutionsMarkdown,
    hasExercises: exercisesMarkdown.length > 0,
    hasSolutions: solutionsMarkdown.length > 0,
  };
}
