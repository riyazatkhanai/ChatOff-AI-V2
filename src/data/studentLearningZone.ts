/**
 * Student Learning Zone — Shared Web Models, Curriculum Options & Pure Validator.
 * Mirrors native Android `StudentLearningZoneModels.kt` for strict Android–Web feature parity.
 */

import type { StudentLearningZoneModuleId } from '../types/chat.ts';

export type StudentAccentTone = 'blue' | 'emerald' | 'purple' | 'orange';

export interface StudentRoadmapCapability {
  readonly title: string;
  readonly detail: string;
}

export interface StudentLearningZoneModuleDefinition {
  readonly id: StudentLearningZoneModuleId;
  readonly code: string;
  readonly title: string;
  readonly subtitle: string;
  readonly categoryLabel: string;
  readonly isPrimary: boolean;
  readonly accentTone: StudentAccentTone;
  readonly plannedSummary: string;
  readonly roadmapCapabilities: readonly StudentRoadmapCapability[];
}

export const STUDENT_LEARNING_ZONE_META = {
  title: 'Student Learning Zone',
  homeSubtitle: 'Your AI-Powered Learning Workspace',
  homeTagline: 'Learn · Understand · Practice · Evaluate · Improve',
  dashboardSubtitle:
    'Study deeply, practice smarter, test your understanding, and track your academic growth.',
  primarySectionLabel: 'Primary Learning Workspaces',
  additionalSectionLabel: 'More Student Tools',
  subjectExamples: [
    'Mathematics',
    'Science',
    'English',
    'Physics',
    'Chemistry',
    'Biology',
    'History',
    'Geography',
    'Economics',
  ] as const,
  topicExample: 'Force and Pressure',
} as const;

