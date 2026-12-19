/** Read-only coastal transfer and optional recovered river-tree image audit. */
import { textureRoles } from "./texture_roles.mjs";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const pilotLimit = 2 * 1024 * 1024; // MAX_REGIONAL_MODEL_BYTES in regionalManifest.ts
const pair = ["Birch 1", "Pine 3"];
const readJSON = path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

export function catalogAudit(catalog, dependencies, limit = pilotLimit) {
  if (!Number.isSafeInteger(limit) || limit <= 0 || !dependencies.length) throw Error("Invalid pilot budget or dependencies");
  const trees = catalog.filter(r => r.family === "Animated trees");
  const sizes = new Map(), urls = new Set(), groups = new Map();
  for (const r of [...dependencies, ...trees]) {
    if (!/^[0-9a-f]{64}$/.test(r.sha256) || !Number.isSafeInteger(r.size) || r.size <= 0 ||
        typeof r.url !== "string" || !r.url || urls.has(r.url) ||
        (sizes.has(r.sha256) && sizes.get(r.sha256) !== r.size)) throw Error("Ambiguous asset identity or byte count");
    sizes.set(r.sha256, r.size);
    urls.add(r.url);
  }
  for (const r of trees) {
    if (!r.label || !Number.isSafeInteger(r.lod) || r.lod < 0 ||
        !/^\/models\/staging-evaluation\/world\/trees\/[\w-]+\/[\w-]+\/lod\d+\.glb$/.test(r.url) ||
        !r.url.endsWith("/lod" + r.lod + ".glb")) throw Error("Unexpected tree LOD identity");
    if (!groups.has(r.label)) groups.set(r.label, []);
    groups.get(r.label).push(r);
  }
  const sum = rows => rows.reduce((n, r) => n + r.size, 0);
  const total = rows => [...new Set(rows.map(r => r.sha256))].reduce((n, id) => n + sizes.get(id), 0);
  const variants = [...groups].map(([label, levels]) => {
    levels.sort((a,b) => a.lod - b.lod);
    const dir = r => r.url.slice(0, r.url.lastIndexOf("/"));
    if (levels.some((r, i) => r.lod !== i || dir(r) !== dir(levels[0])))
      throw Error("Missing, duplicated or conflicting tree LOD");
    const far = levels.at(-1), near = levels[0];
    const outages = levels.map((failed, i) => {
      // This is registered-candidate coverage, not a runtime selection policy.
      // Prefer the next coarser file for a lost near/middle member; the most
      // distant member can only name its nearest finer registered alternate.
      const alternate = levels[i + 1] ?? levels[i - 1];
      return { failedLod: failed.lod,
        ...(alternate ? { alternateLod: alternate.lod,
          direction: alternate.lod > failed.lod ? "coarser" : "finer",
          alternateBytes: alternate.size,
          byteDelta: alternate.size - failed.size,
          overBudgetBytes: Math.max(0, sum(dependencies) + alternate.size - limit) } : {}) };
    });
    return { label, levels: levels.length, nearBytes: near.size, farBytes: far.size,
      reductionBytes: near.size - far.size, farOverBudgetBytes: Math.max(0, sum(dependencies) + far.size - limit),
      outages };
  });
  if (pair.some(label => groups.get(label)?.length !== 3)) throw Error("Expected all six river LODs");
  const river = pair.flatMap(label => groups.get(label));
  const baseline = sum(dependencies);
  const outages = variants.flatMap(v => v.outages);
  const covered = outages.filter(row => row.alternateLod !== undefined);
  return {
    basis: "catalog_only", limit, baseline, remaining: limit - baseline,
    designs: groups.size, files: trees.length, distinctFileBytes: total(trees),
    smallestFileBytes: Math.min(...trees.map(r => r.size)),
    farDesignsWithinBudget: variants.filter(v => v.farOverBudgetBytes === 0).length,
    singleFileOutages: { scenarios: outages.length, covered: covered.length,
      uncovered: outages.length - covered.length,
      coarser: covered.filter(row => row.direction === "coarser").length,
      finer: covered.filter(row => row.direction === "finer").length,
      withinBudget: covered.filter(row => row.overBudgetBytes === 0).length,
      worstAddedBytes: Math.max(0, ...covered.map(row => row.byteDelta)),
      worstOverBudgetBytes: Math.max(0, ...covered.map(row => row.overBudgetBytes)) },
    river: { rosterSha256: sha(JSON.stringify(river.map(r => [r.label, r.lod, r.url, r.size, r.sha256]))),
      allUniqueBytes: total(river), nearBytes: total(pair.map(k => groups.get(k)[0])),
      farBytes: total(pair.map(k => groups.get(k).at(-1))) },
    variants
  };
}

