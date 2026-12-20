import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  AudioLines,
  Folder,
  Hand,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  RefreshCw,
  Volume2,
  X,
} from 'lucide-react';
import {
  LiveVoiceClient,
  type LiveVoiceName,
  type LiveVoicePhase,
  type LiveVoiceTranscriptEntry,
} from '../services/liveVoiceClient';
import { CHATOFF_BRAND } from '../services/chatoffBranding';
import { ALLOWED_LIVE_VOICES, DEFAULT_LIVE_VOICE } from '../services/liveVoiceProtocol';
import { localDb } from '../services/localDb';
import type { ChatMessage, SubjectDefinition } from '../types/chat';
import { SubjectIcon } from './BrandMark';
import { detectTextDirection } from './MarkdownContent';

interface LiveVoiceModalProps {
  open: boolean;
  conversationId: string;
  subject: SubjectDefinition;
  projectId: string | null;
  projectName: string | null;
  history: ChatMessage[];
  onClose: () => void;
  onTurnFinalized: (
    conversationId: string,
    role: 'user' | 'assistant',
    text: string,
    turnId: string
  ) => void;
}

const VOICE_OPTIONS: { id: LiveVoiceName; label: string }[] = [
  { id: 'Zephyr', label: 'Zephyr' },
  { id: 'Kore', label: 'Kore' },
  { id: 'Puck', label: 'Puck' },
  { id: 'Charon', label: 'Charon' },
  { id: 'Fenrir', label: 'Fenrir' },
];

const VOICE_STORAGE_KEY = 'chatoff_live_voice_name';

function loadSavedVoice(): LiveVoiceName {
  try {
    const raw = localStorage.getItem(VOICE_STORAGE_KEY);
    if (raw && (ALLOWED_LIVE_VOICES as readonly string[]).includes(raw)) {
      return raw as LiveVoiceName;
    }
  } catch {
    // Ignore storage failures
  }
  return DEFAULT_LIVE_VOICE;
}

