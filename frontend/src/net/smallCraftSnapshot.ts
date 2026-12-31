import type { PaddleStroke } from "../game/hub/kayakPaddler";
export type { PaddleStroke } from "../game/hub/kayakPaddler";
export type PaddleCrew = [actorId: string, ...stroke: PaddleStroke];
export type SailTrim = [sheet: number, trueWindDegrees: number | null];

const solo = "stage-marina-solo-wood-kayak", tandem = "stage-marina-tandem-wood-kayak";
const inRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

export function isPaddleStroke(value: unknown): value is PaddleStroke {
  return Array.isArray(value) && value.length === 3 && inRange(value[0], 0, 1)
    && inRange(value[1], -1, 1) && inRange(value[2], -1, 1);
}

export function blendStroke(a: PaddleStroke, b: PaddleStroke, t: number): PaddleStroke {
  const offset = ((b[0] - a[0] + 1.5) % 1) - .5;
  const phase = (a[0] + offset * t + 1) % 1;
  return [phase, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function blendCrew(a: PaddleCrew, b: PaddleCrew, t: number): PaddleCrew {
  if (a[0] !== b[0]) return b;
  return [b[0], ...blendStroke([a[1], a[2], a[3]], [b[1], b[2], b[3]], t)];
}

type Craft = { id?: unknown; vehicle_id?: unknown; paddle_stroke?: unknown; paddle_crew?: unknown; sail_trim?: unknown };
type Row = Record<string, unknown>;
export function validSmallCraftFields(entity: Craft, guests: Set<string>): boolean {
  const id = entity.vehicle_id, stroke = entity.paddle_stroke, crew = entity.paddle_crew, trim = entity.sail_trim;
  if (stroke !== undefined && ((id !== solo && id !== tandem) || !isPaddleStroke(stroke))) return false;
  if (crew !== undefined) {
    if (id !== tandem || !Array.isArray(crew) || typeof crew[0] !== "string" || crew[0].length > 256 ||
        !crew[0].trim() || crew[0] === entity.id || guests.has(crew[0]) || !isPaddleStroke(crew.slice(1))) return false;
    guests.add(crew[0]);
  }
  if (trim !== undefined && ((id !== "stage-marina-blue-sail-dinghy" && id !== "stage-marina-cruising-catamaran")
    || !Array.isArray(trim) || trim.length !== 2 || !inRange(trim[0], 0, 1)
    || !(trim[1] === null || inRange(trim[1], -180, 180)))) return false;
  return true;
}

export function unpackSmallCraft(timing: Row, entities: Row[]): Row {
  const { paddle_strokes, paddle_crews, sail_trims, ...rest } = timing;
  for (const [key, entries] of [["paddle_stroke", paddle_strokes], ["paddle_crew", paddle_crews], ["sail_trim", sail_trims]] as const) {
    if (entries === undefined) continue;
    if (!Array.isArray(entries) || entries.length > entities.length) throw new Error("Invalid small craft table");
    for (const entry of entries) {
      if (!Array.isArray(entry) || !Number.isSafeInteger(entry[0]) || entry[0] < 0 || entry[0] >= entities.length
        || entry.length !== (key === "paddle_crew" ? 5 : 2)) throw new Error("Invalid small craft row");
      const hull = entities[entry[0]];
      if (hull[key] !== undefined) throw new Error("Duplicate small craft field");
      hull[key] = key === "paddle_crew" ? entry.slice(1) : entry[1];
    }
  }
  const guests = new Set<string>();
  if (!entities.every(entity => validSmallCraftFields(entity, guests))) throw new Error("Invalid small craft state");
  return rest;
}
