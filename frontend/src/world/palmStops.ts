import { palmSection } from "../worldBuilder/roads/streetSection.ts";
import west from "../../../avenlab-server/src/world/palmWest.json" with { type: "json" };
import { westSection } from "./palmWestSurface.ts";

// Practice zones follow the installed 1:1 deck. These are game stops, not
// scheduled transit or the abbreviated stop list from the editor survey.
export type Direction = -1 | 1;
export type Zone = "bus" | "loading";
export const outerLane = palmSection.edge(palmSection.lanes/2-.5);
const streets = ["9th", "11th", "13th", "16th", "18th"];

function stops(direction: Direction, zone: Zone) {
  const order = direction === 1 ? streets : [...streets].reverse();
  return order.map(name => {
    const junction = west.junctions.find(j => j.name === name)!;
    // Clear the signal, crosswalk and bicycle crossing. Keep trucks out
    // of the stopping space reserved for a bus.
    const x = junction.x + direction * (zone === "bus" ? 32 : 56);
    const [, height, centre, , , , , slope] = westSection(x);
    return { name, direction, zone, x, y: height - outerLane * slope, z: centre + direction * outerLane };
  });
}
export type PracticeStop = ReturnType<typeof stops>[number];
export const palmStops = {
  bus: { west: stops(-1, "bus"), east: stops(1, "bus") },
  loading: { west: stops(-1, "loading"), east: stops(1, "loading") },
};
