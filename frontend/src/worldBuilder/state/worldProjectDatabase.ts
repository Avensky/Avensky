/** Native IndexedDB owns complete project records, including their metadata.
 * Resolving a request is insufficient: callers only observe a successful write
 * after the transaction has committed. */
export type WorldProjectDatabase = {
  read: (key: string) => Promise<unknown>;
  entries: (prefix: string) => Promise<[string, unknown][]>;
  change: (key: string, update: (current: unknown) => unknown) => Promise<unknown>;
};

export function createWorldProjectDatabase(factory: IDBFactory): WorldProjectDatabase {
  let opening: Promise<IDBDatabase> | null = null;
  const open = () => {
    if (opening) return opening;
    const attempt = new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open("avenlab-world-projects-v1", 1);
    let rejected = false;
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains("projects")) request.result.createObjectStore("projects");
    };
    request.onerror = () => reject(request.error ?? Error("Could not open world project storage."));
    request.onblocked = () => {
      rejected = true;
      reject(Error("World project storage is waiting for another tab. Close other Avensky tabs, then retry."));
    };
    request.onsuccess = () => {
      const database = request.result;
      if (rejected) { database.close(); return; }
      database.onversionchange = () => { database.close(); if (opening === attempt) opening = null; };
      resolve(database);
    };
    });
    opening = attempt;
    void attempt.catch(() => { if (opening === attempt) opening = null; });
    return attempt;
  };
  const transaction = async <T>(mode: IDBTransactionMode, run: (store: IDBObjectStore, result: (value: T) => void, fail: (error: unknown) => void) => void) => {
    const database = await open();
    return new Promise<T>((resolve, reject) => {
      const tx = database.transaction("projects", mode);
      let result: T;
      let failure: unknown;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure ?? tx.error ?? Error("World project storage transaction was interrupted. Retry saving."));
      tx.onerror = () => { failure ??= tx.error; };
      try { run(tx.objectStore("projects"), value => { result = value; }, error => { failure = error; tx.abort(); }); }
      catch (error) { failure = error; tx.abort(); }
    });
  };
  return {
    read: key => transaction("readonly", (store, result) => {
      const request = store.get(key);
      request.onsuccess = () => result(request.result);
    }),
    entries: prefix => transaction("readonly", (store, result) => {
      const keys = store.getAllKeys(), values = store.getAll();
      values.onsuccess = () => result(keys.result.flatMap((key, index) =>
        String(key).startsWith(prefix) ? [[String(key), values.result[index]] as [string, unknown]] : []));
    }),
    change: (key, update) => transaction("readwrite", (store, result, fail) => {
      const request = store.get(key);
      request.onsuccess = () => {
        try {
          const value = update(request.result);
          if (value === undefined) store.delete(key);
          else store.put(value, key);
          result(value);
        } catch (error) {
          // Throwing from an event callback must abort rather than silently
          // committing an unchanged record and reporting a successful save.
          fail(error);
        }
      };
    }),
  };
}

let factory: IDBFactory | undefined;
let database: WorldProjectDatabase | undefined;
export function worldProjectDatabase() {
  if (typeof indexedDB === "undefined") return null;
  if (factory !== indexedDB) { factory = indexedDB; database = createWorldProjectDatabase(factory); }
  return database!;
}
