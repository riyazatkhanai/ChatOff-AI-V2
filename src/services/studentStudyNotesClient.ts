/**
 * CHATOFF AI — Student Learning Zone (Phase 2)
 * Real SSE Streaming Client for AI Study Notes Generation.
 * Connects to server-side Gemini endpoint `/api/student-learning-zone/study-notes/generate`.
 */

import { CHATOFF_ERROR_MESSAGES, mapChatoffError } from './chatoffBranding';
import type { StudyNotesGenerationPayload } from './studentStudyNotesPrompts';

export interface StudyNotesStreamResult {
  text: string;
  model: string;
  aborted: boolean;
}

export interface StudyNotesStreamCallbacks {
  onDelta: (delta: string, accumulated: string) => void;
  onModel?: (model: string) => void;
}

export class StudyNotesRequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly isNetworkError: boolean;

  constructor(message: string, status: number, code: string, isNetworkError = false) {
    super(message);
    this.name = 'StudyNotesRequestError';
    this.status = status;
    this.code = code;
    this.isNetworkError = isNetworkError;
  }
}

interface SseErrorPayload {
  status?: number;
  upstreamStatus?: number;
  code?: string;
  googleStatus?: string;
  reason?: string;
  message?: string;
}

export type FetchLike = typeof fetch;

export class StudentStudyNotesClient {
  private activeController: AbortController | null = null;
  private readonly fetchImpl: FetchLike;
  private readonly endpoint: string;
  private readonly inactivityTimeoutMs: number;

  constructor(options?: {
    fetchImpl?: FetchLike;
    endpoint?: string;
    inactivityTimeoutMs?: number;
  }) {
    this.fetchImpl = options?.fetchImpl ?? ((...args) => fetch(...args));
    this.endpoint = options?.endpoint ?? '/api/student-learning-zone/study-notes/generate';
    // Generous per-chunk inactivity timeout (reset on each delta) so comprehensive
    // 17-section Study Notes + Exercises + Solutions never prematurely abort.
    this.inactivityTimeoutMs = options?.inactivityTimeoutMs ?? 90_000;
  }

  cancel(): void {
    if (this.activeController) {
      this.activeController.abort();
      this.activeController = null;
    }
  }

  isActive(): boolean {
    return this.activeController !== null;
  }

  async generateStream(
    payload: StudyNotesGenerationPayload,
    callbacks: StudyNotesStreamCallbacks
  ): Promise<StudyNotesStreamResult> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new StudyNotesRequestError(
        CHATOFF_ERROR_MESSAGES.network_unavailable,
        0,
        'OFFLINE',
        true
      );
    }

    // Prevent duplicate concurrent generations by aborting any prior in-flight stream
    this.cancel();
    const controller = new AbortController();
    this.activeController = controller;

    let timedOut = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const resetInactivityTimer = () => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, this.inactivityTimeoutMs);
    };

    resetInactivityTimer();

    let accumulated = '';
    let resolvedModel = '';

    const processLine = (rawLine: string) => {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) return;
      const jsonLine = line.slice(5).trim();
      if (!jsonLine || jsonLine === '[DONE]') return;

      let parsed: {
        delta?: string;
        reset?: boolean;
        done?: boolean;
        model?: string;
        hasContent?: boolean;
        error?: SseErrorPayload;
      };
      try {
        parsed = JSON.parse(jsonLine);
      } catch {
        return;
      }

      if (parsed.error) {
        const mapped = mapChatoffError({
          statusCode: parsed.error.status ?? 503,
          code: parsed.error.code,
          rawMessage: parsed.error.message,
        });
        throw new StudyNotesRequestError(
          mapped.userMessage,
          parsed.error.status ?? mapped.statusCode,
          parsed.error.code ?? 'STREAM_ERROR'
        );
      }

      if (parsed.reset) {
        accumulated = '';
        callbacks.onDelta('', '');
        return;
      }

      if (typeof parsed.model === 'string' && parsed.model) {
        resolvedModel = parsed.model;
        callbacks.onModel?.(resolvedModel);
      }

      if (typeof parsed.delta === 'string' && parsed.delta.length > 0) {
        accumulated += parsed.delta;
        callbacks.onDelta(parsed.delta, accumulated);
      }
    };

    try {
      const response = await this.fetchImpl(this.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!response.ok) {
        let serverError: SseErrorPayload | null = null;
        try {
          const parsed = (await response.json()) as SseErrorPayload & {
            error?: SseErrorPayload | string;
          };
          if (typeof parsed.error === 'string') {
            serverError = { status: response.status, code: parsed.code, message: parsed.error };
          } else if (parsed.error && typeof parsed.error === 'object') {
            serverError = parsed.error;
          } else if (typeof parsed.message === 'string' || typeof parsed.code === 'string') {
            serverError = {
              status: parsed.status ?? response.status,
              upstreamStatus: parsed.upstreamStatus,
              code: parsed.code,
              googleStatus: parsed.googleStatus,
              reason: parsed.reason,
              message: parsed.message,
            };
          }
        } catch {
          // Non-JSON response body
        }

        const mappedMessage =
          response.status === 400 && serverError?.message
            ? serverError.message
            : mapChatoffError({
                statusCode: serverError?.status ?? response.status,
                code: serverError?.code,
                rawMessage: serverError?.message,
              }).userMessage;

        throw new StudyNotesRequestError(
          mappedMessage,
          serverError?.status ?? response.status,
          serverError?.code ?? `HTTP_${response.status}`
        );
      }

      if (!response.body) {
        throw new StudyNotesRequestError(
          CHATOFF_ERROR_MESSAGES.service_unavailable,
          503,
          'NO_STREAM_BODY'
        );
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let lineBuffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        resetInactivityTimer();

        lineBuffer += decoder.decode(value, { stream: true });
        const lines = lineBuffer.split('\n');
        lineBuffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          processLine(rawLine);
        }
      }

      lineBuffer += decoder.decode();
      if (lineBuffer.trim()) {
        processLine(lineBuffer);
      }

      if (!accumulated.trim()) {
        throw new StudyNotesRequestError(
          CHATOFF_ERROR_MESSAGES.empty_response,
          502,
          'EMPTY_RESPONSE'
        );
      }

      return {
        text: accumulated,
        model: resolvedModel || 'chatoff-ai',
        aborted: false,
      };
    } catch (err) {
      if (err instanceof StudyNotesRequestError) {
        throw err;
      }

      if (err instanceof Error && err.name === 'AbortError') {
        if (timedOut) {
          throw new StudyNotesRequestError(
            CHATOFF_ERROR_MESSAGES.timeout,
            504,
            'TIMEOUT',
            true
          );
        }
        return {
          text: accumulated,
          model: resolvedModel || 'chatoff-ai',
          aborted: true,
        };
      }

      throw new StudyNotesRequestError(
        CHATOFF_ERROR_MESSAGES.network_unavailable,
        0,
        'NETWORK_ERROR',
        true
      );
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      if (this.activeController === controller) {
        this.activeController = null;
      }
    }
  }
}

export const studentStudyNotesClient = new StudentStudyNotesClient();
