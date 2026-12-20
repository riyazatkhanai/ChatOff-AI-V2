import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileDown,
  FileText,
  Flag,
  Loader2,
  Play,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
  WifiOff,
  XCircle,
} from 'lucide-react';
import {
  EDUCATION_BOARD_OPTIONS,
  EDUCATION_LEVEL_OPTIONS,
  getEducationBoardOption,
  getEducationLevelOption,
  getQuizDifficultyOption,
  LEARNING_LANGUAGE_OPTIONS,
  NEGATIVE_MARK_PENALTY_OPTIONS,
  QUIZ_DIFFICULTY_OPTIONS,
  QUIZ_QUESTION_COUNT_OPTIONS,
  QUIZ_QUESTION_TYPE_OPTIONS,
  QUIZ_TIME_LIMIT_OPTIONS,
  resolveQuestionCount,
  STUDENT_LEARNING_ZONE_META,
  suggestedMarksPresets,
  syncMarksForQuestionCountChange,
  validateMarksConsistency,
  validateQuizTestForm,
  type EducationBoardId,
  type EducationLevelId,
  type QuizTestFormState,
  type QuizTestValidationResult,
  type ValidatedQuizTestConfig,
} from '../data/studentLearningZone';
import {
  buildExportedDocument,
  shareOrDownloadExportedFile,
  triggerBrowserFileDownload,
  type ExportFormat,
} from '../services/documentExporter';
import {
  evaluateShortAnswersWithAi,
  generateQuizTestPaper,
  StudentZoneApiError,
} from '../services/studentZoneClient';
import {
  composeAnswerKeyMarkdown,
  composeQuestionPaperMarkdown,
  composeResultReportMarkdown,
  evaluateTestAttempt,
  formatDurationSeconds,
  formatScoreNumber,
  getLocalizedBooleanLabel,
  hasAnswerForQuestion,
  type CompletedTestAttempt,
  type ExamExportDocType,
  type ExamQuestion,
  type GeneratedTestPaper,
  type ShortAnswerGradingItem,
  type ShortAnswerRubricGrade,
  type StudentQuestionAnswer,
} from '../services/studentZoneEngine';
import {
  deleteSavedTestAttempt,
  deleteSavedTestPaper,
  getSavedTestAttemptById,
  getSavedTestPaperById,
  listSavedTestAttempts,
  listSavedTestPapers,
  saveTestAttempt,
  saveTestPaper,
} from '../services/studentZoneStorage';
import { MarkdownContent } from './MarkdownContent';
import { STUDENT_ACCENT_CLASSES, StudentLearningZoneIcon } from './StudentLearningZoneIcon';

type QuizPhase = 'setup' | 'generating' | 'taking' | 'submitting' | 'review';
type ReviewFilter = 'all' | 'incorrect' | 'correct';

export interface QuizTestModuleProps {
  form: QuizTestFormState;
  submittedConfig: ValidatedQuizTestConfig | null;
  isOnline?: boolean;
  initialPaperId?: string | null;
  initialAttemptId?: string | null;
  onChangeForm: (next: QuizTestFormState) => void;
  onSubmittedConfigChange: (config: ValidatedQuizTestConfig | null) => void;
  onResetForm: () => void;
  onBackToDashboard: () => void;
}

function InlineError({ message, testId }: { message: string | null; testId?: string }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      data-testid={testId}
      className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-[var(--color-error)]"
    >
      <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}

