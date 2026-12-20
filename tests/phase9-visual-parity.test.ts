import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ANDROID_DARK_TOKENS,
  ANDROID_LIGHT_TOKENS,
  FORBIDDEN_DRIFTED_HEXES,
  TEXT_SCALE_MULTIPLIERS,
} from '../src/theme/tokens.ts';
import {
  areScreensEqual,
  extractScreenFromHistoryState,
  parseScreenFromHash,
  parseStoredRoute,
  resolveInitialScreen,
  screenToHash,
  syncScreenToHistory,
  type HistoryLike,
} from '../src/services/navigationHistory.ts';
import type { AppScreen } from '../src/types/chat.ts';

const ROOT = process.cwd();

function readFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function listUiFiles(): string[] {
  const componentsDir = path.join(ROOT, 'src', 'components');
  const componentFiles = fs
    .readdirSync(componentsDir)
    .filter((f) => f.endsWith('.tsx'))
    .map((f) => path.join('src', 'components', f));
  return ['src/App.tsx', 'src/index.css', 'index.html', ...componentFiles];
}

// ============================================================================
// 1. Canonical Android Theme Tokens & Zero Drifted Hexes
// ============================================================================

test('Canonical Light and Dark tokens match Android Color.kt and Theme.kt verbatim', () => {
  assert.deepEqual(ANDROID_LIGHT_TOKENS, {
    canvas: '#F4FAF7',
    surface: '#FFFFFF',
    surfaceVariant: '#E7F4ED',
    primary: '#059669',
    onPrimary: '#FFFFFF',
    primaryContainer: '#E7F4ED',
    onPrimaryContainer: '#064E3B',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    border: '#D5E6DD',
    error: '#DC2626',
  });

  assert.deepEqual(ANDROID_DARK_TOKENS, {
    canvas: '#0B1215',
    surface: '#121E23',
    surfaceVariant: '#192A30',
    primary: '#10B981',
    onPrimary: '#042F21',
    primaryContainer: '#10372B',
    onPrimaryContainer: '#A7F3D0',
    textPrimary: '#EDF4F0',
    textSecondary: '#94A8A0',
    border: '#22363D',
    error: '#F87171',
  });

  const css = readFile('src/index.css');
  for (const hex of Object.values(ANDROID_LIGHT_TOKENS)) {
    assert.ok(css.includes(hex), `src/index.css should define Light token ${hex}`);
  }
  for (const hex of Object.values(ANDROID_DARK_TOKENS)) {
    assert.ok(css.includes(hex), `src/index.css should define Dark token ${hex}`);
  }
});

test('Zero forbidden drifted hex colors remain in Web UI files', () => {
  const uiFiles = listUiFiles();
  const violations: string[] = [];

  for (const relPath of uiFiles) {
    const content = readFile(relPath);
    for (const hex of FORBIDDEN_DRIFTED_HEXES) {
      const re = new RegExp(hex, 'gi');
      if (re.test(content)) {
        violations.push(`${relPath}: contains drifted hex ${hex}`);
      }
    }
  }

  assert.deepEqual(violations, [], `Found drifted hexes:\n${violations.join('\n')}`);
});

// ============================================================================
// 2. Light / Dark / System Theme Switching Configuration
// ============================================================================

test('Tailwind dark variant and App.tsx Light/Dark/System theme switching are wired', () => {
  const css = readFile('src/index.css');
  const app = readFile('src/App.tsx');
  const html = readFile('index.html');

  assert.ok(
    css.includes('@custom-variant dark (&:where(.dark, .dark *));'),
    'src/index.css must configure class-based Tailwind dark variant'
  );
  assert.ok(
    app.includes("matchMedia('(prefers-color-scheme: dark)')"),
    'App.tsx must listen to system dark-mode preference'
  );
  assert.ok(
    app.includes("document.documentElement.classList.toggle('dark', shouldBeDark)"),
    'App.tsx must toggle .dark on documentElement'
  );
  assert.ok(
    html.includes('bg-[var(--color-canvas)]') && html.includes('text-[var(--color-text-primary)]'),
    'index.html body must use canonical theme CSS variables'
  );
});

