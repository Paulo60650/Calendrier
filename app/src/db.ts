import type { Change, Rec } from '../../shared/types';

/** Stockage local (IndexedDB) : données, modifications en attente, curseur de synchronisation. */
const NAME = 'calendrier';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('records', { keyPath: 'id' });
      db.createObjectStore('outbox', { keyPath: 'id' });
      db.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let dbPromise: Promise<IDBDatabase | null> | undefined;
const db = () => (dbPromise ??= open().catch(() => null)); // navigation privée : on continue sans stockage

async function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const database = await db();
  if (!database) return undefined;
  return new Promise((resolve, reject) => {
    const tx = database.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error);
  });
}

export const loadRecords = async () => ((await run('records', 'readonly', (s) => s.getAll())) ?? []) as Rec[];
export const saveRecords = async (recs: Rec[]) => { await run('records', 'readwrite', (s) => { for (const r of recs) s.put(r); }); };
export const loadOutbox = async () => ((await run('outbox', 'readonly', (s) => s.getAll())) ?? []) as Change[];
export const putOutbox = async (c: Change) => { await run('outbox', 'readwrite', (s) => { s.put(c); }); };
export const delOutbox = async (id: string) => { await run('outbox', 'readwrite', (s) => { s.delete(id); }); };
export const getMeta = async <T>(key: string) => (await run('meta', 'readonly', (s) => s.get(key))) as T | undefined;
export const setMeta = async (key: string, value: unknown) => { await run('meta', 'readwrite', (s) => { s.put(value, key); }); };
export async function wipe() {
  for (const s of ['records', 'outbox', 'meta']) await run(s, 'readwrite', (st) => { st.clear(); });
}
