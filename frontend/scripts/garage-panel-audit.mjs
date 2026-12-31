// Offline only. node scripts/garage-panel-audit.mjs [local.glb ...] > garage-panels.json
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseGlb, roadModels } from "./garage-parts.mjs";
import { loadVehicleGeometry } from "./load-vehicle-geometry.mjs";
import { fleetPanelFits } from "../src/vehicles/cosmetics/fleetPanelFits.ts";

// Pin the reviewed source independently of the working tree and LFS pointers.
// Matching counts alone cannot detect a change to vertex order, UVs or normals.
const revisions = {
  ae86: "0094d8bfd5a4cdf720d633c1857e6c29f5e4e4e9a89316e9404d94d45d90bdf8",
  brz: "3f6b5f2ebd6c5bbf7f1badfcc6d4d04e4b97d229dcbfe578516a1df0ece06f9d",
  camaro: "0e3b722299dc59bc5dacd4d30402acbb67ecb6cb57ea8a4aa1266a4bcd8ebbd3",
  charger70: "5e0c410010b90668a57234701117051facd2198f318dfb9f879a3f228a222173",
  skyline34: "80d8a84346795e59170c3d9bfa1c3f0d2c75a724976c1fac48fdad6559a6d374",
  supra: "c960da459895ab0ef3ace5d7d37cb6fa5f6e7e4a34c64c9863196e23c5469819",
  "supra-1998": "a59e0eb30c9025ad59bb9f4ae6cbe0208212437e724420daf63951e63407dff6",
  mini: "b4bf7b1a364ce35d1f538b427bdb861935609afad01ac7704b00c6668098d93d",
  cx30: "59870c22b995bb8140476d35684cb76aa3dc21949907885bdff20dc047159c12",
  fortuner: "d98edec118b571dc6941ca70a499a550b3b88a0ca45ccc307db69387e33815c9",
  landcruiser: "bba0a5292b4598023aeab534db22110b3aa6d36bdf5143819b0f2d5944d2fcf1",
  sierra: "cdbfcf2ed76a7d0fc6dac5f19e1f6543f863f33afc09bb5bb76cc9323f1191ac",
  enforcer: "3cf2d79394a1e5b22b0d06744bd8f60f1c8b4da39a5b81efe3936f7183fd8e38",
  interceptor: "8042cf589a6e1cda4d8454729db334cbab5d47e7d5eea8268d37af608424facd",
  timecar: "d721b692f4f3e9171a8c53c71d6f01322a18eaa1ed0349f6843d92a315773e11",
};
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const panels = ["hood", "trunk"];

// Local files are metadata leads only. Keep names, paths and embedded URIs out
// of the report. Never execute a material, load external buffers or grant a fit.
function localCandidates(bytes) {
  const doc = parseGlb(bytes);
  for (const entry of [...doc.buffers ?? [], ...doc.images ?? []])
    if (entry.uri && !entry.uri.startsWith("data:")) throw Error("Expected a self-contained GLB");
  const candidates = [];
  for (const [node, entry] of (doc.nodes ?? []).entries()) {
    const mesh = doc.meshes?.[entry.mesh];
    if (!mesh || entry.skin !== undefined) continue;
    for (const [primitive, slot] of mesh.primitives.entries()) {
      if ((slot.mode ?? 4) !== 4 || slot.targets?.length) continue;
      const vertices = doc.accessors?.[slot.attributes.POSITION]?.count;
      const count = slot.indices === undefined ? vertices : doc.accessors?.[slot.indices]?.count;
      if (!Number.isInteger(vertices) || vertices < 3 || !Number.isInteger(count) || count < 3 || count % 3) continue;
      const label = [entry.name, mesh.name, doc.materials?.[slot.material]?.name].join(" ");
      if (/glass|light|lamp|window|wiper|mirror|grill|hinge|badge|trim|vent|spoiler|wing|dummy|proxy/i.test(label)) continue;
      const hood = /(?:^|[^a-z])(?:hood|bonnet)(?:$|[^a-z])/i.test(label);
      const trunk = /(?:^|[^a-z])(?:trunk|boot|hatch|tail.?gate|deck)(?:.?lid)?(?:$|[^a-z])/i.test(label);
      if (hood === trunk) continue;
      candidates.push({ node, primitive, panel: hood ? "hood" : "trunk", evidence: "label only",
        vertices, triangles: count / 3 });
    }
  }
  return candidates;
}

// The timecar uses a fragment cut across shared triangles. Clip to the Z
// half-plane first, then check Y at all retained vertices and intersections.
function lipCoverage(position, ids) {
  let inside = 0, touched = false;
  for (let i = 0; i < 3; i++) {
    const a = ids[i], b = ids[(i + 1) % 3];
    const z = position.getZ(a), y = position.getY(a), next = position.getZ(b);
    if (z < -1.87 && y > .18) inside++;
    if ((z < -1.87) !== (next < -1.87)) {
      const yCut = y + (position.getY(b) - y) * (-1.87 - z) / (next - z);
      if (yCut > .18) touched = true;
    }
  }
  return inside === 3 ? "full" : inside || touched ? "partial" : "none";
}