export const STUDENT_LEARNING_ZONE_MODULES: readonly StudentLearningZoneModuleDefinition[] = [
  {
    id: 'study_notes',
    code: '01',
    title: 'Study Notes',
    subtitle:
      'Detailed textbook-depth chapter explanations, diagrams, solved numericals, and board-style exercises.',
    categoryLabel: 'Primary · Deep Concept Learning',
    isPrimary: true,
    accentTone: 'blue',
    plannedSummary:
      'Generate comprehensive, teacher-depth study notes aligned to your class, board, and preferred language, ready for PDF and Word export.',
    roadmapCapabilities: [
      {
        title: '17-Part Teacher-Depth Chapter Structure',
        detail:
          'Covers introduction, definitions, step-by-step derivations, formulas, diagrams, real-life examples, mistakes to avoid, and quick revision.',
      },
      {
        title: 'Board-Aligned Exercises & Answer Key',
        detail:
          'Includes MCQs, True/False, Fill in the Blanks, Match the Following, Short & Long Answers, HOTS, and Competency-Based Questions.',
      },
      {
        title: 'Clean PDF & Word Export Pipeline',
        detail:
          "Reuses the existing CHATOFF AI MathJax and document export engine for crisp study booklets.",
      },
    ],
  },
  {
    id: 'quiz_and_test',
    code: '02',
    title: 'Quiz & Test',
    subtitle:
      'Configure chapter-wise quizzes and timed mock exams with custom marks, difficulty, and question types.',
    categoryLabel: 'Primary · Self-Evaluation & Exams',
    isPrimary: true,
    accentTone: 'emerald',
    plannedSummary:
      'Design focused quizzes or full mock tests tailored to your curriculum, then take them in a distraction-free exam mode with mistake explanations.',
    roadmapCapabilities: [
      {
        title: 'Focused One-Question-at-a-Time Exam Mode',
        detail:
          'Navigate smoothly with Next/Previous, a visual Question Palette, Review flags, and optional countdown timer.',
      },
      {
        title: 'Honest Exam Conditions',
        detail: 'Answers stay hidden while the test is in progress and unlock only after submission.',
      },
      {
        title: 'Mistake Analysis & Step-by-Step Explanations',
        detail:
          'See score, percentage, accuracy, and clear explanations of why an answer was wrong and why the correct answer is right.',
      },
    ],
  },
  {
    id: 'practice_zone',
    code: '03',
    title: 'Practice Zone',
    subtitle:
      'Targeted topic drills, step-by-step hints, and skill-building exercises for daily mastery.',
    categoryLabel: 'Guided Concept Practice',
    isPrimary: false,
    accentTone: 'purple',
    plannedSummary:
      'Build confidence at your own pace with structured chapter drills, progressive hints, and worked solution steps.',
    roadmapCapabilities: [
      {
        title: 'Topic-Wise Practice Sets',
        detail:
          'Focus on specific formulas, grammar rules, numericals, or conceptual weak spots one chapter at a time.',
      },
      {
        title: 'Step-by-Step Guided Hints',
        detail:
          'Unlock progressive hints before viewing the full solution so you learn how to solve problems independently.',
      },
      {
        title: 'Printable Practice Worksheets',
        detail:
          "Export completed or blank practice sheets to PDF or Word using CHATOFF AI's shared document exporter.",
      },
    ],
  },
  {
    id: 'my_progress',
    code: '04',
    title: 'My Progress',
    subtitle:
      'Track quiz accuracy, strong subjects, improvement areas, and consistent study habits.',
    categoryLabel: 'Performance & Growth Tracking',
    isPrimary: false,
    accentTone: 'orange',
    plannedSummary:
      'Monitor how your accuracy and chapter mastery improve over time once interactive quizzes and practice sessions are active.',
    roadmapCapabilities: [
      {
        title: 'Subject & Chapter Mastery Overview',
        detail:
          'See real accuracy metrics computed strictly from your completed tests and practice attempts.',
      },
      {
        title: 'Weak Topic Identification',
        detail:
          'Spot recurring mistake patterns early and jump straight into focused revision notes or drills.',
      },
      {
        title: 'Study Consistency Insights',
        detail: 'Review your recent study milestones and exam readiness across subjects.',
      },
    ],
  },
  {
    id: 'ai_study_companion',
    code: '05',
    title: 'AI Study Companion',
    subtitle:
      'Ask follow-up doubts, get simpler analogies, and plan smart chapter revision schedules.',
    categoryLabel: 'Personalized Study Guidance',
    isPrimary: false,
    accentTone: 'blue',
    plannedSummary:
      'A friendly student-focused mentor designed to simplify tough ideas, clarify textbook doubts, and guide daily revision.',
    roadmapCapabilities: [
      {
        title: 'Doubt Clarification by Class Level',
        detail: 'Receive calm, age-appropriate explanations matched to your class and board syllabus.',
      },
      {
        title: "Explain Like I'm Stuck",
        detail:
          'Switch effortlessly between intuitive everyday analogies, formal definitions, and worked examples.',
      },
      {
        title: 'Revision Planning Assistance',
        detail:
          'Organize chapter revision checklists before unit tests, half-yearly exams, and board finals.',
      },
    ],
  },
  {
    id: 'my_learning_history',
    code: '06',
    title: 'My Learning History',
    subtitle:
      'Revisit saved study notes, past quiz attempts, mistake reviews, and exported study files.',
    categoryLabel: 'Saved Library & Review Archive',
    isPrimary: false,
    accentTone: 'emerald',
    plannedSummary:
      'Access every generated study note, completed quiz report, and exported document in one organized student archive.',
    roadmapCapabilities: [
      {
        title: 'Saved Study Notes Library',
        detail:
          'Reopen generated chapter notes anytime, filtered by class, board, subject, and language.',
      },
      {
        title: 'Past Quiz & Test Archive',
        detail:
          'Review previous test submissions, scores, and incorrect-answer explanations before exams.',
      },
      {
        title: 'Exported Document History',
        detail: 'Quickly locate and re-export your PDF and Word study materials.',
      },
    ],
  },
] as const;

export const STUDENT_LEARNING_ZONE_MODULE_IDS: readonly StudentLearningZoneModuleId[] =
  STUDENT_LEARNING_ZONE_MODULES.map((m) => m.id);

export const PRIMARY_STUDENT_MODULES: readonly StudentLearningZoneModuleDefinition[] =
  STUDENT_LEARNING_ZONE_MODULES.filter((m) => m.isPrimary);

export const ADDITIONAL_STUDENT_MODULES: readonly StudentLearningZoneModuleDefinition[] =
  STUDENT_LEARNING_ZONE_MODULES.filter((m) => !m.isPrimary);

export function isStudentLearningZoneModuleId(
  value: string
): value is StudentLearningZoneModuleId {
  return (STUDENT_LEARNING_ZONE_MODULE_IDS as readonly string[]).includes(value);
}

export function getStudentLearningZoneModuleById(
  id: StudentLearningZoneModuleId
): StudentLearningZoneModuleDefinition {
  return (
    STUDENT_LEARNING_ZONE_MODULES.find((m) => m.id === id) ??
    STUDENT_LEARNING_ZONE_MODULES[0]
  );
}

// =============================================================================
// Shared Curriculum, Language & Quiz Options (Exact Parity with Android)
// =============================================================================

