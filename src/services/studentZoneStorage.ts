/**
 * CHATOFF AI — Student Learning Zone Persistent Client Storage (Web Preview)
 *
 * Stores real generated Test Papers, Completed Test Attempts, Practice Sessions,
 * and AI Study Companion conversations in localStorage with safe JSON handling
 * and injectable storage for unit tests. Complements `studentNotesStorage.ts`.
 */

import type {
  CompletedTestAttempt,
  GeneratedTestPaper,
  SavedCompanionSession,
  SavedPracticeSession,
} from './studentZoneEngine';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

const KEYS = {
  TEST_PAPERS: 'chatoff_student_test_papers_v1',
  TEST_ATTEMPTS: 'chatoff_student_test_attempts_v1',
  PRACTICE_SESSIONS: 'chatoff_student_practice_sessions_v1',
  COMPANION_SESSIONS: 'chatoff_student_companion_sessions_v1',
} as const;

const LIMITS = {
  TEST_PAPERS: 30,
  TEST_ATTEMPTS: 60,
  PRACTICE_SESSIONS: 40,
  COMPANION_SESSIONS: 30,
} as const;

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    // Storage unavailable in restricted browser context
  }
  return null;
}

function readArray<T>(key: string, storage?: StorageLike | null): T[] {
  const store = resolveStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeArray<T>(
  key: string,
  items: T[],
  limit: number,
  storage?: StorageLike | null
): boolean {
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    store.setItem(key, JSON.stringify(items.slice(0, limit)));
    return true;
  } catch {
    // If quota exceeded, trim older entries and retry once
    try {
      store.setItem(key, JSON.stringify(items.slice(0, Math.max(5, Math.floor(limit / 2)))));
      return true;
    } catch {
      return false;
    }
  }
}

// =============================================================================
// 1. Saved Test Papers
// =============================================================================

export function listSavedTestPapers(storage?: StorageLike | null): GeneratedTestPaper[] {
  return readArray<GeneratedTestPaper>(KEYS.TEST_PAPERS, storage)
    .filter((p) => Boolean(p && typeof p.id === 'string' && Array.isArray(p.questions)))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function getSavedTestPaperById(
  id: string,
  storage?: StorageLike | null
): GeneratedTestPaper | null {
  return listSavedTestPapers(storage).find((p) => p.id === id) ?? null;
}

export function saveTestPaper(
  paper: GeneratedTestPaper,
  storage?: StorageLike | null
): GeneratedTestPaper {
  const existing = listSavedTestPapers(storage);
  const next = [paper, ...existing.filter((p) => p.id !== paper.id)];
  writeArray(KEYS.TEST_PAPERS, next, LIMITS.TEST_PAPERS, storage);
  return paper;
}

export function deleteSavedTestPaper(
  id: string,
  storage?: StorageLike | null
): GeneratedTestPaper[] {
  const next = listSavedTestPapers(storage).filter((p) => p.id !== id);
  writeArray(KEYS.TEST_PAPERS, next, LIMITS.TEST_PAPERS, storage);
  return next;
}

// =============================================================================
// 2. Completed Test Attempts
// =============================================================================

export function listSavedTestAttempts(storage?: StorageLike | null): CompletedTestAttempt[] {
  return readArray<CompletedTestAttempt>(KEYS.TEST_ATTEMPTS, storage)
    .filter((a) => Boolean(a && typeof a.id === 'string' && Array.isArray(a.evaluations)))
    .sort((a, b) => b.completedAt - a.completedAt);
}

export function getSavedTestAttemptById(
  id: string,
  storage?: StorageLike | null
): CompletedTestAttempt | null {
  return listSavedTestAttempts(storage).find((a) => a.id === id) ?? null;
}

export function saveTestAttempt(
  attempt: CompletedTestAttempt,
  storage?: StorageLike | null
): CompletedTestAttempt {
  const existing = listSavedTestAttempts(storage);
  const next = [attempt, ...existing.filter((a) => a.id !== attempt.id)];
  writeArray(KEYS.TEST_ATTEMPTS, next, LIMITS.TEST_ATTEMPTS, storage);
  return attempt;
}

export function deleteSavedTestAttempt(
  id: string,
  storage?: StorageLike | null
): CompletedTestAttempt[] {
  const next = listSavedTestAttempts(storage).filter((a) => a.id !== id);
  writeArray(KEYS.TEST_ATTEMPTS, next, LIMITS.TEST_ATTEMPTS, storage);
  return next;
}

// =============================================================================
// 3. Saved Practice Sessions
// =============================================================================

export function listSavedPracticeSessions(storage?: StorageLike | null): SavedPracticeSession[] {
  return readArray<SavedPracticeSession>(KEYS.PRACTICE_SESSIONS, storage)
    .filter((s) => Boolean(s && typeof s.id === 'string' && Array.isArray(s.questions)))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getSavedPracticeSessionById(
  id: string,
  storage?: StorageLike | null
): SavedPracticeSession | null {
  return listSavedPracticeSessions(storage).find((s) => s.id === id) ?? null;
}

export function savePracticeSession(
  session: SavedPracticeSession,
  storage?: StorageLike | null
): SavedPracticeSession {
  const existing = listSavedPracticeSessions(storage);
  const next = [session, ...existing.filter((s) => s.id !== session.id)];
  writeArray(KEYS.PRACTICE_SESSIONS, next, LIMITS.PRACTICE_SESSIONS, storage);
  return session;
}

export function deleteSavedPracticeSession(
  id: string,
  storage?: StorageLike | null
): SavedPracticeSession[] {
  const next = listSavedPracticeSessions(storage).filter((s) => s.id !== id);
  writeArray(KEYS.PRACTICE_SESSIONS, next, LIMITS.PRACTICE_SESSIONS, storage);
  return next;
}

// =============================================================================
// 4. Saved AI Study Companion Sessions
// =============================================================================

export function listSavedCompanionSessions(storage?: StorageLike | null): SavedCompanionSession[] {
  return readArray<SavedCompanionSession>(KEYS.COMPANION_SESSIONS, storage)
    .filter((s) => Boolean(s && typeof s.id === 'string' && Array.isArray(s.messages)))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getSavedCompanionSessionById(
  id: string,
  storage?: StorageLike | null
): SavedCompanionSession | null {
  return listSavedCompanionSessions(storage).find((s) => s.id === id) ?? null;
}

export function saveCompanionSession(
  session: SavedCompanionSession,
  storage?: StorageLike | null
): SavedCompanionSession {
  const existing = listSavedCompanionSessions(storage);
  const next = [session, ...existing.filter((s) => s.id !== session.id)];
  writeArray(KEYS.COMPANION_SESSIONS, next, LIMITS.COMPANION_SESSIONS, storage);
  return session;
}

export function deleteSavedCompanionSession(
  id: string,
  storage?: StorageLike | null
): SavedCompanionSession[] {
  const next = listSavedCompanionSessions(storage).filter((s) => s.id !== id);
  writeArray(KEYS.COMPANION_SESSIONS, next, LIMITS.COMPANION_SESSIONS, storage);
  return next;
}
