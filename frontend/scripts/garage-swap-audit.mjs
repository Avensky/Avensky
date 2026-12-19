// Offline only. node scripts/garage-swap-audit.mjs [local-donor.glb ...]
// Keep reports containing private model metadata local. Never fetch donor cars in a running game.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Box3, Vector3 } from "three";
import { intercoolerInfo, inventory, parseGlb, roadModels } from "./garage-parts.mjs";
import { loadVehicleGeometry } from "./load-vehicle-geometry.mjs";
import { GARAGE_STEERING_PARTS } from "../src/game/preview/garageSteeringParts.ts";
import outlets from "../src/vehicles/tools/exhaustOutlets.json" with { type: "json" };
import { previewAe86TiresOnBrz, visibleParts } from "./garage-tire-fit.mjs";
import { previewBrzWheelOnAe86 } from "./garage-ae86-fit.mjs";
import { brzCargoStudy } from "./garage-fittings.mjs";
import { reduceTire } from "./garage-tire-reduction.mjs";

const kinds = ["tire", "seat", "steeringWheel", "bottle", "cage", "gauge", "snorkel", "muffler", "exhaust", "intercooler"];
const corners = ["FL", "FR", "RL", "RR"];
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const mm = v => v.toArray().map(n => Math.round(1000 * n));
const result = (status, reason) => ({ status, reason });
const reject = reason => result("rejected", reason);
const separate = reason => result("needs-separation", reason);
const candidate = reason => result("candidate", reason);

// Preserve primitive identity even when a multi-material GLB node becomes a Three group.
function primitives({ scene, parser }) {
  scene.updateMatrixWorld(true);
  const found = [];
  scene.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const ref = parser.associations.get(mesh);
    const node = ref?.nodes ?? parser.associations.get(mesh.parent)?.nodes;
    if (node !== undefined) found.push({ mesh, node, slot: ref?.primitives, index: ref?.meshes });
  });
  return found;
}

// The garage already has guarded triangle selections for wheels baked into the dashboard.
function steeringIslands(id, meshes) {
  const recipe = GARAGE_STEERING_PARTS[id];
  if (!recipe) return [];
  const matches = recipe.map(part => {
    const hits = meshes.filter(({ mesh }) => {
      const g = mesh.geometry;
      return mesh.material.name === part.material && g.index?.count === part.count &&
        g.index.getX(part.ranges[0][0] * 3) === part.vertex &&
        part.point.every((v, i) => Math.abs(g.attributes.position.getComponent(part.vertex, i) - v) < .0001);
    });
    if (hits.length !== 1) return;
    const { node, slot, index, mesh } = hits[0];
    return { kind: "steeringWheel", node, primitive: slot, mesh: index, name: mesh.name,
      material: part.material, evidence: "mesh island", triangleRanges: part.ranges,
      triangles: part.ranges.reduce((n, [start, end]) => n + end - start, 0) };
  });
  return matches.every(Boolean) ? matches : [];
}

function measure(record, meshes) {
  const { node, primitive, mesh: index, triangleRanges: ranges } = record;
  if (primitive === null) return { ...record, issue: record.evidence };
  if (record.evidence === "skinned" || !Number.isInteger(record.triangles) || record.triangles <= 0)
    return { ...record, issue: "not rigid triangles" };
  const hits = meshes.filter(p => p.node === node && p.slot === primitive && p.index === index);
  if (hits.length !== 1) return { ...record, issue: "ambiguous or absent geometry" };
  const { mesh } = hits[0], g = mesh.geometry;
  if (mesh.isSkinnedMesh || mesh.isInstancedMesh || mesh.morphTargetInfluences?.length ||
      !mesh.material.visible || (!ranges && (g.index?.count ?? g.attributes.position.count) !== record.triangles * 3))
    return { ...record, issue: "unsupported geometry" };
  const box = new Box3(), point = new Vector3();
  for (const [a,b] of ranges ?? [[0, record.triangles]]) {
    for (let i = 3 * a; i < 3 * b; i++) {
      mesh.getVertexPosition(g.index ? g.index.getX(i) : i, point);
      box.expandByPoint(point.applyMatrix4(mesh.matrixWorld));
    }
  }
  const size = mm(box.getSize(point));
  if (!size.every(Number.isFinite) || size.filter(n => n > 0).length < 2)
    return { ...record, issue: "degenerate bounds" };
  const label = record.name + " " + record.material;
  if (/dummy|locator|marker|placeholder|envelope|proxy|tireblur|tyreblur/i.test(label) ||
      (record.kind === "bottle" && /gauge|switch|button/i.test(label)))
    return { ...record, issue: "marker, blur or control" };
  return { ...record, minMm: mm(box.min), maxMm: mm(box.max), sizeMm: size };
}

