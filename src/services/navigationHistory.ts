/**
 * Browser History & Session Route Synchronization Helper.
 * Maps CHATOFF AI AppScreen routes to clean hash fragments and History API state
 * so browser Back/Forward, internal Back buttons, and session restoration stay in sync.
 */

import { isStudentLearningZoneModuleId } from '../data/studentLearningZone';
import { isTeacherToolkitModuleId } from '../data/teacherToolkit';
import type { AppScreen, MainTab } from '../types/chat';

export interface ChatoffHistoryState {
  chatoffScreen: AppScreen;
}

export function areScreensEqual(a: AppScreen, b: AppScreen): boolean {
  if (a.type !== b.type) return false;
  switch (a.type) {
    case 'tab':
      return b.type === 'tab' && a.tab === b.tab;
    case 'project':
      return b.type === 'project' && a.projectId === b.projectId;
    case 'chat':
      return b.type === 'chat' && a.conversationId === b.conversationId;
    case 'settings':
      return b.type === 'settings';
    case 'teacher_toolkit':
      return b.type === 'teacher_toolkit';
    case 'teacher_toolkit_module':
      return b.type === 'teacher_toolkit_module' && a.moduleId === b.moduleId;
    case 'student_learning_zone':
      return b.type === 'student_learning_zone';
    case 'student_learning_zone_module':
      return b.type === 'student_learning_zone_module' && a.moduleId === b.moduleId;
  }
}

export function screenToHash(screen: AppScreen): string {
  switch (screen.type) {
    case 'tab':
      return screen.tab === 'history' ? '#history' : '#home';
    case 'settings':
      return '#settings';
    case 'project':
      return `#project/${encodeURIComponent(screen.projectId)}`;
    case 'chat':
      return `#chat/${encodeURIComponent(screen.conversationId)}`;
    case 'teacher_toolkit':
      return '#teacher-toolkit';
    case 'teacher_toolkit_module':
      return `#teacher-toolkit/${encodeURIComponent(screen.moduleId)}`;
    case 'student_learning_zone':
      return '#student-learning-zone';
    case 'student_learning_zone_module':
      return `#student-learning-zone/${encodeURIComponent(screen.moduleId)}`;
  }
}

export function parseScreenFromHash(rawHash: string): AppScreen | null {
  const cleaned = rawHash.trim().replace(/^#\/?/, '');
  if (!cleaned) return null;

  if (cleaned === 'home' || cleaned === 'subjects') {
    return { type: 'tab', tab: 'home' };
  }
  if (cleaned === 'history' || cleaned === 'chats') {
    return { type: 'tab', tab: 'history' };
  }
  if (cleaned === 'settings') {
    return { type: 'settings' };
  }
  if (cleaned === 'teacher-toolkit') {
    return { type: 'teacher_toolkit' };
  }
  if (cleaned.startsWith('teacher-toolkit/')) {
    const moduleId = decodeURIComponent(cleaned.slice('teacher-toolkit/'.length)).trim();
    if (isTeacherToolkitModuleId(moduleId)) {
      return { type: 'teacher_toolkit_module', moduleId };
    }
    return { type: 'teacher_toolkit' };
  }
  if (cleaned === 'student-learning-zone') {
    return { type: 'student_learning_zone' };
  }
  if (cleaned.startsWith('student-learning-zone/')) {
    const moduleId = decodeURIComponent(cleaned.slice('student-learning-zone/'.length)).trim();
    if (isStudentLearningZoneModuleId(moduleId)) {
      return { type: 'student_learning_zone_module', moduleId };
    }
    return { type: 'student_learning_zone' };
  }
  if (cleaned.startsWith('project/')) {
    const id = decodeURIComponent(cleaned.slice('project/'.length)).trim();
    if (id) return { type: 'project', projectId: id };
  }
  if (cleaned.startsWith('chat/')) {
    const id = decodeURIComponent(cleaned.slice('chat/'.length)).trim();
    if (id) return { type: 'chat', conversationId: id };
  }
  return null;
}

export function parseStoredRoute(rawJson: string | null): AppScreen | null {
  if (!rawJson) return null;
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (parsed.type === 'tab') {
      const rawTab = String(parsed.tab ?? '').toLowerCase();
      const tab: MainTab =
        rawTab === 'history' || rawTab === 'chats' ? 'history' : 'home';
      return { type: 'tab', tab };
    }
    if (parsed.type === 'project' && typeof parsed.projectId === 'string' && parsed.projectId) {
      return { type: 'project', projectId: parsed.projectId };
    }
    if (
      parsed.type === 'chat' &&
      typeof parsed.conversationId === 'string' &&
      parsed.conversationId
    ) {
      return { type: 'chat', conversationId: parsed.conversationId };
    }
    if (parsed.type === 'settings') {
      return { type: 'settings' };
    }
    if (parsed.type === 'teacher_toolkit') {
      return { type: 'teacher_toolkit' };
    }
    if (
      parsed.type === 'teacher_toolkit_module' &&
      typeof parsed.moduleId === 'string' &&
      isTeacherToolkitModuleId(parsed.moduleId)
    ) {
      return { type: 'teacher_toolkit_module', moduleId: parsed.moduleId };
    }
    if (parsed.type === 'student_learning_zone') {
      return { type: 'student_learning_zone' };
    }
    if (
      parsed.type === 'student_learning_zone_module' &&
      typeof parsed.moduleId === 'string' &&
      isStudentLearningZoneModuleId(parsed.moduleId)
    ) {
      return { type: 'student_learning_zone_module', moduleId: parsed.moduleId };
    }
  } catch {
    // Ignore malformed stored route
  }
  return null;
}

