export type AuthoredEyeLoadStatus = "idle" | "loading" | "loaded" | "unavailable";

const loads = new Map<string, { version: number; status: AuthoredEyeLoadStatus }>();
const listeners = new Set<() => void>();
const notify = () => { for (const listener of listeners) listener(); };

/** Decoder status only: observing a card must never fetch another texture. */
export function authoredEyeLoadStatus(url: string): AuthoredEyeLoadStatus {
  return loads.get(url)?.status ?? "idle";
}

export function subscribeAuthoredEyeLoads(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** A released request may finish after a retry; only the newest decoder reports. */
export function beginAuthoredEyeLoad(url: string) {
  const version = (loads.get(url)?.version ?? 0) + 1;
  loads.set(url, { version, status: "loading" });
  notify();
  return (status: "loaded" | "unavailable") => {
    if (loads.get(url)?.version !== version) return;
    loads.set(url, { version, status });
    notify();
  };
}
