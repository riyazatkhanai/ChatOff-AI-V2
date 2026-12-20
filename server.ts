import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import http, { type IncomingMessage } from 'http';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  type LiveServerMessage,
  type Session,
} from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import {
  CHATOFF_ERROR_MESSAGES,
  mapChatoffError,
} from './src/services/chatoffBranding.ts';
import {
  APPROVED_CHAT_PROMPTS,
  VALID_ATTACHMENT_TYPES,
  composeSystemInstruction,
  resolveCanonicalChatType,
} from './src/services/promptCompositionEngine.ts';
import {
  LIVE_API_VERSION,
  LIVE_GEMINI_MODEL,
  MAX_CONCURRENT_LIVE_SESSIONS_PER_IP,
  MAX_LIVE_AUDIO_BASE64_CHARS,
  MAX_LIVE_AUDIO_CHUNKS_PER_SEC,
  MAX_LIVE_SESSION_DURATION_MS,
  parsePcmSampleRate,
  validateLiveStartPayload,
} from './src/services/liveVoiceProtocol.ts';
import {
  MAX_IMAGES_PER_MESSAGE,
  MAX_IMAGE_BYTES,
  SUPPORTED_IMAGE_MIME_TYPES,
  validateServerImageAttachments,
  type ValidatedServerImage,
} from './src/services/imageSecurityGuard.ts';
import {
  MAX_ATTACHMENTS_PER_MESSAGE,
  MAX_DOCX_BYTES,
  MAX_PDF_BYTES,
  validateDocumentBytes,
} from './src/services/documentSecurityGuard.ts';
import { validateAndBuildToolkitPrompt } from './src/services/teacherToolkitPrompts.ts';
import { validateAndBuildStudyNotesPrompt } from './src/services/studentStudyNotesPrompts.ts';
import {
  buildCompanionSystemInstruction,
  buildQuizTestPrompt,
  buildQuizTestSystemInstruction,
  buildShortAnswerGradingPrompt,
  COMPANION_STUDY_MODES,
  parseAndValidateTestPaper,
  parseShortAnswerGrades,
  type CompanionContext,
  type CompanionStudyMode,
  type ShortAnswerGradingItem,
} from './src/services/studentZoneEngine.ts';
import type {
  LearningLanguageId,
  QuizQuestionTypeId,
  ValidatedQuizTestConfig,
} from './src/data/studentLearningZone.ts';
import type { AttachmentType } from './src/types/chat.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load local env files without overriding host-injected secrets (AI Studio / Render / Cloud Run)
for (const envFile of [
  path.join(__dirname, '.env.local'),
  path.join(__dirname, '.env'),
  path.resolve(process.cwd(), '.env.local'),
  path.resolve(process.cwd(), '.env'),
]) {
  if (fs.existsSync(envFile)) {
    dotenv.config({ path: envFile, override: false });
  }
}

function isExplicitDevMode(): boolean {
  return (
    process.env.NODE_ENV === 'development' ||
    process.env.npm_lifecycle_event === 'dev'
  );
}

function resolveListenPort(): number {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--port' && i + 1 < args.length) {
      const parsed = Number(args[i + 1]);
      if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
        return parsed;
      }
    } else if (arg.startsWith('--port=')) {
      const parsed = Number(arg.slice('--port='.length));
      if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
        return parsed;
      }
    }
  }
  if (isExplicitDevMode()) {
    return 3000;
  }
  const envPort = Number(process.env.PORT || 3000);
  return Number.isInteger(envPort) && envPort > 0 && envPort <= 65535 ? envPort : 3000;
}

function resolveListenHost(): string {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--host' && i + 1 < args.length && args[i + 1].trim()) {
      return args[i + 1].trim();
    } else if (arg.startsWith('--host=') && arg.slice('--host='.length).trim()) {
      return arg.slice('--host='.length).trim();
    }
  }
  return '0.0.0.0';
}

function isHmrDisabled(): boolean {
  const raw = (process.env.DISABLE_HMR ?? '').trim().toLowerCase();
  return raw === 'true' || raw === '1';
}

const PORT = resolveListenPort();
const HOST = resolveListenHost();
const DEFAULT_GEMINI_MODEL = 'gemini-3.1-flash-lite';

// Strictly verified free-tier Gemini Flash models only (paid-only and deprecated models are blocked)
const ALLOWED_FREE_TIER_FLASH_MODELS = new Set([
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-4-hydrogen',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
]);

const PAID_ONLY_OR_DEPRECATED_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
  'gemini-4-carbon',
  'gemini-4-neon',
  'gemini-4-argon',
  'gemini-3-pro-image',
  'gemini-nano-banana-2.1',
  'gemini-3.1-flash-lite-image',
  'gemini-omni-1.2-flash',
  'genie-4',
  'lyria-3-clip-preview',
  'lyria-3-pro-preview',
]);

interface GeminiErrorDiagnostics {
  status: number;
  upstreamStatus?: number;
  code: string;
  googleStatus?: string;
  reason?: string;
  detail?: string;
  message: string;
}

interface VerifiedModelInfo {
  checked: boolean;
  authenticated: boolean;
  selectedModel: string;
  modelFoundInCatalog: boolean;
  supportsGenerateContent: boolean;
  availableFreeFlashModels: string[];
  error?: string;
  authError?: GeminiErrorDiagnostics;
}

let cachedModelVerification: VerifiedModelInfo = {
  checked: false,
  authenticated: false,
  selectedModel: DEFAULT_GEMINI_MODEL,
  modelFoundInCatalog: false,
  supportsGenerateContent: false,
  availableFreeFlashModels: [],
};

function resolveConfiguredModel(): string {
  const raw = (process.env.GEMINI_MODEL || '').trim().toLowerCase();
  if (
    !raw ||
    PAID_ONLY_OR_DEPRECATED_MODELS.has(raw) ||
    !ALLOWED_FREE_TIER_FLASH_MODELS.has(raw)
  ) {
    return DEFAULT_GEMINI_MODEL;
  }
  return raw;
}

interface HistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

export interface ValidatedDocumentContext {
  fileName: string;
  type: 'pdf' | 'docx';
  pageCount: number;
  isScannedOrVisual: boolean;
  content: string;
  statusNote?: string;
}

export interface ValidatedChatRequest {
  chatType: string;
  systemInstruction: string;
  message: string;
  history: HistoryItem[];
  images: ValidatedServerImage[];
  documentContexts: ValidatedDocumentContext[];
  conversationRetrievedContext: string;
}

export type GeminiContentPart =
  | { text: string }
  | { inlineData: { data: string; mimeType: string } };

export interface GeminiContentTurn {
  role: 'user' | 'model';
  parts: GeminiContentPart[];
}

const DEFAULT_IMAGE_ONLY_PROMPT =
  'Please analyze the attached file(s) clearly and helpfully.';

const MAX_MESSAGE_CHARS = 8_000;
const MAX_HISTORY_TURNS = 30;
const MAX_HISTORY_ITEM_CHARS = 8_000;
const MAX_PROJECT_INSTRUCTIONS_CHARS = 4_000;
const MAX_PROJECT_CONTEXT_CHARS = 7_500;
const MAX_DOCUMENT_CONTEXTS_PER_TURN = MAX_ATTACHMENTS_PER_MESSAGE;
const MAX_SINGLE_DOCUMENT_CONTEXT_CHARS = 24_000;
const MAX_TOTAL_DOCUMENT_CONTEXT_CHARS = 45_000;
const MAX_CONVERSATION_DOC_CONTEXT_CHARS = 16_000;
const RATE_LIMIT_WINDOW_MS = 60_000;
// Safe free-tier default: 12 requests per minute per client IP (within Gemini free-tier RPM limits)
const DEFAULT_FREE_TIER_RATE_LIMIT_RPM = 12;
const parsedRpm = Number(process.env.RATE_LIMIT_RPM);
const RATE_LIMIT_MAX_REQUESTS =
  Number.isFinite(parsedRpm) && parsedRpm >= 5 && parsedRpm <= 15
    ? Math.floor(parsedRpm)
    : DEFAULT_FREE_TIER_RATE_LIMIT_RPM;

const rateLimitStore = new Map<string, number[]>();