// ============================================================================
// 3. Reading Text Scale Across Screens (Android Type.kt Parity)
// ============================================================================

test('Reading text scale multipliers match Android Type.kt and apply across screens', () => {
  assert.equal(TEXT_SCALE_MULTIPLIERS.small, 0.9);
  assert.equal(TEXT_SCALE_MULTIPLIERS.standard, 1.0);
  assert.equal(TEXT_SCALE_MULTIPLIERS.large, 1.15);

  const css = readFile('src/index.css');
  assert.ok(css.includes('--chat-text-scale: 1;'));
  assert.ok(css.includes('.chat-prose'));
  assert.ok(css.includes('.reading-body'));
  assert.ok(css.includes('.reading-body-sm'));
  assert.ok(css.includes('.reading-title'));

  const app = readFile('src/App.tsx');
  assert.ok(app.includes('TEXT_SCALE_MULTIPLIERS[settings.textScale]'));
  assert.ok(
    app.includes('document.documentElement.style.setProperty') &&
      app.includes("'--chat-text-scale'"),
    'App.tsx must set --chat-text-scale on documentElement'
  );

  for (const screenFile of [
    'src/components/HomeScreen.tsx',
    'src/components/HistoryScreen.tsx',
    'src/components/ProjectWorkspaceScreen.tsx',
    'src/components/SettingsView.tsx',
    'src/components/ChatView.tsx',
    'src/components/DocumentPreviewModal.tsx',
    'src/components/LiveVoiceModal.tsx',
    'src/components/DocumentExportSheet.tsx',
  ]) {
    const src = readFile(screenFile);
    assert.ok(
      /reading-(body|body-sm|title)/.test(src),
      `${screenFile} should use reading typography scale classes`
    );
  }
});

// ============================================================================
// 4. Settings Layout, Accessibility & Web-Accurate Copy
// ============================================================================

test('SettingsView matches Android flat card layout, accessible groups, full-width actions, and Web copy', () => {
  const settings = readFile('src/components/SettingsView.tsx');

  // Accessible segmented control groups
  assert.ok(settings.includes('role="group"'), 'Settings options must use role="group"');
  assert.ok(settings.includes('aria-labelledby="settings-theme-label"'));
  assert.ok(settings.includes('aria-labelledby="settings-text-scale-label"'));
  assert.ok(settings.includes('aria-pressed={active}'));
  assert.ok(settings.includes('settings.theme === opt.value'));
  assert.ok(settings.includes('settings.textScale === opt.value'));

  // Full-width Test Connection and Clear All Chats buttons
  assert.ok(
    /w-full min-h-\[44px\][\s\S]{0,420}Test Connection/.test(settings),
    'Test Connection button must be full-width with >=44px height'
  );
  assert.ok(
    /w-full min-h-\[44px\][\s\S]{0,420}Clear All Chats/.test(settings),
    'Clear All Chats button must be full-width with >=44px height'
  );

  // Accurate Web copy: no Android-only claims, no API key inputs, no App Check tokens
  assert.ok(!/Room SQLite on Android/i.test(settings), 'Must not claim Room SQLite on Android');
  assert.ok(!/\/android\b/i.test(settings), 'Must not reference /android path in UI');
  assert.ok(!/App Check/i.test(settings), 'Must not claim Android App Check tokens');
  assert.ok(!/type="password"/i.test(settings), 'Must not render API key input fields');
  assert.ok(settings.includes('IndexedDB'), 'Privacy copy must accurately describe IndexedDB storage');
});

// ============================================================================
// 5. Clear All Confirmation Modal Accessibility
// ============================================================================

