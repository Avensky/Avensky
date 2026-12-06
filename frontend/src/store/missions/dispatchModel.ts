import { parkingReasons, parkingReturnInstruction, type ParkingTow } from "./parkingTow.ts";

type Point = [number, number, number];
export type Patrol = { id: number; x: number; z: number; eta: number };
export type RescueCall = {
  id: string; name: string; vehicle: string; x: number; z: number;
  meters: number; friend: boolean; mine: boolean; seconds: number; attached: boolean;
};
type Offer = {
  id: string; title: string; destination: string; kg: number; avb: number; drop: Point;
  dock: { width: number; length: number; reverse_m: number; angle_deg: number };
};
type Dock = {
  lateral_m: number; longitudinal_m: number; angle_deg: number; reverse_m: number;
  aligned: boolean; inside: boolean;
  hitch_deg?: number; trailer_x?: number; trailer_z?: number;
};
type Freight = {
  offers: Offer[]; pickup: Point; eligible: boolean;
  active: null | {
    id: string; offer: string; loaded: boolean; can_load: boolean; can_deliver: boolean; can_cancel?: boolean;
    remaining_m: number; dock: Dock | null;
  };
  receipt: null | { id: string; offer: string; avb: number };
};
type Transport = {
  eligible: boolean;
  candidates: { id: string; name: string; vehicle: string }[];
  active: null | {
    id: string; role: "driver" | "owner"; stage: "offered" | "loaded"; other_name: string; vehicle: string;
  };
};
export const taxiStopName = { yard: "Harbor Tow Yard", overflow: "workshop overflow parking", home: "Harbor Workshop garage" } as const;
export type TaxiRide = {
  id: string; stage: "waiting" | "ready" | "riding" | "arrived"; destination: "yard" | "home";
  stop: keyof typeof taxiStopName; provider?: "city" | "player" | "seeking"; seat?: RideShareSeat | null; driver_name?: string; vehicle?: string | null; remaining_s: number; can_board: boolean; pickup: Point; dropoff: Point;
};
export const rideShareSeatNames = {
  rear_right: "rear right", rear_left: "rear left", rear_center: "rear center",
  third_row_right: "third row right", third_row_left: "third row left", front_passenger: "front passenger",
} as const;
export type RideShareSeat = keyof typeof rideShareSeatNames;
export type RideShareParty = {
  id: string; phase: "waiting" | "reserved" | "boarding" | "alighting"; positions: Point[];
  driver?: string; yaw?: number; seats?: RideShareSeat[]; doors?: Point[]; via?: Point[]; progress?: number; duration_s?: number;
};
type RideShareStop = { label: string; position: Point };
export type RideShareOffer = { id: string; party?: string; live: boolean; party_size: number; pickup: RideShareStop; dropoff: RideShareStop; fare: number };
type RideShare = {
  eligible: boolean; capacity: number; on_shift: boolean; shift_id: string | null; offers: RideShareOffer[];
  active: null | {
    id: string; offer: RideShareOffer; phase: "pickup" | "onboard"; boarded: number; seats: RideShareSeat[];
    at_pickup: boolean; can_depart: boolean; can_pickup: boolean; can_dropoff: boolean; can_cancel: boolean; boarding?: boolean;
  };
  receipt: null | { id: string; fare: number };
};
type Taxi = { available: boolean; can_enter_home: boolean; active: TaxiRide | null };

export type DispatchBoard = {
  loads: { player: string; offer: string }[]; can_call: boolean; calling: boolean;
  attaching: boolean; pulling: boolean;
  calls: RescueCall[]; can_rescue: boolean; helper: string | null; dispatch: Patrol | null;
  yard: {
    held: boolean; bay: number | null; x: number; z: number; can_reclaim: boolean;
    can_tow: boolean; abandon_in: number | null;
  };
  curbside_revision?: number;
  rideshare_parties?: RideShareParty[];
  rideshare_cars?: { player: string; seats: RideShareSeat[]; party?: string }[];
  freight: Freight; taxi?: Taxi; rideshare?: RideShare; transport?: Transport; parking_tow?: ParkingTow; message?: string;
};
export type DispatchTarget = { kind: "rescue" | "freight" | "yard" | "vehicle" | "rideshare"; label: string; position: Point };
export type PatrolMarker = { position: Point; eta: number };
export type DispatchCommand = "status" | "rescue_call" | "rescue_cancel" | "rescue_accept" | "rescue_release" | "rescue_assist"
  | "freight_accept" | "freight_load" | "freight_deliver" | "freight_cancel" | "yard_tow" | "yard_reclaim"
  | "transport_offer" | "transport_accept" | "transport_decline" | "transport_cancel" | "transport_release"
  | "taxi_request" | "taxi_board" | "taxi_cancel" | "taxi_fallback"
  | "rideshare_start" | "rideshare_end" | "rideshare_accept" | "rideshare_pickup" | "rideshare_depart" | "rideshare_dropoff" | "rideshare_cancel"
  | "parking_tow_claim" | "parking_tow_deliver" | "parking_tow_release";

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= 256;
const amount = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
const point = (v: unknown): v is Point => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

