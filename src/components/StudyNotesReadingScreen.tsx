import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookmarkCheck,
  BookmarkPlus,
  BookOpen,
  Check,
  Copy,
  Download,
  FileDown,
  FileText,
  Loader2,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Square,
  WifiOff,
} from 'lucide-react';
import type { ValidatedStudyNotesConfig } from '../data/studentLearningZone';
import {
  buildExportedDocument,
  triggerBrowserFileDownload,
  type ExportFormat,
} from '../services/documentExporter';
import {
  buildStudyNotesSubtitle,
  buildStudyNotesTitle,
  splitStudyNotesDocument,
} from '../services/studentStudyNotesPrompts';
import { DocumentExportSheet, type DocumentExportTarget } from './DocumentExportSheet';
import { MarkdownContent } from './MarkdownContent';
import { StudentLearningZoneIcon } from './StudentLearningZoneIcon';

type ReadingTabId = 'complete' | 'notes' | 'exercises' | 'solutions';

export interface StudyNotesReadingScreenProps {
  config: ValidatedStudyNotesConfig;
  markdown: string;
  isGenerating: boolean;
  isOnline: boolean;
  errorMessage: string | null;
  wasStopped: boolean;
  isSaved: boolean;
  onStopGeneration: () => void;
  onRegenerate: () => void;
  onRetry: () => void;
  onSaveNotes: () => void;
  onBackToSetup: () => void;
  onResetAndSetup: () => void;
  onBackToDashboard: () => void;
}

