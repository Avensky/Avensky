import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { classifyTerrainSourceScope } from "./terrain-residency-source-scope.mjs";

const EPSILON_M = 0.01;
const SAMPLE_TOLERANCE_M = 0.25;
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const finite = value => typeof value === "number" && Number.isFinite(value);
const fail = message => { throw Error(message); };
const rangeOverlap = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);
const close = (a, b, tolerance = EPSILON_M) => Math.abs(a - b) <= tolerance;

function transformPoint(object, point) {
  const [px, py, pz] = point;
  const angle = (object.yaw ?? 0) * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  return [
    object.position[0] + px * object.size[0] * c + pz * object.size[2] * s,
    object.position[1] + py * object.size[1],
    object.position[2] - px * object.size[0] * s + pz * object.size[2] * c,
  ];
}

function terrainRecord(object) {
  if (object?.piece !== "terrain-grid" || !object.terrain) return null;
  const points = object.terrain.points;
  const columns = object.terrain.columns;
  if (!Array.isArray(points) || !Number.isInteger(columns) || columns < 2 ||
      points.length < columns * 2 || points.length % columns !== 0) {
    fail("Invalid terrain grid: " + (object?.id ?? "<unnamed>"));
  }
  const world = points.map(point => {
    if (!Array.isArray(point) || point.length !== 3 || !point.every(finite)) {
      fail("Invalid terrain point: " + object.id);
    }
    return transformPoint(object, point);
  });
  const xs = world.map(point => point[0]), ys = world.map(point => point[1]), zs = world.map(point => point[2]);
  return {
    id: object.id,
    solid: object.solid !== false,
    world,
    bounds: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)],
    columns,
    rows: points.length / columns,
    faces: 2 * (columns - 1) * (points.length / columns - 1),
    levels: object.level ?? object.terrain.level ?? null,
  };
}

function edgeSamples(record, side, overlap0, overlap1) {
  const [minX, minZ, maxX, maxZ] = record.bounds;
  const boundary = side === "minX" ? minX : side === "maxX" ? maxX : side === "minZ" ? minZ : maxZ;
  const axis = side.endsWith("X") ? 0 : 2;
  const boundaryAxis = side.endsWith("X") ? 2 : 0;
  return record.world.filter(point => close(point[axis], boundary)).filter(point => {
    const tangent = point[boundaryAxis];
    return tangent >= overlap0 - SAMPLE_TOLERANCE_M && tangent <= overlap1 + SAMPLE_TOLERANCE_M;
  });
}

function compareEdge(a, sideA, b, sideB) {
  const tangentialAxis = sideA.endsWith("X") ? 2 : 0;
  const overlap0 = Math.max(a.bounds[sideA.endsWith("X") ? 1 : 0], b.bounds[sideB.endsWith("X") ? 1 : 0]);
  const overlap1 = Math.min(a.bounds[sideA.endsWith("X") ? 3 : 2], b.bounds[sideB.endsWith("X") ? 3 : 2]);
  if (overlap1 - overlap0 <= EPSILON_M) return null;
  const left = edgeSamples(a, sideA, overlap0, overlap1);
  const right = edgeSamples(b, sideB, overlap0, overlap1);
  let maxDelta = 0, unmatched = 0, matches = 0;
  for (const point of left) {
    const candidates = right.filter(other => Math.abs(other[tangentialAxis] - point[tangentialAxis]) <= SAMPLE_TOLERANCE_M);
    if (!candidates.length) { unmatched++; continue; }
    const delta = Math.min(...candidates.map(other => Math.abs(other[1] - point[1])));
    maxDelta = Math.max(maxDelta, delta);
    matches++;
  }
  return { matches, unmatched, maxDelta };
}

function seamBetween(a, b) {
  const xTouch = close(a.bounds[2], b.bounds[0]) || close(b.bounds[2], a.bounds[0]);
  const zTouch = close(a.bounds[3], b.bounds[1]) || close(b.bounds[3], a.bounds[1]);
  const seams = [];
  if (xTouch && rangeOverlap(a.bounds[1], a.bounds[3], b.bounds[1], b.bounds[3]) > EPSILON_M) {
    seams.push(compareEdge(a, a.bounds[2] <= b.bounds[0] ? "maxX" : "minX",
      b, b.bounds[0] >= a.bounds[2] ? "minX" : "maxX"));
  }
  if (zTouch && rangeOverlap(a.bounds[0], a.bounds[2], b.bounds[0], b.bounds[2]) > EPSILON_M) {
    seams.push(compareEdge(a, a.bounds[3] <= b.bounds[1] ? "maxZ" : "minZ",
      b, b.bounds[1] >= a.bounds[3] ? "minZ" : "maxZ"));
  }
  return seams.filter(Boolean);
}