export type EducationLevelId =
  | 'CLASS_1'
  | 'CLASS_2'
  | 'CLASS_3'
  | 'CLASS_4'
  | 'CLASS_5'
  | 'CLASS_6'
  | 'CLASS_7'
  | 'CLASS_8'
  | 'CLASS_9'
  | 'CLASS_10'
  | 'CLASS_11'
  | 'CLASS_12'
  | 'DIPLOMA'
  | 'UNDERGRADUATE'
  | 'POSTGRADUATE'
  | 'COLLEGE_UNIVERSITY'
  | 'OTHER_CUSTOM';

export interface EducationLevelOption {
  readonly id: EducationLevelId;
  readonly label: string;
  readonly requiresCustomInput?: boolean;
}

export const EDUCATION_LEVEL_OPTIONS: readonly EducationLevelOption[] = [
  { id: 'CLASS_1', label: 'Class 1' },
  { id: 'CLASS_2', label: 'Class 2' },
  { id: 'CLASS_3', label: 'Class 3' },
  { id: 'CLASS_4', label: 'Class 4' },
  { id: 'CLASS_5', label: 'Class 5' },
  { id: 'CLASS_6', label: 'Class 6' },
  { id: 'CLASS_7', label: 'Class 7' },
  { id: 'CLASS_8', label: 'Class 8' },
  { id: 'CLASS_9', label: 'Class 9' },
  { id: 'CLASS_10', label: 'Class 10' },
  { id: 'CLASS_11', label: 'Class 11' },
  { id: 'CLASS_12', label: 'Class 12' },
  { id: 'DIPLOMA', label: 'Diploma' },
  { id: 'UNDERGRADUATE', label: 'Undergraduate' },
  { id: 'POSTGRADUATE', label: 'Postgraduate' },
  { id: 'COLLEGE_UNIVERSITY', label: 'College / University' },
  { id: 'OTHER_CUSTOM', label: 'Other / Custom', requiresCustomInput: true },
] as const;

export type EducationBoardId =
  | 'CBSE'
  | 'ICSE'
  | 'MAHARASHTRA_STATE_BOARD'
  | 'OTHER_STATE_BOARD'
  | 'OTHER_NATIONAL_INTERNATIONAL'
  | 'UNIVERSITY_COLLEGE_CURRICULUM'
  | 'CUSTOM';

export interface EducationBoardOption {
  readonly id: EducationBoardId;
  readonly label: string;
  readonly supportsCustomInput?: boolean;
  readonly requiresCustomInput?: boolean;
}

export const EDUCATION_BOARD_OPTIONS: readonly EducationBoardOption[] = [
  { id: 'CBSE', label: 'CBSE' },
  { id: 'ICSE', label: 'ICSE' },
  { id: 'MAHARASHTRA_STATE_BOARD', label: 'Maharashtra State Board' },
  {
    id: 'OTHER_STATE_BOARD',
    label: 'Other State Board',
    supportsCustomInput: true,
    requiresCustomInput: false,
  },
  {
    id: 'OTHER_NATIONAL_INTERNATIONAL',
    label: 'Other National / International Board',
    supportsCustomInput: true,
    requiresCustomInput: false,
  },
  { id: 'UNIVERSITY_COLLEGE_CURRICULUM', label: 'University / College Curriculum' },
  {
    id: 'CUSTOM',
    label: 'Custom',
    supportsCustomInput: true,
    requiresCustomInput: true,
  },
] as const;

export type LearningLanguageId = 'ENGLISH' | 'HINDI' | 'URDU';

export interface LearningLanguageOption {
  readonly id: LearningLanguageId;
  readonly label: string;
}

export const LEARNING_LANGUAGE_OPTIONS: readonly LearningLanguageOption[] = [
  { id: 'ENGLISH', label: 'English' },
  { id: 'HINDI', label: 'Hindi' },
  { id: 'URDU', label: 'Urdu' },
] as const;

export type QuizQuestionCountId =
  | 'Q5'
  | 'Q10'
  | 'Q15'
  | 'Q20'
  | 'Q25'
  | 'Q30'
  | 'Q40'
  | 'Q50'
  | 'Q100'
  | 'CUSTOM';

export interface QuizQuestionCountOption {
  readonly id: QuizQuestionCountId;
  readonly label: string;
  readonly fixedCount: number | null;
}

export const QUIZ_QUESTION_COUNT_OPTIONS: readonly QuizQuestionCountOption[] = [
  { id: 'Q5', label: '5', fixedCount: 5 },
  { id: 'Q10', label: '10', fixedCount: 10 },
  { id: 'Q15', label: '15', fixedCount: 15 },
  { id: 'Q20', label: '20', fixedCount: 20 },
  { id: 'Q25', label: '25', fixedCount: 25 },
  { id: 'Q30', label: '30', fixedCount: 30 },
  { id: 'Q40', label: '40', fixedCount: 40 },
  { id: 'Q50', label: '50', fixedCount: 50 },
  { id: 'Q100', label: '100', fixedCount: 100 },
  { id: 'CUSTOM', label: 'Custom Quantity', fixedCount: null },
] as const;

