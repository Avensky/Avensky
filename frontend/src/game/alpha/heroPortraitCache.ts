import { kitOverrides } from "../../vehicles/cosmetics/bodyKits";
import { plateOverrides } from "../../vehicles/cosmetics/plateStyle";
import { panelOverrides } from "../../vehicles/cosmetics/panelPaint";
import { FACTORY_APPEARANCE, normalizeHeroAppearance, type HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts";
import type { VehicleModelId } from "../../vehicles/tools/vehicleModelPaths";
import {isDrivingScreen, useUIStore} from "../../store/menus/uiStore";
import { DEFAULT_WINDOW_TONE, type WindowTone } from "../preview/windowTones";

function bodyOverrides(style: Required<HeroAppearance>) {
  return {
    ...kitOverrides(style),
    ...(style.hoodShell !== "factory" ? { hoodShell: style.hoodShell } : {}),
    ...(style.hoodVents !== "factory" ? { hoodVents: style.hoodVents } : {}),
  };
}
export function portraitStyleKey(model: string, appearance: HeroAppearance, tone: WindowTone = DEFAULT_WINDOW_TONE): string {
  const style=normalizeHeroAppearance(appearance);
  // The portrait uses the resolved body color. Seat requests and the skin ID
  // do not render independently, so changing either can reuse the image.
  return JSON.stringify([model, style.body.toLowerCase(), style.finish, style.metallic, tone,
    style.wrap, style.rimStyle, style.rimColor.toLowerCase(), {...(style.wheels ? {wheels:style.wheels} : {}), ...panelOverrides(style), ...plateOverrides(style), ...bodyOverrides(style)}]);
}
export function needsStyledPortrait(appearance: HeroAppearance): boolean {
  // Seat colors remain pending asset mapping in both showroom and portrait.
  const style=normalizeHeroAppearance(appearance);
  return !!style.wheels || style.body !== FACTORY_APPEARANCE.body || style.finish !== FACTORY_APPEARANCE.finish || style.metallic !== FACTORY_APPEARANCE.metallic ||
    style.wrap !== "factory" || style.rimStyle !== "factory" || style.rimColor !== "factory" || Object.keys(panelOverrides(style)).length > 0 ||
    Object.keys(plateOverrides(style)).length > 0 || Object.keys(bodyOverrides(style)).length > 0;
}
/** Bounded image/promise cache; one bake at a time, shared by roster and squad.
 * No frame loop, per-card WebGL contexts or whole-image hue filters. */
export function createPortraitCache(render: (model: VehicleModelId, appearance: HeroAppearance, tone: WindowTone, signal: AbortSignal) => Promise<string>, limit = 48) {
  type Entry = { promise: Promise<string>; controller: AbortController; users: number; retained: boolean; settled: boolean };
  const cache = new Map<string, Entry>();
  let queue = Promise.resolve();
  return (model: VehicleModelId, appearance: HeroAppearance, tone: WindowTone = DEFAULT_WINDOW_TONE, signal?: AbortSignal): Promise<string> => {
    if (signal?.aborted) return Promise.reject(signal.reason);
    const key = portraitStyleKey(model, appearance, tone);
    let entry = cache.get(key);
    if (entry) { cache.delete(key); cache.set(key, entry); }
    else {
      const style = normalizeHeroAppearance(appearance);
      const controller = new AbortController();
      const result = queue.then(() => {
        controller.signal.throwIfAborted();
        return render(model, style, tone, controller.signal);
      });
      queue = result.then(() => undefined, () => undefined);
      entry = { promise: result, controller, users: 0, retained: false, settled: false };
      const current = entry;
      cache.set(key, current);
      // Failed/cancelled jobs can be requested again, without poisoning the queue.
      void result.then(() => { current.settled = true; }, () => {
        current.settled = true;
        if (cache.get(key) === current) cache.delete(key);
      });
    }
    while (cache.size > limit) cache.delete(cache.keys().next().value!);
    // Explicit background callers retain the old shared-promise behavior.
    if (!signal) { entry.retained = true; return entry.promise; }
    const current = entry;
    current.users++;
    return new Promise((resolve, reject) => {
      let finished = false;
      const release = () => {
        if (finished) return false;
        finished = true;
        signal.removeEventListener("abort", abort);
        current.users--;
        return true;
      };
      const abort = () => {
        if (!release()) return;
        if (!current.users && !current.retained && !current.settled) {
          current.controller.abort();
          if (cache.get(key) === current) cache.delete(key);
        }
        reject(signal.reason);
      };
      signal.addEventListener("abort", abort, { once: true });
      void current.promise.then(value => { if (release()) resolve(value); }, error => { if (release()) reject(error); });
    });
  };
}
const readyPortraits = new Map<string, string>();
const listeners = new Map<string, Set<() => void>>();
/** Live squad cards can reuse a finished portrait without decoding a GLB or
 * creating another GPU context while the main scene is being simulated. */
export const peekStyledPortrait = (model: VehicleModelId, appearance: HeroAppearance, tone: WindowTone = DEFAULT_WINDOW_TONE) =>
  readyPortraits.get(portraitStyleKey(model, appearance, tone)) ?? null;
export const subscribeStyledPortrait = (key: string, listener: () => void) => {
  let subscribers=listeners.get(key);
  if(!subscribers){subscribers=new Set();listeners.set(key,subscribers);}
  subscribers.add(listener);
  return () => {
    subscribers!.delete(listener);
    if(!subscribers!.size)listeners.delete(key);
  };
};
export const getStyledPortrait = createPortraitCache(async (model, appearance, tone, signal) => {
  // A job queued in the menu may reach the front only after deployment. Do not
  // start its loader/WebGL work in a live world; rejection evicts it for retry.
  if (isDrivingScreen(useUIStore.getState().screen)) throw Error("Styled portraits are generated in menus, not during gameplay.");
  if (typeof WebGLRenderingContext === "undefined") throw Error("WebGL unavailable");
  const { bakeHeroPortrait } = await import("../preview/bakeHeroPortrait");
  signal.throwIfAborted();
  const image = await bakeHeroPortrait(model, appearance, tone, signal);
  signal.throwIfAborted();
  const key = portraitStyleKey(model, appearance, tone);
  readyPortraits.delete(key); readyPortraits.set(key, image);
  while (readyPortraits.size > 48) readyPortraits.delete(readyPortraits.keys().next().value!);
  for (const listener of listeners.get(key) ?? []) listener();
  return image;
});
