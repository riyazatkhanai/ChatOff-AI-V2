import {
  CHATOFF_ERROR_MESSAGES,
  sanitizeStudentFacingError,
} from './chatoffBranding.ts';
import {
  DEFAULT_LIVE_VOICE,
  INPUT_PCM_SAMPLE_RATE,
  OUTPUT_PCM_SAMPLE_RATE,
  parsePcmSampleRate,
  type LiveVoiceName,
} from './liveVoiceProtocol.ts';
import type { ChatMessage, SubjectId } from '../types/chat.ts';

export type { LiveVoiceName };

/**
 * Exact Android LiveVoicePhase parity:
 * IDLE | CONNECTING | LISTENING | THINKING | SPEAKING | MUTED | ERROR
 */
export type LiveVoicePhase =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'muted'
  | 'error';

export type LiveConnectionState = LiveVoicePhase;

export interface LiveVoiceTranscriptEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  isFinal: boolean;
}

export interface LiveVoiceCallbacks {
  onStateChange: (state: LiveVoicePhase) => void;
  onAudioLevels?: (inputLevel: number, outputLevel: number) => void;
  onLiveUserTranscript?: (text: string) => void;
  onLiveAssistantTranscript?: (text: string) => void;
  onTurnFinalized?: (role: 'user' | 'assistant', text: string, turnId: string) => void;
  onError?: (message: string, code?: string) => void;
  onModelReady?: (info: { model: string; voice: string; apiVersion?: string }) => void;
}

export interface StartLiveVoiceOptions {
  subjectId: SubjectId;
  voice?: LiveVoiceName;
  projectInstructions?: string | null;
  history?: ChatMessage[];
}

interface LiveServerEvent {
  type?: string;
  data?: string;
  sampleRate?: number;
  text?: string;
  model?: string;
  apiVersion?: string;
  voice?: string;
  code?: string | number;
  message?: string;
  detail?: string;
  reason?: string;
}

const CAPTURE_FRAME_SAMPLES = 1024; // ~64ms at 16 kHz (matches low-latency Android capture)

// Inline AudioWorklet processor source for glitch-free, low-latency mic capture
const CAPTURE_WORKLET_CODE = `
class ChatoffPcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Float32Array(${CAPTURE_FRAME_SAMPLES});
    this._offset = 0;
  }
  process(inputs) {
    const input = inputs && inputs[0] && inputs[0][0];
    if (!input || input.length === 0) return true;
    let i = 0;
    while (i < input.length) {
      const remaining = this._buffer.length - this._offset;
      const toCopy = Math.min(remaining, input.length - i);
      this._buffer.set(input.subarray(i, i + toCopy), this._offset);
      this._offset += toCopy;
      i += toCopy;
      if (this._offset >= this._buffer.length) {
        const chunk = this._buffer;
        this.port.postMessage(chunk, [chunk.buffer]);
        this._buffer = new Float32Array(${CAPTURE_FRAME_SAMPLES});
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('chatoff-pcm-capture', ChatoffPcmCaptureProcessor);
`;

export { parsePcmSampleRate };