export type QuizDifficultyId =
  | 'EASY'
  | 'MEDIUM'
  | 'HARD'
  | 'ADVANCED'
  | 'OLYMPIAD'
  | 'COMPETITIVE'
  | 'CUSTOM';

export interface QuizDifficultyOption {
  readonly id: QuizDifficultyId;
  readonly label: string;
  readonly requiresCustomInput?: boolean;
}

export const QUIZ_DIFFICULTY_OPTIONS: readonly QuizDifficultyOption[] = [
  { id: 'EASY', label: 'Easy' },
  { id: 'MEDIUM', label: 'Medium' },
  { id: 'HARD', label: 'Hard' },
  { id: 'ADVANCED', label: 'Advanced' },
  { id: 'OLYMPIAD', label: 'Olympiad Level' },
  { id: 'COMPETITIVE', label: 'Competitive Examination Level' },
  { id: 'CUSTOM', label: 'Custom', requiresCustomInput: true },
] as const;

export type QuizQuestionTypeId =
  | 'MCQ'
  | 'TRUE_FALSE'
  | 'FILL_IN_THE_BLANKS'
  | 'MATCH_THE_FOLLOWING'
  | 'SHORT_ANSWER'
  | 'MIXED_OBJECTIVE'
  | 'MIXED_ALL';

export interface QuizQuestionTypeOption {
  readonly id: QuizQuestionTypeId;
  readonly label: string;
}

export const QUIZ_QUESTION_TYPE_OPTIONS: readonly QuizQuestionTypeOption[] = [
  { id: 'MCQ', label: 'MCQ' },
  { id: 'TRUE_FALSE', label: 'True / False' },
  { id: 'FILL_IN_THE_BLANKS', label: 'Fill in the Blanks' },
  { id: 'MATCH_THE_FOLLOWING', label: 'Match the Following' },
  { id: 'SHORT_ANSWER', label: 'Short Answer' },
  { id: 'MIXED_OBJECTIVE', label: 'Mixed Objective Questions' },
  { id: 'MIXED_ALL', label: 'Mixed All Types' },
] as const;

export type QuizTimeLimitId =
  | 'NO_LIMIT'
  | 'MIN_15'
  | 'MIN_30'
  | 'MIN_45'
  | 'MIN_60'
  | 'CUSTOM';

export interface QuizTimeLimitOption {
  readonly id: QuizTimeLimitId;
  readonly label: string;
  readonly minutes: number | null;
}

export const QUIZ_TIME_LIMIT_OPTIONS: readonly QuizTimeLimitOption[] = [
  { id: 'NO_LIMIT', label: 'No Time Limit', minutes: null },
  { id: 'MIN_15', label: '15 Minutes', minutes: 15 },
  { id: 'MIN_30', label: '30 Minutes', minutes: 30 },
  { id: 'MIN_45', label: '45 Minutes', minutes: 45 },
  { id: 'MIN_60', label: '60 Minutes', minutes: 60 },
  { id: 'CUSTOM', label: 'Custom Duration', minutes: null },
] as const;

export const NEGATIVE_MARK_PENALTY_OPTIONS = [0.25, 0.33, 0.5, 1] as const;

// =============================================================================
// Form State & Pure Validation Logic (1:1 Parity with Android Validator)
// =============================================================================

export interface StudyNotesFormState {
  educationLevel: EducationLevelId;
  customEducationLevel: string;
  educationBoard: EducationBoardId;
  customEducationBoard: string;
  subject: string;
  topic: string;
  language: LearningLanguageId;
}

export interface ValidatedStudyNotesConfig {
  effectiveEducationLevel: string;
  effectiveEducationBoard: string;
  subject: string;
  topic: string;
  language: LearningLanguageId;
  languageLabel: string;
}

export interface StudyNotesValidationResult {
  isValid: boolean;
  customEducationLevelError: string | null;
  customEducationBoardError: string | null;
  subjectError: string | null;
  topicError: string | null;
  validatedConfig: ValidatedStudyNotesConfig | null;
}

