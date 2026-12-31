import { towYard } from "../world/towYard.ts";

// The public road ends at the gate. Routing to a loading bay directly can
// snap the driver to the wrong stretch of road on the other side of a fence.
export function inTowYard(position: readonly [number, number, number]) {
  return Math.abs(position[0] - towYard.center[0]) <= towYard.size[0] / 2 &&
    Math.abs(position[2] - towYard.center[2]) <= towYard.size[1] / 2 &&
    Math.abs(position[1] - towYard.center[1]) < 4;
}

export function dispatchDestination(position: readonly [number, number, number]) {
  const [x, y, z] = inTowYard(position) ? towYard.entrance : position;
  return { x, y, z };
}

/** On foot the compact map is stowed. Use the walker's heading, never the
 * parked vehicle's pose, for a direct bearing to the gate and then the car. */
export function yardBearing(feet: [number, number, number], yaw: number, bay: readonly [number, number, number]) {
  const inside = inTowYard(feet) && feet[2] <= towYard.entrance[2] - 1;
  const [x, , z] = inside ? bay : towYard.entrance;
  const dx = x - feet[0], dz = z - feet[2];
  const bearing = Math.atan2(dx, dz) - yaw;
  const angle = Math.atan2(Math.sin(bearing), Math.cos(bearing));
  const direction = Math.abs(angle) < .24 ? "ahead" : Math.abs(angle) > 2.8 ? "behind" : angle > 0 ? "left" : "right";
  const meters = Math.round(Math.hypot(dx, dz));
  if (!inside && meters < 3) return "Walk through the gate";
  return `${inside ? "Car" : "Gate"} · ${meters} m ${direction}`;
}
