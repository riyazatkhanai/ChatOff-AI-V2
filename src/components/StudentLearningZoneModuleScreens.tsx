import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  ChevronRight,
  Loader2,
  RotateCcw,
  Trash2,
  WifiOff,
} from 'lucide-react';
import {
  EDUCATION_BOARD_OPTIONS,
  EDUCATION_LEVEL_OPTIONS,
  getEducationBoardOption,
  getEducationLevelOption,
  LEARNING_LANGUAGE_OPTIONS,
  STUDENT_LEARNING_ZONE_META,
  validateStudyNotesForm,
  type EducationBoardId,
  type EducationLevelId,
  type QuizTestFormState,
  type StudentAccentTone,
  type StudyNotesFormState,
  type StudyNotesValidationResult,
  type ValidatedQuizTestConfig,
  type ValidatedStudyNotesConfig,
} from '../data/studentLearningZone';
import {
  deleteSavedStudyNote,
  listSavedStudyNotes,
  saveStudentStudyNote,
  type SavedStudentStudyNote,
} from '../services/studentNotesStorage';
import {
  studentStudyNotesClient,
  StudyNotesRequestError,
} from '../services/studentStudyNotesClient';
import {
  buildStudyNotesSubtitle,
  buildStudyNotesTitle,
} from '../services/studentStudyNotesPrompts';
import type { LearningHistoryEntry } from '../services/studentZoneEngine';
import type { StudentLearningZoneModuleId } from '../types/chat';
import { StudentCompanionModule } from './StudentCompanionModule';
import { STUDENT_ACCENT_CLASSES, StudentLearningZoneIcon } from './StudentLearningZoneIcon';
import { StudentPracticeZoneModule } from './StudentPracticeZoneModule';
import {
  StudentLearningHistoryModule,
  StudentProgressModule,
} from './StudentProgressAndHistoryModules';
import { StudentQuizTestModule, type QuizTestModuleProps } from './StudentQuizTestModule';
import { StudyNotesReadingScreen } from './StudyNotesReadingScreen';

// =============================================================================
// Shared Form Building Blocks
// =============================================================================

function StudentModuleTopBar({
  title,
  iconKey,
  accentTone,
  onBack,
  onReset,
}: {
  title: string;
  iconKey: StudentLearningZoneModuleId;
  accentTone: StudentAccentTone;
  onBack: () => void;
  onReset?: () => void;
}) {
  const accent = STUDENT_ACCENT_CLASSES[accentTone];
  return (
    <header className="sticky top-0 z-30 h-14 bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-border)]">
      <div className="max-w-5xl mx-auto h-full px-2 sm:px-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            data-testid="back-to-student-zone-btn"
            aria-label="Back to Student Learning Zone"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0 flex items-center gap-2.5">
            <div
              className={`w-8 h-8 rounded-[10px] ${accent.iconBox} flex items-center justify-center shrink-0`}
            >
              <StudentLearningZoneIcon iconKey={iconKey} className="w-[18px] h-[18px]" />
            </div>
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-[var(--color-text-primary)] truncate">
              {title}
            </span>
          </div>
        </div>

        {onReset && (
          <button
            type="button"
            onClick={onReset}
            data-testid="student-form-reset-btn"
            aria-label="Reset form"
            className="min-h-[44px] px-3 flex items-center gap-1.5 rounded-xl text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer shrink-0"
          >
            <RotateCcw className="w-4 h-4" />
            <span className="hidden sm:inline whitespace-nowrap">Reset</span>
          </button>
        )}
      </div>
    </header>
  );
}

