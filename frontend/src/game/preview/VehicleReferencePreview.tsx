import { useLayoutEffect, type ComponentProps } from "react";
import type { VehiclePreviewModel } from "./VehiclePreviewModel";

type ReferenceProps = Pick<ComponentProps<typeof VehiclePreviewModel>, "model" | "driver" | "allowDriver" | "onSettled" | "onDriverFit">;

/** The UI supplies a cached reference while no coherent exterior is installed
 * or loaded. Keep the actor standing and the menu usable without a full GLB. */
export function VehicleReferencePreview({ model, driver, allowDriver = true, onSettled, onDriverFit }: ReferenceProps) {
  useLayoutEffect(() => onSettled?.(model), [model, onSettled]);
  useLayoutEffect(() => {
    if (driver && allowDriver) onDriverFit({ model, position: [-1.4, .023, 0], scale: 1, yaw: Math.PI / 2 });
  }, [model, driver, allowDriver, onDriverFit]);
  return null;
}
