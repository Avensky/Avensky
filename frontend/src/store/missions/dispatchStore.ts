import { useHubStore } from "../../game/hub/hubStore";
import { parkingReasons, parkingReturnInstruction } from "./parkingTow";
import { create } from "zustand";
import { requestSocial, socialConnectionGeneration } from "../../net/socialClient";
import { useUIStore } from "../menus/uiStore";
import { useNetworkStore } from "../session/networkStore";
import { useSocialStore } from "../social/socialStore";
import { useWorldStore } from "../world/worldStore";
import { useNavigationStore, type NavigationDestination } from "../world/navigationStore";
import { dispatchDestination, inTowYard } from "../../navigation/dispatchDestination";
import { useMissionRadioStore } from "./missionRadioStore";
import { taxiStopName, decodeDispatch, dispatchTarget, type DispatchBoard, type DispatchTarget, type DispatchCommand, type PatrolMarker } from "./dispatchModel";

type DispatchState = {
  board: DispatchBoard | null;
  target: DispatchTarget | null;
  patrol: PatrolMarker | null;
  pending: DispatchCommand | null;
  message: string | null;
  error: string | null;
};
const initial: DispatchState = { board: null, target: null, patrol: null, pending: null, message: null, error: null };
export const useDispatchStore = create<DispatchState>(() => initial);
export const selectDispatchTarget = (s: DispatchState) => s.target;
export const selectDispatchPatrol = (s: DispatchState) => s.patrol;

function session() {
  const net = useNetworkStore.getState(), ui = useUIStore.getState(), map = useWorldStore.getState().map;
  const profile = useSocialStore.getState().view?.profile;
  if (!net.connected || !net.playerId || net.room_id == null || !net.snapshot || net.snapshot.match_state ||
      ui.screen !== "sandbox" || ui.isModeLoading || map?.map_id !== "harbor_loop" || !map.land_tornado) return null;
  return JSON.stringify([net.room_id, net.playerId, profile?.id, profile?.active_character_id,
    map.map_revision, socialConnectionGeneration()]);
}

let bound: string | null = null;
let ticket = 0;
let lastPoll = 0;
let trackedRide: { id: string; destination: NavigationDestination } | null = null;

// A rider's destination may change during the trip. Only advance a waypoint
// the driver explicitly tracked and still owns. A manual pin can have the same coordinates.
function syncRideShareRoute(board: DispatchBoard | null, selectedTrip?: string) {
  const nav = useNavigationStore.getState();
  const trip = board?.rideshare?.active;
  if (selectedTrip) {
    if (selectedTrip !== trip?.id) return;
  } else {
    if (!trackedRide) return;
    if (nav.destination !== trackedRide.destination) { trackedRide = null; return; }
    if (trip?.id !== trackedRide.id) { trackedRide = null; nav.setDestination(null); return; }
  }
  if (!trip) return;
  const stop = trip.phase === "pickup" ? trip.offer.pickup : trip.offer.dropoff;
  const [x, y, z] = stop.position;
  const car = useNetworkStore.getState().getMe()?.position;
  const destination = car && inTowYard(car) ? { x, y, z } : dispatchDestination(stop.position);
  if (trackedRide?.id === trip.id && nav.destination === trackedRide.destination &&
      nav.destination.x === destination.x && nav.destination.y === destination.y && nav.destination.z === destination.z) return;
  trackedRide = { id: trip.id, destination };
  nav.setDestination(destination);
}

export function trackRideShareRoute(trip: string) {
  if (bound && bound === session()) syncRideShareRoute(useDispatchStore.getState().board, trip);
}

