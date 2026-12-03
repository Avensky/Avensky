import { readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";

const publicRoot = new URL("../public/", import.meta.url);
const sourceRoot = new URL("../src/public/", import.meta.url);
const characterPath = "models/characters/";
const villagerPath = characterPath + "villager/";
type CharacterModelKind = "garage" | "portrait" | "full";

export function hasCharacterModel(path: URL) {
  // A Git LFS pointer is a short text file. It cannot be parsed as a GLB.
  const info = statSync(path, { throwIfNoEntry: false });
  return Boolean(info?.isFile() && info.size >= 256);
}

/** The original compact hood has an open back skirt and missing shoulder faces.
 * Skip that particular export so the tier resolver uses the complete gown. */
export function hasCompleteGarmentPanels(id: string, file: URL, releaseSha?: string) {
  if (id !== "medieval-05") return true;
  const digest = releaseSha ?? createHash("sha256").update(readFileSync(file)).digest("hex");
  return digest !== "78fa44841c3624970cfab109f820616d39f45ae9d0be1c83c238fce7683fe157";
}

function wardrobeRevisionSignature(path: URL) {
  if (!hasCharacterModel(path)) return;
  try {
    const bytes = readFileSync(path);
    const jsonEnd = 20 + bytes.readUInt32LE(12);
    if (bytes.toString("ascii", 0, 4) !== "glTF" || bytes.readUInt32LE(4) !== 2
      || bytes.readUInt32LE(8) !== bytes.length || bytes.readUInt32LE(16) !== 0x4e4f534a || jsonEnd > bytes.length) return;
    const model: {
      nodes: { name?: string; mesh?: number; skin?: number }[];
      skins: { joints: number[]; inverseBindMatrices?: number }[];
      meshes: { primitives: { attributes: Record<string, number> }[] }[];
      accessors: { min?: number[]; max?: number[] }[];
    } = JSON.parse(bytes.toString("utf8", 20, jsonEnd));
    const garments = model.nodes.filter(node => node.mesh !== undefined).map(({ name, mesh, skin }) => {
      const primitives = mesh === undefined ? undefined : model.meshes[mesh]?.primitives;
      const rig = skin === undefined ? undefined : model.skins?.[skin];
      if (!name || !rig || rig.inverseBindMatrices === undefined || !primitives?.length || primitives.some(({ attributes }) =>
        attributes.POSITION === undefined || attributes.JOINTS_0 === undefined || attributes.WEIGHTS_0 === undefined)) return;
      const positions = primitives.map(({ attributes }) => model.accessors[attributes.POSITION]);
      const bottom = Math.min(...positions.map(accessor => accessor?.min?.[1] ?? NaN));
      const top = Math.max(...positions.map(accessor => accessor?.max?.[1] ?? NaN));
      if (!Number.isFinite(bottom) || !Number.isFinite(top) || top <= bottom) return;
      const joints = rig.joints.map(joint => model.nodes[joint]?.name);
      return { name: name.replace(/\.\d{3}$/, ""), joints, bottom, top };
    });
    const joints = garments[0]?.joints;
    if (joints?.length && joints.every(Boolean) && garments.every(garment => garment?.joints.length === joints.length
      && garment.joints.every((joint, i) => joint === joints[i]))) return { garments, joints, bytes };
  } catch {
    // A revision can be missing its rig or be an incomplete export.
  }
}

export function hasCompatibleWardrobeRevision(revision: URL, original: URL) {
  const updated = wardrobeRevisionSignature(revision);
  if (!updated) return false;
  const expected = wardrobeRevisionSignature(original);
  if (!expected || expected.joints.length !== updated.joints.length
    || !updated.joints.every((joint, i) => joint === expected.joints[i])) return false;
  // A copied original still needs the automatic waistband fit.
  if (revision.href !== original.href && updated.bytes.equals(expected.bytes)) return false;

  // A corset or a full outfit can use the same rig as a skirt. Validate the
  // garment nodes and their bind-space coverage before selecting the override.
  if (expected.garments.length !== updated.garments.length) return false;
  return updated.garments.every((garment, i) => {
    const baseline = expected.garments[i];
    return garment && baseline && garment.name === baseline.name
      && garment.top <= baseline.top + .05 && garment.bottom < (baseline.top + baseline.bottom) / 2;
  });
}

function bundledVillagerPath(gender: "female" | "male") {
  return `${characterPath}villagers/villager-${gender}/villager-${gender}`;
}

export function findVillagerModel(gender: "female" | "male", hasModel = hasCharacterModel) {
  const nestedNames = [`village-${gender}`, `villager-${gender}`];
  const bundledBase = bundledVillagerPath(gender);
  const sources = [
    ...nestedNames.map(name => ({ root: sourceRoot, base: villagerPath + name })),
    { root: publicRoot, base: bundledBase },
    ...nestedNames.map(name => ({ root: publicRoot, base: villagerPath + name })),
    { root: publicRoot, base: characterPath + `villager-${gender}` },
  ];
  for (const { root, base } of sources) {
    const source = new URL(base + ".glb", root);
    if (!hasModel(source)) continue;
    const outputBase = base === bundledBase ? `${villagerPath}villager-${gender}` : base;
    return {
      source,
      output: (kind: CharacterModelKind) => new URL(`${outputBase}.${kind}.glb`, publicRoot),
      url: (kind: CharacterModelKind) => `/${outputBase}.${kind}.glb`,
      sourceUrl: root === publicRoot ? `/${base}.glb` : null,
      bundledLod: (kind: "garage" | "portrait") => {
        const path = `${base}.${kind}.glb`;
        return base === bundledBase && hasModel(new URL(path, publicRoot)) ? `/${path}` : null;
      },
    };
  }
  return null;
}

export function characterLod(asset: ReturnType<typeof findVillagerModel>, kind: "garage" | "portrait", hasModel = hasCharacterModel) {
  if (!asset) return null;
  return asset.bundledLod(kind) ?? (hasModel(asset.output(kind)) ? asset.url(kind) : null);
}

export function vesperActorUrls(asset: ReturnType<typeof findVillagerModel>, root = publicRoot, hasModel = hasCharacterModel) {
  if (asset) {
    const model = asset.sourceUrl ?? (hasModel(asset.output("full")) ? asset.url("full") : null);
    return { model, portrait: characterLod(asset, "portrait", hasModel) ?? model };
  }
  // A selective LFS checkout can contain the playable tiers without their full-resolution source.
  const base = bundledVillagerPath("female");
  const installed = (kind: "garage" | "portrait") => {
    const path = `${base}.${kind}.glb`;
    return hasModel(new URL(path, root)) ? `/${path}` : null;
  };
  const garage = installed("garage"), portrait = installed("portrait");
  return { model: garage ?? portrait, portrait: portrait ?? garage };
}

export const rookDorianModelUrl = "/models/characters/male/rook/rook-dorian.v1.glb";

export function rookActorUrls(asset: ReturnType<typeof findVillagerModel>, root = publicRoot, hasModel = hasCharacterModel) {
  // Keep the stock actor available for an interrupted or invalid private-asset
  // load. Selective checkouts may contain only its playable/portrait tiers.
  const base = bundledVillagerPath("male");
  const installed = (kind: "garage" | "portrait") => {
    const path = `${base}.${kind}.glb`;
    return hasModel(new URL(path, root)) ? `/${path}` : null;
  };
  const garage = characterLod(asset, "garage", hasModel) ?? asset?.sourceUrl ?? installed("garage");
  const portrait = characterLod(asset, "portrait", hasModel) ?? asset?.sourceUrl ?? installed("portrait");
  const fallback = garage ?? portrait;
  // During a staging build hasModel reads the sealed release, not the local
  // filesystem. A pending catalog must not make an unverified object active.
  const dorian = hasModel(new URL(rookDorianModelUrl.slice(1), root));
  return {
    model: dorian ? rookDorianModelUrl : fallback,
    portrait: dorian ? rookDorianModelUrl : portrait ?? garage,
    dorian,
    fallbacks: dorian && fallback ? { [rookDorianModelUrl]: fallback } : {},
  };
}

const packedPortraitPath = characterPath + "portraits-generated/";
export const packedPortraitDirectory = new URL(packedPortraitPath, publicRoot);

// A local artist override follows its own LOD path. Only pack the bundled Vesper portrait.
export function bundledVesperPortrait(model = findVillagerModel("female")) {
  const portrait = model?.bundledLod("portrait");
  if (!portrait) return null;
  const bytes = readFileSync(new URL(portrait.slice(1), publicRoot));
  const revision = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  const name = `vesper-${revision}.glb`;
  return { bytes, file: new URL(name, packedPortraitDirectory), name, url: "/" + packedPortraitPath + name };
}

export function installedPackedVesperPortrait(model = findVillagerModel("female")) {
  const packed = bundledVesperPortrait(model);
  return packed && hasCharacterModel(packed.file) ? packed.url : null;
}
