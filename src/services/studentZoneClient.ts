/**
 * CHATOFF AI — Student Learning Zone API Client (Web Preview)
 *
 * Typed browser client for:
 * - POST /api/student-zone/quiz/generate
 * - POST /api/student-zone/quiz/evaluate-short-answers
 * - POST /api/student-zone/practice/generate
 * - POST /api/student-zone/companion/stream (SSE)
 */

import type { LearningLanguageId, ValidatedQuizTestConfig } from '../data/studentLearningZone';
import { CHATOFF_ERROR_MESSAGES, mapChatoffError } from './chatoffBranding';
import type {
  CompanionChatMessage,
  CompanionContext,
  ParsedTestPaperResult,
  ShortAnswerGradingItem,
  ShortAnswerRubricGrade,
} from './studentZoneEngine';

export class StudentZoneApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'StudentZoneApiError';
    this.status = status;
    this.code = code;
  }
}

async function postJson<T>(
  url: string,
  body: unknown,
  signal?: AbortSignal
): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new StudentZoneApiError(CHATOFF_ERROR_MESSAGES.network_unavailable, 0, 'OFFLINE');
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new StudentZoneApiError('Request cancelled.', 0, 'ABORTED');
    }
    throw new StudentZoneApiError(CHATOFF_ERROR_MESSAGES.network_unavailable, 0, 'NETWORK_ERROR');
  }

  const parsed = (await response.json().catch(() => null)) as
    | (T & { message?: string; code?: string; status?: number; error?: { message?: string; code?: string } })
    | null;

  if (!response.ok || !parsed) {
    const rawMsg = parsed?.message ?? parsed?.error?.message;
    const rawCode = parsed?.code ?? parsed?.error?.code ?? `HTTP_${response.status}`;
    const userMessage =
      response.status === 400 && rawMsg
        ? rawMsg
        : mapChatoffError({ statusCode: response.status, code: rawCode, rawMessage: rawMsg })
            .userMessage;
    throw new StudentZoneApiError(userMessage, response.status, rawCode);
  }

  return parsed;
}

export async function generateQuizTestPaper(
  config: ValidatedQuizTestConfig,
  signal?: AbortSignal
): Promise<ParsedTestPaperResult> {
  return postJson<ParsedTestPaperResult>('/api/student-zone/quiz/generate', { config }, signal);
}

export async function evaluateShortAnswersWithAi(
  language: LearningLanguageId,
  items: ShortAnswerGradingItem[],
  signal?: AbortSignal
): Promise<Record<string, ShortAnswerRubricGrade>> {
  const res = await postJson<{ grades: Record<string, ShortAnswerRubricGrade> }>(
    '/api/student-zone/quiz/evaluate-short-answers',
    { language, items },
    signal
  );
  return res.grades ?? {};
}

export async function generatePracticeDrill(
  config: ValidatedQuizTestConfig,
  signal?: AbortSignal
): Promise<ParsedTestPaperResult> {
  return postJson<ParsedTestPaperResult>('/api/student-zone/practice/generate', { config }, signal);
}

export async function streamCompanionReply(
  params: {
    context: CompanionContext;
    history: Pick<CompanionChatMessage, 'role' | 'content'>[];
    message: string;
  },
  callbacks: {
    onDelta: (delta: string, accumulated: string) => void;
    onModel?: (model: string) => void;
  },
  signal?: AbortSignal
): Promise<{ text: string; model: string; aborted: boolean }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new StudentZoneApiError(CHATOFF_ERROR_MESSAGES.network_unavailable, 0, 'OFFLINE');
  }

  let response: Response;
  try {
    response = await fetch('/api/student-zone/companion/stream', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify(params),
      signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { text: '', model: 'chatoff-ai', aborted: true };
    }
    throw new StudentZoneApiError(CHATOFF_ERROR_MESSAGES.network_unavailable, 0, 'NETWORK_ERROR');
  }

  if (!response.ok || !response.body) {
    const errBody = (await response.json().catch(() => null)) as
      | { message?: string; code?: string }
      | null;
    const mapped = mapChatoffError({
      statusCode: response.status,
      code: errBody?.code,
      rawMessage: errBody?.message,
    });
    throw new StudentZoneApiError(
      response.status === 400 && errBody?.message ? errBody.message : mapped.userMessage,
      response.status,
      errBody?.code ?? `HTTP_${response.status}`
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let accumulated = '';
  let resolvedModel = 'chatoff-ai';

  const processLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return;
    const jsonStr = line.slice(5).trim();
    if (!jsonStr || jsonStr === '[DONE]') return;
    let payload: {
      delta?: string;
      reset?: boolean;
      done?: boolean;
      model?: string;
      error?: { status?: number; code?: string; message?: string };
    };
    try {
      payload = JSON.parse(jsonStr);
    } catch {
      return;
    }
    if (payload.error) {
      const mapped = mapChatoffError({
        statusCode: payload.error.status ?? 503,
        code: payload.error.code,
        rawMessage: payload.error.message,
      });
      throw new StudentZoneApiError(
        mapped.userMessage,
        payload.error.status ?? mapped.statusCode,
        payload.error.code ?? 'STREAM_ERROR'
      );
    }
    if (payload.reset) {
      accumulated = '';
      callbacks.onDelta('', '');
      return;
    }
    if (typeof payload.model === 'string' && payload.model) {
      resolvedModel = payload.model;
      callbacks.onModel?.(resolvedModel);
    }
    if (typeof payload.delta === 'string' && payload.delta.length > 0) {
      accumulated += payload.delta;
      callbacks.onDelta(payload.delta, accumulated);
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const l of lines) processLine(l);
    }
    buffer += decoder.decode();
    if (buffer.trim()) processLine(buffer);
    if (!accumulated.trim()) {
      throw new StudentZoneApiError(CHATOFF_ERROR_MESSAGES.empty_response, 502, 'EMPTY_RESPONSE');
    }
    return { text: accumulated, model: resolvedModel, aborted: false };
  } catch (err) {
    if (err instanceof StudentZoneApiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      return { text: accumulated, model: resolvedModel, aborted: true };
    }
    throw new StudentZoneApiError(CHATOFF_ERROR_MESSAGES.network_unavailable, 0, 'NETWORK_ERROR');
  }
}
