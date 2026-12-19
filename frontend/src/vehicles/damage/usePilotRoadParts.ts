import { useLayoutEffect, useMemo } from "react";
import { useUIStore } from "../../store/menus/uiStore";
import { pilotRoadParts } from "./pilotRoadParts";
import type { RoadPilot } from "./roadPartFits";

/** Previews may be a different model from the player's last physics sample. */
export function usePilotRoadParts(model: RoadPilot | undefined, entityId: string | undefined, preview: boolean) {
  const selecting = useUIStore(state => state.overlay === "vehicle_select");
  const parts = useMemo(() => model ? pilotRoadParts(model) : undefined, [model]);
  useLayoutEffect(() => parts?.reset, [parts, entityId, preview, selecting]);
  return preview || selecting ? undefined : parts;
}
