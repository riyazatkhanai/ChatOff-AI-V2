import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type {
  AttachmentType,
  ChatAttachment,
  DocumentChunk,
  RenderedAttachmentPage,
} from '../types/chat';
import {
  MAX_DOCX_BYTES,
  MAX_PDF_BYTES,
  validateDocumentBytes,
} from './documentSecurityGuard';
import { parseDocxBytes } from './docxIntelligenceEngine';
import {
  ingestImageFile,
  prepareInlineImagesForGemini,
  type InlineImagePayload,
} from './imageAttachmentService';
import { MAX_IMAGES_PER_MESSAGE, encodeBytesToBase64 } from './imageSecurityGuard';
import {
  analyzePdfBytes,
  formatPageList,
  renderPdfPagesToImages,
} from './pdfIntelligenceEngine';
import { retrieveConversationDocumentContext } from './projectContextRetriever';

export interface IngestedDocumentResult {
  attachment: ChatAttachment;
  chunks: DocumentChunk[];
}

export interface DocumentContextPayload {
  fileName: string;
  type: 'pdf' | 'docx';
  pageCount: number;
  isScannedOrVisual: boolean;
  content: string;
  statusNote?: string;
}

export interface PreparedMultimodalTurnPayload {
  images: InlineImagePayload[];
  documentContexts: DocumentContextPayload[];
  conversationRetrievedContext: string | null;
  attachmentTypes: AttachmentType[];
}