export function StudyNotesReadingScreen({
  config,
  markdown,
  isGenerating,
  isOnline,
  errorMessage,
  wasStopped,
  isSaved,
  onStopGeneration,
  onRegenerate,
  onRetry,
  onSaveNotes,
  onBackToSetup,
  onResetAndSetup,
  onBackToDashboard,
}: StudyNotesReadingScreenProps) {
  const [activeTab, setActiveTab] = useState<ReadingTabId>('complete');
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [exportingFormat, setExportingFormat] = useState<ExportFormat | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportSheetTarget, setExportSheetTarget] = useState<DocumentExportTarget | null>(null);

  const isUrdu = config.language === 'URDU';
  const documentTitle = useMemo(() => buildStudyNotesTitle(config), [config]);
  const documentSubtitle = useMemo(() => buildStudyNotesSubtitle(config), [config]);
  const split = useMemo(() => splitStudyNotesDocument(markdown), [markdown]);

  const hasContent = markdown.trim().length > 0;

  const effectiveTab: ReadingTabId =
    activeTab === 'exercises' && !split.hasExercises
      ? 'complete'
      : activeTab === 'solutions' && !split.hasSolutions
        ? 'complete'
        : activeTab;

  const visibleMarkdown = useMemo(() => {
    switch (effectiveTab) {
      case 'notes':
        return split.notesMarkdown;
      case 'exercises':
        return split.exercisesMarkdown || split.fullMarkdown;
      case 'solutions':
        return split.solutionsMarkdown || split.fullMarkdown;
      case 'complete':
      default:
        return split.fullMarkdown;
    }
  }, [effectiveTab, split]);

  const buildTemplateMeta = () => ({
    classGrade: config.effectiveEducationLevel,
    subject: config.subject,
    topic: config.topic,
  });

  const handleCopy = async () => {
    if (!hasContent) return;
    try {
      await navigator.clipboard.writeText(markdown);
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 2200);
    } catch {
      // Clipboard unavailable in restricted browser context
    }
  };

  const handleSave = () => {
    if (!hasContent || isGenerating) return;
    onSaveNotes();
    setSaveFeedback('Saved to your Study Notes library on this device.');
    window.setTimeout(() => setSaveFeedback(null), 2600);
  };

  const handleDirectExport = async (format: ExportFormat) => {
    if (!hasContent || isGenerating || exportingFormat !== null) return;
    setExportingFormat(format);
    setExportError(null);
    setExportNotice(null);

    try {
      const exported = await buildExportedDocument({
        title: documentTitle,
        subtitle: documentSubtitle,
        markdownContent: markdown,
        format,
        pageSize: 'A4',
        documentType: 'general',
        templateMeta: buildTemplateMeta(),
      });
      triggerBrowserFileDownload(exported);
      setExportNotice(`Downloaded ${exported.formatLabel}: ${exported.fileName}`);
      window.setTimeout(() => setExportNotice(null), 4000);
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : `Could not export ${format === 'pdf' ? 'PDF' : 'Word'} right now. Please try again.`
      );
    } finally {
      setExportingFormat(null);
    }
  };

  const handleOpenExportSheet = () => {
    if (!hasContent || isGenerating) return;
    setExportSheetTarget({
      title: documentTitle,
      subtitle: documentSubtitle,
      markdown,
      documentType: 'general',
      templateMeta: buildTemplateMeta(),
    });
  };

  const readingTabs: Array<{ id: ReadingTabId; label: string; available: boolean }> = [
    { id: 'complete', label: 'Complete Notes', available: true },
    { id: 'notes', label: 'Study Notes', available: split.hasExercises || split.hasSolutions },
    { id: 'exercises', label: 'Practice Exercises', available: split.hasExercises },
    { id: 'solutions', label: 'Answer Key & Solutions', available: split.hasSolutions },
  ];

  return (
    <div
      data-testid="study-notes-reading-screen"
      className="min-h-[100dvh] flex flex-col bg-[var(--color-canvas)] text-[var(--color-text-primary)]"
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-30 h-14 bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-border)]">
        <div className="max-w-5xl mx-auto h-full px-2 sm:px-5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={onBackToSetup}
              data-testid="study-notes-back-to-setup-btn"
              className="min-h-[44px] px-2.5 flex items-center gap-1.5 rounded-xl text-sm font-semibold text-[var(--color-primary)] hover:bg-[var(--color-primary-container)] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <ArrowLeft className="w-[18px] h-[18px] shrink-0" />
              <span>Setup</span>
            </button>
            <span className="text-[var(--color-border)] select-none" aria-hidden="true">
              /
            </span>
            <div className="min-w-0 flex items-center gap-2">
              <div className="w-7 h-7 rounded-[9px] bg-[var(--color-primary-container)] text-[var(--color-primary)] border border-[var(--color-primary)]/20 flex items-center justify-center shrink-0">
                <StudentLearningZoneIcon iconKey="study_notes" className="w-4 h-4" />
              </div>
              <span className="font-display text-sm sm:text-base font-bold text-[var(--color-text-primary)] truncate">
                {config.topic}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isGenerating ? (
              <button
                type="button"
                onClick={onStopGeneration}
                data-testid="study-notes-stop-btn"
                className="min-h-[40px] px-3 rounded-xl border border-[var(--color-error)]/40 bg-[var(--color-surface)] text-xs font-semibold text-[var(--color-error)] hover:bg-[var(--color-surface-variant)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onBackToDashboard}
                data-testid="study-notes-top-dashboard-btn"
                className="min-h-[40px] px-3 rounded-xl text-xs font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer whitespace-nowrap"
              >
                Dashboard
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-12 pb-safe space-y-5">
        {/* Document Metadata Header Card */}
        <section
          data-testid="study-notes-metadata-card"
          className="rounded-[20px] bg-[var(--color-surface)] border border-[var(--color-primary)]/35 p-4 sm:p-5 shadow-[0_1px_4px_rgba(15,23,42,0.04)] dark:shadow-none"
        >
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--color-primary)]">
                Student Learning Zone · Study Notes
              </p>
              <h1
                dir="auto"
                className="mt-1 font-display text-xl sm:text-2xl font-bold tracking-tight text-[var(--color-text-primary)] leading-snug break-words"
              >
                {documentTitle}
              </h1>
            </div>

            {!isGenerating && hasContent && (
              <button
                type="button"
                onClick={onRegenerate}
                disabled={!isOnline}
                data-testid="study-notes-regenerate-btn"
                className="min-h-[42px] px-3.5 rounded-xl border border-[var(--color-primary)]/40 bg-[var(--color-primary-container)] text-xs sm:text-sm font-semibold text-[var(--color-primary)] hover:border-[var(--color-primary)] inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Regenerate Notes</span>
              </button>
            )}
          </div>

          {/* Academic Metadata Grid */}
          <dl className="mt-4 pt-3.5 border-t border-[var(--color-border)] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="min-w-0">
              <dt className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                Class / Level
              </dt>
              <dd className="mt-0.5 text-xs sm:text-sm font-semibold text-[var(--color-text-primary)] truncate">
                {config.effectiveEducationLevel}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                Board / Curriculum
              </dt>
              <dd className="mt-0.5 text-xs sm:text-sm font-semibold text-[var(--color-text-primary)] truncate">
                {config.effectiveEducationBoard}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                Subject
              </dt>
              <dd className="mt-0.5 text-xs sm:text-sm font-semibold text-[var(--color-text-primary)] truncate">
                {config.subject}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                Topic
              </dt>
              <dd className="mt-0.5 text-xs sm:text-sm font-semibold text-[var(--color-text-primary)] truncate">
                {config.topic}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[11px] font-medium text-[var(--color-text-secondary)]">
                Language
              </dt>
              <dd className="mt-0.5 text-xs sm:text-sm font-semibold text-[var(--color-primary)] truncate">
                {config.languageLabel}
                {isUrdu ? ' (RTL)' : ''}
              </dd>
            </div>
          </dl>
        </section>

        {/* Offline Notice */}
        {!isOnline && (
          <div
            role="status"
            className="rounded-2xl bg-[var(--color-surface)] border border-[var(--color-error)]/40 px-4 py-3 flex items-center gap-3"
          >
            <WifiOff className="w-4 h-4 text-[var(--color-error)] shrink-0" />
            <p className="reading-body-sm text-[var(--color-error)]">
              You are offline. You can read, copy, and export your generated notes, or reconnect to
              regenerate.
            </p>
          </div>
        )}

        {/* Real Working Action Toolbar (visible whenever content is ready) */}
        {hasContent && !isGenerating && (
          <section
            aria-label="Study Notes Actions"
            className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-3 sm:p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleDirectExport('pdf')}
                disabled={exportingFormat !== null}
                data-testid="study-notes-download-pdf-btn"
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[var(--color-primary)] hover:bg-[#047857] dark:hover:bg-[#059669] text-[var(--color-on-primary)] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-55 transition-colors cursor-pointer"
              >
                {exportingFormat === 'pdf' ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <FileDown className="w-4 h-4 shrink-0" />
                )}
                <span>{exportingFormat === 'pdf' ? 'Building PDF...' : 'Download PDF'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleDirectExport('docx')}
                disabled={exportingFormat !== null}
                data-testid="study-notes-download-word-btn"
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[var(--color-primary)] hover:bg-[#047857] dark:hover:bg-[#059669] text-[var(--color-on-primary)] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-55 transition-colors cursor-pointer"
              >
                {exportingFormat === 'docx' ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <Download className="w-4 h-4 shrink-0" />
                )}
                <span>{exportingFormat === 'docx' ? 'Building Word...' : 'Download Word'}</span>
              </button>

              <button
                type="button"
                onClick={handleOpenExportSheet}
                disabled={exportingFormat !== null}
                data-testid="study-notes-export-options-btn"
                className="min-h-[42px] px-3 py-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-canvas)] hover:bg-[var(--color-surface-variant)] text-xs sm:text-sm font-semibold text-[var(--color-text-primary)] inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--color-primary)] shrink-0" />
                <span>Export Options</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCopy()}
                data-testid="study-notes-copy-btn"
                className="min-h-[42px] px-3 py-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-canvas)] hover:bg-[var(--color-surface-variant)] text-xs sm:text-sm font-semibold text-[var(--color-text-primary)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedNotice ? (
                  <>
                    <Check className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
                    <span className="text-[var(--color-primary)]">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
                    <span>Copy Notes</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleSave}
                data-testid="study-notes-save-btn"
                className="min-h-[42px] px-3 py-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-canvas)] hover:bg-[var(--color-surface-variant)] text-xs sm:text-sm font-semibold text-[var(--color-text-primary)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {isSaved ? (
                  <>
                    <BookmarkCheck className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
                    <span className="text-[var(--color-primary)]">Saved</span>
                  </>
                ) : (
                  <>
                    <BookmarkPlus className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
                    <span>Save Notes</span>
                  </>
                )}
              </button>
            </div>

            {(exportNotice || saveFeedback || exportError) && (
              <div className="space-y-1.5">
                {exportNotice && (
                  <p
                    role="status"
                    data-testid="study-notes-export-notice"
                    className="text-xs font-medium text-[var(--color-primary)]"
                  >
                    {exportNotice}
                  </p>
                )}
                {saveFeedback && (
                  <p
                    role="status"
                    data-testid="study-notes-save-notice"
                    className="text-xs font-medium text-[var(--color-primary)]"
                  >
                    {saveFeedback}
                  </p>
                )}
                {exportError && (
                  <p
                    role="alert"
                    data-testid="study-notes-export-error"
                    className="text-xs font-medium text-[var(--color-error)]"
                  >
                    {exportError}
                  </p>
                )}
              </div>
            )}
          </section>
        )}

        {/* Genuine Loading State Before First Chunk Arrives (No Fake Percentage) */}
        {isGenerating && !hasContent && (
          <section
            role="status"
            aria-live="polite"
            data-testid="study-notes-loading-state"
            className="rounded-[20px] bg-[var(--color-surface)] border border-[var(--color-primary)]/35 p-6 sm:p-8 text-center space-y-4"
          >
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--color-primary-container)] text-[var(--color-primary)] border border-[var(--color-primary)]/25 flex items-center justify-center">
              <Loader2 className="w-7 h-7 animate-spin" aria-hidden="true" />
            </div>
            <div className="max-w-lg mx-auto space-y-1.5">
              <h2 className="font-display text-lg sm:text-xl font-bold text-[var(--color-text-primary)]">
                Your teacher is preparing your study notes...
              </h2>
              <p className="reading-body-sm text-[var(--color-text-secondary)]">
                Writing detailed {config.effectiveEducationLevel} ({config.effectiveEducationBoard})
                explanations, examples, board-style practice exercises, and step-by-step solutions
                for <span className="font-semibold text-[var(--color-text-primary)]">{config.topic}</span>{' '}
                in {config.languageLabel}.
              </p>
            </div>
            <div className="pt-1">
              <button
                type="button"
                onClick={onStopGeneration}
                data-testid="study-notes-cancel-loading-btn"
                className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-canvas)] hover:bg-[var(--color-surface-variant)] text-sm font-semibold text-[var(--color-text-primary)] transition-colors cursor-pointer"
              >
                Cancel Generation
              </button>
            </div>
          </section>
        )}

        {/* Live Streaming Banner While Content Streams In */}
        {isGenerating && hasContent && (
          <div
            role="status"
            aria-live="polite"
            data-testid="study-notes-streaming-banner"
            className="rounded-2xl bg-[var(--color-primary-container)]/75 border border-[var(--color-primary)]/35 px-4 py-3 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--color-primary)] shrink-0" />
              <p className="text-xs sm:text-sm font-semibold text-[var(--color-text-primary)] truncate">
                Your teacher is writing your study notes...
              </p>
            </div>
            <button
              type="button"
              onClick={onStopGeneration}
              className="min-h-[36px] px-3 rounded-lg border border-[var(--color-primary)]/35 bg-[var(--color-surface)] text-xs font-semibold text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] shrink-0 cursor-pointer"
            >
              Stop
            </button>
          </div>
        )}

        {/* Stopped Notice */}
        {wasStopped && !isGenerating && !errorMessage && (
          <div
            role="status"
            data-testid="study-notes-stopped-banner"
            className="rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
          >
            <p className="text-xs sm:text-sm text-[var(--color-text-secondary)]">
              Generation was stopped early. You can continue reading what arrived or regenerate
              complete study notes.
            </p>
            <button
              type="button"
              onClick={onRegenerate}
              disabled={!isOnline}
              className="min-h-[38px] px-3.5 rounded-xl bg-[var(--color-primary)] text-[var(--color-on-primary)] text-xs font-semibold disabled:opacity-45 cursor-pointer"
            >
              Regenerate Full Notes
            </button>
          </div>
        )}

        {/* Error Alert with Working Retry */}
        {errorMessage && !isGenerating && (
          <section
            role="alert"
            data-testid="study-notes-error-card"
            className="rounded-[20px] bg-[var(--color-surface)] border border-[var(--color-error)]/45 p-5 space-y-3"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-[var(--color-error)] shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-1">
                <h2 className="font-display text-base font-bold text-[var(--color-text-primary)]">
                  Unable to Generate Study Notes
                </h2>
                <p className="reading-body-sm text-[var(--color-text-secondary)] break-words">
                  {errorMessage}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={onRetry}
                data-testid="study-notes-retry-btn"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--color-primary)] hover:bg-[#047857] dark:hover:bg-[#059669] text-[var(--color-on-primary)] text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Retry</span>
              </button>
              <button
                type="button"
                onClick={onBackToSetup}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-canvas)] hover:bg-[var(--color-surface-variant)] text-sm font-semibold text-[var(--color-text-primary)] transition-colors cursor-pointer"
              >
                Back to Study Notes Setup
              </button>
            </div>
          </section>
        )}

        {/* Section Navigation Tabs (Complete / Study Notes / Practice Exercises / Answer Key) */}
        {hasContent && !isGenerating && (split.hasExercises || split.hasSolutions) && (
          <nav
            aria-label="Study Notes Sections"
            data-testid="study-notes-section-tabs"
            className="flex items-center gap-2 overflow-x-auto pb-1"
          >
            {readingTabs
              .filter((tab) => tab.available)
              .map((tab) => {
                const selected = effectiveTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`study-notes-tab-${tab.id}`}
                    aria-pressed={selected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`min-h-[42px] px-4 py-2 rounded-xl border text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[var(--color-primary-container)] border-[var(--color-primary)] text-[var(--color-primary)]'
                        : 'bg-[var(--color-surface)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
          </nav>
        )}

        {/* Rendered Study Notes Reading Surface (Reuses existing MathJax-enabled MarkdownContent) */}
        {hasContent && (
          <article
            dir={isUrdu ? 'rtl' : 'ltr'}
            lang={config.language === 'HINDI' ? 'hi' : isUrdu ? 'ur' : 'en'}
            data-testid="study-notes-markdown-article"
            className={`rounded-[22px] bg-[var(--color-surface)] border border-[var(--color-border)] p-5 sm:p-7 lg:p-8 shadow-[0_1px_6px_rgba(15,23,42,0.04)] dark:shadow-none ${
              isUrdu ? 'text-right' : 'text-left'
            }`}
          >
            <MarkdownContent text={visibleMarkdown} isStreaming={isGenerating} />

            {!isGenerating && (effectiveTab === 'exercises' || effectiveTab === 'complete') && (
              <div
                dir="ltr"
                className="mt-6 pt-4 border-t border-[var(--color-border)] flex items-start gap-2.5 text-xs text-[var(--color-text-secondary)]"
              >
                <BookOpen className="w-4 h-4 text-[var(--color-primary)] shrink-0 mt-0.5" />
                <p>
                  Practice questions included in these notes are curriculum-aligned{' '}
                  <strong className="font-semibold text-[var(--color-text-primary)]">
                    board-style practice questions
                  </strong>{' '}
                  created for exam preparation, not official previous-year examination papers.
                </p>
              </div>
            )}
          </article>
        )}

        {/* Footer Navigation Actions */}
        {!isGenerating && (
          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={onBackToSetup}
                data-testid="study-notes-footer-back-setup-btn"
                className="min-h-[46px] px-4 py-2.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] hover:bg-[var(--color-surface-variant)] text-sm font-semibold text-[var(--color-text-primary)] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 text-[var(--color-primary)]" />
                <span>Back to Study Notes Setup</span>
              </button>

              <button
                type="button"
                onClick={onResetAndSetup}
                data-testid="study-notes-footer-reset-btn"
                className="min-h-[46px] px-4 py-2.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] hover:bg-[var(--color-surface-variant)] text-sm font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reset Form</span>
              </button>
            </div>

            {hasContent && (
              <button
                type="button"
                onClick={handleOpenExportSheet}
                className="min-h-[46px] px-4 py-2.5 rounded-xl border border-[var(--color-primary)]/40 bg-[var(--color-primary-container)] text-sm font-semibold text-[var(--color-primary)] hover:border-[var(--color-primary)] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                <span>Customize &amp; Export PDF / Word</span>
              </button>
            )}
          </div>
        )}
      </main>

      {/* Existing Shared Document Export Sheet (PDF & Word with MathJax/OMML + RTL) */}
      {exportSheetTarget && (
        <DocumentExportSheet
          target={exportSheetTarget}
          isGenerating={isGenerating}
          isOffline={!isOnline}
          onRegenerate={() => {
            setExportSheetTarget(null);
            onRegenerate();
          }}
          onDismiss={() => setExportSheetTarget(null)}
        />
      )}
    </div>
  );
}
