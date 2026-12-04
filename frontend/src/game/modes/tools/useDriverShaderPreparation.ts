import { useCallback, useLayoutEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import { useUIStore } from "../../../store/menus/uiStore";
import { useNetworkStore } from "../../../store/session/networkStore";
import { useGameStore } from "../../../store/presentation/gameStore";
import { useCombatStore } from "../../../combat/combatStore";
import { useHubStore } from "../../hub/hubStore";
import { useGarageParking } from "../../preview/garageParkingStore";
import { readDriverHeadView } from "../../../vehicles/drivers/driverEye";
import { createDriverShaderPreparation } from "./prepareDriverShaders";
import type { WorldEntryTarget } from "./worldEntryReadiness";

/** Shared by the loading cover and the existing garage departure blend.
 * Call only after the ordinary session/model/applied-camera gate is ready. */
export function useDriverShaderPreparation() {
  const get = useThree(state => state.get);
  const preparation = useMemo(() => createDriverShaderPreparation(), []);
  useLayoutEffect(() => () => preparation.reset(), [preparation]);
  const check = useCallback((target: WorldEntryTarget | null): "pending" | "ready" | "failed" => {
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
    try {
      return preparation.update({ renderer, scene, camera, owner: target, frame: clock.elapsedTime,
        head: enabled && target ? readDriverHeadView(target.playerId) : undefined, enabled });
    } catch (error) {
      preparation.reset();
      console.warn("Driver shader preparation failed", error);
      return "failed";
    }
  }, [get, preparation]);
  return { check, reset: preparation.reset };
}