const MAX_CHUNK_CHARS = 3800;
const MAX_SCANNED_PAGES_RENDERED_PER_PDF = 4;

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `doc-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function splitLongTextIntoChunks(text: string, maxChars: number): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxChars) return [trimmed];

  const chunks: string[] = [];
  let start = 0;
  while (start < trimmed.length) {
    let end = Math.min(trimmed.length, start + maxChars);
    if (end < trimmed.length) {
      const lastNewline = trimmed.lastIndexOf('\n', end);
      if (lastNewline > start + Math.floor(maxChars * 0.5)) {
        end = lastNewline;
      } else {
        const lastSpace = trimmed.lastIndexOf(' ', end);
        if (lastSpace > start + Math.floor(maxChars * 0.6)) {
          end = lastSpace;
        }
      }
    }
    const piece = trimmed.slice(start, end).trim();
    if (piece) chunks.push(piece);
    start = end;
  }
  return chunks;
}

/**
 * Sends raw document bytes to the backend security validator so PDF and DOCX uploads
 * are verified on BOTH client and server (magic bytes, structure, DOCM/macro, ZIP bomb).
 */
async function verifyDocumentOnServer(
  bytes: Uint8Array,
  fileName: string,
  declaredMimeType: string
): Promise<void> {
  if (typeof fetch !== 'function') return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;

  try {
    const res = await fetch('/api/documents/validate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-File-Name': encodeURIComponent(fileName),
        'X-Declared-Mime': declaredMimeType || '',
      },
      body: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
    });

    if (res.status === 400 || res.status === 413 || res.status === 415) {
      const errBody = (await res.json().catch(() => ({}))) as { message?: string };
      throw new Error(
        errBody.message || 'The uploaded document failed server-side security validation.'
      );
    }
  } catch (err) {
    // Propagate explicit validation errors; allow offline/transient network glitches to continue local processing
    if (
      err instanceof Error &&
      !err.message.toLowerCase().includes('failed to fetch') &&
      !err.message.toLowerCase().includes('networkerror')
    ) {
      throw err;
    }
  }
}

/**
 * Unified browser ingestion for Images (JPG/JPEG, PNG, WEBP <= 10 MB),
 * PDFs (<= 20 MB), and Word documents (.docx <= 15 MB).
 * Works for both Chat attachments and Project Reference Files.
 */
export async function ingestDocumentFile(
  file: File,
  context?: { conversationId?: string | null; projectId?: string | null }
): Promise<IngestedDocumentResult> {
  if (file.size === 0) {
    throw new Error('The selected file is empty and cannot be uploaded.');
  }
  if (file.size > MAX_PDF_BYTES) {
    throw new Error('File exceeds the maximum allowed size (20 MB for PDF, 15 MB for DOCX, 10 MB for images).');
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  const check = validateDocumentBytes(bytes, {
    fileName: file.name,
    declaredMimeType: file.type,
  });

  if (!check.ok) {
    throw new Error(check.error);
  }

  const validated = check.value;

  // 1. Image path — preserves Phase 6 pipeline intact
  if (validated.detectedType === 'image') {
    const attachment = await ingestImageFile(file, context);
    return { attachment, chunks: [] };
  }

  // 2. Server-side security re-validation for PDF & DOCX
  await verifyDocumentOnServer(bytes, validated.sanitizedFileName, file.type);

  const attachmentId = createUuid();
  const now = Date.now();
  const canonicalBlob = new Blob([bytes], { type: validated.canonicalMimeType });

  // 3. PDF Intelligence path
  if (validated.detectedType === 'pdf') {
    if (validated.isEncryptedPdf) {
      throw new Error(
        'This PDF is password-protected or encrypted. Please unlock it first and upload it again.'
      );
    }

    const parsed = await analyzePdfBytes(bytes, { workerSrc: pdfWorkerUrl });

    const chunks: DocumentChunk[] = [];
    for (const page of parsed.pages) {
      const pageContent =
        page.text.trim() ||
        (page.status === 'scanned'
          ? `[Page ${page.pageNumber} appears scanned or image-heavy with no selectable text.]`
          : '');
      if (!pageContent) continue;

      const splitParts = splitLongTextIntoChunks(pageContent, MAX_CHUNK_CHARS);
      splitParts.forEach((part, idx) => {
        chunks.push({
          id: createUuid(),
          attachmentId,
          projectId: context?.projectId ?? null,
          pageNumber: page.pageNumber,
          sectionTitle:
            splitParts.length > 1
              ? `${page.sectionTitle} (Part ${idx + 1})`
              : page.sectionTitle,
          content: part,
          tokenEstimate: Math.max(1, Math.ceil(part.length / 4)),
        });
      });
    }

    // Render scanned/visual pages to crisp white-background images for Gemini Vision
    let renderedPageImages: RenderedAttachmentPage[] = [];
    let unrenderedScannedPageNumbers: number[] = [];
    const failedRenderPages: number[] = [];

    if (parsed.scannedPageNumbers.length > 0) {
      const renderResult = await renderPdfPagesToImages(bytes, parsed.scannedPageNumbers, {
        workerSrc: pdfWorkerUrl,
        maxDimensionPx: 1440,
        maxPages: MAX_SCANNED_PAGES_RENDERED_PER_PDF,
      });
      renderedPageImages = renderResult.rendered.map((r) => ({
        pageNumber: r.pageNumber,
        mimeType: r.mimeType,
        blob: r.blob,
        width: r.width,
        height: r.height,
        label: `Page ${r.pageNumber}`,
      }));
      unrenderedScannedPageNumbers = renderResult.unrenderedPageNumbers;
      failedRenderPages.push(...renderResult.failedPageNumbers);
    }

    const summaryNotes: string[] = [];
    if (parsed.extractionSummaryNote) summaryNotes.push(parsed.extractionSummaryNote);
    if (renderedPageImages.length > 0) {
      summaryNotes.push(
        `Rendered visual image(s) for scanned page(s) ${formatPageList(
          renderedPageImages.map((r) => r.pageNumber)
        )}.`
      );
    }
    if (unrenderedScannedPageNumbers.length > 0) {
      summaryNotes.push(
        `Scanned page(s) ${formatPageList(
          unrenderedScannedPageNumbers
        )} exceed the inline visual render limit of ${MAX_SCANNED_PAGES_RENDERED_PER_PDF} pages per PDF.`
      );
    }
    if (failedRenderPages.length > 0) {
      summaryNotes.push(
        `Could not visually render page(s) ${formatPageList(failedRenderPages)}.`
      );
    }

    const attachment: ChatAttachment = {
      id: attachmentId,
      conversationId: context?.conversationId ?? null,
      messageId: null,
      projectId: context?.projectId ?? null,
      fileName: validated.sanitizedFileName,
      mimeType: validated.canonicalMimeType,
      type: 'pdf',
      fileSizeBytes: validated.sizeBytes,
      extractedText: parsed.combinedText.slice(0, 80_000),
      pageCount: parsed.pageCount,
      isScannedOrVisual: parsed.isScannedOrVisual || parsed.scannedPageNumbers.length > 0,
      processingStatus: 'ready',
      errorMessage: null,
      createdAt: now,
      blob: canonicalBlob,
      scannedPageNumbers: parsed.scannedPageNumbers,
      failedPageNumbers: [
        ...parsed.failedPages.map((f) => f.pageNumber),
        ...failedRenderPages,
      ],
      unrenderedScannedPageNumbers,
      extractionSummaryNote: summaryNotes.length > 0 ? summaryNotes.join(' ') : null,
      renderedPageImages: renderedPageImages.length > 0 ? renderedPageImages : undefined,
    };

    return { attachment, chunks };
  }

  // 4. DOCX Intelligence path
  if (bytes.byteLength > MAX_DOCX_BYTES) {
    throw new Error('Word document exceeds the maximum allowed size of 15 MB.');
  }

  const parsedDocx = parseDocxBytes(bytes);

  const chunks: DocumentChunk[] = [];
  for (const section of parsedDocx.sections) {
    const splitParts = splitLongTextIntoChunks(section.content, MAX_CHUNK_CHARS);
    splitParts.forEach((part, idx) => {
      chunks.push({
        id: createUuid(),
        attachmentId,
        projectId: context?.projectId ?? null,
        pageNumber: section.approximatePage,
        sectionTitle:
          splitParts.length > 1 ? `${section.title} (Part ${idx + 1})` : section.title,
        content: part,
        tokenEstimate: Math.max(1, Math.ceil(part.length / 4)),
      });
    });
  }

  const embeddedRendered: RenderedAttachmentPage[] = parsedDocx.embeddedImages
    .slice(0, 3)
    .map((img, idx) => ({
      pageNumber: idx + 1,
      mimeType: img.mimeType,
      blob: new Blob([img.bytes.buffer.slice(img.bytes.byteOffset, img.bytes.byteOffset + img.bytes.byteLength) as ArrayBuffer], {
        type: img.mimeType,
      }),
      label: img.name,
    }));

  const summaryParts: string[] = [];
  if (parsedDocx.tablesCount > 0) {
    summaryParts.push(`${parsedDocx.tablesCount} table(s)`);
  }
  if (parsedDocx.mathExpressionsCount > 0) {
    summaryParts.push(`${parsedDocx.mathExpressionsCount} equation(s)`);
  }
  if (embeddedRendered.length > 0) {
    summaryParts.push(`${embeddedRendered.length} embedded image(s)`);
  }

  const attachment: ChatAttachment = {
    id: attachmentId,
    conversationId: context?.conversationId ?? null,
    messageId: null,
    projectId: context?.projectId ?? null,
    fileName: validated.sanitizedFileName,
    mimeType: validated.canonicalMimeType,
    type: 'docx',
    fileSizeBytes: validated.sizeBytes,
    extractedText: parsedDocx.extractedMarkdown.slice(0, 80_000),
    pageCount: parsedDocx.estimatedPageCount,
    isScannedOrVisual: embeddedRendered.length > 0,
    processingStatus: 'ready',
    errorMessage: null,
    createdAt: now,
    blob: canonicalBlob,
    tablesCount: parsedDocx.tablesCount,
    extractionSummaryNote:
      summaryParts.length > 0 ? `Extracted ${summaryParts.join(', ')}.` : null,
    renderedPageImages: embeddedRendered.length > 0 ? embeddedRendered : undefined,
  };

  return { attachment, chunks };
}

/**
 * Prepares the complete multimodal payload for a Gemini chat turn:
 * - Phase 6 direct image attachments
 * - Scanned PDF rendered pages & DOCX embedded images routed through Gemini Vision
 * - Current-turn PDF/DOCX extracted text with explicit page & failure notes
 * - Follow-up retrieval across previously attached conversation PDF/DOCX chunks
 * - Exact active attachmentTypes so Phase 4 PDF/DOCX/Math Vision rules trigger accurately.
 */
export async function prepareTurnMultimodalPayload(
  currentTurnAttachments: ReadonlyArray<ChatAttachment>,
  conversationAllAttachments: ReadonlyArray<ChatAttachment>,
  conversationDocChunks: ReadonlyArray<DocumentChunk>,
  userPrompt: string,
  extraProjectAttachments: ReadonlyArray<ChatAttachment> = []
): Promise<PreparedMultimodalTurnPayload> {
  const activeTypes = new Set<AttachmentType>();
  const currentTurnIds = new Set(currentTurnAttachments.map((a) => a.id));

  // 1. Direct image attachments on this turn
  const directImageAttachments = currentTurnAttachments.filter((a) => a.type === 'image');
  const inlineImages: InlineImagePayload[] =
    directImageAttachments.length > 0
      ? await prepareInlineImagesForGemini(directImageAttachments)
      : [];

  if (inlineImages.length > 0) {
    activeTypes.add('image');
  }

  // 2. Current-turn PDF & DOCX documents
  const documentContexts: DocumentContextPayload[] = [];
  const currentTurnDocs = currentTurnAttachments.filter(
    (a): a is ChatAttachment & { type: 'pdf' | 'docx' } => a.type === 'pdf' || a.type === 'docx'
  );

  for (const doc of currentTurnDocs) {
    activeTypes.add(doc.type);

    // Attach rendered scanned PDF pages or embedded DOCX diagrams within the 5-image cap
    if (doc.renderedPageImages && doc.renderedPageImages.length > 0) {
      for (const rendered of doc.renderedPageImages) {
        if (inlineImages.length >= MAX_IMAGES_PER_MESSAGE) break;
        const buf = new Uint8Array(await rendered.blob.arrayBuffer());
        const ext =
          rendered.mimeType === 'image/png'
            ? 'png'
            : rendered.mimeType === 'image/webp'
            ? 'webp'
            : 'jpg';
        const baseName = doc.fileName.replace(/\.[^.]+$/, '');
        inlineImages.push({
          fileName: `${baseName}_page_${rendered.pageNumber}.${ext}`,
          mimeType: rendered.mimeType,
          data: encodeBytesToBase64(buf),
        });
        activeTypes.add('image');
      }
    }

    // For large documents (>18k chars), include page-aware retrieved excerpts alongside intro/TOC
    const docChunks = conversationDocChunks.filter((c) => c.attachmentId === doc.id);
    let contentForTurn = doc.extractedText.trim();
    if (contentForTurn.length > 18_000 && docChunks.length > 0) {
      const retrieved = retrieveConversationDocumentContext(
        userPrompt || doc.fileName,
        [doc],
        docChunks,
        14_000
      );
      contentForTurn = retrieved || contentForTurn.slice(0, 18_000);
    } else {
      contentForTurn = contentForTurn.slice(0, 22_000);
    }

    documentContexts.push({
      fileName: doc.fileName,
      type: doc.type,
      pageCount: Math.max(1, doc.pageCount || 1),
      isScannedOrVisual: doc.isScannedOrVisual,
      content:
        contentForTurn ||
        (doc.isScannedOrVisual
          ? '[Scanned or image-heavy document. Inspect the attached rendered page image(s) visually in strict page order.]'
          : '[No readable text could be extracted from this document.]'),
      statusNote: doc.extractionSummaryNote ?? undefined,
    });
  }

  // 3. Follow-up retrieval for previously uploaded PDF/DOCX documents in this conversation
  const priorConversationDocs = conversationAllAttachments.filter(
    (a) => (a.type === 'pdf' || a.type === 'docx') && !currentTurnIds.has(a.id)
  );

  let conversationRetrievedContext: string | null = null;
  if (priorConversationDocs.length > 0) {
    const retrieved = retrieveConversationDocumentContext(
      userPrompt,
      priorConversationDocs,
      conversationDocChunks
    );
    if (retrieved) {
      conversationRetrievedContext = retrieved;
      for (const doc of priorConversationDocs) {
        activeTypes.add(doc.type);
      }
    }

    // If a follow-up question explicitly refers to a scanned prior PDF and we still have image slots,
    // attach rendered scanned page images matching requested page numbers (or first 2 scanned pages)
    if (inlineImages.length < MAX_IMAGES_PER_MESSAGE) {
      const requestedPageMatches = Array.from(
        userPrompt.matchAll(/(?:page|pg|p\.?)\s*#?\s*(\d{1,4})/gi)
      ).map((m) => Number.parseInt(m[1], 10));

      for (const doc of priorConversationDocs) {
        if (doc.type !== 'pdf' || !doc.renderedPageImages?.length) continue;
        const prioritized =
          requestedPageMatches.length > 0
            ? doc.renderedPageImages.filter((r) => requestedPageMatches.includes(r.pageNumber))
            : doc.isScannedOrVisual
            ? doc.renderedPageImages.slice(0, 2)
            : [];

        for (const rendered of prioritized) {
          if (inlineImages.length >= MAX_IMAGES_PER_MESSAGE) break;
          const buf = new Uint8Array(await rendered.blob.arrayBuffer());
          const ext = rendered.mimeType === 'image/png' ? 'png' : 'jpg';
          const baseName = doc.fileName.replace(/\.[^.]+$/, '');
          inlineImages.push({
            fileName: `${baseName}_page_${rendered.pageNumber}.${ext}`,
            mimeType: rendered.mimeType,
            data: encodeBytesToBase64(buf),
          });
          activeTypes.add('image');
        }
      }
    }
  }

  // 4. Include PDF/DOCX/image protocol flags when project reference files are active in a project chat
  for (const projFile of extraProjectAttachments) {
    if (projFile.processingStatus === 'ready') {
      if (projFile.type === 'pdf' || projFile.type === 'docx') {
        activeTypes.add(projFile.type);
      }
      // If a project has a scanned PDF with rendered page images and the user references it or asks about its pages,
      // make up to 2 scanned page images available to Gemini Vision when image slots remain
      if (
        projFile.type === 'pdf' &&
        projFile.isScannedOrVisual &&
        projFile.renderedPageImages?.length &&
        inlineImages.length < MAX_IMAGES_PER_MESSAGE
      ) {
        const requestedPageMatches = Array.from(
          userPrompt.matchAll(/(?:page|pg|p\.?)\s*#?\s*(\d{1,4})/gi)
        ).map((m) => Number.parseInt(m[1], 10));
        const selectedPages =
          requestedPageMatches.length > 0
            ? projFile.renderedPageImages.filter((r) =>
                requestedPageMatches.includes(r.pageNumber)
              )
            : projFile.renderedPageImages.slice(0, 2);

        for (const rendered of selectedPages) {
          if (inlineImages.length >= MAX_IMAGES_PER_MESSAGE) break;
          const buf = new Uint8Array(await rendered.blob.arrayBuffer());
          const ext = rendered.mimeType === 'image/png' ? 'png' : 'jpg';
          const baseName = projFile.fileName.replace(/\.[^.]+$/, '');
          inlineImages.push({
            fileName: `${baseName}_page_${rendered.pageNumber}.${ext}`,
            mimeType: rendered.mimeType,
            data: encodeBytesToBase64(buf),
          });
          activeTypes.add('image');
        }
      }
    }
  }

  return {
    images: inlineImages,
    documentContexts,
    conversationRetrievedContext,
    attachmentTypes: Array.from(activeTypes),
  };
}
