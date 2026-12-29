import type { HeroWorkshop } from "./HeroWorkshop";

let component: typeof HeroWorkshop | undefined;
let loading: Promise<{ default: typeof HeroWorkshop }> | undefined;

export const loadedGarageWorkshop = () => component;

/** Warm the station UI on approach. Meshes still load with their visible subject. */
export function loadGarageWorkshop() {
  return loading ??= import("./HeroWorkshop").then(module => {
    component = module.HeroWorkshop;
    return { default: component };
  }).catch(error => {
    loading = undefined;
    throw error;
  });
}

/** Warm just the station UI during idle time. Explicit activation still owns retry. */
export function warmGarageWorkshopWhenIdle() {
  if (typeof window === "undefined" || loading) return;
  const connection = (window.navigator as Navigator & { connection?: { saveData?: boolean } })?.connection;
  if (connection?.saveData) return;
  const warm = () => {
    if (!document.hidden) void loadGarageWorkshop().catch(() => {});
  };
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(warm, { timeout: 2000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(warm, 1200);
  return () => window.clearTimeout(id);
}
