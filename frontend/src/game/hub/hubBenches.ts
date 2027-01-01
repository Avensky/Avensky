import seats from "../../../../avenlab-server/src/world/palmBenches.json" with { type: "json" };
import { admittedSurfaces } from "../../reviews/driveFrame.ts";
import type { MapSnapshot } from "../../store/world/worldStore";
import { palmStationInstallations } from "../../world/regionalSurface.ts";
import type { HubActor, HubTarget } from "./hubStore";

const byId = new Map(seats.map(seat => [seat.id, seat]));
export function benchById(id: string) { return byId.get(id); }

type View = {
  world: number | null;
  actors: Readonly<Record<string, HubActor>>;
  selected: HubTarget | null;
  nearby: HubTarget | null;
};

/** Shared by the HUD and all input devices. Only send a seat ID. The server
 * checks support, obstacles and occupancy again before placing the walker. */
export function benchAction(view: View, player: string, map: MapSnapshot | null): string | undefined {
  const me = view.actors[player];
  if (!me) return;
  if (me.bench) return "bench:stand";
  if (!me.grounded || Math.abs(me.speed) > .4 || me.dead || me.transition || me.taxi ||
      me.greeting || me.partner || me.swimming || me.climbing || me.vaulting || me.parkour) return;
  if (map?.map_id !== "binational_practice" || map.combat_world_id !== view.world) return;
  const manifest = admittedSurfaces.get(map);
  if (!manifest || !palmStationInstallations.has(manifest)) return;

  // Clicking scenery selects a descriptive label. It must still be possible
  // to sit after clicking the bench itself or aiming past an unrelated car.
  if (view.selected && view.selected.kind !== "object") return;
  const target = view.nearby;
  if (target?.kind === "quest" || (target?.kind === "vehicle" &&
      (target.id === player ? target.reachable : target.rollover))) return;

  let nearest: string | undefined, best = Infinity;
  for (const seat of seats) {
    const dx = me.feet[0] - seat.feet[0], dz = me.feet[2] - seat.feet[2];
    const distance2 = dx * dx + dz * dz;
    if (distance2 > 1.5 ** 2 || distance2 >= best || Math.abs(me.feet[1] - seat.feet[1]) > .35 ||
        dx * Math.sin(seat.yaw) + dz * Math.cos(seat.yaw) < -.3 ||
        Object.values(view.actors).some(actor => actor.bench === seat.id)) continue;
    nearest = seat.id;
    best = distance2;
  }
  return nearest && `bench:${nearest}`;
}
