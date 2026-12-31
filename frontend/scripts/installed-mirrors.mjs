import { Group, MathUtils, PerspectiveCamera, Vector3 } from "three";
import { prepareCabinTrim } from "../src/vehicles/cockpit/cabinTrim.ts";
import { readSecondaryVehicleViews } from "../src/vehicles/drivers/secondaryVehicleViews.ts";
// Run before and after the existing staging survey's tightly scoped S3
// reads. Neither invocation gets credentials. Never print scene data.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { VEHICLE_ASSETS } from "../src/vehicles/assetCatalog.ts";
import { inspectMirrorDraws } from "./mirror-audit.mjs";
import { panelFit } from "../src/vehicles/cosmetics/fleetPanelFits.ts";
import { mountHood } from "../src/vehicles/cosmetics/hoodFit.ts";
import { fitsHood } from "../src/vehicles/cosmetics/hoodOptions.ts";
import { auditMirrors, fleet } from "./audit-fleet-mirrors.mjs";
import { collectApprovedPrivateAssets, sealStagingFleet } from "./staging-release.mjs";

const rows = name => JSON.parse(readFileSync(new URL("./" + name + ".json", import.meta.url)));
const catalogs = [
  "pending-fleet", "staging-ae86-parts", "staging-migrated-vehicles", "staging-roster-models",
  "staging-truck-previews", "staging-world-models", "staging-baja-detail", "staging-ninja-drive",
  "staging-fleet-road", "staging-fleet-driving", "staging-fleet-detail", "staging-fleet-geometry",
  "staging-fleet-transfer",
];

export function mirrorBatch(index) {
  assert(Number.isInteger(index) && index >= 0 && index < 7);
  const approved = rows("staging-private-asset-catalogs");
  assert(catalogs.every(name => approved.includes("frontend/scripts/" + name + ".json")));
  const pins = collectApprovedPrivateAssets(catalogs.map(rows));
  const vehicles = collectApprovedPrivateAssets([rows("staging-migrated-vehicles")]);
  // Use the release rules for Mini's verified derivative and the three
  // AE86 editions which now retain the hero's doors and mirror glass.
  const { assets } = sealStagingFleet({ assets: vehicles }, vehicles, pins,
    rows("staging-mini-receipt"), { assets: VEHICLE_ASSETS });
  const editions = fleet.filter(v => !assets[v.url]).map(v => v.id);
  assert.deepEqual(editions.sort(), [
    "review-trueno-ae86-1985", "review-trueno-ae86-pandem-v1", "review-trueno-ae86-project-d",
  ]);
  const plan = fleet.filter(v => assets[v.url]).map(entry => ({
    entry, kind: "full", ...assets[entry.url],
  }));
  const add = (id, url, kind) => {
    const entry = fleet.find(v => v.id === id);
    assert(entry && assets[url]);
    plan.push({ entry, kind, ...assets[url] });
  };
  for (const url of Object.keys(assets)) {
    const road = url.match(/^\/models\/staging-driving\/([a-z0-9-]+)-(?:1k|2k|packed)\.glb$/);
    if (road) add("review-" + road[1], url, "driving");
  }
  add("review-tacoma-baja", rows("staging-baja-detail")[0].url, "Baja 27");
  assert.equal(new Set(plan.map(p => p.sha256)).size, 84);
  assert.equal(plan.length, 84);
  const batch = plan.filter((_, i) => i % 7 === index);
  const ids = batch.map(p => p.sha256);
  assert(ids.length === 12 && ids.every(id => /^[0-9a-f]{64}$/.test(id)));
  const policy = JSON.stringify({ Version: "2012-10-17", Statement: [{
    Effect: "Allow", Action: "s3:GetObject",
    Resource: ids.map(id => "arn:aws:s3:::caring-vegan/staging/objects/" + id),
  }] });
  assert(policy.length <= 2048);
  return { batch, editions, ids, policy };
}

// Exercise real hood triangles in isolation, with the same topology guards
// as panel paint. Print mount counts only, never write a modified asset.
function checkRail(model, scene) {
  const fit = panelFit(model);
  if (!fit?.hood || !fitsHood(model)) return;
  const counts = { rally: 0, baja: 0 };
  scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    const draw = fit.surfaces.find(s => s.mesh === mesh.name && s.material === mesh.material.name &&
      s.vertices === mesh.geometry.attributes.position.count && s.indices === (mesh.geometry.index?.count ?? 0));
    if (!draw?.hood || typeof draw.hood === "string") return;
    const copy = mesh.clone(false);
    const rig = mountHood(copy, model, fit.hood, draw.hood);
    try {
      for (const trailKit of Object.keys(counts)) {
        rig.update({ trailKit });
        if (copy.getObjectByName("Rally optic")) counts[trailKit]++;
      }
    } finally { rig.dispose(); }
  });
  console.log("Trail fit", model, counts.rally, counts.baja);
}

