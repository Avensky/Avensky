// Node 24. Point the optional argument at a private mirror of frontend/public.
// Run check-road-lamps.mjs separately for framebuffer and signal tests.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { loadVehicleGeometry } from "./load-vehicle-geometry.mjs";
import { normalizedRoad, stagingTestVehicles, workshopTrucks, roadMetadata } from "../src/vehicles/stagingTestVehicles.ts";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { trialPlateMounts } from "../src/vehicles/cosmetics/trialPlateFit.ts";
import { plateHolders } from "../src/vehicles/cosmetics/plateFits.ts";
import { measureReviewLamps } from "../src/vehicles/tools/reviewLamps.ts";
import { completeRoadLamps } from "../src/vehicles/tools/completeRoadLamps.ts";
import { lensProfiles, lensGeometry } from "../src/vehicles/tools/roadLensData.ts";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

const core = Object.keys(lensProfiles).map(id => ({id, url:vehicleModelUrl(id)}));
const ground = stagingTestVehicles.filter(v => v.motion === "ground" && !/excavator|forklift/.test(v.id));
export const fleet = [...core, ...ground, ...normalizedRoad, ...workshopTrucks];

export function inspectFit(id, scene) {
  const model = id === "stage-supra-1998" ? "supra-1998" : id;
  const profile = lensProfiles[id];
  const prepared = profile ? prepareVehicleVisual(scene,model) : null;
  const root = prepared?.root ?? scene.clone(true);
  const lamps = profile ? lensGeometry(profile) : completeRoadLamps(id,root,measureReviewLamps(id,root))?.geometry;
  const release = !profile ? prepareTrialSurfaces(id,root) : null;
  try {
    const holders = plateHolders(model);
    const matched = holders.every(h => {
      const g = root.getObjectByName(h.mesh)?.geometry;
      return g?.attributes.position.count === h.vertices && g?.index?.count === h.indices;
    });
    const bike = roadMetadata.get(id)?.kind === "Motorcycle";
    const faces = !matched || bike ? [] : holders.length ? holders.flatMap(h=>h.faces) :
      trialPlateMounts(root,model).map(m=>m.face);
    const front = new Set(), rear = new Set();
    for (const i of lamps?.index?.array ?? []) {
      const r = lamps.attributes.lensRole.getX(i);
      const x = lamps.attributes.position.getX(i);
      // Shared red stop/turn chambers also carry the tail circuit.
      const end = r===1 || r===2 ? front : r===4 || r===8 || r===9 ? rear : null;
      if (Math.abs(x) > .05) end?.add(Math.sign(x));
    }
    let badgeCandidates = 0, reflectorCandidates = 0;
    root.traverseVisible(o => {
      if (!o.isMesh) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m.visible) continue;
        const label = m.name + " " + o.name;
        if (/badge|emblem|logo|lettering|script|nameplate/i.test(label)) badgeCandidates++;
        if (/reflector|reflecteur|reflex/i.test(label)) reflectorCandidates++;
      }
    });
    return {id,frontPair:front.size===2,rearPair:rear.size===2,
      rearPlate:bike ? null : faces.some(face=>face.z<0),badgeCandidates,reflectorCandidates};
  } finally {
    lamps?.dispose();
    release?.();
    prepared?.dispose();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? fileURLToPath(new URL("../public", import.meta.url));
  const results = [];
  for (const {id,url} of fleet) {
    try {
      const data = await readFile(resolve(dir, "." + url));
      if (data.toString("ascii",0,4) !== "glTF") { results.push({id,issue:"model unavailable"}); continue; }
      results.push(inspectFit(id,(await loadVehicleGeometry(data)).scene));
    } catch (e) { results.push({id,issue:e.code === "ENOENT" ? "model unavailable" : "inspection failed"}); }
  }
  const incomplete = results.filter(r=>r.issue || !r.frontPair || !r.rearPair || r.rearPlate===false);
  console.log(JSON.stringify({listed:results.length, incomplete:incomplete.length,
    scope:"Geometry checks only. Visually verify branding, reflectors and light occlusion.",results},null,2));
  if (incomplete.length) process.exitCode = 1;
}
