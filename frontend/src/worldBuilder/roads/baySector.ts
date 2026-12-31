import { generateBayRoad, type BayRoadInput } from "./bayRoadPieces.ts";
import { bayLaneProfiles } from "./bayLaneProfiles.ts";
import { terrainIndices } from "../document/terrainGrid.ts";
import type { LayoutObject } from "../document/layoutDocument.ts";

type Mesh = { positions: number[]; indices: number[] };
const empty = (): Mesh => ({ positions: [], indices: [] });

function writeMesh(mesh: Mesh, item: LayoutObject) {
  const terrain = item.terrain!;
  const offset = mesh.positions.length / 3;
  for (const p of terrain.points) {
    for (let j = 0; j < 3; j++) mesh.positions.push(item.position[j] + item.size[j] * p[j]);
  }
  for (const i of terrainIndices(terrain)) mesh.indices.push(offset + i);
}

// Encode the same indexed layers consumed by the private room worker. Keep
// road tops separate from markings so the latter can never generate contacts.
function encode(magic: "AVSURF01" | "AVMARK01", meshes: Mesh[]) {
  const bytes = new ArrayBuffer(meshes.reduce((n, m) => n + 8 + 4 * (m.indices.length + m.positions.length), 8));
  new Uint8Array(bytes, 0, 8).set(new TextEncoder().encode(magic));
  const view = new DataView(bytes);
  let at = 8;
  for (const { positions, indices } of meshes) {
    view.setUint32(at, positions.length / 3, true);
    view.setUint32(at + 4, indices.length / 3, true);
    at += 8;
    for (const v of positions) { view.setFloat32(at, v, true); at += 4; }
    for (const v of indices) { view.setUint32(at, v, true); at += 4; }
  }
  return bytes;
}

export type BaySection = BayRoadInput & {
  // The guide must already be registered in the regional metre frame.
  // Separate the two banks from the actual unsupported bridge opening.
  structure: "road" | "bank" | "span";
  source: string;
  // Optional surveyed envelope, mandatory when checking a retained surface.
  availableWidths?: number[];
};

// Check the centre and edges of every lane against the ground mesh at
// two-metre intervals. Missing earth, clipping and a filled crossing are
// different failures. This is a preflight, separate from wheel contact QA.
function validateSupport(item: LayoutObject, ground: Mesh, span: boolean) {
  const { positions: p, indices } = ground;
  const points = item.terrain!.points.map(row => row.map((v, j) => v * item.size[j] + item.position[j]));
  function sample(x: number, y: number, z: number) {
    let top = -Infinity;
    for (let j = 0; j < indices.length; j += 3) {
      const a = indices[j] * 3, b = indices[j+1] * 3, c = indices[j+2] * 3;
      const dx = x - p[a], dz = z - p[a+2];
      const ax = p[b] - p[a], az = p[b+2] - p[a+2], bx = p[c] - p[a], bz = p[c+2] - p[a+2];
      const det = ax*bz - az*bx;
      if (Math.abs(det) < 1e-9) continue;
      const u = (dx*bz - dz*bx)/det, v = (dz*ax - dx*az)/det;
      if (u >= -1e-6 && v >= -1e-6 && u+v <= 1+1e-6) {
        top = Math.max(top, p[a+1] + u*(p[b+1]-p[a+1]) + v*(p[c+1]-p[a+1]));
      }
    }
    if (top > y + .002) throw Error(item.id + " intersects terrain.");
    if (!span && y - top > .35) throw Error(item.id + " is missing ground support.");
    if (span && y - top < 1) throw Error(item.id + " has fill in the bridge opening.");
  }
  for (let i = 2; i < points.length; i += 2) {
    const a=points[i-2], b=points[i-1], c=points[i], d=points[i+1];
    const steps = Math.max(1, Math.ceil(Math.max(Math.hypot(c[0]-a[0], c[2]-a[2]), Math.hypot(d[0]-b[0], d[2]-b[2]))/2));
    for (let j = 0; j <= steps; j++) {
      const t = j/steps;
      for (const across of [0,.5,1]) {
        // Match the exact diagonal used by terrainIndices.
        const at = (k: number) => t + across <= 1
          ? (1-t-across)*a[k] + t*c[k] + across*b[k]
          : (t+across-1)*d[k] + (1-t)*b[k] + (1-across)*c[k];
        sample(at(0), at(1), at(2));
      }
    }
  }
}

// Compile an authoring sector. It still needs the server's independent
// collision build, grade and clearance checks, and a matching room receipt.
export function buildBaySector(sections: BaySection[], ground: Mesh) {
  return compileBayRoads(sections.map(section => ({section, built: generateBayRoad(section)})), ground);
}

// Editor generation may trim paint at junctions and fit the land grade.
// Validate and encode exactly those same editable ribbons, never a second
// untrimmed reconstruction of the section.
export function compileBayRoads(
  sections: {section: BaySection; built: ReturnType<typeof generateBayRoad>}[], ground: Mesh,
) {
  if (!sections.length) throw Error("Choose registered road sections.");
  const roads = empty(), white = empty(), yellow = empty(), ids = new Set<string>();
  const { positions, indices } = ground;
  if (positions.length % 3 || indices.length % 3 || !positions.every(Number.isFinite) ||
      indices.some(i => !Number.isInteger(i) || i < 0 || i >= positions.length / 3)) {
    throw Error("Invalid ground mesh.");
  }
  const inventory = sections.map(({section, built}) => {
    const { id, structure, profile, source } = section;
    if (ids.has(id) || typeof source !== "string" || !source.trim() ||
        !["road", "bank", "span"].includes(structure)) throw Error("Missing or ambiguous road ownership.");
    if (structure !== "span" && !indices.length) throw Error("Supply ground for land roads and approaches.");
    ids.add(id);
    if (section.controls !== undefined && structure !== "road") {
      throw Error("Street approaches need an at-grade road.");
    }
    const { objects, lanes, endStation } = built;
    const spec = bayLaneProfiles[profile];
    if (section.availableWidths) {
      const available = section.availableWidths;
      if (available.length !== section.guide.length) throw Error("Missing width stations.");
      for (let i = 0; i < available.length; i++) {
        const w = (spec.forward + spec.backward) * spec.laneWidth + spec.median + 2 * spec.curbMargin
          + (section.leftShoulders?.[i] ?? spec.shoulder!) + (section.rightShoulders?.[i] ?? spec.shoulder!);
        if (!Number.isFinite(available[i]) || available[i] < w - .001) {
          throw Error(id + " needs wider pavement at station " + i + ". Preserve the lanes and shoulders.");
        }
      }
    }
    // Keep editable signs and light poles in the layout inventory. Their
    // parts are never drive surfaces or terrain-grid paint triangles.
    const fixtures: LayoutObject[] = [];
    for (const item of objects) {
      if (!item.terrain) { fixtures.push(item); continue; }
      if (item.solid) validateSupport(item, ground, structure === "span");
      const target = item.solid ? roads : item.color === "#e4b638" ? yellow : white;
      writeMesh(target, item);
    }
    return { id, source, profile, structure, lanes, endStation, ...(fixtures.length ? { fixtures } : {}) };
  });
  return {
    inventory, roadTriangles: roads,
    surface: encode("AVSURF01", [ground, roads]),
    paint: encode("AVMARK01", [empty(), white, yellow]),
  };
}
