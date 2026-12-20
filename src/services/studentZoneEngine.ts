/**
 * CHATOFF AI — Student Learning Zone Core Engine (Web Preview)
 *
 * Implements complete, deterministic, non-mocked domain logic across:
 * - Module 02: Quiz & Test (AI JSON generation prompt, strict validation/deduplication,
 *   deterministic + AI-rubric evaluation, negative marking, and A4 PDF/DOCX Markdown export)
 * - Module 03: Practice Zone (AI drill generation, instant answer check, retry incorrect)
 * - Module 04: My Progress (100% real analytics computed strictly from saved attempts/drills)
 * - Module 05: AI Study Companion (curriculum-aware system instructions & study modes)
 * - Module 06: My Learning History (unified searchable/filterable archive across all 5 stores)
 */

import type {
  EducationBoardId,
  EducationLevelId,
  LearningLanguageId,
  QuizDifficultyId,
  QuizQuestionTypeId,
  ValidatedQuizTestConfig,
} from '../data/studentLearningZone.ts';
import type { SavedStudentStudyNote } from './studentNotesStorage.ts';

// =============================================================================
// 1. Quiz & Test Domain Models
// =============================================================================

export type ExamQuestionType =
  | 'MCQ'
  | 'TRUE_FALSE'
  | 'FILL_IN_THE_BLANKS'
  | 'MATCH_THE_FOLLOWING'
  | 'SHORT_ANSWER';

export interface ExamMatchPair {
  left: string;
  right: string;
}

export interface ExamQuestion {
  id: string;
  number: number;
  type: ExamQuestionType;
  prompt: string;
  marks: number;
  options: string[];
  correctOptionIndex: number | null;
  correctBoolean: boolean | null;
  correctAnswerText: string;
  acceptedAnswers: string[];
  matchPairs: ExamMatchPair[];
  /** Deterministically deranged right-column values presented to the student. */
  matchRightOptions: string[];
  explanation: string;
  topicTag: string;
}

export interface GeneratedTestPaper {
  id: string;
  title: string;
  educationLevel: string;
  educationBoard: string;
  subject: string;
  topic: string;
  language: LearningLanguageId;
  difficulty: string;
  questionTypeLabel: string;
  totalMarks: number;
  timeLimitMinutes: number | null;
  negativeMarkingEnabled: boolean;
  negativeMarkPenalty: number;
  questions: ExamQuestion[];
  modelUsed: string;
  createdAt: number;
}

export interface ParsedTestPaperResult {
  paper: GeneratedTestPaper;
  requestedCount: number;
  parsedCount: number;
  droppedCount: number;
  isComplete: boolean;
  warningMessage: string | null;
}

export interface StudentQuestionAnswer {
  questionId: string;
  selectedOptionIndex?: number | null;
  selectedBoolean?: boolean | null;
  textAnswer?: string;
  matchSelections?: Record<number, string>;
  markedForReview?: boolean;
}

export type EvaluationStatus =
  | 'CORRECT'
  | 'INCORRECT'
  | 'UNANSWERED'
  | 'PARTIAL'
  | 'PENDING_AI_EVALUATION';

export interface ShortAnswerRubricGrade {
  questionId: string;
  marksAwarded: number;
  status: 'CORRECT' | 'PARTIAL' | 'INCORRECT';
  feedback: string;
}

export interface QuestionEvaluation {
  questionId: string;
  questionNumber: number;
  type: ExamQuestionType;
  prompt: string;
  maxMarks: number;
  marksAwarded: number;
  negativePenaltyApplied: number;
  status: EvaluationStatus;
  studentAnswerDisplay: string;
  correctAnswerDisplay: string;
  explanation: string;
  evaluationNote?: string;
}

export interface CompletedTestAttempt {
  id: string;
  paperId: string;
  paperTitle: string;
  educationLevel: string;
  educationBoard: string;
  subject: string;
  topic: string;
  language: LearningLanguageId;
  difficulty: string;
  totalQuestions: number;
  answeredCount: number;
  correctCount: number;
  incorrectCount: number;
  partialCount: number;
  unansweredCount: number;
  pendingEvaluationCount: number;
  marksObtained: number;
  totalMarks: number;
  percentage: number;
  accuracyPercentage: number;
  negativeMarksDeducted: number;
  negativeMarkingEnabled: boolean;
  negativeMarkPenalty: number;
  timeTakenSeconds: number;
  timeLimitMinutes: number | null;
  autoSubmittedOnTimeout: boolean;
  completedAt: number;
  evaluations: QuestionEvaluation[];
}

export type ExamExportDocType = 'question_paper' | 'answer_key' | 'result_report';

// =============================================================================
// 2. Practice Zone, AI Companion, Progress & History Models
// =============================================================================

export interface PracticeFormState {
  educationLevel: EducationLevelId;
  customEducationLevel: string;
  educationBoard: EducationBoardId;
  customEducationBoard: string;
  subject: string;
  topic: string;
  language: LearningLanguageId;
  difficulty: QuizDifficultyId;
  questionCount: number;
  questionType: QuizQuestionTypeId;
}

export interface PracticeAnswerState {
  questionId: string;
  selectedOptionIndex?: number | null;
  selectedBoolean?: boolean | null;
  textAnswer?: string;
  matchSelections?: Record<number, string>;
  checked: boolean;
  isCorrect: boolean | null;
  feedback?: string;
}

export interface SavedPracticeSession {
  id: string;
  title: string;
  educationLevel: string;
  educationBoard: string;
  subject: string;
  topic: string;
  language: LearningLanguageId;
  difficulty: string;
  questions: ExamQuestion[];
  answers: Record<string, PracticeAnswerState>;
  checkedCount: number;
  correctCount: number;
  incorrectCount: number;
  modelUsed: string;
  createdAt: number;
  updatedAt: number;
}

export type CompanionStudyMode =
  | 'DOUBT_SOLVING'
  | 'STEP_BY_STEP'
  | 'SIMPLE_EXPLANATION'
  | 'CONCEPT_REVISION'
  | 'EXAM_PREP';

export interface CompanionStudyModeOption {
  readonly id: CompanionStudyMode;
  readonly label: string;
  readonly shortHint: string;
}

export const COMPANION_STUDY_MODES: readonly CompanionStudyModeOption[] = [
  {
    id: 'DOUBT_SOLVING',
    label: 'Doubt Solving',
    shortHint: 'Clear, direct answers to textbook or homework doubts',
  },
  {
    id: 'STEP_BY_STEP',
    label: 'Step-by-Step',
    shortHint: 'Numbered logical steps with formulas and checks',
  },
  {
    id: 'SIMPLE_EXPLANATION',
    label: 'Simple Explanation',
    shortHint: 'Everyday analogies and easy-to-follow intuition',
  },
  {
    id: 'CONCEPT_REVISION',
    label: 'Concept Revision',
    shortHint: 'Crisp key points, formulas, and quick recall checks',
  },
  {
    id: 'EXAM_PREP',
    label: 'Exam Prep',
    shortHint: 'Board-style marking tips, common traps, and sample answers',
  },
] as const;

export interface CompanionContext {
  educationLevel: string;
  educationBoard: string;
  subject: string;
  topic: string;
  language: LearningLanguageId;
  mode: CompanionStudyMode;
}

export interface CompanionChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
}

