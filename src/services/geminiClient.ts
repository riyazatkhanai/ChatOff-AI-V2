import type { AttachmentType, ChatMessage, GeminiServiceStatus, SubjectId } from '../types/chat';
import { CHATOFF_ERROR_MESSAGES, mapChatoffError } from './chatoffBranding';
import type { DocumentContextPayload } from './documentAttachmentService';
import type { InlineImagePayload } from './imageAttachmentService';

export interface StreamResult {
  text: string;
  interrupted: boolean;
}

export interface ChatRequestContext {
  projectInstructions?: string | null;
  projectRetrievedContext?: string | null;
  conversationRetrievedContext?: string | null;
  attachmentTypes?: AttachmentType[];
  images?: InlineImagePayload[];
  documentContexts?: DocumentContextPayload[];
}

class GeminiBackendWebClient {
  private activeController: AbortController | null = null;

  async checkHealth(): Promise<GeminiServiceStatus> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { kind: 'offline' };
    }
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      if (!res.ok) {
        return {
          kind: 'error',
          message: mapChatoffError({ statusCode: res.status }).userMessage,
        };
      }
      const data = (await res.json()) as {
        status?: string;
        model?: string;
        provider?: string;
        apiConfigured?: boolean;
        rateLimitPerMinute?: number;
      };
      if (data.apiConfigured && data.status === 'online') {
        return {
          kind: 'online',
          model: data.model ?? 'gemini-3.1-flash-lite',
          provider: data.provider ?? 'Google Gemini Developer API',
          rateLimitPerMinute: data.rateLimitPerMinute ?? 12,
        };
      }
      return {
        kind: 'error',
        model: data.model,
        message: CHATOFF_ERROR_MESSAGES.service_unavailable,
      };
    } catch {
      return typeof navigator !== 'undefined' && !navigator.onLine
        ? { kind: 'offline' }
        : { kind: 'error', message: CHATOFF_ERROR_MESSAGES.service_unavailable };
    }
  }

  async streamChat(
    chatType: SubjectId,
    priorMessages: ChatMessage[],
    userPrompt: string,
    onPartial: (fullText: string) => void,
    context?: ChatRequestContext
  ): Promise<StreamResult> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error(CHATOFF_ERROR_MESSAGES.network_unavailable);
    }

    this.cancel();
    const controller = new AbortController();
    this.activeController = controller;
    let timedOut = false;

    const hasImages = Boolean(context?.images && context.images.length > 0);
    const hasDocuments = Boolean(context?.documentContexts && context.documentContexts.length > 0);
    const timeoutMs = hasImages || hasDocuments ? 65_000 : 45_000;

    const resetTimeout = () => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
    };
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    resetTimeout();

    const history = priorMessages
      .filter((m) => {
        if (m.status !== 'complete') return false;
        const hasText = m.content.trim().length > 0;
        const hasAtt = Boolean(m.attachments && m.attachments.length > 0);
        return hasText || hasAtt;
      })
      .slice(-24)
      .map((m) => {
        const text = m.content.trim();
        const atts = m.attachments ?? [];
        const attNames = atts.map((a) => a.fileName).join(', ');
        const hasNonImage = atts.some((a) => a.type !== 'image');
        const label = hasNonImage ? 'Attached file(s)' : 'Attached image(s)';
        const combined =
          attNames && text
            ? `[${label}: ${attNames}]\n${text}`
            : attNames
            ? `[${label}: ${attNames}]`
            : text;
        return {
          role: m.role,
          content: combined,
        };
      });

    let accumulated = '';

    const processLine = (rawLine: string) => {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) return;
      const payloadStr = line.slice(5).trim();
      if (!payloadStr || payloadStr === '[DONE]') return;

      let parsed: {
        delta?: string;
        done?: boolean;
        error?: { status?: number; message?: string };
      };
      try {
        parsed = JSON.parse(payloadStr);
      } catch {
        return;
      }

      if (parsed.error) {
        const mapped = mapChatoffError({
          statusCode: parsed.error.status,
          rawMessage: parsed.error.message,
        });
        throw new Error(mapped.userMessage);
      }

      if (parsed.delta) {
        accumulated += parsed.delta;
        onPartial(accumulated);
      }
    };

    try {
      const payload: Record<string, unknown> = {
        chatType,
        message: userPrompt,
        history,
      };
      const cleanedProjectInstr = context?.projectInstructions?.trim();
      if (cleanedProjectInstr) {
        payload.projectInstructions = cleanedProjectInstr;
      }
      const cleanedRetrievedContext = context?.projectRetrievedContext?.trim();
      if (cleanedRetrievedContext) {
        payload.projectRetrievedContext = cleanedRetrievedContext;
      }
      const cleanedConvRetrievedContext = context?.conversationRetrievedContext?.trim();
      if (cleanedConvRetrievedContext) {
        payload.conversationRetrievedContext = cleanedConvRetrievedContext;
      }

      const attachmentTypes: AttachmentType[] = [...(context?.attachmentTypes ?? [])];
      if (hasImages && !attachmentTypes.includes('image')) {
        attachmentTypes.push('image');
      }
      if (hasDocuments && context?.documentContexts) {
        for (const doc of context.documentContexts) {
          if (!attachmentTypes.includes(doc.type)) {
            attachmentTypes.push(doc.type);
          }
        }
      }
      if (attachmentTypes.length > 0) {
        payload.attachmentTypes = attachmentTypes;
      }
      if (hasImages && context?.images) {
        payload.images = context.images;
      }
      if (hasDocuments && context?.documentContexts) {
        payload.documentContexts = context.documentContexts;
      }

      const res = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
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

      // Flush any trailing line left in the buffer when stream closes
      lineBuffer += decoder.decode();
      if (lineBuffer.trim()) {
        processLine(lineBuffer);
      }

      return { text: accumulated.trim(), interrupted: false };
    } catch (err) {
      if (timedOut) {
        throw new Error(CHATOFF_ERROR_MESSAGES.timeout);
      }
      if (controller.signal.aborted) {
        return { text: accumulated.trim(), interrupted: true };
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        throw new Error(CHATOFF_ERROR_MESSAGES.network_unavailable);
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

export const geminiClient = new GeminiBackendWebClient();
