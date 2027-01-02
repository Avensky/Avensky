import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { isAssetPath, radioAssetPath } from "../src/assets/assetPaths.ts";

export const root = fileURLToPath(new URL("../../", import.meta.url));
export const publicRoot = new URL("../public/", import.meta.url);
export const releaseOutput = new URL("../.asset-release/staging.json", import.meta.url);
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const sha256 = /^[a-f0-9]{64}$/;

function git(args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" });
}

export function localAsset(path) {
  return new URL(path.slice(1).split("/").map(encodeURIComponent).join("/"), publicRoot);
}

// A retired LFS pointer is replaced by a Git-tracked source pin. Compare it to
// the independently approved private catalog before hydration or release use.
export function fleetSourcePins(approved, rows = JSON.parse(
  readFileSync(new URL("./fleet-cloud-only.json", import.meta.url), "utf8"))) {
  if (!Array.isArray(rows)) throw Error("Invalid fleet source policy");
  const pins = {};
  for (const row of rows) {
    const path = row?.url;
    if (typeof path !== "string" || !/^\/models\/vehicles\/(?:[a-z0-9-]+\/){3}[a-z0-9-]+\.glb$/.test(path)
        || Object.hasOwn(pins, path) || !sha256.test(row.sha256)
        || !Number.isSafeInteger(row.size) || row.size < 20
        || approved[path]?.sha256 !== row.sha256 || approved[path]?.size !== row.size)
      throw Error("Invalid or conflicting fleet source pin: " + String(path));
    pins[path] = { sha256: row.sha256, size: row.size };
  }
  return pins;
}

// Preserve the source inventory across LFS retirement, including the prebuilt
// metadata fingerprint. A private pin cannot shadow a tracked model.
export function trackedAssets() {
  const tracked = git(["ls-files", "-z", "--", "frontend/public/models", "frontend/public/textures"])
    .split("\0").map(file => file.slice("frontend/public".length)).filter(isAssetPath);
  const lfs = new Map(JSON.parse(git(["lfs", "ls-files", "--json"])).files.map(file => [
    file.name, { sha256: file.oid, size: file.size },
  ]));
  const assets = Object.fromEntries(tracked.sort().map(path => {
    const pointer = lfs.get("frontend/public" + path);
    if (pointer) return [path, pointer];
    if (path.endsWith(".glb")) throw new Error("Expected a Git LFS entry for " + path);
    const bytes = readFileSync(localAsset(path));
    return [path, { sha256: digest(bytes), size: bytes.length }];
  }));
  for (const [path, pin] of Object.entries(fleetSourcePins(approvedPrivateAssets()))) {
    if (Object.hasOwn(assets, path)) throw Error("Cloud-only vehicle still tracked by Git: " + path);
    assets[path] = pin;
  }
  return assets;
}

export function sealRelease({ assets, previews = {}, wardrobeRevisions = [] }) {
  const contents = {
    version: 1,
    environment: "staging",
    assets: Object.fromEntries(Object.entries(assets).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)),
    previews: Object.fromEntries(Object.entries(previews).sort()),
    wardrobeRevisions: [...wardrobeRevisions].sort(),
  };
  return { ...contents, id: digest(JSON.stringify(contents)) };
}

export function validateRelease(release) {
  if (release?.version !== 1 || release.environment !== "staging"
    || !release.assets || typeof release.assets !== "object" || Array.isArray(release.assets)
    || !release.previews || typeof release.previews !== "object" || Array.isArray(release.previews)
    || !Array.isArray(release.wardrobeRevisions) || !release.wardrobeRevisions.every(id => typeof id === "string")) {
    throw new Error("Invalid staging asset release");
  }
  for (const [path, entry] of Object.entries(release.assets)) {
    if (!isAssetPath(path) || !sha256.test(entry?.sha256) || !Number.isSafeInteger(entry.size) || entry.size <= 0) {
      throw new Error("Invalid staging manifest entry for " + path);
    }
  }
  for (const [model, url] of Object.entries(release.previews)) {
    if (!/^[a-z0-9-]+$/.test(model) || typeof url !== "string"
      || !url.startsWith("/models/heroes-generated/") || !release.assets[url]?.sha256) {
      throw new Error("Invalid staging vehicle preview for " + model);
    }
  }
  const sealed = sealRelease(release);
  if (sealed.id !== release.id) throw new Error("Staging asset release digest does not match its contents");
  return sealed;
}

export function readRelease(file) {
  return validateRelease(JSON.parse(readFileSync(file, "utf8")));
}

