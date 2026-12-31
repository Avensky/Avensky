import { createRoot } from "react-dom/client";
import { installGarageEntryInteraction } from "./garageEntryInteraction";
import { restoreGaragePreferences } from "../../theme/garagePreferences";

import { LiveGarage } from "./LiveGarageScene";
import { recoverInterruptedGarage, stagingRoadViewRequested } from "./garageBudget";
import { runtime, revealGarage, type Preview } from "./liveGarageRuntime";
export { getGarageMotion, holdGarageFrame, setGaragePreview } from "./liveGarageRuntime";

export type { GarageEntryShot } from "./liveGarageRuntime";

export function mountGarage(host: HTMLElement) {
  if (host.dataset.garageMounted !== undefined) {
    // Older releases used a module-local store. Bridge to their already-loaded
    // module during sign-in handoff without replacing its room or renderer.
    if (!runtime.owner && !runtime.legacy) {
      runtime.legacy = import(/* @vite-ignore */ host.dataset.garageMounted)
        .then(module => {
          const update = module.setGaragePreview as (next: Preview | null) => void;
          update(runtime.preview);
          return update;
        });
    }
    return;
  }
  runtime.owner = import.meta.url;
  runtime.input ??= installGarageEntryInteraction(runtime.motion, () => Boolean(runtime.preview && !runtime.preview.shot), () => runtime.preview?.shot?.actor);
  restoreGaragePreferences(document.documentElement);
  if ((window.navigator as Navigator & { standalone?: boolean }).standalone || window.matchMedia?.("(display-mode: standalone)")?.matches) {
    document.documentElement.dataset.garageStandalone = "true";
    host.style.setProperty("--garage-screen-long-edge", `${Math.max(window.screen.width, window.screen.height)}px`);
  }
  host.dataset.garageMounted = import.meta.url;
  if (typeof window.WebGL2RenderingContext === "undefined" || stagingRoadViewRequested() || recoverInterruptedGarage()) {
    host.dataset.garageUnavailable = "";
    revealGarage(host);
  } else {
    createRoot(host).render(<LiveGarage host={host} />);
  }
}