// Count physical ranges once even when several image definitions share a view.
// This deliberately measures encoded bytes only, without inferring GPU compatibility.
export function embeddedImages(bytes, row, roles) {
  if (bytes.length !== row.size || sha(bytes) !== row.sha256) throw Error("Unverified tree bytes");
  if (bytes.length < 28 || bytes.readUInt32LE(0) !== 0x46546c67 || bytes.readUInt32LE(4) !== 2 ||
      bytes.readUInt32LE(8) !== bytes.length || bytes.readUInt32LE(16) !== 0x4e4f534a)
    throw Error("Invalid GLB header");
  const offset = 20 + bytes.readUInt32LE(12);
  if (offset % 4 || offset + 8 > bytes.length || bytes.readUInt32LE(offset + 4) !== 0x004e4942 ||
      bytes.readUInt32LE(offset) !== bytes.length - offset - 8 || bytes.length % 4)
    throw Error("Invalid GLB chunk layout");
  const model = JSON.parse(bytes.toString("utf8", 20, offset));
  const binary = bytes.subarray(offset + 8);
  const length = model.buffers?.[0]?.byteLength;
  if (model.buffers?.length !== 1 || "uri" in model.buffers[0] || !Number.isSafeInteger(length) ||
      length < 1 || length > binary.length || binary.length - length > 3)
    throw Error("Expected one embedded buffer");
  if (!Array.isArray(model.images) || !model.images.length) throw Error("Missing river tree images");
  for (const texture of model.textures ?? []) {
    const refs = [texture, ...Object.values(texture.extensions ?? {})].filter(item => "source" in item);
    if (!refs.length || refs.some(({source}) => !Number.isInteger(source) || source < 0 || source >= model.images.length))
      throw Error("Missing texture image");
  }
  const ranges = new Map();
  const references = [];
  for (const img of model.images) {
    if ("uri" in img || !Number.isSafeInteger(img.bufferView) || img.bufferView < 0)
      throw Error("Expected embedded image");
    const view = model.bufferViews?.[img.bufferView];
    const start = view?.byteOffset ?? 0, size = view?.byteLength;
    if (view?.buffer !== 0 || !Number.isSafeInteger(start) || start < 0 ||
        !Number.isSafeInteger(size) || size <= 0 || start + size > length)
      throw Error("Invalid image range");
    const key = start + ":" + size;
    references.push(key);
    ranges.set(key, { start, size });
  }
  let end = 0;
  const images = [...ranges.values()].sort((a,b) => a.start - b.start).map(({start, size}) => {
    if (start < end) throw Error("Overlapping image ranges");
    end = start + size;
    const digest = sha(binary.subarray(start, end));
    ranges.get(start + ":" + size).digest = digest;
    return { digest, size };
  });
  roles?.add(model, references.map(key => ranges.get(key).digest));
  return images;
}

export function imageAudit(rows, read, { compareBindings = false } = {}) {
  const roles = compareBindings ? textureRoles() : undefined;
  const files = new Set(), payloads = new Map();
  let storedBytes = 0, ranges = 0;
  for (const row of rows) {
    const images = embeddedImages(read(row), row, files.has(row.sha256) ? undefined : roles);
    if (files.has(row.sha256)) continue;
    files.add(row.sha256);
    for (const {digest, size} of images) {
      payloads.set(digest, size);
      storedBytes += size;
      ranges++;
    }
  }
  const distinctBytes = [...payloads.values()].reduce((a,b) => a+b, 0);
  return { verifiedFiles: files.size, ranges, distinctImages: payloads.size, storedBytes,
    distinctBytes, repeatedBytes: storedBytes - distinctBytes, ...(roles && { bindings: roles.summary() }) };
}

export function audit(root) {
  const catalog = readJSON("../../frontend/scripts/staging-world-models.json");
  const route = readJSON("../../frontend/tests/fixtures/regional-coastal-route.json");
  const report = catalogAudit(catalog, route.regional_manifest.asset_dependencies);
  if (!root) return report;
  const directory = realpathSync(root);
  const rows = catalog.filter(r => r.family === "Animated trees" && pair.includes(r.label));
  const images = imageAudit(rows, row => {
    const path = realpathSync(resolve(directory, row.url.slice(1)));
    const rel = relative(directory, path);
    if (rel.startsWith("..") || isAbsolute(rel) || !statSync(path).isFile() || statSync(path).size !== row.size)
      throw Error("Invalid local tree");
    return readFileSync(path);
  }, { compareBindings: true });
  report.riverImages = { ...images, rosterSha256: report.river.rosterSha256 };
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length > 3) throw Error("Unexpected input");
    console.log(JSON.stringify(audit(process.argv[2]), null, 2));
  } catch {
    console.error("Tree audit failed. Check catalog identity, coastal dependencies and all six recovered GLBs locally.");
    process.exitCode = 1;
  }
}
