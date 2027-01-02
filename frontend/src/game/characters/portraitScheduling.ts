import { pageVisible, watchPageVisibility } from "../preview/pageVisibility";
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

// All pending cards use the same quiet clock. The bake cache still owns
// serialization and sharing when multiple cards request the same image.
type Task = {
  work: () => () => void;
  preview?: WelcomePreview;
  cancel?: () => void;
  due: number;
};
const tasks = new Set<Task>();
let timer: number | undefined, idle: number | undefined;
let detach: (() => void) | undefined;

function clearWake() {
  if (timer !== undefined) window.clearTimeout(timer);
  if (idle !== undefined) window.cancelIdleCallback(idle);
  timer = idle = undefined;
}

function startReady(deadline?: IdleDeadline) {
  idle = undefined;
  const now = performance.now();
  for (const task of tasks) {
    if (task.cancel || task.due > now) continue;
    if (deadline?.didTimeout && !isCatalogTile(task.preview)) continue;
    if (pageVisible() && portraitMenuAllowsWork(useUIStore.getState(), task.preview))
      task.cancel = task.work();
    else task.due = Infinity;
  }
  schedule();
}

function schedule() {
  if (timer !== undefined || idle !== undefined || !pageVisible()) return;
  let next = Infinity, catalogDue = Infinity;
  const now = performance.now();
  for (const task of tasks) {
    if (task.cancel || !Number.isFinite(task.due)) continue;
    next = Math.min(next, task.due);
    if (isCatalogTile(task.preview)) catalogDue = Math.min(catalogDue, task.due);
  }
  if (!Number.isFinite(next)) return;
  if (next > now) {
    timer = window.setTimeout(() => { timer = undefined; schedule(); }, Math.ceil(next - now));
  } else if (window.requestIdleCallback) {
    const timeout = ROSTER_IDLE_TIMEOUT_MS + Math.max(0, Math.ceil(catalogDue - now));
    idle = window.requestIdleCallback(startReady, Number.isFinite(timeout) ? { timeout } : undefined);
  } else startReady();
}

function refresh(activity = false) {
  // A pending timer rechecks the deadline, even during a continuous drag.
  if (!activity || idle !== undefined) clearWake();
  const due = performance.now() + PORTRAIT_QUIET_MS;
  const state = useUIStore.getState();
  for (const task of tasks) {
    const allowed = pageVisible() && portraitMenuAllowsWork(state, task.preview);
    if (!allowed || (activity && isCatalogTile(task.preview))) {
      task.cancel?.();
      task.cancel = undefined;
    }
    if (!allowed) task.due = Infinity;
    else if (activity || !Number.isFinite(task.due)) task.due = due;
  }
  schedule();
}

function onActivity(event: Event) {
  if (event.type === "pointermove" && !(event as PointerEvent).buttons) return;
  refresh(true);
}

function watch() {
  for (const type of portraitActivity) window.addEventListener(type, onActivity, { capture: true, passive: true });
  const visibility = watchPageVisibility(() => refresh());
  const menu = useUIStore.subscribe((state, prev) => {
    if (state.screen !== prev.screen || state.overlay !== prev.overlay || state.isModeLoading !== prev.isModeLoading)
      refresh();
  });
  return () => {
    for (const type of portraitActivity) window.removeEventListener(type, onActivity, true);
    visibility();
    menu();
  };
}

export function schedulePortraitWork(work: () => () => void, preview?: WelcomePreview) {
  const task: Task = { work, preview, due: Infinity };
  detach ??= watch();
  tasks.add(task);
  if (pageVisible() && portraitMenuAllowsWork(useUIStore.getState(), preview)) {
    task.due = performance.now() + PORTRAIT_QUIET_MS;
    if (idle !== undefined && isCatalogTile(preview)) clearWake();
    schedule();
  }
  return () => {
    if (!tasks.delete(task)) return;
    task.cancel?.();
    if (!tasks.size) {
      clearWake();
      detach?.();
      detach = undefined;
    } else if (!task.cancel && idle !== undefined) refresh();
  };
}
