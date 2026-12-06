import { parkingReasons } from "../../store/missions/parkingTow";
import type { MenuRow, MenuTab } from "../../components/menus/TabbedMenu";
import { DispatchSummary } from "./DispatchSummary";
import { dispatchDestination, inTowYard } from "../../navigation/dispatchDestination";
import { dispatchGuide, freightDetails, reverseGuide, type DispatchBoard, type DispatchCommand } from "../../store/missions/dispatchModel";
import { pollDispatch, requestDispatch, useDispatchStore } from "../../store/missions/dispatchStore";
import { useNavigationStore } from "../../store/world/navigationStore";
import { towYard } from "../../world/towYard";
import { formatAvenBits } from "./hubQuestModel";

function rowsFor(board: DispatchBoard, busy: boolean) {
  const { calls, freight, yard } = board;
  const mine = calls.find(c => c.mine);
  const details = freightDetails(board);
  const rows: MenuRow[] = [];
  function command(command: DispatchCommand, label: string, description: string, enabled: boolean, id?: string, value?: string) {
    rows.push({ id: id ? `${command}:${id}` : command, label, description, value, adjustable: false,
      danger: command === "freight_cancel" || command === "rescue_release",
      disabled: busy || !enabled, action: () => { void requestDispatch(command, id); } });
  }
  function route(position: readonly [number, number, number], label: string, id = "dispatch-gps") {
    const destination = dispatchDestination(position);
    rows.push({ id, label: `Route to ${inTowYard(position) ? "tow yard" : label}`,
      description: inTowYard(position) ? "Enter from South Avenue. Follow the marker inside the gate." : "Set as your GPS destination.",
      value: "GPS", adjustable: false, action: () => useNavigationStore.getState().setDestination(destination) });
  }

  if (yard.held) {
    command("yard_reclaim", `Reclaim vehicle · Bay ${yard.bay}`, "Walk to the release office or stand beside your vehicle.", yard.can_reclaim, undefined, "Free");
    route(towYard.entrance, "");
    return rows;
  }
  const city = board.parking_tow;
  const impound = city?.active;
  if (impound?.stage === "awaiting_bay") {
    if (impound.overflow) {
      command("yard_reclaim", "Reclaim my vehicle", "Stand beside your car at the workshop or at the yard counter.", impound.can_reclaim, undefined, "Free");
    }
    const destination = { x: impound.x, y: impound.y, z: impound.z };
    rows.push({ id: "dispatch-gps", label: impound.overflow ? "Route to workshop parking overflow" : `Locate my ${impound.vehicle.toUpperCase()}`, value: "GPS", adjustable: false,
      action: () => useNavigationStore.getState().setDestination(destination) });
    return rows;
  }
  if (impound) {
    if (impound.role === "driver") {
      command("parking_tow_deliver", `Deliver ${impound.name}’s ${impound.vehicle.toUpperCase()} to the yard`,
        "Stop with the flatbed within 6 m of the yard intake marker, west of LOAD.", impound.can_deliver, impound.id);
    }
    route([impound.x, 0, impound.z], "Harbor Tow Yard");
    if (impound.role === "driver") {
      command("parking_tow_release", "Give up city tow", "Return within 24 m of the original pickup and stop with room to unload.", true, impound.id);
    }
    return rows;
  }
  const transport = board.transport;
  const tow = transport?.active;
  if (tow) {
    const vehicle = tow.vehicle.toUpperCase();
    if (tow.stage === "loaded") {
      command("transport_release", tow.role === "owner" ? `Unload my ${vehicle}` : `Unload ${tow.other_name}’s ${vehicle}`,
        "Stop the rig with clear ground behind the flatbed.", true, tow.id);
    } else if (tow.role === "owner") {
      command("transport_decline", "Decline tow", `Keep your ${vehicle} here.`, true, tow.id);
      command("transport_accept", `Allow ${tow.other_name} to tow my ${vehicle}`,
        "Load your car onto this driver’s flatbed. You keep ownership and can request unloading.", true, tow.id);
    } else {
      command("transport_cancel", "Withdraw tow offer", `Cancel your offer to ${tow.other_name}.`, true, tow.id);
    }
    return rows;
  }
  if (transport?.eligible) {
    for (const owner of transport.candidates) {
      command("transport_offer", `Offer to tow ${owner.name}’s ${owner.vehicle.toUpperCase()}`,
        "Ask this owner to load their car onto your Sierra’s flatbed.", true, owner.id);
    }
  }
  for (const call of city?.calls ?? []) {
    const car = `${call.name}’s ${call.vehicle.toUpperCase()}`;
    command("parking_tow_claim", `City tow · ${car}`,
      `${parkingReasons[call.reason]} · Stop within 16 m with clear space for the flatbed.`,
      call.distance_m <= 16, call.id, `${Math.round(call.distance_m)} m`);
    route([call.x, call.y ?? 0, call.z], car, `parking-gps:${call.id}`);
  }
  if (board.calling) {
    command("rescue_cancel", "Cancel roadside call", "Withdraw your request and release the winch.", true);
  } else if (board.can_call) {
    command("rescue_call", "Call for a tow", "Stay stopped while a driver or patrol responds.", true);
  }
  if (mine) {
    command("rescue_assist", mine.attached ? "Winch connected" : `Winch ${mine.name}`,
      mine.attached ? "Hold the brake to anchor your truck." : "Stop 8–30 m away with a clear path. Lift off the throttle.",
      !mine.attached && mine.meters >= 8 && mine.meters <= 30, mine.id, `${Math.round(mine.meters)} m`);
    if (!mine.attached) route([mine.x, 0, mine.z], mine.name);
    command("rescue_release", "Release rescue", "Let another driver answer the call.", true, mine.id);
  }
  if (details) {
    const { job, offer } = details;
    const flatbed = offer.id === "flatbed";
    if (job.loaded) {
      // Flatbed steering is already in the tab header. Keep the row focused on the handoff.
      const guide = flatbed ? null : reverseGuide(board);
      const directions = flatbed
        ? `Back the deck ${offer.dock.reverse_m} m into the bay at ${offer.destination}. Stop the whole rig.`
        : `Reverse ${offer.dock.reverse_m} m into the marked bay at ${offer.destination}. Stop with all wheels down.`;
      command("freight_deliver", flatbed ? "Deliver flatbed" : `Unload · ${offer.title}`,
        job.can_deliver ? "Ready for handoff. Hold the brake." : guide ? `${guide.title} · ${guide.instruction}` : directions,
        job.can_deliver, job.id, formatAvenBits(offer.avb));
    } else {
      command("freight_load", flatbed ? "Hitch flatbed" : `Load · ${offer.title}`, flatbed
        ? "Back into LOAD facing the office. Stop in the center with 11 m clear behind you."
        : "Stop your Sierra inside the tow yard loading zone and lift off.", job.can_load, job.id, `${offer.kg} kg`);
    }
    if (!mine) route(job.loaded ? offer.drop : freight.pickup, offer.destination);
    if (flatbed && job.loaded) {
      command("freight_cancel", "Unhitch and cancel", "Stop the rig first. Cancelling forfeits the reward.", job.can_cancel === true, job.id);
    } else {
      command("freight_cancel", "Cancel freight", "Give up the shipment and its reward.", true, job.id);
    }
  }
  if (!mine && !board.calling) {
    for (const call of calls) {
      command("rescue_accept", `${call.friend ? "Friend · " : ""}Help ${call.name}`,
        `${call.vehicle.toUpperCase()} · ${Math.ceil(call.seconds)}s left · ${board.can_rescue ? "Accept rescue" : "Requires an available 4WD"}`,
        board.can_rescue, call.id, `${Math.round(call.meters)} m`);
    }
  }
  if (!details) {
    for (const offer of freight.offers) {
      command("freight_accept", freight.eligible ? `Accept · ${offer.title}` : `Sierra only · ${offer.title}`,
        `${offer.kg} kg to ${offer.destination} · Reverse ${offer.dock.reverse_m} m into a ${offer.dock.width} m bay`,
        freight.eligible, offer.id, formatAvenBits(offer.avb));
    }
    if (!mine) route(towYard.entrance, "");
  }
  command("yard_tow", "Send my car to the yard", "Get out of your parked car first. Walk to the yard to reclaim it.", yard.can_tow, undefined, "Free");
  return rows;
}

/** Use the existing menu rows for D-pad focus, activation and gesture ownership. */
export function useDispatchTab(): MenuTab {
  const { board, pending, message, error } = useDispatchStore();
  const guide = board && dispatchGuide(board);
  const description = pending ? "Pending confirmation…" : error ?? message ??
    (guide ? `${guide.title} · ${guide.instruction}` : board ? "Harbor Loop · Rescue calls and freight" : "Checking dispatch…");
  return {
    id: "dispatch", label: "Dispatch", description,
    rows: board ? rowsFor(board, !!pending) : error
      ? [{ id: "retry-dispatch", label: "Retry dispatch", action: () => pollDispatch(true) }] : [],
    content: board && <div className="mission-log-content"><DispatchSummary board={board} /></div>,
  };
}
