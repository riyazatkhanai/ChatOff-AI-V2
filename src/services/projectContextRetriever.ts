import type { AttachmentType, ChatAttachment, DocumentChunk } from '../types/chat.ts';

/**
 * On-device page-aware document chunk retrieval for Project Reference Files
 * and conversation-level PDF/DOCX follow-up questions.
 * Ported from android/app/src/main/java/com/chatoff/ai/documents/ProjectContextRetriever.kt
 * with deduplication, multi-document coverage, Urdu/Arabic + Latin tokenization,
 * page-number boost, and explicit partial/failure fallback reporting.
 */

export const MAX_PROJECT_CONTEXT_CHARS = 6_500;
export const MAX_PROJECT_CHUNKS = 5;
export const MAX_CONVERSATION_DOC_CONTEXT_CHARS = 14_000;
export const MAX_CONVERSATION_DOC_CHUNKS = 8;

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'what',
  'when',
  'where',
  'which',
  'about',
  'into',
  'your',
  'have',
  'has',
  'are',
  'was',
  'were',
  'can',
  'could',
  'would',
  'should',
  'please',
  'explain',
  'tell',
  'give',
  'make',
  'show',
  'how',
  'why',
  'who',
  'does',
  'did',
  'not',
  'but',
  'all',
  'any',
  'some',
  'more',
]);

function getAttachmentDisplayLabel(type: AttachmentType): string {
  switch (type) {
    case 'image':
      return 'Image';
    case 'pdf':
      return 'PDF';
    case 'docx':
      return 'Word';
  }
}

export function tokenizeProjectQuery(text: string): Set<string> {
  const parts = text.toLowerCase().split(/[^a-z0-9\u0600-\u06ff]+/);
  const result = new Set<string>();
  for (const part of parts) {
    if (part.length >= 2 && !STOP_WORDS.has(part)) {
      result.add(part);
    }
  }
  return result;
}

export function extractMentionedPageNumbers(query: string): Set<number> {
  const pages = new Set<number>();
  const regex = /(?:page|pages|pg|p\.?|صفحہ)\s*#?\s*(\d{1,4})/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(query)) !== null) {
    const parsed = Number.parseInt(match[1], 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      pages.add(parsed);
    }
  }
  return pages;
}

function isBroadOrComparisonQuery(query: string): boolean {
  const lower = query.toLowerCase();
  return /\b(summarize|summary|overview|compare|comparison|difference|differences|both|all documents|each document)\b/.test(
    lower
  );
}

function scoreChunk(
  chunk: DocumentChunk,
  fileName: string,
  queryTerms: Set<string>,
  requestedPages: Set<number>
): number {
  let score = 0;
  if (requestedPages.has(chunk.pageNumber)) {
    score += 12.0;
  }
  if (queryTerms.size === 0) return score;

  const lowerContent = chunk.content.toLowerCase();
  const lowerTitle = `${chunk.sectionTitle} ${fileName}`.toLowerCase();

  for (const term of queryTerms) {
    if (lowerTitle.includes(term)) {
      score += 4.0;
    }
    if (lowerContent.includes(term)) {
      let idx = 0;
      let hits = 0;
      while (hits < 6) {
        const found = lowerContent.indexOf(term, idx);
        if (found === -1) break;
        hits += 1;
        idx = found + term.length;
      }
      score += 1.5 + (hits - 1) * 0.5;
    }
  }
  return score;
}