function isRateLimited(clientKey: string): { limited: boolean; retryAfterSec: number } {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const timestamps = (rateLimitStore.get(clientKey) ?? []).filter((t) => t > windowStart);

  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    rateLimitStore.set(clientKey, timestamps);
    return { limited: true, retryAfterSec };
  }

  timestamps.push(now);
  rateLimitStore.set(clientKey, timestamps);

  // Periodic cleanup to keep memory bounded
  if (rateLimitStore.size > 1000) {
    for (const [k, list] of rateLimitStore.entries()) {
      if (list.every((t) => t <= windowStart)) {
        rateLimitStore.delete(k);
      }
    }
  }
  return { limited: false, retryAfterSec: 0 };
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function validateChatRequest(
  body: unknown
): { ok: true; value: ValidatedChatRequest } | { ok: false; error: string; code?: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const record = body as Record<string, unknown>;
  const canonicalType = resolveCanonicalChatType(record.chatType);
  if (!canonicalType) {
    return {
      ok: false,
      error: 'Invalid chatType. Must be one of the seven approved CHATOFF AI chat options.',
    };
  }

  // Authoritative server-side re-validation of attached images (magic bytes, MIME/extension, size, count)
  const imageValidation = validateServerImageAttachments(record.images);
  if (!imageValidation.ok) {
    return {
      ok: false,
      code: imageValidation.code,
      error: imageValidation.error,
    };
  }
  const validatedImages = imageValidation.value;

  // Validate structured PDF / DOCX document context blocks (bounded size & count)
  const validatedDocuments: ValidatedDocumentContext[] = [];
  if (record.documentContexts !== undefined && record.documentContexts !== null) {
    if (!Array.isArray(record.documentContexts)) {
      return { ok: false, error: 'documentContexts must be an array.' };
    }
    if (record.documentContexts.length > MAX_DOCUMENT_CONTEXTS_PER_TURN) {
      return {
        ok: false,
        code: 'TOO_MANY_ATTACHMENTS',
        error: `You can attach up to ${MAX_DOCUMENT_CONTEXTS_PER_TURN} files per message.`,
      };
    }

    let remainingChars = MAX_TOTAL_DOCUMENT_CONTEXT_CHARS;
    for (const item of record.documentContexts) {
      if (!item || typeof item !== 'object') continue;
      const doc = item as Record<string, unknown>;
      const docType = doc.type === 'pdf' ? 'pdf' : doc.type === 'docx' ? 'docx' : null;
      const rawName = typeof doc.fileName === 'string' ? doc.fileName.trim() : '';
      const safeName = rawName.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').slice(0, 120);
      const rawContent = typeof doc.content === 'string' ? doc.content.trim() : '';
      const statusNote =
        typeof doc.statusNote === 'string' ? doc.statusNote.trim().slice(0, 500) : undefined;
      const pageCount =
        typeof doc.pageCount === 'number' && Number.isFinite(doc.pageCount) && doc.pageCount > 0
          ? Math.min(2000, Math.floor(doc.pageCount))
          : 1;
      const isScannedOrVisual = Boolean(doc.isScannedOrVisual);

      if (!docType || !safeName) {
        return {
          ok: false,
          code: 'INVALID_DOCUMENT_CONTEXT',
          error: 'Each attached document must include a valid fileName and type (pdf or docx).',
        };
      }

      if (remainingChars <= 0) break;
      const clippedContent = rawContent.slice(
        0,
        Math.min(MAX_SINGLE_DOCUMENT_CONTEXT_CHARS, remainingChars)
      );
      remainingChars -= clippedContent.length;

      validatedDocuments.push({
        fileName: safeName,
        type: docType,
        pageCount,
        isScannedOrVisual,
        content: clippedContent,
        statusNote: statusNote || undefined,
      });
    }
  }

  const conversationRetrievedContext =
    typeof record.conversationRetrievedContext === 'string'
      ? record.conversationRetrievedContext.trim().slice(0, MAX_CONVERSATION_DOC_CONTEXT_CHARS)
      : '';

  const rawMessage = typeof record.message === 'string' ? record.message.trim() : '';
  if (!rawMessage && validatedImages.length === 0 && validatedDocuments.length === 0) {
    return { ok: false, error: 'Message cannot be empty.' };
  }
  if (rawMessage.length > MAX_MESSAGE_CHARS) {
    return {
      ok: false,
      error: `Message exceeds the maximum length of ${MAX_MESSAGE_CHARS} characters.`,
    };
  }
  const effectiveMessage = rawMessage || DEFAULT_IMAGE_ONLY_PROMPT;

  const sanitizedHistory: HistoryItem[] = [];
  if (Array.isArray(record.history)) {
    const recent = record.history.slice(-MAX_HISTORY_TURNS);
    for (const item of recent) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Record<string, unknown>;
      const role = entry.role === 'user' ? 'user' : entry.role === 'assistant' ? 'assistant' : null;
      const content = typeof entry.content === 'string' ? entry.content.trim() : '';
      if (role && content) {
        sanitizedHistory.push({
          role,
          content: content.slice(0, MAX_HISTORY_ITEM_CHARS),
        });
      }
    }
  }

  const projectInstructions =
    typeof record.projectInstructions === 'string'
      ? record.projectInstructions.trim().slice(0, MAX_PROJECT_INSTRUCTIONS_CHARS)
      : '';

  const projectRetrievedContext =
    typeof record.projectRetrievedContext === 'string'
      ? record.projectRetrievedContext.trim().slice(0, MAX_PROJECT_CONTEXT_CHARS)
      : '';

  const attachmentTypes: AttachmentType[] = [];
  if (Array.isArray(record.attachmentTypes)) {
    for (const item of record.attachmentTypes) {
      if (typeof item === 'string') {
        const lower = item.trim().toLowerCase() as AttachmentType;
        if (VALID_ATTACHMENT_TYPES.has(lower) && !attachmentTypes.includes(lower)) {
          attachmentTypes.push(lower);
        }
      }
    }
  }
  if (validatedImages.length > 0 && !attachmentTypes.includes('image')) {
    attachmentTypes.push('image');
  }
  for (const doc of validatedDocuments) {
    if (!attachmentTypes.includes(doc.type)) {
      attachmentTypes.push(doc.type);
    }
  }

  const systemInstruction = composeSystemInstruction({
    subjectId: canonicalType,
    projectInstructions: projectInstructions || null,
    attachmentTypes,
    projectRetrievedContext: projectRetrievedContext || null,
  });

  return {
    ok: true,
    value: {
      chatType: canonicalType,
      systemInstruction,
      message: effectiveMessage,
      history: sanitizedHistory,
      images: validatedImages,
      documentContexts: validatedDocuments,
      conversationRetrievedContext,
    },
  };
}

export function buildGeminiContents(
  history: HistoryItem[],
  latestMessage: string,
  images: ReadonlyArray<ValidatedServerImage> = [],
  documentContexts: ReadonlyArray<ValidatedDocumentContext> = [],
  conversationRetrievedContext = ''
): GeminiContentTurn[] {
  const contents: GeminiContentTurn[] = [];
  for (const turn of history) {
    contents.push({
      role: turn.role === 'user' ? 'user' : 'model',
      parts: [{ text: turn.content }],
    });
  }

  const userParts: GeminiContentPart[] = [];
  for (const img of images) {
    userParts.push({
      inlineData: {
        data: img.data,
        mimeType: img.mimeType,
      },
    });
  }

  for (const doc of documentContexts) {
    const label = doc.type === 'pdf' ? 'Uploaded PDF Document' : 'Uploaded Microsoft Word Document (.docx)';
    const headerMeta = `${doc.fileName} · ${doc.pageCount} ${doc.pageCount === 1 ? 'page' : 'pages'}${doc.isScannedOrVisual ? ' · contains visual/scanned content' : ''}`;
    const noteLine = doc.statusNote ? `\nStatus: ${doc.statusNote}` : '';
    const bodyText = doc.content || '[No selectable text extracted.]';
    userParts.push({
      text: `[${label}: ${headerMeta}]${noteLine}\n\n${bodyText}`,
    });
  }

  if (conversationRetrievedContext.trim()) {
    userParts.push({
      text: conversationRetrievedContext.trim(),
    });
  }

  userParts.push({ text: latestMessage });

  contents.push({
    role: 'user',
    parts: userParts,
  });
  return contents;
}

const PLACEHOLDER_API_KEYS = new Set([
  'MY_GEMINI_API_KEY',
  'YOUR_GEMINI_API_KEY',
  'your-server-side-key',
  'your-server-side-free-tier-key',
]);

function isUsableApiKey(raw: string | undefined): boolean {
  const trimmed = raw?.trim();
  return Boolean(trimmed && !PLACEHOLDER_API_KEYS.has(trimmed));
}

function classifyKeyFormat(raw: string | null): {
  keyFormat: 'google_api_key' | 'aistudio_platform_token' | 'oauth_access_token' | 'unknown_format' | 'none';
  containsWhitespaceOrQuotes: boolean;
} {
  if (!raw) {
    return { keyFormat: 'none', containsWhitespaceOrQuotes: false };
  }
  const containsWhitespaceOrQuotes = /[\s"']/.test(raw);
  if (raw.startsWith('AIza')) {
    return { keyFormat: 'google_api_key', containsWhitespaceOrQuotes };
  }
  if (raw.startsWith('AQ.')) {
    return { keyFormat: 'aistudio_platform_token', containsWhitespaceOrQuotes };
  }
  if (raw.startsWith('ya29.')) {
    return { keyFormat: 'oauth_access_token', containsWhitespaceOrQuotes };
  }
  return { keyFormat: 'unknown_format', containsWhitespaceOrQuotes };
}

function getApiKeyDiagnostics() {
  const geminiPresent = isUsableApiKey(process.env.GEMINI_API_KEY);
  const googlePresent = isUsableApiKey(process.env.GOOGLE_API_KEY);
  const apiKeyPresent = isUsableApiKey(process.env.API_KEY);
  const resolvedKeySource = geminiPresent
    ? 'GEMINI_API_KEY'
    : googlePresent
      ? 'GOOGLE_API_KEY'
      : apiKeyPresent
        ? 'API_KEY'
        : 'none';
  const resolvedKey = resolveServerApiKey();
  const formatInfo = classifyKeyFormat(resolvedKey);
  return {
    GEMINI_API_KEY_present: geminiPresent,
    GOOGLE_API_KEY_present: googlePresent,
    API_KEY_present: apiKeyPresent,
    resolvedKeySource,
    keyFormat: formatInfo.keyFormat,
    containsWhitespaceOrQuotes: formatInfo.containsWhitespaceOrQuotes,
  };
}

function resolveServerApiKey(): string | null {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.API_KEY,
  ];
  for (const raw of candidates) {
    if (isUsableApiKey(raw)) {
      return raw!.trim();
    }
  }
  return null;
}

let cachedGeminiClient: GoogleGenAI | null = null;
let cachedGeminiClientKey: string | null = null;
let cachedGeminiLiveClient: GoogleGenAI | null = null;
let cachedGeminiLiveClientKey: string | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = resolveServerApiKey();
  if (!apiKey) {
    return null;
  }
  if (cachedGeminiClient && cachedGeminiClientKey === apiKey) {
    return cachedGeminiClient;
  }
  cachedGeminiClientKey = apiKey;
  cachedGeminiClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return cachedGeminiClient;
}

/**
 * Dedicated module-scope Live API client configured with apiVersion: "v1beta"
 * (BidiGenerateContent is v1beta-only; SDK 3.x defaults to v1).
 */