function dimensions(rows) {
  return [0,1,2].map(i => Math.max(...rows.map(r => r.maxMm[i])) - Math.min(...rows.map(r => r.minMm[i])));
}

function classify(kind, records) {
  const rows = records.filter(r => !r.issue);
  if (!rows.length) return reject(records[0].issue);
  if (kind === "intercooler") {
    // Pipes and supports should never enlarge the measured core envelope.
    const cores = rows.filter(r => r.role === "core");
    if (!cores.length) return reject("no isolated intercooler core");
    if (cores.length !== 1 || cores[0].evidence === "shared mesh")
      return separate("isolate a single intercooler core");
    const { sizeMm, triangles, layout } = cores[0];
    if (sizeMm.some(n => n <= 0)) return reject("flat intercooler geometry");
    const support = role => rows.some(r => r.role === role && r.layout === layout &&
      r.assembly === cores[0].assembly && r.evidence !== "shared mesh");
    return { ...candidate("named intercooler core"), sizeMm, triangles, layout,
      hasMount: support("mount"), hasPipe: support("pipe") };
  }
  const geometry = { sizeMm: dimensions(rows), triangles: rows.reduce((n,r) => n + r.triangles, 0) };
  if (kind === "tire") {
    // A spare on the body and LOD blur discs are not a running set.
    const sets = corners.map(c => rows.filter(r => r.name.toUpperCase().split(/[^A-Z0-9]+/).includes(c)));
    if (sets.some(set => !set.length)) return separate("four running corners unconfirmed");
    // The AE86 and BRZ call +X left. Most other exports call it right.
    // Match by actual side while preserving both the axle and the donor winding.
    const leftX = Math.sign(sets[0][0].minMm[0]);
    if (!leftX || sets.some((set, i) => set.some(row =>
      [row.minMm, row.maxMm].some(point => Math.sign(point[0]) !== (i % 2 ? -leftX : leftX) ||
        Math.sign(point[2]) !== (i < 2 ? 1 : -1))))) return separate("ambiguous wheel coordinates");
    const cornerMm = sets.map(dimensions);
    return { ...candidate("four corner envelopes"), cornerMm, leftX,
      triangles: sets.flat().reduce((n,r) => n + r.triangles, 0) };
  }
  if (kind === "seat" && rows.some(r => r.sizeMm[0] > 900 || /seatbe$/i.test(r.material)))
    return { ...geometry, ...separate("seat bank, belt or upholstery") };
  if (rows.some(r => r.evidence === "shared mesh"))
    return { ...geometry, ...separate("shared material primitives") };
  return { ...geometry, ...candidate(rows.some(r => r.triangleRanges) ? "guarded triangle ranges" : "named geometry") };
}

