import { generateDocxBytes } from './docxGenerator';
import { generatePdfBytes } from './pdfGenerator';
import {
  parseMarkdownToStructuredDocument,
  type DocImageData,
  type DocPageSize,
  type EducationalDocumentMeta,
  type ExportDocumentType,
} from './structuredDocument';

export type ExportFormat = 'docx' | 'pdf';

export interface ExportFormatSpec {
  id: ExportFormat;
  extension: string;
  mimeType: string;
  label: string;
}

export const EXPORT_FORMAT_SPECS: Record<ExportFormat, ExportFormatSpec> = {
  docx: {
    id: 'docx',
    extension: 'docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    label: 'Word (.docx)',
  },
  pdf: {
    id: 'pdf',
    extension: 'pdf',
    mimeType: 'application/pdf',
    label: 'PDF (.pdf)',
  },
};

export interface ExportedDocumentResult {
  fileName: string;
  format: ExportFormat;
  formatLabel: string;
  mimeType: string;
  bytes: Uint8Array;
  byteLength: number;
  pageSize: DocPageSize;
  pageCount?: number;
  savedDisplayLocation: string;
}

export interface ExportDocumentParams {
  title: string;
  subtitle: string;
  markdownContent: string;
  format: ExportFormat;
  pageSize: DocPageSize;
  documentType?: ExportDocumentType;
  templateMeta?: EducationalDocumentMeta;
  images?: DocImageData[];
}

export function sanitizeExportFileName(title: string, extension: string): string {
  const cleaned = title
    .trim()
    .replace(/[^A-Za-z0-9\u0600-\u06FF\u0900-\u097F\s_-]/g, '')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const base = cleaned || 'CHATOFF_AI_Document';
  return `${base}.${extension}`;
}

/**
 * Generates a validated Word (.docx) or PDF (.pdf) document locally in the browser.
 * Never uploads document contents to external services.
 */
export async function buildExportedDocument(
  params: ExportDocumentParams
): Promise<ExportedDocumentResult> {
  const spec = EXPORT_FORMAT_SPECS[params.format];
  const structured = parseMarkdownToStructuredDocument({
    title: params.title,
    subtitle: params.subtitle,
    markdown: params.markdownContent,
    pageSize: params.pageSize,
    documentType: params.documentType,
    templateMeta: params.templateMeta,
    images: params.images,
  });

  const fileName = sanitizeExportFileName(structured.title, spec.extension);

  if (params.format === 'docx') {
    const generated = generateDocxBytes(structured);
    return {
      fileName,
      format: 'docx',
      formatLabel: spec.label,
      mimeType: spec.mimeType,
      bytes: generated.bytes,
      byteLength: generated.byteLength,
      pageSize: params.pageSize,
      savedDisplayLocation: 'Browser Downloads',
    };
  }

  const generated = await generatePdfBytes(structured);
  return {
    fileName,
    format: 'pdf',
    formatLabel: spec.label,
    mimeType: spec.mimeType,
    bytes: generated.bytes,
    byteLength: generated.byteLength,
    pageSize: params.pageSize,
    pageCount: generated.pageCount,
    savedDisplayLocation: 'Browser Downloads',
  };
}

function toBlobPart(bytes: Uint8Array): BlobPart {
  // Always hand Blob an owned ArrayBuffer copy so SharedArrayBuffer / offset views never fail
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

/**
 * Triggers a clean local browser file download and revokes the temporary object URL promptly.
 */
export function triggerBrowserFileDownload(result: ExportedDocumentResult): void {
  const blob = new Blob([toBlobPart(result.bytes)], { type: result.mimeType });
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = result.fileName;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    // Give the browser a short tick to initiate the download stream before revoking
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  }
}

export function canShareExportedFile(result: ExportedDocumentResult): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  if (typeof File === 'undefined') return false;
  try {
    const file = new File([toBlobPart(result.bytes)], result.fileName, {
      type: result.mimeType,
    });
    if (typeof navigator.canShare === 'function') {
      return navigator.canShare({ files: [file] });
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Shares the exported document via Web Share API when supported by the browser,
 * otherwise triggers a fresh local download so the action is always functional.
 */
export async function shareOrDownloadExportedFile(
  result: ExportedDocumentResult
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (canShareExportedFile(result)) {
    const file = new File([toBlobPart(result.bytes)], result.fileName, {
      type: result.mimeType,
    });
    try {
      await navigator.share({
        title: result.fileName,
        files: [file],
      });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall back to direct download if share fails
    }
  }

  triggerBrowserFileDownload(result);
  return 'downloaded';
}