function getGeminiLiveClient(): GoogleGenAI | null {
  const apiKey = resolveServerApiKey();
  if (!apiKey) {
    return null;
  }
  if (cachedGeminiLiveClient && cachedGeminiLiveClientKey === apiKey) {
    return cachedGeminiLiveClient;
  }
  cachedGeminiLiveClientKey = apiKey;
  cachedGeminiLiveClient = new GoogleGenAI({
    apiKey,
    apiVersion: LIVE_API_VERSION,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return cachedGeminiLiveClient;
}

function sanitizeErrorText(input: string): string {
  return input
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_API_KEY]')
    .replace(/AQ\.[0-9A-Za-z._-]{10,}/g, '[REDACTED_TOKEN]')
    .replace(/ya29\.[0-9A-Za-z._-]{10,}/g, '[REDACTED_TOKEN]')
    .replace(/(key=)[^&\s"']+/gi, '$1[REDACTED]')
    .replace(/(Bearer\s+)[0-9A-Za-z._-]+/gi, '$1[REDACTED]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 320);
}

interface ParsedGoogleApiError {
  upstreamStatus?: number;
  googleStatus?: string;
  reason?: string;
  upstreamMessage: string;
}

function extractGoogleApiError(err: unknown): ParsedGoogleApiError {
  const rawMessage = err instanceof Error ? err.message : String(err);
  let upstreamStatus =
    typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : undefined;
  let googleStatus: string | undefined;
  let reason: string | undefined;
  let upstreamMessage = rawMessage;

  const jsonStart = rawMessage.indexOf('{');
  const jsonEnd = rawMessage.lastIndexOf('}');
  if (jsonStart !== -1 && jsonEnd > jsonStart) {
    try {
      const parsed = JSON.parse(rawMessage.slice(jsonStart, jsonEnd + 1)) as {
        error?: {
          code?: number;
          message?: string;
          status?: string;
          details?: Array<{
            reason?: string;
            metadata?: Record<string, string>;
          }>;
        };
      };
      const apiErr = parsed?.error;
      if (apiErr && typeof apiErr === 'object') {
        if (typeof apiErr.code === 'number') {
          upstreamStatus = apiErr.code;
        }
        if (typeof apiErr.status === 'string' && apiErr.status.trim()) {
          googleStatus = apiErr.status.trim();
        }
        if (typeof apiErr.message === 'string' && apiErr.message.trim()) {
          upstreamMessage = apiErr.message.trim();
        }
        if (Array.isArray(apiErr.details)) {
          for (const item of apiErr.details) {
            if (item && typeof item.reason === 'string' && item.reason.trim()) {
              reason = item.reason.trim();
              break;
            }
          }
        }
      }
    } catch {
      // Keep raw message when it is not JSON-formatted
    }
  }

  return {
    upstreamStatus,
    googleStatus,
    reason,
    upstreamMessage: sanitizeErrorText(upstreamMessage),
  };
}

function mapGeminiError(err: unknown): GeminiErrorDiagnostics {
  const parsed = extractGoogleApiError(err);
  const { upstreamStatus, googleStatus, reason, upstreamMessage } = parsed;
  const lower = `${googleStatus ?? ''} ${reason ?? ''} ${upstreamMessage}`.toLowerCase();
  const keyDiag = getApiKeyDiagnostics();

  if (
    upstreamStatus === 429 ||
    googleStatus === 'RESOURCE_EXHAUSTED' ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota')
  ) {
    return {
      status: 429,
      upstreamStatus: upstreamStatus ?? 429,
      code: 'QUOTA_EXCEEDED',
      googleStatus: googleStatus ?? 'RESOURCE_EXHAUSTED',
      reason,
      detail: upstreamMessage,
      message: CHATOFF_ERROR_MESSAGES.quota_reached,
    };
  }

  if (
    reason === 'API_KEY_INVALID' ||
    reason === 'API_KEY_EXPIRED' ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('api key expired')
  ) {
    return {
      status: 401,
      upstreamStatus: upstreamStatus ?? 400,
      code: 'API_KEY_INVALID',
      googleStatus: googleStatus ?? 'INVALID_ARGUMENT',
      reason: reason ?? 'API_KEY_INVALID',
      detail: upstreamMessage,
      message: CHATOFF_ERROR_MESSAGES.auth_or_config,
    };
  }

  if (
    reason === 'API_KEY_HTTP_REFERRER_BLOCKED' ||
    lower.includes('referer') ||
    lower.includes('referrer')
  ) {
    return {
      status: 403,
      upstreamStatus: upstreamStatus ?? 403,
      code: 'API_KEY_RESTRICTED',
      googleStatus: googleStatus ?? 'PERMISSION_DENIED',
      reason: reason ?? 'API_KEY_HTTP_REFERRER_BLOCKED',
      detail: upstreamMessage,
      message: CHATOFF_ERROR_MESSAGES.auth_or_config,
    };
  }

  if (
    reason === 'API_KEY_IP_ADDRESS_BLOCKED' ||
    reason === 'API_KEY_SERVICE_BLOCKED' ||
    reason === 'API_KEY_ANDROID_APP_BLOCKED' ||
    reason === 'API_KEY_IOS_APP_BLOCKED' ||
    lower.includes('ip address') ||
    lower.includes('not authorized to use this service') ||
    lower.includes('api_key_service_blocked') ||
    lower.includes('api key restrictions')
  ) {
    return {
      status: 403,
      upstreamStatus: upstreamStatus ?? 403,
      code: 'API_KEY_RESTRICTED',
      googleStatus: googleStatus ?? 'PERMISSION_DENIED',
      reason: reason ?? 'API_KEY_RESTRICTED',
      detail: upstreamMessage,
      message: CHATOFF_ERROR_MESSAGES.auth_or_config,
    };
  }

  if (
    reason === 'SERVICE_DISABLED' ||
    lower.includes('service_disabled') ||
    lower.includes('has not been used in project') ||
    lower.includes('it is disabled') ||
    lower.includes('api has not been enabled')
  ) {
    return {
      status: 403,
      upstreamStatus: upstreamStatus ?? 403,
      code: 'API_NOT_ENABLED',
      googleStatus: googleStatus ?? 'PERMISSION_DENIED',
      reason: reason ?? 'SERVICE_DISABLED',
      detail: upstreamMessage,
      message: CHATOFF_ERROR_MESSAGES.auth_or_config,
    };
  }

  if (
    reason === 'CONSUMER_SUSPENDED' ||
    reason === 'CONSUMER_INVALID' ||
    reason === 'BILLING_DISABLED' ||
    lower.includes('location is not supported') ||
    lower.includes('consumer_suspended')
  ) {
    return {
      status: 403,
      upstreamStatus: upstreamStatus ?? 403,
      code: 'PROJECT_OR_REGION_BLOCKED',
      googleStatus: googleStatus ?? 'PERMISSION_DENIED',
      reason,
      detail: upstreamMessage,
      message: CHATOFF_ERROR_MESSAGES.region_unavailable,
    };
  }

  if (upstreamStatus === 404 || googleStatus === 'NOT_FOUND') {
    return {
      status: 404,
      upstreamStatus: 404,
      code: 'MODEL_NOT_FOUND',
      googleStatus: googleStatus ?? 'NOT_FOUND',
      reason,
      detail: `${resolveConfiguredModel()}: ${upstreamMessage}`,
      message: CHATOFF_ERROR_MESSAGES.service_unavailable,
    };
  }

  if (
    upstreamStatus === 401 ||
    upstreamStatus === 403 ||
    googleStatus === 'PERMISSION_DENIED' ||
    googleStatus === 'UNAUTHENTICATED' ||
    lower.includes('permission_denied') ||
    lower.includes('unauthenticated') ||
    lower.includes('unauthorized')
  ) {
    const isModelDenied = lower.includes('model') && (lower.includes('access') || lower.includes('permission'));
    const tokenHint =
      keyDiag.keyFormat === 'aistudio_platform_token'
        ? 'aistudio_platform_token'
        : keyDiag.keyFormat === 'oauth_access_token'
          ? 'oauth_access_token'
          : keyDiag.containsWhitespaceOrQuotes
            ? 'whitespace_or_quotes'
            : '';

    return {
      status: upstreamStatus === 401 ? 401 : 403,
      upstreamStatus: upstreamStatus ?? 403,
      code: isModelDenied ? 'MODEL_ACCESS_DENIED' : 'AUTH_ERROR',
      googleStatus: googleStatus ?? (upstreamStatus === 401 ? 'UNAUTHENTICATED' : 'PERMISSION_DENIED'),
      reason,
      detail: [tokenHint, upstreamMessage].filter(Boolean).join(' | '),
      message: CHATOFF_ERROR_MESSAGES.auth_or_config,
    };
  }

  if (upstreamStatus === 503 || lower.includes('503') || lower.includes('unavailable') || lower.includes('overloaded')) {
    return {
      status: 503,
      upstreamStatus: 503,
      code: 'SERVICE_UNAVAILABLE',
      googleStatus,
      reason,
      detail: upstreamMessage,
      message: lower.includes('overloaded') || lower.includes('busy')
        ? CHATOFF_ERROR_MESSAGES.service_busy
        : CHATOFF_ERROR_MESSAGES.service_unavailable,
    };
  }

  if (lower.includes('timeout') || lower.includes('aborted')) {
    return {
      status: 504,
      upstreamStatus: 504,
      code: 'TIMEOUT',
      googleStatus,
      reason,
      detail: upstreamMessage,
      message: CHATOFF_ERROR_MESSAGES.timeout,
    };
  }

  return {
    status: 500,
    upstreamStatus,
    code: 'INTERNAL_ERROR',
    googleStatus,
    reason,
    detail: upstreamMessage,
    message: mapChatoffError({ statusCode: 500, rawMessage: upstreamMessage }).userMessage,
  };
}

function formatErrorLogSummary(mapped: GeminiErrorDiagnostics): string {
  const parts = [
    `http=${mapped.status}`,
    mapped.upstreamStatus !== undefined ? `upstreamHttp=${mapped.upstreamStatus}` : null,
    `code=${mapped.code}`,
    mapped.googleStatus ? `googleStatus=${mapped.googleStatus}` : null,
    mapped.reason ? `reason=${mapped.reason}` : null,
  ].filter(Boolean);
  return `${parts.join(', ')}${mapped.detail ? ` | detail="${mapped.detail}"` : ''}`;
}

async function verifyAvailableModels(): Promise<VerifiedModelInfo> {
  const ai = getGeminiClient();
  const preferred = resolveConfiguredModel();
  if (!ai) {
    cachedModelVerification = {
      checked: true,
      authenticated: false,
      selectedModel: preferred,
      modelFoundInCatalog: false,
      supportsGenerateContent: false,
      availableFreeFlashModels: [],
      error: 'GEMINI_API_KEY is not configured.',
    };
    return cachedModelVerification;
  }

  try {
    const pager = await ai.models.list({ config: { pageSize: 100 } });
    const catalogModels: Array<{ id: string; supportsGenerateContent: boolean }> = [];
    for await (const m of pager) {
      const id = (m.name || '').replace(/^models\//, '').trim().toLowerCase();
      const actions = Array.isArray(m.supportedActions) ? m.supportedActions : [];
      const supportsGenerateContent =
        actions.length === 0 ||
        actions.some((a) => a.toLowerCase().includes('generatecontent'));
      if (id) {
        catalogModels.push({ id, supportsGenerateContent });
      }
    }

    const freeFlashAvailable = catalogModels
      .filter((m) => ALLOWED_FREE_TIER_FLASH_MODELS.has(m.id) && m.supportsGenerateContent)
      .map((m) => m.id);

    // Do not silently switch away from the configured model
    const exactMatch = catalogModels.find((m) => m.id === preferred);
    const modelFoundInCatalog = Boolean(exactMatch);
    const supportsGenerateContent = Boolean(exactMatch?.supportsGenerateContent);

    cachedModelVerification = {
      checked: true,
      authenticated: true,
      selectedModel: preferred,
      modelFoundInCatalog,
      supportsGenerateContent,
      availableFreeFlashModels: freeFlashAvailable,
      error: modelFoundInCatalog
        ? undefined
        : `Configured model "${preferred}" was not found in the API key's accessible Gemini catalog.`,
    };

    if (modelFoundInCatalog) {
      console.log(
        `[CHATOFF AI] Verified Gemini catalog: selected=${preferred}, freeFlash=[${freeFlashAvailable.join(', ')}]`
      );
    } else {
      console.warn(
        `[CHATOFF AI] Configured model "${preferred}" not listed for this API key (availableFreeFlash=[${freeFlashAvailable.join(', ')}]). Not silently switching models.`
      );
    }
    return cachedModelVerification;
  } catch (err) {
    const mapped = mapGeminiError(err);
    console.error(`[CHATOFF AI] Model list check error (${formatErrorLogSummary(mapped)})`);
    cachedModelVerification = {
      checked: true,
      authenticated: false,
      selectedModel: preferred,
      modelFoundInCatalog: false,
      supportsGenerateContent: false,
      availableFreeFlashModels: [],
      error: `${mapped.upstreamStatus ?? mapped.status} ${mapped.code}${mapped.reason ? ` (${mapped.reason})` : ''}`,
      authError: mapped,
    };
    return cachedModelVerification;
  }
}

function getActiveModel(): string {
  if (cachedModelVerification.checked && cachedModelVerification.selectedModel) {
    return cachedModelVerification.selectedModel;
  }
  return resolveConfiguredModel();
}

function buildGenerationConfig(model: string, systemInstruction: string) {
  if (model === 'gemini-4-hydrogen') {
    return {
      systemInstruction,
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.LOW,
      },
    };
  }
  return {
    systemInstruction,
  };
}

/**
 * Dedicated Study Notes generation config with model-compatible bounded thinking.
 * - Gemini 2.5 series: `thinkingBudget: 0` (prevents uncapped hidden thinking)
 * - Gemini 3 series: `ThinkingLevel.MINIMAL` (supported across Gemini 3 models, lowest TTFT)
 * - Gemini 4 series: `ThinkingLevel.LOW` (`MINIMAL` and `thinkingBudget` are unsupported on Gemini 4)
 */
function buildStudyNotesGenerationConfig(model: string, systemInstruction: string) {
  const normalized = model.trim().toLowerCase();
  if (normalized.startsWith('gemini-2.5-')) {
    return {
      systemInstruction,
      thinkingConfig: {
        thinkingBudget: 0,
      },
    };
  }
  if (normalized.startsWith('gemini-3.') || normalized.startsWith('gemini-3-')) {
    return {
      systemInstruction,
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.MINIMAL,
      },
    };
  }
  if (normalized.startsWith('gemini-4-')) {
    return {
      systemInstruction,
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.LOW,
      },
    };
  }
  return {
    systemInstruction,
  };
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  // Route-scoped body parsers:
  // - Multimodal chat routes allow up to 28 MB JSON (~20 MB decoded inline images + extracted doc context)
  // - Document binary security validation route allows up to 21 MB raw binary bytes
  // - All other routes remain strictly capped at 128 KB JSON
  const chatJsonParser = express.json({ limit: '28mb' });
  const defaultJsonParser = express.json({ limit: '128kb' });
  const documentRawParser = express.raw({
    type: 'application/octet-stream',
    limit: '21mb',
  });
  app.use((req, res, next) => {
    if (req.path === '/api/documents/validate') {
      documentRawParser(req, res, next);
      return;
    }
    if (req.path === '/api/chat/stream' || req.path === '/api/chat') {
      chatJsonParser(req, res, next);
      return;
    }
    defaultJsonParser(req, res, next);
  });

  // Basic security headers & CORS for Android native app clients
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.path.startsWith('/api/')) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Accept, X-File-Name, X-Declared-Mime'
      );
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  // Service status endpoint (never exposes API keys)
  app.get('/api/health', async (req: Request, res: Response) => {
    const shouldRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    if (!cachedModelVerification.checked || shouldRefresh) {
      await verifyAvailableModels();
    }
    const model = getActiveModel();
    const keyDiagnostics = getApiKeyDiagnostics();
    const apiConfigured = keyDiagnostics.resolvedKeySource !== 'none';
    res.json({
      status: apiConfigured ? 'online' : 'unconfigured',
      provider: 'Google Gemini Developer API',
      tier: 'free',
      model,
      apiConfigured,
      apiAuthenticated: cachedModelVerification.authenticated,
      modelVerified: cachedModelVerification.modelFoundInCatalog,
      supportsGenerateContent: cachedModelVerification.supportsGenerateContent,
      availableFreeFlashModels: cachedModelVerification.availableFreeFlashModels,
      streaming: true,
      liveVoice: {
        enabled: true,
        model: LIVE_GEMINI_MODEL,
        apiVersion: LIVE_API_VERSION,
        endpoint: '/api/live',
      },
      multimodalImages: {
        enabled: true,
        maxBytesPerImage: MAX_IMAGE_BYTES,
        maxImagesPerMessage: MAX_IMAGES_PER_MESSAGE,
        mimeTypes: SUPPORTED_IMAGE_MIME_TYPES,
      },
      documentIntelligence: {
        enabled: true,
        pdfMaxBytes: MAX_PDF_BYTES,
        docxMaxBytes: MAX_DOCX_BYTES,
        maxAttachmentsPerMessage: MAX_ATTACHMENTS_PER_MESSAGE,
        supportedExtensions: ['jpg', 'jpeg', 'png', 'webp', 'pdf', 'docx'],
        validationEndpoint: '/api/documents/validate',
      },
      chatOptionsCount: Object.keys(APPROVED_CHAT_PROMPTS).length,
      rateLimitPerMinute: RATE_LIMIT_MAX_REQUESTS,
      keyDiagnostics,
      ...(cachedModelVerification.error ? { verificationError: cachedModelVerification.error } : {}),
      ...(cachedModelVerification.authError ? { authError: cachedModelVerification.authError } : {}),
    });
  });

  // Server-side authoritative document security validation endpoint (PDF <= 20 MB, DOCX <= 15 MB, Images <= 10 MB)
  // Verifies magic bytes, extension/MIME consistency, PDF encryption/integrity, DOCX ZIP bomb/macro/XXE/Zip-Slip defenses.
  // Never logs raw document bytes.
  app.post('/api/documents/validate', (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    const rate = isRateLimited(`doc-validate:${clientIp}`);
    if (rate.limited) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({
        code: 'RATE_LIMITED',
        message: 'Too many file uploads. Please wait a moment and try again.',
      });
      return;
    }

    if (!Buffer.isBuffer(req.body) || req.body.byteLength === 0) {
      res.status(400).json({
        code: 'EMPTY_FILE',
        message: 'Uploaded document body is empty.',
      });
      return;
    }

    const rawNameHeader =
      typeof req.headers['x-file-name'] === 'string' ? req.headers['x-file-name'] : '';
    let fileName = '';
    if (rawNameHeader) {
      try {
        fileName = decodeURIComponent(rawNameHeader);
      } catch {
        fileName = rawNameHeader;
      }
    }
    const declaredMimeType =
      typeof req.headers['x-declared-mime'] === 'string' ? req.headers['x-declared-mime'] : '';

    const bytes = new Uint8Array(req.body.buffer, req.body.byteOffset, req.body.byteLength);
    const validation = validateDocumentBytes(bytes, {
      fileName,
      declaredMimeType,
    });

    if (!validation.ok) {
      res.status(400).json({
        code: validation.code,
        message: validation.error,
      });
      return;
    }

    if (validation.value.isEncryptedPdf) {
      res.status(400).json({
        code: 'ENCRYPTED_PDF',
        message:
          'This PDF is password-protected or encrypted. Please unlock it first and upload it again.',
      });
      return;
    }

    res.json({
      ok: true,
      fileName: validation.value.sanitizedFileName,
      type: validation.value.detectedType,
      mimeType: validation.value.canonicalMimeType,
      sizeBytes: validation.value.sizeBytes,
    });
  });

  // Streaming SSE endpoint used by both Android and Web clients
  app.post('/api/chat/stream', async (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    const rate = isRateLimited(clientIp);
    if (rate.limited) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({
        code: 'RATE_LIMITED',
        message: CHATOFF_ERROR_MESSAGES.quota_reached,
      });
      return;
    }

    const validation = validateChatRequest(req.body);
    if (!validation.ok) {
      res.status(400).json({
        code: validation.code ?? 'INVALID_REQUEST',
        message: validation.error,
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        code: 'BACKEND_UNCONFIGURED',
        message: CHATOFF_ERROR_MESSAGES.service_unavailable,
      });
      return;
    }

    const model = getActiveModel();
    const {
      systemInstruction,
      message,
      history,
      images,
      documentContexts,
      conversationRetrievedContext,
    } = validation.value;

    // IMPORTANT: Listen to `res.on('close')` (NOT `req.on('close')`, which fires immediately
    // in Node 18+ as soon as express.json() finishes reading the request body).
    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
      }
    });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    // Flush an initial SSE comment so proxies/browsers immediately open the stream
    res.write(': stream-open\n\n');

    const streamTimeout = setTimeout(() => {
      if (!res.writableEnded && !clientDisconnected) {
        clientDisconnected = true;
        res.write(
          `data: ${JSON.stringify({
            error: {
              status: 504,
              code: 'TIMEOUT',
              message: CHATOFF_ERROR_MESSAGES.timeout,
            },
          })}\n\n`
        );
        res.end();
      }
    }, 65_000);

    try {
      const stream = await ai.models.generateContentStream({
        model,
        contents: buildGeminiContents(
          history,
          message,
          images,
          documentContexts,
          conversationRetrievedContext
        ),
        config: buildGenerationConfig(model, systemInstruction),
      });

      let emittedAny = false;
      for await (const chunk of stream) {
        if (clientDisconnected || res.writableEnded) {
          break;
        }
        const delta = chunk.text;
        if (delta) {
          emittedAny = true;
          res.write(`data: ${JSON.stringify({ delta })}\n\n`);
        }
      }

      if (!clientDisconnected && !res.writableEnded) {
        res.write(`data: ${JSON.stringify({ done: true, model, hasContent: emittedAny })}\n\n`);
        res.end();
      }
    } catch (err) {
      if (!clientDisconnected && !res.writableEnded) {
        const mapped = mapGeminiError(err);
        // Log only safe error metadata — never log API keys or private student messages
        console.error(`[CHATOFF AI] Gemini stream error (${formatErrorLogSummary(mapped)})`);
        res.write(
          `data: ${JSON.stringify({
            error: {
              status: mapped.status,
              upstreamStatus: mapped.upstreamStatus,
              code: mapped.code,
              googleStatus: mapped.googleStatus,
              reason: mapped.reason,
              message: mapped.message,
            },
          })}\n\n`
        );
        res.end();
      }
    } finally {
      clearTimeout(streamTimeout);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // Non-streaming JSON fallback endpoint
  app.post('/api/chat', async (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    const rate = isRateLimited(clientIp);
    if (rate.limited) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({
        code: 'RATE_LIMITED',
        message: CHATOFF_ERROR_MESSAGES.quota_reached,
      });
      return;
    }

    const validation = validateChatRequest(req.body);
    if (!validation.ok) {
      res.status(400).json({
        code: validation.code ?? 'INVALID_REQUEST',
        message: validation.error,
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        code: 'BACKEND_UNCONFIGURED',
        message: CHATOFF_ERROR_MESSAGES.service_unavailable,
      });
      return;
    }

    const model = getActiveModel();
    const {
      systemInstruction,
      message,
      history,
      images,
      documentContexts,
      conversationRetrievedContext,
    } = validation.value;

    try {
      const response = await ai.models.generateContent({
        model,
        contents: buildGeminiContents(
          history,
          message,
          images,
          documentContexts,
          conversationRetrievedContext
        ),
        config: buildGenerationConfig(model, systemInstruction),
      });

      res.json({
        model,
        text: (response.text ?? '').trim(),
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      console.error(`[CHATOFF AI] Gemini error (${formatErrorLogSummary(mapped)})`);
      res.status(mapped.status).json({
        code: mapped.code,
        upstreamStatus: mapped.upstreamStatus,
        googleStatus: mapped.googleStatus,
        reason: mapped.reason,
        message: mapped.message,
      });
    }
  });

  // Streaming SSE endpoint for Teacher Toolkit modules (reuses existing Gemini client & free-tier model)
  app.post('/api/teacher-toolkit/generate', async (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    const rate = isRateLimited(clientIp);
    if (rate.limited) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({
        code: 'RATE_LIMITED',
        message: CHATOFF_ERROR_MESSAGES.quota_reached,
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      moduleId?: unknown;
      inputs?: unknown;
    };
    const validation = validateAndBuildToolkitPrompt(body.moduleId, body.inputs);
    if (!validation.ok) {
      res.status(400).json({
        code: 'INVALID_TOOLKIT_INPUT',
        message: validation.error,
        fieldErrors: validation.fieldErrors ?? {},
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        code: 'BACKEND_UNCONFIGURED',
        message: CHATOFF_ERROR_MESSAGES.service_unavailable,
      });
      return;
    }

    const primaryModel = getActiveModel();
    const candidateModels = [
      primaryModel,
      ...cachedModelVerification.availableFreeFlashModels.filter(
        (m) => m !== primaryModel && m.includes('flash-lite')
      ),
      ...cachedModelVerification.availableFreeFlashModels.filter(
        (m) => m !== primaryModel && !m.includes('flash-lite')
      ),
    ];
    const { systemInstruction, userPrompt } = validation.value;

    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
      }
    });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    res.write(': stream-open\n\n');

    const streamTimeout = setTimeout(() => {
      if (!res.writableEnded && !clientDisconnected) {
        clientDisconnected = true;
        res.write(
          `data: ${JSON.stringify({
            error: {
              status: 504,
              code: 'TIMEOUT',
              message: CHATOFF_ERROR_MESSAGES.timeout,
            },
          })}\n\n`
        );
        res.end();
      }
    }, 65_000);

    try {
      let emittedAny = false;
      let resolvedModel = primaryModel;
      let lastError: unknown = null;

      for (let i = 0; i < candidateModels.length; i += 1) {
        const currentModel = candidateModels[i];
        try {
          const stream = await ai.models.generateContentStream({
            model: currentModel,
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            config: buildGenerationConfig(currentModel, systemInstruction),
          });

          for await (const chunk of stream) {
            if (clientDisconnected || res.writableEnded) {
              break;
            }
            const delta = chunk.text;
            if (delta) {
              emittedAny = true;
              res.write(`data: ${JSON.stringify({ delta })}\n\n`);
            }
          }

          resolvedModel = currentModel;
          lastError = null;
          break;
        } catch (attemptErr) {
          lastError = attemptErr;
          const mappedAttempt = mapGeminiError(attemptErr);
          const isRecoverableBeforeOutput =
            !emittedAny &&
            !clientDisconnected &&
            !res.writableEnded &&
            (mappedAttempt.status === 503 || mappedAttempt.status === 404);
          if (isRecoverableBeforeOutput && i + 1 < candidateModels.length) {
            console.warn(
              `[CHATOFF AI] Teacher Toolkit model ${currentModel} returned ${mappedAttempt.status}; trying next available free model ${candidateModels[i + 1]}`
            );
            continue;
          }
          throw attemptErr;
        }
      }

      if (lastError) {
        throw lastError;
      }

      if (!clientDisconnected && !res.writableEnded) {
        res.write(`data: ${JSON.stringify({ done: true, model: resolvedModel, hasContent: emittedAny })}\n\n`);
        res.end();
      }
    } catch (err) {
      if (!clientDisconnected && !res.writableEnded) {
        const mapped = mapGeminiError(err);
        console.error(`[CHATOFF AI] Teacher Toolkit stream error (${formatErrorLogSummary(mapped)})`);
        res.write(
          `data: ${JSON.stringify({
            error: {
              status: mapped.status,
              upstreamStatus: mapped.upstreamStatus,
              code: mapped.code,
              googleStatus: mapped.googleStatus,
              reason: mapped.reason,
              message: mapped.message,
            },
          })}\n\n`
        );
        res.end();
      }
    } finally {
      clearTimeout(streamTimeout);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // Student Learning Zone Phase 2: Dedicated server-side Gemini SSE Study Notes endpoint
  // Reuses existing Gemini client, rate limiter, model catalog, and error mapper without touching Teacher Toolkit.
  app.post(
    '/api/student-learning-zone/study-notes/generate',
    async (req: Request, res: Response) => {
      const clientIp = getClientIp(req);
      const rate = isRateLimited(clientIp);
      if (rate.limited) {
        res.setHeader('Retry-After', String(rate.retryAfterSec));
        res.status(429).json({
          code: 'RATE_LIMITED',
          message: CHATOFF_ERROR_MESSAGES.quota_reached,
        });
        return;
      }

      const validation = validateAndBuildStudyNotesPrompt(req.body);
      if (!validation.ok) {
        res.status(400).json({
          code: 'INVALID_STUDY_NOTES_INPUT',
          message: validation.error,
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          code: 'BACKEND_UNCONFIGURED',
          message: CHATOFF_ERROR_MESSAGES.service_unavailable,
        });
        return;
      }

      const primaryModel = getActiveModel();
      const verifiedModels = cachedModelVerification.availableFreeFlashModels;
      // Start with the verified primary model (matching /api/chat/stream & Teacher Toolkit)
      // to avoid wasting 45-68s on deprecated (404) or high-latency models before falling back
      // cleanly through remaining verified free-tier models.
      const preferredOrder = [
        primaryModel,
        ...verifiedModels.filter(
          (m) => m !== primaryModel && (m === 'gemini-3.5-flash-lite' || m === 'gemini-4-hydrogen')
        ),
        ...verifiedModels.filter(
          (m) =>
            m !== primaryModel &&
            m !== 'gemini-3.5-flash-lite' &&
            m !== 'gemini-4-hydrogen' &&
            m !== 'gemini-2.5-flash' &&
            m !== 'gemini-2.5-flash-lite'
        ),
        ...verifiedModels.filter(
          (m) => m !== primaryModel && (m === 'gemini-2.5-flash' || m === 'gemini-2.5-flash-lite')
        ),
      ];
      const candidateModels = Array.from(new Set(preferredOrder));
      const { systemInstruction, userPrompt } = validation.data;

      let clientDisconnected = false;
      let keepaliveInterval: ReturnType<typeof setInterval> | null = null;
      const stopKeepalive = () => {
        if (keepaliveInterval) {
          clearInterval(keepaliveInterval);
          keepaliveInterval = null;
        }
      };

      res.on('close', () => {
        if (!res.writableEnded) {
          clientDisconnected = true;
        }
        stopKeepalive();
      });

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders();
      res.write(': stream-open\n\n');

      // Periodic SSE keepalive comments keep browser & reverse-proxy connections open
      // during long generation waits without resetting the server's upstream watchdog.
      keepaliveInterval = setInterval(() => {
        if (!clientDisconnected && !res.writableEnded) {
          res.write(': keepalive\n\n');
        } else {
          stopKeepalive();
        }
      }, 15_000);

      // Resetting inactivity timeout (65s) + overall ceiling (240s) so healthy long
      // multilingual (Hindi/Urdu) streams finish cleanly while stalled upstream calls fail fast.
      let inactivityTimeout: ReturnType<typeof setTimeout> | null = null;
      const abortOnTimeout = () => {
        stopKeepalive();
        if (!res.writableEnded && !clientDisconnected) {
          clientDisconnected = true;
          res.write(
            `data: ${JSON.stringify({
              error: {
                status: 504,
                code: 'TIMEOUT',
                message: CHATOFF_ERROR_MESSAGES.timeout,
              },
            })}\n\n`
          );
          res.end();
        }
      };
      const resetInactivityTimeout = () => {
        if (inactivityTimeout) clearTimeout(inactivityTimeout);
        inactivityTimeout = setTimeout(abortOnTimeout, 65_000);
      };
      resetInactivityTimeout();
      const maxStreamCeiling = setTimeout(abortOnTimeout, 240_000);

      try {
        let emittedAny = false;
        let resolvedModel = candidateModels[0] ?? primaryModel;
        let lastError: unknown = null;

        for (let i = 0; i < candidateModels.length; i += 1) {
          const currentModel = candidateModels[i];
          let emittedThisAttempt = false;
          try {
            const stream = await ai.models.generateContentStream({
              model: currentModel,
              contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
              config: buildStudyNotesGenerationConfig(currentModel, systemInstruction),
            });

            for await (const chunk of stream) {
              if (clientDisconnected || res.writableEnded) {
                break;
              }
              const delta = chunk.text;
              if (delta) {
                resetInactivityTimeout();
                emittedThisAttempt = true;
                emittedAny = true;
                res.write(`data: ${JSON.stringify({ delta })}\n\n`);
              }
            }

            if (emittedThisAttempt || clientDisconnected) {
              resolvedModel = currentModel;
              lastError = null;
              break;
            }
          } catch (attemptErr) {
            lastError = attemptErr;
            const mappedAttempt = mapGeminiError(attemptErr);
            const isTransientUpstream =
              !clientDisconnected &&
              !res.writableEnded &&
              (mappedAttempt.status === 503 || mappedAttempt.status === 404);
            if (isTransientUpstream && i + 1 < candidateModels.length) {
              console.warn(
                `[CHATOFF AI] Student Study Notes model ${currentModel} returned ${mappedAttempt.status}; trying next available free model ${candidateModels[i + 1]}`
              );
              resetInactivityTimeout();
              if (emittedThisAttempt) {
                emittedAny = false;
                res.write(`data: ${JSON.stringify({ reset: true })}\n\n`);
              }
              continue;
            }
            throw attemptErr;
          }
        }

        if (lastError) {
          throw lastError;
        }

        if (!clientDisconnected && !res.writableEnded) {
          res.write(
            `data: ${JSON.stringify({
              done: true,
              model: resolvedModel,
              hasContent: emittedAny,
            })}\n\n`
          );
          res.end();
        }
      } catch (err) {
        if (!clientDisconnected && !res.writableEnded) {
          const mapped = mapGeminiError(err);
          console.error(
            `[CHATOFF AI] Student Study Notes stream error (${formatErrorLogSummary(mapped)})`
          );
          res.write(
            `data: ${JSON.stringify({
              error: {
                status: mapped.status,
                upstreamStatus: mapped.upstreamStatus,
                code: mapped.code,
                googleStatus: mapped.googleStatus,
                reason: mapped.reason,
                message: mapped.message,
              },
            })}\n\n`
          );
          res.end();
        }
      } finally {
        stopKeepalive();
        if (inactivityTimeout) clearTimeout(inactivityTimeout);
        clearTimeout(maxStreamCeiling);
        if (!res.writableEnded) {
          res.end();
        }
      }
    }
  );

  // ===========================================================================
  // Student Learning Zone — Modules 02, 03, 05 Real AI Endpoints
  // ===========================================================================

  const ALLOWED_STUDENT_LANGUAGES = new Set<LearningLanguageId>(['ENGLISH', 'HINDI', 'URDU']);
  const ALLOWED_QUIZ_TYPES = new Set<QuizQuestionTypeId>([
    'MCQ',
    'TRUE_FALSE',
    'FILL_IN_THE_BLANKS',
    'MATCH_THE_FOLLOWING',
    'SHORT_ANSWER',
    'MIXED_OBJECTIVE',
    'MIXED_ALL',
  ]);
  const ALLOWED_COMPANION_MODES = new Set<CompanionStudyMode>(
    COMPANION_STUDY_MODES.map((m) => m.id)
  );

  function validateServerQuizConfig(
    raw: unknown
  ): { ok: true; value: ValidatedQuizTestConfig } | { ok: false; error: string } {
    if (!raw || typeof raw !== 'object') {
      return { ok: false, error: 'Missing test configuration.' };
    }
    const rec = raw as Record<string, unknown>;
    const effectiveEducationLevel =
      typeof rec.effectiveEducationLevel === 'string'
        ? rec.effectiveEducationLevel.trim().slice(0, 80)
        : '';
    const effectiveEducationBoard =
      typeof rec.effectiveEducationBoard === 'string'
        ? rec.effectiveEducationBoard.trim().slice(0, 100)
        : '';
    const subject = typeof rec.subject === 'string' ? rec.subject.trim().slice(0, 80) : '';
    const topic = typeof rec.topic === 'string' ? rec.topic.trim().slice(0, 160) : '';
    const effectiveDifficulty =
      typeof rec.effectiveDifficulty === 'string'
        ? rec.effectiveDifficulty.trim().slice(0, 80)
        : 'Medium';
    const rawLang =
      typeof rec.language === 'string' ? (rec.language.trim().toUpperCase() as LearningLanguageId) : 'ENGLISH';
    const language: LearningLanguageId = ALLOWED_STUDENT_LANGUAGES.has(rawLang)
      ? rawLang
      : 'ENGLISH';
    const rawQType =
      typeof rec.questionType === 'string'
        ? (rec.questionType.trim().toUpperCase() as QuizQuestionTypeId)
        : 'MCQ';
    const questionType: QuizQuestionTypeId = ALLOWED_QUIZ_TYPES.has(rawQType) ? rawQType : 'MCQ';
    const questionTypeLabel =
      typeof rec.questionTypeLabel === 'string' && rec.questionTypeLabel.trim()
        ? rec.questionTypeLabel.trim().slice(0, 60)
        : questionType;

    const questionCount = Number(rec.questionCount);
    const totalMarks = Number(rec.totalMarks);
    const timeLimitMinutes =
      rec.timeLimitMinutes === null || rec.timeLimitMinutes === undefined
        ? null
        : Number(rec.timeLimitMinutes);
    const negativeMarkingEnabled = Boolean(rec.negativeMarkingEnabled);
    const negativeMarkPenalty =
      typeof rec.negativeMarkPenalty === 'number' && Number.isFinite(rec.negativeMarkPenalty)
        ? Math.max(0, Math.min(5, rec.negativeMarkPenalty))
        : 0.25;

    if (!effectiveEducationLevel || !effectiveEducationBoard) {
      return { ok: false, error: 'Class / education level and curriculum board are required.' };
    }
    if (!subject || !topic) {
      return { ok: false, error: 'Subject and lesson/topic are required.' };
    }
    if (!Number.isInteger(questionCount) || questionCount < 1 || questionCount > 100) {
      return { ok: false, error: 'Question count must be a whole number between 1 and 100.' };
    }
    if (!Number.isInteger(totalMarks) || totalMarks < 1 || totalMarks > 1000) {
      return { ok: false, error: 'Total marks must be a whole number between 1 and 1000.' };
    }
    if (
      timeLimitMinutes !== null &&
      (!Number.isInteger(timeLimitMinutes) || timeLimitMinutes < 1 || timeLimitMinutes > 360)
    ) {
      return { ok: false, error: 'Time limit must be between 1 and 360 minutes.' };
    }

    return {
      ok: true,
      value: {
        effectiveEducationLevel,
        effectiveEducationBoard,
        subject,
        topic,
        language,
        languageLabel:
          language === 'HINDI' ? 'Hindi' : language === 'URDU' ? 'Urdu' : 'English',
        questionCount,
        effectiveDifficulty: effectiveDifficulty || 'Medium',
        questionType,
        questionTypeLabel,
        totalMarks,
        marksPerQuestion: Math.round((totalMarks / questionCount) * 100) / 100,
        marksPerQuestionDisplay:
          typeof rec.marksPerQuestionDisplay === 'string'
            ? rec.marksPerQuestionDisplay.slice(0, 60)
            : `${Math.round((totalMarks / questionCount) * 100) / 100} marks per question`,
        timeLimitMinutes,
        timeLimitDisplay: timeLimitMinutes ? `${timeLimitMinutes} Minutes` : 'No Time Limit',
        negativeMarkingEnabled,
        negativeMarkPenalty,
      },
    };
  }

  async function runGeminiJsonGeneration(
    ai: GoogleGenAI,
    systemInstruction: string,
    userPrompt: string
  ): Promise<{ text: string; model: string }> {
    const primaryModel = getActiveModel();
    const candidateModels = Array.from(
      new Set([
        primaryModel,
        ...cachedModelVerification.availableFreeFlashModels.filter((m) => m !== primaryModel),
      ])
    );

    let lastErr: unknown = null;
    for (let i = 0; i < candidateModels.length; i += 1) {
      const currentModel = candidateModels[i];
      try {
        const baseConfig = buildStudyNotesGenerationConfig(currentModel, systemInstruction);
        const response = await ai.models.generateContent({
          model: currentModel,
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          config: {
            ...baseConfig,
            responseMimeType: 'application/json',
          },
        });
        const text = response.text?.trim() ?? '';
        if (text.length > 0) {
          return { text, model: currentModel };
        }
        throw new Error('Empty JSON response returned by AI model.');
      } catch (err) {
        lastErr = err;
        const mapped = mapGeminiError(err);
        if ((mapped.status === 503 || mapped.status === 404) && i + 1 < candidateModels.length) {
          console.warn(
            `[CHATOFF AI] Student Zone JSON model ${currentModel} returned ${mapped.status}; falling back to ${candidateModels[i + 1]}`
          );
          continue;
        }
        throw err;
      }
    }
    throw lastErr ?? new Error('Unable to generate Student Zone response.');
  }

  async function handleQuizOrPracticeGeneration(req: Request, res: Response, routeLabel: string) {
    const ip = getClientIp(req);
    const rate = isRateLimited(ip);
    if (rate.limited) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({
        code: 'RATE_LIMITED',
        message: 'Too many requests right now. Please wait a moment and try again.',
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        code: 'BACKEND_UNCONFIGURED',
        message: CHATOFF_ERROR_MESSAGES.service_unavailable,
      });
      return;
    }

    const validated = validateServerQuizConfig(req.body?.config ?? req.body);
    if (!validated.ok) {
      res.status(400).json({ code: 'INVALID_REQUEST', message: validated.error });
      return;
    }

    try {
      const prompt = buildQuizTestPrompt(validated.value);
      const systemInstruction = buildQuizTestSystemInstruction();
      const { text, model } = await runGeminiJsonGeneration(ai, systemInstruction, prompt);
      const parsed = parseAndValidateTestPaper(text, validated.value, model);
      res.status(200).json(parsed);
    } catch (err) {
      const mapped = mapGeminiError(err);
      console.error(
        `[CHATOFF AI] ${routeLabel} error (${formatErrorLogSummary(mapped)})`
      );
      res.status(mapped.status >= 400 ? mapped.status : 502).json({
        code: mapped.code,
        message:
          err instanceof Error && err.message.includes('quality validation')
            ? err.message
            : mapped.message,
      });
    }
  }

  app.post('/api/student-zone/quiz/generate', async (req: Request, res: Response) => {
    await handleQuizOrPracticeGeneration(req, res, 'Student Quiz Generate');
  });

  app.post('/api/student-zone/practice/generate', async (req: Request, res: Response) => {
    await handleQuizOrPracticeGeneration(req, res, 'Student Practice Generate');
  });

  app.post(
    '/api/student-zone/quiz/evaluate-short-answers',
    async (req: Request, res: Response) => {
      const ip = getClientIp(req);
      const rate = isRateLimited(ip);
      if (rate.limited) {
        res.setHeader('Retry-After', String(rate.retryAfterSec));
        res.status(429).json({
          code: 'RATE_LIMITED',
          message: 'Too many requests right now. Please wait a moment and try again.',
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          code: 'BACKEND_UNCONFIGURED',
          message: CHATOFF_ERROR_MESSAGES.service_unavailable,
        });
        return;
      }

      const rawLang =
        typeof req.body?.language === 'string'
          ? (req.body.language.trim().toUpperCase() as LearningLanguageId)
          : 'ENGLISH';
      const language: LearningLanguageId = ALLOWED_STUDENT_LANGUAGES.has(rawLang)
        ? rawLang
        : 'ENGLISH';

      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      if (rawItems.length === 0 || rawItems.length > 30) {
        res.status(400).json({
          code: 'INVALID_REQUEST',
          message: 'Provide between 1 and 30 short-answer items to evaluate.',
        });
        return;
      }

      const items: ShortAnswerGradingItem[] = [];
      const maxMarksById: Record<string, number> = {};
      for (const rawItem of rawItems) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const rec = rawItem as Record<string, unknown>;
        const questionId = typeof rec.questionId === 'string' ? rec.questionId.trim().slice(0, 64) : '';
        const prompt = typeof rec.prompt === 'string' ? rec.prompt.trim().slice(0, 1200) : '';
        const modelAnswer =
          typeof rec.modelAnswer === 'string' ? rec.modelAnswer.trim().slice(0, 1500) : '';
        const studentAnswer =
          typeof rec.studentAnswer === 'string' ? rec.studentAnswer.trim().slice(0, 2000) : '';
        const maxMarks = Number(rec.maxMarks);
        const keyPoints = Array.isArray(rec.keyPoints)
          ? rec.keyPoints
              .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
              .map((k) => k.trim().slice(0, 300))
              .slice(0, 8)
          : [];
        if (questionId && prompt && modelAnswer && studentAnswer && Number.isFinite(maxMarks) && maxMarks > 0) {
          items.push({ questionId, prompt, modelAnswer, keyPoints, studentAnswer, maxMarks });
          maxMarksById[questionId] = maxMarks;
        }
      }

      if (items.length === 0) {
        res.status(400).json({
          code: 'INVALID_REQUEST',
          message: 'No valid short-answer responses provided for evaluation.',
        });
        return;
      }

      try {
        const gradingPrompt = buildShortAnswerGradingPrompt(language, items);
        const { text } = await runGeminiJsonGeneration(
          ai,
          'You are a strict academic examiner. Return ONLY valid JSON.',
          gradingPrompt
        );
        const grades = parseShortAnswerGrades(text, maxMarksById);
        res.status(200).json({ grades });
      } catch (err) {
        const mapped = mapGeminiError(err);
        console.error(
          `[CHATOFF AI] Student Short-Answer Eval error (${formatErrorLogSummary(mapped)})`
        );
        res.status(mapped.status >= 400 ? mapped.status : 502).json({
          code: mapped.code,
          message: mapped.message,
        });
      }
    }
  );

  app.post('/api/student-zone/companion/stream', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const rate = isRateLimited(ip);
    if (rate.limited) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({
        code: 'RATE_LIMITED',
        message: 'Too many requests right now. Please wait a moment and try again.',
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        code: 'BACKEND_UNCONFIGURED',
        message: CHATOFF_ERROR_MESSAGES.service_unavailable,
      });
      return;
    }

    const rawContext = (req.body?.context ?? {}) as Record<string, unknown>;
    const rawLang =
      typeof rawContext.language === 'string'
        ? (rawContext.language.trim().toUpperCase() as LearningLanguageId)
        : 'ENGLISH';
    const rawMode =
      typeof rawContext.mode === 'string'
        ? (rawContext.mode.trim().toUpperCase() as CompanionStudyMode)
        : 'DOUBT_SOLVING';

    const context: CompanionContext = {
      educationLevel:
        typeof rawContext.educationLevel === 'string' && rawContext.educationLevel.trim()
          ? rawContext.educationLevel.trim().slice(0, 80)
          : 'Class 8',
      educationBoard:
        typeof rawContext.educationBoard === 'string' && rawContext.educationBoard.trim()
          ? rawContext.educationBoard.trim().slice(0, 100)
          : 'CBSE',
      subject:
        typeof rawContext.subject === 'string'
          ? rawContext.subject.trim().slice(0, 80)
          : 'General Study',
      topic: typeof rawContext.topic === 'string' ? rawContext.topic.trim().slice(0, 160) : '',
      language: ALLOWED_STUDENT_LANGUAGES.has(rawLang) ? rawLang : 'ENGLISH',
      mode: ALLOWED_COMPANION_MODES.has(rawMode) ? rawMode : 'DOUBT_SOLVING',
    };

    const userMessage =
      typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 4000) : '';
    if (!userMessage) {
      res.status(400).json({
        code: 'INVALID_REQUEST',
        message: 'Please enter a study question or doubt.',
      });
      return;
    }

    const rawHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-16) : [];
    const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
    for (const h of rawHistory) {
      if (!h || typeof h !== 'object') continue;
      const rec = h as Record<string, unknown>;
      const role = rec.role === 'assistant' ? 'model' : rec.role === 'user' ? 'user' : null;
      const content = typeof rec.content === 'string' ? rec.content.trim().slice(0, 4000) : '';
      if (role && content) {
        contents.push({ role, parts: [{ text: content }] });
      }
    }
    contents.push({ role: 'user', parts: [{ text: userMessage }] });

    const systemInstruction = buildCompanionSystemInstruction(context);
    const primaryModel = getActiveModel();
    const candidateModels = Array.from(
      new Set([
        primaryModel,
        ...cachedModelVerification.availableFreeFlashModels.filter((m) => m !== primaryModel),
      ])
    );

    let clientDisconnected = false;
    let keepaliveInterval: ReturnType<typeof setInterval> | null = null;
    const stopKeepalive = () => {
      if (keepaliveInterval) {
        clearInterval(keepaliveInterval);
        keepaliveInterval = null;
      }
    };

    res.on('close', () => {
      if (!res.writableEnded) clientDisconnected = true;
      stopKeepalive();
    });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    res.write(': stream-open\n\n');

    keepaliveInterval = setInterval(() => {
      if (!clientDisconnected && !res.writableEnded) {
        res.write(': keepalive\n\n');
      } else {
        stopKeepalive();
      }
    }, 15_000);

    try {
      let emittedAny = false;
      let resolvedModel = candidateModels[0] ?? primaryModel;
      let lastError: unknown = null;

      for (let i = 0; i < candidateModels.length; i += 1) {
        const currentModel = candidateModels[i];
        let emittedThisAttempt = false;
        try {
          const stream = await ai.models.generateContentStream({
            model: currentModel,
            contents,
            config: buildStudyNotesGenerationConfig(currentModel, systemInstruction),
          });
          for await (const chunk of stream) {
            if (clientDisconnected || res.writableEnded) break;
            const delta = chunk.text;
            if (delta) {
              emittedThisAttempt = true;
              emittedAny = true;
              res.write(`data: ${JSON.stringify({ delta })}\n\n`);
            }
          }
          if (emittedThisAttempt || clientDisconnected) {
            resolvedModel = currentModel;
            lastError = null;
            break;
          }
        } catch (attemptErr) {
          lastError = attemptErr;
          const mapped = mapGeminiError(attemptErr);
          if (
            !clientDisconnected &&
            !res.writableEnded &&
            (mapped.status === 503 || mapped.status === 404) &&
            i + 1 < candidateModels.length
          ) {
            if (emittedThisAttempt) {
              emittedAny = false;
              res.write(`data: ${JSON.stringify({ reset: true })}\n\n`);
            }
            continue;
          }
          throw attemptErr;
        }
      }

      if (lastError) throw lastError;

      if (!clientDisconnected && !res.writableEnded) {
        res.write(`data: ${JSON.stringify({ done: true, model: resolvedModel, hasContent: emittedAny })}\n\n`);
        res.end();
      }
    } catch (err) {
      if (!clientDisconnected && !res.writableEnded) {
        const mapped = mapGeminiError(err);
        console.error(
          `[CHATOFF AI] Student Companion stream error (${formatErrorLogSummary(mapped)})`
        );
        res.write(
          `data: ${JSON.stringify({
            error: {
              status: mapped.status,
              code: mapped.code,
              message: mapped.message,
            },
          })}\n\n`
        );
        res.end();
      }
    } finally {
      stopKeepalive();
      if (!res.writableEnded) res.end();
    }
  });

  // Serve root APK files cleanly with Android MIME type when present
  app.get(/^\/(CHATOFF-AI-v[0-9.]+-debug\.apk)$/, (req: Request, res: Response, next) => {
    const fileName = path.basename(req.path);
    const fullPath = path.join(__dirname, fileName);
    if (fs.existsSync(fullPath)) {
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.sendFile(fullPath);
      return;
    }
    next();
  });

  // JSON error handler for malformed payloads / body-too-large errors
  app.use((err: unknown, req: Request, res: Response, next: express.NextFunction) => {
    if (req.path.startsWith('/api/')) {
      const status =
        typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 400;
      const isLargeUploadRoute =
        req.path === '/api/chat/stream' ||
        req.path === '/api/chat' ||
        req.path === '/api/documents/validate';
      res.status(status).json({
        code: status === 413 ? 'PAYLOAD_TOO_LARGE' : 'BAD_REQUEST',
        message:
          status === 413
            ? isLargeUploadRoute
              ? 'Total request payload exceeds the maximum allowed upload size. Reduce file count or size and try again.'
              : 'Request payload exceeds the 128 KB size limit.'
            : 'Invalid request payload.',
      });
      return;
    }
    next(err);
  });

  const httpServer = http.createServer(app);
  attachLiveVoiceWebSocket(httpServer);

  const isProductionRuntime =
    !isExplicitDevMode() &&
    (process.env.NODE_ENV === 'production' ||
      Boolean(process.env.K_SERVICE || process.env.K_REVISION) ||
      process.env.npm_lifecycle_event === 'start');

  if (isProductionRuntime) {
    const distDir = path.join(__dirname, 'dist');
    const distIndexHtml = path.join(distDir, 'index.html');
    if (fs.existsSync(distIndexHtml)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(distIndexHtml);
      });
    } else {
      app.get('/', (_req, res) => {
        res.json({
          service: 'CHATOFF AI Gemini Backend',
          status: 'online',
          health: '/api/health',
          stream: '/api/chat/stream',
        });
      });
    }
  } else {
    const disableHmr = isHmrDisabled();
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !disableHmr,
        ws: disableHmr ? false : { server: httpServer },
        watch: disableHmr
          ? null
          : {
              ignored: ['**/android/**', '**/.gradle/**', '**/.aistudio/**', '**/dist/**'],
            },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, HOST, () => {
    const diag = getApiKeyDiagnostics();
    console.log(
      `[CHATOFF AI] Secure Gemini backend & app listening on http://${HOST}:${PORT} (model=${resolveConfiguredModel()}, liveModel=${LIVE_GEMINI_MODEL}, hmrDisabled=${isHmrDisabled()})`
    );
    console.log(
      `[CHATOFF AI] Key diagnostics: GEMINI_API_KEY=${diag.GEMINI_API_KEY_present}, GOOGLE_API_KEY=${diag.GOOGLE_API_KEY_present}, API_KEY=${diag.API_KEY_present}, resolvedKeySource=${diag.resolvedKeySource}, keyFormat=${diag.keyFormat}, whitespaceOrQuotes=${diag.containsWhitespaceOrQuotes}`
    );
    void verifyAvailableModels();
  });
}

