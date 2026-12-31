import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useUIStore } from "../../store/menus/uiStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useWorldStore } from "../../store/world/worldStore";
import { useNetworkStore } from "../../store/session/networkStore";
import { useSocialStore } from "../../store/social/socialStore";
import { worldEntryPresentation, worldEntrySession } from "../modes/tools/worldEntryReadiness";
import { useDriverShaderPreparation } from "../modes/tools/useDriverShaderPreparation";
import { garageDepartureAudio, useGarageParking } from "./garageParkingStore";
import { departureDaylight } from "./garageDepartureLight";
import { announceGarageOrigin } from "./garageOrigin";

/** A failed world presentation returns to the same garage with a concrete retry.
 * The server's already confirmed session and the saved career stay intact. */
function failGarageWorldReveal(message: string) {
  if (!useGarageParking.getState().committingDeparture || useUIStore.getState().screen !== "sandbox") return;
  useGarageParking.getState().completeDeparture();
  const ui = useUIStore.getState();
  if (ui.isModeLoading) ui.finishModeLoading();
  ui.setScreen("main");
  useUIStore.setState({ mainWorldError: message });
}

/** Mount outside the world Suspense boundary: a stalled world asset must not
 * prevent the deadline or session cancellation from starting. */
export function GarageWorldReadinessDeadline() {
  const target = useGarageParking(state => state.departureTarget);
  useLayoutEffect(() => {
    let matched = false;
    const check = () => {
      const state = worldEntrySession(target);
      if (state === "changed" || (matched && state === "loading"))
        failGarageWorldReveal("Your Harbor session changed. Try Enter World again.");
      if (state === "ready") matched = true;
    };
    const stopNetwork = useNetworkStore.subscribe(check), stopWorld = useWorldStore.subscribe(check), stopProfile = useSocialStore.subscribe(check);
    const timeout = setTimeout(() => {
      failGarageWorldReveal("Your vehicle or the Harbor could not finish loading. Try Enter World again.");
    }, 45000);
    check();
    return () => { clearTimeout(timeout); stopNetwork(); stopWorld(); stopProfile(); };
  }, [target]);
  return null;
}

/** Keep the held garage visible throughout a slow load. Only a painted world
 * gets a dip to black, so the player never waits for a download in darkness. */
export function GarageWorldReveal({ surface }: { surface: RefObject<HTMLDivElement | null> }) {
  const get = useThree(state => state.get);
  const shaders = useDriverShaderPreparation();
  const ready = useRef(false);
  const frame = useRef(0);
  const fade = useRef<Animation | undefined>(undefined);
  const holdGarage = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    ready.current = false;
    if (fade.current) {
      fade.current.onfinish = null;
      // Cancel the fill as well as its completion callback. The surface's
      // handoff CSS restores opacity: 0 while the retained garage stays visible.
      fade.current.cancel();
      fade.current = undefined;
    }
  }, []);
  useLayoutEffect(() => {
    ready.current = false;
    return holdGarage;
  }, [holdGarage]);

  const presentation = () => {
    const target = useGarageParking.getState().departureTarget;
    const { scene, camera, clock } = get();
    const state = worldEntryPresentation(scene, camera, clock.elapsedTime, target);
    const prepared = shaders.check(target, state);
    return prepared === "pending" ? "loading" : prepared;
  };
  useFrame(() => {
    const state = presentation();
    if (state === "failed") {
      holdGarage();
      failGarageWorldReveal("Your vehicle could not finish loading. Try Enter World again.");
      return;
    }
    if (state !== "ready") { holdGarage(); return; }
    // Keep checking during both the paint callback and the blend: Suspense may
    // hide an earlier full model after the animation has already begun.
    if (ready.current) return;
    ready.current = true;
    // Run on the next display tick, after R3F's render/composer for this one.
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      // A late room/vehicle replacement cannot reveal the previous frame.
      if (presentation() !== "ready") { holdGarage(); return; }
      const finish = () => {
        if (presentation() !== "ready") { holdGarage(); return; }
        if (useUIStore.getState().isModeLoading) useUIStore.getState().finishModeLoading();
        garageDepartureAudio()?.handoff();
        const { departureTarget, completeDeparture } = useGarageParking.getState();
        completeDeparture();
        announceGarageOrigin(departureTarget?.origin);
      };
      const reduced = usePreferencesStore.getState().reducedMotion ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduced || !surface.current?.animate) {
        finish();
        return;
      }
      // An opaque black frame separates the two cameras. Brighten the actual
      // scene gently in daylight, without a white overlay or a night flash.
      // One animation owns both halves so lost readiness cancels both.
      const sun = departureDaylight();
      const black = "brightness(0) sepia(0)";
      const sunlit = `brightness(${1 + .12 * sun}) sepia(${.1 * sun})`;
      fade.current = surface.current.animate([
        { offset: 0, opacity: 0, filter: black, easing: "ease-in-out" },
        { offset: 140 / 680, opacity: 1, filter: black },
        { offset: 200 / 680, opacity: 1, filter: black, easing: "ease-in-out" },
        { offset: 460 / 680, opacity: 1, filter: sunlit, easing: "ease-out" },
        { offset: 1, opacity: 1, filter: "none" },
      ], { duration: 680, fill: "forwards" });
      fade.current.onfinish = finish;
    });
  });
  return null;
}