export function extractScreenFromHistoryState(state: unknown): AppScreen | null {
  if (!state || typeof state !== 'object') return null;
  const candidate = (state as Partial<ChatoffHistoryState>).chatoffScreen;
  if (!candidate || typeof candidate !== 'object') return null;
  if (candidate.type === 'tab' && (candidate.tab === 'home' || candidate.tab === 'history')) {
    return candidate;
  }
  if (candidate.type === 'settings') {
    return candidate;
  }
  if (candidate.type === 'teacher_toolkit') {
    return candidate;
  }
  if (
    candidate.type === 'teacher_toolkit_module' &&
    typeof candidate.moduleId === 'string' &&
    isTeacherToolkitModuleId(candidate.moduleId)
  ) {
    return candidate;
  }
  if (candidate.type === 'student_learning_zone') {
    return candidate;
  }
  if (
    candidate.type === 'student_learning_zone_module' &&
    typeof candidate.moduleId === 'string' &&
    isStudentLearningZoneModuleId(candidate.moduleId)
  ) {
    return candidate;
  }
  if (candidate.type === 'project' && typeof candidate.projectId === 'string' && candidate.projectId) {
    return candidate;
  }
  if (
    candidate.type === 'chat' &&
    typeof candidate.conversationId === 'string' &&
    candidate.conversationId
  ) {
    return candidate;
  }
  return null;
}

export function resolveInitialScreen(
  hash: string,
  historyState: unknown,
  storedRouteJson: string | null
): AppScreen {
  return (
    extractScreenFromHistoryState(historyState) ??
    parseScreenFromHash(hash) ??
    parseStoredRoute(storedRouteJson) ?? { type: 'tab', tab: 'home' }
  );
}

export interface HistoryLike {
  state: unknown;
  pushState: (data: unknown, unused: string, url?: string | URL | null) => void;
  replaceState: (data: unknown, unused: string, url?: string | URL | null) => void;
}

export function syncScreenToHistory(
  historyApi: HistoryLike,
  screen: AppScreen,
  mode: 'push' | 'replace'
): boolean {
  const currentStateScreen = extractScreenFromHistoryState(historyApi.state);
  if (mode === 'push' && currentStateScreen && areScreensEqual(currentStateScreen, screen)) {
    return false;
  }
  const nextState: ChatoffHistoryState = { chatoffScreen: screen };
  const nextHash = screenToHash(screen);
  if (mode === 'replace') {
    historyApi.replaceState(nextState, '', nextHash);
  } else {
    historyApi.pushState(nextState, '', nextHash);
  }
  return true;
}
