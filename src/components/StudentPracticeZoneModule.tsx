import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Play,
  RotateCcw,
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
  getQuizQuestionTypeOption,
  LEARNING_LANGUAGE_OPTIONS,
  QUIZ_DIFFICULTY_OPTIONS,
  QUIZ_QUESTION_TYPE_OPTIONS,
  resolveEducationBoard,
  resolveEducationLevel,
  STUDENT_LEARNING_ZONE_META,
  type EducationBoardId,
  type EducationLevelId,
  type ValidatedQuizTestConfig,
} from '../data/studentLearningZone';
import { generatePracticeDrill, StudentZoneApiError } from '../services/studentZoneClient';
import {
  createDefaultPracticeForm,
  evaluatePracticeAnswer,
  getLocalizedBooleanLabel,
  type ExamQuestion,
  type PracticeAnswerState,
  type PracticeFormState,
  type SavedPracticeSession,
} from '../services/studentZoneEngine';
import {
  deleteSavedPracticeSession,
  getSavedPracticeSessionById,
  listSavedPracticeSessions,
  savePracticeSession,
} from '../services/studentZoneStorage';
import { MarkdownContent } from './MarkdownContent';
import { STUDENT_ACCENT_CLASSES, StudentLearningZoneIcon } from './StudentLearningZoneIcon';

const PRACTICE_COUNT_OPTIONS = [4, 6, 8, 10, 15] as const;

export interface StudentPracticeZoneModuleProps {
  isOnline?: boolean;
  initialSessionId?: string | null;
  onBackToDashboard: () => void;
}

