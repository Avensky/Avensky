import { useUIStore } from "../../store/menus/uiStore";


const PORTRAIT_QUIET_MS = 900;
const ROSTER_IDLE_TIMEOUT_MS = 1200;
const portraitActivity = ["pointerdown", "pointerup", "pointermove", "click", "wheel", "keydown", "avenlab:main-menu-action", "avenlab:panel-action"] as const;
export type WelcomePreview = "candidate" | "selected" | "roster" | "catalog";
export const isCatalogTile = (preview?: WelcomePreview) => preview === "roster" || preview === "catalog";

const rosterVisibility = new Map<Element, (visible: boolean) => void>();
let rosterObserver: IntersectionObserver | undefined;
export function observeRosterTile(tile: Element, update: (visible: boolean) => void) {
  rosterObserver ??= new IntersectionObserver(entries => {
    for (const entry of entries) rosterVisibility.get(entry.target)?.(entry.isIntersecting);
  });
  rosterVisibility.set(tile, update);
  rosterObserver.observe(tile);
  return () => {
    rosterObserver?.unobserve(tile);
    rosterVisibility.delete(tile);
    if (!rosterVisibility.size) {
      rosterObserver?.disconnect();
      rosterObserver = undefined;
    }
  };
}

// Play, the fitting room and live scenes can display a finished portrait.
// A cold roster prepares static images only while the selection menu is idle.
export function portraitMenuAllowsWork({ screen, overlay, isModeLoading }: ReturnType<typeof useUIStore.getState>, preview?: WelcomePreview) {
  if (isModeLoading) return false;
  if (preview === "catalog") return screen === "heroes" && overlay === null;
  if (screen === "main") return overlay === null;
  if (screen === "welcome") return preview === "roster" || preview === "selected";
  return screen === "heroes" && preview === "selected";
}

// Install the input and visibility handlers once while any cards wait for idle.
type PortraitTask = { activity: (until: number) => void; visibility: () => void };
const tasks = new Set<PortraitTask>();
function onActivity(event: Event) {
  if (event.type === "pointermove" && !(event as PointerEvent).buttons) return;
  const until = performance.now() + PORTRAIT_QUIET_MS;
  for (const task of tasks) task.activity(until);
}
function onVisibility() {
  for (const task of tasks) task.visibility();
}
function watch(task: PortraitTask) {
  if (!tasks.size) {
    for (const type of portraitActivity) window.addEventListener(type, onActivity, { capture: true, passive: true });
    document.addEventListener("visibilitychange", onVisibility);
  }
  tasks.add(task);
  return () => {
    if (!tasks.delete(task) || tasks.size) return;
    for (const type of portraitActivity) window.removeEventListener(type, onActivity, true);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}

export function schedulePortraitWork(work: () => () => void, preview?: WelcomePreview) {
  let timer: number | undefined, idle: number | undefined;
  let cancelWork: (() => void) | undefined;
  let quietUntil = performance.now() + PORTRAIT_QUIET_MS;
  const canRun = () => {
    const state = useUIStore.getState();
    return document.visibilityState !== "hidden" && portraitMenuAllowsWork(state, preview);
  };
  const cancel = () => {
    if (timer !== undefined) window.clearTimeout(timer);
    if (idle !== undefined) window.cancelIdleCallback(idle);
    timer = idle = undefined;
  };
  const stop = () => {
    cancel();
    cancelWork?.();
    unwatch();
  };
  const start = () => {
    idle = undefined;
    if (!canRun()) return;
    if (performance.now() < quietUntil) { schedule(); return; }
    cancelWork = work();
  };
  const schedule = () => {
    if (!canRun()) return;
    timer = window.setTimeout(() => {
      timer = undefined;
      if (!canRun()) return;
      if (performance.now() < quietUntil) { schedule(); return; }
      if (window.requestIdleCallback) {
        // A live garage can consume every idle slot. Visible tiles may enqueue
        // their offscreen worker after the deadline if the player is still idle.
        idle = window.requestIdleCallback(start, isCatalogTile(preview) ? { timeout: ROSTER_IDLE_TIMEOUT_MS } : undefined);
      } else start();
    }, Math.max(0, quietUntil - performance.now()));
  };
  function activity(until: number) {
    quietUntil = until;
    if (isCatalogTile(preview) && cancelWork) {
      cancelWork();
      cancelWork = undefined;
      schedule();
    } else if (idle !== undefined) { cancel(); schedule(); }
  }
  function visibility() {
    cancel();
    cancelWork?.();
    cancelWork = undefined;
    quietUntil = performance.now() + PORTRAIT_QUIET_MS;
    schedule();
  }
  const unwatch = watch({ activity, visibility });
  schedule();
  return stop;
}
