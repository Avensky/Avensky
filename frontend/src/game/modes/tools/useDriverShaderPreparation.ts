import { useCallback, useLayoutEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import { useUIStore } from "../../../store/menus/uiStore";
import { usePreferencesStore } from "../../../store/preferences/preferencesStore";
import { useNetworkStore } from "../../../store/session/networkStore";
import { useGameStore } from "../../../store/presentation/gameStore";
import { useCombatStore } from "../../../combat/combatStore";
import { useHubStore } from "../../hub/hubStore";
import { useGarageParking } from "../../preview/garageParkingStore";
import { readDriverHeadView } from "../../../vehicles/drivers/driverEye";
import { createDriverShaderPreparation, createWeatherShaderPreparation } from "./prepareDriverShaders";
import { worldEntrySession, type WorldEntryTarget, type worldEntryPresentation } from "./worldEntryReadiness";

/** Shared by the loading cover and the existing garage departure blend.
 * Weather can use loading frames while the required model/camera are pending. */
export function useDriverShaderPreparation() {
  const get = useThree(state => state.get);
  const preparation = useMemo(() => createDriverShaderPreparation(), []);
  const optionalWeather = useMemo(() => createWeatherShaderPreparation(), []);
  const reset = useCallback(() => { preparation.reset(); optionalWeather.reset(); }, [preparation, optionalWeather]);
  useLayoutEffect(() => reset, [reset]);
  const check = useCallback((target: WorldEntryTarget | null, state: ReturnType<typeof worldEntryPresentation>) => {
    const ui = useUIStore.getState();
    const game = useGameStore.getState();
    const hub = useHubStore.getState();
    const combat = useCombatStore.getState();
    const covered = ui.screen === "sandbox" &&
      (ui.isModeLoading || useGarageParking.getState().committingDeparture);
    const walking = target && hub.world === target.worldId && Boolean(hub.actors[target.playerId]);
    const enabled = Boolean(target && covered && game.camera === "FIRST_PERSON" &&
      !game.editor && target.mode !== "editor" && !walking && !(combat.enabled && combat.scope) &&
      useNetworkStore.getState().getMe()?.driver);
    const { gl: renderer, scene, camera, clock } = get();
    const weather = target && covered && !game.editor && target.mode !== "editor" && worldEntrySession(target) === "ready"
      ? { lightning: !usePreferencesStore.getState().reducedMotion &&
          !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches }
      : undefined;
    const view = { renderer, scene, camera, owner: target, frame: clock.elapsedTime };
    try {
      const required = state === "ready"
        ? preparation.update({ ...view, head: enabled && target ? readDriverHeadView(target.playerId) : undefined, enabled })
        : state;
      if (state !== "ready") preparation.reset();
      if (weather && (required === "pending" || required === "loading"))
        optionalWeather.update({ ...view, weather }, !preparation.initializedOn(view.frame));
      else optionalWeather.reset();
      return required;
    } catch (error) {
      reset();
      console.warn("World entry shader preparation failed", error);
      return "failed";
    }
  }, [get, preparation, optionalWeather, reset]);
  return { check };
}