function getUpgradeClientIp(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function safeSendWsJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore send errors on closing sockets
    }
  }
}

const activeLiveSessionsByIp = new Map<string, number>();

const LIVE_CONNECT_MAX_ATTEMPTS = 3;
const LIVE_CONNECT_RETRY_DELAYS_MS = [500, 1200] as const;

export function isTransientLiveConnectError(
  mapped: Pick<GeminiErrorDiagnostics, 'status' | 'code' | 'detail'>,
  rawErr?: unknown
): boolean {
  const nonRetryableCodes = new Set([
    'API_KEY_INVALID',
    'API_KEY_RESTRICTED',
    'API_NOT_ENABLED',
    'PROJECT_OR_REGION_BLOCKED',
    'MODEL_NOT_FOUND',
    'MODEL_ACCESS_DENIED',
    'AUTH_ERROR',
    'QUOTA_EXCEEDED',
  ]);
  if (nonRetryableCodes.has(mapped.code)) {
    return false;
  }

  const rawText = rawErr instanceof Error ? rawErr.message : String(rawErr ?? '');
  const combined = `${mapped.detail ?? ''} ${rawText}`.toLowerCase();

  // Invalid argument / malformed setup (WS 1007) is permanent and must not be retried
  if (combined.includes('code 1007') || combined.includes('invalid_argument')) {
    return false;
  }

  if (
    mapped.code === 'SERVICE_UNAVAILABLE' ||
    mapped.code === 'TIMEOUT' ||
    mapped.status === 503 ||
    mapped.status === 504
  ) {
    return true;
  }

  return (
    combined.includes('code 1011') ||
    combined.includes('code 1006') ||
    combined.includes('code 1013') ||
    combined.includes('service is currently unavailable') ||
    combined.includes('temporarily unavailable') ||
    combined.includes('try again') ||
    combined.includes('overloaded') ||
    combined.includes('econnreset') ||
    combined.includes('socket hang up') ||
    combined.includes('etimedout')
  );
}