const metadataInputs = [
  "frontend/scripts/build-heroes-vehicle-previews.mjs",
  "frontend/scripts/build-harbor-facades.mjs",
  "frontend/scripts/build-character-lods.mjs",
  "frontend/scripts/build-wardrobe-pieces.mjs",
  "frontend/scripts/pack-portrait-geometry.mjs",
  "frontend/scripts/character-model-paths.mts",
  "frontend/src/game/characters/underbustFit.ts",
  "frontend/src/game/characters/wardrobeSurface.ts",
  "frontend/src/world/facades/wallGeometry.ts",
  "frontend/src/world/facades/wallPanels.json",
  "avenlab-server/src/assets/blocks/streaming_endless_city_colliders.json",
  "frontend/scripts/discover-wardrobe-garments.mts",
  "packages/wardrobe-catalog/character-wardrobe.json",
  "packages/wardrobe-catalog/character-garments.json",
  "packages/wardrobe-catalog/discovered-wardrobe-garments.json",
  "frontend/package-lock.json",
];

export function textDigest(path) {
  return digest(readFileSync(new URL(path, new URL("../../", import.meta.url)), "utf8").replaceAll("\r\n", "\n"));
}

export function metadataRevision(assets) {
  return digest(JSON.stringify([sealRelease({ assets }).id, metadataInputs.map(textDigest)]));
}

function baseStagingRelease(prebuiltFile, assets) {
  if (!prebuiltFile) return sealRelease({ assets });
  const prebuilt = JSON.parse(readFileSync(prebuiltFile, "utf8"));
  if (prebuilt.source !== metadataRevision(assets)) {
    throw new Error("Prebuilt asset metadata is stale. Regenerate it with npm --prefix frontend run assets:prepare");
  }
  const release = validateRelease(prebuilt.release);
  for (const [path, entry] of Object.entries(assets)) {
    if (release.assets[path]?.sha256 !== entry.sha256 || release.assets[path]?.size !== entry.size) {
      throw new Error("Prebuilt metadata disagrees with Git LFS for " + path);
    }
  }
  return release;
}

/**
 * A checked-in registry determines every approved private asset in staging.
 * Adding a new pack means adding its metadata catalog, never an Actions variable.
 * Catalogs store paths, hashes and lengths only; the GLB bytes stay in private S3.
 */
export function collectApprovedPrivateAssets(catalogs) {
  if (!Array.isArray(catalogs) || !catalogs.length) throw new Error("Expected approved private asset catalogs");
  const assets = {};
  for (const catalog of catalogs) {
    if (catalog === null || typeof catalog !== "object") throw new Error("Invalid private asset catalog");
    const entries = Array.isArray(catalog)
      ? catalog.map(item => [item?.url, item])
      : Object.entries(catalog);
    for (const [path, entry] of entries) {
      if (!isAssetPath(path) || !sha256.test(entry?.sha256)
        || !Number.isSafeInteger(entry.size) || entry.size <= 0) {
        throw new Error("Invalid private asset metadata for " + String(path));
      }
      const existing = assets[path];
      if (existing && (existing.sha256 !== entry.sha256 || existing.size !== entry.size)) {
        throw new Error("Conflicting approved private asset metadata for " + path);
      }
      assets[path] = { sha256: entry.sha256, size: entry.size };
    }
  }
  return assets;
}

export function approvedPrivateAssets() {
  const files = JSON.parse(readFileSync(new URL("./staging-private-asset-catalogs.json", import.meta.url), "utf8"));
  if (!Array.isArray(files) || !files.length || new Set(files).size !== files.length) {
    throw new Error("Invalid private asset catalog registry");
  }
  const catalogs = files.map(path => {
    if (typeof path !== "string"
      || !/^(?:frontend\/scripts|packages\/wardrobe-catalog)\/[a-z0-9_./-]+\.json$/.test(path)
      || path.split("/").some(part => part === "." || part === "..")) {
      throw new Error("Unsafe private asset catalog path: " + String(path));
    }
    return JSON.parse(readFileSync(new URL("../../" + path, import.meta.url), "utf8"));
  });
  return collectApprovedPrivateAssets(catalogs);
}

// Keep fleet-only tools independent of the station catalog.
function stagingRecordings() {
  // Reuse the recording manifest without exposing source URLs in the release.
  const media = JSON.parse(readFileSync(new URL("./radio-media.json", import.meta.url), "utf8"));
  const pins = digest(media.map(row => row.sha256).join(""));
  if (media.length !== 90 || pins !== "68883ca4241b2c69c85d9fd1fca6b4dceb92a9fa91c6d9aa7ba325ae82d2cd5c" ||
      media.reduce((sum, row) => sum + row.bytes, 0) !== 433356275) {
    throw new Error("Verify the new private radio catalog before activating it");
  }
  return media.map(({ file, sha256, bytes }) => {
    if (!/^[a-z0-9-]+-[a-f0-9]{12}\.(mp3|m4a)$/.test(file) || !file.includes("-" + sha256.slice(0, 12) + ".")) {
      throw new Error("Invalid radio recording name");
    }
    return { url: radioAssetPath(file), sha256, size: bytes };
  });
}

