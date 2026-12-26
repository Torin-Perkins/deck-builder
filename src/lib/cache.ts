// A tiny IndexedDB key-value store. Any failure just means "not cached".
const open = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('deck-builder', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const DAY = 24 * 60 * 60 * 1000;

export async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  let db: IDBDatabase | undefined;
  try {
    db = await open();
    const hit = await new Promise<{ at: number; value: T } | undefined>((resolve, reject) => {
      const req = db!.transaction('kv').objectStore('kv').get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (hit && Date.now() - hit.at < DAY) return hit.value;
  } catch {
    // fall through to the network
  }
  const value = await load();
  try {
    db?.transaction('kv', 'readwrite').objectStore('kv').put({ at: Date.now(), value }, key);
  } catch {
    // caching is optional
  }
  return value;
}
