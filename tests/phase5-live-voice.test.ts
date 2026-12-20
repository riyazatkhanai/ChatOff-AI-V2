import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { APPROVED_CHAT_OPTIONS } from '../src/data/subjects.ts';
import {
  ALLOWED_LIVE_VOICES,
  DEFAULT_LIVE_VOICE,
  INPUT_PCM_SAMPLE_RATE,
  LIVE_API_VERSION,
  LIVE_GEMINI_MODEL,
  MAX_LIVE_HISTORY_ITEMS,
  MAX_LIVE_HISTORY_ITEM_CHARS,
  MAX_LIVE_PROJECT_INSTRUCTIONS_CHARS,
  OUTPUT_PCM_SAMPLE_RATE,
  REALTIME_VOICE_PROTOCOL,
  composeLiveVoiceSystemInstruction,
  parsePcmSampleRate,
  validateLiveStartPayload,
} from '../src/services/liveVoiceProtocol.ts';
import {
  computeRms,
  downsampleBuffer,
  float32ToPcm16Base64,
  mapMicrophoneError,
  mergeTranscriptChunk,
  pcm16Base64ToFloat32,
} from '../src/services/liveVoiceClient.ts';
import { PROJECT_INSTRUCTIONS_HEADER } from '../src/services/promptCompositionEngine.ts';
import {
  connectGeminiLiveWithRetry,
  isTransientLiveConnectError,
} from '../server.ts';

test('Live API model and v1beta API version match verified official specification', () => {
  assert.equal(LIVE_GEMINI_MODEL, 'gemini-4-live');
  assert.equal(LIVE_API_VERSION, 'v1beta');
  assert.equal(INPUT_PCM_SAMPLE_RATE, 16_000);
  assert.equal(OUTPUT_PCM_SAMPLE_RATE, 24_000);
  assert.equal(DEFAULT_LIVE_VOICE, 'Zephyr');
  assert.ok(ALLOWED_LIVE_VOICES.includes('Zephyr'));
  assert.ok(ALLOWED_LIVE_VOICES.includes('Puck'));
  assert.ok(ALLOWED_LIVE_VOICES.includes('Charon'));
  assert.ok(ALLOWED_LIVE_VOICES.includes('Kore'));
  assert.ok(ALLOWED_LIVE_VOICES.includes('Fenrir'));
});

test('REALTIME_VOICE_PROTOCOL matches Android LiveVoiceSessionManager.kt verbatim', () => {
  const androidPath = path.resolve(
    process.cwd(),
    'android/app/src/main/java/com/chatoff/ai/ai/LiveVoiceSessionManager.kt'
  );
  const kotlinSrc = fs.readFileSync(androidPath, 'utf8');
  for (const line of REALTIME_VOICE_PROTOCOL.split('\n')) {
    assert.ok(
      kotlinSrc.includes(line),
      `Android LiveVoiceSessionManager.kt missing protocol line: ${line}`
    );
  }
});

test('composeLiveVoiceSystemInstruction preserves exact Subject prompt for all 7 approved options', () => {
  for (const subject of APPROVED_CHAT_OPTIONS) {
    const prompt = composeLiveVoiceSystemInstruction({
      subjectId: subject.id,
      projectInstructions: null,
      recentHistory: [],
    });

    assert.ok(
      prompt.startsWith(subject.systemPrompt),
      `Live voice prompt for ${subject.id} must start verbatim with Subject.systemPrompt`
    );
    assert.ok(prompt.includes(REALTIME_VOICE_PROTOCOL));
    assert.ok(
      !prompt.includes(PROJECT_INSTRUCTIONS_HEADER),
      `General chat (${subject.id}) must NOT include PROJECT WORKSPACE INSTRUCTIONS`
    );
    assert.ok(!prompt.includes('RECENT CHAT CONTEXT IN THIS CONVERSATION:'));
  }
});

test('composeLiveVoiceSystemInstruction injects active Project Instructions ONLY for project chats', () => {
  const mathSubject = APPROVED_CHAT_OPTIONS.find((s) => s.id === 'mathematics')!;
  const projectInstr = 'Focus strictly on Class 10 CBSE Trigonometry and speak slowly.';

  const projectPrompt = composeLiveVoiceSystemInstruction({
    subjectId: 'mathematics',
    projectInstructions: projectInstr,
    recentHistory: [
      { role: 'user', content: 'What is sin 30 degrees?' },
      { role: 'assistant', content: 'Sine of 30 degrees is 1/2.' },
    ],
  });

  const generalPrompt = composeLiveVoiceSystemInstruction({
    subjectId: 'mathematics',
    projectInstructions: null,
    recentHistory: [],
  });

  const subjectIdx = projectPrompt.indexOf(mathSubject.systemPrompt);
  const projectHeaderIdx = projectPrompt.indexOf(PROJECT_INSTRUCTIONS_HEADER);
  const projectBodyIdx = projectPrompt.indexOf(projectInstr);
  const voiceProtocolIdx = projectPrompt.indexOf(REALTIME_VOICE_PROTOCOL);
  const recentContextIdx = projectPrompt.indexOf('RECENT CHAT CONTEXT IN THIS CONVERSATION:');

  assert.equal(subjectIdx, 0);
  assert.ok(projectHeaderIdx > subjectIdx);
  assert.ok(projectBodyIdx > projectHeaderIdx);
  assert.ok(voiceProtocolIdx > projectBodyIdx);
  assert.ok(recentContextIdx > voiceProtocolIdx);
  assert.ok(projectPrompt.includes('Student: What is sin 30 degrees?'));
  assert.ok(projectPrompt.includes('Teacher: Sine of 30 degrees is 1/2.'));

  assert.ok(!generalPrompt.includes(PROJECT_INSTRUCTIONS_HEADER));
  assert.ok(!generalPrompt.includes(projectInstr));
});