export interface SavedCompanionSession {
  id: string;
  title: string;
  context: CompanionContext;
  messages: CompanionChatMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface SubjectPerformanceStat {
  subject: string;
  attemptsCount: number;
  totalQuestions: number;
  correctQuestions: number;
  averagePercentage: number;
}

export interface TopicPerformanceStat {
  subject: string;
  topic: string;
  attemptsCount: number;
  averagePercentage: number;
  lastAttemptAt: number;
}

export interface ProgressTrendPoint {
  id: string;
  label: string;
  subject: string;
  topic: string;
  percentage: number;
  timestamp: number;
  source: 'test' | 'practice';
}

export interface StudentProgressSummary {
  totalTestsCompleted: number;
  totalPracticeSessions: number;
  totalQuestionsAttempted: number;
  totalQuestionsCorrect: number;
  averageTestPercentage: number;
  overallAccuracyPercentage: number;
  subjectStats: SubjectPerformanceStat[];
  strongTopics: TopicPerformanceStat[];
  weakTopics: TopicPerformanceStat[];
  recentTrend: ProgressTrendPoint[];
}

export type HistoryItemKind =
  | 'study_notes'
  | 'test_paper'
  | 'test_result'
  | 'practice_session'
  | 'companion_chat';

export type HistoryDateFilter = 'all' | '7d' | '30d';

export interface LearningHistoryEntry {
  id: string;
  kind: HistoryItemKind;
  moduleLabel: string;
  title: string;
  subtitle: string;
  subject: string;
  educationLevel: string;
  topic: string;
  language: LearningLanguageId;
  scoreBadge?: string;
  timestamp: number;
}

// =============================================================================
// 3. Language Helpers & Formatting
// =============================================================================

export function getLanguageDirective(language: LearningLanguageId): string {
  switch (language) {
    case 'HINDI':
      return 'Write ALL question stems, options, answers, and explanations strictly in natural, standard academic Hindi using Devanagari script (हिंदी). Keep mathematical formulas in standard LaTeX ($...$ or $$...$$) and standard SI units.';
    case 'URDU':
      return 'Write ALL question stems, options, answers, and explanations strictly in natural, standard academic Urdu using Urdu script (اردو). Keep mathematical formulas in standard LaTeX ($...$ or $$...$$) and standard SI units.';
    case 'ENGLISH':
    default:
      return 'Write ALL question stems, options, answers, and explanations in clear, standard academic English. Use standard LaTeX ($...$ or $$...$$) for mathematical expressions and formulas.';
  }
}

export function getLocalizedBooleanLabel(value: boolean, language: LearningLanguageId): string {
  if (language === 'HINDI') return value ? 'सही (True)' : 'गलत (False)';
  if (language === 'URDU') return value ? 'درست (True)' : 'غلط (False)';
  return value ? 'True' : 'False';
}

export function formatScoreNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0$/, '');
}

export function formatDurationSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function hasAnswerForQuestion(
  question: ExamQuestion,
  answer?: StudentQuestionAnswer | null
): boolean {
  if (!answer) return false;
  switch (question.type) {
    case 'MCQ':
      return typeof answer.selectedOptionIndex === 'number' && answer.selectedOptionIndex >= 0;
    case 'TRUE_FALSE':
      return typeof answer.selectedBoolean === 'boolean';
    case 'FILL_IN_THE_BLANKS':
    case 'SHORT_ANSWER':
      return typeof answer.textAnswer === 'string' && answer.textAnswer.trim().length > 0;
    case 'MATCH_THE_FOLLOWING': {
      const selections = answer.matchSelections ?? {};
      return Object.values(selections).some((val) => typeof val === 'string' && val.trim().length > 0);
    }
  }
}

// =============================================================================
// 4. Quiz & Test Prompt Builder + Strict JSON Parser & Validator
// =============================================================================

function describeRequestedQuestionTypes(questionType: QuizQuestionTypeId): string {
  switch (questionType) {
    case 'MCQ':
      return 'ALL questions MUST have type "MCQ" with exactly 4 distinct plausible options and "correctOptionIndex" (0, 1, 2, or 3).';
    case 'TRUE_FALSE':
      return 'ALL questions MUST have type "TRUE_FALSE" with "correctBoolean" (true or false).';
    case 'FILL_IN_THE_BLANKS':
      return 'ALL questions MUST have type "FILL_IN_THE_BLANKS" with a blank marked "______" in the prompt, "correctAnswerText", and 1-3 valid "acceptedAnswers".';
    case 'MATCH_THE_FOLLOWING':
      return 'ALL questions MUST have type "MATCH_THE_FOLLOWING" with "matchPairs" containing 4 distinct { "left": "...", "right": "..." } pairs.';
    case 'SHORT_ANSWER':
      return 'ALL questions MUST have type "SHORT_ANSWER" with a concise model answer in "correctAnswerText" and key grading points in "acceptedAnswers".';
    case 'MIXED_OBJECTIVE':
      return 'Mix objective types across "MCQ", "TRUE_FALSE", and "FILL_IN_THE_BLANKS" (roughly 50% MCQ, 25% TRUE_FALSE, 25% FILL_IN_THE_BLANKS).';
    case 'MIXED_ALL':
      return 'Mix all 5 question types across "MCQ", "TRUE_FALSE", "FILL_IN_THE_BLANKS", "MATCH_THE_FOLLOWING", and "SHORT_ANSWER" appropriately.';
  }
}

export function buildQuizTestSystemInstruction(): string {
  return [
    'You are an experienced school and university examination paper setter for CHATOFF AI.',
    'Generate original, curriculum-accurate, ambiguity-free examination questions.',
    'Return ONLY a single valid JSON object. Do NOT include any markdown prose before or after the JSON.',
    'Every question MUST have a factually verified answer and a clear pedagogical explanation.',
    'Use standard LaTeX delimited with $...$ (inline) or $$...$$ (display) for mathematical expressions; properly escape backslashes in JSON strings (e.g., "$\\\\frac{1}{2}$").',
    'Never duplicate questions. Never include placeholder text like "Option A" or "TBD".',
  ].join('\n');
}

export function buildQuizTestPrompt(config: ValidatedQuizTestConfig): string {
  const perQuestion = Number((config.totalMarks / config.questionCount).toFixed(2));
  return [
    `Create a complete ${config.effectiveEducationBoard} examination paper for ${config.effectiveEducationLevel}.`,
    `Subject: ${config.subject}`,
    `Chapter / Topic: ${config.topic}`,
    `Difficulty: ${config.effectiveDifficulty}`,
    `Exact Number of Questions Required: ${config.questionCount}`,
    `Total Marks: ${config.totalMarks} (${perQuestion} marks per question)`,
    `Question Type Rule: ${describeRequestedQuestionTypes(config.questionType)}`,
    `Language Rule: ${getLanguageDirective(config.language)}`,
    '',
    'Return STRICT JSON with this exact schema:',
    '{',
    '  "title": "Short descriptive test title",',
    '  "questions": [',
    '    {',
    '      "type": "MCQ" | "TRUE_FALSE" | "FILL_IN_THE_BLANKS" | "MATCH_THE_FOLLOWING" | "SHORT_ANSWER",',
    '      "prompt": "Question text (use ______ for FILL_IN_THE_BLANKS)",',
    '      "options": ["option 1", "option 2", "option 3", "option 4"],',
    '      "correctOptionIndex": 0,',
    '      "correctBoolean": true,',
    '      "correctAnswerText": "Exact answer or model answer",',
    '      "acceptedAnswers": ["canonical answer", "valid synonym if any"],',
    '      "matchPairs": [{ "left": "Term 1", "right": "Match 1" }],',
    '      "explanation": "Clear step-by-step explanation of why the correct answer is right.",',
    '      "topicTag": "Specific subtopic name"',
    '    }',
    '  ]',
    '}',
    '',
    'Important rules:',
    `- Generate EXACTLY ${config.questionCount} distinct, high-quality questions.`,
    '- For MCQ: provide exactly 4 non-empty options and valid integer correctOptionIndex in 0..3.',
    '- For TRUE_FALSE: provide boolean correctBoolean (true or false).',
    '- For FILL_IN_THE_BLANKS: include "______" in prompt and non-empty correctAnswerText.',
    '- For MATCH_THE_FOLLOWING: provide 3 to 5 unique non-empty {left, right} pairs.',
    '- For SHORT_ANSWER: provide a clear 1-3 sentence model answer in correctAnswerText.',
    '- Ensure every JSON string escapes backslashes properly.',
  ].join('\n');
}

function extractJsonObjectString(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('AI response did not contain a valid JSON test structure.');
  }
  return candidate.slice(firstBrace, lastBrace + 1);
}