// The original remains the LFS, offline hydration and garage-fit input. Only
// newly sealed staging releases use the reviewed, lossless Mini derivative.
// This is deliberately one fixed URL, never an arbitrary override registry.
const miniPath = "/models/vehicles/land/compact-cars/mini/model.glb";
const miniInput = { sha256: "b4bf7b1a364ce35d1f538b427bdb861935609afad01ac7704b00c6668098d93d", size: 15968192 };
const miniOutput = { sha256: "94e73a3770b3b8b393d3d4014cb3b53c77d633ca4ed6ee61c8635f3056415013", size: 15579372 };
const matches = (entry, pin) => entry?.sha256 === pin.sha256 && entry?.size === pin.size;

// Keep the original catalog, portrait indices and source objects intact.
// Only a newly sealed release retires these exact five runtime paths.
const ae86Hero = "/models/vehicles/land/sports-cars/ae86/model.glb";
const ae86Runtime = {
  [ae86Hero]: { size: 2622332, sha256: "0094d8bfd5a4cdf720d633c1857e6c29f5e4e4e9a89316e9404d94d45d90bdf8" },
  "/models/vehicles/land/sports-cars/ae86-pandem/model.glb":
    { size: 903372, sha256: "0bda14961168415b0ac10ebf9015e71709523282fd58436ee175d5e3df9529e4" },
  "/models/vehicles/land/sports-cars/ae86-mesa/model.glb":
    { size: 429272, sha256: "77387294142058a79a34afa4df9056e55f0502ef75660527113a1c18369e548f" },
};
const ae86Trials = [
  "/models/staging-evaluation/vehicles/normalized/trueno-ae86-1985.glb",
  "/models/staging-evaluation/vehicles/normalized/trueno-ae86-project-d.glb",
  "/models/staging-evaluation/vehicles/normalized/trueno-ae86-pandem-v1.glb",
  "/models/staging-driving/trueno-ae86-project-d-2k.glb",
  "/models/staging-driving/trueno-ae86-1985-lossless.bin",
];

export function sealStagingFleet(release, tracked, approved, receipt, catalog) {
  // Validate every existing overlap before selecting a runtime representation.
  for (const [path, entry] of Object.entries(approved)) {
    const existing = release.assets[path];
    if (existing && (existing.sha256 !== entry.sha256 || existing.size !== entry.size)) {
      throw new Error("Approved private asset conflicts with tracked release for " + path);
    }
  }
  if (catalog?.assets?.mini?.model !== miniPath || receipt?.url !== miniPath ||
      ![tracked[miniPath], approved[miniPath], release.assets[miniPath], receipt?.source].every(entry => matches(entry, miniInput))) {
    throw new Error("Mini source or catalog does not match the verified input");
  }
  if (!matches(receipt?.derived, miniOutput) || miniOutput.size >= miniInput.size ||
      receipt.published !== true || receipt.readbackVerified !== true || receipt.publishRun !== 52442688431 ||
      receipt.dryRun !== 52442503798 ||
      receipt.imageSha256 !== "55a9b55306c40675fd99ed2d35aef88f89cadb63a604e80d1978611c33518145" ||
      receipt.canonicalImage !== 2 || receipt.duplicateImage !== 4 ||
      receipt.sourceViews !== 184 || receipt.derivedViews !== 183 || receipt.removedBinBytes !== 388764) {
    throw new Error("Mini derivative receipt does not match the verified output");
  }
  if (catalog.assets.ae86?.model !== ae86Hero || !matches(tracked[ae86Hero], ae86Runtime[ae86Hero]) ||
      !Object.entries(ae86Runtime).every(([url, pin]) => matches(approved[url], pin))) {
    throw Error("AE86 hero or parts do not match the verified release inputs");
  }
  const assets = { ...release.assets, ...approved, [miniPath]: { ...miniOutput } };
  for (const url of ae86Trials) {
    if (!approved[url] || tracked[url]) throw Error("Expected the original private AE86 source catalog for " + url);
    delete assets[url];
  }
  return validateRelease(sealRelease({ ...release, assets }));
}

export function stagingRelease(prebuiltFile) {
  const tracked = trackedAssets();
  const release = baseStagingRelease(prebuiltFile, tracked);
  const approved = collectApprovedPrivateAssets([approvedPrivateAssets(), stagingRecordings()]);
  const receipt = JSON.parse(readFileSync(new URL("./staging-mini-receipt.json", import.meta.url), "utf8"));
  const catalog = JSON.parse(readFileSync(new URL("../src/vehicles/generated/assetCatalog.json", import.meta.url), "utf8"));
  return sealStagingFleet(release, tracked, approved, receipt, catalog);
}

export function localGlbEntry(path) {
  const file = localAsset(path);
  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) throw new Error("Missing prebuilt asset " + path);
  const bytes = readFileSync(file);
  if (bytes.length < 20 || bytes.toString("ascii", 0, 4) !== "glTF"
    || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length) throw new Error("Expected GLB bytes for " + path);
  return { sha256: digest(bytes), size: bytes.length };
}
