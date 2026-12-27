import { Person } from '../data/names';

export interface SavedPortraitRecord {
  id: string;
  title: string;
  createdAt: number;
  image: string;
  people: Person[];
  shareUrl: string;
  cloudId?: string;
  audioName?: string;
  audioUrl?: string;
  hasLocalAudio?: boolean;
}

const STORAGE_KEY = 'one-unforgettable-journey:saved-portraits:v1';
const MAX_SAVED_PORTRAITS = 12;

function isStorageAvailable(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function generateSavedPortraitId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `p-${Date.now().toString(36)}-${rand}`;
}

export function listSavedPortraits(): SavedPortraitRecord[] {
  if (!isStorageAvailable()) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedPortraitRecord =>
          item !== null &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.title === 'string' &&
          typeof item.createdAt === 'number' &&
          typeof item.image === 'string' &&
          item.image.startsWith('data:image/') &&
          Array.isArray(item.people) &&
          typeof item.shareUrl === 'string',
      )
      .sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export function getSavedPortrait(id: string): SavedPortraitRecord | null {
  return listSavedPortraits().find((item) => item.id === id) ?? null;
}

function writeList(records: SavedPortraitRecord[]): boolean {
  if (!isStorageAvailable()) return false;
  const trimmed = records.slice(0, MAX_SAVED_PORTRAITS);
  // Attempt writing; if storage quota is full, progressively drop oldest entries
  for (let count = trimmed.length; count >= 1; count--) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed.slice(0, count)));
      return true;
    } catch {
      // Retry with fewer entries
    }
  }
  return false;
}

export function savePortraitRecord(record: SavedPortraitRecord): {
  saved: boolean;
  records: SavedPortraitRecord[];
  error?: string;
} {
  const existing = listSavedPortraits().filter((item) => item.id !== record.id);
  const next = [record, ...existing].slice(0, MAX_SAVED_PORTRAITS);
  const saved = writeList(next);
  if (!saved) {
    return {
      saved: false,
      records: listSavedPortraits(),
      error: 'Browser storage is full. Delete an older saved portrait and try again.',
    };
  }
  return { saved: true, records: listSavedPortraits() };
}

export function deleteSavedPortrait(id: string): SavedPortraitRecord[] {
  const remaining = listSavedPortraits().filter((item) => item.id !== id);
  if (isStorageAvailable()) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(remaining));
    } catch {
      // ignore storage write failures on delete
    }
  }
  return remaining;
}
