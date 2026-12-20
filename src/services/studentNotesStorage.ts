/**
 * CHATOFF AI — Student Learning Zone (Phase 2)
 * Lightweight localStorage persistence for saving and reopening generated Study Notes
 * without modifying existing IndexedDB (`localDb.ts`) or Android Room database schemas.
 */

import type { StudyNotesFormState, ValidatedStudyNotesConfig } from '../data/studentLearningZone';

export interface SavedStudentStudyNote {
  id: string;
  title: string;
  subtitle: string;
  config: ValidatedStudyNotesConfig;
  formSnapshot: StudyNotesFormState;
  markdown: string;
  model: string;
  createdAt: number;
  updatedAt: number;
}

const STORAGE_KEY = 'chatoff_student_study_notes_v1';
const MAX_SAVED_NOTES = 25;

function getSafeStorage(storage?: Pick<Storage, 'getItem' | 'setItem'> | null): Pick<Storage, 'getItem' | 'setItem'> | null {
  if (storage !== undefined) return storage;
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    // Storage disabled or unavailable
  }
  return null;
}

export function listSavedStudyNotes(
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): SavedStudentStudyNote[] {
  const store = getSafeStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedStudentStudyNote =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof (item as SavedStudentStudyNote).id === 'string' &&
              typeof (item as SavedStudentStudyNote).markdown === 'string' &&
              (item as SavedStudentStudyNote).config &&
              typeof (item as SavedStudentStudyNote).config.topic === 'string'
          )
      )
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

function writeSavedStudyNotes(
  items: SavedStudentStudyNote[],
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): boolean {
  const store = getSafeStorage(storage);
  if (!store) return false;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_SAVED_NOTES)));
    return true;
  } catch {
    return false;
  }
}

export function saveStudentStudyNote(
  note: Omit<SavedStudentStudyNote, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): SavedStudentStudyNote | null {
  const existing = listSavedStudyNotes(storage);
  const now = Date.now();
  const id =
    note.id?.trim() ||
    `sn_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

  const prior = existing.find((item) => item.id === id);
  const record: SavedStudentStudyNote = {
    id,
    title: note.title,
    subtitle: note.subtitle,
    config: note.config,
    formSnapshot: note.formSnapshot,
    markdown: note.markdown,
    model: note.model,
    createdAt: prior?.createdAt ?? now,
    updatedAt: now,
  };

  const next = [record, ...existing.filter((item) => item.id !== id)];
  const saved = writeSavedStudyNotes(next, storage);
  return saved ? record : null;
}

export function deleteSavedStudyNote(
  id: string,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): SavedStudentStudyNote[] {
  const existing = listSavedStudyNotes(storage);
  const next = existing.filter((item) => item.id !== id);
  writeSavedStudyNotes(next, storage);
  return next;
}
