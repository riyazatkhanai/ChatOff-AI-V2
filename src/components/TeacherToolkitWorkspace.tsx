import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookmarkCheck,
  Check,
  Copy,
  Download,
  Edit3,
  Eye,
  FolderOpen,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Trash2,
  WifiOff,
} from 'lucide-react';
import {
  getTeacherToolkitModuleById,
  TEACHER_TOOLKIT_META,
} from '../data/teacherToolkit';
import { localDb } from '../services/localDb';
import { teacherToolkitClient } from '../services/teacherToolkitClient';
import {
  buildToolkitSuggestedMetadata,
  createDefaultInputs,
  validateAndBuildToolkitPrompt,
} from '../services/teacherToolkitPrompts';
import type {
  AcademicPlannerInputs,
  AssessmentEvaluationInputs,
  LessonPlanInputs,
  QuestionPaperInputs,
  TeacherToolkitInputsMap,
  TeacherToolkitModuleId,
  TeacherToolkitSavedItem,
  TeachingAssistantInputs,
  WorksheetInputs,
} from '../types/chat';
import type { EducationalDocumentMeta } from '../services/structuredDocument';
import { DocumentExportSheet, type DocumentExportTarget } from './DocumentExportSheet';
import { MarkdownContent } from './MarkdownContent';
import { TeacherToolkitIcon } from './TeacherToolkitIcon';

export interface ToolkitFormRenderProps<T extends TeacherToolkitModuleId> {
  inputs: TeacherToolkitInputsMap[T];
  onChange: (next: TeacherToolkitInputsMap[T]) => void;
  fieldErrors: Record<string, string>;
  disabled: boolean;
}

interface TeacherToolkitWorkspaceProps<T extends TeacherToolkitModuleId> {
  moduleId: T;
  actionLabel: string;
  savedItemLabel: string;
  isOnline: boolean;
  onBackToToolkit: () => void;
  renderForm: (props: ToolkitFormRenderProps<T>) => ReactNode;
}

