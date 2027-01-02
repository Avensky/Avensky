import type { MenuRow } from "../../components/menus/TabbedMenu";
import type { DispatchBoard } from "../../store/missions/dispatchModel";
import { requestDispatch } from "../../store/missions/dispatchStore";

/** Dispatch and the on-foot phone expose the same free release. The server
 * supplies eligibility for the specific yard bay or overflow vehicle. */
export function vehicleReclaim(board: DispatchBoard, busy: boolean): MenuRow | null {
  const { yard } = board;
  const active = board.parking_tow?.active;
  const overflow = active?.stage === "awaiting_bay" && active.role === "owner" && active.overflow ? active : null;
  if (!yard.held && !overflow) return null;
  return {
    id: "yard_reclaim", label: yard.held ? `Reclaim vehicle · Bay ${yard.bay}` : "Reclaim my vehicle",
    description: yard.held ? "Walk to the release office or stand beside your vehicle."
      : "Stand beside your car at the workshop or at the yard counter.",
    disabled: busy || !(yard.held ? yard.can_reclaim : overflow?.can_reclaim),
    value: "Free", adjustable: false, action: () => { void requestDispatch("yard_reclaim"); },
  };
}
