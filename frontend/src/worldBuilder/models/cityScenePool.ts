// One load and retry timer per digest. A driver parked at a failed building
// receives the recovered scene in place; leaving every instance cancels retries.
export function cityScenePool<T>(firstRetry = 2000) {
  type Entry = { listeners: Set<(scene?: T) => void>; controller: AbortController; ready?: T; failed: boolean; timer?: ReturnType<typeof setTimeout> };
  const active = new Map<string, Entry>();
  return (key: string, load: (signal: AbortSignal) => Promise<T>, release: (scene: T) => void, update: (scene?: T) => void) => {
    let entry = active.get(key);
    if (!entry) {
      const state: Entry = { listeners: new Set(), controller: new AbortController(), failed: false };
      entry = state; active.set(key, state);
      let delay = firstRetry;
      const attempt = async () => {
        try {
          const scene = await load(state.controller.signal);
          if (state.controller.signal.aborted) { release(scene); return; }
          state.ready = scene; state.failed = false;
          for (const listener of state.listeners) listener(scene);
        } catch {
          if (state.controller.signal.aborted) return;
          state.failed = true;
          for (const listener of state.listeners) listener();
          state.timer = setTimeout(attempt, delay);
          delay = Math.min(60_000, delay * 2);
        }
      };
      void attempt();
    }
    entry.listeners.add(update);
    if (entry.ready || entry.failed) update(entry.ready);
    return () => {
      entry.listeners.delete(update);
      if (entry.listeners.size) return;
      clearTimeout(entry.timer);
      active.delete(key); entry.controller.abort();
      if (entry.ready) release(entry.ready);
    };
  };
}
