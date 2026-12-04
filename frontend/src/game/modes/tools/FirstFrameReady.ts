import { useFrame, useThree } from "@react-three/fiber";
import { useCallback, useLayoutEffect, useRef } from "react";
import { useUIStore } from "../../../store/menus/uiStore";
import { useNetworkStore } from "../../../store/session/networkStore";
import { useWorldStore } from "../../../store/world/worldStore";
import { useSocialStore } from "../../../store/social/socialStore";
import { isMatchMode } from "../../../store/alpha/alphaStore";
import { useGarageParking } from "../../preview/garageParkingStore";
import { worldEntryPresentation, worldEntrySession, type WorldEntryTarget } from "./worldEntryReadiness";
import { useDriverShaderPreparation } from "./useDriverShaderPreparation";

export function failWorldEntry(target: WorldEntryTarget | null, message: string, reloadRequired = false) {
  const ui = useUIStore.getState();
  const parking = useGarageParking.getState();
  if (ui.screen !== "sandbox" || (!ui.isModeLoading && !parking.committingDeparture)) return false;
  if (parking.committingDeparture) parking.completeDeparture();
  if (!reloadRequired && target && (isMatchMode(target.mode ?? "") || target.mode === "editor")) {
    useSocialStore.setState({ message, recoveryMessage: message });
    ui.setScreen("mode_select");
  } else {
    ui.setScreen("main");
    useUIStore.setState({ mainWorldError: message, mainWorldReloadRequired: reloadRequired });
  }
  ui.finishModeLoading();
  return true;
}

/** Outside world Suspense, so failed or stalled assets cannot suppress recovery. */
export function WorldEntryReadinessDeadline({ target }: { target: WorldEntryTarget | null }) {
  useLayoutEffect(() => {
    let matched = false;
    const check = () => {
      const state = worldEntrySession(target);
      if (state === "changed" || (matched && state === "loading"))
        failWorldEntry(target, "Your world session changed. Try entering again.");
      if (state === "ready") matched = true;
    };
    const stopNetwork = useNetworkStore.subscribe(check), stopWorld = useWorldStore.subscribe(check), stopProfile = useSocialStore.subscribe(check);
    const timeout = setTimeout(() => {
      failWorldEntry(target, "Your vehicle or character could not finish loading. Try entering again.");
    }, 45000);
    check();
    return () => { clearTimeout(timeout); stopNetwork(); stopWorld(); stopProfile(); };
  }, [target]);
  return null;
}

/** A completed local presentation must draw before its loading cover is removed.
 * Global asset counters and arbitrary delays cannot establish camera readiness. */
export function FirstFrameReady({ target }: { target: WorldEntryTarget | null }) {
  const get = useThree(state => state.get);
  const shaders = useDriverShaderPreparation();
  const frame = useRef(0);
  const cancel = useCallback(() => { cancelAnimationFrame(frame.current); frame.current = 0; }, []);
  const presentation = () => {
    const { scene, camera, clock } = get();
    const state = worldEntryPresentation(scene, camera, clock.elapsedTime, target);
    if (state !== "ready") { shaders.reset(); return state; }
    const prepared = shaders.check(target);
    return prepared === "pending" ? "loading" : prepared;
  };
  useLayoutEffect(() => cancel, [cancel, target]);
  useFrame(() => {
    const state = presentation();
    if (state === "failed") {
      cancel();
      failWorldEntry(target, "Your vehicle or character could not finish loading. Try entering again.");
      return;
    }
    if (state !== "ready") { cancel(); return; }
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      if (presentation() !== "ready") return;
      const ui = useUIStore.getState();
      if (ui.screen === "sandbox" && ui.isModeLoading) ui.finishModeLoading();
    });
  });
  return null;
}
