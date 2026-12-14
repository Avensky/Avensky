import { BufferGeometry, Float32BufferAttribute } from "three";
import type { LayoutObject } from "../worldBuilder/document/layoutDocument.ts";
import { terrainIndices } from "../worldBuilder/document/terrainGrid.ts";
import { geoBounds } from "../worldBuilder/generation/miniSanDiegoProjection.ts";

const roadBank = /^sd-.+-bank--?1-\d+$/;
export const isRegionalLand = (item: LayoutObject) => item.piece === "terrain-grid" && !!item.terrain &&
  (item.id.startsWith("sd-land-") || item.id.startsWith("binational-land-") || roadBank.test(item.id));
export const isRegionalWater = (item: LayoutObject) => (item.id.startsWith("sd-water-") || item.id.startsWith("binational-water-")) && item.piece === "coastal-water-visual";

export function regionalLandGeometry(tiles: LayoutObject[], bounds = geoBounds) {
  const geometry = new BufferGeometry();
  const xyz: number[] = [], uv: number[] = [], bank: number[] = [], indices: number[] = [];
  const vertices = new Map<string, number>();
  const { west, east, south, north } = bounds;
  for (const { id, terrain, position, size, yaw } of tiles) {
    const isBank = roadBank.test(id);
    if (!terrain) continue;
    const angle = yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
    const corners = terrain.points.map(([px, py, pz]) => {
      const x = position[0] + px * size[0] * c + pz * size[2] * s;
      const y = position[1] + py * size[1];
      const z = position[2] - px * size[0] * s + pz * size[2] * c;
      // Neighbouring tiles quantise their normalised vertices independently.
      // Weld shared edges to a millimetre for continuous lighting across tiles.
      const key = (isBank ? "bank," : "") + [x, y, z].map(v => Math.round(v * 1000)).join(",");
      let i = vertices.get(key);
      if (i === undefined) {
        i = xyz.length / 3;
        vertices.set(key, i);
        xyz.push(x, y, z);
        bank.push(isBank ? 1 : 0);
        uv.push((x - west) / (east - west), (south - z) / (south - north));
      }
      return i;
    });
    const faces = terrainIndices(terrain);
    for (let i = 0; i < faces.length; i += 3) {
      const a = corners[faces[i]], b = corners[faces[i + 1]], c = corners[faces[i + 2]];
      // A road-following section can run in either direction. Keep its physical
      // diagonal and face its land triangles toward the sky for lighting/culling.
      const x = xyz[a * 3], z = xyz[a * 3 + 2];
      const up = (xyz[b * 3 + 2] - z) * (xyz[c * 3] - x) - (xyz[b * 3] - x) * (xyz[c * 3 + 2] - z);
      if (up < 0) indices.push(a, c, b);
      else indices.push(a, b, c);
    }
  }
  geometry.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setAttribute("earthwork", new Float32BufferAttribute(bank, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

// Only continue the part of each survey edge connected directly to the western sea.
// The distant continuation is visual and never covers game roads or underground cuts.
export function oceanHorizon(water: LayoutObject[], bounds = geoBounds) {
  if (!water.length) return [];
  const { west, east, north, south } = bounds;
  const reach = 10000;
  const result = [...water];
  const append = (id: string, x0: number, x1: number, z0: number, z1: number) => {
    if (x1 <= x0 || z1 <= z0) return;
    const base = water[0];
    result.push({ ...base, id, position: [(x0 + x1) / 2, base.position[1], (z0 + z1) / 2],
      size: [x1 - x0, base.size[1], z1 - z0], yaw: 0 });
  };
  append("sd-ocean-west-horizon", west - reach, west, north - reach, south + reach);
  for (const [z, id] of [[north, "north"], [south, "south"]] as const) {
    const edge = water.filter(tile => Math.abs(tile.position[2] - z) <= tile.size[2] / 2 + 0.01)
      .map(tile => [tile.position[0] - tile.size[0] / 2, tile.position[0] + tile.size[0] / 2])
      .sort((a, b) => a[0] - b[0]);
    let shore = west;
    for (const [x0, x1] of edge) {
      if (x0 > shore + 0.01) break;
      shore = Math.max(shore, x1);
    }
    append("sd-ocean-" + id + "-horizon", west, Math.min(shore, east),
      z === north ? north - reach : south, z === north ? north : south + reach);
  }
  return result;
}