export function auditTerrainResidency(sourceText, { sourceBytes = Buffer.from(sourceText, "utf8"), sourceContext = {} } = {}) {
  if (typeof sourceText !== "string") fail("Expected exact source JSON text");
  const document = JSON.parse(sourceText);
  const layout = document?.authored_layout;
  if (document?.schema_version !== 2 || document.map_id !== "binational_practice" ||
      layout?.map_id !== "binational_practice" || document.coordinate_system?.units !== "meters" ||
      document.coordinate_system?.up_axis !== "y") {
    fail("Expected the existing 1:1 binational_practice meter/y-up source");
  }
  if (!Array.isArray(layout.objects) || !layout.objects.length) fail("Source has no authored objects");
  const terrain = layout.objects.map(terrainRecord).filter(Boolean).sort((a, b) => a.id.localeCompare(b.id));
  if (!terrain.length) fail("Source has no terrain-grid records");
  const seamRecords = [];
  for (let i = 0; i < terrain.length; i++) {
    for (let j = i + 1; j < terrain.length; j++) {
      for (const seam of seamBetween(terrain[i], terrain[j])) {
        seamRecords.push({ a: terrain[i].id, b: terrain[j].id, ...seam });
      }
    }
  }
  const seamErrors = seamRecords.filter(seam => seam.unmatched || seam.maxDelta > EPSILON_M);
  const terrainFaces = terrain.reduce((sum, record) => sum + record.faces, 0);
  const solidTerrain = terrain.filter(record => record.solid);
  const levelMetadataPresent = terrain.some(record => record.level !== null);
  const lodMetadataPresent = layout.objects.some(object => object.lod !== undefined || object.terrain?.lod !== undefined);
  const sourceScope = classifyTerrainSourceScope({ ...sourceContext, sourceBytes });
  return {
    format: "avensky-terrain-residency-audit-v1",
    source_scope: sourceScope,
    evidence: "offline-terrain-source-audit",
    runtime_ready: false,
    source: {
      map_id: document.map_id,
      sha256: sha256(sourceBytes),
      source_bytes: sourceBytes.length,
      coordinate_units: document.coordinate_system.units,
      horizontal_scale: 1,
      vertical_scale: 1,
    },
    terrain: {
      terrain_records: terrain.length,
      solid_terrain_records: solidTerrain.length,
      terrain_faces: terrainFaces,
      seam_candidates: seamRecords.length,
      candidate_discontinuities: seamErrors.length,
      unmatched_boundary_samples: seamRecords.reduce((sum, seam) => sum + seam.unmatched, 0),
      max_vertical_seam_delta_m: seamRecords.reduce((max, seam) => Math.max(max, seam.maxDelta), 0),
      candidate_discontinuity_examples: seamErrors.slice(0, 20),
    },
    continuity: {
      lod_metadata_present: lodMetadataPresent,
      lod_status: lodMetadataPresent ? "source-declared-only" : "held-missing-lod-metadata",
      level_metadata_present: levelMetadataPresent,
      level_status: levelMetadataPresent ? "source-declared-only" : "held-missing-level-metadata",
      seam_tolerance_m: EPSILON_M,
      sample_tolerance_m: SAMPLE_TOLERANCE_M,
    },
    collision_budget: {
      native_bodies: null,
      native_colliders: null,
      native_collision_triangles: null,
      resident_bytes: null,
      server_tick_ms: null,
      note: "Source records and terrain faces are not native Rapier measurements.",
    },
  };
}

function main() {
  const path = resolve(process.argv[2] ?? "avenlab-server/src/assets/blocks/binational_practice_colliders.json");
  const sourceBytes = readFileSync(path);
  process.stdout.write(JSON.stringify(auditTerrainResidency(sourceBytes.toString("utf8"), { sourceBytes }), null, 2) + "\n");
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) main();
