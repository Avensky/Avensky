// Sample the actual visible fallback triangles on both sides of saved
// BridgeSet lining joints. Do not treat a visual sidewalk as wheel support.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { roadSocket } from "../../frontend/src/worldBuilder/generation/transport.ts";
import { modelAsset } from "../../frontend/src/worldBuilder/models/modelCatalog.ts";
import { linedTunnel, tunnelProxyColliders } from "../../frontend/src/worldBuilder/models/tunnelProxy.ts";
import { auditAuthored, savedLayouts } from "./authored_tunnels.mjs";

const { Ray, Vector3 } = createRequire(new URL("../../frontend/package.json", import.meta.url))("three");
const up = new Vector3(0, 1, 0);
const insetM = .01;

// ModelMeshes normalizes the lining by the catalog dimensions before
// applying the saved scale, heading and translation.
function lining(item) {
  const asset = modelAsset(item.model.asset);
  if (!linedTunnel(asset.id)) throw Error("Expected a lined tunnel at " + item.id);
  const scale = new Vector3(...item.size).divide(new Vector3(...asset.size));
  const offset = new Vector3(...item.position);
  const triangles = [];
  for (const surface of tunnelProxyColliders(asset)) {
    if (!item.model.visible[surface.role]) continue;
    const vertices = surface.vertices.map(p => new Vector3(...p).multiply(scale)
      .applyAxisAngle(up, item.yaw * Math.PI / 180).add(offset));
    for (const face of surface.indices) triangles.push(face.map(i => vertices[i]));
  }
  return triangles;
}

function distance(triangles, origin, direction) {
  const ray = new Ray(origin, direction), hit = new Vector3();
  let nearest = Infinity;
  for (const [a,b,c] of triangles) {
    if (ray.intersectTriangle(a,b,c,false,hit)) nearest = Math.min(nearest, origin.distanceTo(hit));
  }
  return Number.isFinite(nearest) ? nearest : null;
}

function section(triangles, point, yaw, inset) {
  const a = yaw * Math.PI / 180;
  const right = new Vector3(Math.cos(a), 0, -Math.sin(a));
  const eye = new Vector3(...point).addScaledVector(up, 2)
    .addScaledVector(new Vector3(Math.sin(a), 0, Math.cos(a)), inset);
  const samples = {};
  for (const side of [-1,1]) {
    samples["wall:" + side] = distance(triangles, eye, right.clone().multiplyScalar(side));
    // Same lane and shoulder offsets as the mixed-detail transport test.
    for (const x of [side * 3, side * 9.3]) {
      const origin = eye.clone().addScaledVector(right, x);
      samples["below:" + x] = distance(triangles, origin, up.clone().negate());
      samples["above:" + x] = distance(triangles, origin, up);
    }
  }
  return samples;
}

export function auditLining(maps = savedLayouts()) {
  const audit = auditAuthored(maps);
  if (audit.issues.length) throw Error("Resolve authored socket or collision issues before comparing linings");
  const joints = [], issues = [];
  for (const {map, from, to} of audit.joints) {
    // Exclude the uncovered viaduct and the separate upper city deck.
    if (from === "viaduct" || to === "city-crossing") continue;
    const objects = maps.find(m => m.map_id === map).authored_layout.objects;
    const left = objects.find(o => o.id === from), right = objects.find(o => o.id === to);
    // Sample in the outgoing frame even when the ascent faces backwards.
    const {point, yaw} = roadSocket(left, true);
    const before = section(lining(left), point, yaw, -insetM);
    const after = section(lining(right), point, yaw, insetM);
    let maxDifferenceM = 0, measuredPairs = 0;
    for (const [probe, a] of Object.entries(before)) {
      const b = after[probe];
      if (a !== null && b !== null) {
        measuredPairs++;
        maxDifferenceM = Math.max(maxDifferenceM, Math.abs(a-b));
      }
      if (a === null || b === null || Math.abs(a-b) > audit.toleranceM)
        issues.push({map, from, to, probe, beforeM:a, afterM:b});
    }
    const pairs = Object.keys(before).length;
    joints.push({map, from, to, pairs, measuredPairs,
      maxDifferenceM: measuredPairs === pairs ? maxDifferenceM : null});
  }
  return { insetM, toleranceM:audit.toleranceM, joints, issues };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = auditLining();
  console.log(JSON.stringify(report, null, 2));
  if (!report.joints.length || report.issues.length) process.exitCode = 1;
}
