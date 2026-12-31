// node scripts/audit-fleet-mirrors.mjs [optional-directory-containing-models]
// Read installed full models only. No network, asset writes, or image exports.
// A registered fit is not a pass. +/-X report outer pane geometry with a
// working finish hook, not cockpit visibility, aim or GPU rendering quality.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Box3, Group, MathUtils, ShaderLib, Vector3 } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { prepareGarageMirrors } from "../src/game/preview/garageMirrors.ts";
import { prepareGaragePointLights } from "../src/game/preview/garagePointLights.ts";
import { VEHICLE_ASSETS } from "../src/vehicles/assetCatalog.ts";
import { mirrorParts } from "../src/vehicles/cockpit/mirrorParts.ts";
import { electraGlides, normalizedRoad, stagingTestVehicles } from "../src/vehicles/stagingTestVehicles.ts";
import { faces, mirrorFits } from "../src/vehicles/tools/mirrorFits.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import trucks from "./staging-truck-previews.json" with { type: "json" };

// The archive A80 is also registered as stage-supra-1998 at the same URL.
const trial = [...stagingTestVehicles.filter(v => v.motion === "ground"), ...normalizedRoad, ...trucks, ...electraGlides];
const land = Object.entries(VEHICLE_ASSETS)
  .filter(([, v]) => v.group === "land" && !trial.some(t => t.url === v.model))
  .map(([id, v]) => ({ id, url: v.model, hero: true }));
export const fleet = [...land, ...trial];

function fit(id) {
  if (id === "tank") return "armored";
  if (id === "review-bmw-m3-e46-gtr-2005" || id.startsWith("review-model-3-")) return "special";
  if (faces.has(id) || mirrorFits[id] || mirrorParts[id]) return "registered";
  return "slot only";
}

function markedSides(root, garage) {
  // SkeletonUtils.clone rebinds skinned meshes. Refresh the attached bind
  // inverses before Box3 or getVertexPosition reads the W09 cab at 1:100.
  root.updateMatrixWorld(true);
  const box = new Box3().setFromObject(root, true);
  const center = box.getCenter(new Vector3()), point = new Vector3();
  const outer = .25 * box.getSize(new Vector3()).x;
  const sides = new Set();
  root.traverseVisible(mesh => {
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    const { material, geometry } = mesh;
    if (!material.visible) return;
    const { mirrorFace, mirrorMask } = material.userData;
    if (!mirrorFace && !mirrorMask) return;
    const shader = { ...ShaderLib.standard, uniforms: {} };
    material.onBeforeCompile(shader, {});
    if (shader.fragmentShader.includes("floorHit") !== garage) return;
    if (mirrorFace && (material.transparent || material.metalness < .9 || material.roughness > .1)) return;
    const mask = geometry.attributes.mirrorPane;
    // Read the active Palomar shader instead of duplicating its pane ranges.
    const bounds = mirrorMask === "palomarFace" &&
      shader.vertexShader.match(/gl_VertexID >= ([0-9]+) && gl_VertexID <= ([0-9]+)/);
    const covered = bounds ? v => v >= +bounds[1] && v <= +bounds[2] :
      mask && mirrorMask === "vMirrorPane" ? v => mask.getX(v) > .99 : undefined;
    if (!mirrorFace && !covered) {
      sides.add("special shader");
      return;
    }
    const count = geometry.index?.count ?? geometry.attributes.position.count;
    const vertex = i => geometry.index?.getX(i) ?? i;
    for (let i = 0; i < count; i += 3) {
      const a = vertex(i), b = vertex(i + 1), c = vertex(i + 2);
      if (!mirrorFace && !(covered(a) && covered(b) && covered(c))) continue;
      const x = mesh.getVertexPosition(a, point).applyMatrix4(mesh.matrixWorld).x;
      if (Math.abs(x - center.x) > outer) sides.add(x < center.x ? "-X" : "+X");
    }
  });
  return [...sides].sort().join(" ") || "unconfirmed";
}

export function auditMirrors(entry, scene, checkCamera) {
  const { id, hero } = entry;
  const visual = hero ? prepareVehicleVisual(scene, id) : { root: clone(scene) };
  const { root } = visual;
  const dispose = hero ? visual.dispose : prepareTrialSurfaces(id, root);
  // A diagonal export (e.g. the forklift) has no meaningful left/right until
  // mounted with the same alignment as StagingTestVehicleModel. Reuse that
  // frame for the glass and the camera survey, including the garage pass.
  const chassis=new Group(), mount=new Group();
  chassis.add(mount);
  if (entry.transform) {
    const {size,rawSize,yaw,origin}=entry.transform;
    mount.scale.fromArray(size).divide(new Vector3().fromArray(rawSize));
    mount.position.fromArray(origin).multiply(mount.scale).negate();
    chassis.rotation.y=MathUtils.degToRad(yaw);
  }
  mount.add(root);
  const frame=new Group().add(chassis);
  let leave;
  try {
    const road = markedSides(frame, false);
    checkCamera?.(frame);
    if (hero) {
      const hubs = [];
      root.traverse(part => {
        if (!/^(?:wheel_(fl|fr|rl|rr)|(fl|fr|rl|rr)_wheel)$/i.test(part.name)) return;
        const box = new Box3().setFromObject(part,true);
        if (box.isEmpty()) return;
        hubs.push([part.name,...[box.getCenter(new Vector3()),box.getSize(new Vector3())]
          .flatMap(v => v.toArray().map(n=>+n.toFixed(4)))]);
      });
      if (hubs.length===4) console.log("Axle measurements",id,JSON.stringify(hubs));
    }
    if (hero) prepareGarageMirrors(root, id, visual.materials);
    leave = prepareGaragePointLights(root, "vehicle");
    return { road, garage: markedSides(frame, true) };
  } finally {
    leave?.();
    root.removeFromParent();
    dispose?.();
  }
}

if (import.meta.main) {
  const base = process.argv[2] ?? fileURLToPath(new URL("../public/", import.meta.url));
  const counts = {};
  for (const entry of fleet) {
    const route = fit(entry.id);
    counts[route] = (counts[route] ?? 0) + 1;
    let result = "unverified (model absent)";
    try {
      const bytes = await readFile(join(base, entry.url));
      if (bytes.toString("ascii", 0, 4) === "glTF") {
        const { loadVehicleGeometry } = await import("./load-vehicle-geometry.mjs");
        const { scene } = await loadVehicleGeometry(bytes);
        const { road, garage } = auditMirrors(entry, scene);
        result = "road " + road + " / garage " + garage;
      }
    } catch (error) {
      if (error.code !== "ENOENT") {
        result = "audit failed (" + (error.code ?? error.name) + ")";
        process.exitCode = 1;
      }
    }
    console.log(entry.id, route, result);
  }
  console.log("Ground models", fleet.length, counts);
}
