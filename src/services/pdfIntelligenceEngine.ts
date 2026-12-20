import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  MAX_PDF_BYTES,
  inspectPdfStructure,
} from './documentSecurityGuard.ts';

/**
 * Page-by-page PDF Intelligence Engine for CHATOFF AI (Browser + Node compatible).
 * Mirrors Android PdfIntelligenceEngine.kt while upgrading text/table extraction via PDF.js:
 * - Accurate page counting and strict 1..N reading-order extraction.
 * - Line & column grouping for tables and mathematical expressions.
 * - Automatic scanned / image-heavy page detection via text density + PDF operator inspection.
 * - Browser Canvas rendering of scanned/visual pages into images for Gemini Vision.
 * - Clear error reporting for encrypted, damaged, or partially unreadable PDFs (never silently omits pages).
 */

export type PdfPageStatus = 'extracted' | 'scanned' | 'failed';

export interface PdfPageResult {
  pageNumber: number;
  sectionTitle: string;
  text: string;
  status: PdfPageStatus;
  hasVisualOperators: boolean;
  errorMessage?: string;
}

export interface ParsedPdfDocument {
  pageCount: number;
  pages: PdfPageResult[];
  combinedText: string;
  isScannedOrVisual: boolean;
  scannedPageNumbers: number[];
  failedPages: Array<{ pageNumber: number; reason: string }>;
  extractionSummaryNote: string | null;
}

export interface RenderedPdfPageImage {
  pageNumber: number;
  mimeType: 'image/jpeg' | 'image/png';
  blob: Blob;
  width: number;
  height: number;
}

export interface PdfRenderBatchResult {
  rendered: RenderedPdfPageImage[];
  unrenderedPageNumbers: number[];
  failedPageNumbers: number[];
}

export type PdfErrorCode = 'ENCRYPTED_PDF' | 'CORRUPTED_DOCUMENT' | 'FILE_TOO_LARGE';

export class PdfAnalysisError extends Error {
  readonly code: PdfErrorCode;

  constructor(code: PdfErrorCode, message: string) {
    super(message);
    this.name = 'PdfAnalysisError';
    this.code = code;
  }
}

const SCANNED_PAGE_MIN_NON_WS_CHARS = 45;
const MAX_PAGES_TO_EXTRACT = 250;

function configureWorker(workerSrc?: string): void {
  if (workerSrc && pdfjsLib.GlobalWorkerOptions.workerSrc !== workerSrc) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;
  }
}

interface PositionedTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  hasEOL: boolean;
}

/**
 * Reconstructs clean reading-order lines and table-like rows from PDF.js TextContent items.
 */
