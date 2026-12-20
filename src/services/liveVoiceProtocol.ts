import { composeSystemInstruction, resolveCanonicalChatType } from './promptCompositionEngine.ts';
import type { SubjectId } from '../types/chat.ts';

/**
 * Authoritative Gemini Live API configuration and shared protocol helpers.
 * Matches Android LiveVoiceSessionManager.kt and official @google/genai Live API spec.
 */
export const LIVE_GEMINI_MODEL = 'gemini-4-live';
export const LIVE_API_VERSION = 'v1beta';

export const ALLOWED_LIVE_VOICES = ['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir'] as const;
export type LiveVoiceName = (typeof ALLOWED_LIVE_VOICES)[number];
export const DEFAULT_LIVE_VOICE: LiveVoiceName = 'Zephyr';

export const INPUT_PCM_SAMPLE_RATE = 16_000;
export const OUTPUT_PCM_SAMPLE_RATE = 24_000;

export const MAX_LIVE_PROJECT_INSTRUCTIONS_CHARS = 4_000;
export const MAX_LIVE_HISTORY_ITEMS = 6;
export const MAX_LIVE_HISTORY_ITEM_CHARS = 320;
export const MAX_LIVE_AUDIO_BASE64_CHARS = 65_536;
export const MAX_CONCURRENT_LIVE_SESSIONS_PER_IP = 2;
export const MAX_LIVE_AUDIO_CHUNKS_PER_SEC = 60;
export const MAX_LIVE_SESSION_DURATION_MS = 20 * 60 * 1000;

/**
 * Exact Android LiveVoiceSessionManager.kt real-time voice conversation protocol.
 */
export const REALTIME_VOICE_PROTOCOL = `REAL-TIME VOICE CONVERSATION PROTOCOL:
- You are speaking directly with the student in a live, bidirectional voice conversation.
- Respond naturally in spoken language with clear, concise explanations suitable for listening.
- Avoid reading out raw markdown symbols like asterisks, hashtags, or pipe tables.
- Keep your teaching personality and subject expertise strictly faithful to your role above.
- If the student interrupts you mid-sentence, immediately stop your previous point and address their new question.`;

export interface LiveVoiceHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface LiveVoicePromptInput {
  subjectId: SubjectId;
  projectInstructions?: string | null;
  recentHistory?: ReadonlyArray<LiveVoiceHistoryTurn> | null;
}

export interface ValidatedLiveStartRequest {
  chatType: SubjectId;
  voice: LiveVoiceName;
  projectInstructions: string | null;
  history: LiveVoiceHistoryTurn[];
  systemInstruction: string;
}

const ALLOWED_VOICE_SET = new Set<string>(ALLOWED_LIVE_VOICES);

/**
 * Mirrors Android LiveVoiceSessionManager.buildVoiceSystemInstruction:
 * 1. Exact selected Subject.systemPrompt (via composeSystemInstruction)
 * 2. Active Project Workspace Instructions (ONLY when conversation belongs to a project)
 * 3. REAL-TIME VOICE CONVERSATION PROTOCOL
 * 4. Up to 6 recent completed messages capped at 320 chars each
 */
export function composeLiveVoiceSystemInstruction(input: LiveVoicePromptInput): string {
  const baseInstruction = composeSystemInstruction({
    subjectId: input.subjectId,
    projectInstructions: input.projectInstructions ?? null,
    includeIdentityRules: true,
    includeVisualGuidance: false,
  });

  const sections: string[] = [baseInstruction, REALTIME_VOICE_PROTOCOL];

  const recentContext = (input.recentHistory ?? [])
    .filter((item) => item && typeof item.content === 'string' && item.content.trim().length > 0)
    .slice(-MAX_LIVE_HISTORY_ITEMS);

  if (recentContext.length > 0) {
    const lines = recentContext.map((item) => {
      const speaker = item.role === 'user' ? 'Student' : 'Teacher';
      const cleaned = item.content.replace(/\s+/g, ' ').trim().slice(0, MAX_LIVE_HISTORY_ITEM_CHARS);
      return `${speaker}: ${cleaned}`;
    });
    sections.push(`RECENT CHAT CONTEXT IN THIS CONVERSATION:\n${lines.join('\n')}`);
  }

  return sections.join('\n\n').trim();
}

/**
 * Mirrors Android LiveVoiceSessionManager.parsePcmSampleRate.
 * Parses `rate=<hz>` from audio/pcm MIME types and falls back safely to 24000 Hz.
 */
export function parsePcmSampleRate(
  mimeType: string | undefined | null,
  fallbackHz: number = OUTPUT_PCM_SAMPLE_RATE
): number {
  if (!mimeType || typeof mimeType !== 'string') return fallbackHz;
  const match = /rate=(\d+)/i.exec(mimeType);
  if (!match) return fallbackHz;
  const parsed = Number.parseInt(match[1], 10);
  if (!Number.isFinite(parsed) || parsed < 8_000 || parsed > 48_000) {
    return fallbackHz;
  }
  return parsed;
}

/**
 * Validates and sanitizes the WebSocket `{ type: 'start', ... }` payload before
 * opening an upstream Gemini Live session.
 */
export function validateLiveStartPayload(
  payload: unknown
): { ok: true; value: ValidatedLiveStartRequest } | { ok: false; error: string } {
  if (!payload || typeof payload !== 'object') {
    return { ok: false, error: 'Start payload must be an object.' };
  }

  const record = payload as Record<string, unknown>;
  const rawChatType =
    record.chatType === undefined || record.chatType === null
      ? 'start_new_chat'
      : record.chatType;
  const canonicalType = resolveCanonicalChatType(rawChatType);
  if (!canonicalType) {
    return { ok: false, error: 'Invalid chat subject for voice session.' };
  }

  const rawVoice = typeof record.voice === 'string' ? record.voice.trim() : DEFAULT_LIVE_VOICE;
  const voice: LiveVoiceName = ALLOWED_VOICE_SET.has(rawVoice)
    ? (rawVoice as LiveVoiceName)
    : DEFAULT_LIVE_VOICE;

  const cleanedProjectInstructions =
    typeof record.projectInstructions === 'string'
      ? record.projectInstructions.trim().slice(0, MAX_LIVE_PROJECT_INSTRUCTIONS_CHARS)
      : '';
  const projectInstructions = cleanedProjectInstructions.length > 0 ? cleanedProjectInstructions : null;

  const history: LiveVoiceHistoryTurn[] = [];
  if (Array.isArray(record.history)) {
    for (const item of record.history.slice(-MAX_LIVE_HISTORY_ITEMS)) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Record<string, unknown>;
      const role =
        entry.role === 'user' ? 'user' : entry.role === 'assistant' ? 'assistant' : null;
      const content = typeof entry.content === 'string' ? entry.content.trim() : '';
      if (role && content) {
        history.push({
          role,
          content: content.slice(0, MAX_LIVE_HISTORY_ITEM_CHARS),
        });
      }
    }
  }

  const systemInstruction = composeLiveVoiceSystemInstruction({
    subjectId: canonicalType,
    projectInstructions,
    recentHistory: history,
  });

  return {
    ok: true,
    value: {
      chatType: canonicalType,
      voice,
      projectInstructions,
      history,
      systemInstruction,
    },
  };
}
