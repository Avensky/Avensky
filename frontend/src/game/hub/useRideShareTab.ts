import type { MenuRow, MenuTab } from "../../components/menus/TabbedMenu";
import { rideShareSeatNames, type DispatchCommand } from "../../store/missions/dispatchModel";
import { pollDispatch, requestDispatch, trackRideShareRoute, useDispatchStore } from "../../store/missions/dispatchStore";
import { formatAvenBits } from "./hubQuestModel";

const riders = (count: number) => `${count} ${count === 1 ? "rider" : "riders"}`;

export function useRideShareTab(): MenuTab {
  const { board, pending, error, message } = useDispatchStore();
  const shift = board?.rideshare;
  const rows: MenuRow[] = [];
  const status: string[] = [];

  function command(cmd: DispatchCommand, label: string, id?: string, enabled = true, description?: string, value?: string) {
    rows.push({ id: id ? `${cmd}:${id}` : cmd, label, description, value,
      disabled: !!pending || !enabled, action: () => { void requestDispatch(cmd, id); } });
  }

  if (!shift) {
    status.push(board ? "Ride Share is unavailable in this session." : "Checking driver shifts…");
    rows.push({ id: "rideshare-refresh", label: "Check availability", action: () => pollDispatch(true) });
  } else if (shift.active) {
    const trip = shift.active;
    const collecting = trip.phase === "pickup";
    const stop = collecting ? trip.offer.pickup : trip.offer.dropoff;
    status.push(`${riders(trip.offer.party_size)} · ${formatAvenBits(trip.offer.fare)}. ${collecting ? "Pick up at" : "Drop off at"} ${stop.label}.`);
    if (trip.seats.length) status.push(`Occupied seats · ${trip.seats.map(seat => rideShareSeatNames[seat]).join(", ")}.`);
    if (trip.phase === "exiting") {
      status.push("Passengers are exiting safely. The trip is closed; the next offer appears after the group clears.");
    } else if (collecting && trip.npc && ["approaching","boarding"].includes(trip.npc.phase)) {
      const boarding = trip.npc.phase === "boarding";
      status.push(boarding
        ? `Boarding · ${trip.npc.boarded} of ${trip.offer.party_size} passengers. Stay stopped until all seats are occupied.`
        : "Passengers are walking to the car. Keep all four wheels down and the vehicle stopped.");
      rows.push({id:"rideshare-board-progress",label:"Boarding in progress",disabled:true,
        description:"Moving before the group finishes returns the passengers to their original pickup curb."});
      command("rideshare_cancel","Cancel pickup",trip.id,trip.can_cancel);
    } else if (collecting && trip.offer.live) {
      if (trip.offer.party_size > 1) status.push(`${trip.boarded} of ${trip.offer.party_size} riders aboard.`);
      const waiting = trip.offer.party_size - trip.boarded;
      status.push(trip.at_pickup ? (waiting === 1 ? "Waiting for the passenger to board. Keep the car stopped."
        : `Waiting for ${waiting} passengers to board. Keep the car stopped.`) : "Stop at pickup so passengers can board.");
      if (trip.boarded > 0 && waiting > 0) {
        command("rideshare_depart", `Depart with ${riders(trip.boarded)}`, trip.id, trip.can_depart,
          "Waiting passengers can still take a taxi. Your fare adjusts to the riders aboard.");
      }
    } else if (trip.phase !== "exiting") {
      const party = trip.offer.party_size === 1 ? "rider" : "riders";
      command(collecting ? "rideshare_pickup" : "rideshare_dropoff", `${collecting ? "Pick up" : "Drop off"} ${party}`, trip.id,
        collecting ? trip.can_pickup : trip.can_dropoff, `Stop at ${stop.label}.`);
    }
    if (trip.phase!=="exiting") {
      rows.push({ id: "rideshare-route", label: collecting ? "Route to pickup" : "Route to drop-off", description: stop.label,
        action: () => trackRideShareRoute(trip.id) });
      if (!(collecting && trip.npc && ["approaching","boarding"].includes(trip.npc.phase)))
        command("rideshare_cancel", collecting ? "Cancel pickup" : "End trip early", trip.id, trip.can_cancel,
          collecting ? undefined : "Stop safely to let the riders out. This trip earns no fare.");
    }
  } else {
    if (shift.capacity > 0) status.push(`${shift.capacity} passenger ${shift.capacity === 1 ? "seat" : "seats"}.`);
    if (shift.on_shift && shift.shift_id) {
      const offers = shift.offers.filter(offer => offer.party_size <= shift.capacity);
      status.push(!shift.eligible ? "Return to an available passenger vehicle to take more pickups."
        : offers.length ? "Choose a pickup." : "Waiting for a group that fits.");
      for (const offer of offers) {
        const label = offer.live ? (offer.party_size === 1 ? "Pick up a player" : `Pick up ${offer.party_size} players`) : `Pick up ${riders(offer.party_size)}`;
        command("rideshare_accept", label, offer.id, shift.eligible,
          `${offer.pickup.label} → ${offer.dropoff.label}`, formatAvenBits(offer.fare));
      }
      command("rideshare_end", "End shift", shift.shift_id);
    } else {
      status.push(shift.eligible ? "Take a shift to earn fares. Riders choose rear seats first when available."
        : "Take the wheel of an available passenger car in a supported world to start a shift.");
      command("rideshare_start", "Start driver shift", undefined, shift.eligible);
    }
    if (shift.receipt) status.push(`Last fare paid · ${formatAvenBits(shift.receipt.fare)}.`);
  }
  if (message) status.push(message);
  return { id: "rideshare", label: "Ride Share", description: error ?? status.join(" "), rows };
}
