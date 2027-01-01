import type { PhysicsEntitySnapshot, PhysicsSnapshot } from "../../store/session/networkStore";
import fleet from "../../../../avenlab-server/src/assets/staging-test-vehicles.json" with { type: "json" };
import pickups from "../../../../avenlab-server/src/assets/workshop-trucks.json" with { type: "json" };
import approved from "../../../../avenlab-server/src/assets/regional-work-fleet.json" with { type: "json" };
import { outerLane, palmStops, type PracticeStop } from "../../world/palmStops.ts";
import { westSection } from "../../world/palmWestSurface.ts";

export type RunDirection = "west" | "east";
const drills = {
  Bus: { units: "aboard", counts: [0, 4, 7, 5, 6, 0], action: "Boarding", result: "All passengers off" },
  Collection: { units: "bins", counts: [0, 2, 5, 7, 9, 12], action: "Collecting", result: "12 bins collected" },
  Delivery: { units: "parcels left", counts: [10, 8, 6, 4, 2, 0], action: "Unloading", result: "10 parcels delivered" },
  Courier: { units: "parts left", counts: [6, 5, 3, 2, 1, 0], action: "Unloading", result: "6 parts delivered" },
  Rescue: { units: "kits left", counts: [5, 4, 3, 2, 1, 0], action: "Restocking", result: "5 rescue kits delivered" },
  Freight: { units: "pallets left", counts: [8, 7, 5, 4, 2, 0], action: "Unloading", result: "8 pallets delivered" },
  Transport: { units: "cars aboard", counts: [0, 1, 2, 3, 2, 0], action: "Transfer", result: "3 cars delivered" },
  Utility: { units: "checks", counts: [0, 1, 2, 3, 4, 5], action: "Inspecting", result: "5 poles checked" },
};
type Role = keyof typeof drills;
const roles: Record<string, Role> = {
  "review-tacoma-single-cab": "Delivery", "review-tacoma-baja-sprint": "Courier",
  "review-strand-rescue-08": "Rescue", "review-cars3-ford-f-150-raptor": "Courier",
  "review-vito-ambulance": "Rescue", "review-shvan-92": "Rescue",
  "review-s730-2016": "Freight",
  "review-tactical-44": "Rescue",
  "review-valley-32": "Courier",
  "review-lightbody-85": "Courier",
  "review-colorado-z71": "Courier", "review-silverado-centennial": "Utility", "review-f150-raptor-crew": "Courier",
  "review-f450-platinum": "Utility", "review-cars3-2021-ram-1500-trx": "Courier",
  "stage-city-bus": "Bus", "stage-garbage-truck": "Collection", "stage-van": "Delivery",
  "stage-medium-truck": "Delivery", "stage-heavy-truck-01": "Freight",
  "stage-heavy-truck-02": "Transport", "stage-heavy-truck-03": "Utility",
};
export function practiceRole(id?: string | null) {
  return id && approved.includes(id) ? roles[id] : undefined;
}
export const practiceStops = (role: Role, direction: RunDirection) =>
  palmStops[role === "Bus" ? "bus" : "loading"][direction];

const dwell = 3;
type Vehicle = Pick<PhysicsEntitySnapshot, "position" | "rotation" | "speed" | "wheels" | "vehicle_id">;
type Clock = Pick<PhysicsSnapshot, "tick" | "tick_dt_s" | "simulation_time_s">;
const forwardX = ([x,y,z,w]: number[]) => 2 * (x*z+w*y);

export function nearStart(role: Role, car: Vehicle) {
  const direction = forwardX(car.rotation) < 0 ? "west" : "east";
  const first = practiceStops(role, direction)[0];
  const [x,,z] = car.position, ahead = first.direction*(first.x-x);
  return ahead >= -5 && ahead < 160 && Math.abs(first.z-z) < 14 ? direction : null;
}