// Run on the same prepared scene as the material survey. Exercise the
// local driver at factory aim, restore the model before the garage pass,
// and report only the directions that actually submitted a rear view.
export function checkCameraFit(entry, model) {
  if (entry.id==="brz") return "BRZ";
  const chassis=new Group(), mount=new Group(), previous=model.parent;
  chassis.add(mount);
  if (entry.transform) {
    const {size,rawSize,yaw,origin}=entry.transform;
    mount.scale.fromArray(size).divide(new Vector3().fromArray(rawSize));
    mount.position.fromArray(origin).multiply(mount.scale).negate();
    chassis.rotation.y=MathUtils.degToRad(yaw);
  }
  mount.add(model);
  const frame=new Group().add(chassis);
  const rig=prepareCabinTrim(frame,entry.id,!entry.hero);
  const camera=new PerspectiveCamera(46,1.6,.03,150);
  const visible=[];
  try {
    rig?.apply(undefined,true);
    for (const side of rig?.sides ?? []) {
      const panel=frame.getObjectByName("driver-"+side+"-mirror-display");
      if (!panel) continue;
      const center=panel.getWorldPosition(new Vector3());
      camera.position.set(0,center.y,center.z-1);
      camera.lookAt(center);
      rig.tick(1,true,camera);
      if (!panel.visible) continue;
      assert(readSecondaryVehicleViews().some(v=>v.camera===panel.camera));
      const ray=panel.camera.getWorldDirection(new Vector3());
      assert(ray.z<-.8 && (side==="center" || (side==="left" ? ray.x>0 : ray.x<0)));
      camera.lookAt(0,center.y,center.z-3);
      rig.tick(2,true,camera);
      assert(!panel.visible);
      visible.push(side);
    }
    rig?.apply();
    assert.equal(readSecondaryVehicleViews().length,0);
  } finally {
    rig?.dispose();
    model.removeFromParent();
    previous?.add(model);
    model.updateMatrixWorld(true);
  }
  return visible.sort().join(" ") || "none";
}

if (import.meta.main) {
  const { batch, editions, ids, policy } = mirrorBatch(Number(process.env.BATCH));
  const dir = process.env.RUNNER_TEMP;
  if (process.argv[2] === "scope") {
    writeFileSync(process.env.GITHUB_OUTPUT, "policy=" + policy + "\n", { flag: "a" });
    writeFileSync(join(dir, "survey-ids"), ids.join("\n") + "\n");
  } else {
    assert.equal(process.argv[2], "verify");
    const { loadVehicleGeometry } = await import("./load-vehicle-geometry.mjs");
    for (const { entry, kind, size, sha256 } of batch) {
      try {
        const bytes = readFileSync(join(dir, "survey", sha256));
        if (bytes.length !== size || createHash("sha256").update(bytes).digest("hex") !== sha256)
          throw Error("Unexpected asset");
        const { scene } = await loadVehicleGeometry(bytes);
        let active;
        const { garage, road } = auditMirrors(entry, scene, root=>{active=checkCameraFit(entry,root);});
        console.log("Camera fit",entry.id,kind,active);
        const ids = entry.id === "ae86" ? [entry.id, ...editions] : [entry.id];
        for (const id of ids) {
          console.log("Mirror fit", id, id === entry.id ? kind : "shared AE86", "garage", garage, "road", road);
        }
        const both = sides => sides.includes("-X") && sides.includes("+X");
        if (!both(garage) || !both(road)) inspectMirrorDraws(entry.id + "-" + kind, scene);
        if (entry.hero) checkRail(entry.id, scene);
        if (entry.id === "review-camry-xv70-hybrid") {
          const { inspectCs } = await import("./camry-fit.mjs");
          await inspectCs(kind === "driving" ? "camry-drive" : entry.id, scene);
        }
      } catch {
        console.error("Vehicle inspection failed", entry.id, kind);
        process.exitCode = 1;
      }
    }
  }
}