test('composeLiveVoiceSystemInstruction caps recent history to last 6 turns and 320 chars per turn', () => {
  const longText = 'A'.repeat(500);
  const history = Array.from({ length: 10 }, (_, idx) => ({
    role: (idx % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
    content: `Turn-${idx}-${longText}`,
  }));

  const prompt = composeLiveVoiceSystemInstruction({
    subjectId: 'science',
    projectInstructions: null,
    recentHistory: history,
  });

  assert.ok(!prompt.includes('Turn-0-'));
  assert.ok(!prompt.includes('Turn-3-'));
  assert.ok(prompt.includes('Turn-4-'));
  assert.ok(prompt.includes('Turn-9-'));

  const contextSection = prompt.split('RECENT CHAT CONTEXT IN THIS CONVERSATION:\n')[1] ?? '';
  const lines = contextSection.split('\n');
  assert.equal(lines.length, MAX_LIVE_HISTORY_ITEMS);
  for (const line of lines) {
    const body = line.replace(/^(Student|Teacher): /, '');
    assert.ok(body.length <= MAX_LIVE_HISTORY_ITEM_CHARS);
  }
});

test('validateLiveStartPayload validates chatType, legacy aliases, voice allowlist, and bounds', () => {
  // Valid project session
  const valid = validateLiveStartPayload({
    chatType: 'science',
    voice: 'Kore',
    projectInstructions: '  Organic chemistry revision only.  ',
    history: [{ role: 'user', content: 'Explain alkanes' }],
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.value.chatType, 'science');
    assert.equal(valid.value.voice, 'Kore');
    assert.equal(valid.value.projectInstructions, 'Organic chemistry revision only.');
    assert.ok(valid.value.systemInstruction.includes(PROJECT_INSTRUCTIONS_HEADER));
  }

  // Legacy alias resolves cleanly and unknown voice falls back safely to Zephyr
  const alias = validateLiveStartPayload({
    chatType: 'blank_chat',
    voice: 'NonExistentVoice',
  });
  assert.equal(alias.ok, true);
  if (alias.ok) {
    assert.equal(alias.value.chatType, 'start_new_chat');
    assert.equal(alias.value.voice, DEFAULT_LIVE_VOICE);
    assert.equal(alias.value.projectInstructions, null);
  }

  // Invalid chatType is strictly rejected
  const invalid = validateLiveStartPayload({
    chatType: 'hacking_tutor',
    voice: 'Zephyr',
  });
  assert.equal(invalid.ok, false);

  // Oversized project instructions are safely bounded
  const oversized = validateLiveStartPayload({
    chatType: 'computer_basics',
    projectInstructions: 'X'.repeat(MAX_LIVE_PROJECT_INSTRUCTIONS_CHARS + 500),
  });
  assert.equal(oversized.ok, true);
  if (oversized.ok) {
    assert.equal(
      oversized.value.projectInstructions?.length,
      MAX_LIVE_PROJECT_INSTRUCTIONS_CHARS
    );
  }
});

test('parsePcmSampleRate parses rate parameter accurately with Android-matching bounds', () => {
  assert.equal(parsePcmSampleRate('audio/pcm;rate=24000'), 24_000);
  assert.equal(parsePcmSampleRate('audio/pcm; rate=16000'), 16_000);
  assert.equal(parsePcmSampleRate('AUDIO/PCM;RATE=48000'), 48_000);
  assert.equal(parsePcmSampleRate('audio/pcm'), 24_000);
  assert.equal(parsePcmSampleRate('audio/pcm;rate=999999'), 24_000);
  assert.equal(parsePcmSampleRate('audio/pcm;rate=1000'), 24_000);
  assert.equal(parsePcmSampleRate(undefined), 24_000);
});

test('PCM 16-bit little-endian encode/decode round-trip, downsampling, and RMS calculation', () => {
  // 48 kHz -> 16 kHz downsample reduces length by factor of 3
  const input48k = new Float32Array(480);
  for (let i = 0; i < input48k.length; i++) {
    input48k[i] = Math.sin((2 * Math.PI * 440 * i) / 48_000) * 0.5;
  }
  const down16k = downsampleBuffer(input48k, 48_000, 16_000);
  assert.equal(down16k.length, 160);

  // Base64 PCM16 round-trip stays within quantization tolerance
  const b64 = float32ToPcm16Base64(down16k);
  assert.ok(b64.length > 0);
  const decoded = pcm16Base64ToFloat32(b64);
  assert.equal(decoded.length, down16k.length);
  for (let i = 0; i < decoded.length; i++) {
    assert.ok(Math.abs(decoded[i] - down16k[i]) < 0.001, `Sample ${i} drifted`);
  }

  // RMS of silence is 0; RMS of sine wave is positive and clamped <= 1
  assert.equal(computeRms(new Float32Array(128)), 0);
  const level = computeRms(decoded);
  assert.ok(level > 0.3 && level <= 1);
});

test('mergeTranscriptChunk handles both incremental deltas and cumulative updates cleanly', () => {
  assert.equal(mergeTranscriptChunk('', 'Hello'), 'Hello');
  assert.equal(mergeTranscriptChunk('Hello', ' world'), 'Hello world');
  assert.equal(mergeTranscriptChunk('Hello', 'Hello world!'), 'Hello world!');
  assert.equal(mergeTranscriptChunk('What is', ' photosynthesis?'), 'What is photosynthesis?');
});

test('mapMicrophoneError maps NotAllowedError and NotFoundError to actionable messages', () => {
  const denied = new Error('Permission denied');
  denied.name = 'NotAllowedError';
  const mappedDenied = mapMicrophoneError(denied);
  assert.equal(mappedDenied.code, 'MIC_PERMISSION_DENIED');
  assert.ok(mappedDenied.message.toLowerCase().includes('permission'));

  const notFound = new Error('Requested device not found');
  notFound.name = 'NotFoundError';
  const mappedNotFound = mapMicrophoneError(notFound);
  assert.equal(mappedNotFound.code, 'MIC_NOT_FOUND');
  assert.ok(mappedNotFound.message.toLowerCase().includes('microphone'));
});

test('isTransientLiveConnectError retries transient 503/1011 errors and blocks permanent errors', () => {
  const err1011 = new Error(
    'Live connection closed before setup completed (code 1011): The service is currently unavailable.'
  );
  assert.equal(
    isTransientLiveConnectError(
      { status: 503, code: 'SERVICE_UNAVAILABLE', detail: err1011.message },
      err1011
    ),
    true
  );
  assert.equal(
    isTransientLiveConnectError(
      { status: 504, code: 'TIMEOUT', detail: 'Connection timed out' },
      new Error('Connection timed out')
    ),
    true
  );
  assert.equal(
    isTransientLiveConnectError(
      { status: 401, code: 'API_KEY_INVALID', detail: 'API key not valid' },
      new Error('Live connection closed before setup completed (code 1007): API key not valid.')
    ),
    false
  );
  assert.equal(
    isTransientLiveConnectError(
      { status: 429, code: 'QUOTA_EXCEEDED', detail: 'RESOURCE_EXHAUSTED' },
      new Error('RESOURCE_EXHAUSTED')
    ),
    false
  );
  assert.equal(
    isTransientLiveConnectError(
      { status: 500, code: 'INTERNAL', detail: 'code 1007 invalid argument' },
      new Error('Live connection closed before setup completed (code 1007): INVALID_ARGUMENT')
    ),
    false
  );
});

test('connectGeminiLiveWithRetry recovers from transient WS 1011 without triggering premature onclose', async () => {
  let attempts = 0;
  let outerCloseCalls = 0;
  let outerErrorCalls = 0;
  let retryNotifications = 0;
  const fakeSession = { close: () => {} } as never;

  const session = await connectGeminiLiveWithRetry({
    isAborted: () => false,
    retryDelaysMs: [1, 1],
    sleep: async () => {},
    callbacks: {
      onmessage: () => {},
      onerror: () => {
        outerErrorCalls += 1;
      },
      onclose: () => {
        outerCloseCalls += 1;
      },
    },
    onRetry: () => {
      retryNotifications += 1;
    },
    connectOnce: async (attemptCallbacks) => {
      attempts += 1;
      if (attempts < 3) {
        // Simulate @google/genai firing onclose(1011) BEFORE connect() rejects
        attemptCallbacks.onclose({
          code: 1011,
          reason: 'The service is currently unavailable.',
        });
        throw new Error(
          'Live connection closed before setup completed (code 1011): The service is currently unavailable.'
        );
      }
      return fakeSession;
    },
  });

  assert.equal(session, fakeSession);
  assert.equal(attempts, 3);
  assert.equal(retryNotifications, 2);
  assert.equal(outerCloseCalls, 0);
  assert.equal(outerErrorCalls, 0);
});

test('connectGeminiLiveWithRetry fails immediately without retry on permanent code 1007 errors', async () => {
  let attempts = 0;
  await assert.rejects(
    () =>
      connectGeminiLiveWithRetry({
        isAborted: () => false,
        retryDelaysMs: [1, 1],
        sleep: async () => {},
        callbacks: {
          onmessage: () => {},
          onerror: () => {},
          onclose: () => {},
        },
        connectOnce: async () => {
          attempts += 1;
          throw new Error(
            'Live connection closed before setup completed (code 1007): API key not valid.'
          );
        },
      }),
    /API key not valid/
  );
  assert.equal(attempts, 1);
});
