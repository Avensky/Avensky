import fixtures from "../../../avenlab-server/src/assets/barrio-fixtures.json" with { type: "json" };

export type FallenObject = {
  id: string;
  center: [number, number, number];
  rotation: [number, number, number, number];
  stage: "airborne" | "resting" | "claimed";
  cargo_id?: string;
};

export type StormDebris = { world_id: number; map_revision: string; pieces: FallenObject[] };

const catalog = new Map(fixtures.map(f => [f.id, f.kind]));
const vector = (a: unknown, n: number) => Array.isArray(a) && a.length === n &&
  a.every(v => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 100000);

export function validDebris(value: unknown, health: unknown): value is StormDebris {
  if (!value || typeof value !== "object" || !health || typeof health !== "object") return false;
  const view = value as StormDebris;
  if (!Number.isSafeInteger(view.world_id) || view.world_id < 0 || typeof view.map_revision !== "string" ||
      !/^[0-9a-f]{64}$/.test(view.map_revision) || !Array.isArray(view.pieces) ||
      !view.pieces.length || view.pieces.length > fixtures.length) return false;
  const seen = new Set<string>();
  for (const p of view.pieces) {
    if (!p || !catalog.has(p.id) || seen.has(p.id) || (health as Record<string, unknown>)[p.id] !== 0 ||
        !vector(p.center, 3) || !vector(p.rotation, 4) || Math.abs(Math.hypot(...p.rotation) - 1) > .002 ||
        !["airborne","resting","claimed"].includes(p.stage)) return false;
    if (catalog.get(p.id) === "mail" ? typeof p.cargo_id !== "string" || p.cargo_id.length > 200 ||
        !p.cargo_id.endsWith("/" + p.id + "/mail") : p.cargo_id !== undefined) return false;
    seen.add(p.id);
  }
  return true;
}
