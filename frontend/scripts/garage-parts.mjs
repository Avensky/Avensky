// Offline inventory only. Never import a donor car into a live driving bundle.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import catalog from "../src/vehicles/generated/assetCatalog.json" with { type: "json" };

const matches = {
  bottle: /nitro(?:us)?|(?:^|[^a-z])(?:nos|n2o)(?:[^a-z]|$)|bottle/i,
  gauge: /gauge|tachometer|speedometer|boost.?meter|oil.?(press|temp)|dial.?face/i,
  seat: /seat|recaro|sparco|bucket.?chair/i,
  tire: /tyre|tire/i,
  wheel: /wheel|(?:^|[^a-z])rim(?:[^a-z]|$)/i,
  cage: /roll.?cage|roll.?bar|safety.?cage/i,
  snorkel: /snork[el]+|raised.?intake/i,
  glass: /wind.?screen|wind.?shield|window|roof.?glass|glass/i,
  trunk: /trunk|tail.?gate|boot.?lid/i,
};

export function parseGlb(bytes) {
  if (bytes.toString("ascii", 0, 4) !== "glTF" || bytes.readUInt32LE(4) !== 2 ||
      bytes.readUInt32LE(8) !== bytes.length || bytes.toString("ascii", 16, 20) !== "JSON")
    throw Error("Expected a complete GLB 2.0 file. Check Git LFS hydration.");
  const end = 20 + bytes.readUInt32LE(12);
  if (end > bytes.length) throw Error("Truncated GLB JSON");
  return JSON.parse(bytes.toString("utf8", 20, end));
}

// Record primitive and anchor evidence independently. A material name alone
// does not establish a detachable object or a working mechanism.
export function inventory(gltf) {
  const { nodes = [], meshes = [], materials = [], accessors = [] } = gltf;
  const records = [];
  for (const [nodeIndex, node] of nodes.entries()) {
    const mesh = meshes[node.mesh];
    const slots = mesh?.primitives ?? [null];
    for (const [primitive, slot] of slots.entries()) {
      const material = materials[slot?.material];
      const names = [node.name, mesh?.name, material?.name].filter(Boolean).join(" ");
      for (const [kind, pattern] of Object.entries(matches)) {
        if (!pattern.test(names)) continue;
        if (kind === "seat" && /seat.?belt|seat.?rail/i.test(names)) continue;
        if (kind === "wheel" && /steering|wheel.?arch|wheel.?well/i.test(names)) continue;
        if (kind === "glass" && /lamp|mirror|wiper|lens|frame|light|surround|glass.?surr|red.?glass|amber.?glass/i.test(names)) continue;
        const count = slot ? accessors[slot.indices ?? slot.attributes.POSITION]?.count : null;
        records.push({
          kind, node: nodeIndex, name: node.name ?? "", mesh: node.mesh ?? null,
          primitive: slot ? primitive : null, material: material?.name ?? "",
          evidence: !slot ? (node.children?.length ? "assembly" : "anchor only") :
            node.skin !== undefined ? "skinned" : slots.length > 1 ? "shared mesh" : "mesh candidate",
          triangles: count != null && (slot.mode ?? 4) === 4 ? count / 3 : null,
          baseColorImage: gltf.textures?.[material?.pbrMetallicRoughness?.baseColorTexture?.index]?.source ?? null,
        });
      }
    }
  }
  return records;
}

export async function scan(path) {
  const bytes = await readFile(path);
  return { sha256: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length, parts: inventory(parseGlb(bytes)) };
}

export const roadModels = Object.entries(catalog.assets)
  .filter(([, asset]) => asset.group === "land" && asset.subgroup !== "armored")
  .map(([id, asset]) => [id, new URL("../public" + asset.model, import.meta.url)]);

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = process.argv.slice(2);
  const targets = files.length ? files.map((path, index) => ["input-" + (index + 1), path]) :
    roadModels;
  const report = {};
  for (const [id, path] of targets) {
    try { report[id] = await scan(path); }
    catch (error) {
      report[id] = { unavailable: error.code ?? error.message };
      process.exitCode = 1;
    }
  }
  console.log(JSON.stringify(report, null, 2));
}
