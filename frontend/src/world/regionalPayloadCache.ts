export type RegionalPayloadCache = {
  read: (key: string, signal?: AbortSignal) => Promise<ArrayBuffer | undefined>;
  write: (key: string, bytes: ArrayBuffer, signal?: AbortSignal) => Promise<void>;
  remove: (key: string, signal?: AbortSignal) => Promise<void>;
};

export const REGIONAL_CACHE_MAX_BYTES = 16 * 1024 * 1024;
export const REGIONAL_CACHE_MAX_ENTRIES = 32;
type Entry = { key: string; size: number; used: number };
const indexKey = "__index";
const cacheKey = (key: string) => /^v1:[a-f0-9]{64}$/.test(key);
const bounded = (value: number | undefined, fallback: number, min: number, max: number) =>
  Number.isFinite(value) ? Math.floor(Math.min(max, Math.max(min, value!))) : fallback;

/** A small, advisory byte cache, independent of authored projects and city kits.
 * The index and payload mutations share one transaction, so concurrent tabs
 * cannot each claim the whole budget. No decoded objects remain cached here. */
export function createRegionalPayloadCache(options: {
  maxBytes?: number; maxEntries?: number; timeoutMs?: number; name?: string;
  database?: IDBFactory; now?: () => number;
} = {}): RegionalPayloadCache {
  const maxBytes = bounded(options.maxBytes, REGIONAL_CACHE_MAX_BYTES, 1, 64 * 1024 * 1024);
  const maxEntries = bounded(options.maxEntries, REGIONAL_CACHE_MAX_ENTRIES, 1, 128);
  const timeout = bounded(options.timeoutMs, 300, 10, 2000);
  const now = options.now ?? Date.now;
  // The readwrite transaction serializes owners, even when their clocks tie.
  const stamp = (index: Entry[]) =>
    index.reduce((latest, item) => Math.max(latest, item.used + 1), now());
  const entries = (value: unknown): Entry[] => {
    if (!Array.isArray(value) || value.length > 128 || value.some(item =>
      !item || typeof item !== "object" || Object.keys(item).length !== 3 || !cacheKey(item.key) ||
      !Number.isSafeInteger(item.size) || item.size <= 0 || item.size > 64 * 1024 * 1024 ||
      !Number.isFinite(item.used) || item.used < 0) || new Set(value.map(item => item.key)).size !== value.length) return [];
    return value;
  };

  function transaction<T>(fallback: T, signal: AbortSignal | undefined,
    work: (store: IDBObjectStore, complete: (value: T) => void, listen: <V>(request: IDBRequest<V>, run: (value: V) => void) => void) => void,
  ): Promise<T> {
    if (signal?.aborted) return Promise.resolve(fallback);
    return new Promise(resolve => {
      let done = false, result = fallback, database: IDBDatabase | undefined, tx: IDBTransaction | undefined;
      const finish = (value = fallback) => {
        if (done) return;
        done = true; clearTimeout(timer); signal?.removeEventListener("abort", stop);
        database?.close(); resolve(value);
      };
      const stop = () => {
        try { tx?.abort(); } catch { /* An already committed transaction has nothing left to cancel. */ }
        finish();
      };
      const timer = setTimeout(stop, timeout);
      signal?.addEventListener("abort", stop, { once: true });
      const listen = <V>(request: IDBRequest<V>, run: (value: V) => void) => {
        request.onsuccess = () => {
          if (done) return;
          try { run(request.result); } catch { stop(); }
        };
      };
      try {
        const factory = options.database ?? globalThis.indexedDB;
        if (!factory) { finish(); return; }
        const request = factory.open(options.name ?? "avensky-regional-payloads", 1);
        request.onerror = request.onblocked = () => finish();
        request.onupgradeneeded = () => {
          if (done) { request.transaction?.abort(); return; }
          request.result.createObjectStore("payloads");
        };
        request.onsuccess = () => {
          database = request.result;
          if (done) { database.close(); return; }
          try {
            tx = database.transaction("payloads", "readwrite");
            tx.onabort = tx.onerror = () => finish();
            tx.oncomplete = () => finish(result);
            work(tx.objectStore("payloads"), value => { result = value; }, listen);
          } catch { stop(); }
        };
      } catch { stop(); }
    });
  }

  return {
    read(key, signal) {
      if (!cacheKey(key)) return Promise.resolve(undefined);
      return transaction<ArrayBuffer | undefined>(undefined, signal, (store, complete, listen) => {
        listen(store.get(indexKey), value => {
          const index = entries(value), entry = index.find(item => item.key === key);
          if (!entry) return;
          listen(store.get(key), bytes => {
            if (!(bytes instanceof ArrayBuffer) || bytes.byteLength !== entry.size) {
              store.delete(key); store.put(index.filter(item => item.key !== key), indexKey); return;
            }
            entry.used = stamp(index); store.put(index, indexKey); complete(bytes);
          });
        });
      });
    },
    write(key, bytes, signal) {
      if (!cacheKey(key) || !bytes.byteLength || bytes.byteLength > maxBytes) return Promise.resolve();
      return transaction(undefined, signal, (store, _complete, listen) => {
        listen(store.get(indexKey), value => {
          const index = entries(value).filter(item => item.key !== key).sort((a, b) => a.used - b.used || a.key.localeCompare(b.key));
          listen(store.getAllKeys(), keys => {
            // Recover a missing/corrupt index without leaving uncounted bytes.
            // This dedicated store contains no authored projects or other art.
            const indexed = new Set(index.map(item => item.key));
            for (const saved of keys) if (saved !== indexKey && !indexed.has(String(saved))) store.delete(saved);
            let size = index.reduce((sum, item) => sum + item.size, 0);
            while (index.length && (index.length >= maxEntries || size + bytes.byteLength > maxBytes)) {
              const oldest = index.shift()!; size -= oldest.size; store.delete(oldest.key);
            }
            index.push({ key, size: bytes.byteLength, used: stamp(index) });
            store.put(bytes, key); store.put(index, indexKey);
          });
        });
      });
    },
    remove(key, signal) {
      if (!cacheKey(key)) return Promise.resolve();
      return transaction(undefined, signal, (store, _complete, listen) => {
        listen(store.get(indexKey), value => {
          store.delete(key); store.put(entries(value).filter(item => item.key !== key), indexKey);
        });
      });
    },
  };
}

export const regionalPayloadCache = createRegionalPayloadCache();
