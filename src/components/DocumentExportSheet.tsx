import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  RefreshCw,
  Share2,
  X,
} from 'lucide-react';
import {
  buildExportedDocument,
  canShareExportedFile,
  shareOrDownloadExportedFile,
  triggerBrowserFileDownload,
  type ExportFormat,
  type ExportedDocumentResult,
} from '../services/documentExporter';
import { formatFileSize } from '../services/imageAttachmentService';
import {
  extractEmbeddableImagesFromAttachments,
  parseMarkdownToStructuredDocument,
  type DocPageSize,
  type EducationalDocumentMeta,
  type ExportDocumentType,
} from '../services/structuredDocument';
import type { ChatAttachment } from '../types/chat';
import { MarkdownContent } from './MarkdownContent';

export interface DocumentExportTarget {
  title: string;
  subtitle: string;
  markdown: string;
  documentType?: ExportDocumentType;
  templateMeta?: EducationalDocumentMeta;
  attachments?: ChatAttachment[];
}

interface DocumentExportSheetProps {
  target: DocumentExportTarget;
  isGenerating: boolean;
  isOffline: boolean;
  onRegenerate: (sourceMarkdown: string, titleHint: string) => void;
  onDismiss: () => void;
}

export function DocumentExportSheet({
  target,
  isGenerating,
  isOffline,
  onRegenerate,
  onDismiss,
}: DocumentExportSheetProps) {
  const [title, setTitle] = useState(
    target.title.trim() || 'CHATOFF AI Study Notes'
  );
  const [schoolName, setSchoolName] = useState(
    target.templateMeta?.schoolName?.trim() || ''
  );
  const [pageSize, setPageSize] = useState<DocPageSize>('A4');
  const [showPreview, setShowPreview] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [activeFormat, setActiveFormat] = useState<ExportFormat | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<ExportedDocumentResult | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  useEffect(() => {
    setTitle(target.title.trim() || 'CHATOFF AI Study Notes');
    setSchoolName(target.templateMeta?.schoolName?.trim() || '');
    setErrorMessage(null);
    setLastResult(null);
    setShareFeedback(null);
  }, [target]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExporting) {
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isExporting, onDismiss]);

  const showSchoolField =
    target.documentType === 'worksheet_generator' ||
    target.documentType === 'question_paper_generator' ||
    target.documentType === 'lesson_plan_creator' ||
    target.documentType === 'academic_planner';

  const marksVerification = useMemo(() => {
    if (target.documentType !== 'question_paper_generator') return null;
    const parsed = parseMarkdownToStructuredDocument({
      title: target.title || 'Question Paper',
      markdown: target.markdown,
      documentType: 'question_paper_generator',
      templateMeta: target.templateMeta,
    });
    return parsed.marksVerification ?? null;
  }, [target.documentType, target.markdown, target.templateMeta, target.title]);

  const handleExport = async (format: ExportFormat) => {
    if (isExporting) return;
    setIsExporting(true);
    setActiveFormat(format);
    setErrorMessage(null);
    setShareFeedback(null);

    try {
      const cleanTitle = title.trim() || 'CHATOFF AI Notes';
      const images =
        target.attachments && target.attachments.length > 0
          ? await extractEmbeddableImagesFromAttachments(target.attachments)
          : undefined;

      const mergedMeta: EducationalDocumentMeta | undefined =
        target.templateMeta || schoolName.trim()
          ? {
              ...(target.templateMeta ?? {}),
              ...(schoolName.trim() ? { schoolName: schoolName.trim() } : {}),
            }
          : undefined;

      const exported = await buildExportedDocument({
        title: cleanTitle,
        subtitle: target.subtitle,
        markdownContent: target.markdown,
        format,
        pageSize,
        documentType: target.documentType,
        templateMeta: mergedMeta,
        images,
      });

      triggerBrowserFileDownload(exported);
      setLastResult(exported);
    } catch (err) {
      setLastResult(null);
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Could not generate the requested document. Please try again.'
      );
    } finally {
      setIsExporting(false);
      setActiveFormat(null);
    }
  };

  const handleShareOrOpen = async () => {
    if (!lastResult) return;
    const outcome = await shareOrDownloadExportedFile(lastResult);
    if (outcome === 'shared') {
      setShareFeedback('Shared file successfully.');
    } else if (outcome === 'downloaded') {
      setShareFeedback('Downloaded a fresh copy to your device.');
    }
  };

  const supportsWebShare = lastResult ? canShareExportedFile(lastResult) : false;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="document-export-sheet-title"
      data-testid="document-export-sheet"
      className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={() => {
        if (!isExporting) onDismiss();
      }}
    >
      <div
        className="w-full sm:max-w-[540px] max-h-[92dvh] flex flex-col rounded-t-[24px] sm:rounded-[22px] bg-white dark:bg-[#121E23] border-t sm:border border-[#D5E6DD] dark:border-[#22363D] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile bottom-sheet drag indicator */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
          <div className="w-10 h-1 rounded-full bg-[var(--color-border)]" />
        </div>

        {/* Scrollable sheet content */}
        <div className="overflow-y-auto px-4 sm:px-5 pt-3 sm:pt-5 pb-6 pb-safe space-y-3.5 min-w-0">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2
                id="document-export-sheet-title"
                className="font-display text-lg sm:text-[20px] font-bold text-[var(--color-text-primary)] leading-snug"
              >
                Export Professional Document
              </h2>
              <p className="mt-1 reading-body-sm text-[var(--color-text-secondary)]">
                Generate an editable Microsoft Word (.docx) or printable PDF (.pdf) with
                headings, tables, math formatting, and Urdu/English support.
              </p>
            </div>

            <button
              type="button"
              onClick={onDismiss}
              disabled={isExporting}
              aria-label="Close export dialog"
              className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-variant)] disabled:opacity-40 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Editable Document Title */}
          <label className="block">
            <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1.5">
              Document title
            </span>
            <input
              type="text"
              dir="auto"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={isExporting}
              maxLength={120}
              placeholder="CHATOFF AI Study Notes"
              data-testid="export-title-input"
              className="w-full h-11 rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)] focus:outline-none focus:ring-2 focus:ring-[#059669]/35 disabled:opacity-60"
            />
          </label>

          {/* Question Paper Marks Consistency Verification */}
          {marksVerification && marksVerification.sectionBreakdown.length > 0 && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                marksVerification.isConsistent
                  ? 'border-[#D5E6DD] dark:border-[#22363D] bg-[#059669]/10 text-[#059669] dark:text-[#23B883]'
                  : 'border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
              }`}
            >
              {marksVerification.isConsistent ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{marksVerification.summary}</span>
            </div>
          )}

          {/* Optional School / Institution Header for Teacher Toolkit Documents */}
          {showSchoolField && (
            <label className="block">
              <span className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1.5">
                School / Institution name (optional)
              </span>
              <input
                type="text"
                dir="auto"
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                disabled={isExporting}
                maxLength={100}
                placeholder="e.g., Beaconhouse School System"
                data-testid="export-school-input"
                className="w-full h-10 rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)] focus:outline-none focus:ring-2 focus:ring-[#059669]/35 disabled:opacity-60"
              />
            </label>
          )}

          {/* Page Size Chips + Collapsible Preview Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-semibold text-[var(--color-text-secondary)] mr-1">
                Page size:
              </span>
              <button
                type="button"
                onClick={() => setPageSize('A4')}
                disabled={isExporting}
                aria-pressed={pageSize === 'A4'}
                data-testid="export-pagesize-a4"
                className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  pageSize === 'A4'
                    ? 'bg-[var(--color-primary-container)] border-[var(--color-primary)] text-[var(--color-primary)]'
                    : 'bg-[var(--color-surface)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-variant)]'
                }`}
              >
                A4
              </button>
              <button
                type="button"
                onClick={() => setPageSize('LETTER')}
                disabled={isExporting}
                aria-pressed={pageSize === 'LETTER'}
                data-testid="export-pagesize-letter"
                className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  pageSize === 'LETTER'
                    ? 'bg-[var(--color-primary-container)] border-[var(--color-primary)] text-[var(--color-primary)]'
                    : 'bg-[var(--color-surface)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-variant)]'
                }`}
              >
                US Letter
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowPreview((prev) => !prev)}
              data-testid="export-preview-toggle"
              className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-xl text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--color-primary-container)] transition-colors cursor-pointer"
            >
              {showPreview ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Hide Preview</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  <span>Preview</span>
                </>
              )}
            </button>
          </div>

          {/* Collapsible Live Document Preview */}
          {showPreview && (
            <div
              data-testid="export-live-preview"
              className="w-full max-h-[260px] overflow-y-auto rounded-[14px] bg-[#F4FAF7] dark:bg-[#0B1215] border border-[#D5E6DD] dark:border-[#22363D] p-3.5"
            >
              <p
                dir="auto"
                className="font-display text-[15px] font-bold text-[#059669] dark:text-[#10B981] break-words"
              >
                {title.trim() || 'Untitled Document'}
              </p>
              {target.subtitle.trim() && (
                <p className="mt-0.5 text-[11px] font-medium text-[#475569] dark:text-[#94A8A0] break-words">
                  {target.subtitle} · {pageSize === 'A4' ? 'A4 (210 × 297 mm)' : 'US Letter (8.5 × 11 in)'}
                </p>
              )}
              <hr className="my-2.5 border-0 border-t border-[#D5E6DD] dark:border-[#22363D]" />
              <div className="text-sm text-[#0F172A] dark:text-[#EDF4F0]">
                <MarkdownContent text={target.markdown} />
              </div>
            </div>
          )}

          {/* Export Progress State */}
          {isExporting && (
            <div
              role="status"
              data-testid="export-progress"
              className="flex items-center gap-2.5 rounded-xl bg-[#F4FAF7] dark:bg-[#0B1215] border border-[#D5E6DD] dark:border-[#22363D] px-3.5 py-2.5 text-sm text-[#0F172A] dark:text-[#EDF4F0]"
            >
              <Loader2 className="w-4 h-4 animate-spin text-[#059669] dark:text-[#10B981] shrink-0" />
              <span>
                Building &amp; validating{' '}
                {activeFormat === 'pdf' ? 'PDF (.pdf)' : 'Word (.docx)'} document...
              </span>
            </div>
          )}

          {/* Export Error State */}
          {errorMessage && (
            <div
              role="alert"
              data-testid="export-error"
              className="flex items-start gap-2 rounded-xl bg-[#FEF2F2] dark:bg-[#2A1417] border border-[#FCA5A5] dark:border-[#7F1D1D] px-3.5 py-2.5 text-xs sm:text-sm text-[#B91C1C] dark:text-[#FCA5A5]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="break-words">{errorMessage}</span>
            </div>
          )}

          {/* Export Success State */}
          {lastResult && !isExporting && (
            <div
              data-testid="export-success"
              className="rounded-xl bg-[var(--color-primary-container)] border border-[var(--color-primary)]/30 p-3.5"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[var(--color-primary)] shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[var(--color-text-primary)] break-all">
                    Saved {lastResult.formatLabel}: {lastResult.fileName}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--color-text-secondary)] tabular-nums">
                    Location: {lastResult.savedDisplayLocation} ·{' '}
                    {formatFileSize(lastResult.byteLength)}
                    {lastResult.pageCount
                      ? ` · ${lastResult.pageCount} ${
                          lastResult.pageCount === 1 ? 'page' : 'pages'
                        }`
                      : ''}
                  </p>
                  {shareFeedback && (
                    <p className="mt-1 text-xs font-medium text-[var(--color-primary)]">
                      {shareFeedback}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleShareOrOpen()}
                    data-testid="export-share-button"
                    className="mt-2.5 min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-[var(--color-primary)] hover:bg-[#047857] dark:hover:bg-[#059669] text-[var(--color-on-primary)] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    {supportsWebShare ? (
                      <>
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Share / Open File</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Again</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Primary Download Buttons (Word & PDF) */}
          <div className="grid grid-cols-2 gap-2.5 pt-0.5">
            <button
              type="button"
              onClick={() => void handleExport('docx')}
              disabled={isExporting}
              data-testid="export-download-word"
              className="min-h-[44px] px-3 py-2.5 rounded-xl bg-[var(--color-primary)] hover:bg-[#047857] dark:hover:bg-[#059669] text-[var(--color-on-primary)] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span className="truncate">Download Word</span>
            </button>

            <button
              type="button"
              onClick={() => void handleExport('pdf')}
              disabled={isExporting}
              data-testid="export-download-pdf"
              className="min-h-[44px] px-3 py-2.5 rounded-xl bg-[var(--color-primary)] hover:bg-[#047857] dark:hover:bg-[#059669] text-[var(--color-on-primary)] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span className="truncate">Download PDF</span>
            </button>
          </div>

          {/* Secondary Action: Regenerate as Structured Document */}
          <button
            type="button"
            onClick={() => {
              onRegenerate(target.markdown, title.trim() || 'Study Document');
              onDismiss();
            }}
            disabled={isExporting || isGenerating || isOffline}
            data-testid="export-regenerate-document"
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] hover:bg-[var(--color-surface-variant)] text-[var(--color-text-primary)] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4 shrink-0 text-[var(--color-primary)]" />
            <span>Regenerate as Structured Document</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