export function isPatrol(v: unknown): v is Patrol {
  return record(v) && amount(v.id) && Number.isSafeInteger(v.id) && Number.isFinite(v.x) && Number.isFinite(v.z) && amount(v.eta);
}

function isFreight(v: unknown): v is Freight {
  if (!record(v) || !point(v.pickup) || typeof v.eligible !== "boolean" || !Array.isArray(v.offers)) return false;
  const { active, receipt, offers } = v;
  return offers.every(o => record(o) && text(o.id) && text(o.title) && text(o.destination) &&
    amount(o.kg) && amount(o.avb) && point(o.drop) && record(o.dock) &&
    amount(o.dock.width) && amount(o.dock.length) && amount(o.dock.reverse_m) && amount(o.dock.angle_deg)) &&
    (active === null || (record(active) && text(active.id) && offers.some(o => o.id === active.offer) &&
      typeof active.loaded === "boolean" && typeof active.can_load === "boolean" && typeof active.can_deliver === "boolean" &&
      (active.can_cancel === undefined || typeof active.can_cancel === "boolean") &&
      amount(active.remaining_m) && (!active.loaded ? active.dock === null :
        record(active.dock) && Number.isFinite(active.dock.lateral_m) && Number.isFinite(active.dock.longitudinal_m) &&
        Number.isFinite(active.dock.angle_deg) && amount(active.dock.reverse_m) &&
        (active.offer !== "flatbed" || (typeof active.dock.hitch_deg === "number" && Math.abs(active.dock.hitch_deg) <= 180 &&
          Number.isFinite(active.dock.trailer_x) && Number.isFinite(active.dock.trailer_z))) &&
        typeof active.dock.aligned === "boolean" && typeof active.dock.inside === "boolean"))) &&
    (receipt === null || (record(receipt) && text(receipt.id) && text(receipt.offer) && amount(receipt.avb)));
}

function isTransport(v: unknown): v is Transport {
  if (!record(v) || typeof v.eligible !== "boolean" || !Array.isArray(v.candidates)) return false;
  if (!v.candidates.every(c => record(c) && text(c.id) && text(c.name) && text(c.vehicle))) return false;
  const active = v.active;
  return active === null || (record(active) && text(active.id) && text(active.other_name) && text(active.vehicle) &&
    (active.role === "owner" || active.role === "driver") && (active.stage === "offered" || active.stage === "loaded"));
}

function isParkingTow(v: unknown): v is ParkingTow {
  if (!record(v) || !Array.isArray(v.calls)) return false;
  const reason = (r: unknown) => typeof r === "string" && Object.hasOwn(parkingReasons, r);
  const vehicle = (c: Record<string, unknown>) => text(c.id) && text(c.name) && text(c.vehicle) &&
    reason(c.reason) && Number.isFinite(c.x) && Number.isFinite(c.z);
  const { active, warning } = v;
  return v.calls.every(c => record(c) && vehicle(c) && amount(c.distance_m) && (c.y === undefined || Number.isFinite(c.y))) &&
    (active === null || (record(active) && vehicle(active) && (active.role === "driver" || active.role === "owner") &&
      typeof active.can_deliver === "boolean" && (active.y === undefined || Number.isFinite(active.y)) &&
      (active.stage === undefined || (active.stage === "awaiting_bay" && active.role === "owner" && !active.can_deliver &&
        Number.isFinite(active.y) && typeof active.overflow === "boolean" && typeof active.can_reclaim === "boolean" &&
        (active.overflow || !active.can_reclaim))))) &&
    (warning === null || (record(warning) && reason(warning.reason) && amount(warning.remaining_s)));
}