test('Clear All modal uses createPortal, ARIA dialog semantics, Escape and backdrop dismissal', () => {
  const settings = readFile('src/components/SettingsView.tsx');

  assert.ok(settings.includes('createPortal('), 'Clear All modal must render via createPortal');
  assert.ok(settings.includes('role="dialog"'), 'Clear All modal must declare role="dialog"');
  assert.ok(settings.includes('aria-modal="true"'), 'Clear All modal must declare aria-modal="true"');
  assert.ok(
    settings.includes('aria-labelledby="clear-all-chats-title"') &&
      settings.includes('id="clear-all-chats-title"'),
    'Clear All modal must reference its heading via aria-labelledby'
  );
  assert.ok(
    settings.includes("e.key === 'Escape'"),
    'Clear All modal must support Escape key dismissal'
  );
  assert.ok(
    settings.includes('data-testid="clear-all-chats-dialog"') &&
      settings.includes('onClick={() => setConfirmClear(false)}'),
    'Clear All modal must dismiss when clicking the backdrop'
  );
  assert.ok(
    settings.includes('data-testid="confirm-clear-all-chats-btn"') &&
      settings.includes('ref={cancelButtonRef}'),
    'Clear All modal must require explicit confirmation via Confirm / Cancel buttons'
  );
});

// ============================================================================
// 6. Desktop Navigation Visibility & Responsive Project Workspace
// ============================================================================

test('Desktop persistent sidebar and responsive Project Workspace follow >=1280px (xl) breakpoint rules', () => {
  const sidebar = readFile('src/components/SidebarDrawer.tsx');
  const app = readFile('src/App.tsx');
  const workspace = readFile('src/components/ProjectWorkspaceScreen.tsx');

  assert.ok(
    sidebar.includes('hidden xl:flex') && sidebar.includes('data-sidebar-mode="persistent"'),
    'SidebarDrawer must render persistent desktop sidebar at xl (>=1280px)'
  );
  assert.ok(
    sidebar.includes('fixed inset-0 z-50 flex xl:hidden'),
    'SidebarDrawer overlay drawer must be restricted to <1280px (xl:hidden)'
  );
  assert.ok(
    app.includes('showPersistentDesktop'),
    'App.tsx must enable persistent desktop sidebar in the desktop shell'
  );
  assert.ok(
    /data-testid="mobile-bottom-nav"[\s\S]{0,160}xl:hidden/.test(app) ||
      /xl:hidden[\s\S]{0,160}data-testid="mobile-bottom-nav"/.test(app),
    'Mobile bottom navigation must be hidden on desktop (>=1280px) via xl:hidden'
  );
  assert.ok(
    workspace.includes('xl:grid-cols-12') &&
      workspace.includes('xl:col-span-5') &&
      workspace.includes('xl:col-span-7'),
    'ProjectWorkspaceScreen must use single-column mobile and two-column desktop (xl:grid-cols-12) layout'
  );
});

// ============================================================================
// 7. Mobile Bottom Navigation Preservation
// ============================================================================

test('Mobile bottom navigation preserves Home and History tabs with >=48px touch targets', () => {
  const app = readFile('src/App.tsx');

  assert.ok(app.includes('data-testid="mobile-bottom-nav"'));
  assert.ok(app.includes('aria-label="Primary navigation"'));
  assert.ok(app.includes("navigateTo({ type: 'tab', tab: 'home' })"));
  assert.ok(app.includes("navigateTo({ type: 'tab', tab: 'history' })"));
  assert.ok(app.includes('min-h-[48px]'));
});

// ============================================================================
// 8. Browser Back / Forward History Navigation
// ============================================================================

