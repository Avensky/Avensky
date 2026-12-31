import { busCapacity, busId } from "../../net/busSnapshot.ts";
import type { PhysicsEntitySnapshot as Entity } from "../../store/session/networkStore";
import type { MotionState } from "../../store/session/networkViews";

type View = Pick<MotionState, "snapshot" | "playerId">;
export function passengerBus(state: View) {
  return state.playerId ? state.snapshot?.entities.find(e => e.vehicle_id === busId &&
    e.bus_riders?.some(([guest]) => guest === state.playerId)) : undefined;
}

export function riderView(state: View) {
  const bus = passengerBus(state);
  const seat = bus?.bus_riders?.find(([id]) => id === state.playerId);
  if (bus && seat) return { driver: bus.id, index: seat[1], standing: seat[2] };
}

export const stoppedBus = (bus: Entity) => Math.abs(bus.speed) < .5;

function canTransfer(car: Entity) {
  const [x,,z] = car.rotation;
  return !car.health?.defeated && stoppedBus(car) && 1 - 2*(x*x + z*z) >= .8 &&
    car.wheels?.some(wheel => wheel.grounded);
}

// Only an offer. The server rechecks bodies, jobs, line of sight and room
// membership on the same tick as reserving the seat.
export function nearbyBus(state: View, room: number) {
  if (!state.snapshot || state.snapshot.match_state) return;
  const { entities } = state.snapshot;
  const riding = (id: string) => entities.some(e => e.paddle_crew?.[0] === id ||
    e.bus_riders?.some(([guest]) => guest === id));
  const me = entities.find(e => e.id === state.playerId);
  if (!me || me.room_id !== room || me.bus_riders?.length || !canTransfer(me) || riding(me.id)) return;
  const [x,y,z] = me.position;
  let driver: string | undefined;
  let best = 7.5;
  for (const bus of entities) {
    if (bus.vehicle_id !== busId || bus.room_id !== room || bus.id === me.id ||
      (bus.bus_riders?.length ?? 0) >= busCapacity || !canTransfer(bus) || riding(bus.id)) continue;
    const range = Math.hypot(bus.position[0] - x, bus.position[2] - z);
    if (range >= .1 && range <= best && Math.abs(bus.position[1] - y) <= 2.5) {
      best = range;
      driver = bus.id;
    }
  }
  return driver;
}