function isTaxi(v: unknown): v is Taxi {
  if (!record(v) || typeof v.available !== "boolean" || typeof v.can_enter_home !== "boolean") return false;
  const ride = v.active;
  return ride === null || (record(ride) && text(ride.id) && typeof ride.can_board === "boolean" &&
    point(ride.pickup) && point(ride.dropoff) && amount(ride.remaining_s) &&
    (ride.driver_name === undefined || text(ride.driver_name)) && (ride.vehicle == null || text(ride.vehicle)) &&
    (ride.provider === undefined || ride.provider === "city" || ride.provider === "player" || ride.provider === "seeking") &&
    (ride.seat == null || typeof ride.seat === "string" && Object.hasOwn(rideShareSeatNames, ride.seat)) &&
    (ride.stage === "waiting" || ride.stage === "ready" || ride.stage === "riding" || ride.stage === "arrived") &&
    (ride.destination === "home" ? ride.stop === "home" : ride.destination === "yard" && (ride.stop === "yard" || ride.stop === "overflow")));
}

function isRideShareOffer(v: unknown): v is RideShareOffer {
  const stop = (value: unknown) => record(value) && text(value.label) && point(value.position);
  return record(v) && text(v.id) && (v.party === undefined || text(v.party)) && typeof v.live === "boolean" && amount(v.party_size) && Number.isSafeInteger(v.party_size) && v.party_size > 0 &&
    stop(v.pickup) && stop(v.dropoff) && amount(v.fare) && Number.isSafeInteger(v.fare);
}

function isSeatList(v: unknown): v is RideShareSeat[] {
  return Array.isArray(v) && v.every(seat => typeof seat === "string" && Object.hasOwn(rideShareSeatNames, seat)) &&
    new Set(v).size === v.length;
}

function isCurbParty(v: unknown): v is RideShareParty {
  if (!record(v) || !text(v.id) || !Array.isArray(v.positions) || v.positions.length < 1 ||
      v.positions.length > 6 || !v.positions.every(point) ||
      (v.yaw !== undefined && !Number.isFinite(v.yaw)) || (v.driver !== undefined && !text(v.driver))) return false;
  if (v.seats !== undefined && (!isSeatList(v.seats) || v.seats.length !== v.positions.length)) return false;
  for (const points of [v.doors, v.via]) {
    if (points !== undefined && (!Array.isArray(points) || points.length !== v.positions.length || !points.every(point))) return false;
  }
  if (v.progress !== undefined && (!amount(v.progress) || v.progress > 1)) return false;
  if (v.duration_s !== undefined && (!amount(v.duration_s) || v.duration_s === 0)) return false;
  if (v.phase === "waiting" || v.phase === "reserved") return true;
  return (v.phase === "boarding" || v.phase === "alighting") && v.seats !== undefined &&
    v.doors !== undefined && v.progress !== undefined && v.duration_s !== undefined;
}

function isRideShare(v: unknown): v is RideShare {
  if (!record(v) || typeof v.eligible !== "boolean" || typeof v.on_shift !== "boolean" ||
      !amount(v.capacity) || !Number.isSafeInteger(v.capacity) || !(v.on_shift ? text(v.shift_id) : v.shift_id === null) ||
      !Array.isArray(v.offers) || !v.offers.every(isRideShareOffer)) return false;
  const { active, receipt } = v;
  if (receipt !== null && !(record(receipt) && text(receipt.id) && amount(receipt.fare) && Number.isSafeInteger(receipt.fare))) return false;
  if (active === null) return true;
  if (!v.on_shift || !record(active) || !text(active.id) || !isRideShareOffer(active.offer) || !isSeatList(active.seats) ||
      typeof active.at_pickup !== "boolean" || typeof active.can_depart !== "boolean" || typeof active.can_pickup !== "boolean" ||
      typeof active.can_dropoff !== "boolean" || typeof active.can_cancel !== "boolean" ||
      active.boarded !== active.seats.length || active.boarded > active.offer.party_size) return false;
  if (active.boarding !== undefined && (typeof active.boarding !== "boolean" ||
      (active.boarding && (active.offer.live || active.phase !== "pickup" || active.can_pickup)))) return false;
  if (active.phase === "pickup") {
    if (active.can_dropoff) return false;
    return active.offer.live ? !active.can_pickup && (!active.can_depart || active.boarded > 0)
      : active.boarded === 0 && !active.can_depart;
  }
  return active.phase === "onboard" && !active.can_pickup && !active.can_depart && active.boarded > 0;
}