export function StudentPracticeZoneModule({
  isOnline = true,
  initialSessionId = null,
  onBackToDashboard,
}: StudentPracticeZoneModuleProps) {
  const emerald = STUDENT_ACCENT_CLASSES.emerald;
  const [form, setForm] = useState<PracticeFormState>(createDefaultPracticeForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [activeSession, setActiveSession] = useState<SavedPracticeSession | null>(null);
  const [visibleQuestionIds, setVisibleQuestionIds] = useState<string[] | null>(null);
  const [savedSessions, setSavedSessions] = useState<SavedPracticeSession[]>(() =>
    listSavedPracticeSessions()
  );

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (initialSessionId) {
      const found = getSavedPracticeSessionById(initialSessionId);
      if (found) {
        setActiveSession(found);
        setVisibleQuestionIds(null);
      }
    }
  }, [initialSessionId]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const persistSession = (updated: SavedPracticeSession) => {
    savePracticeSession(updated);
    setActiveSession(updated);
    setSavedSessions(listSavedPracticeSessions());
  };

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const lvl = resolveEducationLevel(form.educationLevel, form.customEducationLevel);
    const brd = resolveEducationBoard(form.educationBoard, form.customEducationBoard);
    if (lvl.error || !lvl.value) {
      setFormError(lvl.error ?? 'Please select your class.');
      return;
    }
    if (brd.error || !brd.value) {
      setFormError(brd.error ?? 'Please select your board.');
      return;
    }
    if (!form.subject.trim() || !form.topic.trim()) {
      setFormError('Please enter both Subject and Lesson / Topic to generate practice questions.');
      return;
    }
    if (!isOnline) {
      setFormError(
        'You are currently offline. Reconnect to generate a new practice drill, or reopen a saved session below.'
      );
      return;
    }

    const diffOpt = getQuizDifficultyOption(form.difficulty);
    const qTypeOpt = getQuizQuestionTypeOption(form.questionType);
    const config: ValidatedQuizTestConfig = {
      effectiveEducationLevel: lvl.value,
      effectiveEducationBoard: brd.value,
      subject: form.subject.trim(),
      topic: form.topic.trim(),
      language: form.language,
      languageLabel:
        form.language === 'HINDI' ? 'Hindi' : form.language === 'URDU' ? 'Urdu' : 'English',
      questionCount: form.questionCount,
      effectiveDifficulty: diffOpt.label,
      questionType: form.questionType,
      questionTypeLabel: qTypeOpt.label,
      totalMarks: form.questionCount,
      marksPerQuestion: 1,
      marksPerQuestionDisplay: '1 mark per question',
      timeLimitMinutes: null,
      timeLimitDisplay: 'No Time Limit',
      negativeMarkingEnabled: false,
      negativeMarkPenalty: 0,
    };

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);

    try {
      const res = await generatePracticeDrill(config, controller.signal);
      const now = Date.now();
      const session: SavedPracticeSession = {
        id: `prac_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        title: `${config.subject}: ${config.topic} Drill`,
        educationLevel: config.effectiveEducationLevel,
        educationBoard: config.effectiveEducationBoard,
        subject: config.subject,
        topic: config.topic,
        language: config.language,
        difficulty: config.effectiveDifficulty,
        questions: res.paper.questions,
        answers: {},
        checkedCount: 0,
        correctCount: 0,
        incorrectCount: 0,
        modelUsed: res.paper.modelUsed,
        createdAt: now,
        updatedAt: now,
      };
      persistSession(session);
      setVisibleQuestionIds(null);
    } catch (err) {
      if (err instanceof StudentZoneApiError && err.code === 'ABORTED') return;
      setFormError(
        err instanceof Error
          ? err.message
          : 'Could not generate practice questions right now. Please try again.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const updateAnswer = (qId: string, patch: Partial<PracticeAnswerState>) => {
    if (!activeSession) return;
    const prevAns: PracticeAnswerState = activeSession.answers[qId] ?? {
      questionId: qId,
      checked: false,
      isCorrect: null,
    };
    const nextAnswers = {
      ...activeSession.answers,
      [qId]: { ...prevAns, ...patch, checked: false, isCorrect: null, feedback: undefined },
    };
    setActiveSession({ ...activeSession, answers: nextAnswers });
  };

  const handleCheckAnswer = (question: ExamQuestion) => {
    if (!activeSession) return;
    const current: PracticeAnswerState = activeSession.answers[question.id] ?? {
      questionId: question.id,
      checked: false,
      isCorrect: null,
    };
    const result = evaluatePracticeAnswer(question, current, activeSession.language);
    const nextAnswers: Record<string, PracticeAnswerState> = {
      ...activeSession.answers,
      [question.id]: {
        ...current,
        checked: true,
        isCorrect: result.isCorrect,
        feedback: result.feedback,
      },
    };
    const checkedValues = Object.values(nextAnswers).filter((a) => a.checked);
    const updated: SavedPracticeSession = {
      ...activeSession,
      answers: nextAnswers,
      checkedCount: checkedValues.length,
      correctCount: checkedValues.filter((a) => a.isCorrect === true).length,
      incorrectCount: checkedValues.filter((a) => a.isCorrect === false).length,
      updatedAt: Date.now(),
    };
    persistSession(updated);
  };

  const handleRetryIncorrect = () => {
    if (!activeSession) return;
    const wrongIds = activeSession.questions
      .filter((q) => activeSession.answers[q.id]?.checked && activeSession.answers[q.id]?.isCorrect === false)
      .map((q) => q.id);
    if (wrongIds.length === 0) return;

    const clearedAnswers = { ...activeSession.answers };
    for (const id of wrongIds) {
      delete clearedAnswers[id];
    }
    const checkedValues = Object.values(clearedAnswers).filter((a) => a.checked);
    const updated: SavedPracticeSession = {
      ...activeSession,
      answers: clearedAnswers,
      checkedCount: checkedValues.length,
      correctCount: checkedValues.filter((a) => a.isCorrect === true).length,
      incorrectCount: checkedValues.filter((a) => a.isCorrect === false).length,
      updatedAt: Date.now(),
    };
    persistSession(updated);
    setVisibleQuestionIds(wrongIds);
  };

  // ===========================================================================
  // ACTIVE DRILL VIEW
  // ===========================================================================
  if (activeSession) {
    const isUrdu = activeSession.language === 'URDU';
    const questionsToRender = visibleQuestionIds
      ? activeSession.questions.filter((q) => visibleQuestionIds.includes(q.id))
      : activeSession.questions;
    const wrongCount = activeSession.questions.filter(
      (q) => activeSession.answers[q.id]?.checked && activeSession.answers[q.id]?.isCorrect === false
    ).length;

    return (
      <div
        data-testid="student-practice-drill-screen"
        className="min-h-[100dvh] flex flex-col bg-[var(--color-canvas)] text-[var(--color-text-primary)]"
      >
        <header className="sticky top-0 z-30 h-14 bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-border)]">
          <div className="max-w-5xl mx-auto h-full px-3 sm:px-5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setActiveSession(null);
                  setVisibleQuestionIds(null);
                }}
                className="min-h-[40px] px-2.5 rounded-xl text-sm font-semibold text-[var(--color-primary)] hover:bg-[var(--color-primary-container)] inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Practice Setup</span>
              </button>
              <span className="font-display text-sm sm:text-base font-bold truncate">
                {activeSession.title}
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

        <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 pt-5 pb-12 pb-safe space-y-4">
          {/* Practice Summary Bar */}
          <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-primary)]/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[var(--color-primary)]">
                {activeSession.educationLevel} · {activeSession.educationBoard} ·{' '}
                {activeSession.difficulty}
              </p>
              <p className="mt-0.5 text-sm font-bold tabular-nums">
                Checked: {activeSession.checkedCount}/{activeSession.questions.length} · Correct:{' '}
                <span className="text-[var(--color-primary)]">{activeSession.correctCount}</span> ·
                Needs Retry: <span className="text-[var(--color-error)]">{wrongCount}</span>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {visibleQuestionIds && (
                <button
                  type="button"
                  onClick={() => setVisibleQuestionIds(null)}
                  className="min-h-[38px] px-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-canvas)] text-xs font-semibold cursor-pointer"
                >
                  Show All Questions
                </button>
              )}
              {wrongCount > 0 && (
                <button
                  type="button"
                  data-testid="practice-retry-incorrect-btn"
                  onClick={handleRetryIncorrect}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${emerald.button}`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retry Incorrect ({wrongCount})</span>
                </button>
              )}
            </div>
          </section>

          {/* Interactive Practice Cards */}
          {questionsToRender.map((q) => {
            const ans = activeSession.answers[q.id];
            const isChecked = Boolean(ans?.checked);
            const isCorrect = ans?.isCorrect === true;

            return (
              <article
                key={q.id}
                dir={isUrdu ? 'rtl' : 'ltr'}
                data-testid={`practice-question-card-${q.number}`}
                className={`rounded-[18px] bg-[var(--color-surface)] border p-4 sm:p-5 space-y-4 ${
                  isChecked
                    ? isCorrect
                      ? 'border-[var(--color-primary)]/45'
                      : 'border-[var(--color-error)]/45'
                    : 'border-[var(--color-border)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-[var(--color-primary-container)] text-[var(--color-primary)] text-xs font-bold">
                    Practice Q{q.number}
                  </span>
                  <span className="text-xs text-[var(--color-text-secondary)]">
                    {q.type.replace(/_/g, ' ')}
                  </span>
                </div>

                <div className="reading-body-sm font-medium">
                  <MarkdownContent text={q.prompt} />
                </div>

                {q.type === 'MCQ' && (
                  <div className="space-y-2">
                    {q.options.map((opt, idx) => {
                      const selected = ans?.selectedOptionIndex === idx;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => updateAnswer(q.id, { selectedOptionIndex: idx })}
                          className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border text-left flex items-start gap-2.5 cursor-pointer ${
                            selected
                              ? emerald.chipSelected
                              : 'bg-[var(--color-canvas)] border-[var(--color-border)]'
                          }`}
                        >
                          <span className="font-bold text-xs mt-0.5">
                            {String.fromCharCode(65 + idx)}.
                          </span>
                          <div className="flex-1 min-w-0 text-sm">
                            <MarkdownContent text={opt} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {q.type === 'TRUE_FALSE' && (
                  <div className="grid grid-cols-2 gap-2.5">
                    {[true, false].map((val) => {
                      const selected = ans?.selectedBoolean === val;
                      return (
                        <button
                          key={String(val)}
                          type="button"
                          onClick={() => updateAnswer(q.id, { selectedBoolean: val })}
                          className={`min-h-[46px] px-3 rounded-xl border text-sm font-semibold cursor-pointer ${
                            selected
                              ? emerald.chipSelected
                              : 'bg-[var(--color-canvas)] border-[var(--color-border)]'
                          }`}
                        >
                          {getLocalizedBooleanLabel(val, activeSession.language)}
                        </button>
                      );
                    })}
                  </div>
                )}

                {(q.type === 'FILL_IN_THE_BLANKS' || q.type === 'SHORT_ANSWER') && (
                  <input
                    type="text"
                    dir="auto"
                    value={ans?.textAnswer ?? ''}
                    onChange={(e) => updateAnswer(q.id, { textAnswer: e.target.value })}
                    placeholder="Type your answer..."
                    className="w-full min-h-[44px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3.5 py-2 text-sm"
                  />
                )}

                {q.type === 'MATCH_THE_FOLLOWING' && (
                  <div className="space-y-2">
                    {q.matchPairs.map((pair, pIdx) => (
                      <div
                        key={pIdx}
                        className="rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 items-center"
                      >
                        <span className="text-sm font-semibold">
                          {pIdx + 1}. {pair.left}
                        </span>
                        <select
                          value={ans?.matchSelections?.[pIdx] ?? ''}
                          onChange={(e) =>
                            updateAnswer(q.id, {
                              matchSelections: {
                                ...(ans?.matchSelections ?? {}),
                                [pIdx]: e.target.value,
                              },
                            })
                          }
                          className="min-h-[40px] rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] px-2.5 text-sm"
                        >
                          <option value="">Choose match...</option>
                          {q.matchRightOptions.map((rOpt, rIdx) => (
                            <option key={rIdx} value={rOpt}>
                              {rOpt}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    data-testid={`practice-check-btn-${q.number}`}
                    onClick={() => handleCheckAnswer(q)}
                    className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-bold cursor-pointer ${emerald.button}`}
                  >
                    Check Answer
                  </button>
                </div>

                {isChecked && (
                  <div
                    className={`rounded-xl border p-3.5 space-y-2 ${
                      isCorrect
                        ? 'bg-[var(--color-primary-container)]/60 border-[var(--color-primary)]/40'
                        : 'bg-[var(--color-error)]/5 border-[var(--color-error)]/40'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
                      {isCorrect ? (
                        <CheckCircle2 className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 text-[var(--color-error)] shrink-0" />
                      )}
                      <span>{ans?.feedback}</span>
                    </div>
                    <div className="text-xs sm:text-sm">
                      <p className="font-semibold text-[var(--color-primary)] mb-1">
                        Step-by-Step Explanation:
                      </p>
                      <MarkdownContent text={q.explanation} />
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </main>
      </div>
    );
  }

  // ===========================================================================
  // SETUP VIEW
  // ===========================================================================
  return (
    <div
      data-testid="student-module-screen-practice_zone"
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
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-[var(--color-surface-variant)] cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex items-center gap-2.5">
              <div
                className={`w-8 h-8 rounded-[10px] ${emerald.iconBox} flex items-center justify-center shrink-0`}
              >
                <StudentLearningZoneIcon iconKey="practice_zone" className="w-[18px] h-[18px]" />
              </div>
              <span className="font-display text-base sm:text-lg font-bold truncate">
                Practice Zone
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 pb-safe space-y-5">
        <div>
          <p className={`text-xs font-semibold ${emerald.text}`}>03 · Guided Topic Drills</p>
          <h1 className="mt-1 font-display text-2xl sm:text-[28px] font-bold tracking-tight">
            Practice Zone
          </h1>
          <p className="mt-1.5 reading-body-sm text-[var(--color-text-secondary)]">
            Generate targeted chapter drills, check each answer immediately with step-by-step
            explanations, and retry missed questions until you master the concept.
          </p>
        </div>

        {!isOnline && (
          <div className="rounded-2xl bg-[var(--color-surface)] border border-[var(--color-error)]/40 px-4 py-3 flex items-center gap-3">
            <WifiOff className="w-4 h-4 text-[var(--color-error)] shrink-0" />
            <p className="text-xs sm:text-sm text-[var(--color-error)]">
              You are offline. Reconnect to generate a new drill, or continue a saved practice
              session below.
            </p>
          </div>
        )}

        {formError && (
          <div
            role="alert"
            className="rounded-2xl bg-[var(--color-surface)] border border-[var(--color-error)]/50 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-[var(--color-error)]"
          >
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={handleGenerate} className="space-y-4">
          <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold mb-1.5">Class / Level</label>
                <select
                  value={form.educationLevel}
                  onChange={(e) => {
                    const nextLevel = e.target.value as EducationLevelId;
                    setForm((prev) => ({
                      ...prev,
                      educationLevel: nextLevel,
                      customEducationLevel: getEducationLevelOption(nextLevel).requiresCustomInput
                        ? prev.customEducationLevel
                        : '',
                    }));
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3 text-sm"
                >
                  {EDUCATION_LEVEL_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
                {getEducationLevelOption(form.educationLevel).requiresCustomInput && (
                  <input
                    type="text"
                    value={form.customEducationLevel}
                    onChange={(e) => setForm({ ...form, customEducationLevel: e.target.value })}
                    placeholder="Enter class / degree"
                    className="mt-2 w-full min-h-[42px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3 text-sm"
                  />
                )}
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1.5">Board / Curriculum</label>
                <select
                  value={form.educationBoard}
                  onChange={(e) => {
                    const nextBoard = e.target.value as EducationBoardId;
                    setForm((prev) => ({
                      ...prev,
                      educationBoard: nextBoard,
                      customEducationBoard: getEducationBoardOption(nextBoard).supportsCustomInput
                        ? prev.customEducationBoard
                        : '',
                    }));
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3 text-sm"
                >
                  {EDUCATION_BOARD_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold mb-1.5">Subject *</label>
                <input
                  data-testid="practice-subject-input"
                  type="text"
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  placeholder="e.g., Mathematics, Science, English"
                  className="w-full min-h-[44px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3.5 text-sm"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {STUDENT_LEARNING_ZONE_META.subjectExamples.slice(0, 5).map((ex) => (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => setForm({ ...form, subject: ex })}
                      className="min-h-[32px] px-2.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-canvas)] text-xs text-[var(--color-text-secondary)] cursor-pointer"
                    >
                      {ex}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1.5">Topic / Chapter *</label>
                <input
                  data-testid="practice-topic-input"
                  type="text"
                  value={form.topic}
                  onChange={(e) => setForm({ ...form, topic: e.target.value })}
                  placeholder="e.g., Linear Equations, Photosynthesis"
                  className="w-full min-h-[44px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3.5 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <span className="block text-sm font-semibold mb-2">Language</span>
                <div className="flex flex-wrap gap-2">
                  {LEARNING_LANGUAGE_OPTIONS.map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => setForm({ ...form, language: lang.id })}
                      className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                        form.language === lang.id
                          ? emerald.chipSelected
                          : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)]'
                      }`}
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-sm font-semibold mb-2">Questions in Drill</span>
                <div className="flex flex-wrap gap-2">
                  {PRACTICE_COUNT_OPTIONS.map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setForm({ ...form, questionCount: cnt })}
                      className={`min-h-[38px] px-3 rounded-xl border text-xs font-bold tabular-nums cursor-pointer ${
                        form.questionCount === cnt
                          ? emerald.chipSelected
                          : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)]'
                      }`}
                    >
                      {cnt}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <span className="block text-sm font-semibold mb-2">Difficulty</span>
              <div className="flex flex-wrap gap-2">
                {QUIZ_DIFFICULTY_OPTIONS.filter((d) => !d.requiresCustomInput).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setForm({ ...form, difficulty: d.id })}
                    className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                      form.difficulty === d.id
                        ? emerald.chipSelected
                        : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)]'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-sm font-semibold mb-2">Question Format</span>
              <div className="flex flex-wrap gap-2">
                {QUIZ_QUESTION_TYPE_OPTIONS.map((qt) => (
                  <button
                    key={qt.id}
                    type="button"
                    onClick={() => setForm({ ...form, questionType: qt.id })}
                    className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                      form.questionType === qt.id
                        ? emerald.chipSelected
                        : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)]'
                    }`}
                  >
                    {qt.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="submit"
              disabled={isGenerating}
              data-testid="practice-generate-btn"
              className={`w-full sm:flex-1 min-h-[50px] px-6 py-3 rounded-2xl font-display text-base font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 ${emerald.button}`}
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Generating Practice Drill...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-5 h-5" />
                  <span>Start Practice Drill</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onBackToDashboard}
              data-testid="back-to-student-zone-footer-btn"
              className="min-h-[50px] px-5 py-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] text-sm font-semibold cursor-pointer"
            >
              Back to Student Learning Zone
            </button>
          </div>
        </form>

        {/* Saved Practice Sessions */}
        {savedSessions.length > 0 && (
          <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 sm:p-5">
            <div className="flex items-baseline justify-between mb-3">
              <h2 className="font-display reading-title font-bold">Saved Practice Sessions</h2>
              <span className="text-xs font-semibold text-[var(--color-primary)]">
                {savedSessions.length} saved
              </span>
            </div>
            <div className="divide-y divide-[var(--color-border)]/70">
              {savedSessions.slice(0, 6).map((s) => (
                <div
                  key={s.id}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{s.title}</p>
                    <p className="text-xs text-[var(--color-text-secondary)] truncate">
                      {s.educationLevel} · {s.subject} · {s.checkedCount}/{s.questions.length}{' '}
                      checked · {s.correctCount} correct
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSession(s);
                        setVisibleQuestionIds(null);
                      }}
                      className={`min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${emerald.button}`}
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Continue</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${s.title}`}
                      onClick={() => setSavedSessions(deleteSavedPracticeSession(s.id))}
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
