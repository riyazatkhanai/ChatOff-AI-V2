import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Loader2,
  Plus,
  Send,
  Square,
  Trash2,
  WifiOff,
} from 'lucide-react';
import {
  EDUCATION_BOARD_OPTIONS,
  EDUCATION_LEVEL_OPTIONS,
  LEARNING_LANGUAGE_OPTIONS,
  type LearningLanguageId,
} from '../data/studentLearningZone';
import { streamCompanionReply, StudentZoneApiError } from '../services/studentZoneClient';
import {
  COMPANION_STUDY_MODES,
  type CompanionChatMessage,
  type CompanionContext,
  type CompanionStudyMode,
  type SavedCompanionSession,
} from '../services/studentZoneEngine';
import {
  deleteSavedCompanionSession,
  getSavedCompanionSessionById,
  listSavedCompanionSessions,
  saveCompanionSession,
} from '../services/studentZoneStorage';
import { MarkdownContent } from './MarkdownContent';
import { STUDENT_ACCENT_CLASSES, StudentLearningZoneIcon } from './StudentLearningZoneIcon';

export interface StudentCompanionModuleProps {
  isOnline?: boolean;
  initialSessionId?: string | null;
  onBackToDashboard: () => void;
}

function createDefaultContext(): CompanionContext {
  return {
    educationLevel: 'Class 8',
    educationBoard: 'CBSE',
    subject: 'Science',
    topic: '',
    language: 'ENGLISH',
    mode: 'DOUBT_SOLVING',
  };
}