test('navigationHistory supports hash round-trip, state extraction, and duplicate prevention', () => {
  const screens: AppScreen[] = [
    { type: 'tab', tab: 'home' },
    { type: 'tab', tab: 'history' },
    { type: 'settings' },
    { type: 'project', projectId: 'proj-abc_123' },
    { type: 'chat', conversationId: 'conv-xyz_789' },
  ];

  for (const screen of screens) {
    const hash = screenToHash(screen);
    const parsed = parseScreenFromHash(hash);
    assert.ok(parsed, `Hash ${hash} should parse back into an AppScreen`);
    assert.ok(areScreensEqual(screen, parsed), `Round-trip mismatch for ${hash}`);
  }

  assert.equal(parseScreenFromHash('#unknown-route'), null);
  assert.equal(parseScreenFromHash(''), null);

  // Encoded IDs survive hash round-trip
  const specialChat: AppScreen = { type: 'chat', conversationId: 'conv/with spaces?1' };
  assert.deepEqual(parseScreenFromHash(screenToHash(specialChat)), specialChat);

  // Stored route JSON parsing & fallback resolution
  assert.deepEqual(parseStoredRoute(JSON.stringify({ type: 'tab', tab: 'history' })), {
    type: 'tab',
    tab: 'history',
  });
  assert.deepEqual(parseStoredRoute(JSON.stringify({ type: 'tab', tab: 'chats' })), {
    type: 'tab',
    tab: 'history',
  });
  assert.deepEqual(parseStoredRoute(JSON.stringify({ type: 'settings' })), { type: 'settings' });
  assert.equal(parseStoredRoute('not-json'), null);

  assert.deepEqual(
    resolveInitialScreen('#settings', null, JSON.stringify({ type: 'tab', tab: 'history' })),
    { type: 'settings' }
  );
  assert.deepEqual(
    resolveInitialScreen('', null, JSON.stringify({ type: 'tab', tab: 'history' })),
    { type: 'tab', tab: 'history' }
  );
  assert.deepEqual(resolveInitialScreen('', null, null), { type: 'tab', tab: 'home' });

  // Mock window.history pushState / replaceState + duplicate entry guard
  const calls: Array<{ method: 'push' | 'replace'; state: unknown; url: string }> = [];
  const mockHistory: HistoryLike = {
    state: null,
    pushState(data, _unused, url) {
      mockHistory.state = data;
      calls.push({ method: 'push', state: data, url: String(url ?? '') });
    },
    replaceState(data, _unused, url) {
      mockHistory.state = data;
      calls.push({ method: 'replace', state: data, url: String(url ?? '') });
    },
  };

  assert.equal(syncScreenToHistory(mockHistory, { type: 'tab', tab: 'home' }, 'replace'), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'replace');
  assert.equal(calls[0].url, '#home');
  assert.deepEqual(extractScreenFromHistoryState(mockHistory.state), { type: 'tab', tab: 'home' });

  // Pushing the same screen must NOT create a duplicate history entry
  assert.equal(syncScreenToHistory(mockHistory, { type: 'tab', tab: 'home' }, 'push'), false);
  assert.equal(calls.length, 1, 'Duplicate pushState for identical screen must be suppressed');

  // Navigating to Settings then Chat pushes distinct entries
  assert.equal(syncScreenToHistory(mockHistory, { type: 'settings' }, 'push'), true);
  assert.equal(syncScreenToHistory(mockHistory, { type: 'chat', conversationId: 'c-42' }, 'push'), true);
  assert.equal(calls.length, 3);
  assert.equal(calls[1].method, 'push');
  assert.equal(calls[1].url, '#settings');
  assert.equal(calls[2].method, 'push');
  assert.equal(calls[2].url, '#chat/c-42');
  assert.deepEqual(extractScreenFromHistoryState(mockHistory.state), {
    type: 'chat',
    conversationId: 'c-42',
  });

  // Verify App.tsx wires popstate handler
  const app = readFile('src/App.tsx');
  assert.ok(app.includes("window.addEventListener('popstate', handlePopState)"));
  assert.ok(app.includes('syncScreenToHistory'));
});

// ============================================================================
// 9. Focus-Visible Styling
// ============================================================================