const announcedCityCalls = new Set<string>();
function announce(next: DispatchBoard, previous: DispatchBoard | null) {
  const { publish, current, dismissCurrent } = useMissionRadioStore.getState();
  const city = next.parking_tow;
  const was = previous?.parking_tow;
  const recovery = city?.active;
  const waiting = recovery?.stage === "awaiting_bay";
  const overflow = waiting && recovery.overflow;
  const cityNotice = recovery?.role === "owner" ? `city-tow:${overflow ? "overflow" : recovery.stage ?? "carrying"}:${recovery.id}` : null;
  const ride = next.taxi?.active;
  const taxiNotice = ride && (ride.stage === "ready" || ride.stage === "arrived") ? `taxi:${ride.stage}:${ride.id}` : null;
  const tow = next.transport?.active;
  const offerNotice = tow?.role === "owner" && tow.stage === "offered" ? `transport:${tow.id}` : null;
  const firstCityCall = city && !city.warning && !recovery && !next.yard.held && !tow ? city.calls[0] : undefined;
  const callNotice = firstCityCall ? `city-call:${firstCityCall.id}` : null;
  // Retire obsolete directions while keeping the confirmed radio history.
  if (current?.source === "dispatch" && (
    (current.id.startsWith("taxi:") && current.id !== taxiNotice) ||
    (current.id.startsWith("city-call:") && current.id !== callNotice) ||
    (current.id.startsWith("city-parking:") && !city?.warning) ||
    (current.id.startsWith("city-tow:") && current.id !== cityNotice) ||
    (current.id.startsWith("transport:") && current.id !== offerNotice) ||
    (current.id.startsWith("rescue:") && !next.calls.some(c => !c.mine && current.id === `rescue:${c.id}`)) ||
    (current.id.startsWith("responding:") && (!next.helper || next.pulling || next.attaching)) ||
    (current.id.startsWith("patrol:") && !next.dispatch) ||
    (current.id.startsWith("abandon:") && next.yard.abandon_in === null) ||
    (current.id.startsWith("yard:") && !next.yard.held) ||
    (current.id.startsWith("freight:") && next.freight.active)
  )) dismissCurrent(current.id);
  const call = next.calls.find(c => !c.mine && c.friend) ?? next.calls.find(c => !c.mine);
  if (next.can_rescue && call && !next.calls.some(c => c.mine)) {
    publish({ id: `rescue:${call.id}`, source: "dispatch", kind: "briefing", title: `${call.name} needs a tow`,
      message: `${call.vehicle.toUpperCase()} · Open Dispatch to answer the call.` });
  }
  if (next.helper && next.helper !== previous?.helper) {
    publish({ id: `responding:${ticket}`, source: "dispatch", kind: "update", title: `${next.helper} is on the way`,
      message: "Stay stopped. Check Tires & roadside assistance for the winch." });
  } else if (next.dispatch && !previous?.dispatch) {
    publish({ id: `patrol:${ticket}`, source: "dispatch", kind: "update", title: "Tow truck dispatched",
      message: `Estimated arrival in ${Math.ceil(next.dispatch.eta)}s. Stay with your vehicle.` });
  }
  if (city?.warning && (city.warning.reason !== was?.warning?.reason ||
      (city.warning.remaining_s === 0 && was?.warning?.remaining_s !== 0))) {
    const seconds = Math.ceil(city.warning.remaining_s);
    publish({ id: `city-parking:${ticket}`, source: "dispatch", kind: "update",
      title: seconds ? `City tow in ${seconds}s` : "Your car is listed for towing",
      message: `${parkingReasons[city.warning.reason]}. ${parkingReturnInstruction(city.warning.reason)}` });
  }
  if (cityNotice && recovery) {
    const update = overflow ? { title: "Your car is at workshop overflow", message: "Reclaim it beside the car or at the yard counter." } :
      waiting ? { title: "Waiting for a recovery bay", message: `Locate your ${recovery.vehicle.toUpperCase()} in Dispatch until space opens.` } :
        { title: "Your vehicle is on a city tow", message: "Reclaim it for free from Harbor Tow Yard after delivery." };
    publish({ id: cityNotice, source: "dispatch", kind: "update", ...update });
  }
  if (!city && next.yard.abandon_in !== null && previous?.yard.abandon_in == null) {
    publish({ id: `abandon:${ticket}`, source: "dispatch", kind: "update", title: "Your parked car may be towed",
      message: "Return within 60 m to keep it here, or reclaim it for free at Harbor Tow Yard." });
  }
  if (next.yard.held && !previous?.yard.held) {
    publish({ id: `yard:${ticket}`, source: "dispatch", kind: "update", title: `Tow yard · Bay ${next.yard.bay}`,
      message: "Call a taxi to the yard from your phone or follow the marker. Reclaim is free." });
  }
  if (offerNotice && tow) {
    publish({ id: offerNotice, source: "dispatch", kind: "briefing", title: `${tow.other_name} offered a tow`,
      message: `Open Dispatch to allow loading your ${tow.vehicle.toUpperCase()} or decline.` });
  }
  if (ride && taxiNotice && (ride.stage !== previous?.taxi?.active?.stage || ride.id !== previous?.taxi?.active?.id)) {
    publish({ id: taxiNotice, source: "dispatch", kind: "update",
      title: ride.stage === "ready" ? "Your taxi has arrived" : `Arrived at ${taxiStopName[ride.stop]}`,
      message: ride.stage === "ready" ? (ride.provider === "player" ? "Open Taxi on your phone and choose Board ride." : "Open Taxi on your phone and choose Board taxi.")
        : ride.stop === "home" ? "Open Taxi and choose Enter home garage." : "Check Dispatch for your vehicle’s release status." });
  }
  const fare = next.rideshare?.receipt;
  if (previous && fare && fare.id !== previous.rideshare?.receipt?.id) {
    publish({ id: `rideshare:${fare.id}`, source: "dispatch", kind: "complete", title: "Ride complete",
      message: `Fare received · ${fare.fare.toLocaleString()} AVB` });
  }
  const receipt = next.freight.receipt;
  if (previous && receipt && receipt.id !== previous.freight.receipt?.id) {
    publish({ id: `freight:${receipt.id}`, source: "dispatch", kind: "complete", title: "Freight delivered",
      message: `Payment received · ${receipt.avb.toLocaleString()} AVB` });
  }
  // Dispatch sorts calls by hazard priority and distance. Let any current
  // owner or mission bulletin finish before announcing a roadside job.
  if (firstCityCall && callNotice && !announcedCityCalls.has(firstCityCall.id) && !useMissionRadioStore.getState().current) {
    announcedCityCalls.add(firstCityCall.id);
    publish({ id: callNotice, source: "dispatch", kind: "briefing",
      title: `City tow · ${parkingReasons[firstCityCall.reason]}`,
      message: `${firstCityCall.vehicle.toUpperCase()} pickup. Open Mission Log, then Dispatch, for the route.` });
  }
}

