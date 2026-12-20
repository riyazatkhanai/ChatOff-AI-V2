import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Download,
  FileText,
  Image as ImageIcon,
  X,
} from 'lucide-react';
import { formatFileSize } from '../services/imageAttachmentService';
import type { ChatAttachment } from '../types/chat';
import { ImageLightbox, type LightboxImageItem } from './ImageLightbox';
import { MarkdownContent } from './MarkdownContent';

interface DocumentPreviewModalProps {
  attachment: ChatAttachment;
  onClose: () => void;
}

export function DocumentPreviewModal({ attachment, onClose }: DocumentPreviewModalProps) {
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [renderedItems, setRenderedItems] = useState<LightboxImageItem[]>([]);
  const [activeLightboxIndex, setActiveLightboxIndex] = useState<number | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeLightboxIndex === null) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, activeLightboxIndex]);

  useEffect(() => {
    if (!attachment.blob) {
      setDownloadUrl(null);
      return;
    }
    const url = URL.createObjectURL(attachment.blob);
    setDownloadUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [attachment.blob]);

  useEffect(() => {
    const pages = attachment.renderedPageImages ?? [];
    if (pages.length === 0) {
      setRenderedItems([]);
      return;
    }
    const createdUrls: string[] = [];
    const items: LightboxImageItem[] = pages.map((page, idx) => {
      const src = URL.createObjectURL(page.blob);
      createdUrls.push(src);
      return {
        id: `${attachment.id}-page-${page.pageNumber}-${idx}`,
        src,
        fileName: page.label
          ? `${attachment.fileName} · ${page.label}`
          : `${attachment.fileName} · Page ${page.pageNumber}`,
        fileSizeBytes: page.blob.size,
        width: page.width,
        height: page.height,
      };
    });
    setRenderedItems(items);
    return () => {
      for (const u of createdUrls) {
        URL.revokeObjectURL(u);
      }
    };
  }, [attachment.id, attachment.fileName, attachment.renderedPageImages]);

  const typeLabel = attachment.type === 'pdf' ? 'PDF Document' : 'Word Document (.docx)';
  const pageText =
    attachment.pageCount > 0
      ? `${attachment.pageCount} ${attachment.pageCount === 1 ? 'page' : 'pages'}`
      : null;

  const hasWarnings =
    Boolean(attachment.extractionSummaryNote) ||
    (attachment.failedPageNumbers?.length ?? 0) > 0 ||
    (attachment.unrenderedScannedPageNumbers?.length ?? 0) > 0;

  return createPortal(
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Preview ${attachment.fileName}`}
        data-document-preview="open"
        data-testid="document-preview-modal"
        className="fixed inset-0 z-[110] flex items-center justify-center bg-[#0F172A]/60 backdrop-blur-[2px] p-3 sm:p-6"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-3xl max-h-[88dvh] flex flex-col rounded-[22px] bg-white dark:bg-[#121E23] border border-[#D5E6DD] dark:border-[#22363D] shadow-2xl overflow-hidden"
        >
          {/* Header */}
          <div className="shrink-0 px-4 sm:px-5 py-3.5 border-b border-[var(--color-border)] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[var(--color-primary-container)] text-[var(--color-primary)] flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-sm sm:text-base font-bold text-[var(--color-text-primary)] truncate">
                  {attachment.fileName}
                </h2>
                <p className="text-[11px] sm:text-xs text-[var(--color-text-secondary)] truncate tabular-nums">
                  {typeLabel} · {formatFileSize(attachment.fileSizeBytes)}
                  {pageText ? ` · ${pageText}` : ''}
                  {attachment.isScannedOrVisual ? ' · Visual/Scanned' : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {downloadUrl && (
                <a
                  href={downloadUrl}
                  download={attachment.fileName}
                  aria-label={`Download ${attachment.fileName}`}
                  title="Download original file"
                  className="min-h-[44px] px-3 rounded-xl border border-[var(--color-border)] text-xs font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] inline-flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Download</span>
                </a>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close document preview"
                className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
            {hasWarnings && attachment.extractionSummaryNote && (
              <div className="rounded-xl bg-[#FFFBEB] dark:bg-[#2A2110] border border-[#FCD34D]/60 dark:border-[#92400E]/60 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#92400E] dark:text-[#FDE68A]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="leading-relaxed">{attachment.extractionSummaryNote}</p>
              </div>
            )}

            {/* Rendered Scanned PDF Pages or Embedded DOCX Images */}
            {renderedItems.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A] dark:text-[#EDF4F0]">
                  <ImageIcon className="w-4 h-4 text-[#059669] dark:text-[#10B981]" />
                  <span>
                    {attachment.type === 'pdf'
                      ? `Rendered Scanned Pages (${renderedItems.length})`
                      : `Embedded Images (${renderedItems.length})`}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {renderedItems.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveLightboxIndex(idx)}
                      aria-label={`Open full preview of ${item.fileName}`}
                      className="group relative rounded-xl overflow-hidden border border-[#D5E6DD] dark:border-[#22363D] bg-[#F4FAF7] dark:bg-[#0B1215] text-left cursor-pointer"
                    >
                      <img
                        src={item.src}
                        alt={item.fileName}
                        className="w-full h-32 object-cover block"
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-2 py-1 text-[10px] text-white truncate">
                        {item.fileName.split(' · ').slice(-1)[0]}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Extracted Text / Structured Markdown Content */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#475569] dark:text-[#94A8A0]">
                Extracted Document Content
              </div>
              {attachment.extractedText.trim() ? (
                <div
                  data-testid="document-preview-content"
                  className="reading-body rounded-2xl bg-[var(--color-canvas)] border border-[var(--color-border)] p-4"
                >
                  <MarkdownContent text={attachment.extractedText} />
                </div>
              ) : (
                <div className="reading-body-sm rounded-2xl bg-[var(--color-canvas)] border border-[var(--color-border)] p-4 text-[var(--color-text-secondary)]">
                  {attachment.isScannedOrVisual
                    ? 'This document contains scanned or image-based pages without selectable text. Rendered page images above are analyzed visually by CHATOFF AI when you ask questions.'
                    : 'No selectable text was found in this document.'}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {activeLightboxIndex !== null && renderedItems.length > 0 && (
        <ImageLightbox
          images={renderedItems}
          initialIndex={activeLightboxIndex}
          onClose={() => setActiveLightboxIndex(null)}
        />
      )}
    </>,
    document.body
  );
}