function FormCardSection({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 sm:p-5">
      <h2 className="font-display reading-title font-bold text-[var(--color-text-primary)]">
        {title}
      </h2>
      <p className="mt-1 text-xs sm:text-sm text-[var(--color-text-secondary)] leading-[1.45]">
        {subtitle}
      </p>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

function InlineFieldError({ message, testId }: { message: string | null; testId?: string }) {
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

function AcademicContextFields({
  idPrefix,
  educationLevel,
  customEducationLevel,
  customEducationLevelError,
  educationBoard,
  customEducationBoard,
  customEducationBoardError,
  onEducationLevelChange,
  onCustomEducationLevelChange,
  onEducationBoardChange,
  onCustomEducationBoardChange,
}: {
  idPrefix: string;
  educationLevel: EducationLevelId;
  customEducationLevel: string;
  customEducationLevelError: string | null;
  educationBoard: EducationBoardId;
  customEducationBoard: string;
  customEducationBoardError: string | null;
  onEducationLevelChange: (value: EducationLevelId) => void;
  onCustomEducationLevelChange: (value: string) => void;
  onEducationBoardChange: (value: EducationBoardId) => void;
  onCustomEducationBoardChange: (value: string) => void;
}) {
  const levelOpt = getEducationLevelOption(educationLevel);
  const boardOpt = getEducationBoardOption(educationBoard);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {/* Education Level / Class */}
      <div className="min-w-0">
        <label
          htmlFor={`${idPrefix}-education-level`}
          className="block text-sm font-semibold text-[var(--color-text-primary)] mb-1.5"
        >
          Education Level / Class
        </label>
        <select
          id={`${idPrefix}-education-level`}
          data-testid={`${idPrefix}-education-level-select`}
          value={educationLevel}
          onChange={(e) => onEducationLevelChange(e.target.value as EducationLevelId)}
          className="w-full min-h-[46px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3.5 py-2.5 text-sm font-medium text-[var(--color-text-primary)] focus:outline-none focus:border-[var(--color-focus-ring)]"
        >
          {EDUCATION_LEVEL_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>

        {levelOpt.requiresCustomInput && (
          <div className="mt-2.5">
            <label
              htmlFor={`${idPrefix}-custom-education-level`}
              className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1"
            >
              Custom Class / Education Level *
            </label>
            <input
              id={`${idPrefix}-custom-education-level`}
              data-testid={`${idPrefix}-custom-education-level-input`}
              type="text"
              value={customEducationLevel}
              onChange={(e) => onCustomEducationLevelChange(e.target.value)}
              placeholder="e.g., B.Sc. Semester 2, Foundation Year"
              aria-invalid={Boolean(customEducationLevelError)}
              className={`w-full min-h-[44px] rounded-xl bg-[var(--color-canvas)] border px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)]/70 ${
                customEducationLevelError
                  ? 'border-[var(--color-error)]'
                  : 'border-[var(--color-border)]'
              }`}
            />
            <InlineFieldError
              message={customEducationLevelError}
              testId={`${idPrefix}-custom-education-level-error`}
            />
          </div>
        )}
      </div>

      {/* Education Board / Curriculum */}
      <div className="min-w-0">
        <label
          htmlFor={`${idPrefix}-education-board`}
          className="block text-sm font-semibold text-[var(--color-text-primary)] mb-1.5"
        >
          Education Board / Curriculum
        </label>
        <select
          id={`${idPrefix}-education-board`}
          data-testid={`${idPrefix}-education-board-select`}
          value={educationBoard}
          onChange={(e) => onEducationBoardChange(e.target.value as EducationBoardId)}
          className="w-full min-h-[46px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3.5 py-2.5 text-sm font-medium text-[var(--color-text-primary)] focus:outline-none focus:border-[var(--color-focus-ring)]"
        >
          {EDUCATION_BOARD_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>

        {boardOpt.supportsCustomInput && (
          <div className="mt-2.5">
            <label
              htmlFor={`${idPrefix}-custom-education-board`}
              className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1"
            >
              {boardOpt.requiresCustomInput
                ? 'Custom Board / Curriculum *'
                : 'Specify Board Name (Optional)'}
            </label>
            <input
              id={`${idPrefix}-custom-education-board`}
              data-testid={`${idPrefix}-custom-education-board-input`}
              type="text"
              value={customEducationBoard}
              onChange={(e) => onCustomEducationBoardChange(e.target.value)}
              placeholder={
                educationBoard === 'OTHER_STATE_BOARD'
                  ? 'e.g., Karnataka SSLC, Tamil Nadu State Board'
                  : educationBoard === 'OTHER_NATIONAL_INTERNATIONAL'
                    ? 'e.g., Cambridge IGCSE, IB MYP, NIOS'
                    : 'e.g., Autonomous University Syllabus'
              }
              aria-invalid={Boolean(customEducationBoardError)}
              className={`w-full min-h-[44px] rounded-xl bg-[var(--color-canvas)] border px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)]/70 ${
                customEducationBoardError
                  ? 'border-[var(--color-error)]'
                  : 'border-[var(--color-border)]'
              }`}
            />
            <InlineFieldError
              message={customEducationBoardError}
              testId={`${idPrefix}-custom-education-board-error`}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function SubjectAndTopicFields({
  idPrefix,
  accentTone,
  subject,
  subjectError,
  topic,
  topicError,
  onSubjectChange,
  onTopicChange,
}: {
  idPrefix: string;
  accentTone: StudentAccentTone;
  subject: string;
  subjectError: string | null;
  topic: string;
  topicError: string | null;
  onSubjectChange: (value: string) => void;
  onTopicChange: (value: string) => void;
}) {
  const accent = STUDENT_ACCENT_CLASSES[accentTone];

  return (
    <div className="space-y-4">
      <div>
        <label
          htmlFor={`${idPrefix}-subject`}
          className="block text-sm font-semibold text-[var(--color-text-primary)] mb-1.5"
        >
          Subject *
        </label>
        <input
          id={`${idPrefix}-subject`}
          data-testid={`${idPrefix}-subject-input`}
          type="text"
          value={subject}
          onChange={(e) => onSubjectChange(e.target.value)}
          placeholder="e.g., Science, Mathematics, English, Physics, History"
          aria-invalid={Boolean(subjectError)}
          className={`w-full min-h-[46px] rounded-xl bg-[var(--color-canvas)] border px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)]/70 ${
            subjectError ? 'border-[var(--color-error)]' : 'border-[var(--color-border)]'
          }`}
        />
        <InlineFieldError message={subjectError} testId={`${idPrefix}-subject-error`} />

        {/* Interactive quick subject suggestion buttons */}
        <div
          role="group"
          aria-label="Quick subject suggestions"
          className="mt-2.5 flex flex-wrap gap-2"
        >
          {STUDENT_LEARNING_ZONE_META.subjectExamples.slice(0, 6).map((example) => {
            const active = subject.trim().toLowerCase() === example.toLowerCase();
            return (
              <button
                key={example}
                type="button"
                aria-pressed={active}
                onClick={() => onSubjectChange(example)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? accent.chipSelected
                    : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                {example}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <label
          htmlFor={`${idPrefix}-topic`}
          className="block text-sm font-semibold text-[var(--color-text-primary)] mb-1.5"
        >
          Lesson / Topic *
        </label>
        <input
          id={`${idPrefix}-topic`}
          data-testid={`${idPrefix}-topic-input`}
          type="text"
          value={topic}
          onChange={(e) => onTopicChange(e.target.value)}
          placeholder={`Example: ${STUDENT_LEARNING_ZONE_META.topicExample}`}
          aria-invalid={Boolean(topicError)}
          className={`w-full min-h-[46px] rounded-xl bg-[var(--color-canvas)] border px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)]/70 ${
            topicError ? 'border-[var(--color-error)]' : 'border-[var(--color-border)]'
          }`}
        />
        <InlineFieldError message={topicError} testId={`${idPrefix}-topic-error`} />
      </div>
    </div>
  );
}

// =============================================================================
// 1. STUDY NOTES WEB SCREEN (PHASE 2 — REAL AI GENERATION + READING SCREEN)
// =============================================================================

export interface StudyNotesGeneratedSession {
  config: ValidatedStudyNotesConfig;
  formSnapshot: StudyNotesFormState;
  markdown: string;
  model: string;
  savedNoteId: string | null;
}

export interface StudyNotesWebScreenProps {
  form: StudyNotesFormState;
  submittedConfig: ValidatedStudyNotesConfig | null;
  isOnline?: boolean;
  generatedSession?: StudyNotesGeneratedSession | null;
  onChangeForm: (next: StudyNotesFormState) => void;
  onSubmittedConfigChange: (config: ValidatedStudyNotesConfig | null) => void;
  onGeneratedSessionChange?: (session: StudyNotesGeneratedSession | null) => void;
  onResetForm: () => void;
  onBackToDashboard: () => void;
}

export function StudyNotesWebScreen({
  form,
  submittedConfig,
  isOnline = true,
  generatedSession = null,
  onChangeForm,
  onSubmittedConfigChange,
  onGeneratedSessionChange,
  onResetForm,
  onBackToDashboard,
}: StudyNotesWebScreenProps) {
  const [showErrors, setShowErrors] = useState(false);
  const [validation, setValidation] = useState<StudyNotesValidationResult>(() =>
    validateStudyNotesForm(form)
  );
  const [viewMode, setViewMode] = useState<'setup' | 'reading'>(() =>
    generatedSession && generatedSession.markdown.trim().length > 0 ? 'reading' : 'setup'
  );
  const [activeConfig, setActiveConfig] = useState<ValidatedStudyNotesConfig | null>(
    () => generatedSession?.config ?? submittedConfig
  );
  const [activeFormSnapshot, setActiveFormSnapshot] = useState<StudyNotesFormState>(
    () => generatedSession?.formSnapshot ?? form
  );
  const [markdown, setMarkdown] = useState<string>(() => generatedSession?.markdown ?? '');
  const [resolvedModel, setResolvedModel] = useState<string>(
    () => generatedSession?.model ?? 'chatoff-ai'
  );
  const [savedNoteId, setSavedNoteId] = useState<string | null>(
    () => generatedSession?.savedNoteId ?? null
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [wasStopped, setWasStopped] = useState(false);
  const [savedNotes, setSavedNotes] = useState<SavedStudentStudyNote[]>(() =>
    listSavedStudyNotes()
  );

  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);
  const emerald = STUDENT_ACCENT_CLASSES.emerald;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      studentStudyNotesClient.cancel();
      inFlightRef.current = false;
    };
  }, []);

  const syncSessionUp = (next: StudyNotesGeneratedSession | null) => {
    onGeneratedSessionChange?.(next);
  };

  const updateForm = (patch: Partial<StudyNotesFormState>) => {
    const next = { ...form, ...patch };
    onChangeForm(next);
    if (showErrors) {
      setValidation(validateStudyNotesForm(next));
    }
  };

  const startGeneration = async (
    formSnapshot: StudyNotesFormState,
    config: ValidatedStudyNotesConfig
  ) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;

    setActiveConfig(config);
    setActiveFormSnapshot(formSnapshot);
    onSubmittedConfigChange(config);
    setViewMode('reading');
    setIsGenerating(true);
    setErrorMessage(null);
    setWasStopped(false);
    setMarkdown('');
    setSavedNoteId(null);

    let streamedText = '';
    let streamedModel = 'chatoff-ai';

    try {
      const result = await studentStudyNotesClient.generateStream(
        {
          educationLevel: formSnapshot.educationLevel,
          customEducationLevel: formSnapshot.customEducationLevel,
          educationBoard: formSnapshot.educationBoard,
          customEducationBoard: formSnapshot.customEducationBoard,
          subject: formSnapshot.subject,
          topic: formSnapshot.topic,
          language: formSnapshot.language,
        },
        {
          onDelta: (_delta, accumulated) => {
            streamedText = accumulated;
            if (mountedRef.current) {
              setMarkdown(accumulated);
            }
          },
          onModel: (model) => {
            streamedModel = model;
            if (mountedRef.current) {
              setResolvedModel(model);
            }
          },
        }
      );

      if (!mountedRef.current) return;

      const finalText = result.text || streamedText;
      const finalModel = result.model || streamedModel;
      setMarkdown(finalText);
      setResolvedModel(finalModel);

      if (result.aborted) {
        setWasStopped(true);
      }

      if (finalText.trim().length > 0) {
        syncSessionUp({
          config,
          formSnapshot,
          markdown: finalText,
          model: finalModel,
          savedNoteId: null,
        });
      }
    } catch (err) {
      if (!mountedRef.current) return;
      const message =
        err instanceof StudyNotesRequestError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'CHATOFF AI could not generate your Study Notes right now. Please try again.';
      setErrorMessage(message);
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setIsGenerating(false);
      }
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (inFlightRef.current || isGenerating) return;

    const res = validateStudyNotesForm(form);
    setValidation(res);
    setShowErrors(!res.isValid);
    if (!res.isValid || !res.validatedConfig) {
      return;
    }

    void startGeneration({ ...form }, res.validatedConfig);
  };

  const handleStopGeneration = () => {
    studentStudyNotesClient.cancel();
    inFlightRef.current = false;
    setIsGenerating(false);
    setWasStopped(true);
  };

  const handleRegenerate = () => {
    if (inFlightRef.current || isGenerating || !activeConfig) return;
    void startGeneration(activeFormSnapshot, activeConfig);
  };

  const handleSaveCurrentNote = () => {
    if (!activeConfig || !markdown.trim()) return;
    const saved = saveStudentStudyNote({
      id: savedNoteId ?? undefined,
      title: buildStudyNotesTitle(activeConfig),
      subtitle: buildStudyNotesSubtitle(activeConfig),
      config: activeConfig,
      formSnapshot: activeFormSnapshot,
      markdown,
      model: resolvedModel,
    });
    if (saved) {
      setSavedNoteId(saved.id);
      setSavedNotes(listSavedStudyNotes());
      syncSessionUp({
        config: activeConfig,
        formSnapshot: activeFormSnapshot,
        markdown,
        model: resolvedModel,
        savedNoteId: saved.id,
      });
    }
  };

  const handleOpenSavedNote = (note: SavedStudentStudyNote) => {
    studentStudyNotesClient.cancel();
    inFlightRef.current = false;
    setIsGenerating(false);
    setErrorMessage(null);
    setWasStopped(false);
    setActiveConfig(note.config);
    setActiveFormSnapshot(note.formSnapshot);
    onChangeForm(note.formSnapshot);
    onSubmittedConfigChange(note.config);
    setMarkdown(note.markdown);
    setResolvedModel(note.model);
    setSavedNoteId(note.id);
    setViewMode('reading');
    syncSessionUp({
      config: note.config,
      formSnapshot: note.formSnapshot,
      markdown: note.markdown,
      model: note.model,
      savedNoteId: note.id,
    });
  };

  const handleDeleteSavedNote = (id: string) => {
    const next = deleteSavedStudyNote(id);
    setSavedNotes(next);
    if (savedNoteId === id) {
      setSavedNoteId(null);
    }
  };

  const handleReset = () => {
    studentStudyNotesClient.cancel();
    inFlightRef.current = false;
    setIsGenerating(false);
    setShowErrors(false);
    setErrorMessage(null);
    setWasStopped(false);
    setMarkdown('');
    setActiveConfig(null);
    setSavedNoteId(null);
    setViewMode('setup');
    syncSessionUp(null);
    onResetForm();
  };

  const handleBackToSetup = () => {
    if (isGenerating) {
      handleStopGeneration();
    }
    setViewMode('setup');
  };

  const handleBackToDashboardSafe = () => {
    if (isGenerating) {
      handleStopGeneration();
    }
    onBackToDashboard();
  };

  if (viewMode === 'reading' && activeConfig) {
    return (
      <StudyNotesReadingScreen
        config={activeConfig}
        markdown={markdown}
        isGenerating={isGenerating}
        isOnline={isOnline}
        errorMessage={errorMessage}
        wasStopped={wasStopped}
        isSaved={Boolean(savedNoteId)}
        onStopGeneration={handleStopGeneration}
        onRegenerate={handleRegenerate}
        onRetry={handleRegenerate}
        onSaveNotes={handleSaveCurrentNote}
        onBackToSetup={handleBackToSetup}
        onResetAndSetup={handleReset}
        onBackToDashboard={handleBackToDashboardSafe}
      />
    );
  }

  return (
    <div
      data-testid="student-module-screen-study_notes"
      className="min-h-[100dvh] flex flex-col bg-[var(--color-canvas)] text-[var(--color-text-primary)]"
    >
      <StudentModuleTopBar
        title="Study Notes"
        iconKey="study_notes"
        accentTone="emerald"
        onBack={handleBackToDashboardSafe}
        onReset={handleReset}
      />

      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 pb-safe">
        <div>
          <p className={`text-xs font-semibold ${emerald.text}`}>01 · Primary Module</p>
          <h1 className="mt-1 font-display text-2xl sm:text-[28px] font-bold tracking-tight text-[var(--color-text-primary)] text-balance">
            Study Notes Setup
          </h1>
          <p className="mt-1.5 reading-body-sm text-[var(--color-text-secondary)]">
            Enter your class, curriculum board, subject, lesson, and study language to generate
            teacher-depth study notes, board-style practice exercises, and step-by-step solutions.
          </p>
        </div>

        {/* Offline Notice */}
        {!isOnline && (
          <div
            role="status"
            className="mt-4 rounded-2xl bg-[var(--color-surface)] border border-[var(--color-error)]/40 px-4 py-3 flex items-center gap-3"
          >
            <WifiOff className="w-4 h-4 text-[var(--color-error)] shrink-0" />
            <p className="reading-body-sm text-[var(--color-error)]">
              You are offline. Reconnect to generate new Study Notes, or open any saved notes below.
            </p>
          </div>
        )}

        {/* Resume Current Session Banner (if student came back to tweak inputs) */}
        {activeConfig && markdown.trim().length > 0 && (
          <section
            data-testid="study-notes-resume-banner"
            className="mt-4 rounded-2xl bg-[var(--color-primary-container)]/75 border border-[var(--color-primary)]/35 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--color-primary)]">
                Generated Notes Ready
              </p>
              <p className="mt-0.5 text-sm font-bold text-[var(--color-text-primary)] truncate">
                {buildStudyNotesTitle(activeConfig)}
              </p>
              <p className="text-xs text-[var(--color-text-secondary)] truncate">
                {buildStudyNotesSubtitle(activeConfig)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setViewMode('reading')}
              data-testid="study-notes-resume-btn"
              className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors ${emerald.button}`}
            >
              <BookOpen className="w-4 h-4" />
              <span>View Generated Notes</span>
            </button>
          </section>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
          <FormCardSection
            title="Academic Context"
            subtitle="Choose your class or degree level and curriculum board so notes match your syllabus depth."
          >
            <AcademicContextFields
              idPrefix="study-notes"
              educationLevel={form.educationLevel}
              customEducationLevel={form.customEducationLevel}
              customEducationLevelError={showErrors ? validation.customEducationLevelError : null}
              educationBoard={form.educationBoard}
              customEducationBoard={form.customEducationBoard}
              customEducationBoardError={showErrors ? validation.customEducationBoardError : null}
              onEducationLevelChange={(nextLevel) => {
                const levelOpt = getEducationLevelOption(nextLevel);
                updateForm({
                  educationLevel: nextLevel,
                  customEducationLevel: levelOpt.requiresCustomInput
                    ? form.customEducationLevel
                    : '',
                });
              }}
              onCustomEducationLevelChange={(val) => updateForm({ customEducationLevel: val })}
              onEducationBoardChange={(nextBoard) => {
                const boardOpt = getEducationBoardOption(nextBoard);
                updateForm({
                  educationBoard: nextBoard,
                  customEducationBoard: boardOpt.supportsCustomInput
                    ? form.customEducationBoard
                    : '',
                });
              }}
              onCustomEducationBoardChange={(val) => updateForm({ customEducationBoard: val })}
            />
          </FormCardSection>

          <FormCardSection
            title="Subject & Lesson"
            subtitle="Enter the subject and exact chapter or topic you want to learn."
          >
            <SubjectAndTopicFields
              idPrefix="study-notes"
              accentTone="emerald"
              subject={form.subject}
              subjectError={showErrors ? validation.subjectError : null}
              topic={form.topic}
              topicError={showErrors ? validation.topicError : null}
              onSubjectChange={(val) => updateForm({ subject: val })}
              onTopicChange={(val) => updateForm({ topic: val })}
            />
          </FormCardSection>

          <FormCardSection
            title="Learning Language (Optional)"
            subtitle="Select the language for explanations, definitions, practice exercises, and solutions."
          >
            <div>
              <span className="block text-sm font-semibold text-[var(--color-text-primary)] mb-2">
                Preferred Language
              </span>
              <div role="group" aria-label="Preferred Language" className="flex flex-wrap gap-2">
                {LEARNING_LANGUAGE_OPTIONS.map((lang) => {
                  const active = form.language === lang.id;
                  return (
                    <button
                      key={lang.id}
                      type="button"
                      data-testid={`study-notes-lang-${lang.id}`}
                      aria-pressed={active}
                      onClick={() => updateForm({ language: lang.id })}
                      className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? emerald.chipSelected
                          : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                      }`}
                    >
                      {lang.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </FormCardSection>

          <div className="pt-1 flex flex-col sm:flex-row gap-3">
            <button
              type="submit"
              disabled={isGenerating}
              data-testid="study-notes-generate-btn"
              className={`w-full sm:flex-1 min-h-[50px] px-6 py-3 rounded-2xl font-display text-base font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer ${emerald.button}`}
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Preparing Study Notes...</span>
                </>
              ) : (
                <span>Generate Study Notes</span>
              )}
            </button>
            <button
              type="button"
              onClick={handleBackToDashboardSafe}
              data-testid="back-to-student-zone-footer-btn"
              className="min-h-[50px] px-5 py-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] text-sm font-semibold text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer whitespace-nowrap"
            >
              Back to Student Learning Zone
            </button>
          </div>
        </form>

        {/* Saved Study Notes Library (Reopen or Delete Saved Notes) */}
        {savedNotes.length > 0 && (
          <section
            aria-label="Saved Study Notes"
            data-testid="study-notes-saved-list"
            className="mt-7 rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 sm:p-5"
          >
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <h2 className="font-display reading-title font-bold text-[var(--color-text-primary)]">
                  Saved Study Notes
                </h2>
                <p className="mt-0.5 text-xs sm:text-sm text-[var(--color-text-secondary)]">
                  Reopen previously generated notes anytime on this device.
                </p>
              </div>
              <span className="text-xs font-semibold tabular-nums text-[var(--color-primary)]">
                {savedNotes.length} saved
              </span>
            </div>

            <div className="mt-3.5 divide-y divide-[var(--color-border)]/70">
              {savedNotes.map((note) => (
                <div
                  key={note.id}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => handleOpenSavedNote(note)}
                    className="min-w-0 flex-1 text-left group cursor-pointer rounded-xl py-1"
                  >
                    <p className="text-sm font-semibold text-[var(--color-text-primary)] group-hover:text-[var(--color-primary)] transition-colors truncate">
                      {note.title}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--color-text-secondary)] truncate">
                      {note.subtitle}
                    </p>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenSavedNote(note)}
                      aria-label={`Open ${note.title}`}
                      className="min-h-[40px] px-3 rounded-xl bg-[var(--color-primary-container)] text-[var(--color-primary)] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Open</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSavedNote(note.id)}
                      aria-label={`Delete ${note.title}`}
                      className="min-h-[40px] min-w-[40px] rounded-xl text-[var(--color-text-secondary)] hover:text-[var(--color-error)] hover:bg-[var(--color-surface-variant)] flex items-center justify-center transition-colors cursor-pointer"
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

// =============================================================================
// 2. QUIZ & TEST WEB SCREEN (REAL INTERACTIVE EXAMINATION ENGINE)
// =============================================================================

export type QuizTestWebScreenProps = QuizTestModuleProps;

export function QuizTestWebScreen(props: QuizTestWebScreenProps) {
  return <StudentQuizTestModule {...props} />;
}

// =============================================================================
// 3. UNIFIED MODULE ROUTER (ALL 6 REAL FUNCTIONAL MODULES)
// =============================================================================

export interface StudentZoneReopenTarget {
  kind: LearningHistoryEntry['kind'];
  id: string;
}

export interface StudentLearningZoneModuleScreenProps {
  moduleId: StudentLearningZoneModuleId;
  isOnline?: boolean;
  studyNotesForm: StudyNotesFormState;
  submittedStudyNotesConfig: ValidatedStudyNotesConfig | null;
  studyNotesSession?: StudyNotesGeneratedSession | null;
  onChangeStudyNotesForm: (next: StudyNotesFormState) => void;
  onSubmittedStudyNotesConfigChange: (config: ValidatedStudyNotesConfig | null) => void;
  onStudyNotesSessionChange?: (session: StudyNotesGeneratedSession | null) => void;
  onResetStudyNotesForm: () => void;
  quizTestForm: QuizTestFormState;
  submittedQuizTestConfig: ValidatedQuizTestConfig | null;
  onChangeQuizTestForm: (next: QuizTestFormState) => void;
  onSubmittedQuizTestConfigChange: (config: ValidatedQuizTestConfig | null) => void;
  onResetQuizTestForm: () => void;
  reopenTarget?: StudentZoneReopenTarget | null;
  onReopenHistoryItem?: (entry: LearningHistoryEntry) => void;
  onBackToDashboard: () => void;
  onSelectModule: (moduleId: StudentLearningZoneModuleId) => void;
}

export function StudentLearningZoneModuleScreen(props: StudentLearningZoneModuleScreenProps) {
  const isOnline = props.isOnline ?? true;

  if (props.moduleId === 'study_notes') {
    return (
      <StudyNotesWebScreen
        form={props.studyNotesForm}
        submittedConfig={props.submittedStudyNotesConfig}
        isOnline={isOnline}
        generatedSession={props.studyNotesSession ?? null}
        onChangeForm={props.onChangeStudyNotesForm}
        onSubmittedConfigChange={props.onSubmittedStudyNotesConfigChange}
        onGeneratedSessionChange={props.onStudyNotesSessionChange}
        onResetForm={props.onResetStudyNotesForm}
        onBackToDashboard={props.onBackToDashboard}
      />
    );
  }

  if (props.moduleId === 'quiz_and_test') {
    return (
      <QuizTestWebScreen
        form={props.quizTestForm}
        submittedConfig={props.submittedQuizTestConfig}
        isOnline={isOnline}
        initialPaperId={
          props.reopenTarget?.kind === 'test_paper' ? props.reopenTarget.id : null
        }
        initialAttemptId={
          props.reopenTarget?.kind === 'test_result' ? props.reopenTarget.id : null
        }
        onChangeForm={props.onChangeQuizTestForm}
        onSubmittedConfigChange={props.onSubmittedQuizTestConfigChange}
        onResetForm={props.onResetQuizTestForm}
        onBackToDashboard={props.onBackToDashboard}
      />
    );
  }

  if (props.moduleId === 'practice_zone') {
    return (
      <StudentPracticeZoneModule
        isOnline={isOnline}
        initialSessionId={
          props.reopenTarget?.kind === 'practice_session' ? props.reopenTarget.id : null
        }
        onBackToDashboard={props.onBackToDashboard}
      />
    );
  }

  if (props.moduleId === 'my_progress') {
    return (
      <StudentProgressModule
        onBackToDashboard={props.onBackToDashboard}
        onSelectModule={props.onSelectModule}
      />
    );
  }

  if (props.moduleId === 'ai_study_companion') {
    return (
      <StudentCompanionModule
        isOnline={isOnline}
        initialSessionId={
          props.reopenTarget?.kind === 'companion_chat' ? props.reopenTarget.id : null
        }
        onBackToDashboard={props.onBackToDashboard}
      />
    );
  }

  return (
    <StudentLearningHistoryModule
      onBackToDashboard={props.onBackToDashboard}
      onReopenHistoryItem={(entry) => {
        if (props.onReopenHistoryItem) {
          props.onReopenHistoryItem(entry);
          return;
        }
        if (entry.kind === 'study_notes') props.onSelectModule('study_notes');
        else if (entry.kind === 'test_paper' || entry.kind === 'test_result') {
          props.onSelectModule('quiz_and_test');
        } else if (entry.kind === 'practice_session') props.onSelectModule('practice_zone');
        else if (entry.kind === 'companion_chat') props.onSelectModule('ai_study_companion');
      }}
    />
  );
}
