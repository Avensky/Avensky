import { useLayoutEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import type { Object3D } from "three";
import { useWrxRallyChoice } from "./useWrxRally";
import { mountRallyHardware } from "../tools/wrxRally";
import { mountRallyGraphics } from "../tools/wrxRallyGraphics";
import { mountRallyWheels } from "../tools/wrxRallyWheels";

// Steering is a sibling of the driving shell. The showroom has the same
// parts in their original hierarchy. Keep independent fits when toggling.
export function useRallyEquipment(root: Object3D, id: string, steering?: Object3D, engineView = false) {
  const { choice } = useWrxRallyChoice(id);
  const invalidate = useThree(s => s.invalidate);
  const hardware = useRef<ReturnType<typeof mountRallyHardware>>(undefined);
  // The engine inspector replaces the closed hood with its own raised lid.
  const lamps = choice.lamps && !engineView;
  const livery = choice.livery && !engineView;
  const { wheels, flaps, spoiler } = choice;
  useLayoutEffect(() => {
    if (!lamps && !flaps && !spoiler) return;
    const fit = mountRallyHardware(root, { lamps, flaps, spoiler });
    if (!fit) return;
    hardware.current = fit;
    fit.setLights(!steering);
    invalidate();
    return () => {
      hardware.current = undefined;
      fit.dispose();
      invalidate();
    };
  }, [root, steering, lamps, flaps, spoiler, invalidate]);
  useLayoutEffect(() => {
    if (!wheels) return;
    const reset = mountRallyWheels(root, steering);
    invalidate();
    return () => { reset?.(); invalidate(); };
  }, [root, steering, wheels, invalidate]);
  useLayoutEffect(() => {
    if (!livery) return;
    const reset = mountRallyGraphics(root);
    invalidate();
    return () => { reset?.(); invalidate(); };
  }, [root, livery, invalidate]);
  return hardware;
}
