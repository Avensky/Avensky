import { Mesh, SRGBColorSpace, Texture, type Material, type Object3D } from "three";
import catalog from "../../../../packages/wardrobe-catalog/eye-textures.json";
import { assetUrl } from "../../assets/runtimeAssets";
import type { CharacterLook } from "./characterCatalog";
import { loadRookIrisImage, ROOK_IRIS_MODEL } from "./rookIrisImage";
import { publishNativeIrisImage } from "./nativeEyePreviewStore";
import { beginAuthoredEyeLoad } from "./authoredEyeStatus";
import { resolveEyeAppearance } from "./eyeAppearance";

/** Original, unmodified eyeball color maps. Material clones own the selection. */
export const AUTHORED_EYES = catalog;
export const authoredEye = (id?: string) => AUTHORED_EYES.find(option => option.id === id);

export { AUTHORED_IRIS_TINT_GLSL, NATIVE_IRIS_REFERENCE } from "./irisPigment";

export async function loadEyeTexture(url: string): Promise<Texture> {
  const finish = beginAuthoredEyeLoad(url);
  try {
    let blob: Blob;
    if (url === ROOK_IRIS_MODEL) blob = await loadRookIrisImage();
    else {
      const response = await fetch(assetUrl(url));
      if (!response.ok) throw new Error(`Eye texture could not be loaded (${response.status})`);
      blob = await response.blob();
    }
    // ImageBitmap works in the portrait worker as well as the live garage. The
    // original GLTF maps use image-down UVs and GPU sRGB decoding, exactly once.
    const bitmap = await createImageBitmap(blob, {
      imageOrientation: "none", premultiplyAlpha: "none", colorSpaceConversion: "none",
    });
    if (url === ROOK_IRIS_MODEL) publishNativeIrisImage(bitmap);
    const texture = new Texture(bitmap);
    texture.name = url;
    texture.colorSpace = SRGBColorSpace;
    texture.flipY = false;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    finish("loaded");
    return texture;
  } catch (error) {
    finish("unavailable");
    throw error;
  }
}

type Lease = { texture: Promise<Texture>; release: () => void };
type Cache = ReturnType<typeof createEyeTextureCache>;

/** A request/GPU image is shared only while actors or pending selections use it. */
export function createEyeTextureCache(load = loadEyeTexture) {
  const entries = new Map<string, { refs: number; texture?: Texture; pending: Promise<Texture> }>();
  function destroy(texture: Texture) {
    texture.dispose();
    // These bitmaps were created by this cache, never borrowed from a GLTF.
    const image = texture.image as { close?: () => void } | undefined;
    image?.close?.();
  }
  return {
    acquire(url: string): Lease {
      let entry = entries.get(url);
      if (!entry) {
        const next = { refs: 0, texture: undefined as Texture | undefined, pending: undefined as unknown as Promise<Texture> };
        next.pending = Promise.resolve().then(() => load(url)).then(texture => {
          if (next.refs === 0) destroy(texture);
          else next.texture = texture;
          return texture;
        }, error => {
          if (entries.get(url) === next) entries.delete(url);
          throw error;
        });
        entries.set(url, next);
        entry = next;
      }
      entry.refs++;
      const owned = entry;
      let released = false;
      return { texture: owned.pending, release() {
        if (released) return;
        released = true;
        if (--owned.refs !== 0) return;
        if (entries.get(url) === owned) entries.delete(url);
        if (owned.texture) destroy(owned.texture);
      } };
    },
  };
}

const textures = createEyeTextureCache();
// A visible donor card and a live actor can share the same range and decoder.
export const acquireRookIris = () => textures.acquire(ROOK_IRIS_MODEL);
export type EyeSelection = ((look: CharacterLook) => void) & { ready: () => Promise<void>; dispose: () => void };

/** Keep the last valid eyes visible until a newer request has fully decoded. */
export function createAuthoredEyeSelection(
  applyTexture: (texture: Texture, look: CharacterLook) => void,
  applyLegacy: (look: CharacterLook) => void,
  cache: Cache = textures,
  restoreOriginal?: () => void,
  hasEmbeddedRookEyes = false,
): EyeSelection {
  let generation = 0, disposed = false, requested = "", activeId = "";
  let active: Lease | undefined, pending: Lease | undefined;
  let activeTexture: Texture | undefined, latestLook: CharacterLook;
  let ready = Promise.resolve();
  const select = (look: CharacterLook) => {
    if (disposed) return;
    latestLook = look;
    const type = resolveEyeAppearance(look.appearance).type;
    const option = type === "rook-native" && !hasEmbeddedRookEyes ? { id: type, url: ROOK_IRIS_MODEL } : authoredEye(type);
    if (!option) {
      generation++;
      requested = activeId = "";
      pending?.release(); pending = undefined;
      applyLegacy(look);
      active?.release(); active = undefined; activeTexture = undefined;
      ready = Promise.resolve();
      return;
    }
    if (requested === option.id) {
      // Color is independent from texture selection. Reuse the decoded image,
      // including the latest color if it changes while that image is loading.
      if (activeId === option.id && activeTexture) applyTexture(activeTexture, look);
      return;
    }
    const version = ++generation;
    requested = option.id;
    pending?.release();
    const lease = cache.acquire(option.url);
    pending = lease;
    ready = lease.texture.then(texture => {
      if (disposed || version !== generation) return;
      applyTexture(texture, latestLook);
      active?.release(); active = lease; activeId = option.id;
      activeTexture = texture;
      pending = undefined;
    }).catch(() => {
      lease.release();
      if (version !== generation || disposed) return;
      pending = undefined;
      if (restoreOriginal) {
        restoreOriginal();
        active?.release(); active = undefined; activeTexture = undefined;
        requested = activeId = "";
      } else requested = activeId;
    });
  };
  return Object.assign(select, { ready: () => ready, dispose() {
    if (disposed) return;
    disposed = true; generation++;
    pending?.release(); active?.release();
    pending = active = undefined; activeTexture = undefined;
  } });
}

const controls = new WeakMap<Material, EyeSelection>();
export function registerAuthoredEyes(materials: Iterable<Material>, selection: EyeSelection) {
  for (const material of materials) controls.set(material, selection);
}
function eyeSelections(root: Object3D) {
  const found = new Set<EyeSelection>();
  root.traverse(part => {
    if (!(part instanceof Mesh)) return;
    for (const material of Array.isArray(part.material) ? part.material : [part.material]) {
      const selection = controls.get(material);
      if (selection) found.add(selection);
    }
  });
  return found;
}
export async function waitForAuthoredEyes(root: Object3D) {
  await Promise.all([...eyeSelections(root)].map(selection => selection.ready()));
}
export function disposeAuthoredEyes(root: Object3D) {
  for (const selection of eyeSelections(root)) selection.dispose();
}