test('Global keyboard focus-visible outline is configured in src/index.css', () => {
  const css = readFile('src/index.css');
  assert.ok(
    css.includes(':focus-visible') && css.includes('outline: 2px solid var(--color-focus-ring)'),
    'src/index.css must define a visible 2px focus-visible outline using --color-focus-ring'
  );
});

// ============================================================================
// 10. Reduced Motion Support
// ============================================================================

test('prefers-reduced-motion CSS and Framer Motion MotionConfig are configured', () => {
  const css = readFile('src/index.css');
  const app = readFile('src/App.tsx');

  assert.ok(
    css.includes('@media (prefers-reduced-motion: reduce)'),
    'src/index.css must respect prefers-reduced-motion: reduce'
  );
  assert.ok(
    app.includes('<MotionConfig reducedMotion="user">'),
    'App.tsx must wrap the app in MotionConfig reducedMotion="user"'
  );
});

// ============================================================================
// 11. Safe-Area Bottom Insets
// ============================================================================

test('Safe-area bottom inset helpers exist in CSS and are applied to bottom bars and sheets', () => {
  const css = readFile('src/index.css');
  const app = readFile('src/App.tsx');
  const chat = readFile('src/components/ChatView.tsx');
  const live = readFile('src/components/LiveVoiceModal.tsx');
  const exp = readFile('src/components/DocumentExportSheet.tsx');

  assert.ok(css.includes('env(safe-area-inset-bottom'), 'src/index.css must use env(safe-area-inset-bottom)');
  assert.ok(css.includes('.pb-safe'));
  assert.ok(css.includes('.pb-safe-bottom-nav'));
  assert.ok(css.includes('.pb-safe-composer'));

  assert.ok(app.includes('pb-safe'), 'Mobile bottom navigation must use pb-safe');
  assert.ok(chat.includes('pb-safe-composer'), 'ChatView composer must use pb-safe-composer');
  assert.ok(live.includes('pb-safe'), 'LiveVoiceModal bottom controls must use pb-safe');
  assert.ok(exp.includes('pb-safe'), 'DocumentExportSheet must use pb-safe');
});

// ============================================================================
// 12. >=44px Touch Targets Across Interactive Surfaces
// ============================================================================

test('Primary interactive controls enforce >=44px touch targets across screens and dialogs', () => {
  const checks: Array<{ file: string; patterns: string[] }> = [
    { file: 'src/components/SidebarDrawer.tsx', patterns: ['min-h-[44px] min-w-[44px]', 'min-h-[44px]'] },
    { file: 'src/components/SettingsView.tsx', patterns: ['min-h-[44px] min-w-[44px]', 'w-full min-h-[44px]'] },
    { file: 'src/components/HistoryScreen.tsx', patterns: ['min-h-[44px]'] },
    { file: 'src/components/ProjectWorkspaceScreen.tsx', patterns: ['min-h-[44px] min-w-[44px]', 'min-h-[44px]'] },
    { file: 'src/components/ProjectDialogs.tsx', patterns: ['min-h-[44px] min-w-[44px]', 'min-h-[44px]'] },
    { file: 'src/components/ChatView.tsx', patterns: ['min-h-[44px] min-w-[44px]', 'h-11 w-11'] },
    { file: 'src/components/LiveVoiceModal.tsx', patterns: ['min-h-[44px] min-w-[44px]', 'min-h-[48px]'] },
    { file: 'src/components/DocumentPreviewModal.tsx', patterns: ['min-h-[44px] min-w-[44px]', 'min-h-[44px]'] },
    { file: 'src/components/DocumentExportSheet.tsx', patterns: ['min-h-[44px] min-w-[44px]', 'min-h-[44px]'] },
    { file: 'src/components/ImageLightbox.tsx', patterns: ['h-11 w-11'] },
  ];

  for (const { file, patterns } of checks) {
    const src = readFile(file);
    for (const pat of patterns) {
      assert.ok(src.includes(pat), `${file} must include >=44px touch target class "${pat}"`);
    }
  }
});