function deduplicateChunks(chunks: ReadonlyArray<DocumentChunk>): DocumentChunk[] {
  const seen = new Set<string>();
  const unique: DocumentChunk[] = [];
  for (const chunk of chunks) {
    const normalizedContent = chunk.content.trim().replace(/\s+/g, ' ').slice(0, 320);
    const key = `${chunk.attachmentId}|${chunk.pageNumber}|${normalizedContent}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(chunk);
    }
  }
  return unique;
}

function selectRankedChunks(
  scopedChunks: ReadonlyArray<DocumentChunk>,
  fileMap: Map<string, ChatAttachment>,
  query: string,
  maxChunks: number
): DocumentChunk[] {
  const queryTerms = tokenizeProjectQuery(query);
  const requestedPages = extractMentionedPageNumbers(query);
  const uniqueChunks = deduplicateChunks(scopedChunks);

  const scored = uniqueChunks
    .map((chunk) => {
      const file = fileMap.get(chunk.attachmentId);
      const score = scoreChunk(chunk, file?.fileName ?? '', queryTerms, requestedPages);
      return { chunk, score };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.chunk.pageNumber - b.chunk.pageNumber;
    });

  const positiveMatches = scored.filter((item) => item.score > 0);
  const distinctAttachments = new Set(uniqueChunks.map((c) => c.attachmentId));
  const wantBalancedMultiDoc =
    distinctAttachments.size > 1 &&
    (isBroadOrComparisonQuery(query) || positiveMatches.length === 0);

  if (wantBalancedMultiDoc) {
    const picked: DocumentChunk[] = [];
    const pickedIds = new Set<string>();
    const pool = positiveMatches.length > 0 ? positiveMatches : scored;

    // First take the highest-ranked chunk from each document so multi-document comparisons see all files
    const seenFiles = new Set<string>();
    for (const item of pool) {
      if (picked.length >= maxChunks) break;
      if (!seenFiles.has(item.chunk.attachmentId)) {
        seenFiles.add(item.chunk.attachmentId);
        picked.push(item.chunk);
        pickedIds.add(item.chunk.id);
      }
    }

    // Fill remaining slots in score order
    for (const item of pool) {
      if (picked.length >= maxChunks) break;
      if (!pickedIds.has(item.chunk.id)) {
        picked.push(item.chunk);
        pickedIds.add(item.chunk.id);
      }
    }

    return picked;
  }

  if (positiveMatches.length > 0) {
    return positiveMatches.slice(0, maxChunks).map((item) => item.chunk);
  }

  return uniqueChunks.slice(0, Math.min(3, maxChunks));
}

function buildDiagnosticNotesForFiles(files: ReadonlyArray<ChatAttachment>): string {
  const notes: string[] = [];
  for (const file of files) {
    if (file.processingStatus === 'failed') {
      notes.push(
        `- ${file.fileName}: Extraction failed (${file.errorMessage || 'file could not be processed'}).`
      );
    } else if (file.failedPageNumbers && file.failedPageNumbers.length > 0) {
      notes.push(
        `- ${file.fileName}: Page(s) ${file.failedPageNumbers.join(', ')} could not be extracted.`
      );
    } else if (file.unrenderedScannedPageNumbers && file.unrenderedScannedPageNumbers.length > 0) {
      notes.push(
        `- ${file.fileName}: Scanned page(s) ${file.unrenderedScannedPageNumbers.join(', ')} were not visually rendered inline.`
      );
    } else if (file.extractionSummaryNote && file.extractionSummaryNote.trim()) {
      notes.push(`- ${file.fileName}: ${file.extractionSummaryNote.trim()}`);
    }
  }
  return notes.length > 0 ? `\nEXTRACTION STATUS NOTES:\n${notes.join('\n')}` : '';
}

export function retrieveRelevantProjectContext(
  query: string,
  projectFiles: ReadonlyArray<ChatAttachment>,
  chunks: ReadonlyArray<DocumentChunk>,
  activeProjectId?: string | null,
  maxChars: number = MAX_PROJECT_CONTEXT_CHARS
): string {
  // Enforce strict active-project isolation when activeProjectId is supplied
  const scopedFiles = activeProjectId
    ? projectFiles.filter((file) => file.projectId === activeProjectId)
    : projectFiles;

  if (scopedFiles.length === 0) return '';

  const fileMap = new Map<string, ChatAttachment>();
  for (const file of scopedFiles) {
    fileMap.set(file.id, file);
  }

  const scopedChunks = chunks.filter((chunk) => {
    if (activeProjectId && chunk.projectId !== activeProjectId) return false;
    return fileMap.has(chunk.attachmentId);
  });

  const statusNotes = buildDiagnosticNotesForFiles(scopedFiles);

  if (scopedChunks.length === 0) {
    // Fallback to compact file summaries when chunks are not yet available (e.g. image files or failed extraction)
    const lines = scopedFiles.map((file) => {
      const label = getAttachmentDisplayLabel(file.type);
      if (file.processingStatus === 'failed') {
        return `- ${file.fileName} (${label}): [Extraction failed: ${file.errorMessage || 'unreadable file'}]`;
      }
      const snippet = (file.extractedText ?? '').slice(0, 400).trim();
      if (snippet.length > 0) {
        return `- ${file.fileName} (${label}): ${snippet}`;
      }
      const pages = Math.max(1, file.pageCount || 1);
      return `- ${file.fileName} (${label}, ${pages} page(s))`;
    });
    const fallback = lines.join('\n').trim();
    return fallback ? `PROJECT REFERENCE FILES:\n${fallback}` : '';
  }

  const selected = selectRankedChunks(scopedChunks, fileMap, query, MAX_PROJECT_CHUNKS);

  let output =
    'RELEVANT PROJECT REFERENCE EXCERPTS (cite file names and page numbers when answering):\n';

  const reservedForNotes = statusNotes ? statusNotes.length + 2 : 0;

  for (const chunk of selected) {
    const fileName = fileMap.get(chunk.attachmentId)?.fileName ?? 'Project File';
    let sectionHeader = `\n[Source: ${fileName}`;
    if (chunk.pageNumber > 0) {
      sectionHeader += ` · Page ${chunk.pageNumber}`;
    }
    if (chunk.sectionTitle.trim() && chunk.sectionTitle.trim() !== `Page ${chunk.pageNumber}`) {
      sectionHeader += ` · ${chunk.sectionTitle.trim().slice(0, 60)}`;
    }
    sectionHeader += ']\n';

    const remaining = maxChars - reservedForNotes - output.length - sectionHeader.length;
    if (remaining < 180) break;

    const body = chunk.content.trim().slice(0, remaining);
    output += `${sectionHeader}${body}\n`;
  }

  if (statusNotes) {
    output += statusNotes;
  }

  return output.trim();
}

/**
 * Retrieves relevant page-aware document excerpts across PDF and DOCX files attached
 * in the current conversation so follow-up questions ("Explain page 12", "Compare both
 * documents", "Find the definition...") stay grounded without re-uploading files.
 */
export function retrieveConversationDocumentContext(
  query: string,
  conversationDocFiles: ReadonlyArray<ChatAttachment>,
  chunks: ReadonlyArray<DocumentChunk>,
  maxChars: number = MAX_CONVERSATION_DOC_CONTEXT_CHARS
): string {
  const docFiles = conversationDocFiles.filter(
    (file) => file.type === 'pdf' || file.type === 'docx'
  );
  if (docFiles.length === 0) return '';

  const fileMap = new Map<string, ChatAttachment>();
  for (const file of docFiles) {
    fileMap.set(file.id, file);
  }

  const scopedChunks = chunks.filter((chunk) => fileMap.has(chunk.attachmentId));
  const statusNotes = buildDiagnosticNotesForFiles(docFiles);

  if (scopedChunks.length === 0) {
    const lines = docFiles.map((file) => {
      const label = getAttachmentDisplayLabel(file.type);
      const pages = Math.max(1, file.pageCount || 1);
      const snippet = (file.extractedText ?? '').trim().slice(0, 1800);
      if (snippet) {
        return `[Conversation Document: ${file.fileName} (${label}, ${pages} page(s))]\n${snippet}`;
      }
      return `[Conversation Document: ${file.fileName} (${label}, ${pages} page(s)) — no selectable text extracted]`;
    });
    return `${lines.join('\n\n')}${statusNotes}`.trim().slice(0, maxChars);
  }

  const selected = selectRankedChunks(
    scopedChunks,
    fileMap,
    query,
    MAX_CONVERSATION_DOC_CHUNKS
  );

  let output =
    'CONVERSATION DOCUMENT EXCERPTS FROM PREVIOUSLY ATTACHED FILES (cite file names, page numbers, and section headings accurately; never invent missing pages or content):\n';

  const reservedForNotes = statusNotes ? statusNotes.length + 2 : 0;

  for (const chunk of selected) {
    const file = fileMap.get(chunk.attachmentId);
    const fileName = file?.fileName ?? 'Document';
    let sectionHeader = `\n[Source: ${fileName}`;
    if (chunk.pageNumber > 0) {
      sectionHeader += ` · Page ${chunk.pageNumber}`;
    }
    if (chunk.sectionTitle.trim() && chunk.sectionTitle.trim() !== `Page ${chunk.pageNumber}`) {
      sectionHeader += ` · ${chunk.sectionTitle.trim().slice(0, 60)}`;
    }
    sectionHeader += ']\n';

    const remaining = maxChars - reservedForNotes - output.length - sectionHeader.length;
    if (remaining < 180) break;

    const body = chunk.content.trim().slice(0, remaining);
    output += `${sectionHeader}${body}\n`;
  }

  if (statusNotes) {
    output += statusNotes;
  }

  return output.trim();
}
