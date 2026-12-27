export interface StoredAudioEntry {
  id: string;
  blob: Blob;
  name: string;
  mimeType: string;
  updatedAt: number;
}

const DB_NAME = 'one-unforgettable-journey-audio';
const DB_VERSION = 1;
const STORE_NAME = 'tracks';

function hasIndexedDb(): boolean {
  try {
    return typeof indexedDB !== 'undefined';
  } catch {
    return false;
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open audio storage.'));
  });
}

export async function saveAudioBlob(
  id: string,
  blob: Blob,
  name: string,
): Promise<boolean> {
  if (!hasIndexedDb()) return false;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const entry: StoredAudioEntry = {
        id,
        blob,
        name,
        mimeType: blob.type || 'audio/mpeg',
        updatedAt: Date.now(),
      };
      store.put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to save audio file.'));
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function getAudioBlob(id: string): Promise<StoredAudioEntry | null> {
  if (!hasIndexedDb()) return null;
  try {
    const db = await openDb();
    const entry = await new Promise<StoredAudioEntry | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const request = store.get(id);
      request.onsuccess = () => resolve((request.result as StoredAudioEntry | undefined) ?? null);
      request.onerror = () => reject(request.error ?? new Error('Failed to read audio file.'));
    });
    db.close();
    return entry;
  } catch {
    return null;
  }
}

export async function deleteAudioBlob(id: string): Promise<void> {
  if (!hasIndexedDb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore storage cleanup errors
  }
}