export interface LiveConnectCallbacks {
  onmessage: (message: LiveServerMessage) => void;
  onerror: (event: { error?: unknown; message?: string }) => void;
  onclose: (event: { code?: number; reason?: string }) => void;
}

export interface ConnectGeminiLiveWithRetryOptions {
  connectOnce: (callbacks: LiveConnectCallbacks) => Promise<Session>;
  callbacks: LiveConnectCallbacks;
  isAborted: () => boolean;
  maxAttempts?: number;
  retryDelaysMs?: readonly number[];
  sleep?: (ms: number, isAborted: () => boolean) => Promise<void>;
  onRetry?: (attempt: number, maxAttempts: number, delayMs: number, mapped: GeminiErrorDiagnostics) => void;
}

function sleepAbortable(ms: number, isAborted: () => boolean): Promise<void> {
  return new Promise((resolve) => {
    if (isAborted() || ms <= 0) {
      resolve();
      return;
    }
    const interval = setInterval(() => {
      if (isAborted()) {
        clearInterval(interval);
        clearTimeout(timer);
        resolve();
      }
    }, 50);
    const timer = setTimeout(() => {
      clearInterval(interval);
      resolve();
    }, ms);
  });
}

/**
 * Connects to Gemini Live with bounded exponential backoff on transient 503 / WS 1011
 * handshake failures and guards per-attempt callbacks so pre-setup onclose/onerror
 * events from a failed attempt never tear down the client WebSocket prematurely.
 */