function reconstructPageText(items: unknown[]): string {
  const positioned: PositionedTextItem[] = [];

  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as {
      str?: string;
      transform?: number[];
      width?: number;
      height?: number;
      hasEOL?: boolean;
    };
    const str = typeof item.str === 'string' ? item.str : '';
    if (!str.trim()) continue;

    const transform = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
    const x = Number.isFinite(transform[4]) ? transform[4] : 0;
    const y = Number.isFinite(transform[5]) ? transform[5] : 0;
    const fontHeight = Math.max(
      6,
      Math.abs(item.height || 0) || Math.hypot(transform[2] || 0, transform[3] || 0) || 12
    );

    positioned.push({
      str,
      x,
      y,
      width: Math.max(0, Number(item.width) || 0),
      height: fontHeight,
      hasEOL: Boolean(item.hasEOL),
    });
  }

  if (positioned.length === 0) return '';

  // Group items into horizontal lines using vertical baseline proximity
  const lines: Array<{ y: number; avgHeight: number; items: PositionedTextItem[] }> = [];
  for (const item of positioned) {
    const tol = Math.max(3, item.height * 0.45);
    let targetLine = lines.find((line) => Math.abs(line.y - item.y) <= tol);
    if (!targetLine) {
      targetLine = { y: item.y, avgHeight: item.height, items: [] };
      lines.push(targetLine);
    }
    targetLine.items.push(item);
  }

  // Sort lines top-to-bottom (higher PDF Y first)
  lines.sort((a, b) => b.y - a.y);

  // Detect whether lines have multi-column gaps (tabular structure)
  const rawFormattedLines: Array<{ text: string; cells: string[]; y: number; height: number }> = [];

  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);
    const cells: string[] = [];
    let currentCell = '';
    let prevEndX: number | null = null;

    for (const item of line.items) {
      const piece = item.str;
      if (!piece) continue;

      if (prevEndX !== null) {
        const gap = item.x - prevEndX;
        const columnThreshold = Math.max(24, line.avgHeight * 2.4);
        const spaceThreshold = Math.max(1.8, line.avgHeight * 0.22);

        if (gap >= columnThreshold && currentCell.trim()) {
          cells.push(currentCell.trim());
          currentCell = piece;
        } else if (
          gap >= spaceThreshold &&
          currentCell.length > 0 &&
          !currentCell.endsWith(' ') &&
          !piece.startsWith(' ')
        ) {
          currentCell += ` ${piece}`;
        } else {
          currentCell += piece;
        }
      } else {
        currentCell += piece;
      }

      prevEndX = item.x + (item.width > 0 ? item.width : piece.length * line.avgHeight * 0.45);
    }

    if (currentCell.trim()) {
      cells.push(currentCell.trim());
    }

    const lineText = cells.join('  ').replace(/[ \t]{3,}/g, '  ').trim();
    if (lineText) {
      rawFormattedLines.push({
        text: lineText,
        cells,
        y: line.y,
        height: line.avgHeight,
      });
    }
  }

  // Format consecutive multi-column runs (2+ rows with >=2 aligned cells) as Markdown pipe tables
  const outputBlocks: string[] = [];
  let i = 0;
  while (i < rawFormattedLines.length) {
    const row = rawFormattedLines[i];
    if (
      row.cells.length >= 2 &&
      i + 1 < rawFormattedLines.length &&
      rawFormattedLines[i + 1].cells.length >= 2
    ) {
      const tableRows: string[][] = [];
      let j = i;
      while (j < rawFormattedLines.length && rawFormattedLines[j].cells.length >= 2) {
        tableRows.push(rawFormattedLines[j].cells);
        j += 1;
      }
      const colCount = Math.max(...tableRows.map((r) => r.length));
      const mdRows: string[] = [];
      tableRows.forEach((cells, rowIdx) => {
        const padded = Array.from({ length: colCount }, (_, c) =>
          (cells[c] ?? '').replace(/\|/g, '\\|')
        );
        mdRows.push(`| ${padded.join(' | ')} |`);
        if (rowIdx === 0) {
          mdRows.push(`| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`);
        }
      });
      outputBlocks.push(mdRows.join('\n'));
      i = j;
      continue;
    }

    // Add paragraph break when vertical gap between lines is larger than normal leading
    if (outputBlocks.length > 0 && i > 0) {
      const prev = rawFormattedLines[i - 1];
      const vGap = prev.y - row.y;
      if (vGap > Math.max(prev.height, row.height) * 1.75) {
        outputBlocks.push('');
      }
    }
    outputBlocks.push(row.text);
    i += 1;
  }

  return outputBlocks
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function pageContainsImageOperators(
  page: Awaited<ReturnType<pdfjsLib.PDFDocumentProxy['getPage']>>
): Promise<boolean> {
  try {
    const opList = await page.getOperatorList();
    const ops = pdfjsLib.OPS;
    const imageOpCodes = new Set<number>([
      ops.paintImageXObject,
      ops.paintInlineImageXObject,
      ops.paintImageMaskXObject,
      ops.paintImageXObjectRepeat,
      ops.paintFormXObjectBegin,
    ]);
    for (const fn of opList.fnArray) {
      if (imageOpCodes.has(fn)) return true;
    }
    return false;
  } catch {
    return false;
  }
}

function mapPdfLoadError(err: unknown): PdfAnalysisError {
  const name = err && typeof err === 'object' && 'name' in err ? String(err.name) : '';
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = `${name} ${msg}`.toLowerCase();

  if (
    name === 'PasswordException' ||
    lower.includes('password') ||
    lower.includes('encrypted')
  ) {
    return new PdfAnalysisError(
      'ENCRYPTED_PDF',
      'This PDF is password-protected or encrypted. Please unlock it first and upload it again.'
    );
  }
  return new PdfAnalysisError(
    'CORRUPTED_DOCUMENT',
    'This PDF file appears damaged, corrupted, or unsupported and could not be read.'
  );
}

/**
 * Extracts text page-by-page from a PDF byte buffer using PDF.js, preserving page
 * numbers, reading order, tables, and scanned/failed page status.
 */
