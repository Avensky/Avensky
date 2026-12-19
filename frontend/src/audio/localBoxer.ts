// Device-only import. No uploads, URLs, account data or changes to ride saves.
const expected = "a7e3ee4455cc7e8e93dae72266fff30eac8eb1f3b2b63528072270922e176eb4";
const size = 253100;
export type LocalRecording = { bytes: ArrayBuffer; persisted: boolean };

function storage(value?: ArrayBuffer | null): Promise<ArrayBuffer | undefined> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("avensky-vehicle-audio", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("recordings");
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(Error("Storage unavailable"));
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction("recordings", value === undefined ? "readonly" : "readwrite");
        const store = tx.objectStore("recordings");
        const read = value === undefined ? store.get("boxer") : undefined;
        if (value === null) store.delete("boxer");
        else if (value) store.put(value, "boxer");
        tx.oncomplete = () => resolve(read?.result);
        tx.onabort = () => reject(tx.error);
      } catch (error) { reject(error); }
      finally { db.close(); }
    };
  });
}

export async function validBoxerRecording(bytes: ArrayBuffer) {
  if (bytes.byteLength !== size) return false;
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(hash, n => n.toString(16).padStart(2, "0")).join("") === expected;
}

let current: Promise<LocalRecording | null> | undefined;
export function localBoxer() {
  return current ??= storage()
    .then(async bytes => bytes && await validBoxerRecording(bytes) ? { bytes, persisted: true } : null)
    .catch(() => null);
}

export async function setLocalBoxer(file: File | null) {
  if (!file) {
    const previous = await localBoxer();
    if (previous?.persisted) await storage(null);
    current = Promise.resolve(null);
    return null;
  }
  if (file.size !== size) throw Error("Unexpected recording size");
  const bytes = await file.arrayBuffer();
  if (!await validBoxerRecording(bytes)) throw Error("Unexpected recording");
  const persisted = await storage(bytes).then(() => true, () => false);
  current = Promise.resolve({ bytes, persisted });
  return current;
}