export async function connectGeminiLiveWithRetry(
  options: ConnectGeminiLiveWithRetryOptions
): Promise<Session> {
  const maxAttempts = options.maxAttempts ?? LIVE_CONNECT_MAX_ATTEMPTS;
  const retryDelays = options.retryDelaysMs ?? LIVE_CONNECT_RETRY_DELAYS_MS;
  const wait = options.sleep ?? sleepAbortable;

  let lastError: unknown = new Error('Failed to connect to Gemini Live.');

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (options.isAborted()) {
      throw new Error('LIVE_CONNECT_ABORTED');
    }

    let attemptEstablished = false;

    try {
      const session = await options.connectOnce({
        onmessage: (message) => {
          if (options.isAborted() || !attemptEstablished) return;
          options.callbacks.onmessage(message);
        },
        onerror: (event) => {
          if (options.isAborted() || !attemptEstablished) return;
          options.callbacks.onerror(event);
        },
        onclose: (event) => {
          if (options.isAborted() || !attemptEstablished) return;
          options.callbacks.onclose(event);
        },
      });

      if (options.isAborted()) {
        try {
          session.close();
        } catch {
          // Ignore close errors
        }
        throw new Error('LIVE_CONNECT_ABORTED');
      }

      attemptEstablished = true;
      return session;
    } catch (err) {
      lastError = err;
      if (options.isAborted()) {
        throw err;
      }

      const mapped = mapGeminiError(err);
      const canRetry = attempt < maxAttempts && isTransientLiveConnectError(mapped, err);
      if (!canRetry) {
        throw err;
      }

      const baseDelay = retryDelays[Math.min(attempt - 1, retryDelays.length - 1)] ?? 1000;
      const jitterMs = Math.floor(Math.random() * 180);
      const delayMs = baseDelay + jitterMs;
      options.onRetry?.(attempt, maxAttempts, delayMs, mapped);
      await wait(delayMs, options.isAborted);
    }
  }

  throw lastError;
}

