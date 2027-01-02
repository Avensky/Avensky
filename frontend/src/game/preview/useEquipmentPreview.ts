import { useLayoutEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { Object3D } from "three";
import { useWorkEquipment, supportsWorkEquipment } from "../heroes/workEquipmentStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { municipalEquipment, type AerialRoadTest } from "../../vehicles/tools/municipalEquipment";
import { cargoEquipment } from "../../vehicles/tools/cargoEquipment";
import { serviceEquipment } from "../../vehicles/tools/serviceEquipment";

// Keep the moving hardware on the current garage model only. No changes to
// the asset cache, profile, vehicle masks or server-controlled world entities.
export function useEquipmentPreview(root: Object3D, id: string) {
  const invalidate = useThree(s => s.invalidate);
  const advance = useRef<((dt: number) => void) | undefined>(undefined);
  useLayoutEffect(() => {
    const local = municipalEquipment(id, root);
    // A private pickup can be inspected here without becoming a work vehicle.
    const canPreview = id === "review-silverado-centennial" || supportsWorkEquipment(id);
    const rig = local ?? (canPreview ? cargoEquipment(id, root) ?? serviceEquipment(id, root) : undefined);
    if (!rig) return;
    let current = 0, goal = 0;
    const media = local ? globalThis.matchMedia?.("(prefers-reduced-motion: reduce)") : undefined;
    const command = {
      id, label: rig.label, stops: rig.stops,
      lights: local && ((enabled: boolean, reduced: boolean) => {
        if (useWorkEquipment.getState().command !== command) return;
        local.lights(enabled, reduced || !!media?.matches);
        useWorkEquipment.setState({lit:enabled});
        invalidate();
      }),
      road: local?.road && ((test: AerialRoadTest, reduced: boolean) => {
        if (useWorkEquipment.getState().command !== command) return;
        local.road?.(test, reduced || !!media?.matches);
        invalidate();
      }),
      move(target: number, reduced: boolean) {
        if (useWorkEquipment.getState().command !== command || !rig.stops.some(stop => stop.at === target)) return;
        goal = target;
        if (local) {
          local.reduce(reduced || !!media?.matches);
          if (!rig.seconds && (reduced || media?.matches)) goal = 0;
          useWorkEquipment.setState({target:goal});
        }
        if (!rig.seconds) { current = goal; rig.set(target); }
        else if (reduced || media?.matches) rig.set(current = goal);
        invalidate();
      },
    };
    advance.current = dt => {
      if (local?.tick(dt)) invalidate();
      if (current === goal) return;
      const amount = Math.min(.08, dt) / rig.seconds;
      current = current < goal ? Math.min(goal, current + amount) : Math.max(goal, current - amount);
      rig.set(current);
      if (goal !== current) invalidate();
    };
    useWorkEquipment.setState({command, target:0, lit:false, steady:!!media?.matches});
    const preference = () => {
      if (!local || useWorkEquipment.getState().command !== command) return;
      const reduced = usePreferencesStore.getState().reducedMotion;
      useWorkEquipment.setState({steady:!!media?.matches});
      local.reduce(reduced || !!media?.matches);
      if (reduced || media?.matches) {
        if (rig.seconds) rig.set(current = goal);
        else { current = goal = 0; useWorkEquipment.setState({target:0}); }
      }
      invalidate();
    };
    media?.addEventListener?.("change", preference);
    const unsubscribe = local && usePreferencesStore.subscribe((now, old) => {
      if (now.reducedMotion !== old.reducedMotion) preference();
    });
    return () => {
      unsubscribe?.();
      media?.removeEventListener?.("change", preference);
      if (useWorkEquipment.getState().command === command) useWorkEquipment.setState({command: undefined, target:0, lit:false, steady:false});
      advance.current = undefined;
      rig.reset();
      invalidate();
    };
  }, [root, id, invalidate]);
  useFrame((_, dt) => advance.current?.(dt));
}