export interface QuizTestFormState {
  educationLevel: EducationLevelId;
  customEducationLevel: string;
  educationBoard: EducationBoardId;
  customEducationBoard: string;
  subject: string;
  topic: string;
  language?: LearningLanguageId;
  questionCountOption: QuizQuestionCountId;
  customQuestionCount: string;
  difficultyOption: QuizDifficultyId;
  customDifficulty: string;
  questionType: QuizQuestionTypeId;
  totalMarksInput: string;
  timeLimitOption: QuizTimeLimitId;
  customTimeLimitMinutes: string;
  negativeMarkingEnabled?: boolean;
  negativeMarkPenalty?: number;
}

export interface ValidatedQuizTestConfig {
  effectiveEducationLevel: string;
  effectiveEducationBoard: string;
  subject: string;
  topic: string;
  language: LearningLanguageId;
  languageLabel: string;
  questionCount: number;
  effectiveDifficulty: string;
  questionType: QuizQuestionTypeId;
  questionTypeLabel: string;
  totalMarks: number;
  marksPerQuestion: number;
  marksPerQuestionDisplay: string;
  timeLimitMinutes: number | null;
  timeLimitDisplay: string;
  negativeMarkingEnabled: boolean;
  negativeMarkPenalty: number;
}

export interface QuizTestValidationResult {
  isValid: boolean;
  customEducationLevelError: string | null;
  customEducationBoardError: string | null;
  subjectError: string | null;
  topicError: string | null;
  customQuestionCountError: string | null;
  customDifficultyError: string | null;
  totalMarksError: string | null;
  customTimeLimitError: string | null;
  marksPerQuestionPreview: string | null;
  validatedConfig: ValidatedQuizTestConfig | null;
}

export const STUDENT_VALIDATOR_BOUNDS = {
  MIN_QUESTIONS: 1,
  MAX_QUESTIONS: 200,
  MIN_MARKS: 1,
  MAX_MARKS: 1000,
  MIN_TIME_MINUTES: 1,
  MAX_TIME_MINUTES: 360,
} as const;

export function createDefaultStudyNotesForm(): StudyNotesFormState {
  return {
    educationLevel: 'CLASS_8',
    customEducationLevel: '',
    educationBoard: 'CBSE',
    customEducationBoard: '',
    subject: '',
    topic: '',
    language: 'ENGLISH',
  };
}

export function createDefaultQuizTestForm(): QuizTestFormState {
  return {
    educationLevel: 'CLASS_8',
    customEducationLevel: '',
    educationBoard: 'CBSE',
    customEducationBoard: '',
    subject: '',
    topic: '',
    language: 'ENGLISH',
    questionCountOption: 'Q10',
    customQuestionCount: '',
    difficultyOption: 'MEDIUM',
    customDifficulty: '',
    questionType: 'MCQ',
    totalMarksInput: '10',
    timeLimitOption: 'NO_LIMIT',
    customTimeLimitMinutes: '',
    negativeMarkingEnabled: false,
    negativeMarkPenalty: 0.25,
  };
}

export function getEducationLevelOption(id: EducationLevelId): EducationLevelOption {
  return EDUCATION_LEVEL_OPTIONS.find((opt) => opt.id === id) ?? EDUCATION_LEVEL_OPTIONS[7];
}

export function getEducationBoardOption(id: EducationBoardId): EducationBoardOption {
  return EDUCATION_BOARD_OPTIONS.find((opt) => opt.id === id) ?? EDUCATION_BOARD_OPTIONS[0];
}

export function getLearningLanguageOption(id: LearningLanguageId): LearningLanguageOption {
  return LEARNING_LANGUAGE_OPTIONS.find((opt) => opt.id === id) ?? LEARNING_LANGUAGE_OPTIONS[0];
}

export function getQuizQuestionCountOption(id: QuizQuestionCountId): QuizQuestionCountOption {
  return QUIZ_QUESTION_COUNT_OPTIONS.find((opt) => opt.id === id) ?? QUIZ_QUESTION_COUNT_OPTIONS[0];
}

export function getQuizDifficultyOption(id: QuizDifficultyId): QuizDifficultyOption {
  return QUIZ_DIFFICULTY_OPTIONS.find((opt) => opt.id === id) ?? QUIZ_DIFFICULTY_OPTIONS[1];
}

export function getQuizQuestionTypeOption(id: QuizQuestionTypeId): QuizQuestionTypeOption {
  return QUIZ_QUESTION_TYPE_OPTIONS.find((opt) => opt.id === id) ?? QUIZ_QUESTION_TYPE_OPTIONS[0];
}

export function getQuizTimeLimitOption(id: QuizTimeLimitId): QuizTimeLimitOption {
  return QUIZ_TIME_LIMIT_OPTIONS.find((opt) => opt.id === id) ?? QUIZ_TIME_LIMIT_OPTIONS[0];
}

function parseStrictWholeNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function resolveEducationLevel(
  levelId: EducationLevelId,
  customValue: string
): { value: string | null; error: string | null } {
  const opt = getEducationLevelOption(levelId);
  const trimmed = customValue.trim();
  if (opt.requiresCustomInput) {
    if (!trimmed) {
      return { value: null, error: 'Please enter your class or education level.' };
    }
    return { value: trimmed, error: null };
  }
  return { value: opt.label, error: null };
}

export function resolveEducationBoard(
  boardId: EducationBoardId,
  customValue: string
): { value: string | null; error: string | null } {
  const opt = getEducationBoardOption(boardId);
  const trimmed = customValue.trim();
  if (opt.requiresCustomInput) {
    if (!trimmed) {
      return { value: null, error: 'Please specify your education board or curriculum.' };
    }
    return { value: trimmed, error: null };
  }
  if (opt.supportsCustomInput && trimmed) {
    return { value: `${opt.label} (${trimmed})`, error: null };
  }
  return { value: opt.label, error: null };
}

export function resolveQuestionCount(
  optionId: QuizQuestionCountId,
  customInput: string
): { value: number | null; error: string | null } {
  const opt = getQuizQuestionCountOption(optionId);
  if (opt.fixedCount !== null) {
    return { value: opt.fixedCount, error: null };
  }
  const trimmed = customInput.trim();
  if (!trimmed) {
    return { value: null, error: 'Please enter the number of questions.' };
  }
  const parsed = parseStrictWholeNumber(trimmed);
  if (parsed === null) {
    return {
      value: null,
      error: `Enter a whole number between ${STUDENT_VALIDATOR_BOUNDS.MIN_QUESTIONS} and ${STUDENT_VALIDATOR_BOUNDS.MAX_QUESTIONS}.`,
    };
  }
  if (
    parsed < STUDENT_VALIDATOR_BOUNDS.MIN_QUESTIONS ||
    parsed > STUDENT_VALIDATOR_BOUNDS.MAX_QUESTIONS
  ) {
    return {
      value: null,
      error: `Question count must be between ${STUDENT_VALIDATOR_BOUNDS.MIN_QUESTIONS} and ${STUDENT_VALIDATOR_BOUNDS.MAX_QUESTIONS}.`,
    };
  }
  return { value: parsed, error: null };
}

export function suggestedMarksPresets(questionCount: number | null): number[] {
  const count =
    questionCount !== null &&
    questionCount >= STUDENT_VALIDATOR_BOUNDS.MIN_QUESTIONS &&
    questionCount <= STUDENT_VALIDATOR_BOUNDS.MAX_QUESTIONS
      ? questionCount
      : 10;
  const candidates = [count, count * 2, count * 4, count * 5].filter(
    (m) => m >= STUDENT_VALIDATOR_BOUNDS.MIN_MARKS && m <= STUDENT_VALIDATOR_BOUNDS.MAX_MARKS
  );
  return Array.from(new Set(candidates));
}

export function formatMarksPerQuestion(totalMarks: number, questionCount: number): string {
  const doubled = totalMarks * 2;
  if (totalMarks % questionCount === 0) {
    const perQuestion = totalMarks / questionCount;
    return perQuestion === 1 ? '1 mark per question' : `${perQuestion} marks per question`;
  }
  if (doubled % questionCount === 0) {
    const halfSteps = doubled / questionCount;
    const whole = Math.floor(halfSteps / 2);
    return `${whole}.5 marks per question`;
  }
  const rounded = (totalMarks / questionCount).toFixed(2);
  return `~${rounded} marks per question`;
}

export function validateMarksConsistency(
  totalMarksInput: string,
  questionCount: number | null
): { resolved: { totalMarks: number; preview: string } | null; error: string | null } {
  const trimmed = totalMarksInput.trim();
  if (!trimmed) {
    return { resolved: null, error: 'Please enter total marks for the test.' };
  }
  const totalMarks = parseStrictWholeNumber(trimmed);
  if (totalMarks === null) {
    return { resolved: null, error: 'Enter total marks as a whole number.' };
  }
  if (
    totalMarks < STUDENT_VALIDATOR_BOUNDS.MIN_MARKS ||
    totalMarks > STUDENT_VALIDATOR_BOUNDS.MAX_MARKS
  ) {
    return {
      resolved: null,
      error: `Total marks must be between ${STUDENT_VALIDATOR_BOUNDS.MIN_MARKS} and ${STUDENT_VALIDATOR_BOUNDS.MAX_MARKS}.`,
    };
  }
  if (questionCount === null || questionCount <= 0) {
    return { resolved: { totalMarks, preview: `${totalMarks} marks total` }, error: null };
  }
  if (totalMarks * 2 < questionCount) {
    return {
      resolved: null,
      error: `Total marks (${totalMarks}) are too low for ${questionCount} questions (minimum 0.5 marks per question).`,
    };
  }
  const cleanWholeOrHalf = (totalMarks * 2) % questionCount === 0;
  if (!cleanWholeOrHalf) {
    const suggested = suggestedMarksPresets(questionCount).slice(0, 3).join(', ');
    return {
      resolved: null,
      error: `Total marks (${totalMarks}) do not divide evenly across ${questionCount} questions. Try ${suggested}.`,
    };
  }
  return {
    resolved: {
      totalMarks,
      preview: formatMarksPerQuestion(totalMarks, questionCount),
    },
    error: null,
  };
}

