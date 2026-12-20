import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, RefreshCw, Trash2 } from 'lucide-react';
import { CHATOFF_BRAND } from '../services/chatoffBranding';
import type { GeminiServiceStatus, TextScale, ThemeMode, UserSettings } from '../types/chat';

interface SettingsViewProps {
  settings: UserSettings;
  serviceStatus: GeminiServiceStatus;
  isOnline: boolean;
  conversationCount: number;
  onBack: () => void;
  onThemeChange: (theme: ThemeMode) => void;
  onTextScaleChange: (scale: TextScale) => void;
  onRefreshStatus: () => void;
  onClearAllChats: () => void;
}

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];

const TEXT_SCALE_OPTIONS: { value: TextScale; label: string }[] = [
  { value: 'small', label: 'Small' },
  { value: 'standard', label: 'Standard' },
  { value: 'large', label: 'Large' },
];

export function SettingsView({
  settings,
  serviceStatus,
  isOnline,
  conversationCount,
  onBack,
  onThemeChange,
  onTextScaleChange,
  onRefreshStatus,
  onClearAllChats,
}: SettingsViewProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);

  const isOffline = !isOnline || serviceStatus.kind === 'offline';

  // Keyboard Escape dismissal & safe initial focus for Clear All confirmation dialog
  useEffect(() => {
    if (!confirmClear) return;
    cancelButtonRef.current?.focus();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setConfirmClear(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmClear]);

  const statusTitle = isOffline
    ? CHATOFF_BRAND.statusOffline
    : serviceStatus.kind === 'online'
    ? CHATOFF_BRAND.statusOnlineDetail
    : serviceStatus.kind === 'error'
    ? 'Service Attention Needed'
    : CHATOFF_BRAND.statusChecking;

  const statusColorClass = isOffline || serviceStatus.kind === 'error'
    ? 'text-[var(--color-error)]'
    : serviceStatus.kind === 'online'
    ? 'text-[var(--color-primary)]'
    : 'text-[var(--color-text-primary)]';

  const serviceNote = isOffline
    ? 'Connect to Wi-Fi or mobile data to use CHATOFF AI.'
    : serviceStatus.kind === 'online'
    ? 'Connected and ready for text, visual learning, document study, and Real-Time Voice.'
    : serviceStatus.kind === 'error'
    ? serviceStatus.message
    : 'Checking CHATOFF AI connection readiness.';

  return (
    <div className="min-h-[100dvh] bg-[var(--color-canvas)] text-[var(--color-text-primary)]">
      {/* Top App Bar matching Android SettingsScreen TopAppBar */}
      <header className="sticky top-0 z-20 h-14 px-3 sm:px-5 bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-border)] flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)] transition-colors cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="font-display text-lg font-bold tracking-tight text-[var(--color-text-primary)]">
          Settings
        </h1>
      </header>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-5 sm:py-7 pb-safe space-y-4">
        {/* 1. CHATOFF AI Service Status */}
        <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 sm:p-5">
          <h2 className="font-display reading-title font-semibold text-[var(--color-text-primary)]">
            CHATOFF AI Service
          </h2>

          <div className="mt-2.5 space-y-1.5">
            <p className={`font-display reading-title font-semibold ${statusColorClass}`}>
              {statusTitle}
            </p>
            <p className="reading-body-sm text-[var(--color-text-secondary)]">{serviceNote}</p>
            <p className="reading-body-sm text-[var(--color-text-secondary)]">
              {isOnline
                ? 'Device Network: Connected'
                : 'Device Network: Offline — connect to the internet and tap Test Connection.'}
            </p>
          </div>

          <button
            type="button"
            onClick={onRefreshStatus}
            disabled={serviceStatus.kind === 'checking'}
            className="mt-4 w-full min-h-[44px] px-4 rounded-[14px] bg-[var(--color-primary)] hover:opacity-95 text-[var(--color-on-primary)] text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-opacity cursor-pointer"
          >
            <RefreshCw
              className={`w-4 h-4 shrink-0 ${serviceStatus.kind === 'checking' ? 'animate-spin' : ''}`}
            />
            <span>Test Connection</span>
          </button>
        </section>

        {/* 2. Network Notes (Web-appropriate troubleshooting guidance) */}
        <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 sm:p-5">
          <h2 className="font-display reading-title font-semibold text-[var(--color-text-primary)]">
            Network Notes
          </h2>
          <ul className="mt-2.5 space-y-1.5 reading-body-sm text-[var(--color-text-secondary)] list-disc pl-5">
            <li>Ensure an active internet connection before sending a message or starting Real-Time Voice.</li>
            <li>If you see a usage limit message, wait briefly before retrying your request.</li>
            <li>All AI requests are routed securely through the server-side backend without exposing credentials in your browser.</li>
            <li>Saved chat history and project workspaces remain readable locally even when offline.</li>
          </ul>
        </section>

        {/* 3. Appearance (Theme & Reading Text Size with accessible groups and aria-pressed) */}
        <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 sm:p-5 space-y-4">
          <div>
            <h2 className="font-display reading-title font-semibold text-[var(--color-text-primary)]">
              Appearance
            </h2>
            <p className="mt-1 reading-body-sm text-[var(--color-text-secondary)]">
              Match your system preference or choose a fixed theme and reading text size.
            </p>
          </div>

          <div className="space-y-2">
            <span
              id="settings-theme-label"
              className="block text-xs font-medium text-[var(--color-text-secondary)]"
            >
              Theme
            </span>
            <div
              role="group"
              aria-labelledby="settings-theme-label"
              className="grid grid-cols-3 gap-2"
            >
              {THEME_OPTIONS.map((opt) => {
                const active = settings.theme === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onThemeChange(opt.value)}
                    className={`min-h-[44px] px-3 rounded-xl text-sm font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[var(--color-primary-container)] border-[var(--color-primary)] text-[var(--color-on-primary-container)]'
                        : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <span
              id="settings-text-scale-label"
              className="block text-xs font-medium text-[var(--color-text-secondary)]"
            >
              Reading Text Size
            </span>
            <div
              role="group"
              aria-labelledby="settings-text-scale-label"
              className="grid grid-cols-3 gap-2"
            >
              {TEXT_SCALE_OPTIONS.map((opt) => {
                const active = settings.textScale === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onTextScaleChange(opt.value)}
                    className={`min-h-[44px] px-3 rounded-xl text-sm font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[var(--color-primary-container)] border-[var(--color-primary)] text-[var(--color-on-primary-container)]'
                        : 'bg-[var(--color-canvas)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-surface-variant)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 4. Chat History Management (full-width Clear All Chats button matching Android OutlinedButton) */}
        <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 sm:p-5">
          <h2 className="font-display reading-title font-semibold text-[var(--color-text-primary)]">
            Chat History Management
          </h2>

          <p className="mt-2.5 reading-body text-[var(--color-text-primary)] tabular-nums">
            Saved conversations on device: <span className="font-semibold">{conversationCount}</span>
          </p>
          <p className="mt-1.5 reading-body-sm text-[var(--color-text-secondary)]">
            All conversations (Start New Chat and six dedicated learning subjects) are saved locally
            in your browser&apos;s IndexedDB storage. Stored history is never uploaded
            automatically. Clearing chats erases them permanently.
          </p>

          <button
            type="button"
            disabled={conversationCount === 0}
            onClick={() => setConfirmClear(true)}
            className="mt-4 w-full min-h-[44px] px-4 rounded-[14px] border border-[var(--color-error)]/50 text-[var(--color-error)] hover:bg-[#FEF2F2] dark:hover:bg-[#2A1417] disabled:opacity-40 disabled:cursor-not-allowed text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4 shrink-0" />
            <span>Clear All Chats</span>
          </button>
        </section>

        {/* 5. Privacy & Security */}
        <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 sm:p-5">
          <h2 className="font-display reading-title font-semibold text-[var(--color-text-primary)]">
            Privacy &amp; Security
          </h2>
          <p className="mt-2.5 font-display reading-body font-semibold text-[var(--color-text-primary)]">
            Local Storage · Encrypted HTTPS · No Ads or Trackers
          </p>
          <p className="mt-1.5 reading-body-sm text-[var(--color-text-secondary)]">
            Your chat history, projects, and uploaded study references are stored privately on your
            device in browser IndexedDB. Only the active conversation context you submit is sent
            securely over HTTPS to generate educational responses. No API keys are exposed in
            client code, and no advertising or third-party tracking scripts are included.
          </p>
        </section>

        {/* 6. About CHATOFF AI */}
        <section className="rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-border)] p-4 sm:p-5">
          <h2 className="font-display reading-title font-semibold text-[var(--color-text-primary)]">
            About CHATOFF AI
          </h2>
          <p className="mt-2.5 font-display reading-body font-semibold text-[var(--color-text-primary)]">
            CHATOFF AI v1.1.0
          </p>
          <div className="mt-1.5 reading-body-sm text-[var(--color-text-secondary)] space-y-1">
            <p>{CHATOFF_BRAND.tagline}</p>
            <p>
              Developer: {CHATOFF_BRAND.developerName} ({CHATOFF_BRAND.developerDesignation})
            </p>
            <p>Underlying AI Technology: Google Gemini</p>
            <p>Storage: Local Browser IndexedDB &amp; Device Preferences</p>
          </div>
        </section>
      </div>

      {/* Clear All Confirmation Modal (portal-mounted, role="dialog", aria-modal, Escape + backdrop dismissal) */}
      {confirmClear &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="clear-all-chats-title"
            data-testid="clear-all-chats-dialog"
            onClick={() => setConfirmClear(false)}
            className="fixed inset-0 z-[95] flex items-center justify-center bg-[#0F172A]/50 backdrop-blur-[2px] p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-[24px] bg-[var(--color-surface)] border border-[var(--color-border)] p-5 shadow-2xl"
            >
              <h3
                id="clear-all-chats-title"
                className="font-display text-lg font-bold text-[var(--color-text-primary)]"
              >
                Clear All Local Chats?
              </h3>
              <p className="mt-2 reading-body-sm text-[var(--color-text-secondary)]">
                This permanently erases all {conversationCount} saved{' '}
                {conversationCount === 1 ? 'conversation' : 'conversations'} from this device. They
                cannot be recovered.
              </p>
              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  ref={cancelButtonRef}
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-variant)] hover:text-[var(--color-text-primary)] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="confirm-clear-all-chats-btn"
                  onClick={() => {
                    onClearAllChats();
                    setConfirmClear(false);
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  Clear All
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
