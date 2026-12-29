// Offline inventory only. Never import a donor car into a live driving bundle.
import { exteriorReport } from "./fleet-textures.mjs";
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
  steeringWheel: /steer(?:ing)?[_. -]*wheel|wheel[_. -]*steering/i,
  muffler: /muffler|silencer|back[_. -]*box/i,
  exhaust: /exhaust|tail[_. -]*pipe|cat[_. -]*back/i,
  intercooler: /(?:^|[^a-z])(?:inter[_. -]*cooler|charge[_. -]*air[_. -]*cooler|[fts]mic)(?:[^a-z]|$)/i,
  cage: /roll.?cage|roll.?bar|safety.?cage/i,
  snorkel: /snork[el]+|raised.?intake/i,
  glass: /wind.?screen|wind.?shield|window|roof.?glass|glass/i,
  trunk: /trunk|tail.?gate|boot.?lid/i,
};

// Split CamelCase while keeping acronyms like FMIC intact.
function label(name = "") {
  return name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2");
}

export function intercoolerInfo(node, mesh, material, parent) {
  const objects = [node, mesh].map(label);
  const named = objects.some(name => matches.intercooler.test(name));
  if (!named && !parent && !matches.intercooler.test(label(material))) return null;
  // A material can identify a lead, but cannot establish a mounting position.
  const objectNames = objects.join(" ").replaceAll("_", " ");
  const layouts = [
    /\bfmic\b|front[. -]*mount/i.test(objectNames) && "front",
    /\btmic\b|top[. -]*mount/i.test(objectNames) && "top",
    /\bsmic\b|side[. -]*mount/i.test(objectNames) && "side",
    parent?.layout !== "unknown" && parent?.layout,
  ].filter(Boolean);
  const layout = new Set(layouts).size === 1 ? layouts[0] : "unknown";
  const names = objectNames + " " + label(material);
  const component = names.replace(/(?:front|top|side)[. -]*mount(?:ed)?/ig, "");
  const role = /radiator|oil[_. -]*cooler|decal|sticker|logo|grille?|cover|guard|badge|shroud|fan|tank|sensor|bolt/i.test(names) ? "other" :
    /pipe|piping|hose|coupler|duct|inlet|outlet|tube/i.test(names) ? "pipe" :
    /bracket|mount|support/i.test(component) ? "mount" :
    named || (parent && objects.some(n => /core/i.test(n))) ? "core" : "unconfirmed";
  return { role, layout };
}

// These two exports lack usable names for the actual parts. Only annotate
// known bytes. A different model with a Mesh128 or Trim2 is not evidence.
const ae86 = "0094d8bfd5a4cdf720d633c1857e6c29f5e4e4e9a89316e9404d94d45d90bdf8";
const brz = "3f6b5f2ebd6c5bbf7f1badfcc6d4d04e4b97d229dcbfe578516a1df0ece06f9d";
export const ae86ExhaustRanges = [[0, 4297], [29885, 29888]];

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
export function inventory(gltf, sha256) {
  const { nodes = [], meshes = [], materials = [], accessors = [] } = gltf;
  const records = [];
  for (const [nodeIndex, node] of nodes.entries()) {
    const mesh = meshes[node.mesh];
    const slots = mesh?.primitives ?? [null];
    for (const [primitive, slot] of slots.entries()) {
      const material = materials[slot?.material];
      const names = [node.name, mesh?.name, material?.name].filter(Boolean).join(" ");
      const cooler = intercoolerInfo(node.name, mesh?.name, material?.name);
      const texture = gltf.textures?.[material?.pbrMetallicRoughness?.baseColorTexture?.index];
      for (const [kind, pattern] of Object.entries(matches)) {
        const island = kind === "exhaust" && sha256 === ae86 && node.name === "Body" && material?.name === "Trim2.002";
        const rim = kind === "steeringWheel" && sha256 === brz && [211, 212, 213].includes(nodeIndex);
        if (kind === "intercooler" ? !cooler : !island && !rim && !pattern.test(names)) continue;
        if (kind === "seat" && /seat.?belt|seat.?rail/i.test(names)) continue;
        if (kind === "wheel" && /steer|wheel.?arch|wheel.?well/i.test(names)) continue;
        if (kind === "exhaust" && matches.muffler.test(names)) continue;
        if (kind === "glass" && /lamp|mirror|wiper|lens|frame|light|surround|glass.?surr|red.?glass|amber.?glass/i.test(names)) continue;
        const count = slot ? accessors[slot.indices ?? slot.attributes.POSITION]?.count : null;
        records.push({
          kind, node: nodeIndex, name: node.name ?? "", mesh: node.mesh ?? null,
          ...(kind === "intercooler" && { ...cooler, role: slot ? cooler.role : node.children?.length ? "assembly" : "marker" }),
          primitive: slot ? primitive : null, material: material?.name ?? "",
          evidence: island ? "mesh island" : !slot ? (node.children?.length ? "assembly" : "anchor only") :
            node.skin !== undefined ? "skinned" : slots.length > 1 ? "shared mesh" : "mesh candidate",
          triangles: island ? ae86ExhaustRanges.reduce((n, [a,b]) => n + b - a, 0) :
            count != null && (slot.mode ?? 4) === 4 ? count / 3 : null,
          ...(island && { triangleRanges: ae86ExhaustRanges }),
          baseColorImage: texture?.extensions?.EXT_texture_webp?.source ??
            texture?.extensions?.KHR_texture_basisu?.source ?? texture?.source ?? null,
        });
      }
    }
  }
  return records;
}

export async function scan(path) {
  const bytes = await readFile(path);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const doc = parseGlb(bytes);
  return { sha256, bytes: bytes.length, parts: inventory(doc, sha256), exterior: exteriorReport(doc) };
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
