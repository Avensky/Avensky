export function artTransaction<T>(
  mode: IDBTransactionMode, work: (store: IDBObjectStore) => () => T,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("avensky-world-art", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("kits");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      let tx: IDBTransaction | undefined;
      try {
        tx = db.transaction("kits", mode);
        tx.onabort = () => reject(tx?.error);
        const result = work(tx.objectStore("kits"));
        tx.oncomplete = () => {
          try { resolve(result()); } catch (error) { reject(error); }
        };
      } catch (error) {
        tx?.abort();
        reject(error);
      } finally { db.close(); }
    };
  });
}

export function localArt<T>(key: string, value?: T | null): Promise<T | undefined> {
  return artTransaction(value === undefined ? "readonly" : "readwrite", store => {
    const read = value === undefined ? store.get(key) : null;
    if (value === null) store.delete(key);
    else if (value !== undefined) store.put(value, key);
    return () => read?.result;
  });
}