export function decodeDispatch(v: unknown): DispatchBoard | null {
  if (!record(v) || !Array.isArray(v.calls) || !record(v.yard) || !isFreight(v.freight) ||
      (v.parking_tow !== undefined && !isParkingTow(v.parking_tow)) ||
      (v.taxi !== undefined && !isTaxi(v.taxi)) ||
      (v.rideshare !== undefined && !isRideShare(v.rideshare)) ||
      (v.curbside_revision !== undefined && (!amount(v.curbside_revision) || !Number.isSafeInteger(v.curbside_revision))) ||
      (v.rideshare_parties !== undefined && !(Array.isArray(v.rideshare_parties) && v.rideshare_parties.length <= 32 &&
        v.rideshare_parties.every(isCurbParty) && new Set(v.rideshare_parties.map(p => p.id)).size === v.rideshare_parties.length)) ||
      (v.rideshare_cars !== undefined && !(Array.isArray(v.rideshare_cars) &&
        v.rideshare_cars.every(car => record(car) && text(car.player) && isSeatList(car.seats) && (car.party === undefined || text(car.party))))) ||
      (v.transport !== undefined && !isTransport(v.transport)) ||
      !(v.dispatch === null || isPatrol(v.dispatch)) || typeof v.can_rescue !== "boolean" ||
      !(v.helper === null || text(v.helper)) || !(v.message == null || text(v.message))) return null;
  const { calls, yard, loads, freight } = v;
  if (typeof v.can_call !== "boolean" || typeof v.calling !== "boolean" ||
      typeof v.attaching !== "boolean" || typeof v.pulling !== "boolean" || !Array.isArray(loads) ||
      !loads.every(l => record(l) && text(l.player) && freight.offers.some(o => o.id === l.offer))) return null;
  if (!calls.every(c => record(c) && text(c.id) && text(c.name) && text(c.vehicle) &&
      Number.isFinite(c.x) && Number.isFinite(c.z) && amount(c.meters) && amount(c.seconds) &&
      typeof c.attached === "boolean" && typeof c.mine === "boolean" && typeof c.friend === "boolean")) return null;
  if (!(typeof yard.held === "boolean" && typeof yard.can_reclaim === "boolean" && typeof yard.can_tow === "boolean" &&
      Number.isFinite(yard.x) && Number.isFinite(yard.z) && (yard.abandon_in === null || amount(yard.abandon_in)) &&
      (yard.bay === null ? !yard.held : amount(yard.bay) && Number.isSafeInteger(yard.bay) && yard.bay > 0))) return null;
  return v as DispatchBoard;
}

export function dispatchTarget(board: DispatchBoard): DispatchTarget | null {
  const { yard, freight, calls } = board;
  if (yard.held) return { kind: "yard", label: `Recovery bay ${yard.bay}`, position: [yard.x, 0, yard.z] };
  const impound = board.parking_tow?.active;
  if (impound?.stage === "awaiting_bay") return { kind: "vehicle", label: impound.overflow ? "Workshop parking overflow" : `Your ${impound.vehicle.toUpperCase()}`,
    position: [impound.x, impound.y, impound.z] };
  if (impound) return { kind: "yard", label: "City tow · Harbor Tow Yard", position: [impound.x, 0, impound.z] };
  const ride = board.rideshare?.active;
  if (ride) {
    const pickup = ride.phase === "pickup";
    const stop = pickup ? ride.offer.pickup : ride.offer.dropoff;
    return { kind: "rideshare", label: `${pickup ? "Pickup" : "Drop-off"} · ${stop.label}`, position: stop.position };
  }
  const call = calls.find(c => c.mine);
  if (call) return { kind: "rescue", label: call.name, position: [call.x, 0, call.z] };
  const job = freight.active;
  const offer = freight.offers.find(o => o.id === job?.offer);
  if (!job || !offer) return null;
  return { kind: "freight", label: job.loaded ? offer.destination : "Tow yard loading zone",
    position: job.loaded ? offer.drop : freight.pickup };
}

export function freightDetails(board: DispatchBoard) {
  const job = board.freight.active;
  const offer = board.freight.offers.find(o => o.id === job?.offer);
  return job && offer ? { job, offer } : null;
}

type Pose = { x: number | null; z: number | null; yaw: number | null };
type TrailerPose = { x: number; z: number; yaw: number; hitch_deg: number };
export type DispatchGuide = { title: string; instruction: string };

