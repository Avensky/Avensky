// Offline only. Run from frontend with Node 24 and the full catalog GLBs.
// A source match verifies a lead, never permission to remove an entire mesh.
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Box3, Vector3 } from "three";
import { inspectPanelAsset } from "./garage-panel-audit.mjs";
import { roadModels } from "./garage-parts.mjs";

const mm = n => Math.round(n * 1000);
const bounds = box => [...box.min, ...box.max].map(mm);

// One representative island per region. Searches stay on pinned sources.
// Tuple is mesh, triangle count. Exterior left is +X in these neutral GLBs.
const kit = kind => `tKit6_${kind}_Geo_lodA_Kit6_${kind}_Geo_lodA_Toyota_GRSupraTNR6_2020${kind === "Paint" ? "PaintTNR" : kind}_Material`;
const fits = {
  charger70: {
    left: ["Interior_Geo_lodA003_2", 1020], right: "No matching right cap found",
    front: ["Interior_Geo_lodA003_2", 2702], rear: ["Interior_Geo_lodA003_2", 1996],
  },
  skyline34: {
    left: ["Object_1373001_3", 47], right: ["Object_1373001_3", 47],
    front: "Front paint joins bodywork", rear: "Rear paint joins bodywork",
  },
  supra: {
    left: [kit("Paint"), 366], right: [kit("Paint"), 366],
    front: [kit("Paint"), 5752], rear: [kit("Coloured"), 3803],
  },
  "supra-1998": {
    left: ["door_lf_ok001_3", 615], right: ["door_rf_ok001_3", 615],
    front: ["bumper_f0001_3", 2655, "whole"], rear: ["bumper_r0001_3", 1368, "whole"],
  },
  mini: {
    left: ["BODYWORK_GEO_2", 203], right: ["BODYWORK_GEO_2", 203],
    front: "Front trim continues to wheel arch", rear: ["BODYWORK_GEO_1", 748],
  },
  timecar: {
    left: ["Mesh046_2", 48], right: ["Mesh046_2", 45],
    front: ["Mesh046_17", 236], rear: "Tail fascia shares the rear deck paint mask",
  },
};

export const auditIds = Object.keys(fits);

// Link coincident positions within a primitive across duplicated UV seams.
// Never weld exported geometry. Keep discontiguous triangle runs separate.
export function meshIslands(mesh, whole = false) {
  const { index, attributes: { position } } = mesh.geometry;
  if (!position || !index?.count || index.count % 3 || mesh.isSkinnedMesh || mesh.isInstancedMesh ||
      mesh.morphTargetInfluences?.length) throw Error("Expected a static indexed triangle mesh");
  const parent = Int32Array.from({ length: position.count }, (_, i) => i);
  function root(i) {
    if (!Number.isInteger(i) || i < 0 || i >= parent.length) throw Error("Invalid triangle index");
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  }
  const join = (a, b) => { parent[root(a)] = root(b); };
  const cells = new Map(), point = new Vector3();
  const vertex = i => mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
  for (let i = 0; i < position.count; i++) {
    const xyz = vertex(i).toArray();
    if (!xyz.every(Number.isFinite)) throw Error("Invalid vertex");
    if (whole) continue;
    const cell = xyz.map(x => Math.round(x * 10000)).join();
    if (cells.has(cell)) join(i, cells.get(cell));
    else cells.set(cell, i);
  }
  for (let i = 0; i < index.count; i += 3) {
    join(index.getX(i), index.getX(i + 1));
    join(index.getX(i), index.getX(i + 2));
  }
  const islands = new Map();
  for (let i = 0; i < index.count; i += 3) {
    const key = whole ? 0 : root(index.getX(i));
    if (!islands.has(key)) islands.set(key, { box: new Box3(), ranges: [], triangles: 0 });
    const island = islands.get(key), { box, ranges } = island;
    island.triangles++;
    if (ranges.at(-1)?.[1] === i / 3) ranges.at(-1)[1]++;
    else ranges.push([i / 3, i / 3 + 1]);
    for (let j = 0; j < 3; j++) box.expandByPoint(vertex(index.getX(i + j)));
  }
  return [...islands.values()];
}

export function selectIsland(parts, role, count) {
  const hits = parts.filter(({ box, triangles }) => {
    if (triangles !== count) return false;
    const size = box.getSize(new Vector3());
    if (role === "left" || role === "right")
      return (role === "left" ? box.min.x > .55 : box.max.x < -.55) &&
        box.min.z > 0 && box.max.z < 1 && size.x < .35 && size.z < .35 && size.y < .3;
    return (role === "front" ? box.min.z > 1 : role === "rear" && box.max.z < -1) &&
      box.min.x < -.55 && box.max.x > .55 && size.z < 1;
  });
  if (hits.length !== 1) throw Error("Missing or ambiguous island for " + role);
  return hits[0];
}

