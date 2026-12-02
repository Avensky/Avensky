/** A deliberately small transaction scheduler for authoring tests. Browser QA
 * separately exercises native IndexedDB and its real storage quota. Holding a
 * commit here proves UI/actions do not mistake request success for durability. */
export function createProjectIndexedDB() {
  const records = new Map(), transactions = [], waiting = [];
  let holding = false, current = null, openError = null, writeError = null;
  const clone = value => value === undefined ? undefined : structuredClone(value);
  function next() {
    if (current || !transactions.length) return;
    current = transactions.shift();
    current.start();
  }
  const database = {
    objectStoreNames: { contains: () => true },
    close() {},
    transaction(_name, mode) {
      let working, started = false, finished = false, scheduled = false;
      const requests = [];
      const tx = {
        mode, held: false, error: null, oncomplete: null, onabort: null, onerror: null,
        start() { working = new Map([...records].map(([key, value]) => [key, clone(value)])); started = true; pump(); },
        abort() { finish(tx.error ?? new DOMException("Transaction aborted", "AbortError")); },
        objectStore() { return store; },
        commit(error) { finish(error); },
      };
      const request = work => {
        const pending = { result: undefined, error: null, onsuccess: null, onerror: null };
        requests.push(() => { pending.result = work(); pending.onsuccess?.({ target: pending }); });
        pump();
        return pending;
      };
      const keys = () => [...working.keys()].sort();
      const store = {
        transaction: tx,
        get: key => request(() => clone(working.get(key))),
        getAllKeys: () => request(keys),
        getAll: () => request(() => keys().map(key => clone(working.get(key)))),
        put: (value, key) => request(() => { working.set(key, clone(value)); return key; }),
        delete: key => request(() => { working.delete(key); }),
      };
      function finish(error) {
        if (finished) return;
        finished = true;
        if (!error && mode === "readwrite") {
          records.clear();
          for (const entry of working) records.set(...entry);
        }
        queueMicrotask(() => {
          if (error) { tx.error = error; tx.onerror?.({ target: tx }); tx.onabort?.({ target: tx }); }
          else tx.oncomplete?.({ target: tx });
          current = null;
          next();
        });
      }
      function pump() {
        if (!started || finished || scheduled) return;
        scheduled = true;
        queueMicrotask(() => {
          scheduled = false;
          if (finished) return;
          if (requests.length) {
            try { requests.shift()(); } catch (error) { finish(error); }
            pump();
          } else if (mode === "readwrite" && holding) {
            tx.held = true;
            for (const resolve of waiting.splice(0)) resolve();
          } else {
            const error = mode === "readwrite" ? writeError : null;
            if (mode === "readwrite") writeError = null;
            finish(error);
          }
        });
      }
      transactions.push(tx);
      queueMicrotask(next);
      return tx;
    },
  };
  return {
    records,
    factory: {
      open() {
        if (openError) { const error = openError; openError = null; throw error; }
        const request = { result: database, error: null, onsuccess: null, onerror: null, onblocked: null, onupgradeneeded: null };
        queueMicrotask(() => request.onsuccess?.({ target: request }));
        return request;
      },
    },
    holdWrites() { holding = true; },
    waitForPendingWrite() { return current?.held ? Promise.resolve() : new Promise(resolve => waiting.push(resolve)); },
    releaseWrites(error) { holding = false; if (current?.mode === "readwrite") current.commit(error); },
    failNextWrite(error = new DOMException("Device storage quota reached", "QuotaExceededError")) { writeError = error; },
    failOpenOnce(error = new DOMException("Storage blocked", "SecurityError")) { openError = error; },
  };
}