function hitchGuide(freight: Freight, truck?: Pose): DispatchGuide | null {
  if (truck?.x == null || truck.z == null) return null;
  const dx = truck.x - freight.pickup[0], dz = truck.z - freight.pickup[2];
  if (Math.hypot(dx, dz) > 22) return null;
  if (truck.yaw != null && Math.abs(truck.yaw) > 12)
    return { title: "Face the office", instruction: "Back into LOAD" };
  if (Math.abs(dx) > 2 || Math.abs(dz) > 2)
    return { title: "Center on LOAD", instruction: "Leave 11 m clear behind" };
  return freight.active?.can_load
    ? { title: "Hitch in Dispatch", instruction: "Hold still · Open Mission Log" }
    : { title: "Stop on LOAD", instruction: "Lift off · Keep rear clear" };
}

/** The HUD uses the existing map sampler for low-latency guidance. Only the
 * confirmed board can enable unloading or advance the reverse distance. */
export function reverseGuide(board: DispatchBoard, pose?: Pose, trailer?: TrailerPose | null): DispatchGuide | null {
  const details = freightDetails(board);
  if (!details || !board.freight.eligible) return null;
  const { job, offer } = details, dock = job.dock;
  const flatbed = offer.id === "flatbed";
  if (!dock) return flatbed && !job.loaded ? hitchGuide(board.freight, pose) : null;
  // Truck and trailer can be a full bay apart. When a motion snapshot is
  // missing, use the server's last deck alignment, never the cab position.
  const body = flatbed ? trailer ?? { x: dock.trailer_x, z: dock.trailer_z, yaw: dock.angle_deg } : pose;
  const dx = body?.x != null ? body.x - offer.drop[0] : dock.lateral_m;
  const dz = body?.z != null ? body.z - offer.drop[2] : dock.longitudinal_m;
  const hitch = flatbed ? Math.abs(trailer?.hitch_deg ?? dock.hitch_deg ?? 0) : 0;
  if (hitch >= 45) return { title: "Jackknife risk", instruction: `Pull forward · Hitch ${Math.round(hitch)}°` };
  if (Math.hypot(dx, dz) > 24) return null;
  const angle = Math.abs(body?.yaw ?? dock.angle_deg);
  const offset = Math.abs(dx);
  // Vehicle +X is driver left when its nose faces out of the bay (+Z).
  const correction = offset < .2 ? "Centered" : `${offset.toFixed(1)} m too far ${dx > 0 ? "left" : "right"}`;
  const progress = `${Math.min(dock.reverse_m, offer.dock.reverse_m).toFixed(1)}/${offer.dock.reverse_m} m`;
  const instruction = flatbed ? `${correction} · Hitch ${Math.round(hitch)}°` : `${correction} · ${Math.round(angle)}° off`;
  if (job.can_deliver) return { title: flatbed ? "Deliver in Dispatch" : "Unload in Dispatch", instruction: "Hold still · Open Mission Log" };
  if (angle > 90) return { title: "Face out of the bay", instruction: "Point the rear toward the bay" };
  if (hitch > 12) return { title: `Straighten hitch · ${Math.round(hitch)}°`, instruction: "Pull forward to 12° or less" };
  if (flatbed && angle > offer.dock.angle_deg)
    return { title: `Align deck · ${Math.round(angle)}° off`, instruction: `Aim within ${offer.dock.angle_deg}° of straight` };
  if (angle > offer.dock.angle_deg) return { title: "Straighten up", instruction };
  if (offset >= offer.dock.width / 2) return { title: "Line up with the bay", instruction };
  if (dz < -1 || (dz <= .5 && dock.reverse_m < offer.dock.reverse_m))
    return { title: "Pull forward to retry", instruction: flatbed ? `Back up ${offer.dock.reverse_m} m on the next pass` : `Reverse ${progress}` };
  if (flatbed && dz > 1 && dock.reverse_m >= offer.dock.reverse_m)
    return { title: `Reverse ${dz.toFixed(1)} m to center`, instruction };
  if (dz > 1 || dock.reverse_m < offer.dock.reverse_m) return { title: `Reverse ${progress}`, instruction };
  if (!dock.inside || !dock.aligned) return { title: flatbed ? "Center the deck" : "Center the truck", instruction };
  if (job.remaining_m > 0) return { title: "More travel needed", instruction: `Drive ${job.remaining_m} m more` };
  return { title: "Stop in the bay", instruction: "Lift off and hold the brake" };
}