// Preliminary shape samples at the ends, shoulders and cabin. Use the low
// body band for the footprint so elevated mirror tips do not widen it.
export function sampleBody(meshes, fractions = [.04, .18, .5, .82, .96], lowMin = .2, lowMax = .5) {
  if (!fractions.length || !fractions.every(t => t > 0 && t < 1) || !(lowMin >= 0 && lowMin < lowMax))
    throw Error("Invalid body section or height band");
  const all = new Box3();
  for (const mesh of meshes) all.expandByObject(mesh, true);
  const length = all.max.z - all.min.z;
  const slices = fractions.map(t => ({
    z: all.min.z + t * length, low: new Box3(), high: -Infinity,
  }));
  const floor = all.min.y + lowMin, ceiling = all.min.y + lowMax;
  const triangle = [new Vector3(), new Vector3(), new Vector3()];
  const a = new Vector3(), b = new Vector3();
  // Intersect triangles with a vertical plane. Reading nearby vertices
  // alone misses large door panels that have no vertices near the centre.
  for (const mesh of meshes) {
    const { index, attributes: { position } } = mesh.geometry;
    const count = index?.count ?? position.count;
    for (let i = 0; i < count; i += 3) {
      for (let j = 0; j < 3; j++)
        mesh.getVertexPosition(index ? index.getX(i+j) : i+j, triangle[j]).applyMatrix4(mesh.matrixWorld);
      for (const slice of slices) {
        const { z, low } = slice;
        let hits = 0;
        for (let k = 0; k < 3; k++) {
          const u = triangle[k], v = triangle[(k+1)%3];
          if ((u.z < z) === (v.z < z)) continue;
          (hits++ ? b : a).lerpVectors(u, v, (z - u.z) / (v.z - u.z));
        }
        if (hits !== 2) continue;
        slice.high = Math.max(slice.high, a.y, b.y);
        const lower = a.y < b.y ? a : b, upper = lower === a ? b : a;
        if (lower.y > ceiling || upper.y < floor) continue;
        if (lower.y < floor) lower.lerp(upper, (floor - lower.y) / (upper.y - lower.y));
        if (upper.y > ceiling) upper.lerp(lower, (ceiling - upper.y) / (lower.y - upper.y));
        low.expandByPoint(lower).expandByPoint(upper);
      }
    }
  }
  return slices.map(({ z, low, high }) => {
    if (!(low.min.x < 0 && low.max.x > 0 && Number.isFinite(high))) throw Error("Missing body section");
    return { z: mm(z), minX: mm(low.min.x), maxX: mm(low.max.x), topY: mm(high) };
  });
}

function measure(id, scene) {
  scene.updateMatrixWorld(true);
  const meshes = [], cache = new Map(), parts = {};
  scene.traverseVisible(m => { if (m.isMesh && m.material.visible) meshes.push(m); });
  for (const [role, recipe] of Object.entries(fits[id])) {
    if (typeof recipe === "string") {
      parts[role] = { status: "unresolved", reason: recipe };
      continue;
    }
    const [name, count, whole] = recipe;
    const matches = meshes.filter(mesh => mesh.name === name);
    if (matches.length !== 1) throw Error("Missing or ambiguous mesh for " + role);
    const mesh = matches[0];
    if (!cache.has(mesh)) cache.set(mesh, meshIslands(mesh, !!whole));
    const hit = selectIsland(cache.get(mesh), role, count);
    const total = mesh.geometry.index.count / 3;
    if (Boolean(whole) !== (total === count)) throw Error("Unexpected shared surface for " + role);
    parts[role] = { status: whole ? "separate-mesh" : "needs-split", mesh: name, material: mesh.material.name,
      triangles: count, sourceTriangles: total, bounds: bounds(hit.box), ranges: hit.ranges };
  }
  return { sections: sampleBody(meshes), parts };
}

export async function auditRoadBreakaways() {
  const files = new Map(roadModels), assets = {};
  for (const id of auditIds) {
    try {
      let fit;
      const checked = await inspectPanelAsset(await readFile(files.get(id)), id,
        (_, scene) => { fit = measure(id, scene); });
      if (checked.status !== "matched" || !fit) throw Error(checked.reason ?? "Unknown source");
      assets[id] = { status: "review", sha256: checked.sha256, ...fit };
    } catch (error) {
      assets[id] = { status: "failed", reason: error.code ?? error.message };
    }
  }
  return { units: "mm", assets, failed: Object.values(assets).filter(a => a.status === "failed").length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = await auditRoadBreakaways();
  console.log(JSON.stringify(report, null, 2));
  if (report.failed) process.exitCode = 1;
}