export function StudentQuizTestModule({
  form,
  isOnline = true,
  initialPaperId = null,
  initialAttemptId = null,
  onChangeForm,
  onSubmittedConfigChange,
  onResetForm,
  onBackToDashboard,
}: QuizTestModuleProps) {
  const emerald = STUDENT_ACCENT_CLASSES.emerald;

  const [showErrors, setShowErrors] = useState(false);
  const [validation, setValidation] = useState<QuizTestValidationResult>(() =>
    validateQuizTestForm(form)
  );
  const [phase, setPhase] = useState<QuizPhase>('setup');
  const [activePaper, setActivePaper] = useState<GeneratedTestPaper | null>(null);
  const [activeAttempt, setActiveAttempt] = useState<CompletedTestAttempt | null>(null);
  const [generationWarning, setGenerationWarning] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Interactive exam state
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, StudentQuestionAnswer>>({});
  const [examStartedAt, setExamStartedAt] = useState<number>(0);
  const [deadlineAt, setDeadlineAt] = useState<number | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [showSubmitModal, setShowSubmitModal] = useState(false);

  // Review & export state
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('all');
  const [selectedExportDoc, setSelectedExportDoc] = useState<ExamExportDocType>('result_report');
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  // Persisted library state
  const [savedPapers, setSavedPapers] = useState<GeneratedTestPaper[]>(() => listSavedTestPapers());
  const [savedAttempts, setSavedAttempts] = useState<CompletedTestAttempt[]>(() =>
    listSavedTestAttempts()
  );

  const abortRef = useRef<AbortController | null>(null);
  const submittingRef = useRef(false);

  // Support reopening directly from My Learning History
  useEffect(() => {
    if (initialAttemptId) {
      const foundAttempt = getSavedTestAttemptById(initialAttemptId);
      if (foundAttempt) {
        const linkedPaper = getSavedTestPaperById(foundAttempt.paperId);
        setActivePaper(linkedPaper);
        setActiveAttempt(foundAttempt);
        setSelectedExportDoc('result_report');
        setPhase('review');
        return;
      }
    }
    if (initialPaperId) {
      const foundPaper = getSavedTestPaperById(initialPaperId);
      if (foundPaper) {
        startExamSession(foundPaper);
      }
    }
  }, [initialAttemptId, initialPaperId]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const startExamSession = (paper: GeneratedTestPaper) => {
    const now = Date.now();
    setActivePaper(paper);
    setActiveAttempt(null);
    setAnswers({});
    setCurrentIndex(0);
    setExamStartedAt(now);
    setShowSubmitModal(false);
    setErrorMessage(null);
    setExportMessage(null);
    setExportError(null);
    if (paper.timeLimitMinutes && paper.timeLimitMinutes > 0) {
      const totalSec = paper.timeLimitMinutes * 60;
      setDeadlineAt(now + totalSec * 1000);
      setRemainingSeconds(totalSec);
    } else {
      setDeadlineAt(null);
      setRemainingSeconds(null);
    }
    setPhase('taking');
  };

  const finalizeAndScoreExam = useCallback(
    async (autoSubmittedOnTimeout: boolean) => {
      if (!activePaper || submittingRef.current) return;
      submittingRef.current = true;
      setShowSubmitModal(false);
      setPhase('submitting');

      const elapsedSeconds = Math.max(
        1,
        Math.round((Date.now() - (examStartedAt || Date.now())) / 1000)
      );

      // Collect answered short-answer questions for AI rubric evaluation
      const shortAnswerItems: ShortAnswerGradingItem[] = activePaper.questions
        .filter((q) => q.type === 'SHORT_ANSWER')
        .map((q) => ({
          questionId: q.id,
          prompt: q.prompt,
          modelAnswer: q.correctAnswerText,
          keyPoints: q.acceptedAnswers,
          studentAnswer: (answers[q.id]?.textAnswer ?? '').trim(),
          maxMarks: q.marks,
        }))
        .filter((item) => item.studentAnswer.length > 0);

      let shortGrades: Record<string, ShortAnswerRubricGrade> = {};
      if (shortAnswerItems.length > 0 && isOnline) {
        try {
          shortGrades = await evaluateShortAnswersWithAi(activePaper.language, shortAnswerItems);
        } catch {
          // Honest fallback: evaluateTestAttempt marks ungraded short answers as PENDING_AI_EVALUATION
          shortGrades = {};
        }
      }

      const attempt = evaluateTestAttempt(activePaper, answers, elapsedSeconds, {
        shortAnswerGrades: shortGrades,
        autoSubmittedOnTimeout,
      });

      saveTestAttempt(attempt);
      setSavedAttempts(listSavedTestAttempts());
      setActiveAttempt(attempt);
      setSelectedExportDoc('result_report');
      setReviewFilter('all');
      setPhase('review');
      submittingRef.current = false;
    },
    [activePaper, answers, examStartedAt, isOnline]
  );

  // Wall-clock countdown timer during active timed exam
  useEffect(() => {
    if (phase !== 'taking' || !deadlineAt) return;
    const tick = () => {
      const secs = Math.max(0, Math.ceil((deadlineAt - Date.now()) / 1000));
      setRemainingSeconds(secs);
      if (secs <= 0 && !submittingRef.current) {
        void finalizeAndScoreExam(true);
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [phase, deadlineAt, finalizeAndScoreExam]);

  const resolvedCount = resolveQuestionCount(
    form.questionCountOption,
    form.customQuestionCount
  ).value;
  const marksPresets = suggestedMarksPresets(resolvedCount);
  const liveMarksCheck = validateMarksConsistency(form.totalMarksInput, resolvedCount);
  const difficultyOpt = getQuizDifficultyOption(form.difficultyOption);

  const updateForm = (next: QuizTestFormState) => {
    onChangeForm(next);
    setErrorMessage(null);
    if (showErrors) {
      setValidation(validateQuizTestForm(next));
    }
  };

  const handleGenerateAndStart = async (event: FormEvent) => {
    event.preventDefault();
    const res = validateQuizTestForm(form);
    setValidation(res);
    setShowErrors(!res.isValid);
    onSubmittedConfigChange(res.validatedConfig);
    if (!res.isValid || !res.validatedConfig) return;

    if (!isOnline) {
      setErrorMessage(
        'You are currently offline. Reconnect to generate a new AI test, or open any saved test paper below.'
      );
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setErrorMessage(null);
    setGenerationWarning(null);
    setPhase('generating');

    try {
      const result = await generateQuizTestPaper(res.validatedConfig, controller.signal);
      saveTestPaper(result.paper);
      setSavedPapers(listSavedTestPapers());
      setGenerationWarning(result.warningMessage);
      startExamSession(result.paper);
    } catch (err) {
      if (err instanceof StudentZoneApiError && err.code === 'ABORTED') {
        setPhase('setup');
        return;
      }
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Could not generate test paper right now. Please try again.'
      );
      setPhase('setup');
    }
  };

  const handleCancelGeneration = () => {
    abortRef.current?.abort();
    setPhase('setup');
  };

  const updateQuestionAnswer = (
    questionId: string,
    patch: Partial<StudentQuestionAnswer>
  ) => {
    setAnswers((prev) => ({
      ...prev,
      [questionId]: {
        ...prev[questionId],
        ...patch,
        questionId,
      },
    }));
  };

  const clearQuestionAnswer = (questionId: string) => {
    setAnswers((prev) => {
      const existing = prev[questionId];
      if (!existing) return prev;
      return {
        ...prev,
        [questionId]: {
          questionId,
          markedForReview: existing.markedForReview,
        },
      };
    });
  };

  const buildMarkdownForExport = (
    docType: ExamExportDocType,
    paper: GeneratedTestPaper,
    attempt: CompletedTestAttempt | null
  ): { title: string; subtitle: string; markdown: string } => {
    if (docType === 'question_paper') {
      return {
        title: `${paper.title} - Question Paper`,
        subtitle: `${paper.educationLevel} · ${paper.educationBoard} · ${paper.subject} · ${paper.totalMarks} Marks`,
        markdown: composeQuestionPaperMarkdown(paper),
      };
    }
    if (docType === 'answer_key') {
      return {
        title: `${paper.title} - Answer Key`,
        subtitle: `${paper.educationLevel} · ${paper.educationBoard} · ${paper.subject} · Solutions`,
        markdown: composeAnswerKeyMarkdown(paper),
      };
    }
    if (!attempt) {
      return {
        title: `${paper.title} - Question Paper`,
        subtitle: `${paper.educationLevel} · ${paper.educationBoard}`,
        markdown: composeQuestionPaperMarkdown(paper),
      };
    }
    return {
      title: `${paper.title} - Result Report`,
      subtitle: `${attempt.educationLevel} · ${attempt.subject} · Score ${formatScoreNumber(attempt.marksObtained)}/${attempt.totalMarks} (${attempt.percentage}%)`,
      markdown: composeResultReportMarkdown(paper, attempt),
    };
  };

  const handleExportDocument = async (
    docType: ExamExportDocType,
    format: ExportFormat,
    mode: 'download' | 'share',
    paperOverride?: GeneratedTestPaper
  ) => {
    const paper = paperOverride ?? activePaper;
    if (!paper) return;
    const key = `${docType}:${format}:${mode}`;
    setExportingKey(key);
    setExportError(null);
    setExportMessage(null);

    try {
      const payload = buildMarkdownForExport(docType, paper, activeAttempt);
      const exported = await buildExportedDocument({
        title: payload.title,
        subtitle: payload.subtitle,
        markdownContent: payload.markdown,
        format,
        pageSize: 'A4',
        documentType: 'general',
        templateMeta: {
          classGrade: paper.educationLevel,
          subject: paper.subject,
          topic: paper.topic,
          duration: paper.timeLimitMinutes ? `${paper.timeLimitMinutes} Minutes` : 'No Time Limit',
          maxMarks: String(paper.totalMarks),
        },
      });

      if (mode === 'share') {
        const outcome = await shareOrDownloadExportedFile(exported);
        setExportMessage(
          outcome === 'shared'
            ? `Shared ${exported.formatLabel}: ${exported.fileName}`
            : outcome === 'cancelled'
              ? 'Share cancelled.'
              : `Downloaded ${exported.formatLabel}: ${exported.fileName}`
        );
      } else {
        triggerBrowserFileDownload(exported);
        setExportMessage(`Downloaded ${exported.formatLabel}: ${exported.fileName}`);
      }
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : `Could not export ${format.toUpperCase()} document. Please try again.`
      );
    } finally {
      setExportingKey(null);
    }
  };

  const examStats = useMemo(() => {
    if (!activePaper) return { answered: 0, unanswered: 0, marked: 0 };
    let answered = 0;
    let marked = 0;
    for (const q of activePaper.questions) {
      const a = answers[q.id];
      if (hasAnswerForQuestion(q, a)) answered += 1;
      if (a?.markedForReview) marked += 1;
    }
    return {
      answered,
      unanswered: activePaper.questions.length - answered,
      marked,
    };
  }, [activePaper, answers]);

  const marksErrorToShow =
    showErrors && validation.totalMarksError
      ? validation.totalMarksError
      : form.totalMarksInput.trim() && liveMarksCheck.error
        ? liveMarksCheck.error
        : null;

  // ===========================================================================
  // RENDER: GENERATING PHASE
  // ===========================================================================
  if (phase === 'generating' || phase === 'submitting') {
    return (
      <div
        data-testid="student-module-screen-quiz_and_test"
        className="min-h-[100dvh] flex flex-col bg-[var(--color-canvas)] text-[var(--color-text-primary)]"
      >
        <header className="sticky top-0 z-30 h-14 bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-border)]">
          <div className="max-w-5xl mx-auto h-full px-3 sm:px-5 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className={`w-8 h-8 rounded-[10px] ${emerald.iconBox} flex items-center justify-center`}>
                <StudentLearningZoneIcon iconKey="quiz_and_test" className="w-[18px] h-[18px]" />
              </div>
              <span className="font-display text-base sm:text-lg font-bold">Quiz &amp; Test</span>
            </div>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-md rounded-[22px] bg-[var(--color-surface)] border border-[var(--color-primary)]/35 p-6 text-center">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--color-primary-container)] text-[var(--color-primary)] flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
            <h1 className="mt-4 font-display text-xl font-bold text-[var(--color-text-primary)]">
              {phase === 'generating'
                ? 'Preparing Your Examination Paper'
                : 'Evaluating Your Test Submission'}
            </h1>
            <p className="mt-2 text-sm text-[var(--color-text-secondary)] leading-relaxed">
              {phase === 'generating'
                ? `Generating real curriculum-aligned ${form.subject} questions on "${form.topic}" and verifying answers...`
                : 'Calculating objective marks, checking written responses, and preparing step-by-step mistake explanations...'}
            </p>
            {phase === 'generating' && (
              <button
                type="button"
                onClick={handleCancelGeneration}
                data-testid="quiz-cancel-generate-btn"
                className="mt-5 min-h-[44px] px-5 py-2.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-canvas)] text-sm font-semibold text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        </main>
      </div>
    );
  }

  // ===========================================================================
  // RENDER: INTERACTIVE EXAM PHASE
  // ===========================================================================
  if (phase === 'taking' && activePaper) {
    const currentQuestion: ExamQuestion = activePaper.questions[currentIndex] ?? activePaper.questions[0];
    const currentAnswer = answers[currentQuestion.id];
    const isUrdu = activePaper.language === 'URDU';
    const isLowTime = remainingSeconds !== null && remainingSeconds <= 60;

    return (
      <div
        data-testid="student-quiz-exam-screen"
        className="min-h-[100dvh] flex flex-col bg-[var(--color-canvas)] text-[var(--color-text-primary)]"
      >
        {/* Sticky Exam Header */}
        <header className="sticky top-0 z-30 bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-border)]">
          <div className="max-w-5xl mx-auto px-3 sm:px-5 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setShowSubmitModal(true)}
                aria-label="Finish or exit exam"
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center hover:bg-[var(--color-surface-variant)] cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <p className="font-display text-sm sm:text-base font-bold truncate">
                  {activePaper.title}
                </p>
                <p className="text-xs text-[var(--color-text-secondary)] truncate">
                  Q {currentIndex + 1} of {activePaper.questions.length} · {examStats.answered}{' '}
                  Answered · {activePaper.totalMarks} Marks
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {remainingSeconds !== null && (
                <div
                  data-testid="quiz-countdown-timer"
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-bold tabular-nums inline-flex items-center gap-1.5 ${
                    isLowTime
                      ? 'bg-[var(--color-error)]/10 border-[var(--color-error)] text-[var(--color-error)]'
                      : 'bg-[var(--color-primary-container)] border-[var(--color-primary)]/35 text-[var(--color-primary)]'
                  }`}
                >
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>{formatDurationSeconds(remainingSeconds)}</span>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowSubmitModal(true)}
                data-testid="quiz-open-submit-btn"
                className={`min-h-[40px] px-3.5 rounded-xl text-xs sm:text-sm font-bold cursor-pointer ${emerald.button}`}
              >
                Submit Test
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 pt-5 pb-12 pb-safe space-y-4">
          {generationWarning && (
            <div className="rounded-xl bg-[var(--color-surface)] border border-amber-500/40 px-4 py-2.5 text-xs text-[var(--color-text-secondary)]">
              {generationWarning}
            </div>
          )}

          {/* Question Palette */}
          <section
            aria-label="Question Palette"
            data-testid="quiz-question-palette"
            className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-3.5"
          >
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span className="text-xs font-bold text-[var(--color-text-primary)]">
                Question Palette
              </span>
              <span className="text-xs text-[var(--color-text-secondary)] tabular-nums">
                {examStats.answered}/{activePaper.questions.length} answered · {examStats.marked}{' '}
                marked
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {activePaper.questions.map((q, idx) => {
                const a = answers[q.id];
                const isCurrent = idx === currentIndex;
                const isAnswered = hasAnswerForQuestion(q, a);
                const isMarked = Boolean(a?.markedForReview);
                return (
                  <button
                    key={q.id}
                    type="button"
                    data-testid={`quiz-palette-q-${idx + 1}`}
                    onClick={() => setCurrentIndex(idx)}
                    className={`min-w-[38px] h-9 px-2 rounded-lg border text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                      isCurrent
                        ? 'bg-[var(--color-primary)] text-[var(--color-on-primary)] border-[var(--color-primary)]'
                        : isMarked
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/60'
                          : isAnswered
                            ? 'bg-[var(--color-primary-container)] text-[var(--color-primary)] border-[var(--color-primary)]/45'
                            : 'bg-[var(--color-canvas)] text-[var(--color-text-secondary)] border-[var(--color-border)]'
                    }`}
                  >
                    {idx + 1}
                    {isMarked ? '*' : ''}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Active Question Card */}
          <section
            data-testid="quiz-active-question-card"
            dir={isUrdu ? 'rtl' : 'ltr'}
            className="rounded-[20px] bg-[var(--color-surface)] border border-[var(--color-primary)]/30 p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--color-border)]/70">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-lg bg-[var(--color-primary-container)] text-[var(--color-primary)] text-xs font-bold tabular-nums">
                  Question {currentQuestion.number}
                </span>
                <span className="text-xs font-semibold text-[var(--color-text-secondary)]">
                  {currentQuestion.type.replace(/_/g, ' ')}
                </span>
              </div>
              <span className="text-xs font-bold tabular-nums text-[var(--color-primary)]">
                {formatScoreNumber(currentQuestion.marks)}{' '}
                {currentQuestion.marks === 1 ? 'Mark' : 'Marks'}
                {activePaper.negativeMarkingEnabled
                  ? ` · -${activePaper.negativeMarkPenalty} wrong`
                  : ''}
              </span>
            </div>

            {/* Question Prompt with MathJax */}
            <div className="reading-body text-[var(--color-text-primary)]">
              <MarkdownContent text={currentQuestion.prompt} />
            </div>

            {/* Interactive Answer Input per Question Type */}
            {currentQuestion.type === 'MCQ' && (
              <div role="radiogroup" aria-label="Answer options" className="space-y-2.5">
                {currentQuestion.options.map((opt, optIdx) => {
                  const selected = currentAnswer?.selectedOptionIndex === optIdx;
                  return (
                    <button
                      key={optIdx}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      data-testid={`quiz-mcq-option-${optIdx}`}
                      onClick={() =>
                        updateQuestionAnswer(currentQuestion.id, { selectedOptionIndex: optIdx })
                      }
                      className={`w-full min-h-[52px] px-4 py-3 rounded-xl border text-left flex items-start gap-3 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[var(--color-primary-container)] border-[var(--color-primary)] text-[var(--color-text-primary)]'
                          : 'bg-[var(--color-canvas)] border-[var(--color-border)] hover:border-[var(--color-primary)]/50'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                          selected
                            ? 'bg-[var(--color-primary)] text-[var(--color-on-primary)]'
                            : 'bg-[var(--color-surface)] border border-[var(--color-border)] text-[var(--color-text-secondary)]'
                        }`}
                      >
                        {String.fromCharCode(65 + optIdx)}
                      </span>
                      <div className="flex-1 min-w-0 reading-body-sm">
                        <MarkdownContent text={opt} />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {currentQuestion.type === 'TRUE_FALSE' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[true, false].map((val) => {
                  const selected = currentAnswer?.selectedBoolean === val;
                  return (
                    <button
                      key={String(val)}
                      type="button"
                      data-testid={`quiz-tf-option-${String(val)}`}
                      aria-pressed={selected}
                      onClick={() =>
                        updateQuestionAnswer(currentQuestion.id, { selectedBoolean: val })
                      }
                      className={`min-h-[54px] px-4 py-3 rounded-xl border text-sm font-bold transition-colors cursor-pointer ${
                        selected
                          ? emerald.chipSelected
                          : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-primary)]'
                      }`}
                    >
                      {getLocalizedBooleanLabel(val, activePaper.language)}
                    </button>
                  );
                })}
              </div>
            )}

            {currentQuestion.type === 'FILL_IN_THE_BLANKS' && (
              <div>
                <label
                  htmlFor={`fill-input-${currentQuestion.id}`}
                  className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1.5"
                >
                  Type your answer for the blank:
                </label>
                <input
                  id={`fill-input-${currentQuestion.id}`}
                  data-testid="quiz-fill-blank-input"
                  type="text"
                  dir="auto"
                  value={currentAnswer?.textAnswer ?? ''}
                  onChange={(e) =>
                    updateQuestionAnswer(currentQuestion.id, { textAnswer: e.target.value })
                  }
                  placeholder="Enter the exact word, value, or phrase..."
                  className="w-full min-h-[48px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] focus:border-[var(--color-primary)] px-4 py-2.5 text-sm text-[var(--color-text-primary)] outline-none"
                />
              </div>
            )}

            {currentQuestion.type === 'MATCH_THE_FOLLOWING' && (
              <div className="space-y-3">
                <p className="text-xs font-semibold text-[var(--color-text-secondary)]">
                  Match each item in Column A with its correct counterpart from Column B:
                </p>
                {currentQuestion.matchPairs.map((pair, pairIdx) => {
                  const chosen = currentAnswer?.matchSelections?.[pairIdx] ?? '';
                  return (
                    <div
                      key={pairIdx}
                      className="rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] p-3 grid grid-cols-1 sm:grid-cols-2 gap-3 items-center"
                    >
                      <div className="text-sm font-semibold text-[var(--color-text-primary)]">
                        {pairIdx + 1}. {pair.left}
                      </div>
                      <select
                        data-testid={`quiz-match-select-${pairIdx}`}
                        aria-label={`Match for ${pair.left}`}
                        value={chosen}
                        onChange={(e) =>
                          updateQuestionAnswer(currentQuestion.id, {
                            matchSelections: {
                              ...(currentAnswer?.matchSelections ?? {}),
                              [pairIdx]: e.target.value,
                            },
                          })
                        }
                        className="w-full min-h-[44px] rounded-xl bg-[var(--color-surface)] border border-[var(--color-border)] px-3 py-2 text-sm text-[var(--color-text-primary)]"
                      >
                        <option value="">Select matching option...</option>
                        {currentQuestion.matchRightOptions.map((opt, rIdx) => (
                          <option key={rIdx} value={opt}>
                            ({String.fromCharCode(65 + rIdx)}) {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            )}

            {currentQuestion.type === 'SHORT_ANSWER' && (
              <div>
                <label
                  htmlFor={`short-input-${currentQuestion.id}`}
                  className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1.5"
                >
                  Write your answer clearly (2–4 sentences):
                </label>
                <textarea
                  id={`short-input-${currentQuestion.id}`}
                  data-testid="quiz-short-answer-input"
                  dir="auto"
                  rows={4}
                  value={currentAnswer?.textAnswer ?? ''}
                  onChange={(e) =>
                    updateQuestionAnswer(currentQuestion.id, { textAnswer: e.target.value })
                  }
                  placeholder="Write your clear, well-structured explanation here..."
                  className="w-full rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] focus:border-[var(--color-primary)] px-4 py-3 text-sm text-[var(--color-text-primary)] outline-none resize-y"
                />
              </div>
            )}

            {/* Question Utility Controls */}
            <div className="pt-3 border-t border-[var(--color-border)]/70 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="quiz-mark-review-btn"
                  onClick={() =>
                    updateQuestionAnswer(currentQuestion.id, {
                      markedForReview: !currentAnswer?.markedForReview,
                    })
                  }
                  className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    currentAnswer?.markedForReview
                      ? 'bg-amber-500/15 border-amber-500 text-amber-700 dark:text-amber-300'
                      : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)]'
                  }`}
                >
                  <Flag className="w-3.5 h-3.5" />
                  <span>
                    {currentAnswer?.markedForReview ? 'Marked for Review' : 'Mark for Review'}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="quiz-clear-answer-btn"
                  onClick={() => clearQuestionAnswer(currentQuestion.id)}
                  className="min-h-[40px] px-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-canvas)] text-xs font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                >
                  Clear Answer
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentIndex === 0}
                  onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                  className="min-h-[42px] px-3.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-canvas)] text-xs sm:text-sm font-semibold disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Previous</span>
                </button>
                {currentIndex < activePaper.questions.length - 1 ? (
                  <button
                    type="button"
                    data-testid="quiz-next-question-btn"
                    onClick={() =>
                      setCurrentIndex((i) => Math.min(activePaper.questions.length - 1, i + 1))
                    }
                    className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1 cursor-pointer ${emerald.button}`}
                  >
                    <span>Next</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowSubmitModal(true)}
                    className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold cursor-pointer ${emerald.button}`}
                  >
                    Review &amp; Submit
                  </button>
                )}
              </div>
            </div>
          </section>
        </main>

        {/* Submit Confirmation Dialog */}
        {showSubmitModal && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="quiz-submit-dialog-title"
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div className="w-full max-w-md rounded-[22px] bg-[var(--color-surface)] border border-[var(--color-border)] p-5 sm:p-6 space-y-4">
              <h2
                id="quiz-submit-dialog-title"
                className="font-display text-lg font-bold text-[var(--color-text-primary)]"
              >
                Submit Your Test?
              </h2>
              <p className="text-sm text-[var(--color-text-secondary)]">
                Once submitted, your answers will be scored and detailed solutions will unlock
                immediately.
              </p>

              <div className="rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] p-3.5 grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="text-lg font-bold text-[var(--color-primary)] tabular-nums">
                    {examStats.answered}
                  </p>
                  <p className="text-[11px] text-[var(--color-text-secondary)]">Answered</p>
                </div>
                <div>
                  <p className="text-lg font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                    {examStats.marked}
                  </p>
                  <p className="text-[11px] text-[var(--color-text-secondary)]">Marked</p>
                </div>
                <div>
                  <p className="text-lg font-bold text-[var(--color-error)] tabular-nums">
                    {examStats.unanswered}
                  </p>
                  <p className="text-[11px] text-[var(--color-text-secondary)]">Unanswered</p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(false)}
                  className="flex-1 min-h-[44px] px-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-canvas)] text-sm font-semibold cursor-pointer"
                >
                  Continue Exam
                </button>
                <button
                  type="button"
                  data-testid="quiz-confirm-submit-btn"
                  onClick={() => void finalizeAndScoreExam(false)}
                  className={`flex-1 min-h-[44px] px-4 rounded-xl text-sm font-bold cursor-pointer ${emerald.button}`}
                >
                  Confirm &amp; Submit
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ===========================================================================
  // RENDER: RESULT & REVIEW PHASE
  // ===========================================================================
  if (phase === 'review' && activeAttempt) {
    const isUrdu = activeAttempt.language === 'URDU';
    const filteredEvaluations = activeAttempt.evaluations.filter((ev) => {
      if (reviewFilter === 'incorrect') {
        return ev.status !== 'CORRECT';
      }
      if (reviewFilter === 'correct') {
        return ev.status === 'CORRECT';
      }
      return true;
    });

    return (
      <div
        data-testid="student-quiz-result-screen"
        className="min-h-[100dvh] flex flex-col bg-[var(--color-canvas)] text-[var(--color-text-primary)]"
      >
        <header className="sticky top-0 z-30 h-14 bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-border)]">
          <div className="max-w-5xl mx-auto h-full px-3 sm:px-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setPhase('setup')}
                className="min-h-[40px] px-2.5 rounded-xl text-sm font-semibold text-[var(--color-primary)] hover:bg-[var(--color-primary-container)] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Quiz Setup</span>
              </button>
              <span className="font-display text-sm sm:text-base font-bold truncate">
                Test Result &amp; Review
              </span>
            </div>

            <button
              type="button"
              onClick={onBackToDashboard}
              className="min-h-[40px] px-3 rounded-xl text-xs font-semibold text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-variant)] cursor-pointer"
            >
              Dashboard
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 pb-safe space-y-5">
          {/* Score Hero Summary */}
          <section
            data-testid="quiz-score-summary"
            className="rounded-[22px] bg-[var(--color-surface)] border border-[var(--color-primary)]/35 p-5 sm:p-6"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--color-primary)]">
                  {activeAttempt.educationLevel} · {activeAttempt.educationBoard} ·{' '}
                  {activeAttempt.subject}
                </p>
                <h1 className="mt-1 font-display text-xl sm:text-2xl font-bold text-[var(--color-text-primary)]">
                  {activeAttempt.paperTitle}
                </h1>
                <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
                  Time Taken: {formatDurationSeconds(activeAttempt.timeTakenSeconds)}
                  {activeAttempt.autoSubmittedOnTimeout ? ' (Auto-submitted on time expiry)' : ''}
                </p>
              </div>
              <div className="rounded-2xl bg-[var(--color-primary-container)] border border-[var(--color-primary)]/30 px-5 py-3 text-center shrink-0">
                <p className="text-2xl sm:text-3xl font-extrabold text-[var(--color-primary)] tabular-nums">
                  {formatScoreNumber(activeAttempt.marksObtained)} / {activeAttempt.totalMarks}
                </p>
                <p className="text-xs font-semibold text-[var(--color-primary)] tabular-nums">
                  {activeAttempt.percentage}% · Accuracy {activeAttempt.accuracyPercentage}%
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] p-3">
                <p className="text-xs text-[var(--color-text-secondary)]">Correct</p>
                <p className="mt-0.5 text-lg font-bold text-[var(--color-primary)] tabular-nums">
                  {activeAttempt.correctCount}
                </p>
              </div>
              <div className="rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] p-3">
                <p className="text-xs text-[var(--color-text-secondary)]">Incorrect</p>
                <p className="mt-0.5 text-lg font-bold text-[var(--color-error)] tabular-nums">
                  {activeAttempt.incorrectCount}
                </p>
              </div>
              <div className="rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] p-3">
                <p className="text-xs text-[var(--color-text-secondary)]">Unanswered</p>
                <p className="mt-0.5 text-lg font-bold text-[var(--color-text-primary)] tabular-nums">
                  {activeAttempt.unansweredCount}
                </p>
              </div>
              <div className="rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] p-3">
                <p className="text-xs text-[var(--color-text-secondary)]">Negative Penalty</p>
                <p className="mt-0.5 text-lg font-bold text-[var(--color-text-primary)] tabular-nums">
                  {activeAttempt.negativeMarkingEnabled
                    ? `-${formatScoreNumber(activeAttempt.negativeMarksDeducted)}`
                    : 'Off'}
                </p>
              </div>
            </div>

            {activeAttempt.pendingEvaluationCount > 0 && (
              <div className="mt-4 rounded-xl bg-amber-500/10 border border-amber-500/40 px-4 py-3 text-xs text-[var(--color-text-primary)]">
                {activeAttempt.pendingEvaluationCount} short-answer question(s) are marked{' '}
                <strong>Pending AI Evaluation</strong> because automated rubric grading was
                unavailable. No placeholder marks were invented — compare your response with the
                model answer below.
              </div>
            )}

            <div className="mt-5 flex flex-wrap gap-2.5">
              {activePaper && (
                <button
                  type="button"
                  data-testid="quiz-retry-same-test-btn"
                  onClick={() => startExamSession(activePaper)}
                  className={`min-h-[44px] px-4 rounded-xl text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer ${emerald.button}`}
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Retry Same Test</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setPhase('setup')}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-canvas)] text-sm font-semibold cursor-pointer"
              >
                Create New Test
              </button>
            </div>
          </section>

          {/* Export & Share Panel (PDF & Word DOCX for Question Paper, Answer Key, Result Report) */}
          {activePaper && (
            <section
              data-testid="quiz-export-panel"
              className="rounded-[20px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 sm:p-5 space-y-3.5"
            >
              <div>
                <h2 className="font-display text-base font-bold text-[var(--color-text-primary)]">
                  Export &amp; Share Test Documents
                </h2>
                <p className="text-xs text-[var(--color-text-secondary)]">
                  Generate publication-quality A4 PDF or Word (.docx) documents with MathJax
                  equations and full English, Hindi, and Urdu script support.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'question_paper', label: 'Question Paper' },
                    { id: 'answer_key', label: 'Answer Key & Solutions' },
                    { id: 'result_report', label: 'Student Result Report' },
                  ] as const
                ).map((doc) => {
                  const active = selectedExportDoc === doc.id;
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      data-testid={`quiz-export-doc-${doc.id}`}
                      onClick={() => setSelectedExportDoc(doc.id)}
                      className={`min-h-[40px] px-3.5 rounded-xl border text-xs sm:text-sm font-semibold cursor-pointer ${
                        active
                          ? emerald.chipSelected
                          : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)]'
                      }`}
                    >
                      {doc.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  data-testid="quiz-export-pdf-btn"
                  disabled={exportingKey !== null}
                  onClick={() => void handleExportDocument(selectedExportDoc, 'pdf', 'download')}
                  className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${emerald.button}`}
                >
                  {exportingKey === `${selectedExportDoc}:pdf:download` ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileDown className="w-4 h-4" />
                  )}
                  <span>Download PDF</span>
                </button>
                <button
                  type="button"
                  data-testid="quiz-export-docx-btn"
                  disabled={exportingKey !== null}
                  onClick={() => void handleExportDocument(selectedExportDoc, 'docx', 'download')}
                  className="min-h-[42px] px-4 rounded-xl border border-[var(--color-primary)]/40 bg-[var(--color-primary-container)] text-[var(--color-primary)] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {exportingKey === `${selectedExportDoc}:docx:download` ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>Download Word (.docx)</span>
                </button>
                <button
                  type="button"
                  data-testid="quiz-share-pdf-btn"
                  disabled={exportingKey !== null}
                  onClick={() => void handleExportDocument(selectedExportDoc, 'pdf', 'share')}
                  className="min-h-[42px] px-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-canvas)] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share PDF</span>
                </button>
              </div>

              {exportMessage && (
                <p className="text-xs font-semibold text-[var(--color-primary)]">{exportMessage}</p>
              )}
              {exportError && (
                <p className="text-xs font-semibold text-[var(--color-error)]">{exportError}</p>
              )}
            </section>
          )}

          {/* Question-by-Question Review */}
          <section className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-[var(--color-text-primary)]">
                Detailed Question Review ({filteredEvaluations.length})
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: `All (${activeAttempt.evaluations.length})` },
                    {
                      id: 'incorrect',
                      label: `Mistakes & Skipped (${activeAttempt.evaluations.length - activeAttempt.correctCount})`,
                    },
                    { id: 'correct', label: `Correct (${activeAttempt.correctCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setReviewFilter(tab.id)}
                    className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                      reviewFilter === tab.id
                        ? emerald.chipSelected
                        : 'bg-[var(--color-surface)] border-[var(--color-border)] text-[var(--color-text-secondary)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredEvaluations.map((ev) => {
              const isCorrect = ev.status === 'CORRECT';
              const isIncorrect = ev.status === 'INCORRECT';
              return (
                <article
                  key={ev.questionId}
                  dir={isUrdu ? 'rtl' : 'ltr'}
                  className={`rounded-[18px] bg-[var(--color-surface)] border p-4 sm:p-5 space-y-3 ${
                    isCorrect
                      ? 'border-[var(--color-primary)]/40'
                      : isIncorrect
                        ? 'border-[var(--color-error)]/40'
                        : 'border-[var(--color-border)]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {isCorrect ? (
                        <CheckCircle2 className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
                      ) : isIncorrect ? (
                        <XCircle className="w-4 h-4 text-[var(--color-error)] shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                      )}
                      <span className="text-xs font-bold">
                        Q{ev.questionNumber} · {ev.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <span className="text-xs font-bold tabular-nums text-[var(--color-text-secondary)]">
                      {ev.marksAwarded > 0 ? `+${formatScoreNumber(ev.marksAwarded)}` : formatScoreNumber(ev.marksAwarded)} /{' '}
                      {formatScoreNumber(ev.maxMarks)} Marks
                    </span>
                  </div>

                  <div className="reading-body-sm font-medium text-[var(--color-text-primary)]">
                    <MarkdownContent text={ev.prompt} />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs sm:text-sm">
                    <div className="rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] p-3">
                      <p className="text-[11px] font-semibold text-[var(--color-text-secondary)]">
                        Your Answer
                      </p>
                      <div className="mt-1 font-medium">
                        <MarkdownContent text={ev.studentAnswerDisplay} />
                      </div>
                    </div>
                    <div className="rounded-xl bg-[var(--color-primary-container)]/50 border border-[var(--color-primary)]/25 p-3">
                      <p className="text-[11px] font-semibold text-[var(--color-primary)]">
                        Correct Answer
                      </p>
                      <div className="mt-1 font-medium">
                        <MarkdownContent text={ev.correctAnswerDisplay} />
                      </div>
                    </div>
                  </div>

                  {ev.evaluationNote && (
                    <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                      Evaluator Note: {ev.evaluationNote}
                    </p>
                  )}

                  <div className="rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] p-3.5 text-xs sm:text-sm">
                    <p className="text-[11px] font-bold text-[var(--color-primary)] mb-1">
                      Explanation
                    </p>
                    <MarkdownContent text={ev.explanation} />
                  </div>
                </article>
              );
            })}
          </section>
        </main>
      </div>
    );
  }

  // ===========================================================================
  // RENDER: SETUP PHASE (REAL AI GENERATOR + SAVED PAPERS + RECENT RESULTS)
  // ===========================================================================
  return (
    <div
      data-testid="student-module-screen-quiz_and_test"
      className="min-h-[100dvh] flex flex-col bg-[var(--color-canvas)] text-[var(--color-text-primary)]"
    >
      <header className="sticky top-0 z-30 h-14 bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-border)]">
        <div className="max-w-5xl mx-auto h-full px-2 sm:px-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={onBackToDashboard}
              data-testid="back-to-student-zone-btn"
              aria-label="Back to Student Learning Zone"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex items-center gap-2.5">
              <div
                className={`w-8 h-8 rounded-[10px] ${emerald.iconBox} flex items-center justify-center shrink-0`}
              >
                <StudentLearningZoneIcon iconKey="quiz_and_test" className="w-[18px] h-[18px]" />
              </div>
              <span className="font-display text-base sm:text-lg font-bold tracking-tight text-[var(--color-text-primary)] truncate">
                Quiz &amp; Test
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowErrors(false);
              setErrorMessage(null);
              onResetForm();
            }}
            data-testid="student-form-reset-btn"
            aria-label="Reset form"
            className="min-h-[44px] px-3 flex items-center gap-1.5 rounded-xl text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer shrink-0"
          >
            <RotateCcw className="w-4 h-4" />
            <span className="hidden sm:inline whitespace-nowrap">Reset</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 pb-safe">
        <div>
          <p className={`text-xs font-semibold ${emerald.text}`}>02 · Interactive Examination Engine</p>
          <h1 className="mt-1 font-display text-2xl sm:text-[28px] font-bold tracking-tight text-[var(--color-text-primary)] text-balance">
            Quiz &amp; Test
          </h1>
          <p className="mt-1.5 reading-body-sm text-[var(--color-text-secondary)]">
            Generate real AI-crafted question papers, take timed interactive exams with live
            scoring and mistake explanations, and export Question Papers, Answer Keys, and Result
            Reports to PDF or Word.
          </p>
        </div>

        {!isOnline && (
          <div className="mt-4 rounded-2xl bg-[var(--color-surface)] border border-[var(--color-error)]/40 px-4 py-3 flex items-center gap-3">
            <WifiOff className="w-4 h-4 text-[var(--color-error)] shrink-0" />
            <p className="reading-body-sm text-[var(--color-error)]">
              You are offline. Reconnect to generate a new AI test, or retake any saved test paper
              below.
            </p>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            data-testid="quiz-generation-error"
            className="mt-4 rounded-2xl bg-[var(--color-surface)] border border-[var(--color-error)]/50 px-4 py-3 flex items-start gap-3"
          >
            <AlertTriangle className="w-4 h-4 text-[var(--color-error)] mt-0.5 shrink-0" />
            <p className="text-xs sm:text-sm font-medium text-[var(--color-error)]">{errorMessage}</p>
          </div>
        )}

        <form onSubmit={handleGenerateAndStart} noValidate className="mt-5 space-y-4">
          {/* Academic Context */}
          <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 sm:p-5 space-y-4">
            <div>
              <h2 className="font-display reading-title font-bold">Academic Context</h2>
              <p className="mt-1 text-xs sm:text-sm text-[var(--color-text-secondary)]">
                Match question difficulty and terminology to your class, board, and study language.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="quiz-test-education-level"
                  className="block text-sm font-semibold mb-1.5"
                >
                  Education Level / Class
                </label>
                <select
                  id="quiz-test-education-level"
                  data-testid="quiz-test-education-level-select"
                  value={form.educationLevel}
                  onChange={(e) => {
                    const nextLevel = e.target.value as EducationLevelId;
                    const opt = getEducationLevelOption(nextLevel);
                    updateForm({
                      ...form,
                      educationLevel: nextLevel,
                      customEducationLevel: opt.requiresCustomInput ? form.customEducationLevel : '',
                    });
                  }}
                  className="w-full min-h-[46px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3.5 py-2.5 text-sm font-medium"
                >
                  {EDUCATION_LEVEL_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {getEducationLevelOption(form.educationLevel).requiresCustomInput && (
                  <div className="mt-2.5">
                    <input
                      data-testid="quiz-test-custom-education-level-input"
                      type="text"
                      value={form.customEducationLevel}
                      onChange={(e) =>
                        updateForm({ ...form, customEducationLevel: e.target.value })
                      }
                      placeholder="e.g., B.Sc. Semester 2"
                      className="w-full min-h-[44px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3.5 py-2 text-sm"
                    />
                    <InlineError
                      message={showErrors ? validation.customEducationLevelError : null}
                      testId="quiz-test-custom-education-level-error"
                    />
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="quiz-test-education-board"
                  className="block text-sm font-semibold mb-1.5"
                >
                  Education Board / Curriculum
                </label>
                <select
                  id="quiz-test-education-board"
                  data-testid="quiz-test-education-board-select"
                  value={form.educationBoard}
                  onChange={(e) => {
                    const nextBoard = e.target.value as EducationBoardId;
                    const opt = getEducationBoardOption(nextBoard);
                    updateForm({
                      ...form,
                      educationBoard: nextBoard,
                      customEducationBoard: opt.supportsCustomInput ? form.customEducationBoard : '',
                    });
                  }}
                  className="w-full min-h-[46px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3.5 py-2.5 text-sm font-medium"
                >
                  {EDUCATION_BOARD_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {getEducationBoardOption(form.educationBoard).supportsCustomInput && (
                  <div className="mt-2.5">
                    <input
                      data-testid="quiz-test-custom-education-board-input"
                      type="text"
                      value={form.customEducationBoard}
                      onChange={(e) =>
                        updateForm({ ...form, customEducationBoard: e.target.value })
                      }
                      placeholder="Specify board or university syllabus"
                      className="w-full min-h-[44px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3.5 py-2 text-sm"
                    />
                    <InlineError
                      message={showErrors ? validation.customEducationBoardError : null}
                      testId="quiz-test-custom-education-board-error"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Language Selector */}
            <div>
              <span className="block text-sm font-semibold mb-2">Exam Language</span>
              <div role="group" aria-label="Exam Language" className="flex flex-wrap gap-2">
                {LEARNING_LANGUAGE_OPTIONS.map((lang) => {
                  const active = (form.language ?? 'ENGLISH') === lang.id;
                  return (
                    <button
                      key={lang.id}
                      type="button"
                      data-testid={`quiz-lang-${lang.id}`}
                      aria-pressed={active}
                      onClick={() => updateForm({ ...form, language: lang.id })}
                      className={`min-h-[42px] px-4 py-2 rounded-xl border text-sm font-semibold cursor-pointer ${
                        active
                          ? emerald.chipSelected
                          : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)]'
                      }`}
                    >
                      {lang.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Subject & Topic */}
          <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 sm:p-5 space-y-4">
            <div>
              <h2 className="font-display reading-title font-bold">Subject &amp; Topic</h2>
              <p className="mt-1 text-xs sm:text-sm text-[var(--color-text-secondary)]">
                Enter the exact subject and chapter you want to be tested on.
              </p>
            </div>

            <div>
              <label htmlFor="quiz-test-subject" className="block text-sm font-semibold mb-1.5">
                Subject *
              </label>
              <input
                id="quiz-test-subject"
                data-testid="quiz-test-subject-input"
                type="text"
                value={form.subject}
                onChange={(e) => updateForm({ ...form, subject: e.target.value })}
                placeholder="e.g., Science, Mathematics, Physics, History"
                className="w-full min-h-[46px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3.5 py-2.5 text-sm"
              />
              <InlineError
                message={showErrors ? validation.subjectError : null}
                testId="quiz-test-subject-error"
              />
              <div className="mt-2.5 flex flex-wrap gap-2">
                {STUDENT_LEARNING_ZONE_META.subjectExamples.slice(0, 6).map((ex) => {
                  const active = form.subject.trim().toLowerCase() === ex.toLowerCase();
                  return (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => updateForm({ ...form, subject: ex })}
                      className={`min-h-[36px] px-3 py-1 rounded-lg border text-xs font-medium cursor-pointer ${
                        active
                          ? emerald.chipSelected
                          : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)]'
                      }`}
                    >
                      {ex}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="quiz-test-topic" className="block text-sm font-semibold mb-1.5">
                Lesson / Topic *
              </label>
              <input
                id="quiz-test-topic"
                data-testid="quiz-test-topic-input"
                type="text"
                value={form.topic}
                onChange={(e) => updateForm({ ...form, topic: e.target.value })}
                placeholder={`Example: ${STUDENT_LEARNING_ZONE_META.topicExample}`}
                className="w-full min-h-[46px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3.5 py-2.5 text-sm"
              />
              <InlineError
                message={showErrors ? validation.topicError : null}
                testId="quiz-test-topic-error"
              />
            </div>
          </section>

          {/* Question Configuration */}
          <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 sm:p-5 space-y-4">
            <div>
              <h2 className="font-display reading-title font-bold">Question Configuration</h2>
              <p className="mt-1 text-xs sm:text-sm text-[var(--color-text-secondary)]">
                Choose question count, difficulty level, and question formats.
              </p>
            </div>

            <div>
              <span className="block text-sm font-semibold mb-2">Number of Questions</span>
              <div className="flex flex-wrap gap-2">
                {QUIZ_QUESTION_COUNT_OPTIONS.map((opt) => {
                  const active = form.questionCountOption === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`quiz-count-${opt.id}`}
                      aria-pressed={active}
                      onClick={() => updateForm(syncMarksForQuestionCountChange(form, opt.id))}
                      className={`min-h-[40px] px-3.5 py-1.5 rounded-xl border text-sm font-semibold tabular-nums cursor-pointer ${
                        active
                          ? emerald.chipSelected
                          : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {form.questionCountOption === 'CUSTOM' && (
                <div className="mt-3">
                  <input
                    data-testid="quiz-custom-question-count-input"
                    type="text"
                    inputMode="numeric"
                    value={form.customQuestionCount}
                    onChange={(e) =>
                      updateForm({
                        ...form,
                        customQuestionCount: e.target.value.replace(/\D+/g, '').slice(0, 3),
                      })
                    }
                    placeholder="Enter 1–100 questions"
                    className="w-full sm:max-w-xs min-h-[44px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3.5 py-2 text-sm tabular-nums"
                  />
                  <InlineError
                    message={showErrors ? validation.customQuestionCountError : null}
                    testId="quiz-custom-question-count-error"
                  />
                </div>
              )}
            </div>

            <div>
              <span className="block text-sm font-semibold mb-2">Difficulty Level</span>
              <div className="flex flex-wrap gap-2">
                {QUIZ_DIFFICULTY_OPTIONS.map((opt) => {
                  const active = form.difficultyOption === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`quiz-difficulty-${opt.id}`}
                      aria-pressed={active}
                      onClick={() =>
                        updateForm({
                          ...form,
                          difficultyOption: opt.id,
                          customDifficulty: opt.requiresCustomInput ? form.customDifficulty : '',
                        })
                      }
                      className={`min-h-[40px] px-3.5 py-1.5 rounded-xl border text-sm font-semibold cursor-pointer ${
                        active
                          ? emerald.chipSelected
                          : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {difficultyOpt.requiresCustomInput && (
                <div className="mt-3">
                  <input
                    data-testid="quiz-custom-difficulty-input"
                    type="text"
                    value={form.customDifficulty}
                    onChange={(e) => updateForm({ ...form, customDifficulty: e.target.value })}
                    placeholder="e.g., Board Exam Previous-Year Standard"
                    className="w-full min-h-[44px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3.5 py-2 text-sm"
                  />
                  <InlineError
                    message={showErrors ? validation.customDifficultyError : null}
                    testId="quiz-custom-difficulty-error"
                  />
                </div>
              )}
            </div>

            <div>
              <span className="block text-sm font-semibold mb-2">Question Type</span>
              <div className="flex flex-wrap gap-2">
                {QUIZ_QUESTION_TYPE_OPTIONS.map((opt) => {
                  const active = form.questionType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`quiz-type-${opt.id}`}
                      aria-pressed={active}
                      onClick={() => updateForm({ ...form, questionType: opt.id })}
                      className={`min-h-[40px] px-3.5 py-1.5 rounded-xl border text-sm font-semibold cursor-pointer ${
                        active
                          ? emerald.chipSelected
                          : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Scoring, Negative Marking & Time Limit */}
          <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 sm:p-5 space-y-4">
            <div>
              <h2 className="font-display reading-title font-bold">
                Scoring, Negative Marking &amp; Time Limit
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-[var(--color-text-secondary)]">
                Marks are automatically validated against question count; negative marking applies
                only to wrong answers.
              </p>
            </div>

            <div>
              <label htmlFor="quiz-total-marks" className="block text-sm font-semibold mb-2">
                Total Marks *
              </label>
              <div className="flex flex-wrap gap-2 mb-3">
                {marksPresets.map((preset) => {
                  const active = form.totalMarksInput.trim() === String(preset);
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => updateForm({ ...form, totalMarksInput: String(preset) })}
                      className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold tabular-nums cursor-pointer ${
                        active
                          ? emerald.chipSelected
                          : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)]'
                      }`}
                    >
                      {preset} Marks
                    </button>
                  );
                })}
              </div>
              <input
                id="quiz-total-marks"
                data-testid="quiz-total-marks-input"
                type="text"
                inputMode="numeric"
                value={form.totalMarksInput}
                onChange={(e) =>
                  updateForm({
                    ...form,
                    totalMarksInput: e.target.value.replace(/\D+/g, '').slice(0, 4),
                  })
                }
                className="w-full sm:max-w-xs min-h-[44px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3.5 py-2 text-sm tabular-nums"
              />
              {marksErrorToShow ? (
                <InlineError message={marksErrorToShow} testId="quiz-total-marks-error" />
              ) : (
                liveMarksCheck.resolved && (
                  <p
                    data-testid="quiz-marks-per-question-preview"
                    className={`mt-1.5 text-xs font-medium tabular-nums ${emerald.text}`}
                  >
                    Scoring check: {liveMarksCheck.resolved.preview}
                  </p>
                )
              )}
            </div>

            {/* Optional Negative Marking */}
            <div className="rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] p-3.5 space-y-2.5">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <span className="block text-sm font-semibold">Enable Negative Marking</span>
                  <span className="text-xs text-[var(--color-text-secondary)]">
                    Deduct penalty marks on incorrect responses (unanswered questions deduct 0).
                  </span>
                </div>
                <input
                  type="checkbox"
                  data-testid="quiz-negative-marking-toggle"
                  checked={Boolean(form.negativeMarkingEnabled)}
                  onChange={(e) =>
                    updateForm({ ...form, negativeMarkingEnabled: e.target.checked })
                  }
                  className="w-5 h-5 accent-[var(--color-primary)] cursor-pointer"
                />
              </label>

              {form.negativeMarkingEnabled && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs font-semibold text-[var(--color-text-secondary)]">
                    Penalty per wrong answer:
                  </span>
                  {NEGATIVE_MARK_PENALTY_OPTIONS.map((p) => {
                    const active = (form.negativeMarkPenalty ?? 0.25) === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => updateForm({ ...form, negativeMarkPenalty: p })}
                        className={`min-h-[34px] px-3 rounded-lg border text-xs font-bold tabular-nums cursor-pointer ${
                          active
                            ? emerald.chipSelected
                            : 'bg-[var(--color-surface)] border-[var(--color-border)] text-[var(--color-text-secondary)]'
                        }`}
                      >
                        -{p}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Optional Time Limit */}
            <div>
              <span className="block text-sm font-semibold mb-2">Optional Time Limit</span>
              <div className="flex flex-wrap gap-2">
                {QUIZ_TIME_LIMIT_OPTIONS.map((opt) => {
                  const active = form.timeLimitOption === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`quiz-time-${opt.id}`}
                      aria-pressed={active}
                      onClick={() =>
                        updateForm({
                          ...form,
                          timeLimitOption: opt.id,
                          customTimeLimitMinutes:
                            opt.id === 'CUSTOM' ? form.customTimeLimitMinutes : '',
                        })
                      }
                      className={`min-h-[40px] px-3.5 py-1.5 rounded-xl border text-sm font-semibold cursor-pointer ${
                        active
                          ? emerald.chipSelected
                          : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {form.timeLimitOption === 'CUSTOM' && (
                <div className="mt-3">
                  <input
                    data-testid="quiz-custom-time-limit-input"
                    type="text"
                    inputMode="numeric"
                    value={form.customTimeLimitMinutes}
                    onChange={(e) =>
                      updateForm({
                        ...form,
                        customTimeLimitMinutes: e.target.value.replace(/\D+/g, '').slice(0, 3),
                      })
                    }
                    placeholder="Custom minutes (1–360)"
                    className="w-full sm:max-w-xs min-h-[44px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3.5 py-2 text-sm tabular-nums"
                  />
                  <InlineError
                    message={showErrors ? validation.customTimeLimitError : null}
                    testId="quiz-custom-time-limit-error"
                  />
                </div>
              )}
            </div>
          </section>

          <div className="pt-1 flex flex-col sm:flex-row gap-3">
            <button
              type="submit"
              data-testid="quiz-test-generate-btn"
              className={`w-full sm:flex-1 min-h-[50px] px-6 py-3 rounded-2xl font-display text-base font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${emerald.button}`}
            >
              <Sparkles className="w-5 h-5" />
              <span>Generate &amp; Start Test</span>
            </button>
            <button
              type="button"
              onClick={onBackToDashboard}
              data-testid="back-to-student-zone-footer-btn"
              className="min-h-[50px] px-5 py-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] text-sm font-semibold hover:bg-[var(--color-surface-variant)] cursor-pointer whitespace-nowrap"
            >
              Back to Student Learning Zone
            </button>
          </div>
        </form>

        {/* Saved Test Papers (Offline Retake & Export) */}
        {savedPapers.length > 0 && (
          <section
            data-testid="quiz-saved-papers-list"
            className="mt-7 rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 sm:p-5"
          >
            <div className="flex items-baseline justify-between gap-2 mb-3">
              <div>
                <h2 className="font-display reading-title font-bold">Saved Test Papers</h2>
                <p className="text-xs text-[var(--color-text-secondary)]">
                  Retake generated papers offline anytime or export Question Paper / Answer Key.
                </p>
              </div>
              <span className="text-xs font-semibold text-[var(--color-primary)] tabular-nums">
                {savedPapers.length} saved
              </span>
            </div>

            <div className="divide-y divide-[var(--color-border)]/70">
              {savedPapers.slice(0, 6).map((paper) => (
                <div
                  key={paper.id}
                  className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{paper.title}</p>
                    <p className="text-xs text-[var(--color-text-secondary)] truncate">
                      {paper.educationLevel} · {paper.subject} · {paper.questions.length} Qs ·{' '}
                      {paper.totalMarks} Marks
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startExamSession(paper)}
                      className={`min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${emerald.button}`}
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Start</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleExportDocument('question_paper', 'pdf', 'download', paper)
                      }
                      className="min-h-[38px] px-2.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-canvas)] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${paper.title}`}
                      onClick={() => setSavedPapers(deleteSavedTestPaper(paper.id))}
                      className="min-h-[38px] min-w-[38px] rounded-xl text-[var(--color-text-secondary)] hover:text-[var(--color-error)] flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Recent Completed Results */}
        {savedAttempts.length > 0 && (
          <section
            data-testid="quiz-recent-attempts-list"
            className="mt-5 rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 sm:p-5"
          >
            <div className="flex items-baseline justify-between gap-2 mb-3">
              <div>
                <h2 className="font-display reading-title font-bold">Recent Completed Results</h2>
                <p className="text-xs text-[var(--color-text-secondary)]">
                  Reopen your full score breakdown, mistake explanations, and Result Report exports.
                </p>
              </div>
              <span className="text-xs font-semibold text-[var(--color-primary)] tabular-nums">
                {savedAttempts.length} completed
              </span>
            </div>

            <div className="divide-y divide-[var(--color-border)]/70">
              {savedAttempts.slice(0, 6).map((att) => (
                <div
                  key={att.id}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{att.paperTitle}</p>
                    <p className="text-xs text-[var(--color-text-secondary)] truncate">
                      Score: {formatScoreNumber(att.marksObtained)}/{att.totalMarks} ({att.percentage}
                      %) · {att.correctCount}/{att.totalQuestions} correct
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setActivePaper(getSavedTestPaperById(att.paperId));
                        setActiveAttempt(att);
                        setSelectedExportDoc('result_report');
                        setPhase('review');
                      }}
                      className="min-h-[38px] px-3 rounded-xl bg-[var(--color-primary-container)] text-[var(--color-primary)] text-xs font-bold cursor-pointer"
                    >
                      Review
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete attempt ${att.paperTitle}`}
                      onClick={() => setSavedAttempts(deleteSavedTestAttempt(att.id))}
                      className="min-h-[38px] min-w-[38px] rounded-xl text-[var(--color-text-secondary)] hover:text-[var(--color-error)] flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