export function syncMarksForQuestionCountChange(
  current: QuizTestFormState,
  nextOption: QuizQuestionCountId
): QuizTestFormState {
  const previousCount = resolveQuestionCount(
    current.questionCountOption,
    current.customQuestionCount
  ).value;
  const nextCount = getQuizQuestionCountOption(nextOption).fixedCount;
  const currentMarks = parseStrictWholeNumber(current.totalMarksInput);
  const syncedMarks =
    nextCount !== null && (currentMarks === null || currentMarks === previousCount)
      ? String(nextCount)
      : current.totalMarksInput;

  return {
    ...current,
    questionCountOption: nextOption,
    customQuestionCount: nextOption === 'CUSTOM' ? current.customQuestionCount : '',
    totalMarksInput: syncedMarks,
  };
}

export function validateStudyNotesForm(state: StudyNotesFormState): StudyNotesValidationResult {
  const level = resolveEducationLevel(state.educationLevel, state.customEducationLevel);
  const board = resolveEducationBoard(state.educationBoard, state.customEducationBoard);

  const trimmedSubject = state.subject.trim();
  const subjectError = trimmedSubject
    ? null
    : 'Please enter the subject (for example, Science or Mathematics).';

  const trimmedTopic = state.topic.trim();
  const topicError = trimmedTopic
    ? null
    : `Please enter the lesson or topic (for example, ${STUDENT_LEARNING_ZONE_META.topicExample}).`;

  const isValid =
    !level.error &&
    !board.error &&
    !subjectError &&
    !topicError &&
    level.value !== null &&
    board.value !== null;

  const languageOption = getLearningLanguageOption(state.language);

  return {
    isValid,
    customEducationLevelError: level.error,
    customEducationBoardError: board.error,
    subjectError,
    topicError,
    validatedConfig: isValid
      ? {
          effectiveEducationLevel: level.value!,
          effectiveEducationBoard: board.value!,
          subject: trimmedSubject,
          topic: trimmedTopic,
          language: state.language,
          languageLabel: languageOption.label,
        }
      : null,
  };
}

