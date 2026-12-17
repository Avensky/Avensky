import { useEffect, useSyncExternalStore } from "react";
import {
  CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, OrthographicCamera, Scene, SRGBColorSpace, WebGLRenderer,
  type BufferGeometry, type Material, type Texture,
} from "three";
import { artTransaction, localArt } from "../state/localArt";
import { CITY_ATLAS_CELL, CITY_ATLAS_FACE, CITY_VIEWS, cityShellGeometry, cityShells, type CityShell } from "./cityShellGeometry";
import type { ModelAsset } from "./modelCatalog";

type Packed = { geometry: CityShell; atlas: Blob };
type Shared = { geometry: BufferGeometry; material: MeshStandardMaterial };
const prefix = "american-cities:facade-v1:";
const cache = new Map<string, Shared>();
const reading = new Map<string, Promise<boolean>>();
const writing = new Map<string, Promise<void>>();
const subscribers = new Set<() => void>();
const subscribe = (fn: () => void) => { subscribers.add(fn); return () => { subscribers.delete(fn); }; };

async function display(hash: string, packed: Packed) {
  const image = await createImageBitmap(packed.atlas);
  // CanvasTexture owns an ordinary canvas so standard WebGL UV flipping applies.
  const canvas = document.createElement("canvas");
  canvas.width = image.width; canvas.height = image.height;
  canvas.getContext("2d")!.drawImage(image, 0, 0);
  image.close();
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const material = new MeshStandardMaterial({ map, side: DoubleSide, roughness: .85, alphaTest: .15 });
  cache.set(hash, { geometry: cityShellGeometry(packed.geometry), material });
  for (const fn of subscribers) fn();
}
function restore(hash: string) {
  let task = reading.get(hash);
  if (!task) {
    task = localArt<Packed>(prefix + hash).then(async saved => {
      if (!saved) return false;
      await display(hash, saved);
      return true;
    }).catch(() => false);
    reading.set(hash, task);
  }
  return task;
}
export function useCityShell(hash?: string, middle = true) {
  const key = hash && hash + (middle ? ":middle" : ":far");
  useEffect(() => { if (key) void restore(key); }, [key]);
  return useSyncExternalStore(subscribe, () => key ? cache.get(key) : undefined);
}

let renderer: WebGLRenderer | undefined;
let releaseTimer: ReturnType<typeof setTimeout> | undefined;
export function captureCityElevations(asset: Pick<ModelAsset, "size" | "origin" | "source_scale">, source: Group) {
  if (!renderer) {
    renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(CITY_ATLAS_FACE, CITY_ATLAS_FACE, false);
    renderer.setClearColor(0, 0);
  }
  clearTimeout(releaseTimer);
  releaseTimer = setTimeout(() => {
    renderer?.dispose(); renderer?.forceContextLoss(); renderer = undefined;
  }, 4000);
  const atlas = document.createElement("canvas"), cell = CITY_ATLAS_CELL, face = CITY_ATLAS_FACE;
  atlas.width = cell * 3; atlas.height = cell * 2;
  const ctx = atlas.getContext("2d")!;
  const display = new Scene(), normalized = new Group(), offset = new Group(), scaled = new Group();
  normalized.scale.set(1 / asset.size[0], 1 / asset.size[1], 1 / asset.size[2]);
  offset.position.set(-asset.origin[0], -asset.origin[1], -asset.origin[2]);
  scaled.scale.setScalar(asset.source_scale);
  const copy = source.clone(true);
  const materials = new Map<Material, MeshBasicMaterial>();
  function albedo(original: MeshStandardMaterial) {
    let unlit = materials.get(original);
    if (!unlit) {
      unlit = new MeshBasicMaterial({ color: original.color, map: original.map as Texture | null, side: original.side,
        vertexColors: original.vertexColors, transparent: original.transparent, opacity: original.opacity, alphaTest: original.alphaTest });
      materials.set(original, unlit);
    }
    return unlit;
  }
  copy.traverse(node => {
    if (node instanceof Mesh) node.material = Array.isArray(node.material) ? node.material.map(albedo) : albedo(node.material);
  });
  display.add(normalized); normalized.add(offset); offset.add(scaled); scaled.add(copy);
  const camera = new OrthographicCamera(-.5, .5, .5, -.5, .01, 5);
  try {
    for (const [i, [x, y, z]] of CITY_VIEWS.entries()) {
      camera.position.set(x * 2, .5 + y * 2, z * 2);
      camera.up.set(0, y ? 0 : 1, y ? -1 : 0);
      camera.lookAt(0, .5, 0); renderer.render(display, camera);
      const ox = i % 3 * cell, oy = Math.floor(i / 3) * cell;
      // Repeat the edge two pixels into the gutter.
      ctx.drawImage(renderer.domElement, ox, oy, cell, cell);
      ctx.drawImage(renderer.domElement, ox + 2, oy + 2, face, face);
    }
  } finally { for (const material of materials.values()) material.dispose(); }
  const small = document.createElement("canvas");
  small.width = atlas.width / 4; small.height = atlas.height / 4;
  const reduced = small.getContext("2d")!;
  reduced.imageSmoothingQuality = "high"; reduced.drawImage(atlas, 0, 0, small.width, small.height);
  return Promise.all([small, atlas].map(canvas => new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(blob => blob ? resolve(blob) : reject(Error("Empty facade")), "image/png"))));
}

// All five elevations and both geometry levels are derived together. Distant
// placements only read this small revision-keyed record, never the source GLB.
export function rememberCityShell(asset: ModelAsset, source: Group, hash = asset.lods[0].sha256) {
  const keys = [hash + ":far", hash + ":middle"];
  if (asset.category !== "buildings" || cache.has(keys[1])) return Promise.resolve();
  const pending = writing.get(hash);
  if (pending) return pending;
  const work = (async () => {
    // Only inspect the key here. Importing a kit should never upload textures
    // for every building to the GPU before the player has entered the city.
    if (await artTransaction("readonly", store => {
      const check = store.getKey(prefix + keys[1]); return () => check.result !== undefined;
    }).catch(() => false)) return;
    await new Promise<void>(resolve => {
      if (typeof requestIdleCallback === "function") requestIdleCallback(() => resolve(), { timeout: 1500 });
      else setTimeout(resolve, 16);
    });
    const levels = cityShells(source, asset);
    if (levels.some(level => !level.indices.length)) return;
    const atlases = await captureCityElevations(asset, source);
    const packed = levels.map((geometry, i) => ({geometry, atlas: atlases[i]}));
    await artTransaction("readwrite", store => {
      keys.forEach((key, i) => store.put(packed[i], prefix + key));
      return () => undefined;
    }).catch(() => undefined);
    // Distant instances that already requested a missing record receive the
    // bake immediately. A later approach reads just the larger record.
    await Promise.all(keys.map(async (key, i) => {
      const waiting = reading.get(key);
      if (waiting && !await waiting) {
        await display(key, packed[i]); reading.set(key, Promise.resolve(true));
      }
    }));
  })().catch(() => { /* Keep the measured exterior when a WebGL context or local storage is unavailable. */ })
    .finally(() => writing.delete(hash));
  writing.set(hash, work);
  return work;
}