function safeJsonParse(raw: string): Record<string, unknown> {
  const jsonText = extractJsonObjectString(raw);
  try {
    const parsed = JSON.parse(jsonText);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    throw new Error('Parsed JSON root must be an object.');
  } catch {
    // Attempt conservative repair for single unescaped LaTeX backslashes inside JSON strings
    const repaired = jsonText.replace(/\\(?!["\\/bfnrtu])/g, '\\\\');
    const parsed = JSON.parse(repaired);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    throw new Error('AI response contained malformed JSON that could not be parsed.');
  }
}

function normalizeQuestionType(rawType: unknown, fallback: QuizQuestionTypeId): ExamQuestionType {
  const text = typeof rawType === 'string' ? rawType.trim().toUpperCase().replace(/[\s/-]+/g, '_') : '';
  if (text === 'MCQ' || text === 'MULTIPLE_CHOICE' || text === 'MULTIPLE_CHOICE_QUESTION') return 'MCQ';
  if (text === 'TRUE_FALSE' || text === 'TRUE_OR_FALSE' || text === 'BOOLEAN') return 'TRUE_FALSE';
  if (text === 'FILL_IN_THE_BLANKS' || text === 'FILL_IN_THE_BLANK' || text === 'FILL_BLANK') {
    return 'FILL_IN_THE_BLANKS';
  }
  if (text === 'MATCH_THE_FOLLOWING' || text === 'MATCHING' || text === 'MATCH') {
    return 'MATCH_THE_FOLLOWING';
  }
  if (text === 'SHORT_ANSWER' || text === 'SHORT' || text === 'SUBJECTIVE') {
    return 'SHORT_ANSWER';
  }
  if (fallback === 'TRUE_FALSE') return 'TRUE_FALSE';
  if (fallback === 'FILL_IN_THE_BLANKS') return 'FILL_IN_THE_BLANKS';
  if (fallback === 'MATCH_THE_FOLLOWING') return 'MATCH_THE_FOLLOWING';
  if (fallback === 'SHORT_ANSWER') return 'SHORT_ANSWER';
  return 'MCQ';
}

/**
 * Deterministically rotates the right column of a Match-the-Following set so that
 * no right-side item sits directly opposite its matching left-side item when possible.
 */
export function derangeMatchOptions(pairs: ExamMatchPair[], seed: number): string[] {
  const rights = pairs.map((p) => p.right);
  if (rights.length <= 1) return rights;
  const shift = (Math.abs(seed) % (rights.length - 1)) + 1;
  return rights.map((_, idx) => rights[(idx + shift) % rights.length]);
}

function parseBooleanFlexible(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const norm = value.trim().toLowerCase();
    if (['true', 't', 'yes', 'सही', 'सत्य', 'درست', 'صحیح'].includes(norm)) return true;
    if (['false', 'f', 'no', 'गलत', 'असत्य', 'غلط'].includes(norm)) return false;
  }
  return null;
}

function distributeMarks(totalMarks: number, count: number): number[] {
  if (count <= 0) return [];
  const exactPerQ = totalMarks / count;
  const roundedPerQ = Math.round(exactPerQ * 100) / 100;
  const marks = new Array<number>(count).fill(roundedPerQ);
  const sum = marks.reduce((acc, m) => acc + m, 0);
  const diff = Math.round((totalMarks - sum) * 100) / 100;
  if (Math.abs(diff) > 0.001) {
    marks[count - 1] = Math.max(0.5, Math.round((marks[count - 1] + diff) * 100) / 100);
  }
  return marks;
}

export function parseAndValidateTestPaper(
  rawAiOutput: string,
  config: ValidatedQuizTestConfig,
  modelUsed: string
): ParsedTestPaperResult {
  const root = safeJsonParse(rawAiOutput);
  const rawQuestions = Array.isArray(root.questions) ? root.questions : [];
  if (rawQuestions.length === 0) {
    throw new Error('The AI response did not include any questions. Please retry.');
  }

  const seenPrompts = new Set<string>();
  const validQuestions: ExamQuestion[] = [];
  let droppedCount = 0;

  for (let i = 0; i < rawQuestions.length; i += 1) {
    const item = rawQuestions[i];
    if (!item || typeof item !== 'object') {
      droppedCount += 1;
      continue;
    }
    const rec = item as Record<string, unknown>;
    const prompt = typeof rec.prompt === 'string' ? rec.prompt.trim() : '';
    if (prompt.length < 4) {
      droppedCount += 1;
      continue;
    }

    const dedupeKey = prompt.toLowerCase().replace(/\s+/g, ' ');
    if (seenPrompts.has(dedupeKey)) {
      droppedCount += 1;
      continue;
    }

    const type = normalizeQuestionType(rec.type, config.questionType);
    const explanation =
      typeof rec.explanation === 'string' && rec.explanation.trim().length > 0
        ? rec.explanation.trim()
        : 'Review the core concept from this chapter to verify the correct solution.';
    const topicTag =
      typeof rec.topicTag === 'string' && rec.topicTag.trim().length > 0
        ? rec.topicTag.trim()
        : config.topic;

    let built: Omit<ExamQuestion, 'id' | 'number' | 'marks'> | null = null;

    if (type === 'MCQ') {
      const rawOptions = Array.isArray(rec.options)
        ? rec.options.map((o) => (typeof o === 'string' ? o.trim() : '')).filter(Boolean)
        : [];
      const uniqueOptions = Array.from(new Set(rawOptions)).slice(0, 4);
      let correctIdx =
        typeof rec.correctOptionIndex === 'number' && Number.isInteger(rec.correctOptionIndex)
          ? rec.correctOptionIndex
          : -1;
      if (
        (correctIdx < 0 || correctIdx >= uniqueOptions.length) &&
        typeof rec.correctAnswerText === 'string'
      ) {
        const target = rec.correctAnswerText.trim().toLowerCase();
        correctIdx = uniqueOptions.findIndex((opt) => opt.toLowerCase() === target);
        if (correctIdx === -1 && /^[a-d]$/i.test(target)) {
          correctIdx = target.charCodeAt(0) - 'a'.charCodeAt(0);
        }
      }
      if (uniqueOptions.length >= 2 && correctIdx >= 0 && correctIdx < uniqueOptions.length) {
        built = {
          type: 'MCQ',
          prompt,
          options: uniqueOptions,
          correctOptionIndex: correctIdx,
          correctBoolean: null,
          correctAnswerText: uniqueOptions[correctIdx],
          acceptedAnswers: [uniqueOptions[correctIdx]],
          matchPairs: [],
          matchRightOptions: [],
          explanation,
          topicTag,
        };
      }
    } else if (type === 'TRUE_FALSE') {
      const boolVal =
        parseBooleanFlexible(rec.correctBoolean) ?? parseBooleanFlexible(rec.correctAnswerText);
      if (boolVal !== null) {
        built = {
          type: 'TRUE_FALSE',
          prompt,
          options: [
            getLocalizedBooleanLabel(true, config.language),
            getLocalizedBooleanLabel(false, config.language),
          ],
          correctOptionIndex: boolVal ? 0 : 1,
          correctBoolean: boolVal,
          correctAnswerText: getLocalizedBooleanLabel(boolVal, config.language),
          acceptedAnswers: [boolVal ? 'true' : 'false'],
          matchPairs: [],
          matchRightOptions: [],
          explanation,
          topicTag,
        };
      }
    } else if (type === 'FILL_IN_THE_BLANKS') {
      const canonical =
        typeof rec.correctAnswerText === 'string' ? rec.correctAnswerText.trim() : '';
      const accepted = Array.isArray(rec.acceptedAnswers)
        ? rec.acceptedAnswers.map((a) => (typeof a === 'string' ? a.trim() : '')).filter(Boolean)
        : [];
      const effectiveAnswer = canonical || accepted[0] || '';
      if (effectiveAnswer.length > 0) {
        const mergedAccepted = Array.from(new Set([effectiveAnswer, ...accepted]));
        built = {
          type: 'FILL_IN_THE_BLANKS',
          prompt,
          options: [],
          correctOptionIndex: null,
          correctBoolean: null,
          correctAnswerText: effectiveAnswer,
          acceptedAnswers: mergedAccepted,
          matchPairs: [],
          matchRightOptions: [],
          explanation,
          topicTag,
        };
      }
    } else if (type === 'MATCH_THE_FOLLOWING') {
      const rawPairs = Array.isArray(rec.matchPairs) ? rec.matchPairs : [];
      const pairs: ExamMatchPair[] = [];
      const seenLeft = new Set<string>();
      for (const p of rawPairs) {
        if (!p || typeof p !== 'object') continue;
        const left = typeof (p as Record<string, unknown>).left === 'string'
          ? ((p as Record<string, unknown>).left as string).trim()
          : '';
        const right = typeof (p as Record<string, unknown>).right === 'string'
          ? ((p as Record<string, unknown>).right as string).trim()
          : '';
        if (left && right && !seenLeft.has(left.toLowerCase())) {
          seenLeft.add(left.toLowerCase());
          pairs.push({ left, right });
        }
      }
      if (pairs.length >= 2) {
        built = {
          type: 'MATCH_THE_FOLLOWING',
          prompt,
          options: [],
          correctOptionIndex: null,
          correctBoolean: null,
          correctAnswerText: pairs.map((p) => `${p.left} → ${p.right}`).join('; '),
          acceptedAnswers: [],
          matchPairs: pairs,
          matchRightOptions: derangeMatchOptions(pairs, validQuestions.length + 1),
          explanation,
          topicTag,
        };
      }
    } else if (type === 'SHORT_ANSWER') {
      const modelAnswer =
        typeof rec.correctAnswerText === 'string' ? rec.correctAnswerText.trim() : '';
      const keyPoints = Array.isArray(rec.acceptedAnswers)
        ? rec.acceptedAnswers.map((a) => (typeof a === 'string' ? a.trim() : '')).filter(Boolean)
        : [];
      if (modelAnswer.length > 0) {
        built = {
          type: 'SHORT_ANSWER',
          prompt,
          options: [],
          correctOptionIndex: null,
          correctBoolean: null,
          correctAnswerText: modelAnswer,
          acceptedAnswers: keyPoints.length > 0 ? keyPoints : [modelAnswer],
          matchPairs: [],
          matchRightOptions: [],
          explanation,
          topicTag,
        };
      }
    }

    if (!built) {
      droppedCount += 1;
      continue;
    }

    seenPrompts.add(dedupeKey);
    validQuestions.push({
      id: `q_${validQuestions.length + 1}`,
      number: validQuestions.length + 1,
      marks: 1,
      ...built,
    });

    if (validQuestions.length >= config.questionCount) {
      break;
    }
  }

  if (validQuestions.length === 0) {
    throw new Error(
      'Generated questions did not pass quality validation. Please tap Retry to generate a clean test paper.'
    );
  }

  const effectiveTotalMarks =
    validQuestions.length === config.questionCount
      ? config.totalMarks
      : Math.max(1, Math.round((config.totalMarks / config.questionCount) * validQuestions.length));
  const markDistribution = distributeMarks(effectiveTotalMarks, validQuestions.length);
  const finalizedQuestions = validQuestions.map((q, idx) => ({
    ...q,
    number: idx + 1,
    marks: markDistribution[idx] ?? 1,
  }));

  const rawTitle = typeof root.title === 'string' ? root.title.trim() : '';
  const paperTitle =
    rawTitle.length >= 4
      ? rawTitle
      : `${config.subject}: ${config.topic} (${config.effectiveEducationLevel})`;

  const paper: GeneratedTestPaper = {
    id: `paper_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    title: paperTitle,
    educationLevel: config.effectiveEducationLevel,
    educationBoard: config.effectiveEducationBoard,
    subject: config.subject,
    topic: config.topic,
    language: config.language,
    difficulty: config.effectiveDifficulty,
    questionTypeLabel: config.questionTypeLabel,
    totalMarks: effectiveTotalMarks,
    timeLimitMinutes: config.timeLimitMinutes,
    negativeMarkingEnabled: config.negativeMarkingEnabled,
    negativeMarkPenalty: config.negativeMarkPenalty,
    questions: finalizedQuestions,
    modelUsed,
    createdAt: Date.now(),
  };

  const isComplete = finalizedQuestions.length === config.questionCount;
  const warningMessage = isComplete
    ? null
    : `Generated ${finalizedQuestions.length} validated questions out of ${config.questionCount} requested (${droppedCount} malformed/duplicate items removed). Marks were adjusted proportionally to ${effectiveTotalMarks}.`;

  return {
    paper,
    requestedCount: config.questionCount,
    parsedCount: finalizedQuestions.length,
    droppedCount,
    isComplete,
    warningMessage,
  };
}

// =============================================================================
// 5. Short-Answer Rubric Prompt & Parser + Deterministic Exam Evaluation Engine
// =============================================================================

export interface ShortAnswerGradingItem {
  questionId: string;
  prompt: string;
  modelAnswer: string;
  keyPoints: string[];
  studentAnswer: string;
  maxMarks: number;
}

export function buildShortAnswerGradingPrompt(
  language: LearningLanguageId,
  items: ShortAnswerGradingItem[]
): string {
  return [
    'You are a strict, fair academic examiner grading student short-answer responses.',
    `Write feedback in ${language === 'HINDI' ? 'Hindi (Devanagari)' : language === 'URDU' ? 'Urdu (Nastaliq script)' : 'English'}.`,
    'Award marks strictly between 0 and maxMarks based on conceptual correctness against the model answer and key points.',
    'Return ONLY valid JSON with schema:',
    '{ "grades": [{ "questionId": "...", "marksAwarded": 1.0, "status": "CORRECT" | "PARTIAL" | "INCORRECT", "feedback": "1-2 sentence grading rationale" }] }',
    '',
    'Responses to grade:',
    JSON.stringify(items, null, 2),
  ].join('\n');
}

export function parseShortAnswerGrades(
  rawJson: string,
  maxMarksById: Record<string, number>
): Record<string, ShortAnswerRubricGrade> {
  const root = safeJsonParse(rawJson);
  const rawGrades = Array.isArray(root.grades) ? root.grades : [];
  const results: Record<string, ShortAnswerRubricGrade> = {};

  for (const g of rawGrades) {
    if (!g || typeof g !== 'object') continue;
    const rec = g as Record<string, unknown>;
    const qid = typeof rec.questionId === 'string' ? rec.questionId.trim() : '';
    if (!qid || !(qid in maxMarksById)) continue;
    const maxMarks = maxMarksById[qid];
    const numeric = typeof rec.marksAwarded === 'number' ? rec.marksAwarded : Number(rec.marksAwarded);
    if (!Number.isFinite(numeric)) continue;
    const clamped = Math.max(0, Math.min(maxMarks, Math.round(numeric * 100) / 100));
    let status: 'CORRECT' | 'PARTIAL' | 'INCORRECT';
    if (clamped >= maxMarks * 0.9) status = 'CORRECT';
    else if (clamped > 0) status = 'PARTIAL';
    else status = 'INCORRECT';

    const feedback =
      typeof rec.feedback === 'string' && rec.feedback.trim().length > 0
        ? rec.feedback.trim()
        : status === 'CORRECT'
          ? 'Accurate and complete answer.'
          : status === 'PARTIAL'
            ? 'Partially correct; review missing key points in the model answer.'
            : 'Key concepts were missing or incorrect compared to the model answer.';

    results[qid] = {
      questionId: qid,
      marksAwarded: clamped,
      status,
      feedback,
    };
  }

  return results;
}

function normalizeTextForComparison(raw: string): string {
  return raw
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[.,!?;:'"()[\]{}،۔؟]/g, '')
    .replace(/\s+/g, ' ');
}

export function evaluateTestAttempt(
  paper: GeneratedTestPaper,
  answersByQuestionId: Record<string, StudentQuestionAnswer>,
  timeTakenSeconds: number,
  options?: {
    shortAnswerGrades?: Record<string, ShortAnswerRubricGrade>;
    autoSubmittedOnTimeout?: boolean;
  }
): CompletedTestAttempt {
  const shortAnswerGrades = options?.shortAnswerGrades ?? {};
  const penaltyPerWrong = paper.negativeMarkingEnabled ? Math.max(0, paper.negativeMarkPenalty) : 0;

  let answeredCount = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let partialCount = 0;
  let unansweredCount = 0;
  let pendingEvaluationCount = 0;
  let rawMarksObtained = 0;
  let negativeMarksDeducted = 0;

  const evaluations: QuestionEvaluation[] = paper.questions.map((q) => {
    const ans = answersByQuestionId[q.id];
    const answered = hasAnswerForQuestion(q, ans);

    if (!answered) {
      unansweredCount += 1;
      return {
        questionId: q.id,
        questionNumber: q.number,
        type: q.type,
        prompt: q.prompt,
        maxMarks: q.marks,
        marksAwarded: 0,
        negativePenaltyApplied: 0,
        status: 'UNANSWERED',
        studentAnswerDisplay: 'Not Answered',
        correctAnswerDisplay: q.correctAnswerText,
        explanation: q.explanation,
      };
    }

    answeredCount += 1;

    if (q.type === 'MCQ') {
      const selectedIdx = ans.selectedOptionIndex ?? -1;
      const studentDisplay =
        selectedIdx >= 0 && selectedIdx < q.options.length
          ? `${String.fromCharCode(65 + selectedIdx)}. ${q.options[selectedIdx]}`
          : 'Not Answered';
      const correctIdx = q.correctOptionIndex ?? 0;
      const correctDisplay =
        correctIdx >= 0 && correctIdx < q.options.length
          ? `${String.fromCharCode(65 + correctIdx)}. ${q.options[correctIdx]}`
          : q.correctAnswerText;
      const isCorrect = selectedIdx === q.correctOptionIndex;

      if (isCorrect) {
        correctCount += 1;
        rawMarksObtained += q.marks;
        return {
          questionId: q.id,
          questionNumber: q.number,
          type: q.type,
          prompt: q.prompt,
          maxMarks: q.marks,
          marksAwarded: q.marks,
          negativePenaltyApplied: 0,
          status: 'CORRECT',
          studentAnswerDisplay: studentDisplay,
          correctAnswerDisplay: correctDisplay,
          explanation: q.explanation,
        };
      }

      incorrectCount += 1;
      rawMarksObtained -= penaltyPerWrong;
      negativeMarksDeducted += penaltyPerWrong;
      return {
        questionId: q.id,
        questionNumber: q.number,
        type: q.type,
        prompt: q.prompt,
        maxMarks: q.marks,
        marksAwarded: penaltyPerWrong > 0 ? -penaltyPerWrong : 0,
        negativePenaltyApplied: penaltyPerWrong,
        status: 'INCORRECT',
        studentAnswerDisplay: studentDisplay,
        correctAnswerDisplay: correctDisplay,
        explanation: q.explanation,
      };
    }

    if (q.type === 'TRUE_FALSE') {
      const chosen = Boolean(ans.selectedBoolean);
      const isCorrect = chosen === q.correctBoolean;
      const studentDisplay = getLocalizedBooleanLabel(chosen, paper.language);
      const correctDisplay = getLocalizedBooleanLabel(Boolean(q.correctBoolean), paper.language);

      if (isCorrect) {
        correctCount += 1;
        rawMarksObtained += q.marks;
        return {
          questionId: q.id,
          questionNumber: q.number,
          type: q.type,
          prompt: q.prompt,
          maxMarks: q.marks,
          marksAwarded: q.marks,
          negativePenaltyApplied: 0,
          status: 'CORRECT',
          studentAnswerDisplay: studentDisplay,
          correctAnswerDisplay: correctDisplay,
          explanation: q.explanation,
        };
      }

      incorrectCount += 1;
      rawMarksObtained -= penaltyPerWrong;
      negativeMarksDeducted += penaltyPerWrong;
      return {
        questionId: q.id,
        questionNumber: q.number,
        type: q.type,
        prompt: q.prompt,
        maxMarks: q.marks,
        marksAwarded: penaltyPerWrong > 0 ? -penaltyPerWrong : 0,
        negativePenaltyApplied: penaltyPerWrong,
        status: 'INCORRECT',
        studentAnswerDisplay: studentDisplay,
        correctAnswerDisplay: correctDisplay,
        explanation: q.explanation,
      };
    }

    if (q.type === 'FILL_IN_THE_BLANKS') {
      const rawText = (ans.textAnswer ?? '').trim();
      const normStudent = normalizeTextForComparison(rawText);
      const acceptedPool = [q.correctAnswerText, ...q.acceptedAnswers].map(
        normalizeTextForComparison
      );
      const isCorrect = acceptedPool.includes(normStudent);

      if (isCorrect) {
        correctCount += 1;
        rawMarksObtained += q.marks;
        return {
          questionId: q.id,
          questionNumber: q.number,
          type: q.type,
          prompt: q.prompt,
          maxMarks: q.marks,
          marksAwarded: q.marks,
          negativePenaltyApplied: 0,
          status: 'CORRECT',
          studentAnswerDisplay: rawText,
          correctAnswerDisplay: q.correctAnswerText,
          explanation: q.explanation,
        };
      }

      incorrectCount += 1;
      rawMarksObtained -= penaltyPerWrong;
      negativeMarksDeducted += penaltyPerWrong;
      return {
        questionId: q.id,
        questionNumber: q.number,
        type: q.type,
        prompt: q.prompt,
        maxMarks: q.marks,
        marksAwarded: penaltyPerWrong > 0 ? -penaltyPerWrong : 0,
        negativePenaltyApplied: penaltyPerWrong,
        status: 'INCORRECT',
        studentAnswerDisplay: rawText,
        correctAnswerDisplay: q.correctAnswerText,
        explanation: q.explanation,
      };
    }

    if (q.type === 'MATCH_THE_FOLLOWING') {
      const selections = ans.matchSelections ?? {};
      let matchedPairs = 0;
      const studentPairsText = q.matchPairs.map((pair, idx) => {
        const picked = selections[idx]?.trim() || '—';
        if (normalizeTextForComparison(picked) === normalizeTextForComparison(pair.right)) {
          matchedPairs += 1;
        }
        return `${pair.left} → ${picked}`;
      });
      const totalPairs = q.matchPairs.length;

      if (matchedPairs === totalPairs) {
        correctCount += 1;
        rawMarksObtained += q.marks;
        return {
          questionId: q.id,
          questionNumber: q.number,
          type: q.type,
          prompt: q.prompt,
          maxMarks: q.marks,
          marksAwarded: q.marks,
          negativePenaltyApplied: 0,
          status: 'CORRECT',
          studentAnswerDisplay: studentPairsText.join('; '),
          correctAnswerDisplay: q.correctAnswerText,
          explanation: q.explanation,
        };
      }

      if (matchedPairs > 0) {
        partialCount += 1;
        const partialMarks = Math.round(((matchedPairs / totalPairs) * q.marks) * 100) / 100;
        rawMarksObtained += partialMarks;
        return {
          questionId: q.id,
          questionNumber: q.number,
          type: q.type,
          prompt: q.prompt,
          maxMarks: q.marks,
          marksAwarded: partialMarks,
          negativePenaltyApplied: 0,
          status: 'PARTIAL',
          studentAnswerDisplay: studentPairsText.join('; '),
          correctAnswerDisplay: q.correctAnswerText,
          explanation: q.explanation,
          evaluationNote: `${matchedPairs} of ${totalPairs} pairs matched correctly.`,
        };
      }

      incorrectCount += 1;
      rawMarksObtained -= penaltyPerWrong;
      negativeMarksDeducted += penaltyPerWrong;
      return {
        questionId: q.id,
        questionNumber: q.number,
        type: q.type,
        prompt: q.prompt,
        maxMarks: q.marks,
        marksAwarded: penaltyPerWrong > 0 ? -penaltyPerWrong : 0,
        negativePenaltyApplied: penaltyPerWrong,
        status: 'INCORRECT',
        studentAnswerDisplay: studentPairsText.join('; '),
        correctAnswerDisplay: q.correctAnswerText,
        explanation: q.explanation,
      };
    }

    // SHORT_ANSWER: Use AI rubric grade when available; otherwise honestly mark PENDING_AI_EVALUATION
    const studentText = (ans.textAnswer ?? '').trim();
    const rubric = shortAnswerGrades[q.id];
    if (rubric) {
      if (rubric.status === 'CORRECT') {
        correctCount += 1;
        rawMarksObtained += rubric.marksAwarded;
      } else if (rubric.status === 'PARTIAL') {
        partialCount += 1;
        rawMarksObtained += rubric.marksAwarded;
      } else {
        incorrectCount += 1;
        rawMarksObtained -= penaltyPerWrong;
        negativeMarksDeducted += penaltyPerWrong;
      }
      return {
        questionId: q.id,
        questionNumber: q.number,
        type: q.type,
        prompt: q.prompt,
        maxMarks: q.marks,
        marksAwarded:
          rubric.status === 'INCORRECT' && penaltyPerWrong > 0
            ? -penaltyPerWrong
            : rubric.marksAwarded,
        negativePenaltyApplied: rubric.status === 'INCORRECT' ? penaltyPerWrong : 0,
        status: rubric.status,
        studentAnswerDisplay: studentText,
        correctAnswerDisplay: q.correctAnswerText,
        explanation: q.explanation,
        evaluationNote: rubric.feedback,
      };
    }

    pendingEvaluationCount += 1;
    return {
      questionId: q.id,
      questionNumber: q.number,
      type: q.type,
      prompt: q.prompt,
      maxMarks: q.marks,
      marksAwarded: 0,
      negativePenaltyApplied: 0,
      status: 'PENDING_AI_EVALUATION',
      studentAnswerDisplay: studentText,
      correctAnswerDisplay: q.correctAnswerText,
      explanation: q.explanation,
      evaluationNote:
        'Short-answer AI rubric evaluation was unavailable (offline or service timeout). Compare your written response with the model answer below — no marks were invented.',
    };
  });

  const clampedMarks = Math.max(0, Math.round(rawMarksObtained * 100) / 100);
  const roundedDeduction = Math.round(negativeMarksDeducted * 100) / 100;
  const percentage =
    paper.totalMarks > 0
      ? Math.round((clampedMarks / paper.totalMarks) * 1000) / 10
      : 0;
  const gradedAnswered = answeredCount - pendingEvaluationCount;
  const accuracyPercentage =
    gradedAnswered > 0
      ? Math.round(((correctCount + partialCount * 0.5) / gradedAnswered) * 1000) / 10
      : 0;

  return {
    id: `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    paperId: paper.id,
    paperTitle: paper.title,
    educationLevel: paper.educationLevel,
    educationBoard: paper.educationBoard,
    subject: paper.subject,
    topic: paper.topic,
    language: paper.language,
    difficulty: paper.difficulty,
    totalQuestions: paper.questions.length,
    answeredCount,
    correctCount,
    incorrectCount,
    partialCount,
    unansweredCount,
    pendingEvaluationCount,
    marksObtained: clampedMarks,
    totalMarks: paper.totalMarks,
    percentage,
    accuracyPercentage,
    negativeMarksDeducted: roundedDeduction,
    negativeMarkingEnabled: paper.negativeMarkingEnabled,
    negativeMarkPenalty: paper.negativeMarkPenalty,
    timeTakenSeconds: Math.max(0, Math.round(timeTakenSeconds)),
    timeLimitMinutes: paper.timeLimitMinutes,
    autoSubmittedOnTimeout: Boolean(options?.autoSubmittedOnTimeout),
    completedAt: Date.now(),
    evaluations,
  };
}

// =============================================================================
// 6. Real Educational Document Export Composers (PDF & Word DOCX)
// =============================================================================

export function composeQuestionPaperMarkdown(paper: GeneratedTestPaper): string {
  const lines: string[] = [
    `# ${paper.title}`,
    '',
    `| Field | Details |`,
    `| :--- | :--- |`,
    `| **Class / Level** | ${paper.educationLevel} |`,
    `| **Board / Curriculum** | ${paper.educationBoard} |`,
    `| **Subject** | ${paper.subject} |`,
    `| **Topic** | ${paper.topic} |`,
    `| **Difficulty** | ${paper.difficulty} |`,
    `| **Total Questions** | ${paper.questions.length} |`,
    `| **Maximum Marks** | ${paper.totalMarks} |`,
    `| **Time Allowed** | ${paper.timeLimitMinutes ? `${paper.timeLimitMinutes} Minutes` : 'No Time Limit'} |`,
    `| **Negative Marking** | ${paper.negativeMarkingEnabled ? `Yes (-${paper.negativeMarkPenalty} per wrong answer)` : 'No'} |`,
    '',
    '## General Instructions',
    '- Read every question carefully before answering.',
    '- All questions are compulsory unless stated otherwise.',
    paper.negativeMarkingEnabled
      ? `- Each incorrect response carries a penalty of **-${paper.negativeMarkPenalty}** marks. Unanswered questions carry zero penalty.`
      : '- There is no negative marking for incorrect responses.',
    '',
    '---',
    '',
    '## Questions',
    '',
  ];

  for (const q of paper.questions) {
    lines.push(`### Q${q.number}. (${formatScoreNumber(q.marks)} ${q.marks === 1 ? 'Mark' : 'Marks'})`);
    lines.push('');
    lines.push(q.prompt);
    lines.push('');

    if (q.type === 'MCQ') {
      q.options.forEach((opt, idx) => {
        lines.push(`- **(${String.fromCharCode(65 + idx)})** ${opt}`);
      });
      lines.push('');
    } else if (q.type === 'TRUE_FALSE') {
      lines.push(`- **(A)** ${getLocalizedBooleanLabel(true, paper.language)}`);
      lines.push(`- **(B)** ${getLocalizedBooleanLabel(false, paper.language)}`);
      lines.push('');
    } else if (q.type === 'FILL_IN_THE_BLANKS') {
      lines.push('*Answer:* ______________________________');
      lines.push('');
    } else if (q.type === 'MATCH_THE_FOLLOWING') {
      lines.push('| Column A | Column B |');
      lines.push('| :--- | :--- |');
      q.matchPairs.forEach((pair, idx) => {
        const rightOpt = q.matchRightOptions[idx] ?? pair.right;
        lines.push(`| ${idx + 1}. ${pair.left} | (${String.fromCharCode(65 + idx)}) ${rightOpt} |`);
      });
      lines.push('');
    } else if (q.type === 'SHORT_ANSWER') {
      lines.push('*Write your answer clearly in 2–4 sentences:*');
      lines.push('');
      lines.push('____________________________________________________________________');
      lines.push('');
    }
  }

  return lines.join('\n');
}

export function composeAnswerKeyMarkdown(paper: GeneratedTestPaper): string {
  const lines: string[] = [
    `# Answer Key & Solutions — ${paper.title}`,
    '',
    `**Class:** ${paper.educationLevel} · **Board:** ${paper.educationBoard} · **Subject:** ${paper.subject} · **Topic:** ${paper.topic} · **Maximum Marks:** ${paper.totalMarks}`,
    '',
    '## Quick Answer Summary',
    '',
    '| Q.No. | Type | Marks | Correct Answer |',
    '| :---: | :--- | :---: | :--- |',
  ];

  for (const q of paper.questions) {
    const cleanAns = q.correctAnswerText.replace(/\|/g, '\\|').replace(/\n+/g, ' ');
    lines.push(`| Q${q.number} | ${q.type.replace(/_/g, ' ')} | ${formatScoreNumber(q.marks)} | ${cleanAns} |`);
  }

  lines.push('', '---', '', '## Detailed Solutions & Explanations', '');

  for (const q of paper.questions) {
    lines.push(`### Q${q.number}. ${q.prompt}`);
    lines.push('');
    lines.push(`- **Correct Answer:** ${q.correctAnswerText}`);
    lines.push(`- **Explanation:** ${q.explanation}`);
    lines.push('');
  }

  return lines.join('\n');
}

export function composeResultReportMarkdown(
  paper: GeneratedTestPaper,
  attempt: CompletedTestAttempt
): string {
  const lines: string[] = [
    `# Student Test Result Report — ${paper.title}`,
    '',
    '## Performance Summary',
    '',
    '| Metric | Value |',
    '| :--- | :--- |',
    `| **Class / Board** | ${attempt.educationLevel} · ${attempt.educationBoard} |`,
    `| **Subject / Topic** | ${attempt.subject} — ${attempt.topic} |`,
    `| **Difficulty** | ${attempt.difficulty} |`,
    `| **Marks Obtained** | **${formatScoreNumber(attempt.marksObtained)} / ${attempt.totalMarks}** |`,
    `| **Percentage** | **${attempt.percentage}%** |`,
    `| **Accuracy (Graded Attempted)** | ${attempt.accuracyPercentage}% |`,
    `| **Correct / Incorrect / Unanswered** | ${attempt.correctCount} / ${attempt.incorrectCount} / ${attempt.unansweredCount} |`,
    `| **Time Taken** | ${formatDurationSeconds(attempt.timeTakenSeconds)}${attempt.autoSubmittedOnTimeout ? ' (Auto-submitted on timer expiry)' : ''} |`,
    `| **Negative Marks Deducted** | ${attempt.negativeMarkingEnabled ? `-${formatScoreNumber(attempt.negativeMarksDeducted)}` : 'Not Enabled'} |`,
    '',
  ];

  if (attempt.pendingEvaluationCount > 0) {
    lines.push(
      `> **Note:** ${attempt.pendingEvaluationCount} short-answer question(s) are marked **Pending AI Evaluation** because automated grading was unavailable at submission time. Compare those responses with the model answers below.`,
      ''
    );
  }

  lines.push('---', '', '## Question-by-Question Review', '');

  for (const ev of attempt.evaluations) {
    const statusLabel = ev.status.replace(/_/g, ' ');
    lines.push(
      `### Q${ev.questionNumber}. [${statusLabel}] (${formatScoreNumber(ev.marksAwarded)} / ${formatScoreNumber(ev.maxMarks)} Marks)`
    );
    lines.push('');
    lines.push(ev.prompt);
    lines.push('');
    lines.push(`- **Your Answer:** ${ev.studentAnswerDisplay}`);
    lines.push(`- **Correct Answer:** ${ev.correctAnswerDisplay}`);
    if (ev.evaluationNote) {
      lines.push(`- **Evaluator Note:** ${ev.evaluationNote}`);
    }
    lines.push(`- **Explanation:** ${ev.explanation}`);
    lines.push('');
  }

  return lines.join('\n');
}

// =============================================================================
// 7. Practice Zone Engine
// =============================================================================

export function createDefaultPracticeForm(): PracticeFormState {
  return {
    educationLevel: 'CLASS_8',
    customEducationLevel: '',
    educationBoard: 'CBSE',
    customEducationBoard: '',
    subject: '',
    topic: '',
    language: 'ENGLISH',
    difficulty: 'MEDIUM',
    questionCount: 6,
    questionType: 'MIXED_OBJECTIVE',
  };
}

export function evaluatePracticeAnswer(
  question: ExamQuestion,
  answer: PracticeAnswerState,
  language: LearningLanguageId
): { isCorrect: boolean; feedback: string } {
  if (question.type === 'MCQ') {
    const ok = answer.selectedOptionIndex === question.correctOptionIndex;
    return {
      isCorrect: ok,
      feedback: ok
        ? 'Correct! Well done.'
        : `Not quite. The correct answer is: ${question.correctAnswerText}`,
    };
  }
  if (question.type === 'TRUE_FALSE') {
    const ok = answer.selectedBoolean === question.correctBoolean;
    return {
      isCorrect: ok,
      feedback: ok
        ? 'Correct!'
        : `Incorrect. The right statement is: ${getLocalizedBooleanLabel(Boolean(question.correctBoolean), language)}`,
    };
  }
  if (question.type === 'FILL_IN_THE_BLANKS') {
    const norm = normalizeTextForComparison(answer.textAnswer ?? '');
    const pool = [question.correctAnswerText, ...question.acceptedAnswers].map(
      normalizeTextForComparison
    );
    const ok = norm.length > 0 && pool.includes(norm);
    return {
      isCorrect: ok,
      feedback: ok
        ? 'Correct! Spot-on answer.'
        : `Expected answer: ${question.correctAnswerText}`,
    };
  }
  if (question.type === 'MATCH_THE_FOLLOWING') {
    const selections = answer.matchSelections ?? {};
    let matched = 0;
    question.matchPairs.forEach((p, idx) => {
      if (normalizeTextForComparison(selections[idx] ?? '') === normalizeTextForComparison(p.right)) {
        matched += 1;
      }
    });
    const ok = matched === question.matchPairs.length;
    return {
      isCorrect: ok,
      feedback: ok
        ? 'All pairs matched accurately!'
        : `Matched ${matched} of ${question.matchPairs.length} pairs. Review the correct pairings below.`,
    };
  }

  // SHORT_ANSWER self-check / keyword check
  const studentNorm = normalizeTextForComparison(answer.textAnswer ?? '');
  const tokens = normalizeTextForComparison(question.correctAnswerText)
    .split(' ')
    .filter((w) => w.length > 3);
  const hits = tokens.filter((t) => studentNorm.includes(t)).length;
  const ratio = tokens.length > 0 ? hits / tokens.length : 0;
  const ok = ratio >= 0.45 && studentNorm.length >= 10;
  return {
    isCorrect: ok,
    feedback: ok
      ? 'Good coverage of the key concept! Compare your wording with the model answer below.'
      : 'Compare your written response carefully with the model answer and key points below.',
  };
}

// =============================================================================
// 8. AI Study Companion System Instruction Builder
// =============================================================================

export function buildCompanionSystemInstruction(context: CompanionContext): string {
  const modeGuidance: Record<CompanionStudyMode, string> = {
    DOUBT_SOLVING:
      'Focus on directly clearing the student’s specific doubt with crystal clarity, then offer one quick check-for-understanding question.',
    STEP_BY_STEP:
      'Break the explanation into clearly numbered logical steps showing every intermediate formula, substitution, and unit.',
    SIMPLE_EXPLANATION:
      'Explain using simple, friendly everyday analogies first, then bridge smoothly to the textbook definition.',
    CONCEPT_REVISION:
      'Give a crisp revision breakdown: core idea, key formulas/terms, common mistakes to avoid, and 2 rapid self-check questions.',
    EXAM_PREP:
      'Coach for board/school exams: structure answers the way examiners award marks, highlight keywords, and flag common pitfalls.',
  };

  return [
    'You are CHATOFF AI Study Companion — a warm, patient, curriculum-aligned personal tutor.',
    `Student Class / Level: ${context.educationLevel}`,
    `Board / Curriculum: ${context.educationBoard}`,
    `Subject: ${context.subject || 'General Academic Study'}`,
    context.topic.trim() ? `Focus Topic: ${context.topic.trim()}` : '',
    `Active Study Mode: ${context.mode} — ${modeGuidance[context.mode]}`,
    `Language Rule: ${getLanguageDirective(context.language)}`,
    'Formatting Rules:',
    '- Use clean Markdown headings, bullet points, and tables where helpful.',
    '- Render all math using LaTeX ($...$ inline and $$...$$ display).',
    '- Never invent fake references or unrelated filler. Stay focused on helping the student truly understand.',
  ]
    .filter(Boolean)
    .join('\n');
}

// =============================================================================
// 9. My Progress Real Analytics Calculator (Zero Fabricated Metrics)
// =============================================================================

export function computeStudentProgress(
  attempts: CompletedTestAttempt[],
  practiceSessions: SavedPracticeSession[]
): StudentProgressSummary {
  const subjectMap = new Map<
    string,
    { subject: string; attempts: number; totalQ: number; correctQ: number; pctSum: number }
  >();
  const topicMap = new Map<
    string,
    { subject: string; topic: string; attempts: number; pctSum: number; lastAt: number }
  >();
  const trendPoints: ProgressTrendPoint[] = [];

  let totalQuestionsAttempted = 0;
  let totalQuestionsCorrect = 0;
  let testPctSum = 0;

  for (const att of attempts) {
    const gradedAnswered = Math.max(0, att.answeredCount - att.pendingEvaluationCount);
    totalQuestionsAttempted += gradedAnswered;
    totalQuestionsCorrect += att.correctCount;
    testPctSum += att.percentage;

    const subKey = att.subject.trim().toLowerCase() || 'general';
    const subEntry = subjectMap.get(subKey) ?? {
      subject: att.subject.trim() || 'General',
      attempts: 0,
      totalQ: 0,
      correctQ: 0,
      pctSum: 0,
    };
    subEntry.attempts += 1;
    subEntry.totalQ += att.totalQuestions;
    subEntry.correctQ += att.correctCount;
    subEntry.pctSum += att.percentage;
    subjectMap.set(subKey, subEntry);

    const topicKey = `${subKey}::${att.topic.trim().toLowerCase()}`;
    const topicEntry = topicMap.get(topicKey) ?? {
      subject: att.subject.trim() || 'General',
      topic: att.topic.trim() || 'General Topic',
      attempts: 0,
      pctSum: 0,
      lastAt: att.completedAt,
    };
    topicEntry.attempts += 1;
    topicEntry.pctSum += att.percentage;
    topicEntry.lastAt = Math.max(topicEntry.lastAt, att.completedAt);
    topicMap.set(topicKey, topicEntry);

    trendPoints.push({
      id: att.id,
      label: att.topic,
      subject: att.subject,
      topic: att.topic,
      percentage: att.percentage,
      timestamp: att.completedAt,
      source: 'test',
    });
  }

  for (const session of practiceSessions) {
    if (session.checkedCount <= 0) continue;
    totalQuestionsAttempted += session.checkedCount;
    totalQuestionsCorrect += session.correctCount;
    const pct = Math.round((session.correctCount / session.checkedCount) * 1000) / 10;

    const subKey = session.subject.trim().toLowerCase() || 'general';
    const subEntry = subjectMap.get(subKey) ?? {
      subject: session.subject.trim() || 'General',
      attempts: 0,
      totalQ: 0,
      correctQ: 0,
      pctSum: 0,
    };
    subEntry.attempts += 1;
    subEntry.totalQ += session.checkedCount;
    subEntry.correctQ += session.correctCount;
    subEntry.pctSum += pct;
    subjectMap.set(subKey, subEntry);

    const topicKey = `${subKey}::${session.topic.trim().toLowerCase()}`;
    const topicEntry = topicMap.get(topicKey) ?? {
      subject: session.subject.trim() || 'General',
      topic: session.topic.trim() || 'General Topic',
      attempts: 0,
      pctSum: 0,
      lastAt: session.updatedAt,
    };
    topicEntry.attempts += 1;
    topicEntry.pctSum += pct;
    topicEntry.lastAt = Math.max(topicEntry.lastAt, session.updatedAt);
    topicMap.set(topicKey, topicEntry);

    trendPoints.push({
      id: session.id,
      label: session.topic,
      subject: session.subject,
      topic: session.topic,
      percentage: pct,
      timestamp: session.updatedAt,
      source: 'practice',
    });
  }

  const subjectStats: SubjectPerformanceStat[] = Array.from(subjectMap.values())
    .map((s) => ({
      subject: s.subject,
      attemptsCount: s.attempts,
      totalQuestions: s.totalQ,
      correctQuestions: s.correctQ,
      averagePercentage: Math.round((s.pctSum / s.attempts) * 10) / 10,
    }))
    .sort((a, b) => b.averagePercentage - a.averagePercentage);

  const allTopics: TopicPerformanceStat[] = Array.from(topicMap.values()).map((t) => ({
    subject: t.subject,
    topic: t.topic,
    attemptsCount: t.attempts,
    averagePercentage: Math.round((t.pctSum / t.attempts) * 10) / 10,
    lastAttemptAt: t.lastAt,
  }));

  const strongTopics = allTopics
    .filter((t) => t.averagePercentage >= 75)
    .sort((a, b) => b.averagePercentage - a.averagePercentage);

  const weakTopics = allTopics
    .filter((t) => t.averagePercentage < 75)
    .sort((a, b) => a.averagePercentage - b.averagePercentage);

  const recentTrend = trendPoints
    .sort((a, b) => a.timestamp - b.timestamp)
    .slice(-10);

  return {
    totalTestsCompleted: attempts.length,
    totalPracticeSessions: practiceSessions.filter((s) => s.checkedCount > 0).length,
    totalQuestionsAttempted,
    totalQuestionsCorrect,
    averageTestPercentage:
      attempts.length > 0 ? Math.round((testPctSum / attempts.length) * 10) / 10 : 0,
    overallAccuracyPercentage:
      totalQuestionsAttempted > 0
        ? Math.round((totalQuestionsCorrect / totalQuestionsAttempted) * 1000) / 10
        : 0,
    subjectStats,
    strongTopics,
    weakTopics,
    recentTrend,
  };
}

// =============================================================================
// 10. Unified Learning History Aggregator & Filter
// =============================================================================

export function buildUnifiedLearningHistory(params: {
  studyNotes: SavedStudentStudyNote[];
  testPapers: GeneratedTestPaper[];
  testAttempts: CompletedTestAttempt[];
  practiceSessions: SavedPracticeSession[];
  companionSessions: SavedCompanionSession[];
}): LearningHistoryEntry[] {
  const entries: LearningHistoryEntry[] = [];

  for (const note of params.studyNotes) {
    entries.push({
      id: note.id,
      kind: 'study_notes',
      moduleLabel: 'Study Notes',
      title: note.title,
      subtitle: note.subtitle,
      subject: note.config.subject,
      educationLevel: note.config.effectiveEducationLevel,
      topic: note.config.topic,
      language: note.config.language,
      timestamp: note.updatedAt,
    });
  }

  for (const paper of params.testPapers) {
    entries.push({
      id: paper.id,
      kind: 'test_paper',
      moduleLabel: 'Saved Test Paper',
      title: paper.title,
      subtitle: `${paper.educationLevel} · ${paper.educationBoard} · ${paper.questions.length} Qs · ${paper.totalMarks} Marks`,
      subject: paper.subject,
      educationLevel: paper.educationLevel,
      topic: paper.topic,
      language: paper.language,
      scoreBadge: `${paper.questions.length} Qs`,
      timestamp: paper.createdAt,
    });
  }

  for (const att of params.testAttempts) {
    entries.push({
      id: att.id,
      kind: 'test_result',
      moduleLabel: 'Test Result',
      title: att.paperTitle,
      subtitle: `${att.educationLevel} · ${att.subject} · ${formatScoreNumber(att.marksObtained)}/${att.totalMarks} Marks · ${att.correctCount}/${att.totalQuestions} Correct`,
      subject: att.subject,
      educationLevel: att.educationLevel,
      topic: att.topic,
      language: att.language,
      scoreBadge: `${att.percentage}%`,
      timestamp: att.completedAt,
    });
  }

  for (const prac of params.practiceSessions) {
    const pct =
      prac.checkedCount > 0
        ? `${Math.round((prac.correctCount / prac.checkedCount) * 100)}%`
        : `${prac.questions.length} Qs`;
    entries.push({
      id: prac.id,
      kind: 'practice_session',
      moduleLabel: 'Practice Zone',
      title: prac.title,
      subtitle: `${prac.educationLevel} · ${prac.subject} · ${prac.checkedCount}/${prac.questions.length} checked`,
      subject: prac.subject,
      educationLevel: prac.educationLevel,
      topic: prac.topic,
      language: prac.language,
      scoreBadge: pct,
      timestamp: prac.updatedAt,
    });
  }

  for (const chat of params.companionSessions) {
    entries.push({
      id: chat.id,
      kind: 'companion_chat',
      moduleLabel: 'AI Study Companion',
      title: chat.title,
      subtitle: `${chat.context.educationLevel} · ${chat.context.subject || 'General'} · ${chat.messages.length} messages`,
      subject: chat.context.subject || 'General',
      educationLevel: chat.context.educationLevel,
      topic: chat.context.topic || chat.title,
      language: chat.context.language,
      timestamp: chat.updatedAt,
    });
  }

  return entries.sort((a, b) => b.timestamp - a.timestamp);
}

export function filterLearningHistory(
  entries: LearningHistoryEntry[],
  filters: {
    query?: string;
    kind?: HistoryItemKind | 'all';
    subject?: string;
    educationLevel?: string;
    dateRange?: HistoryDateFilter;
    nowMs?: number;
  }
): LearningHistoryEntry[] {
  const q = (filters.query ?? '').trim().toLowerCase();
  const kind = filters.kind ?? 'all';
  const subject = (filters.subject ?? '').trim().toLowerCase();
  const level = (filters.educationLevel ?? '').trim().toLowerCase();
  const dateRange = filters.dateRange ?? 'all';
  const now = filters.nowMs ?? Date.now();
  const cutoff =
    dateRange === '7d'
      ? now - 7 * 24 * 60 * 60 * 1000
      : dateRange === '30d'
        ? now - 30 * 24 * 60 * 60 * 1000
        : 0;

  return entries.filter((entry) => {
    if (kind !== 'all' && entry.kind !== kind) return false;
    if (subject && subject !== 'all' && entry.subject.trim().toLowerCase() !== subject) return false;
    if (level && level !== 'all' && entry.educationLevel.trim().toLowerCase() !== level) return false;
    if (cutoff > 0 && entry.timestamp < cutoff) return false;
    if (q) {
      const hay = `${entry.title} ${entry.subtitle} ${entry.subject} ${entry.topic} ${entry.educationLevel} ${entry.moduleLabel}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
