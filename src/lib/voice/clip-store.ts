"use client";

// Stores the user's own recorded narration clips in IndexedDB (this browser only).
// For a deployment-wide voice, the same clips can be downloaded and placed in public/voice/.

const DB_NAME = "traytrack-voice";
const STORE = "clips";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export async function getRecordedClip(id: string): Promise<Blob | null> {
  try {
    const v = await withStore<Blob | undefined>("readonly", (s) => s.get(id) as IDBRequest<Blob | undefined>);
    return v ?? null;
  } catch {
    return null;
  }
}

export function saveRecordedClip(id: string, blob: Blob) {
  return withStore("readwrite", (s) => s.put(blob, id));
}

export function deleteRecordedClip(id: string) {
  return withStore("readwrite", (s) => s.delete(id));
}

export async function listRecordedClipIds(): Promise<string[]> {
  try {
    const keys = await withStore<IDBValidKey[]>("readonly", (s) => s.getAllKeys());
    return keys.map(String);
  } catch {
    return [];
  }
}