export async function analyzePdfBytes(
  pdfBytes: Uint8Array,
  options?: { workerSrc?: string; maxPages?: number }
): Promise<ParsedPdfDocument> {
  if (pdfBytes.byteLength > MAX_PDF_BYTES) {
    throw new PdfAnalysisError(
      'FILE_TOO_LARGE',
      'PDF document exceeds the maximum allowed size of 20 MB.'
    );
  }

  const struct = inspectPdfStructure(pdfBytes);
  if (!struct.valid) {
    throw new PdfAnalysisError(
      'CORRUPTED_DOCUMENT',
      struct.reason || 'The PDF file appears corrupted or malformed.'
    );
  }
  if (struct.isEncrypted) {
    throw new PdfAnalysisError(
      'ENCRYPTED_PDF',
      'This PDF is password-protected or encrypted. Please unlock it first and upload it again.'
    );
  }

  configureWorker(options?.workerSrc);

  // Copy bytes so PDF.js worker transfer never detaches the caller's buffer
  const dataCopy = new Uint8Array(pdfBytes.byteLength);
  dataCopy.set(pdfBytes);

  let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
  let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;
  try {
    loadingTask = pdfjsLib.getDocument({
      data: dataCopy,
      useSystemFonts: true,
      disableFontFace: true,
      verbosity: 0,
    });
    pdfDoc = await loadingTask.promise;
  } catch (err) {
    throw mapPdfLoadError(err);
  }

  try {
    const totalPages = Math.max(1, pdfDoc.numPages);
    const maxPagesToRead = Math.min(totalPages, options?.maxPages ?? MAX_PAGES_TO_EXTRACT);

    const pages: PdfPageResult[] = [];
    const scannedPageNumbers: number[] = [];
    const failedPages: Array<{ pageNumber: number; reason: string }> = [];

    for (let pageNum = 1; pageNum <= maxPagesToRead; pageNum++) {
      try {
        const page = await pdfDoc.getPage(pageNum);
        const [textContent, hasVisualOps] = await Promise.all([
          page.getTextContent(),
          pageContainsImageOperators(page),
        ]);

        const extracted = reconstructPageText(textContent.items as unknown[]);
        const nonWsLen = extracted.replace(/\s+/g, '').length;
        const isScanned = nonWsLen < SCANNED_PAGE_MIN_NON_WS_CHARS;

        if (isScanned) {
          scannedPageNumbers.push(pageNum);
        }

        const firstHeadingLine =
          extracted
            .split('\n')
            .map((line) => line.trim())
            .find((line) => line.length >= 3 && line.length <= 90 && !line.startsWith('|')) ||
          `Page ${pageNum}`;

        pages.push({
          pageNumber: pageNum,
          sectionTitle: firstHeadingLine,
          text: extracted,
          status: isScanned ? 'scanned' : 'extracted',
          hasVisualOperators: hasVisualOps,
        });

        page.cleanup();
      } catch (pageErr) {
        const reason =
          pageErr instanceof Error ? pageErr.message : 'Unable to extract page content';
        failedPages.push({ pageNumber: pageNum, reason });
        pages.push({
          pageNumber: pageNum,
          sectionTitle: `Page ${pageNum}`,
          text: `[Page ${pageNum} could not be extracted: ${reason}]`,
          status: 'failed',
          hasVisualOperators: false,
          errorMessage: reason,
        });
      }
    }

    // Never silently omit pages above maxPagesToRead
    if (totalPages > maxPagesToRead) {
      for (let p = maxPagesToRead + 1; p <= totalPages; p++) {
        failedPages.push({
          pageNumber: p,
          reason: `Exceeds single-pass extraction cap of ${maxPagesToRead} pages`,
        });
      }
    }

    const combinedSections: string[] = [];
    for (const page of pages) {
      if (page.status === 'failed') {
        combinedSections.push(`--- Page ${page.pageNumber} ---\n${page.text}`);
      } else if (page.text.trim()) {
        const suffix =
          page.status === 'scanned'
            ? '\n[Note: This page appears scanned or image-heavy; visual inspection is recommended.]'
            : '';
        combinedSections.push(`--- Page ${page.pageNumber} ---\n${page.text}${suffix}`);
      } else {
        combinedSections.push(
          `--- Page ${page.pageNumber} ---\n[Scanned or visual-only page with no selectable text.]`
        );
      }
    }

    const combinedText = combinedSections.join('\n\n').trim();
    const extractedCharTotal = pages.reduce(
      (sum, p) => sum + (p.status === 'failed' ? 0 : p.text.replace(/\s+/g, '').length),
      0
    );
    const avgCharsPerPage = extractedCharTotal / Math.max(1, pages.length);
    const isScannedOrVisual =
      scannedPageNumbers.length > 0 &&
      (avgCharsPerPage < SCANNED_PAGE_MIN_NON_WS_CHARS ||
        scannedPageNumbers.length >= Math.ceil(pages.length * 0.4));

    const notes: string[] = [];
    if (scannedPageNumbers.length > 0) {
      notes.push(
        `Scanned/visual pages detected: ${formatPageList(scannedPageNumbers)}.`
      );
    }
    if (failedPages.length > 0) {
      notes.push(
        `Pages that could not be extracted: ${formatPageList(failedPages.map((f) => f.pageNumber))}.`
      );
    }

    return {
      pageCount: totalPages,
      pages,
      combinedText,
      isScannedOrVisual,
      scannedPageNumbers,
      failedPages,
      extractionSummaryNote: notes.length > 0 ? notes.join(' ') : null,
    };
  } finally {
    try {
      const destroyable = pdfDoc as unknown as { destroy?: () => Promise<void> };
      if (typeof destroyable?.destroy === 'function') {
        await destroyable.destroy();
      } else if (typeof loadingTask?.destroy === 'function') {
        await loadingTask.destroy();
      }
    } catch {
      // ignore cleanup errors
    }
  }
}

