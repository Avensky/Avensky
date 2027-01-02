import { useLayoutEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { Object3D } from "three";
import { useWorkEquipment } from "../heroes/workEquipmentStore";
import { supportsParkedEquipment } from "../../vehicles/tools/workVehicles";
import { cargoEquipment } from "../../vehicles/tools/cargoEquipment";
import { serviceEquipment } from "../../vehicles/tools/serviceEquipment";

// Keep the moving hardware on the current garage model only. No changes to
// the asset cache, profile, vehicle masks or server-controlled world entities.
export function useEquipmentPreview(root: Object3D, id: string) {
  const invalidate = useThree(s => s.invalidate);
  const advance = useRef<((dt: number) => void) | undefined>(undefined);
  useLayoutEffect(() => {
    // A private pickup can be inspected here without becoming a work vehicle.
    if (!supportsParkedEquipment(id)) return;
    const rig = cargoEquipment(id, root) ?? serviceEquipment(id, root);
    if (!rig) return;
    let current = 0, goal = 0;
    const command = {
      id, label: rig.label, stops: rig.stops,
      move(target: number, reduced: boolean) {
        if (!rig.stops.some(stop => stop.at === target)) return;
        goal = target;
        if (reduced) rig.set(current = goal);
        invalidate();
      },
    };
    advance.current = dt => {
      if (current === goal) return;
      const amount = Math.min(.08, dt) / rig.seconds;
      current = current < goal ? Math.min(goal, current + amount) : Math.max(goal, current - amount);
      rig.set(current);
      if (goal !== current) invalidate();
    };
    useWorkEquipment.setState({command});
    return () => {
      if (useWorkEquipment.getState().command === command) useWorkEquipment.setState({command: undefined});
      advance.current = undefined;
      rig.reset();
      invalidate();
    };
  }, [root, id, invalidate]);
  useFrame((_, dt) => advance.current?.(dt));
}
