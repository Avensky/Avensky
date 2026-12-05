import { useShallow } from "zustand/react/shallow";
import { reverseGuide } from "../../store/missions/dispatchModel";
import { useDispatchStore } from "../../store/missions/dispatchStore";
import { useMapTelemetryStore } from "../../store/telemetry/mapTelemetry";

export function useReverseGuide() {
  const board = useDispatchStore(s => s.target?.kind === "freight" && !s.board?.calling &&
    s.board?.freight.active?.loaded ? s.board : null);
  return useMapTelemetryStore(useShallow(pose => board ? reverseGuide(board, pose) : null));
}
