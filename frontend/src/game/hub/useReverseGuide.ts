import { useShallow } from "zustand/react/shallow";
import { reverseGuide } from "../../store/missions/dispatchModel";
import { useDispatchStore } from "../../store/missions/dispatchStore";
import { useMapTelemetryStore } from "../../store/telemetry/mapTelemetry";
import { localTrailerPose } from "../../world/trailerPose";

export function useReverseGuide() {
  const board = useDispatchStore(s => s.target?.kind === "freight" && !s.board?.calling &&
    (s.board?.freight.active?.loaded || s.board?.freight.active?.offer === "flatbed") ? s.board : null);
  const job = board?.freight.active;
  return useMapTelemetryStore(useShallow(pose => board
    ? reverseGuide(board, pose, job?.loaded && job.offer === "flatbed" ? localTrailerPose() : null)
    : null));
}
