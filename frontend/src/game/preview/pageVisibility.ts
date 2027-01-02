import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
export const pageVisible = () => typeof document === "undefined" || document.visibilityState !== "hidden";
function notify() {
  for (const listener of listeners) listener();
}
export function watchPageVisibility(listener: () => void) {
  if (!listeners.size) document.addEventListener("visibilitychange", notify);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) document.removeEventListener("visibilitychange", notify);
  };
}
const skip = () => () => {};
const visible = () => true;
export function usePageVisible(enabled = true) {
  return useSyncExternalStore(enabled ? watchPageVisibility : skip, enabled ? pageVisible : visible, visible);
}