function attachLiveVoiceWebSocket(httpServer: http.Server): void {
  const liveWss = new WebSocketServer({
    noServer: true,
    maxPayload: 256 * 1024, // 256 KB max per WS frame (well above 64 KB audio limit)
  });

  httpServer.on('upgrade', (req, socket, head) => {
    let pathname = '/';
    try {
      pathname = new URL(req.url || '/', 'http://localhost').pathname;
    } catch {
      pathname = '/';
    }

    if (pathname !== '/api/live') {
      return;
    }

    liveWss.handleUpgrade(req, socket, head, (ws) => {
      liveWss.emit('connection', ws, req);
    });
  });

  liveWss.on('connection', (clientWs: WebSocket, req: IncomingMessage) => {
    const clientIp = getUpgradeClientIp(req);
    const rate = isRateLimited(`live:${clientIp}`);
    if (rate.limited) {
      safeSendWsJson(clientWs, {
        type: 'error',
        code: 'RATE_LIMITED',
        message: 'Too many voice session requests. Please wait a moment and try again.',
      });
      clientWs.close(1008, 'Rate limited');
      return;
    }

    const currentConcurrent = activeLiveSessionsByIp.get(clientIp) ?? 0;
    if (currentConcurrent >= MAX_CONCURRENT_LIVE_SESSIONS_PER_IP) {
      safeSendWsJson(clientWs, {
        type: 'error',
        code: 'CONCURRENT_LIMIT',
        message: 'Another real-time voice session is already active. Please close it before starting a new one.',
      });
      clientWs.close(1008, 'Concurrent live session limit reached');
      return;
    }
    activeLiveSessionsByIp.set(clientIp, currentConcurrent + 1);

    let closed = false;
    let sessionPromise: Promise<Session> | null = null;
    let activeSession: Session | null = null;
    let audioWindowStart = Date.now();
    let audioChunksInWindow = 0;

    // Safety cap: close idle/abandoned live sessions after 20 minutes
    const maxSessionTimer = setTimeout(() => {
      if (!closed) {
        safeSendWsJson(clientWs, {
          type: 'error',
          code: 'SESSION_TIMEOUT',
          message: 'Voice session reached its maximum duration. Tap Retry to start a new voice session.',
        });
        cleanupSession();
        clientWs.close(1000, 'Session duration limit reached');
      }
    }, MAX_LIVE_SESSION_DURATION_MS);

    const cleanupSession = () => {
      if (closed) return;
      closed = true;
      clearTimeout(maxSessionTimer);

      const remaining = (activeLiveSessionsByIp.get(clientIp) ?? 1) - 1;
      if (remaining <= 0) {
        activeLiveSessionsByIp.delete(clientIp);
      } else {
        activeLiveSessionsByIp.set(clientIp, remaining);
      }

      const sessionToClose = activeSession;
      activeSession = null;
      if (sessionToClose) {
        try {
          sessionToClose.close();
        } catch {
          // Ignore close errors
        }
      } else if (sessionPromise) {
        void sessionPromise
          .then((s) => {
            try {
              s.close();
            } catch {
              // Ignore close errors
            }
          })
          .catch(() => {
            // Ignore failed init
          });
      }
      sessionPromise = null;
    };

    clientWs.on('close', cleanupSession);
    clientWs.on('error', cleanupSession);

    clientWs.on('message', (rawData) => {
      if (closed) return;

      let parsed: Record<string, unknown>;
      try {
        const text = typeof rawData === 'string' ? rawData : rawData.toString('utf8');
        const obj = JSON.parse(text);
        if (!obj || typeof obj !== 'object') return;
        parsed = obj as Record<string, unknown>;
      } catch {
        safeSendWsJson(clientWs, {
          type: 'error',
          code: 'INVALID_JSON',
          message: 'Invalid message format.',
        });
        return;
      }

      const msgType = typeof parsed.type === 'string' ? parsed.type : '';

      if (msgType === 'start') {
        if (sessionPromise || activeSession) {
          return;
        }

        const ai = getGeminiLiveClient();
        if (!ai) {
          safeSendWsJson(clientWs, {
            type: 'error',
            code: 'BACKEND_UNCONFIGURED',
            message: CHATOFF_ERROR_MESSAGES.service_unavailable,
          });
          clientWs.close(1011, 'Backend unconfigured');
          return;
        }

        const validation = validateLiveStartPayload(parsed);
        if (!validation.ok) {
          safeSendWsJson(clientWs, {
            type: 'error',
            code: 'INVALID_START_PAYLOAD',
            message: validation.error,
          });
          clientWs.close(1008, 'Invalid start payload');
          return;
        }

        const { chatType: canonicalType, voice: voiceName, systemInstruction } = validation.value;

        sessionPromise = connectGeminiLiveWithRetry({
          isAborted: () => closed || clientWs.readyState !== WebSocket.OPEN,
          connectOnce: (attemptCallbacks) =>
            ai.live.connect({
              model: LIVE_GEMINI_MODEL,
              config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName },
                  },
                },
                systemInstruction,
                inputAudioTranscription: {},
                outputAudioTranscription: {},
              },
              callbacks: attemptCallbacks,
            }),
          callbacks: {
            onmessage: (message: LiveServerMessage) => {
              if (closed || clientWs.readyState !== WebSocket.OPEN) return;

              if (message.goAway) {
                safeSendWsJson(clientWs, {
                  type: 'go_away',
                  message: 'Voice session ended by server. Tap Retry to reconnect.',
                });
                return;
              }

              const content = message.serverContent;
              if (!content) return;

              if (content.interrupted) {
                safeSendWsJson(clientWs, { type: 'interrupted' });
              }

              if (content.inputTranscription?.text) {
                safeSendWsJson(clientWs, {
                  type: 'input_transcript',
                  text: content.inputTranscription.text,
                });
              }

              if (content.outputTranscription?.text) {
                safeSendWsJson(clientWs, {
                  type: 'output_transcript',
                  text: content.outputTranscription.text,
                });
              }

              for (const part of content.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  const sampleRate = parsePcmSampleRate(part.inlineData.mimeType);
                  safeSendWsJson(clientWs, {
                    type: 'audio',
                    data: part.inlineData.data,
                    sampleRate,
                  });
                }
              }

              if (content.turnComplete) {
                safeSendWsJson(clientWs, { type: 'turn_complete' });
              }
            },
            onerror: (event) => {
              if (closed) return;
              const mapped = mapGeminiError(event.error ?? event.message ?? 'Live session error');
              console.error(
                `[CHATOFF AI] Gemini Live session error (${formatErrorLogSummary(mapped)})`
              );
              safeSendWsJson(clientWs, {
                type: 'error',
                code: mapped.code,
                message: mapped.message,
                detail: mapped.detail,
              });
            },
            onclose: (event) => {
              if (closed) return;
              const reason =
                typeof event.reason === 'string' && event.reason.trim()
                  ? sanitizeErrorText(event.reason)
                  : undefined;
              const isUpstreamFailure =
                event.code === 1011 || event.code === 1006 || event.code === 1013;
              if (isUpstreamFailure) {
                const mapped = mapGeminiError(
                  `Live connection closed (code ${event.code}): ${reason || 'The service is currently unavailable.'}`
                );
                safeSendWsJson(clientWs, {
                  type: 'error',
                  code: mapped.code,
                  message: mapped.message,
                  detail: mapped.detail,
                });
              } else {
                safeSendWsJson(clientWs, {
                  type: 'closed',
                  code: event.code,
                  ...(reason ? { reason } : {}),
                });
              }
              cleanupSession();
              if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.close(1000, 'Live session ended');
              }
            },
          },
          onRetry: (attempt, maxAttempts, delayMs, mapped) => {
            console.warn(
              `[CHATOFF AI] Transient Gemini Live connect error (attempt ${attempt}/${maxAttempts}, retrying in ${delayMs}ms): ${formatErrorLogSummary(mapped)}`
            );
          },
        })
          .then((session) => {
            if (closed) {
              try {
                session.close();
              } catch {
                // Ignore
              }
              return session;
            }
            activeSession = session;
            safeSendWsJson(clientWs, {
              type: 'ready',
              model: LIVE_GEMINI_MODEL,
              apiVersion: LIVE_API_VERSION,
              voice: voiceName,
              chatType: canonicalType,
            });
            return session;
          })
          .catch((err) => {
            if (closed || (err instanceof Error && err.message === 'LIVE_CONNECT_ABORTED')) {
              cleanupSession();
              throw err;
            }
            const mapped = mapGeminiError(err);
            console.error(
              `[CHATOFF AI] Failed to connect Gemini Live (${formatErrorLogSummary(mapped)})`
            );
            safeSendWsJson(clientWs, {
              type: 'error',
              code: mapped.code,
              message: mapped.message,
              detail: mapped.detail,
            });
            cleanupSession();
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.close(1011, 'Failed to connect Live API');
            }
            throw err;
          });

        // Prevent unhandled rejection when caught inside connect chain
        sessionPromise.catch(() => {});
        return;
      }

      if (msgType === 'audio') {
        const audioData = typeof parsed.data === 'string' ? parsed.data : '';
        if (!audioData || !sessionPromise) return;
        if (audioData.length > MAX_LIVE_AUDIO_BASE64_CHARS) {
          safeSendWsJson(clientWs, {
            type: 'error',
            code: 'AUDIO_CHUNK_TOO_LARGE',
            message: 'Audio frame exceeded the maximum allowed size.',
          });
          return;
        }
        const now = Date.now();
        if (now - audioWindowStart >= 1_000) {
          audioWindowStart = now;
          audioChunksInWindow = 0;
        }
        audioChunksInWindow += 1;
        if (audioChunksInWindow > MAX_LIVE_AUDIO_CHUNKS_PER_SEC) {
          return;
        }
        void sessionPromise
          .then((session) => {
            if (closed) return;
            session.sendRealtimeInput({
              audio: {
                data: audioData,
                mimeType: 'audio/pcm;rate=16000',
              },
            });
          })
          .catch(() => {});
        return;
      }

      if (msgType === 'audio_stream_end') {
        if (!sessionPromise) return;
        void sessionPromise
          .then((session) => {
            if (closed) return;
            session.sendRealtimeInput({ audioStreamEnd: true });
          })
          .catch(() => {});
        return;
      }

      if (msgType === 'stop') {
        cleanupSession();
        if (clientWs.readyState === WebSocket.OPEN) {
          clientWs.close(1000, 'Stopped by client');
        }
      }
    });
  });
}

function isServerDirectExecution(): boolean {
  if (typeof process.argv[1] !== 'string' || !process.argv[1].trim()) {
    return false;
  }
  const resolvedArg = path.resolve(process.argv[1]);
  if (import.meta.url === pathToFileURL(resolvedArg).href) {
    return true;
  }
  try {
    return fs.realpathSync(__filename) === fs.realpathSync(resolvedArg);
  } catch {
    return false;
  }
}

if (isServerDirectExecution()) {
  createApp().catch((err) => {
    console.error('[CHATOFF AI] Failed to start server:', err);
    process.exit(1);
  });
}