export function downsampleBuffer(
  buffer: Float32Array,
  inputSampleRate: number,
  outputSampleRate: number
): Float32Array {
  if (inputSampleRate === outputSampleRate || inputSampleRate <= 0) {
    return buffer;
  }
  const ratio = inputSampleRate / outputSampleRate;
  const newLength = Math.max(1, Math.round(buffer.length / ratio));
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.min(
      buffer.length,
      Math.round((offsetResult + 1) * ratio)
    );
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
      accum += buffer[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

export function float32ToPcm16Base64(float32: Float32Array): string {
  const byteLen = float32.length * 2;
  const bytes = new Uint8Array(byteLen);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    const int16 = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
    view.setInt16(i * 2, int16, true);
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function pcm16Base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLen = binary.length - (binary.length % 2);
  const bytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = byteLen / 2;
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

export function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return Math.min(1, Math.sqrt(sum / samples.length) * 3.2);
}

export function mergeTranscriptChunk(existing: string, incoming: string): string {
  const next = incoming;
  if (!next) return existing;
  if (!existing) return next.trimStart();

  // If the server sends cumulative transcript updates, prefer the longer superseding string
  const existingTrim = existing.trim();
  const nextTrim = next.trim();
  if (nextTrim.length >= existingTrim.length && nextTrim.startsWith(existingTrim)) {
    return nextTrim;
  }

  // Otherwise append incremental delta cleanly
  if (
    existing.endsWith(' ') ||
    next.startsWith(' ') ||
    /^[,.;:!?،؛؟)]/.test(next)
  ) {
    return `${existing}${next}`;
  }
  return `${existing}${next}`;
}

export function mapMicrophoneError(err: unknown): { code: string; message: string } {
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : '';

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return {
      code: 'MIC_PERMISSION_DENIED',
      message: 'Microphone permission was denied. Allow microphone access in your browser to use Real-Time Voice.',
    };
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      code: 'MIC_NOT_FOUND',
      message: 'No microphone was detected on this device. Connect a microphone and try again.',
    };
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      code: 'MIC_IN_USE',
      message: 'Your microphone is currently busy in another app or tab. Close other audio apps and retry.',
    };
  }
  if (name === 'OverconstrainedError') {
    return {
      code: 'MIC_UNSUPPORTED',
      message: 'This microphone does not support the required voice capture settings.',
    };
  }
  return {
    code: 'MIC_ERROR',
    message: msg || 'Could not access your microphone. Please check browser permissions and try again.',
  };
}

function getLiveWebSocketUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/api/live`;
}

export class LiveVoiceClient {
  private callbacks: LiveVoiceCallbacks;
  private state: LiveVoicePhase = 'idle';
  private ws: WebSocket | null = null;
  private mediaStream: MediaStream | null = null;
  private inputAudioCtx: AudioContext | null = null;
  private outputAudioCtx: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private workletBlobUrl: string | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private silentGainNode: GainNode | null = null;

  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private muted = false;
  private isServerReady = false;
  private stoppedIntentionally = false;
  private suppressCurrentTurnAudio = false;
  private sessionSeq = 0;
  private turnSeq = 0;

  private inputLevel = 0;
  private outputLevel = 0;
  private currentUserTranscript = '';
  private currentAssistantTranscript = '';
  private finalizedTurnFingerprints = new Set<string>();
  private speakingDecayTimer: number | null = null;
  private connectTimeoutTimer: number | null = null;

  private handleWindowOffline = () => {
    if (this.state === 'idle' || this.state === 'error') return;
    this.failWithError(
      'Internet connection was lost. Reconnect to the internet and tap Retry.',
      'OFFLINE'
    );
  };

  private handleVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      if (this.inputAudioCtx && this.inputAudioCtx.state === 'suspended') {
        void this.inputAudioCtx.resume().catch(() => {});
      }
      if (this.outputAudioCtx && this.outputAudioCtx.state === 'suspended') {
        void this.outputAudioCtx.resume().catch(() => {});
      }
    }
  };

  constructor(callbacks: LiveVoiceCallbacks) {
    this.callbacks = callbacks;
  }

  getState(): LiveVoicePhase {
    return this.state;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private setState(next: LiveVoicePhase) {
    if (this.state !== next) {
      this.state = next;
      this.callbacks.onStateChange(next);
    }
  }

  private emitLevels() {
    this.callbacks.onAudioLevels?.(this.inputLevel, this.outputLevel);
  }

  private attachLifecycleListeners() {
    if (typeof window !== 'undefined') {
      window.addEventListener('offline', this.handleWindowOffline);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  private detachLifecycleListeners() {
    if (typeof window !== 'undefined') {
      window.removeEventListener('offline', this.handleWindowOffline);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  async start(options: StartLiveVoiceOptions): Promise<void> {
    this.stop();
    const mySession = ++this.sessionSeq;
    this.stoppedIntentionally = false;
    this.muted = false;
    this.isServerReady = false;
    this.suppressCurrentTurnAudio = false;
    this.currentUserTranscript = '';
    this.currentAssistantTranscript = '';
    this.finalizedTurnFingerprints.clear();
    this.turnSeq = 0;
    this.inputLevel = 0;
    this.outputLevel = 0;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.failWithError('Internet connection required for Real-Time Voice.', 'OFFLINE');
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.failWithError(
        'Microphone capture is not supported in this browser.',
        'UNSUPPORTED_BROWSER'
      );
      return;
    }

    this.setState('connecting');
    this.attachLifecycleListeners();

    // 1. Request microphone permission and audio stream first (inside user-gesture chain)
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: INPUT_PCM_SAMPLE_RATE,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
    } catch (err) {
      if (mySession !== this.sessionSeq) return;
      const mapped = mapMicrophoneError(err);
      this.failWithError(mapped.message, mapped.code);
      return;
    }

    if (mySession !== this.sessionSeq || this.stoppedIntentionally) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.mediaStream = stream;

    // 2. Initialize separate 16kHz input and 24kHz output Web Audio contexts
    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) {
      this.failWithError('Web Audio API is not supported in this browser.', 'UNSUPPORTED_AUDIO');
      return;
    }

    try {
      this.inputAudioCtx = new AudioCtxCtor({ sampleRate: INPUT_PCM_SAMPLE_RATE });
    } catch {
      this.inputAudioCtx = new AudioCtxCtor();
    }

    try {
      this.outputAudioCtx = new AudioCtxCtor({ sampleRate: OUTPUT_PCM_SAMPLE_RATE });
    } catch {
      this.outputAudioCtx = new AudioCtxCtor();
    }

    try {
      if (this.inputAudioCtx.state === 'suspended') {
        await this.inputAudioCtx.resume();
      }
      if (this.outputAudioCtx.state === 'suspended') {
        await this.outputAudioCtx.resume();
      }
    } catch {
      // Browsers may allow resume once audio frames start flowing
    }

    if (mySession !== this.sessionSeq || this.stoppedIntentionally) {
      this.cleanupResources();
      return;
    }

    // 3. Connect WebSocket to the secure backend Gemini Live proxy
    const ws = new WebSocket(getLiveWebSocketUrl());
    this.ws = ws;

    this.connectTimeoutTimer = window.setTimeout(() => {
      if (mySession === this.sessionSeq && !this.isServerReady && this.state === 'connecting') {
        this.failWithError(CHATOFF_ERROR_MESSAGES.timeout, 'CONNECT_TIMEOUT');
      }
    }, 22_000);

    ws.onopen = () => {
      if (
        mySession !== this.sessionSeq ||
        this.stoppedIntentionally ||
        ws.readyState !== WebSocket.OPEN
      ) {
        return;
      }
      const compactHistory = (options.history ?? [])
        .filter((m) => m.status === 'complete' && m.content.trim().length > 0)
        .slice(-6)
        .map((m) => ({
          role: m.role,
          content: m.content.trim().slice(0, 320),
        }));

      const trimmedProjectInstr = (options.projectInstructions ?? '').trim();
      const startPayload: Record<string, unknown> = {
        type: 'start',
        chatType: options.subjectId,
        voice: options.voice ?? DEFAULT_LIVE_VOICE,
        history: compactHistory,
      };
      if (trimmedProjectInstr.length > 0) {
        startPayload.projectInstructions = trimmedProjectInstr;
      }

      ws.send(JSON.stringify(startPayload));
    };

    ws.onmessage = (event) => {
      if (mySession !== this.sessionSeq || this.stoppedIntentionally) return;
      let msg: LiveServerEvent;
      try {
        msg = JSON.parse(String(event.data)) as LiveServerEvent;
      } catch {
        return;
      }

      switch (msg.type) {
        case 'ready': {
          this.clearConnectTimeout();
          this.isServerReady = true;
          this.callbacks.onModelReady?.({
            model: msg.model || 'gemini-4-live',
            voice: msg.voice || options.voice || DEFAULT_LIVE_VOICE,
            apiVersion: msg.apiVersion,
          });
          void this.startMicrophonePipeline(mySession).then((ok) => {
            if (ok && mySession === this.sessionSeq && !this.stoppedIntentionally) {
              this.setState(this.muted ? 'muted' : 'listening');
            }
          });
          break;
        }

        case 'audio': {
          if (msg.data && !this.suppressCurrentTurnAudio) {
            const sampleRate =
              typeof msg.sampleRate === 'number' && msg.sampleRate >= 8_000 && msg.sampleRate <= 48_000
                ? msg.sampleRate
                : OUTPUT_PCM_SAMPLE_RATE;
            this.enqueuePcmOutput(msg.data, sampleRate);
          }
          break;
        }

        case 'input_transcript': {
          if (msg.text) {
            // New user speech lifts any manual barge-in suppression
            this.suppressCurrentTurnAudio = false;
            this.currentUserTranscript = mergeTranscriptChunk(
              this.currentUserTranscript,
              msg.text
            );
            this.callbacks.onLiveUserTranscript?.(this.currentUserTranscript);
            if (this.state === 'listening') {
              this.setState('thinking');
            }
          }
          break;
        }

        case 'output_transcript': {
          if (msg.text && !this.suppressCurrentTurnAudio) {
            this.currentAssistantTranscript = mergeTranscriptChunk(
              this.currentAssistantTranscript,
              msg.text
            );
            this.callbacks.onLiveAssistantTranscript?.(this.currentAssistantTranscript);
          }
          break;
        }

        case 'interrupted': {
          this.suppressCurrentTurnAudio = false;
          this.stopScheduledPlayback();
          this.finalizePendingTurns();
          if (this.isServerReady) {
            this.setState(this.muted ? 'muted' : 'listening');
          }
          break;
        }

        case 'turn_complete': {
          this.suppressCurrentTurnAudio = false;
          this.finalizePendingTurns();
          if (this.activeSources.size === 0 && this.isServerReady) {
            this.setState(this.muted ? 'muted' : 'listening');
          }
          break;
        }

        case 'go_away': {
          this.finalizePendingTurns();
          this.failWithError(
            msg.message || 'Voice session ended by server. Tap Retry to reconnect.',
            'GO_AWAY'
          );
          break;
        }

        case 'error': {
          const errMessage = msg.message
            ? sanitizeStudentFacingError(msg.message)
            : CHATOFF_ERROR_MESSAGES.service_unavailable;
          const errCode = typeof msg.code === 'string' ? msg.code : undefined;
          this.failWithError(errMessage, errCode);
          break;
        }

        case 'closed': {
          if (!this.stoppedIntentionally && this.state !== 'error') {
            this.finalizePendingTurns();
            this.failWithError(
              'Voice session ended. Tap Retry to reconnect.',
              'SESSION_CLOSED'
            );
          }
          break;
        }
      }
    };

    ws.onerror = () => {
      if (mySession !== this.sessionSeq || this.stoppedIntentionally) return;
      if (this.state !== 'error') {
        this.failWithError(CHATOFF_ERROR_MESSAGES.network_unavailable, 'WS_ERROR');
      }
    };

    ws.onclose = () => {
      if (mySession !== this.sessionSeq || this.stoppedIntentionally) return;
      if (this.state !== 'error' && this.state !== 'idle') {
        this.finalizePendingTurns();
        this.failWithError(
          'Live voice connection ended unexpectedly. Tap Retry to reconnect.',
          'WS_CLOSED'
        );
      }
    };
  }

  private handleCapturedFloat32(channelData: Float32Array, mySession: number) {
    if (mySession !== this.sessionSeq || this.stoppedIntentionally || !this.inputAudioCtx) {
      return;
    }
    if (this.muted) {
      if (this.inputLevel !== 0) {
        this.inputLevel = 0;
        this.emitLevels();
      }
      return;
    }

    const downsampled = downsampleBuffer(
      channelData,
      this.inputAudioCtx.sampleRate,
      INPUT_PCM_SAMPLE_RATE
    );
    this.inputLevel = computeRms(downsampled);
    this.emitLevels();

    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.isServerReady) {
      const base64Pcm = float32ToPcm16Base64(downsampled);
      this.ws.send(JSON.stringify({ type: 'audio', data: base64Pcm }));
    }
  }

  private async startMicrophonePipeline(mySession: number): Promise<boolean> {
    if (!this.mediaStream || !this.inputAudioCtx) return false;
    if (this.sourceNode) return true;

    const source = this.inputAudioCtx.createMediaStreamSource(this.mediaStream);
    this.sourceNode = source;

    const silentGain = this.inputAudioCtx.createGain();
    silentGain.gain.value = 0;
    this.silentGainNode = silentGain;

    // Prefer modern low-latency AudioWorkletNode when available
    if (
      typeof AudioWorkletNode !== 'undefined' &&
      this.inputAudioCtx.audioWorklet &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      try {
        const blob = new Blob([CAPTURE_WORKLET_CODE], { type: 'application/javascript' });
        const blobUrl = URL.createObjectURL(blob);
        this.workletBlobUrl = blobUrl;
        await this.inputAudioCtx.audioWorklet.addModule(blobUrl);

        if (mySession !== this.sessionSeq || this.stoppedIntentionally || !this.inputAudioCtx) {
          return false;
        }

        const workletNode = new AudioWorkletNode(this.inputAudioCtx, 'chatoff-pcm-capture', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          channelCount: 1,
        });
        workletNode.port.onmessage = (evt: MessageEvent<Float32Array>) => {
          if (evt.data instanceof Float32Array) {
            this.handleCapturedFloat32(evt.data, mySession);
          }
        };
        source.connect(workletNode);
        workletNode.connect(silentGain);
        silentGain.connect(this.inputAudioCtx.destination);
        this.workletNode = workletNode;
        return true;
      } catch {
        // Gracefully fall back to ScriptProcessorNode below
        if (this.workletBlobUrl) {
          URL.revokeObjectURL(this.workletBlobUrl);
          this.workletBlobUrl = null;
        }
      }
    }

    if (mySession !== this.sessionSeq || this.stoppedIntentionally || !this.inputAudioCtx) {
      return false;
    }

    // Low-latency fallback (~64ms frames at 16 kHz)
    const processor = this.inputAudioCtx.createScriptProcessor(CAPTURE_FRAME_SAMPLES, 1, 1);
    processor.onaudioprocess = (audioEvent) => {
      const channelData = audioEvent.inputBuffer.getChannelData(0);
      this.handleCapturedFloat32(channelData, mySession);
    };

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(this.inputAudioCtx.destination);
    this.processorNode = processor;
    return true;
  }

  private enqueuePcmOutput(base64Pcm: string, sampleRate: number) {
    if (!this.outputAudioCtx) return;
    if (this.outputAudioCtx.state === 'suspended') {
      void this.outputAudioCtx.resume().catch(() => {});
    }

    let floatSamples: Float32Array;
    try {
      floatSamples = pcm16Base64ToFloat32(base64Pcm);
    } catch {
      return;
    }
    if (floatSamples.length === 0) return;

    const buffer = this.outputAudioCtx.createBuffer(1, floatSamples.length, sampleRate);
    buffer.getChannelData(0).set(floatSamples);

    const source = this.outputAudioCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.outputAudioCtx.destination);

    const now = this.outputAudioCtx.currentTime;
    const startAt = Math.max(now + 0.015, this.nextStartTime);
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(source);
    this.outputLevel = Math.max(0.25, computeRms(floatSamples));
    this.emitLevels();
    this.setState('speaking');

    if (this.speakingDecayTimer !== null) {
      window.clearTimeout(this.speakingDecayTimer);
      this.speakingDecayTimer = null;
    }

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.speakingDecayTimer = window.setTimeout(() => {
          if (this.activeSources.size === 0 && !this.stoppedIntentionally) {
            this.outputLevel = 0;
            this.emitLevels();
            if (this.state === 'speaking' && this.isServerReady) {
              this.setState(this.muted ? 'muted' : 'listening');
            }
          }
        }, 160);
      }
    };

    source.start(startAt);
  }

  private stopScheduledPlayback() {
    for (const src of this.activeSources) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeSources.clear();
    if (this.outputAudioCtx) {
      this.nextStartTime = this.outputAudioCtx.currentTime;
    } else {
      this.nextStartTime = 0;
    }
    this.outputLevel = 0;
    this.emitLevels();
  }

  /**
   * Manual barge-in matching Android LiveVoiceSessionManager.interruptAiSpeech().
   * Immediately halts AI playback, suppresses trailing chunks from the interrupted turn,
   * and returns the session to listening/muted so the student can speak right away.
   */
  interrupt() {
    if (!this.isServerReady) return;
    if (this.state !== 'speaking' && this.activeSources.size === 0) return;

    this.suppressCurrentTurnAudio = true;
    this.stopScheduledPlayback();
    this.finalizePendingTurns();
    this.setState(this.muted ? 'muted' : 'listening');
  }

  private finalizePendingTurns() {
    const userText = this.currentUserTranscript.trim();
    const assistantText = this.currentAssistantTranscript.trim();

    this.currentUserTranscript = '';
    this.currentAssistantTranscript = '';
    this.callbacks.onLiveUserTranscript?.('');
    this.callbacks.onLiveAssistantTranscript?.('');

    if (userText) {
      const turnId = `voice-u-${this.sessionSeq}-${++this.turnSeq}`;
      const fingerprint = `${this.sessionSeq}:user:${this.turnSeq}:${userText}`;
      if (!this.finalizedTurnFingerprints.has(fingerprint)) {
        this.finalizedTurnFingerprints.add(fingerprint);
        this.callbacks.onTurnFinalized?.('user', userText, turnId);
      }
    }
    if (assistantText) {
      const turnId = `voice-a-${this.sessionSeq}-${++this.turnSeq}`;
      const fingerprint = `${this.sessionSeq}:assistant:${this.turnSeq}:${assistantText}`;
      if (!this.finalizedTurnFingerprints.has(fingerprint)) {
        this.finalizedTurnFingerprints.add(fingerprint);
        this.callbacks.onTurnFinalized?.('assistant', assistantText, turnId);
      }
    }
  }

  setMuted(muted: boolean) {
    if (this.muted === muted) return;
    this.muted = muted;
    if (muted) {
      this.inputLevel = 0;
      this.emitLevels();
      if (this.ws && this.ws.readyState === WebSocket.OPEN && this.isServerReady) {
        this.ws.send(JSON.stringify({ type: 'audio_stream_end' }));
      }
      if (this.state === 'listening' || this.state === 'thinking') {
        this.setState('muted');
      }
    } else if (this.state === 'muted' && this.isServerReady) {
      this.setState('listening');
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private clearConnectTimeout() {
    if (this.connectTimeoutTimer !== null) {
      window.clearTimeout(this.connectTimeoutTimer);
      this.connectTimeoutTimer = null;
    }
  }

  private failWithError(message: string, code?: string) {
    this.cleanupResources();
    this.setState('error');
    this.callbacks.onError?.(message, code);
  }

  private cleanupResources() {
    this.clearConnectTimeout();
    this.detachLifecycleListeners();
    this.isServerReady = false;
    this.suppressCurrentTurnAudio = false;

    if (this.speakingDecayTimer !== null) {
      window.clearTimeout(this.speakingDecayTimer);
      this.speakingDecayTimer = null;
    }

    this.stopScheduledPlayback();

    if (this.workletNode) {
      try {
        this.workletNode.port.onmessage = null;
        this.workletNode.disconnect();
      } catch {
        // Ignore
      }
      this.workletNode = null;
    }

    if (this.workletBlobUrl) {
      try {
        URL.revokeObjectURL(this.workletBlobUrl);
      } catch {
        // Ignore
      }
      this.workletBlobUrl = null;
    }

    if (this.processorNode) {
      try {
        this.processorNode.onaudioprocess = null;
        this.processorNode.disconnect();
      } catch {
        // Ignore
      }
      this.processorNode = null;
    }

    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore
      }
      this.sourceNode = null;
    }

    if (this.silentGainNode) {
      try {
        this.silentGainNode.disconnect();
      } catch {
        // Ignore
      }
      this.silentGainNode = null;
    }

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore
        }
      });
      this.mediaStream = null;
    }

    if (this.inputAudioCtx) {
      const ctx = this.inputAudioCtx;
      this.inputAudioCtx = null;
      void ctx.close().catch(() => {});
    }

    if (this.outputAudioCtx) {
      const ctx = this.outputAudioCtx;
      this.outputAudioCtx = null;
      void ctx.close().catch(() => {});
    }

    if (this.ws) {
      const socket = this.ws;
      this.ws = null;
      try {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: 'stop' }));
          socket.close(1000, 'Client stopped');
        } else if (socket.readyState === WebSocket.CONNECTING) {
          socket.close();
        }
      } catch {
        // Ignore
      }
    }

    this.inputLevel = 0;
    this.outputLevel = 0;
    this.emitLevels();
  }

  stop() {
    this.stoppedIntentionally = true;
    this.sessionSeq++;
    this.finalizePendingTurns();
    this.cleanupResources();
    this.setState('idle');
  }
}
