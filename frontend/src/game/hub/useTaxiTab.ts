import type { MenuRow, MenuTab } from "../../components/menus/TabbedMenu";
import { useUIStore } from "../../store/menus/uiStore";
import { type DispatchCommand, type TaxiRide, taxiStopName } from "../../store/missions/dispatchModel";
import { pollDispatch, requestDispatch, useDispatchStore } from "../../store/missions/dispatchStore";
import { useNavigationStore } from "../../store/world/navigationStore";

function rideStatus(ride: TaxiRide): string {
  const stop = taxiStopName[ride.stop];
  const seconds = Math.ceil(ride.remaining_s);
  switch (ride.stage) {
    case "waiting": return `Pickup in ${seconds}s. Wait where you called. Destination · ${stop}.`;
    case "ready": return ride.can_board
      ? `Your taxi to ${stop} is here. Board within ${seconds}s.`
      : `Your taxi is waiting for ${seconds}s. Return to your pickup point to board.`;
    case "riding": return seconds ? `Riding to ${stop} · ${seconds}s to arrival.`
      : "Waiting for a clear drop-off. You can end the ride to return to pickup.";
    case "arrived": return `Arrived at ${stop}.`;
  }
}

export function useTaxiTab(): MenuTab {
  const { board, pending, message, error } = useDispatchStore();
  const taxi = board?.taxi;
  const ride = taxi?.active;
  const rows: MenuRow[] = [];
  function command(cmd: DispatchCommand, label: string, id?: string, enabled = true, description?: string) {
    rows.push({ id: id ? `${cmd}:${id}` : cmd, label, description, adjustable: false, disabled: !!pending || !enabled,
      action: () => { void requestDispatch(cmd, id); } });
  }

  if (ride?.stage === "ready") {
    command("taxi_board", "Board taxi", ride.id, ride.can_board);
    if (!ride.can_board) {
      const [x, y, z] = ride.pickup;
      rows.push({ id: "taxi-pickup-route", label: "Route to pickup", action: () => useNavigationStore.getState().setDestination({ x, y, z }) });
    }
  }
  if (ride?.stage === "waiting" || ride?.stage === "ready") {
    command("taxi_cancel", "Cancel pickup", ride.id);
  } else if (ride?.stage === "riding") {
    if (ride.remaining_s === 0) command("taxi_cancel", "End ride", ride.id);
  } else if (taxi && board) {
    if (taxi.can_enter_home) {
      rows.push({ id: "taxi-enter-home", label: "Enter home garage", disabled: !!pending,
        action: () => useUIStore.getState().setScreen("taxi_home") });
    }
    const custody = board.parking_tow?.active;
    const overflow = custody?.role === "owner" && custody.stage === "awaiting_bay" && custody.overflow;
    if (board.yard.held || overflow) {
      command("yard_reclaim", board.yard.held ? `Reclaim vehicle · Bay ${board.yard.bay}` : "Reclaim my vehicle", undefined,
        board.yard.can_reclaim || !!(overflow && custody.can_reclaim), "Free release at the counter or beside your vehicle.");
    }
    command("taxi_request", overflow ? "Taxi to workshop overflow" : "Taxi to tow yard", "yard", taxi.available,
      overflow ? "Ride to the parking area where your car is being held." : "Ride to the Harbor Tow Yard release counter.");
    command("taxi_request", "Taxi home", "home", taxi.available, "Ride to your home garage entrance at Harbor Workshop.");
  } else {
    rows.push({ id: "taxi-refresh", label: "Check taxi service", action: () => pollDispatch(true) });
  }
  const status = ride ? rideStatus(ride) : taxi?.available ? "Choose a destination. Rides are free."
    : taxi ? "Stand on clear ground to call a taxi." : "Checking taxi service…";
  return { id: "taxi", label: "Taxi", description: error ?? (message ? `${status} ${message}` : status), rows };
}