async function inspect(bytes, id) {
  const doc = parseGlb(bytes), sha256 = digest(bytes);
  for (const item of [...doc.buffers ?? [], ...doc.images ?? []])
    if (item.uri && !item.uri.startsWith("data:")) throw Error("Expected a self-contained GLB");
  const loaded = await loadVehicleGeometry(bytes), meshes = primitives(loaded);
  const records = inventory(doc, sha256).filter(p => kinds.includes(p.kind));
  records.push(...steeringIslands(id, meshes));
  // Some imports name only a parent (e.g. a snorkel containing four intake meshes).
  // Inspect its real descendants. An empty named marker remains empty.
  for (const parent of records.filter(r => r.evidence === "assembly")) {
    const pending = [...doc.nodes[parent.node].children], visited = new Set();
    for (const node of pending) {
      if (visited.has(node)) continue;
      visited.add(node);
      const child = doc.nodes[node];
      pending.push(...child.children ?? []);
      const slots = doc.meshes?.[child.mesh]?.primitives ?? [];
      for (const [primitive, slot] of slots.entries()) {
        const existing = records.find(r => r.kind === parent.kind && r.node === node && r.primitive === primitive);
        const material = doc.materials?.[slot.material]?.name ?? "";
        const cooler = parent.kind === "intercooler" &&
          intercoolerInfo(child.name, doc.meshes[child.mesh].name, material, parent);
        if (existing) {
          if (cooler) Object.assign(existing, cooler, { assembly: parent.node });
          continue;
        }
        const count = doc.accessors[slot.indices ?? slot.attributes.POSITION].count;
        records.push({ kind: parent.kind, node, name: child.name ?? "", mesh: child.mesh, primitive,
          material, assembly: parent.node, ...cooler,
          evidence: slots.length > 1 ? "shared mesh" : "assembly component",
          triangles: (slot.mode ?? 4) === 4 ? count / 3 : null });
      }
    }
  }
  const parts = {};
  for (const kind of kinds) {
    const refs = records.filter(p => p.kind === kind).map(p => measure(p, meshes));
    if (refs.length) parts[kind] = { ...classify(kind, refs), refs };
  }
  return { scene: loaded.scene, asset: { sha256, bytes: bytes.length, source: id ? "catalog" : "private",
    outletCount: outlets[id]?.length, visible: visibleParts(loaded.scene), parts } };
}

export async function inspectPrivateDonor(bytes) {
  return (await inspect(bytes)).asset;
}

// Size screening only. Reuse the pilot limits. Scaling does not establish clearance.
export function compareParts(donor, host, kind) {
  if (donor.sha256 === host.sha256) return reject("same asset");
  const source = donor.parts[kind];
  if (!source || source.status === "rejected") return reject(source?.reason ?? "no donor geometry");
  const pipe = kind === "exhaust" || kind === "muffler";
  if (pipe && donor.outletCount && host.outletCount && donor.outletCount !== host.outletCount)
    return reject("outlet count mismatch");
  const target = host.parts[kind] ?? (pipe && (host.parts.muffler ?? host.parts.exhaust));
  if (!target || target.status === "rejected") return reject("no confirmed host geometry or mount");
  if (source.status === "needs-separation" || target.status === "needs-separation")
    return separate("isolate complete parts before fitting");
  if (kind === "intercooler") {
    if (!source.layout || source.layout === "unknown" || source.layout !== target.layout)
      return reject("unknown or incompatible intercooler layout");
    if (source.sizeMm.some((n, i) => n > target.sizeMm[i])) return reject("exceeds stock core envelope");
    if (!target.hasMount || !target.hasPipe) return reject("unconfirmed host mounting or charge piping");
    return candidate("check intake, pipe routing, grille visibility, bumper, radiator, fan and hood sweep");
  }
  if (kind === "tire" || kind === "steeringWheel") {
    const order = source.leftX === target.leftX ? [0,1,2,3] : [1,0,3,2];
    const ratios = kind === "tire" ?
      order.flatMap((from,i) => source.cornerMm[from].map((n,j) => target.cornerMm[i][j] / n)) :
      [target.sizeMm[0] / source.sizeMm[0]];
    const limit = kind === "tire" ? .10 : .20;
    if (ratios.some(r => !Number.isFinite(r) || r < 1 - limit || r > 1 + limit))
      return reject("outside pilot scale range");
    return { ...candidate("check clearance, articulation and mounting"),
      ...(kind === "tire" && { donorCorners: order.map(i => corners[i]) }), scaleRange: [Math.min(...ratios), Math.max(...ratios)] };
  }
  return candidate("confirm assembly, mount and clearance");
}

function sameCounts(a,b) {
  return a.submissions === b.submissions && a.triangles === b.triangles;
}