export function validateQuizTestForm(state: QuizTestFormState): QuizTestValidationResult {
  const level = resolveEducationLevel(state.educationLevel, state.customEducationLevel);
  const board = resolveEducationBoard(state.educationBoard, state.customEducationBoard);

  const trimmedSubject = state.subject.trim();
  const subjectError = trimmedSubject ? null : 'Please enter the subject for your quiz or test.';

  const trimmedTopic = state.topic.trim();
  const topicError = trimmedTopic ? null : 'Please enter the lesson or topic to test.';

  const questionCount = resolveQuestionCount(
    state.questionCountOption,
    state.customQuestionCount
  );

  const difficultyOpt = getQuizDifficultyOption(state.difficultyOption);
  const trimmedDifficulty = state.customDifficulty.trim();
  const difficultyValue = difficultyOpt.requiresCustomInput
    ? trimmedDifficulty || null
    : difficultyOpt.label;
  const customDifficultyError =
    difficultyOpt.requiresCustomInput && !trimmedDifficulty
      ? 'Please describe your custom difficulty level.'
      : null;

  const marksCheck = validateMarksConsistency(state.totalMarksInput, questionCount.value);

  const timeOpt = getQuizTimeLimitOption(state.timeLimitOption);
  let resolvedMinutes: number | null = null;
  let timeLimitDisplay = timeOpt.label;
  let customTimeLimitError: string | null = null;

  if (state.timeLimitOption === 'NO_LIMIT') {
    resolvedMinutes = null;
    timeLimitDisplay = 'No Time Limit';
  } else if (state.timeLimitOption === 'CUSTOM') {
    const trimmedMinutes = state.customTimeLimitMinutes.trim();
    const parsedMinutes = parseStrictWholeNumber(trimmedMinutes);
    if (!trimmedMinutes) {
      customTimeLimitError = 'Please enter a custom duration in minutes.';
      timeLimitDisplay = '';
    } else if (
      parsedMinutes === null ||
      parsedMinutes < STUDENT_VALIDATOR_BOUNDS.MIN_TIME_MINUTES ||
      parsedMinutes > STUDENT_VALIDATOR_BOUNDS.MAX_TIME_MINUTES
    ) {
      customTimeLimitError = `Enter a duration between ${STUDENT_VALIDATOR_BOUNDS.MIN_TIME_MINUTES} and ${STUDENT_VALIDATOR_BOUNDS.MAX_TIME_MINUTES} minutes.`;
      timeLimitDisplay = '';
    } else {
      resolvedMinutes = parsedMinutes;
      timeLimitDisplay = `${parsedMinutes} Minutes`;
    }
  } else {
    resolvedMinutes = timeOpt.minutes;
    timeLimitDisplay = timeOpt.label;
  }

  const questionTypeOpt = getQuizQuestionTypeOption(state.questionType);
  const resolvedLanguage: LearningLanguageId = state.language ?? 'ENGLISH';
  const languageOpt = getLearningLanguageOption(resolvedLanguage);
  const negativeMarkingEnabled = Boolean(state.negativeMarkingEnabled);
  const rawPenalty =
    typeof state.negativeMarkPenalty === 'number' && Number.isFinite(state.negativeMarkPenalty)
      ? state.negativeMarkPenalty
      : 0.25;
  const negativeMarkPenalty = Math.max(0, Math.min(5, rawPenalty));

  const isValid =
    !level.error &&
    !board.error &&
    !subjectError &&
    !topicError &&
    !questionCount.error &&
    !customDifficultyError &&
    !marksCheck.error &&
    !customTimeLimitError &&
    level.value !== null &&
    board.value !== null &&
    questionCount.value !== null &&
    difficultyValue !== null &&
    marksCheck.resolved !== null;

  return {
    isValid,
    customEducationLevelError: level.error,
    customEducationBoardError: board.error,
    subjectError,
    topicError,
    customQuestionCountError: questionCount.error,
    customDifficultyError,
    totalMarksError: marksCheck.error,
    customTimeLimitError,
    marksPerQuestionPreview: marksCheck.resolved?.preview ?? null,
    validatedConfig: isValid
      ? {
          effectiveEducationLevel: level.value!,
          effectiveEducationBoard: board.value!,
          subject: trimmedSubject,
          topic: trimmedTopic,
          language: resolvedLanguage,
          languageLabel: languageOpt.label,
          questionCount: questionCount.value!,
          effectiveDifficulty: difficultyValue!,
          questionType: state.questionType,
          questionTypeLabel: questionTypeOpt.label,
          totalMarks: marksCheck.resolved!.totalMarks,
          marksPerQuestion:
            Math.round((marksCheck.resolved!.totalMarks / questionCount.value!) * 100) / 100,
          marksPerQuestionDisplay: marksCheck.resolved!.preview,
          timeLimitMinutes: resolvedMinutes,
          timeLimitDisplay,
          negativeMarkingEnabled,
          negativeMarkPenalty,
        }
      : null,
  };
}

// =============================================================================
// Future-Ready Phase 2 / Phase 3 Architecture Specs (Matching Android)
// =============================================================================

export const STUDY_NOTES_ARCHITECTURE_SPEC = {
  requiredTeachingSections: [
    'Topic Introduction',
    'Learning Objectives',
    'Key Concepts and Definitions',
    'Detailed Step-by-Step Explanation',
    'Important Terms and Terminology',
    'Subtopics with Clear Headings',
    'Important Formulas / Rules / Principles',
    'Diagrams / Visual Explanations / Tables / Comparisons',
    'Real-Life Examples',
    'Solved Examples / Numericals',
    'Conceptual Insights',
    'Common Mistakes Students Make',
    'Memory Tricks / Mnemonics',
    'Summary of the Chapter',
    'Key Takeaways',
    'Quick Revision Notes',
    'Important Examination Points',
  ] as const,
  boardAlignedExerciseCategories: [
    'Multiple Choice Questions (MCQs)',
    'True / False Questions',
    'Fill in the Blanks',
    'Match the Following',
    'Very Short Answer Questions',
    'Short Answer Questions',
    'Long Answer Questions',
    'Higher Order Thinking Skills (HOTS)',
    'Application / Competency-Based Questions',
    'Answer Key / Solutions',
  ] as const,
} as const;