export function StudentCompanionModule({
  isOnline = true,
  initialSessionId = null,
  onBackToDashboard,
}: StudentCompanionModuleProps) {
  const emerald = STUDENT_ACCENT_CLASSES.emerald;
  const [sessionId, setSessionId] = useState<string>(
    () => `comp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
  );
  const [context, setContext] = useState<CompanionContext>(createDefaultContext);
  const [messages, setMessages] = useState<CompanionChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedSessions, setSavedSessions] = useState<SavedCompanionSession[]>(() =>
    listSavedCompanionSessions()
  );

  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialSessionId) {
      const found = getSavedCompanionSessionById(initialSessionId);
      if (found) {
        setSessionId(found.id);
        setContext(found.context);
        setMessages(found.messages);
        setErrorMessage(null);
      }
    }
  }, [initialSessionId]);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isStreaming]);

  const persistCurrent = (nextMessages: CompanionChatMessage[], nextContext = context) => {
    if (nextMessages.length === 0) return;
    const firstUser = nextMessages.find((m) => m.role === 'user')?.content ?? 'Study Session';
    const title =
      nextContext.topic.trim() ||
      (firstUser.length > 56 ? `${firstUser.slice(0, 56)}…` : firstUser);
    const existing = savedSessions.find((s) => s.id === sessionId);
    const record: SavedCompanionSession = {
      id: sessionId,
      title,
      context: nextContext,
      messages: nextMessages,
      createdAt: existing?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
    };
    saveCompanionSession(record);
    setSavedSessions(listSavedCompanionSessions());
  };

  const handleNewSession = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setSessionId(`comp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`);
    setMessages([]);
    setInput('');
    setErrorMessage(null);
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    if (!isOnline) {
      setErrorMessage('You are offline. Reconnect to chat with AI Study Companion.');
      return;
    }

    setErrorMessage(null);
    const now = Date.now();
    const userMsg: CompanionChatMessage = {
      id: `m_u_${now}`,
      role: 'user',
      content: trimmed,
      createdAt: now,
    };
    const assistantMsgId = `m_a_${now + 1}`;
    const placeholderAssistant: CompanionChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      createdAt: now + 1,
    };

    const priorHistory = messages.map((m) => ({ role: m.role, content: m.content }));
    const nextList = [...messages, userMsg, placeholderAssistant];
    setMessages(nextList);
    setInput('');
    setIsStreaming(true);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    let latestText = '';
    try {
      const res = await streamCompanionReply(
        {
          context,
          history: priorHistory,
          message: trimmed,
        },
        {
          onDelta: (_delta, accumulated) => {
            latestText = accumulated;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantMsgId ? { ...m, content: accumulated } : m))
            );
          },
        },
        controller.signal
      );

      const finalContent =
        res.text || latestText || (res.aborted ? 'Response stopped.' : 'No response generated.');
      const finalized = nextList.map((m) =>
        m.id === assistantMsgId ? { ...m, content: finalContent } : m
      );
      setMessages(finalized);
      persistCurrent(finalized);
    } catch (err) {
      const msg =
        err instanceof StudentZoneApiError || err instanceof Error
          ? err.message
          : 'Could not reach AI Study Companion. Please try again.';
      setErrorMessage(msg);
      const withoutEmpty = nextList.filter((m) => m.id !== assistantMsgId || latestText.length > 0);
      setMessages(withoutEmpty);
      if (latestText.length > 0) persistCurrent(withoutEmpty);
    } finally {
      setIsStreaming(false);
    }
  };

  const isUrdu = context.language === 'URDU';

  return (
    <div
      data-testid="student-module-screen-ai_study_companion"
      className="min-h-[100dvh] flex flex-col bg-[var(--color-canvas)] text-[var(--color-text-primary)]"
    >
      <header className="sticky top-0 z-30 h-14 bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-border)]">
        <div className="max-w-5xl mx-auto h-full px-2 sm:px-5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={onBackToDashboard}
              data-testid="back-to-student-zone-btn"
              aria-label="Back to Student Learning Zone"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-[var(--color-surface-variant)] cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex items-center gap-2.5">
              <div
                className={`w-8 h-8 rounded-[10px] ${emerald.iconBox} flex items-center justify-center shrink-0`}
              >
                <StudentLearningZoneIcon
                  iconKey="ai_study_companion"
                  className="w-[18px] h-[18px]"
                />
              </div>
              <span className="font-display text-base sm:text-lg font-bold truncate">
                AI Study Companion
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleNewSession}
            data-testid="companion-new-chat-btn"
            className="min-h-[40px] px-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-canvas)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Chat</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-5 pb-10 pb-safe space-y-4">
        {/* Curriculum & Mode Context Bar */}
        <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
                Class / Level
              </label>
              <select
                value={context.educationLevel}
                onChange={(e) => setContext({ ...context, educationLevel: e.target.value })}
                className="w-full min-h-[40px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3 text-xs sm:text-sm"
              >
                {EDUCATION_LEVEL_OPTIONS.filter((o) => !o.requiresCustomInput).map((o) => (
                  <option key={o.id} value={o.label}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
                Board
              </label>
              <select
                value={context.educationBoard}
                onChange={(e) => setContext({ ...context, educationBoard: e.target.value })}
                className="w-full min-h-[40px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3 text-xs sm:text-sm"
              >
                {EDUCATION_BOARD_OPTIONS.filter((o) => !o.requiresCustomInput).map((o) => (
                  <option key={o.id} value={o.label}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
                Subject
              </label>
              <input
                type="text"
                value={context.subject}
                onChange={(e) => setContext({ ...context, subject: e.target.value })}
                placeholder="e.g., Physics, Maths"
                className="w-full min-h-[40px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3 text-xs sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1">
                Language
              </label>
              <select
                value={context.language}
                onChange={(e) =>
                  setContext({ ...context, language: e.target.value as LearningLanguageId })
                }
                className="w-full min-h-[40px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3 text-xs sm:text-sm"
              >
                {LEARNING_LANGUAGE_OPTIONS.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Study Mode Chips */}
          <div className="flex flex-wrap gap-1.5">
            {COMPANION_STUDY_MODES.map((m) => {
              const active = context.mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setContext({ ...context, mode: m.id as CompanionStudyMode })}
                  className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                    active
                      ? emerald.chipSelected
                      : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)]'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </section>

        {!isOnline && (
          <div className="rounded-xl bg-[var(--color-surface)] border border-[var(--color-error)]/40 px-4 py-2.5 flex items-center gap-2 text-xs text-[var(--color-error)]">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>You are offline. Saved conversations remain readable below.</span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl bg-[var(--color-surface)] border border-[var(--color-error)]/50 px-4 py-2.5 flex items-center gap-2 text-xs text-[var(--color-error)]"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Chat Thread */}
        <section
          dir={isUrdu ? 'rtl' : 'ltr'}
          className="rounded-[20px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 sm:p-5 min-h-[320px] flex flex-col justify-between gap-4"
        >
          {messages.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <p className="font-display text-lg font-bold text-[var(--color-text-primary)]">
                Ask Your Personal AI Study Companion
              </p>
              <p className="text-xs sm:text-sm text-[var(--color-text-secondary)] max-w-lg mx-auto">
                Stuck on a textbook formula, derivation, numerical, or grammar concept? Ask below
                and receive calm, step-by-step guidance matched to {context.educationLevel} (
                {context.educationBoard}).
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm ${
                      m.role === 'user'
                        ? 'bg-[var(--color-primary)] text-[var(--color-on-primary)]'
                        : 'bg-[var(--color-canvas)] border border-[var(--color-border)] text-[var(--color-text-primary)]'
                    }`}
                  >
                    {m.role === 'user' ? (
                      <p className="whitespace-pre-wrap">{m.content}</p>
                    ) : m.content ? (
                      <MarkdownContent text={m.content} />
                    ) : (
                      <span className="inline-flex items-center gap-2 text-xs text-[var(--color-text-secondary)]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Thinking...</span>
                      </span>
                    )}
                  </div>
                </div>
              ))}
              <div ref={endRef} />
            </div>
          )}

          {/* Message Input Bar */}
          <form onSubmit={handleSend} className="pt-3 border-t border-[var(--color-border)] flex gap-2">
            <input
              data-testid="companion-message-input"
              type="text"
              dir="auto"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask a doubt, formula derivation, or revision question..."
              className="flex-1 min-h-[46px] rounded-xl bg-[var(--color-canvas)] border border-[var(--color-border)] px-3.5 text-sm outline-none focus:border-[var(--color-primary)]"
            />
            {isStreaming ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="min-h-[46px] px-4 rounded-xl border border-[var(--color-error)] text-[var(--color-error)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                data-testid="companion-send-btn"
                disabled={!input.trim()}
                className={`min-h-[46px] px-4 rounded-xl text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${emerald.button}`}
              >
                <Send className="w-4 h-4" />
                <span>Ask</span>
              </button>
            )}
          </form>
        </section>

        {/* Saved Companion Chats */}
        {savedSessions.length > 0 && (
          <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 sm:p-5">
            <div className="flex items-baseline justify-between mb-3">
              <h2 className="font-display reading-title font-bold">Saved Companion Chats</h2>
              <span className="text-xs font-semibold text-[var(--color-primary)]">
                {savedSessions.length} saved
              </span>
            </div>
            <div className="divide-y divide-[var(--color-border)]/70">
              {savedSessions.slice(0, 6).map((s) => (
                <div
                  key={s.id}
                  className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSessionId(s.id);
                      setContext(s.context);
                      setMessages(s.messages);
                    }}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <p className="text-sm font-semibold truncate">{s.title}</p>
                    <p className="text-xs text-[var(--color-text-secondary)] truncate">
                      {s.context.educationLevel} · {s.context.subject} · {s.messages.length}{' '}
                      messages
                    </p>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${s.title}`}
                    onClick={() => setSavedSessions(deleteSavedCompanionSession(s.id))}
                    className="min-h-[36px] min-w-[36px] rounded-xl text-[var(--color-text-secondary)] hover:text-[var(--color-error)] flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        <div>
          <button
            type="button"
            onClick={onBackToDashboard}
            data-testid="back-to-student-zone-footer-btn"
            className="min-h-[46px] px-5 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] text-sm font-semibold cursor-pointer"
          >
            Back to Student Learning Zone
          </button>
        </div>
      </main>
    </div>
  );
}