export function LiveVoiceModal({
  open,
  conversationId,
  subject,
  projectId,
  projectName,
  history,
  onClose,
  onTurnFinalized,
}: LiveVoiceModalProps) {
  const [phase, setPhase] = useState<LiveVoicePhase>('idle');
  const [isMuted, setIsMuted] = useState(false);
  const [selectedVoice, setSelectedVoice] = useState<LiveVoiceName>(loadSavedVoice);
  const [inputLevel, setInputLevel] = useState(0);
  const [outputLevel, setOutputLevel] = useState(0);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [liveUserText, setLiveUserText] = useState('');
  const [liveAssistantText, setLiveAssistantText] = useState('');
  const [transcriptLog, setTranscriptLog] = useState<LiveVoiceTranscriptEntry[]>([]);
  const [retryCounter, setRetryCounter] = useState(0);

  const clientRef = useRef<LiveVoiceClient | null>(null);
  const historyRef = useRef<ChatMessage[]>(history);
  const onTurnFinalizedRef = useRef(onTurnFinalized);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  historyRef.current = history;
  onTurnFinalizedRef.current = onTurnFinalized;

  const stopAndClose = useCallback(() => {
    clientRef.current?.stop();
    clientRef.current = null;
    setPhase('idle');
    setIsMuted(false);
    setInputLevel(0);
    setOutputLevel(0);
    setLiveUserText('');
    setLiveAssistantText('');
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) {
      clientRef.current?.stop();
      clientRef.current = null;
      setPhase('idle');
      setIsMuted(false);
      setInputLevel(0);
      setOutputLevel(0);
      setErrorText(null);
      setLiveUserText('');
      setLiveAssistantText('');
      return;
    }

    let cancelled = false;
    const sessionConversationId = conversationId;
    setErrorText(null);
    setLiveUserText('');
    setLiveAssistantText('');
    setIsMuted(false);
    setPhase('connecting');

    const client = new LiveVoiceClient({
      onStateChange: (nextPhase) => {
        if (cancelled) return;
        setPhase(nextPhase);
        if (nextPhase === 'muted') {
          setIsMuted(true);
        } else if (nextPhase === 'listening') {
          setIsMuted(false);
        }
      },
      onAudioLevels: (inLvl, outLvl) => {
        if (cancelled) return;
        setInputLevel(inLvl);
        setOutputLevel(outLvl);
      },
      onLiveUserTranscript: (text) => {
        if (cancelled) return;
        setLiveUserText(text);
      },
      onLiveAssistantTranscript: (text) => {
        if (cancelled) return;
        setLiveAssistantText(text);
      },
      onTurnFinalized: (role, text, turnId) => {
        if (!cancelled) {
          setTranscriptLog((prev) => {
            if (prev.some((entry) => entry.id === turnId)) return prev;
            return [...prev, { id: turnId, role, text, isFinal: true }];
          });
        }
        onTurnFinalizedRef.current(sessionConversationId, role, text, turnId);
      },
      onError: (message) => {
        if (cancelled) return;
        setErrorText(message);
      },
    });

    clientRef.current = client;

    void (async () => {
      // Strictly resolve active project instructions ONLY when this conversation belongs to a project
      let projectInstructions: string | null = null;
      if (projectId) {
        try {
          const project = await localDb.getProject(projectId);
          const trimmed = (project?.instructions ?? '').trim();
          projectInstructions = trimmed.length > 0 ? trimmed : null;
        } catch {
          projectInstructions = null;
        }
      }

      if (cancelled || clientRef.current !== client) return;

      await client.start({
        subjectId: subject.id,
        voice: selectedVoice,
        projectInstructions,
        history: historyRef.current,
      });
    })();

    return () => {
      cancelled = true;
      client.stop();
      if (clientRef.current === client) {
        clientRef.current = null;
      }
    };
  }, [open, conversationId, subject.id, projectId, selectedVoice, retryCounter]);

  useEffect(() => {
    if (!open) {
      setTranscriptLog([]);
    }
  }, [open, conversationId]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcriptLog, liveUserText, liveAssistantText]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        stopAndClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, stopAndClose]);

  if (!open) return null;

  const handleToggleMute = () => {
    if (!clientRef.current) return;
    const nextMuted = clientRef.current.toggleMute();
    setIsMuted(nextMuted);
  };

  const handleInterrupt = () => {
    clientRef.current?.interrupt();
  };

  const handleRetry = () => {
    setErrorText(null);
    setRetryCounter((c) => c + 1);
  };

  const handleVoiceChange = (voice: LiveVoiceName) => {
    setSelectedVoice(voice);
    try {
      localStorage.setItem(VOICE_STORAGE_KEY, voice);
    } catch {
      // Ignore
    }
  };

  const activeLevel =
    phase === 'speaking'
      ? Math.max(0.22, outputLevel)
      : phase === 'listening'
      ? Math.max(0.08, inputLevel)
      : phase === 'thinking'
      ? 0.16
      : 0;

  const haloScale = 1 + activeLevel * 0.48;
  const ringScale = 1 + activeLevel * 0.28;

  const statusTitle =
    phase === 'connecting'
      ? 'Connecting live voice...'
      : phase === 'listening'
      ? 'Listening...'
      : phase === 'thinking'
      ? CHATOFF_BRAND.loadingThinking
      : phase === 'speaking'
      ? `${subject.name} is speaking`
      : phase === 'muted'
      ? 'Microphone muted'
      : phase === 'error'
      ? 'Voice connection unavailable'
      : 'Starting live voice...';

  const statusSubtitle =
    phase === 'connecting'
      ? CHATOFF_BRAND.voiceConnectingHint
      : phase === 'listening'
      ? 'Speak naturally. You can interrupt at any time.'
      : phase === 'thinking'
      ? 'Understanding your question...'
      : phase === 'speaking'
      ? 'Tap Interrupt or start speaking to barge in.'
      : phase === 'muted'
      ? 'Tap Unmute when you are ready to speak again.'
      : phase === 'error'
      ? errorText || 'CHATOFF AI could not start Real-Time Voice right now. Please try again.'
      : 'Preparing microphone and live audio stream...';

  const hasTranscriptContent =
    transcriptLog.length > 0 || Boolean(liveUserText.trim()) || Boolean(liveAssistantText.trim());

  const orbClasses =
    phase === 'error'
      ? 'bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/35'
      : phase === 'muted'
      ? 'bg-[var(--color-surface-variant)] text-[var(--color-text-secondary)] border border-[var(--color-border)]'
      : phase === 'speaking'
      ? 'bg-[#059669] dark:bg-[#10B981] text-white dark:text-[#042F21] shadow-lg shadow-[#059669]/30'
      : phase === 'thinking'
      ? 'bg-teal-600/15 dark:bg-teal-400/15 text-teal-700 dark:text-teal-300 border border-teal-500/40'
      : 'bg-[var(--color-primary-container)] text-[var(--color-primary)] border border-[var(--color-primary)]/30';

  const haloColor =
    phase === 'error'
      ? 'bg-red-500/15'
      : phase === 'muted'
      ? 'bg-slate-400/10'
      : phase === 'speaking'
      ? 'bg-[#10B981]/25'
      : phase === 'thinking'
      ? 'bg-teal-500/20'
      : 'bg-[#059669]/20';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Real-Time Voice with ${subject.name}`}
      data-live-voice-phase={phase}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm sm:p-4"
      onClick={stopAndClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[92dvh] flex flex-col rounded-t-[28px] sm:rounded-[28px] bg-white dark:bg-[#121E23] text-[#0F172A] dark:text-[#EDF4F0] border-t sm:border border-[#D5E6DD] dark:border-[#22363D] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile bottom-sheet drag handle (matching Android ModalBottomSheet) */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
          <div className="w-10 h-1 rounded-full bg-[var(--color-border)]" />
        </div>

        {/* Sheet Header */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-5 pt-3 sm:pt-4 pb-3 border-b border-[var(--color-border)]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--color-primary-container)] text-[var(--color-primary)] flex items-center justify-center shrink-0">
              <SubjectIcon subjectId={subject.id} className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-[var(--color-text-primary)] truncate leading-tight">
                Real-Time Voice
              </h2>
              <p className="text-xs text-[var(--color-text-secondary)] truncate mt-0.5">
                {subject.name}
              </p>
              {projectName && (
                <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--color-primary)] truncate mt-0.5 max-w-full">
                  <Folder className="w-3 h-3 shrink-0" />
                  <span className="truncate">{projectName}</span>
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <label className="sr-only" htmlFor="live-voice-selector">
              Select tutor voice
            </label>
            <select
              id="live-voice-selector"
              value={selectedVoice}
              onChange={(e) => handleVoiceChange(e.target.value as LiveVoiceName)}
              aria-label="Tutor voice"
              className="min-h-[44px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-2.5 text-xs font-medium text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-[#059669]/40 cursor-pointer"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={stopAndClose}
              aria-label="Close voice conversation"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-variant)] hover:text-[var(--color-text-primary)] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Center Presence Orb & Transcript */}
        <div className="flex-1 overflow-y-auto px-5 py-5 flex flex-col items-center">
          {/* Audio-Reactive Voice Presence Orb */}
          <div className="relative flex items-center justify-center w-40 h-40 my-1 shrink-0">
            <div
              className={`absolute inset-2 rounded-full transition-transform duration-100 ease-out ${haloColor}`}
              style={{ transform: `scale(${haloScale})` }}
            />
            <div
              className={`absolute inset-5 rounded-full transition-transform duration-100 ease-out ${haloColor}`}
              style={{ transform: `scale(${ringScale})` }}
            />
            <div
              className={`relative z-10 w-[104px] h-[104px] rounded-full flex items-center justify-center transition-colors duration-200 ${orbClasses}`}
            >
              {phase === 'connecting' ? (
                <Loader2 className="w-10 h-10 animate-spin" />
              ) : phase === 'error' ? (
                <AlertCircle className="w-10 h-10" />
              ) : phase === 'muted' ? (
                <MicOff className="w-10 h-10" />
              ) : phase === 'speaking' ? (
                <Volume2 className="w-10 h-10" />
              ) : (
                <AudioLines className="w-10 h-10" />
              )}
            </div>
          </div>

          {/* Phase Title & Hint */}
          <div className="text-center max-w-sm mt-2">
            <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-[#EDF4F0]">
              {statusTitle}
            </h3>
            <p
              className={`mt-1 reading-body-sm ${
                phase === 'error'
                  ? 'text-[var(--color-error)]'
                  : 'text-[var(--color-text-secondary)]'
              }`}
            >
              {statusSubtitle}
            </p>
          </div>

          {/* Live Transcript Card (matching Android LiveVoiceSheet.kt) */}
          <div
            aria-live="polite"
            className="w-full mt-5 rounded-2xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-4 py-3.5 max-h-52 overflow-y-auto space-y-2.5"
          >
            {!hasTranscriptContent ? (
              <p className="text-xs text-center text-[var(--color-text-secondary)] py-2">
                {phase === 'error'
                  ? 'Fix the connection or microphone issue above and tap Retry.'
                  : 'Live voice transcripts will appear here and save automatically to this chat.'}
              </p>
            ) : (
              <>
                {transcriptLog.map((entry) => {
                  const dir = detectTextDirection(entry.text);
                  return (
                    <div
                      key={entry.id}
                      dir={dir}
                      className={`text-sm leading-relaxed ${
                        dir === 'rtl' ? 'text-right' : 'text-left'
                      }`}
                    >
                      <span
                        className={`text-[11px] font-bold uppercase tracking-wide block mb-0.5 ${
                          entry.role === 'user'
                            ? 'text-[#059669] dark:text-[#10B981]'
                            : 'text-[#475569] dark:text-[#94A8A0]'
                        }`}
                      >
                        {entry.role === 'user' ? 'You' : subject.name}
                      </span>
                      <p className="text-[#0F172A] dark:text-[#EDF4F0] whitespace-pre-wrap break-words">
                        {entry.text}
                      </p>
                    </div>
                  );
                })}

                {liveUserText.trim() && (
                  <div
                    dir={detectTextDirection(liveUserText)}
                    className={`text-sm leading-relaxed ${
                      detectTextDirection(liveUserText) === 'rtl' ? 'text-right' : 'text-left'
                    }`}
                  >
                    <span className="text-[11px] font-bold uppercase tracking-wide text-[#059669] dark:text-[#10B981] block mb-0.5">
                      You
                    </span>
                    <p className="text-[#0F172A] dark:text-[#EDF4F0] whitespace-pre-wrap break-words">
                      {liveUserText}
                    </p>
                  </div>
                )}

                {liveAssistantText.trim() && (
                  <div
                    dir={detectTextDirection(liveAssistantText)}
                    className={`text-sm leading-relaxed ${
                      detectTextDirection(liveAssistantText) === 'rtl' ? 'text-right' : 'text-left'
                    }`}
                  >
                    <span className="text-[11px] font-bold uppercase tracking-wide text-[#475569] dark:text-[#94A8A0] block mb-0.5">
                      {subject.name}
                    </span>
                    <p className="text-[#0F172A] dark:text-[#EDF4F0] whitespace-pre-wrap break-words">
                      {liveAssistantText}
                    </p>
                  </div>
                )}
              </>
            )}
            <div ref={transcriptEndRef} />
          </div>
        </div>

        {/* Bottom Controls (exact Android LiveVoiceSheet.kt action set) */}
        <div className="shrink-0 px-5 pt-3 pb-5 pb-safe border-t border-[var(--color-border)] bg-[var(--color-surface)]">
          {phase === 'error' ? (
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={stopAndClose}
                className="flex-1 min-h-[48px] px-4 rounded-2xl border border-[var(--color-border)] bg-[var(--color-canvas)] hover:bg-[var(--color-surface-variant)] text-sm font-semibold text-[var(--color-text-primary)] transition-colors cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleRetry}
                className="flex-1 min-h-[48px] px-4 rounded-2xl bg-[var(--color-primary)] hover:bg-[#047857] dark:hover:bg-[#059669] text-[var(--color-on-primary)] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                Retry
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={handleToggleMute}
                disabled={phase === 'connecting'}
                aria-pressed={isMuted}
                className={`flex-1 min-w-[104px] min-h-[48px] px-3.5 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  isMuted
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/40 hover:bg-amber-500/20'
                    : 'bg-[var(--color-canvas)] text-[var(--color-text-primary)] border border-[var(--color-border)] hover:bg-[var(--color-surface-variant)]'
                }`}
              >
                {isMuted ? <MicOff className="w-4 h-4 shrink-0" /> : <Mic className="w-4 h-4 shrink-0" />}
                <span>{isMuted ? 'Unmute' : 'Mute'}</span>
              </button>

              {phase === 'speaking' && (
                <button
                  type="button"
                  onClick={handleInterrupt}
                  className="flex-1 min-w-[108px] min-h-[48px] px-3.5 rounded-2xl bg-[var(--color-primary-container)] hover:bg-[var(--color-surface-variant)] text-[var(--color-primary)] border border-[var(--color-primary)]/30 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Hand className="w-4 h-4 shrink-0" />
                  <span>Interrupt</span>
                </button>
              )}

              <button
                type="button"
                onClick={stopAndClose}
                className="flex-1 min-w-[100px] min-h-[48px] px-3.5 rounded-2xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <PhoneOff className="w-4 h-4 shrink-0" />
                <span>End</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
