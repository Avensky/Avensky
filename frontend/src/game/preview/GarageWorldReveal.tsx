import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useUIStore } from "../../store/menus/uiStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useWorldStore } from "../../store/world/worldStore";
import { useNetworkStore } from "../../store/session/networkStore";
import { useSocialStore } from "../../store/social/socialStore";
import { vehiclePresentation } from "../../vehicles/VehicleReadiness";
import { garageDepartureAudio, useGarageParking } from "./garageParkingStore";
import type { GarageDepartureTarget } from "./garageDepartureTarget";

/** A failed world presentation returns to the same garage with a concrete retry.
 * The server's already confirmed session and the saved career stay intact. */
export function failGarageWorldReveal(message: string) {
  if (!useGarageParking.getState().committingDeparture || useUIStore.getState().screen !== "sandbox") return;
  useGarageParking.getState().completeDeparture();
  const ui = useUIStore.getState();
  if (ui.isModeLoading) ui.finishModeLoading();
  ui.setScreen("main");
  useUIStore.setState({ mainWorldError: message });
}

function departureSession(target: GarageDepartureTarget | null) {
  if (!target) return "loading";
  const network = useNetworkStore.getState(), profile = useSocialStore.getState().view?.profile;
  if (!network.connected || network.playerId !== target.playerId || profile?.id !== target.ownerId ||
      profile.active_character_id !== target.careerId) return "changed";
  return network.room_id === target.worldId && useWorldStore.getState().map?.map_id === target.map ? "ready" : "loading";
}

/** Mount outside the world Suspense boundary: a stalled world asset must not
 * prevent the deadline or session cancellation from starting. */
export function GarageWorldReadinessDeadline() {
  const target = useGarageParking(state => state.departureTarget);
  useLayoutEffect(() => {
    let matched = false;
    const check = () => {
      const state = departureSession(target);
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

/** Mounted inside the live world's Suspense boundary. Keep the garage visible
 * until one frame contains both the admitted map and the actual local car. */
export function GarageWorldReveal({ surface }: { surface: RefObject<HTMLDivElement | null> }) {
  const scene = useThree(state => state.scene);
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
    if (!target || departureSession(target) !== "ready") return "loading";
    return vehiclePresentation(scene, target.playerId, target.vehicle);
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
        useGarageParking.getState().completeDeparture();
      };
      const reduced = usePreferencesStore.getState().reducedMotion ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduced || !surface.current?.animate) {
        finish();
        return;
      }
      fade.current = surface.current.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 260, easing: "ease-out", fill: "forwards",
      });
      fade.current.onfinish = finish;
    });
  });
  return null;
}