async function runPilots(ae86, brz) {
  const tires = previewAe86TiresOnBrz(ae86, brz);
  const buffers = [];
  let error = 0, reducedError = 0, compact;
  try {
    for (const { replacement, target, from } of tires.wheels) {
      const deviation = () => {
        const fit = new Box3().setFromObject(replacement, true);
        return 1000 * Math.max(fit.min.distanceTo(target.min), fit.max.distanceTo(target.max));
      };
      error = Math.max(error, deviation());
      const { reduced } = await reduceTire(from.geometry);
      buffers.push(reduced);
      replacement.geometry = reduced;
      reducedError = Math.max(reducedError, deviation());
    }
    compact = visibleParts(tires.root);
  } finally {
    tires.restore();
    for (const g of buffers) g.dispose();
  }
  if (!(error < .1 && reducedError < 3) || !sameCounts(visibleParts(tires.root), tires.before))
    throw Error("Tire envelope or restore failed");

  const steering = previewBrzWheelOnAe86(brz, ae86);
  const diameter = new Box3().setFromObject(steering.pivot, true).getSize(new Vector3()).x;
  steering.restore();
  if (!(Math.abs(diameter - steering.target.width) < .0001) || !sameCounts(visibleParts(steering.root), steering.before))
    throw Error("Steering diameter or restore failed");

  const tray = brzCargoStudy(brz);
  if (!tray) throw Error("BRZ cargo bay is occupied or unsupported");
  const before = visibleParts(brz), copy = brz.clone(true);
  copy.add(tray);
  const after = visibleParts(copy);
  tray.removeFromParent();
  tray.geometry.dispose();
  tray.material.dispose();
  if (!sameCounts(before, visibleParts(copy))) throw Error("Tray restore failed");
  return [
    { donor: "ae86", host: "brz", kind: "tire", status: "verified-static", reason: "four neutral tire envelopes", donorCorners: corners,
      before: tires.before, after: tires.after, maxErrorMm: error, compact, compactMaxErrorMm: reducedError },
    { donor: "brz", host: "ae86", kind: "steeringWheel", status: "verified-static",
      reason: "rim diameter with fixed column, includes separate stock exhaust",
      before: steering.before, after: steering.after, diameterMm: diameter * 1000, scale: steering.scale },
    { donor: "bottle-study", host: "brz", kind: "bottle", status: "verified-static",
      reason: "procedural tray and bottle in closed cargo bay", before, after },
  ];
}

export async function auditSwaps(privateFiles = []) {
  const assets = {}, pilots = [];
  let ae86;
  // Decode each vehicle once. Keep only the two pilot scenes together in memory.
  const priority = id => id === "ae86" ? 0 : id === "brz" ? 1 : 2;
  const inputs = [...roadModels].sort(([a],[b]) => priority(a) - priority(b));
  inputs.push(...privateFiles.map((file,i) => ["private-" + (i + 1), file]));
  for (const [id,path] of inputs) {
    if (id.startsWith("private-")) {
      assets[id] = await inspectPrivateDonor(await readFile(path));
      continue;
    }
    const { scene, asset } = await inspect(await readFile(path), id);
    assets[id] = asset;
    // The original inventory identifies these two unnamed parts by SHA-256.
    if (id === "ae86" && asset.parts.exhaust?.refs.some(p => p.triangleRanges)) ae86 = scene;
    if (id === "brz" && ae86 && [211,212,213].every(n =>
      asset.parts.steeringWheel?.refs.some(p => p.node === n && !p.issue && p.name.startsWith("Mesh128")))) {
      pilots.push(...await runPilots(ae86, scene));
      ae86 = undefined;
    }
  }
  if (pilots.length) assets["bottle-study"] = {
    source: "procedural", hashSource: "garage-fittings.mjs", sha256: digest(await readFile(new URL("./garage-fittings.mjs", import.meta.url))),
    parts: { bottle: candidate("BRZ cargo study") },
  };
  const matrix = [];
  for (const [id,donor] of Object.entries(assets)) {
    for (const [host] of roadModels) {
      if (host === id) continue;
      for (const kind of Object.keys(donor.parts)) {
        const pilot = pilots.find(p => p.host === host && p.donor === id && p.kind === kind);
        matrix.push(pilot ?? { donor: id, host, kind, ...compareParts(donor, assets[host], kind) });
      }
    }
  }
  const summary = Object.fromEntries(kinds.map(kind => [kind, { "verified-static": 0, candidate: 0, "needs-separation": 0, rejected: 0 }]));
  for (const row of matrix) summary[row.kind][row.status]++;
  return { schema: 1, scope: "Offline neutral geometry only. Mesh submissions exclude renderer passes, textures and frame times.",
    corners, assets, matrix, summary };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  console.log(JSON.stringify(await auditSwaps(process.argv.slice(2)), null, 2));