/** An explicit action supersedes an in-flight read. A read never supersedes an action. */
export async function requestDispatch(command: DispatchCommand, id?: string) {
  const state = useDispatchStore.getState();
  if (!bound || session() !== bound || state.pending || (command === "status" && reading)) return;
  const current = ++ticket;
  reading = command === "status";
  lastPoll = Date.now();
  if (!reading) useDispatchStore.setState({ pending: command, message: null, error: null });
  try {
    const result = await requestSocial("dispatch", { world: useNetworkStore.getState().room_id, command, ...(id ? { id } : {}) });
    if (ticket !== current || session() !== bound) return;
    const board = decodeDispatch(result);
    if (!board) throw new Error("Dispatch returned an invalid update.");
    const d = board.dispatch;
    useDispatchStore.setState({
      board, target: dispatchTarget(board), patrol: d && { position: [d.x, 0, d.z], eta: d.eta },
      error: null, message: board.message ?? null,
    });
    syncRideShareRoute(board);
    announce(board, state.board);
  } catch (e) {
    if (ticket !== current || session() !== bound) return;
    const message = e instanceof Error ? e.message : "Dispatch is unavailable.";
    if (reading) useDispatchStore.setState({ ...initial, error: message });
    else useDispatchStore.setState({ message });
  } finally {
    if (ticket === current) {
      reading = false;
      if (state.pending !== useDispatchStore.getState().pending) useDispatchStore.setState({ pending: null });
    }
  }
}

let reading = false;
export function resetDispatch() {
  syncRideShareRoute(null);
  ++ticket;
  announcedCityCalls.clear();
  reading = false;
  bound = null;
  useDispatchStore.setState(initial);
  useMissionRadioStore.getState().clearSource("dispatch");
}

export function pollDispatch(force = false) {
  const key = session();
  if (key !== bound) {
    resetDispatch();
    if (!key) return;
    bound = key;
    force = true;
  }
  if (!key || document.hidden) return;
  const { board, target } = useDispatchStore.getState();
  const overlay = useUIStore.getState().overlay;
  const monitoring = overlay === "missions" || overlay === "phone" || target || board?.helper ||
    (board?.taxi?.active && board.taxi.active.stage !== "arrived") || board?.parking_tow?.active || board?.parking_tow?.warning || board?.transport?.active || board?.calling || board?.yard.abandon_in != null;
  const dock = board?.freight.active?.dock;
  const maneuvering = dock && Math.hypot(dock.lateral_m, dock.longitudinal_m) < 45;
  const hub = useHubStore.getState();
  const hasCurbUpdates = hub.world === useNetworkStore.getState().room_id && hub.curbsideRevision > 0;
  const curbChanged = board != null && hasCurbUpdates && hub.curbsideRevision > (board.curbside_revision ?? 0);
  // Some Free Drive rooms don't run the walking hub. Their observers still
  // need a snapshot during a four-second walk, even with their phones closed.
  const pollingCurbs = !hasCurbUpdates && (board?.curbside_revision ?? 0) > 0;
  const interval = curbChanged ? 250 : maneuvering ? 800 : monitoring || pollingCurbs ? 1800 : 7800;
  if (force || Date.now() - lastPoll >= interval) void requestDispatch("status");
}