export function measurePanelSurface(geometry, surface) {
  const { mesh, material, vertices, indices, hood, trunk } = surface;
  const { attributes: { position }, index } = geometry;
  if (position?.count !== vertices || index?.count !== indices || indices % 3)
    throw Error(mesh + ": vertex or index count changed");
  const roles = new Uint8Array(vertices);
  const clipped = trunk === "p.z < -1.87 && p.y > .18" && surface.coords === "position" && !hood;
  for (const [mask, role] of [[hood, 1], [trunk, 2]]) {
    if (mask === undefined || clipped) continue;
    const ranges = mask === true ? [[0, vertices - 1]] : mask;
    if (!Array.isArray(ranges)) throw Error(mesh + ": unsupported panel mask");
    // The shader searches ranges by their first vertex.
    let previous = -1;
    for (const [start, end] of ranges) {
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end >= vertices)
        throw Error(mesh + ": invalid vertex range");
      if (start <= previous) throw Error(mesh + ": unordered or overlapping ranges");
      previous = end;
      for (let v = start; v <= end; v++) {
        if (roles[v]) throw Error(mesh + ": overlapping panel masks");
        roles[v] = role;
      }
    }
  }
  const triangles = { hood: 0, trunk: 0 };
  let partial = 0;
  for (let i = 0; i < indices; i += 3) {
    const a = index.getX(i), b = index.getX(i+1), c = index.getX(i+2);
    if (roles[a] === undefined || roles[a] !== roles[b] || roles[a] !== roles[c])
      throw Error(mesh + ": split or invalid triangle " + i / 3);
    if (clipped) {
      const hit = lipCoverage(position, [a, b, c]);
      if (hit !== "none") triangles.trunk++;
      if (hit === "partial") partial++;
    } else if (roles[a]) triangles[panels[roles[a] - 1]]++;
  }
  if ((!hood && !trunk) || (hood && !triangles.hood) || (trunk && !triangles.trunk))
    throw Error(mesh + ": empty panel selection");
  return { mesh, material, vertices, indices, triangles, ...(clipped && { partialTrunkTriangles: partial }) };
}

function measureModel(scene, fit) {
  const meshes = [];
  scene.traverseVisible(m => { if (m.isMesh && m.material.visible) meshes.push(m); });
  const seen = new Set();
  const surfaces = fit.surfaces.map(surface => {
    const hits = meshes.filter(m => m.name === surface.mesh && m.material.name === surface.material);
    if (hits.length !== 1 || seen.has(hits[0])) throw Error(surface.mesh + ": missing or ambiguous paint surface");
    seen.add(hits[0]);
    return measurePanelSurface(hits[0].geometry, surface);
  });
  const triangles = { hood: 0, trunk: 0 };
  for (const panel of panels) {
    triangles[panel] = surfaces.reduce((sum, s) => sum + s.triangles[panel], 0);
    const frame = fit[panel];
    if (!triangles[panel] || frame?.length !== 4 || !frame.every(Number.isFinite) || frame[1] <= 0 || frame[2] <= 0)
      throw Error(panel + ": incomplete geometry or frame");
  }
  return { surfaces, triangles };
}

export async function inspectPanelAsset(bytes, id, onMatched) {
  const record = { source: id ? "catalog" : "private", bytes: bytes.length, sha256: digest(bytes) };
  if (!id || !Object.hasOwn(revisions, id)) {
    try { return { ...record, status: "needs-review", candidates: localCandidates(bytes) }; }
    catch { return { ...record, status: "failed", reason: "Expected a complete self-contained GLB 2.0 file" }; }
  }
  if (record.sha256 !== revisions[id]) return { ...record, status: "failed", expectedSha256: revisions[id],
    reason: bytes.toString("ascii", 0, 4) === "glTF" ? "Source SHA-256 changed" : "Missing GLB. Check Git LFS hydration" };
  if (!fleetPanelFits[id]) return { ...record, status: "failed", reason: "Missing panel fit" };
  let scene, coverage;
  try {
    ({ scene } = await loadVehicleGeometry(bytes));
    coverage = measureModel(scene, fleetPanelFits[id]);
  } catch (error) {
    return { ...record, status: "failed", reason: error.message };
  }
  // Let additional checks use this decoded scene before it is released.
  await onMatched?.(id, scene, coverage);
  return { ...record, status: "matched", ...coverage };
}

export async function auditPanels(privateFiles = [], onMatched) {
  const assets = {};
  const inputs = [...roadModels, ...privateFiles.map((path, i) => [null, path, "private-" + (i + 1)])];
  for (const [id, path, key = id] of inputs) {
    const bytes = await readFile(path).catch(() => null);
    assets[key] = bytes ? await inspectPanelAsset(bytes, id, onMatched) :
      { source: id ? "catalog" : "private", status: "failed", reason: "Unable to read GLB" };
  }
  const catalog = new Set(roadModels.map(([id]) => id));
  for (const id of [...Object.keys(revisions), ...Object.keys(fleetPanelFits)])
    if (!catalog.has(id)) assets[id] = { source: "catalog", status: "failed", reason: "Missing road model" };
  const rows = Object.values(assets);
  const summary = {
    roadModels: roadModels.length, matched: rows.filter(a => a.status === "matched").length,
    failed: rows.filter(a => a.status === "failed" || (a.source === "catalog" && a.status !== "matched")).length,
    privateInputs: privateFiles.length,
  };
  return { schema: 1, scope: "Offline stock geometry only. Counts include partially clipped triangles. Local labels require manual review.",
    summary, assets };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = await auditPanels(process.argv.slice(2));
  console.log(JSON.stringify(report, null, 2));
  if (report.summary.failed) process.exitCode = 1;
}