export function dispatchGuide(board: DispatchBoard): DispatchGuide | null {
  const { yard, helper, dispatch, calls } = board;
  if (yard.held) return { title: `Recovery bay ${yard.bay}`, instruction: yard.can_reclaim
    ? "Reclaim for free in Dispatch" : board.taxi?.available ? "Take a taxi to the yard or walk to your car" : "Walk to the office or your car" };
  const tow = board.transport?.active;
  if (tow) {
    const vehicle = tow.vehicle.toUpperCase();
    if (tow.stage === "loaded") return { title: tow.role === "owner"
      ? `Your ${vehicle} is on ${tow.other_name}’s flatbed` : `Carrying ${tow.other_name}’s ${vehicle}`,
      instruction: "Stop with room to unload. Either player can release the car in Dispatch." };
    return tow.role === "owner"
      ? { title: `${tow.other_name} offered to tow your ${vehicle}`, instruction: "Open Dispatch to allow loading or decline." }
      : { title: `Tow offered to ${tow.other_name}`, instruction: "Stay stopped while the owner decides." };
  }
  const parking = board.parking_tow;
  if (parking?.active?.stage === "awaiting_bay") {
    const car = parking.active.vehicle.toUpperCase();
    return parking.active.overflow
      ? { title: `Your ${car} is at workshop overflow`, instruction: "Reclaim it for free beside the car or at the yard counter." }
      : { title: `Your ${car} is awaiting a bay`, instruction: "The marker shows your car. Dispatch will notify you when space opens." };
  }
  if (parking?.active) return parking.active.role === "owner"
    ? { title: "Your vehicle is being towed", instruction: "Reclaim it for free at the yard after delivery." }
    : { title: `City tow · ${parking.active.vehicle.toUpperCase()}`, instruction: parking.active.can_deliver
      ? "Hand over the car in Dispatch" : "Stop the flatbed at the marked yard intake." };
  if (parking?.warning) {
    const seconds = Math.ceil(parking.warning.remaining_s);
    return { title: seconds ? `City tow in ${seconds}s` : "Your vehicle is listed for towing",
      instruction: `${parkingReasons[parking.warning.reason]} · ${parkingReturnInstruction(parking.warning.reason)}` };
  }
  if (!parking && yard.abandon_in !== null) return { title: yard.abandon_in ? `Tow in ${Math.ceil(yard.abandon_in)}s` : "Waiting for an open bay",
    instruction: "Return within 60 m of your car" };
  if (board.pulling) return { title: "Winch pulling", instruction: "Release your brakes" };
  if (board.attaching) return { title: "Connecting the winch", instruction: "Stay stopped" };
  if (helper) return { title: `${helper} is responding`, instruction: "Check roadside assistance" };
  if (dispatch) return { title: `Tow truck · ${Math.ceil(dispatch.eta)}s`, instruction: "Check roadside assistance" };
  if (board.calling) return { title: "Waiting for a tow", instruction: "Stay stopped for a driver" };
  const mine = calls.find(c => c.mine);
  if (mine) return { title: `Rescue · ${mine.name}`, instruction: mine.attached
    ? "Hold the brake to anchor" : "Stop 8–30 m away to winch" };
  const ride = board.rideshare?.active;
  if (ride) {
    const pickup = ride.phase === "pickup";
    const stop = pickup ? ride.offer.pickup : ride.offer.dropoff;
    if (ride.boarding) return { title: `Boarding · ${stop.label}`, instruction: "Keep the car stopped until the group is seated." };
    return { title: `${pickup ? "Pickup" : "Drop-off"} · ${stop.label}`,
      instruction: pickup ? (ride.offer.live ? "Pull up and wait for your rider to board." : "Stop and board the group in Ride Share.")
        : "Stop and complete the trip in Ride Share." };
  }
  const details = freightDetails(board);
  if (!details) return null;
  const { job, offer } = details;
  if (offer.id === "flatbed") {
    if (!job.loaded) return { title: "Flatbed pickup", instruction: job.can_load ? "Hitch in Dispatch" : "Back into LOAD facing the office" };
    return reverseGuide(board) ?? { title: offer.destination, instruction: "Back the flatbed into the bay" };
  }
  return { title: `${offer.title} · ${offer.kg} kg`, instruction: job.loaded
    ? `Back into ${offer.destination}` : job.can_load ? "Load in Dispatch" : "Collect at the tow yard" };
}