function formatSavedTimestamp(ts: number): string {
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function TeacherToolkitWorkspace<T extends TeacherToolkitModuleId>({
  moduleId,
  actionLabel,
  savedItemLabel,
  isOnline,
  onBackToToolkit,
  renderForm,
}: TeacherToolkitWorkspaceProps<T>) {
  const moduleDef = getTeacherToolkitModuleById(moduleId);

  const [inputs, setInputs] = useState<TeacherToolkitInputsMap[T]>(() =>
    createDefaultInputs(moduleId)
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const [documentTitle, setDocumentTitle] = useState<string>('');
  const [documentSubtitle, setDocumentSubtitle] = useState<string>('');
  const [content, setContent] = useState<string>('');
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'preview' | 'edit'>('preview');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);

  const [savedItems, setSavedItems] = useState<Array<TeacherToolkitSavedItem<T>>>([]);
  const [isLoadingSaved, setIsLoadingSaved] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);

  const [exportTarget, setExportTarget] = useState<DocumentExportTarget | null>(null);

  const refreshSavedItems = useCallback(async () => {
    try {
      const items = await localDb.listTeacherToolkitItems(moduleId);
      setSavedItems(items);
    } catch {
      // IndexedDB unavailable in non-browser contexts
      setSavedItems([]);
    } finally {
      setIsLoadingSaved(false);
    }
  }, [moduleId]);

  useEffect(() => {
    void refreshSavedItems();
    return () => {
      teacherToolkitClient.cancel();
    };
  }, [refreshSavedItems]);

  const handleInputsChange = (next: TeacherToolkitInputsMap[T]) => {
    setInputs(next);
    if (Object.keys(fieldErrors).length > 0) {
      setFieldErrors({});
    }
    if (formError) {
      setFormError(null);
    }
  };

  const runGeneration = async () => {
    setFormError(null);
    setGenerationError(null);
    setSaveNotice(null);

    const validation = validateAndBuildToolkitPrompt(moduleId, inputs);
    if (!validation.ok) {
      setFieldErrors(validation.fieldErrors ?? {});
      setFormError(validation.error);
      return;
    }

    if (!isOnline) {
      setGenerationError(
        'Please connect to the internet to generate teaching materials with CHATOFF AI.'
      );
      return;
    }

    setFieldErrors({});
    setIsGenerating(true);
    setViewMode('preview');
    setContent('');
    setDocumentTitle(validation.value.suggestedTitle);
    setDocumentSubtitle(validation.value.suggestedSubtitle);

    try {
      const result = await teacherToolkitClient.generateStream(
        moduleId,
        validation.value.inputs as TeacherToolkitInputsMap[T],
        (partialText) => {
          setContent(partialText);
        }
      );

      if (result.text) {
        setContent(result.text);
      }
      if (result.interrupted && !result.text) {
        setGenerationError('Generation was stopped before any output was produced.');
      }
    } catch (err) {
      setGenerationError(
        err instanceof Error
          ? err.message
          : 'Could not generate content right now. Please try again.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleStop = () => {
    teacherToolkitClient.cancel();
  };

  const handleReset = () => {
    teacherToolkitClient.cancel();
    setInputs(createDefaultInputs(moduleId));
    setFieldErrors({});
    setFormError(null);
    setGenerationError(null);
    setContent('');
    setDocumentTitle('');
    setDocumentSubtitle('');
    setActiveSavedId(null);
    setViewMode('preview');
    setSaveNotice(null);
  };

  const handleSave = async () => {
    const trimmedContent = content.trim();
    if (!trimmedContent || isSaving) return;

    setIsSaving(true);
    setSaveNotice(null);
    try {
      const fallbackMeta = buildToolkitSuggestedMetadata(moduleId, inputs);
      const saved = await localDb.saveTeacherToolkitItem({
        id: activeSavedId,
        moduleId,
        title: documentTitle.trim() || fallbackMeta.title,
        subtitle: documentSubtitle.trim() || fallbackMeta.subtitle,
        inputs,
        content: trimmedContent,
      });
      setActiveSavedId(saved.id);
      setDocumentTitle(saved.title);
      setDocumentSubtitle(saved.subtitle);
      await refreshSavedItems();
      setSaveNotice(activeSavedId ? 'Saved changes updated.' : 'Saved to Teacher Toolkit.');
      window.setTimeout(() => setSaveNotice(null), 3000);
    } catch (err) {
      setGenerationError(
        err instanceof Error ? err.message : 'Could not save this item locally.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenSaved = (item: TeacherToolkitSavedItem<T>) => {
    teacherToolkitClient.cancel();
    setInputs({ ...createDefaultInputs(moduleId), ...item.inputs });
    setDocumentTitle(item.title);
    setDocumentSubtitle(item.subtitle);
    setContent(item.content);
    setActiveSavedId(item.id);
    setFieldErrors({});
    setFormError(null);
    setGenerationError(null);
    setViewMode('preview');
    setSaveNotice(`Opened "${item.title}"`);
    window.setTimeout(() => setSaveNotice(null), 2500);
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      // Ignore
    }
  };

  const handleDeleteSaved = async (id: string) => {
    try {
      await localDb.deleteTeacherToolkitItem(id);
      if (activeSavedId === id) {
        setActiveSavedId(null);
      }
      await refreshSavedItems();
    } catch {
      // Ignore
    }
  };

  const handleCopyContent = async () => {
    if (!content.trim()) return;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const buildTemplateMetaFromInputs = (): EducationalDocumentMeta => {
    switch (moduleId) {
      case 'lesson_plan_creator': {
        const v = inputs as LessonPlanInputs;
        return {
          classGrade: v.classGrade?.trim() || undefined,
          subject: v.subject?.trim() || undefined,
          topic: v.topic?.trim() || undefined,
          duration: v.duration?.trim() || undefined,
        };
      }
      case 'worksheet_generator': {
        const v = inputs as WorksheetInputs;
        return {
          classGrade: v.classGrade?.trim() || undefined,
          subject: v.subject?.trim() || undefined,
          topic: v.topic?.trim() || undefined,
          difficulty: v.difficulty || undefined,
          questionCount: v.questionCount ? String(v.questionCount) : undefined,
          studentHeaderFields: true,
        };
      }
      case 'question_paper_generator': {
        const v = inputs as QuestionPaperInputs;
        return {
          classGrade: v.classGrade?.trim() || undefined,
          subject: v.subject?.trim() || undefined,
          topic: v.chapters?.trim() || undefined,
          duration: v.duration?.trim() || undefined,
          maxMarks: v.totalMarks ? String(v.totalMarks) : undefined,
        };
      }
      case 'teaching_assistant': {
        const v = inputs as TeachingAssistantInputs;
        return {
          classGrade: v.classGrade?.trim() || undefined,
          subject: v.subject?.trim() || undefined,
          topic: v.topicOrProblem?.trim() || undefined,
        };
      }
      case 'assessment_evaluation': {
        const v = inputs as AssessmentEvaluationInputs;
        return {
          subject: v.subjectAndTopic?.trim() || undefined,
          maxMarks: v.maxMarks ? String(v.maxMarks) : undefined,
        };
      }
      case 'academic_planner': {
        const v = inputs as AcademicPlannerInputs;
        return {
          classGrade: v.classGrade?.trim() || undefined,
          subject: v.subjects?.trim() || undefined,
          academicYear: v.academicYear?.trim() || undefined,
          termOrQuarter: v.planScope || undefined,
          duration: v.availableTeachingDays ? `${v.availableTeachingDays} Teaching Days` : undefined,
        };
      }
    }
  };

  const handleOpenExport = () => {
    if (!content.trim()) return;
    const fallbackMeta = buildToolkitSuggestedMetadata(moduleId, inputs);
    setExportTarget({
      title: documentTitle.trim() || fallbackMeta.title,
      subtitle:
        documentSubtitle.trim() || `${TEACHER_TOOLKIT_META.title} · ${moduleDef.title}`,
      markdown: content,
      documentType: moduleId,
      templateMeta: buildTemplateMetaFromInputs(),
    });
  };

  const hasContent = content.trim().length > 0;

  return (
    <div
      data-testid={`toolkit-module-screen-${moduleDef.id}`}
      className="min-h-[100dvh] flex flex-col bg-[var(--color-canvas)] text-[var(--color-text-primary)]"
    >
      {/* Top Bar with functional Back to Teacher Toolkit navigation */}
      <header className="sticky top-0 z-30 h-14 bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-border)]">
        <div className="max-w-6xl mx-auto h-full px-2 sm:px-5 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              teacherToolkitClient.cancel();
              onBackToToolkit();
            }}
            data-testid="back-to-teacher-toolkit-btn"
            className="min-h-[44px] px-2.5 flex items-center gap-2 rounded-xl text-sm font-semibold text-[var(--color-primary)] hover:bg-[var(--color-primary-container)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-[18px] h-[18px] shrink-0" />
            <span>Back to Teacher Toolkit</span>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <span className="hidden md:inline text-xs font-medium text-[var(--color-text-secondary)] truncate">
              {TEACHER_TOOLKIT_META.title} · {moduleDef.title}
            </span>
            {savedItems.length > 0 && (
              <span className="text-xs font-semibold tabular-nums text-[var(--color-primary)] bg-[var(--color-primary-container)] px-2.5 py-1 rounded-lg whitespace-nowrap">
                {savedItems.length} saved
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-12 pb-safe space-y-5">
        {/* Compact Module Header */}
        <section className="rounded-[20px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 sm:p-5 shadow-[0_1px_4px_rgba(15,23,42,0.04)] dark:shadow-none">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-[13px] bg-[var(--color-primary-container)] text-[var(--color-primary)] flex items-center justify-center shrink-0">
              <TeacherToolkitIcon iconKey={moduleDef.iconKey} className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[var(--color-primary)]">
                {moduleDef.categoryLabel}
              </p>
              <h1 className="mt-0.5 font-display text-xl sm:text-2xl font-bold tracking-tight text-[var(--color-text-primary)] leading-tight">
                {moduleDef.title}
              </h1>
              <p className="mt-1 reading-body-sm text-[var(--color-text-secondary)]">
                {moduleDef.description}
              </p>
            </div>
          </div>
        </section>

        {/* Offline Warning */}
        {!isOnline && (
          <div
            role="status"
            className="rounded-2xl bg-[var(--color-surface)] border border-[var(--color-error)]/45 px-4 py-3 flex items-center gap-3"
          >
            <WifiOff className="w-4 h-4 text-[var(--color-error)] shrink-0" />
            <p className="reading-body-sm text-[var(--color-error)]">
              You are offline. You can still view, edit, and export saved items, or reconnect to generate new content.
            </p>
          </div>
        )}

        {/* Main 2-Column Workspace: Left Form | Right Result Preview & Editor */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(320px,420px)_1fr] gap-5 items-start">
          {/* Input Form Card */}
          <section
            aria-label={`${moduleDef.title} inputs`}
            className="rounded-[20px] bg-[var(--color-surface)] border border-[var(--color-border)] p-5 shadow-[0_1px_4px_rgba(15,23,42,0.04)] dark:shadow-none"
          >
            <div className="flex items-center justify-between gap-2 pb-3.5 mb-4 border-b border-[var(--color-border)]">
              <h2 className="font-display text-sm font-bold text-[var(--color-text-primary)]">
                Input Parameters
              </h2>
              <button
                type="button"
                onClick={handleReset}
                disabled={isGenerating}
                data-testid="toolkit-reset-btn"
                className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] inline-flex items-center gap-1.5 disabled:opacity-45 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runGeneration();
              }}
              noValidate
              className="space-y-4"
            >
              {renderForm({
                inputs,
                onChange: handleInputsChange,
                fieldErrors,
                disabled: isGenerating,
              })}

              {formError && (
                <div
                  role="alert"
                  data-testid="toolkit-form-error"
                  className="rounded-xl bg-[#FEF2F2] dark:bg-[#2A1417] border border-[#FCA5A5] dark:border-[#7F1D1D] px-3.5 py-2.5 flex items-start gap-2 text-xs text-[#B91C1C] dark:text-[#FCA5A5]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="pt-1 flex items-center gap-2.5">
                {isGenerating ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    data-testid="toolkit-stop-btn"
                    className="w-full min-h-[46px] px-4 rounded-[14px] bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Square className="w-4 h-4 fill-current" />
                    <span>Stop Generating</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    data-testid="toolkit-generate-btn"
                    className="w-full min-h-[46px] px-4 rounded-[14px] bg-[var(--color-primary)] hover:bg-[#047857] dark:hover:bg-[#059669] text-[var(--color-on-primary)] text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-[0_2px_8px_rgba(5,150,105,0.18)] transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>{actionLabel}</span>
                  </button>
                )}
              </div>
            </form>
          </section>

          {/* Result Preview, Inline Editor, Save & Export Card */}
          <section
            aria-label={moduleDef.workspaceTitle}
            className="rounded-[20px] bg-[var(--color-surface)] border border-[var(--color-border)] p-5 shadow-[0_1px_4px_rgba(15,23,42,0.04)] dark:shadow-none min-w-0"
          >
            {/* Workspace Header + Action Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3.5 border-b border-[var(--color-border)]">
              <div className="min-w-0">
                <h2 className="font-display text-sm font-bold text-[var(--color-text-primary)]">
                  {moduleDef.workspaceTitle}
                </h2>
                {isGenerating && (
                  <p className="mt-0.5 text-xs font-medium text-[var(--color-primary)] inline-flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Generating classroom-ready output with CHATOFF AI...</span>
                  </p>
                )}
                {!isGenerating && saveNotice && (
                  <p
                    role="status"
                    data-testid="toolkit-save-notice"
                    className="mt-0.5 text-xs font-medium text-[var(--color-primary)] inline-flex items-center gap-1"
                  >
                    <BookmarkCheck className="w-3.5 h-3.5" />
                    <span>{saveNotice}</span>
                  </p>
                )}
              </div>

              {/* Action Controls */}
              {hasContent && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setViewMode(viewMode === 'preview' ? 'edit' : 'preview')}
                    disabled={isGenerating}
                    data-testid="toolkit-toggle-edit-btn"
                    className="min-h-[38px] px-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-canvas)] hover:bg-[var(--color-surface-variant)] text-xs font-semibold text-[var(--color-text-primary)] inline-flex items-center gap-1.5 disabled:opacity-45 transition-colors cursor-pointer"
                  >
                    {viewMode === 'edit' ? (
                      <>
                        <Eye className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                        <span>Preview</span>
                      </>
                    ) : (
                      <>
                        <Edit3 className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                        <span>Edit</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void runGeneration()}
                    disabled={isGenerating || !isOnline}
                    data-testid="toolkit-regenerate-btn"
                    className="min-h-[38px] px-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-canvas)] hover:bg-[var(--color-surface-variant)] text-xs font-semibold text-[var(--color-text-primary)] inline-flex items-center gap-1.5 disabled:opacity-45 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                    <span>Regenerate</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyContent()}
                    disabled={isGenerating}
                    data-testid="toolkit-copy-btn"
                    className="min-h-[38px] px-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-canvas)] hover:bg-[var(--color-surface-variant)] text-xs font-semibold text-[var(--color-text-primary)] inline-flex items-center gap-1.5 disabled:opacity-45 transition-colors cursor-pointer"
                  >
                    {copiedNotice ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleSave()}
                    disabled={isGenerating || isSaving}
                    data-testid="toolkit-save-btn"
                    className="min-h-[38px] px-3 rounded-xl bg-[var(--color-primary-container)] hover:bg-[var(--color-surface-variant)] text-xs font-semibold text-[var(--color-primary)] inline-flex items-center gap-1.5 disabled:opacity-45 transition-colors cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{activeSavedId ? 'Update Saved' : 'Save'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenExport}
                    disabled={isGenerating}
                    data-testid="toolkit-export-btn"
                    className="min-h-[38px] px-3 rounded-xl bg-[var(--color-primary)] hover:bg-[#047857] dark:hover:bg-[#059669] text-[var(--color-on-primary)] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export PDF / Word</span>
                  </button>
                </div>
              )}
            </div>

            {/* Generation Error Banner */}
            {generationError && (
              <div
                role="alert"
                data-testid="toolkit-generation-error"
                className="mt-4 rounded-xl bg-[#FEF2F2] dark:bg-[#2A1417] border border-[#FCA5A5] dark:border-[#7F1D1D] px-4 py-3 flex items-start gap-2.5 text-sm text-[#B91C1C] dark:text-[#FCA5A5]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="break-words">{generationError}</span>
              </div>
            )}

            {/* Editable Title Field once content exists */}
            {hasContent && (
              <div className="mt-4">
                <label className="block">
                  <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
                    Document Title (used for saving &amp; PDF/Word export)
                  </span>
                  <input
                    type="text"
                    value={documentTitle}
                    onChange={(e) => setDocumentTitle(e.target.value)}
                    disabled={isGenerating}
                    maxLength={120}
                    data-testid="toolkit-doc-title-input"
                    className="w-full h-10 rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3.5 text-sm font-semibold text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/35 disabled:opacity-60"
                  />
                </label>
              </div>
            )}

            {/* Output Body: Loading Initial / Preview / Editor / Empty State */}
            <div className="mt-4">
              {isGenerating && !hasContent ? (
                <div
                  role="status"
                  data-testid="toolkit-loading-state"
                  className="rounded-2xl bg-[var(--color-canvas)] border border-[var(--color-border)] py-14 px-6 flex flex-col items-center justify-center text-center"
                >
                  <Loader2 className="w-8 h-8 animate-spin text-[var(--color-primary)]" />
                  <p className="mt-3 font-display text-base font-semibold text-[var(--color-text-primary)]">
                    Preparing your {savedItemLabel.toLowerCase()}...
                  </p>
                  <p className="mt-1 reading-body-sm text-[var(--color-text-secondary)] max-w-md">
                    CHATOFF AI is structuring classroom-ready content from your parameters.
                  </p>
                </div>
              ) : hasContent ? (
                viewMode === 'edit' ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs text-[var(--color-text-secondary)]">
                      <span>Editing Markdown content directly — switch to Preview to review formatting.</span>
                      <span className="tabular-nums">{content.length} chars</span>
                    </div>
                    <textarea
                      value={content}
                      onChange={(e) => setContent(e.target.value)}
                      rows={20}
                      data-testid="toolkit-result-editor"
                      className="w-full min-h-[420px] rounded-2xl bg-[var(--color-canvas)] border border-[var(--color-border)] p-4 font-mono text-xs sm:text-sm leading-relaxed text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/35 resize-y"
                    />
                  </div>
                ) : (
                  <div
                    data-testid="toolkit-result-preview"
                    className="rounded-2xl bg-[var(--color-canvas)]/70 border border-[var(--color-border)] p-4 sm:p-6 overflow-x-auto"
                  >
                    <MarkdownContent text={content} isStreaming={isGenerating} />
                  </div>
                )
              ) : (
                <div className="rounded-2xl bg-[var(--color-canvas)]/60 border border-dashed border-[var(--color-border)] px-5 py-10 text-center">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--color-primary-container)] text-[var(--color-primary)] flex items-center justify-center">
                    <TeacherToolkitIcon iconKey={moduleDef.iconKey} className="w-6 h-6" />
                  </div>
                  <h3 className="mt-3.5 font-display text-base font-bold text-[var(--color-text-primary)]">
                    {moduleDef.emptyStateHeadline}
                  </h3>
                  <p className="mt-1.5 reading-body-sm text-[var(--color-text-secondary)] max-w-md mx-auto">
                    {moduleDef.emptyStateDetail}
                  </p>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Saved Items Section (Save & Reopen Functionality) */}
        <section
          aria-label={`Saved ${savedItemLabel}s`}
          data-testid="toolkit-saved-section"
          className="rounded-[20px] bg-[var(--color-surface)] border border-[var(--color-border)] p-5 shadow-[0_1px_4px_rgba(15,23,42,0.03)] dark:shadow-none"
        >
          <div className="flex items-center justify-between gap-3 mb-3.5">
            <div>
              <h2 className="font-display text-sm font-bold text-[var(--color-text-primary)]">
                Saved {savedItemLabel}s
              </h2>
              <p className="text-xs text-[var(--color-text-secondary)]">
                Reopen saved items anytime to continue editing or export to PDF / Word.
              </p>
            </div>
            <span className="text-xs font-semibold tabular-nums text-[var(--color-text-secondary)]">
              {savedItems.length} {savedItems.length === 1 ? 'item' : 'items'}
            </span>
          </div>

          {isLoadingSaved ? (
            <p className="text-xs text-[var(--color-text-secondary)] py-3">
              Loading saved items...
            </p>
          ) : savedItems.length === 0 ? (
            <p className="text-xs text-[var(--color-text-secondary)] py-2">
              No saved {savedItemLabel.toLowerCase()}s yet. Generate one above and click Save to keep it here.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {savedItems.map((item) => {
                const isActive = item.id === activeSavedId;
                return (
                  <div
                    key={item.id}
                    data-testid={`toolkit-saved-item-${item.id}`}
                    className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                      isActive
                        ? 'bg-[var(--color-primary-container)]/50 border-[var(--color-primary)]/60'
                        : 'bg-[var(--color-canvas)]/70 border-[var(--color-border)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <h3 className="font-display text-sm font-semibold text-[var(--color-text-primary)] line-clamp-1">
                        {item.title}
                      </h3>
                      {item.subtitle && (
                        <p className="mt-0.5 text-xs text-[var(--color-text-secondary)] line-clamp-1">
                          {item.subtitle}
                        </p>
                      )}
                      <p className="mt-1 text-[11px] text-[var(--color-text-secondary)] tabular-nums">
                        Updated {formatSavedTimestamp(item.updatedAt)}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--color-border)]/70">
                      <button
                        type="button"
                        onClick={() => handleOpenSaved(item)}
                        data-testid={`toolkit-reopen-btn-${item.id}`}
                        className="min-h-[36px] px-3 rounded-xl bg-[var(--color-primary-container)] hover:bg-[var(--color-primary)] text-[var(--color-primary)] hover:text-[var(--color-on-primary)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>Open</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDeleteSaved(item.id)}
                        aria-label={`Delete ${item.title}`}
                        data-testid={`toolkit-delete-saved-btn-${item.id}`}
                        className="min-h-[36px] min-w-[36px] rounded-xl text-[var(--color-text-secondary)] hover:text-[var(--color-error)] hover:bg-[#FEF2F2] dark:hover:bg-[#2A1417] flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onBackToToolkit}
            data-testid="back-to-teacher-toolkit-footer-btn"
            className="min-h-[44px] px-4 rounded-2xl bg-[var(--color-primary-container)] hover:bg-[var(--color-surface-variant)] text-sm font-semibold text-[var(--color-primary)] inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Back to Teacher Toolkit</span>
          </button>
        </div>
      </main>

      {/* Reused Existing DocumentExportSheet for PDF (.pdf) & Word (.docx) Export */}
      {exportTarget && (
        <DocumentExportSheet
          target={exportTarget}
          isGenerating={isGenerating}
          isOffline={!isOnline}
          onRegenerate={() => {
            void runGeneration();
          }}
          onDismiss={() => setExportTarget(null)}
        />
      )}
    </div>
  );
}
