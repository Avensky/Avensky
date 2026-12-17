import type { LayoutObject, V3 } from "./layoutDocument.ts";

export type StreetTraffic = "two-way" | "street-approach" | "one-way" | "yield" | "apron";

/** Cross sections in normalized object space. Rapier uses the same diagonal. */
export type TerrainGrid = { surface?: "grass" | "dirt" | "sand" | "mud" | "firm"; trail?: boolean; traffic?: StreetTraffic; columns: number; points: V3[] };

export function terrainIndices({ columns, points }: TerrainGrid) {
  const indices: number[] = [];
  for (let a = 0; a < points.length - columns; a++) {
    if ((a + 1) % columns === 0) continue;
    const b = a + columns;
    indices.push(a, b, a + 1, a + 1, b, b + 1);
  }
  return indices;
}

export function validateTerrain(value: unknown) {
  const grid = value as TerrainGrid;
  if (!grid || (grid.surface !== undefined && !["firm", "grass", "dirt", "sand", "mud"].includes(grid.surface)) || !Number.isInteger(grid.columns) || grid.columns < 2 || grid.columns > 64 ||
      !Array.isArray(grid.points) || grid.points.length < 2 * grid.columns ||
      grid.points.length > 4096 || grid.points.length % grid.columns ||
      grid.points.some(p => !Array.isArray(p) || p.length !== 3 ||
        p.some((v, i) => !Number.isFinite(v) || Math.abs(v - (i === 1 ? .5 : 0)) > .500001)))
    throw Error("Invalid terrain grid");
  if (grid.traffic !== undefined && (!["two-way", "street-approach", "one-way", "yield", "apron"].includes(grid.traffic) || grid.columns !== 2 || grid.surface !== "firm"))
    throw Error("A street ribbon needs two pavement edges and firm ground");
  if (grid.traffic === "street-approach" && grid.points.length !== 4)
    throw Error("A socket approach needs one mouth and one fork");
  if (grid.trail !== undefined && (typeof grid.trail !== "boolean" ||
      (grid.trail && (grid.columns !== 3 || !(grid.surface === "dirt" || grid.surface === "sand" || grid.surface === "mud")))))
    throw Error("A trail needs dirt, sand or mud with three points per section");
  const indices = terrainIndices(grid);
  for (let i = 0; i < indices.length; i += 3) {
    const a = grid.points[indices[i]], b = grid.points[indices[i+1]], c = grid.points[indices[i+2]];
    const [x,y,z] = b.map((v,j) => v - a[j]), [u,v,w] = c.map((n,j) => n - a[j]);
    if (Math.hypot(y*w-z*v, z*u-x*w, x*v-y*u) < 1e-9) throw Error("Collapsed terrain triangle");
  }
  return indices.length / 3;
}

export function terrainPatch(id: string, name: string, rows: V3[][], color: string,
    piece: "terrain-grid" | "tunnel-lining" = "terrain-grid", surface?: TerrainGrid["surface"]): LayoutObject {
  const points = rows.flat(), columns = rows[0]?.length;
  if (!columns || rows.some(row => row.length !== columns)) throw Error("Uneven terrain sections");
  const min = [0,1,2].map(i => Math.min(...points.map(p => p[i])));
  const size = min.map((v,i) => Math.max(.02, Math.max(...points.map(p => p[i])) - v)) as V3;
  const position: V3 = [min[0]+size[0]/2, min[1], min[2]+size[2]/2];
  const terrain = { ...(surface && { surface }), columns, points: points.map(p =>
    p.map((v,i) => Number(((v-position[i])/size[i]).toFixed(7))) as V3) };
  return { id, name, piece, position, size, color, terrain, parts: [], yaw: 0, solid: true, locked: false };
}

/** Outline in world coordinates for plan and mini-map. */
export function terrainOutline(item: LayoutObject): [number, number][] {
  const { columns, points } = item.terrain!;
  const a = item.yaw*Math.PI/180, c = Math.cos(a), s = Math.sin(a);
  const edge = points.filter((_,i) => i < columns || (i+1)%columns === 0);
  const back = points.filter((_,i) => i > 0 && i < points.length-1 && (i >= points.length-columns || i%columns === 0)).reverse();
  return [...edge,...back].map(([x,,z]) => [
    item.position[0]+x*item.size[0]*c+z*item.size[2]*s,
    item.position[2]-x*item.size[0]*s+z*item.size[2]*c,
  ]);
}
