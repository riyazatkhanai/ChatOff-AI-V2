import type { TeacherToolkitInputsMap, TeacherToolkitModuleId } from '../types/chat';
import { CHATOFF_ERROR_MESSAGES, mapChatoffError } from './chatoffBranding';

export interface TeacherToolkitStreamResult {
  text: string;
  interrupted: boolean;
  model?: string;
}

class TeacherToolkitBackendClient {
  private activeController: AbortController | null = null;

  async generateStream<T extends TeacherToolkitModuleId>(
    moduleId: T,
    inputs: TeacherToolkitInputsMap[T],
    onPartial: (fullText: string) => void
  ): Promise<TeacherToolkitStreamResult> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error(CHATOFF_ERROR_MESSAGES.network_unavailable);
    }

    this.cancel();
    const controller = new AbortController();
    this.activeController = controller;
    let timedOut = false;

    const timeoutMs = 60_000;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const resetTimeout = () => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
    };
    resetTimeout();

    let accumulated = '';
    let resolvedModel: string | undefined;

    const processLine = (rawLine: string) => {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) return;
      const payloadStr = line.slice(5).trim();
      if (!payloadStr || payloadStr === '[DONE]') return;

      let parsed: {
        delta?: string;
        done?: boolean;
        model?: string;
        error?: { status?: number; code?: string; message?: string };
      };
      try {
        parsed = JSON.parse(payloadStr);
      } catch {
        return;
      }

      if (parsed.error) {
        const mapped = mapChatoffError({
          statusCode: parsed.error.status,
          code: parsed.error.code,
          rawMessage: parsed.error.message,
        });
        throw new Error(mapped.userMessage);
      }

      if (parsed.model) {
        resolvedModel = parsed.model;
      }

      if (parsed.delta) {
        accumulated += parsed.delta;
        onPartial(accumulated);
      }
    };

    try {
      const res = await fetch('/api/teacher-toolkit/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({ moduleId, inputs }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as {
          code?: string;
          message?: string;
        };
        if (res.status === 400 && errJson.message) {
          throw new Error(errJson.message);
        }
        const mapped = mapChatoffError({
          statusCode: res.status,
          code: errJson.code,
          rawMessage: errJson.message,
        });
        throw new Error(mapped.userMessage);
      }

      const reader = res.body?.getReader();
      if (!reader) {
        throw new Error(CHATOFF_ERROR_MESSAGES.technical_issue);
      }

      const decoder = new TextDecoder();
      let lineBuffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        resetTimeout();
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

      const finalText = accumulated.trim();
      if (!finalText) {
        throw new Error(CHATOFF_ERROR_MESSAGES.technical_issue);
      }

      return {
        text: finalText,
        interrupted: false,
        model: resolvedModel,
      };
    } catch (err) {
      if (timedOut) {
        throw new Error(CHATOFF_ERROR_MESSAGES.timeout);
      }
      if (controller.signal.aborted) {
        return { text: accumulated.trim(), interrupted: true, model: resolvedModel };
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        throw new Error(CHATOFF_ERROR_MESSAGES.network_unavailable);
      }
      if (err instanceof Error && err.message) {
        // Preserve explicit validation messages or already-mapped user messages
        const known = Object.values(CHATOFF_ERROR_MESSAGES).includes(err.message);
        if (known || err.message.startsWith('Please ') || err.message.startsWith('Invalid ')) {
          throw err;
        }
      }
      const mapped = mapChatoffError({
        rawMessage: err instanceof Error ? err.message : String(err),
      });
      throw new Error(mapped.userMessage);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      if (this.activeController === controller) {
        this.activeController = null;
      }
    }
  }

  cancel(): void {
    if (this.activeController) {
      this.activeController.abort();
      this.activeController = null;
    }
  }
}

export const teacherToolkitClient = new TeacherToolkitBackendClient();