/**
 * Renders selected PDF pages to crisp white-background JPEG/PNG Blobs using Browser Canvas.
 * Mirrors Android PdfIntelligenceEngine.renderPagesToBitmaps (maxDimensionPx = 1440).
 */
export async function renderPdfPagesToImages(
  pdfBytes: Uint8Array,
  pageNumbers: ReadonlyArray<number>,
  options?: {
    workerSrc?: string;
    maxDimensionPx?: number;
    maxPages?: number;
  }
): Promise<PdfRenderBatchResult> {
  if (typeof document === 'undefined' || pageNumbers.length === 0) {
    return {
      rendered: [],
      unrenderedPageNumbers: [...pageNumbers],
      failedPageNumbers: [],
    };
  }

  const maxDimensionPx = options?.maxDimensionPx ?? 1440;
  const maxPages = Math.max(1, options?.maxPages ?? 4);
  const uniqueSorted = Array.from(new Set(pageNumbers.filter((n) => n >= 1))).sort(
    (a, b) => a - b
  );
  const targetPages = uniqueSorted.slice(0, maxPages);
  const unrenderedPageNumbers = uniqueSorted.slice(maxPages);

  configureWorker(options?.workerSrc);

  const dataCopy = new Uint8Array(pdfBytes.byteLength);
  dataCopy.set(pdfBytes);

  let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
  let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;
  const rendered: RenderedPdfPageImage[] = [];
  const failedPageNumbers: number[] = [];

  try {
    loadingTask = pdfjsLib.getDocument({
      data: dataCopy,
      useSystemFonts: true,
      verbosity: 0,
    });
    pdfDoc = await loadingTask.promise;

    for (const pageNum of targetPages) {
      if (pageNum > pdfDoc.numPages) {
        failedPageNumbers.push(pageNum);
        continue;
      }

      try {
        const page = await pdfDoc.getPage(pageNum);
        const baseViewport = page.getViewport({ scale: 1 });
        const maxSide = Math.max(baseViewport.width, baseViewport.height, 1);
        const scale = Math.max(0.5, Math.min(2.0, maxDimensionPx / maxSide));
        const viewport = page.getViewport({ scale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          failedPageNumbers.push(pageNum);
          page.cleanup();
          continue;
        }

        // Solid white background (matching Android PdfRenderer Canvas.drawColor(Color.WHITE))
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({
          canvasContext: ctx,
          canvas,
          viewport,
        }).promise;

        const blob = await new Promise<Blob | null>((resolve) => {
          canvas.toBlob(resolve, 'image/jpeg', 0.88);
        });

        if (blob && blob.size > 0) {
          rendered.push({
            pageNumber: pageNum,
            mimeType: 'image/jpeg',
            blob,
            width: canvas.width,
            height: canvas.height,
          });
        } else {
          failedPageNumbers.push(pageNum);
        }

        canvas.width = 0;
        canvas.height = 0;
        page.cleanup();
      } catch {
        failedPageNumbers.push(pageNum);
      }
    }
  } catch {
    for (const p of targetPages) {
      if (!rendered.some((r) => r.pageNumber === p)) {
        failedPageNumbers.push(p);
      }
    }
  } finally {
    try {
      const destroyable = pdfDoc as unknown as { destroy?: () => Promise<void> };
      if (typeof destroyable?.destroy === 'function') {
        await destroyable.destroy();
      } else if (typeof loadingTask?.destroy === 'function') {
        await loadingTask.destroy();
      }
    } catch {
      // ignore cleanup errors
    }
  }

  return {
    rendered,
    unrenderedPageNumbers,
    failedPageNumbers,
  };
}

export function formatPageList(pageNumbers: ReadonlyArray<number>): string {
  const unique = Array.from(new Set(pageNumbers)).sort((a, b) => a - b);
  if (unique.length === 0) return '';
  if (unique.length <= 8) return unique.join(', ');
  return `${unique.slice(0, 8).join(', ')} (+${unique.length - 8} more)`;
}