function instruction(stop: PracticeStop, car: Vehicle, origin: number, holding = false) {
  const [x,y,z] = car.position;
  const ahead = (stop.x-x)*stop.direction;
  const distance = Math.hypot(stop.x-x, stop.z-z);
  if (ahead < -5) return "Stop missed · return to the sign";
  if (distance > 35) return `${Math.round(distance)} m · ${stop.zone === "bus" ? "Green BUS" : "Amber LOAD"} sign`;
  if (!(forwardX(car.rotation)*stop.direction > .96)) return "Face " + (stop.direction === 1 ? "east" : "west") + " on Palm";
  const [,grade,centre,,,,,slope] = westSection(x);
  const offset = (z-centre)*stop.direction;
  if (!(Math.abs(offset - outerLane) <= .65)) return offset > outerLane ? "Move left out of the bike lane" : "Use the rightmost traffic lane";
  if (ahead > 5) return `Stop in ${Math.round(ahead)} m`;
  if (!(Math.abs(y-(grade-offset*slope+origin)) < .75) || car.wheels?.length !== 4 ||
      !car.wheels.every(wheel => wheel.grounded === true &&
        Math.abs((wheel.position[2]-westSection(wheel.position[0])[2])*stop.direction-outerLane) < 1.775)) {
    return "Keep all four wheels in the lane";
  }
  // Require a stop to begin. Once stopped, let displacement distinguish
  // wheel/velocity chatter on wet slopes from a bus actually rolling away.
  return Math.abs(car.speed) <= (holding ? .45 : .25) ? null : "Brake to a full stop";
}

// A local driving drill. Passenger and freight counts illustrate the work
// cycle. Local cabin occupants never reserve a network seat or earn a fare.
export function practiceRun(vehicle: string, direction: RunDirection) {
  const role = practiceRole(vehicle);
  const fit = fleet.find(row => row.id === vehicle) ?? pickups.find(row => row.id === vehicle);
  if (!role || !fit) throw Error("Unsupported practice vehicle");
  const stops = practiceStops(role, direction);
  const { units, counts, action, result } = drills[role];
  let next = 0;
  let stop: { x:number; z:number; since:number; last:number } | undefined;
  return (car: Vehicle, snapshot: Clock) => {
    if (car.vehicle_id !== vehicle) throw Error("Practice vehicle changed");
    const seconds = snapshot.simulation_time_s ?? snapshot.tick*(snapshot.tick_dt_s ?? 1/60);
    if (next < stops.length) {
      // A slow client can skip several snapshots while drawing the street.
      // Time three seconds on the simulation clock at one physical position.
      // Neither a stale frame nor a slow roll through the zone earns a stop.
      const [x,,z] = car.position;
      if (stop && (seconds < stop.last || seconds-stop.last > 1 ||
          Math.hypot(x-stop.x,z-stop.z) > .35)) stop = undefined;
      let prompt = instruction(stops[next], car, fit.originY, !!stop);
      if (prompt || !Number.isFinite(seconds)) stop = undefined;
      else if (!stop) stop = {x,z,since:seconds,last:seconds};
      else stop.last = seconds;
      const held = stop ? seconds-stop.since : 0;
      if (held >= dwell-1e-6) {
        next++;
        stop = undefined;
        if (next < stops.length) prompt = instruction(stops[next], car, fit.originY);
      }
      if (next < stops.length) {
        const title = `${role} practice · ${stops[next].name} St · ${next+1}/${stops.length}`;
        const task = role === "Bus" && next === stops.length-1 ? "Let riders off" : action;
        const message = prompt ?? `${task} · hold ${Math.ceil(dwell-held)} s`;
        return { title, message: `${message} · ${counts[next]} ${units}`, done: false,
          passengers: role === "Bus" ? counts[next] : 0 };
      }
    }
    return { title: `${role} practice complete`, message: `5 stops · ${result}`, done: true, passengers: 0 };
  };
}
