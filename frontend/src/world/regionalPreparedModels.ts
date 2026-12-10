import { LoadingManager, Mesh, SkinnedMesh, type Group } from "three";
import { embeddedTextureImages } from "../assets/embeddedTextureImages";
import { assetUrl } from "../assets/runtimeAssets";
import type { LayoutObject } from "../worldBuilder/document/layoutDocument";
import type { MapDocument } from "../worldBuilder/document/mapDocument";
import { GarageGLTFLoader } from "../worldBuilder/models/garageLoader";
import { modelAsset } from "../worldBuilder/models/modelCatalog";
import { modelDraws, releaseModelDraws, type ModelDraw } from "../worldBuilder/models/modelDraws";
import { roadAsset } from "../worldBuilder/roads/roadCatalog";
import { roadDraws, releaseRoadDraws, type RoadDraw } from "../worldBuilder/roads/roadDraws";
import { releaseLocalScene } from "../worldBuilder/scene/releaseLocalScene";
import { regionalAssetsForObjects, type RegionalAssetDependency } from "./regionalManifest";
import { regionalByteTransport } from "./regionalByteTransport";
import type { RegionalPreparedSector } from "./regionalResidency";

type ModelGeometry = { scene: Group } & (
  { kind: "road"; draws: readonly RoadDraw[] } | { kind: "model"; draws: readonly ModelDraw[] }
);
export type RegionalParsedModel = ModelGeometry & { dispose: () => void };
export type RegionalModelResource = ModelGeometry & {
  dependency: RegionalAssetDependency;
  retain: () => () => void;
};
export type RegionalModelLease = { resource: RegionalModelResource; release: () => void };

const supportedExtensions = new Set([
  "EXT_texture_webp", "KHR_draco_mesh_compression", "KHR_mesh_quantization", "KHR_texture_transform",
  "KHR_materials_unlit", "KHR_materials_clearcoat", "KHR_materials_sheen", "KHR_materials_transmission",
  "KHR_materials_ior", "KHR_materials_specular", "KHR_materials_volume", "KHR_materials_iridescence",
  "KHR_materials_anisotropy", "KHR_materials_emissive_strength", "KHR_materials_dispersion",
]);
const invalid = (message: string): never => { throw Error("Regional model: " + message); };
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const integer = (value: unknown, minimum = 0): value is number => Number.isSafeInteger(value) && Number(value) >= minimum;

/** The selected static GLBs carry every geometry buffer and texture image.
 * Reject undeclared external content before GLTFLoader can start another fetch.
 * Transport has already verified the exact byte count and SHA-256. */
export function validateRegionalModelGlb(bytes: Uint8Array<ArrayBuffer>) {
  if (bytes.byteLength < 28 || bytes.byteLength % 4) invalid("invalid GLB length");
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (data.getUint32(0, true) !== 0x46546c67 || data.getUint32(4, true) !== 2 ||
      data.getUint32(8, true) !== bytes.byteLength) invalid("invalid GLB header");
  let offset = 12, json: unknown, binary = -1;
  while (offset < bytes.byteLength) {
    if (offset + 8 > bytes.byteLength) invalid("truncated GLB chunk");
    const length = data.getUint32(offset, true), kind = data.getUint32(offset + 4, true);
    offset += 8;
    if (!length || length % 4 || offset + length > bytes.byteLength) invalid("invalid GLB chunk length");
    if (json === undefined && kind === 0x4e4f534a && offset === 20) {
      try { json = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(offset, offset + length))); }
      catch { invalid("invalid GLB JSON"); }
    } else if (json !== undefined && kind === 0x004e4942 && binary < 0) binary = length;
    else invalid("unsupported GLB chunk");
    offset += length;
  }
  if (!object(json) || !object(json.asset) || json.asset.version !== "2.0" || binary < 0) invalid("a GLB 2.0 scene is required");
  const doc = json as Record<string, unknown>;
  const buffers = doc.buffers;
  if (!Array.isArray(buffers) || buffers.length !== 1 || !object(buffers[0]) ||
      Object.hasOwn(buffers[0], "uri") || !integer(buffers[0].byteLength, 1) ||
      buffers[0].byteLength > binary || binary - buffers[0].byteLength > 3) invalid("only an embedded geometry buffer is supported");
  const bufferLength = (buffers as { byteLength: number }[])[0].byteLength;
  const views = doc.bufferViews;
  if (!Array.isArray(views) || !views.length || views.some(view => !object(view) || view.buffer !== 0 ||
      !integer(view.byteOffset ?? 0) || !integer(view.byteLength, 1) || Number(view.byteOffset ?? 0) + Number(view.byteLength) > bufferLength))
    invalid("invalid embedded buffer range");
  if (doc.images !== undefined && (!Array.isArray(doc.images) || doc.images.some(image => !object(image) ||
      Object.hasOwn(image, "uri") || !integer(image.bufferView) || image.bufferView >= (views as unknown[]).length ||
      !["image/png", "image/jpeg", "image/webp"].includes(String(image.mimeType))))) invalid("only embedded texture images are supported");
  for (const key of ["extensionsUsed", "extensionsRequired"])
    if (doc[key] !== undefined && (!Array.isArray(doc[key]) || (doc[key] as unknown[]).some(extension =>
      typeof extension !== "string" || !supportedExtensions.has(extension)))) invalid("unsupported model extension");
  if (["skins", "animations"].some(key => doc[key] !== undefined && (!Array.isArray(doc[key]) || (doc[key] as unknown[]).length)))
    invalid("only static models are supported");
  if (!Array.isArray(doc.meshes) || !doc.meshes.length || doc.meshes.some(mesh => !object(mesh) ||
      !Array.isArray(mesh.primitives) || mesh.primitives.some(primitive => !object(primitive) || primitive.targets !== undefined ||
        (primitive.mode !== undefined && primitive.mode !== 4)))) invalid("only static triangle meshes are supported");
  return doc;
}

/** Parse the verified buffer once. The normal road image plugin and source
 * directory preserve its texture sharing, without permitting external URIs. */
export async function parseRegionalModel(dependency: RegionalAssetDependency, bytes: Uint8Array<ArrayBuffer>,
  signal: AbortSignal, directory = assetUrl(dependency.url).slice(0, assetUrl(dependency.url).lastIndexOf("/") + 1)): Promise<RegionalParsedModel> {
  signal.throwIfAborted();
  validateRegionalModelGlb(bytes);
  const manager = new LoadingManager();
  let failedImage = false;
  manager.onError = () => { failedImage = true; };
  const loader = new GarageGLTFLoader();
  loader.manager = manager;
  loader.register(embeddedTextureImages);
  // Give the parser an owned buffer; a shared verified transport result stays immutable.
  const { scene } = await loader.parseAsync(bytes.slice().buffer, directory);
  try {
    signal.throwIfAborted();
    if (failedImage) invalid("a texture could not be decoded");
    let meshes = 0;
    scene.traverse(node => {
      if (!(node instanceof Mesh)) return;
      const position = node.geometry.getAttribute("position");
      if (!position || !position.count || node instanceof SkinnedMesh || Object.keys(node.geometry.morphAttributes).length)
        invalid("invalid static geometry");
      meshes++;
    });
    if (!meshes) invalid("the model has no geometry");
    const dispose = () => { releaseRoadDraws(scene); releaseModelDraws(scene); releaseLocalScene(scene); };
    if (dependency.kind === "road") {
      const asset = roadAsset(dependency.asset);
      if (!asset) invalid("unknown measured road");
      const draws = roadDraws(scene, asset!);
      if (!draws.length) invalid("the road has no visible geometry");
      return { kind: "road", scene, draws, dispose };
    }
    const asset = modelAsset(dependency.asset);
    if (!asset) invalid("unknown measured model");
    const draws = modelDraws(scene, asset!);
    if (!draws.length) invalid("the model has no visible geometry");
    return { kind: "model", scene, draws, dispose };
  } catch (error) {
    releaseRoadDraws(scene); releaseModelDraws(scene); releaseLocalScene(scene);
    throw error;
  }
}

type Waiter = { signal: AbortSignal; cancel: () => void; resolve: (lease: RegionalModelLease) => void; reject: (error: unknown) => void };
type Entry = {
  key: string; dependency: RegionalAssetDependency; directory: string;
  controller: AbortController; waiters: Set<Waiter>; references: Set<symbol>; active: boolean; disposed: boolean;
  parsed?: RegionalParsedModel; resource?: RegionalModelResource;
};
const cancelled = () => new DOMException("Regional model preparation cancelled", "AbortError");
const bound = (value: number | undefined, fallback: number, max: number, min = 1) => Number.isFinite(value) ? Math.max(min, Math.min(max, Math.floor(value!))) : fallback;

/** Bounded decoded-resource ownership. Sector and mounted-renderer leases use
 * the same immutable draws. No idle decoded cache and no independent retry loop. */
export function createRegionalModelPool(options: {
  load?: (dependency: RegionalAssetDependency, signal: AbortSignal) => Promise<Uint8Array<ArrayBuffer>>;
  parse?: (dependency: RegionalAssetDependency, bytes: Uint8Array<ArrayBuffer>, signal: AbortSignal, directory: string) => Promise<RegionalParsedModel>;
  resolveUrl?: (url: string) => string;
  maxConcurrent?: number; maxQueued?: number;
} = {}) {
  const concurrency = bound(options.maxConcurrent, 2, 4), queueLimit = bound(options.maxQueued, 16, 64, 0);
  const entries = new Map<string, Entry>(), queue: Entry[] = [];
  let active = 0;
  function retire(entry: Entry) {
    if (entry.references.size || entry.waiters.size || entry.disposed) return;
    entry.disposed = true; entry.controller.abort();
    if (entries.get(entry.key) === entry) entries.delete(entry.key);
    const index = queue.indexOf(entry); if (index >= 0) queue.splice(index, 1);
    entry.parsed?.dispose();
  }
  function retain(entry: Entry) {
    if (entry.disposed || !entry.resource) throw Error("The prepared regional model was released.");
    const owner = Symbol(); entry.references.add(owner);
    return () => { if (entry.references.delete(owner)) retire(entry); };
  }
  function fail(entry: Entry, error: unknown) {
    for (const waiter of entry.waiters) {
      waiter.signal.removeEventListener("abort", waiter.cancel); waiter.reject(error);
    }
    entry.waiters.clear(); retire(entry);
  }
  function pump() {
    while (active < concurrency && queue.length) {
      const entry = queue.shift()!;
      if (entry.disposed || !entry.waiters.size) continue;
      entry.active = true; active++;
      void (async () => {
        const signal = entry.controller.signal;
        const bytes = await (options.load ?? regionalByteTransport.load)(entry.dependency, signal);
        signal.throwIfAborted();
        const parsed = await (options.parse ?? parseRegionalModel)(entry.dependency, bytes, signal, entry.directory);
        // A decoder may ignore AbortSignal. Keep its slot until it settles,
        // then dispose its result instead of resurrecting a retired owner.
        if (entry.disposed || signal.aborted) { parsed.dispose(); return; }
        entry.parsed = parsed;
        entry.resource = { ...parsed, dependency: entry.dependency, retain: () => retain(entry) };
        for (const waiter of entry.waiters) {
          waiter.signal.removeEventListener("abort", waiter.cancel);
          waiter.resolve({ resource: entry.resource, release: retain(entry) });
        }
        entry.waiters.clear(); retire(entry);
      })().catch(error => fail(entry, error)).finally(() => { active--; pump(); });
    }
  }
  return {
    acquire(dependency: RegionalAssetDependency, signal: AbortSignal): Promise<RegionalModelLease> {
      if (signal.aborted) return Promise.reject(signal.reason ?? cancelled());
      let url: string;
      try { url = (options.resolveUrl ?? assetUrl)(dependency.url); }
      catch (error) { return Promise.reject(error); }
      const key = JSON.stringify([url, dependency.kind, dependency.asset, dependency.lod, dependency.sha256, dependency.size, dependency.catalog_hash]);
      let entry = entries.get(key);
      if (!entry) {
        if (active >= concurrency && queue.length >= queueLimit) return Promise.reject(Error("The regional model queue is full."));
        entry = { key, dependency, directory: url.slice(0, url.lastIndexOf("/") + 1), controller: new AbortController(),
          waiters: new Set(), references: new Set(), active: false, disposed: false };
        entries.set(key, entry); queue.push(entry);
      }
      if (entry.resource) return Promise.resolve({ resource: entry.resource, release: retain(entry) });
      const pending = entry;
      const promise = new Promise<RegionalModelLease>((resolve, reject) => {
        const waiter: Waiter = { signal, resolve, reject, cancel: () => {
          pending.waiters.delete(waiter); signal.removeEventListener("abort", waiter.cancel);
          reject(signal.reason ?? cancelled()); retire(pending);
        } };
        pending.waiters.add(waiter); signal.addEventListener("abort", waiter.cancel, { once: true });
      });
      pump(); return promise;
    },
    snapshot: () => ({ active, queued: queue.length, entries: entries.size,
      owners: [...entries.values()].reduce((total, entry) => total + entry.references.size + entry.waiters.size, 0) }),
  };
}

export const regionalModelPool = createRegionalModelPool();

/** A failed dependency releases the successful siblings. All leases are
 * installed together with the verified records or returned to the pool. */
export async function prepareRegionalModels(map: MapDocument, objects: readonly LayoutObject[], signal: AbortSignal,
  pool: Pick<ReturnType<typeof createRegionalModelPool>, "acquire"> = regionalModelPool): Promise<RegionalPreparedSector<RegionalModelResource>> {
  const dependencies = regionalAssetsForObjects(map, objects), leases: RegionalModelLease[] = [];
  let released = false;
  const release = () => { if (released) return; released = true; leases.forEach(lease => lease.release()); };
  try {
    // Sector concurrency plus the shared model/byte queues bounds decode and transfer.
    // Serial acquisition also makes partial failure ownership explicit.
    for (const dependency of dependencies) {
      signal.throwIfAborted();
      leases.push(await pool.acquire(dependency, signal));
    }
    signal.throwIfAborted();
    const resources = new Map<string, RegionalModelResource>();
    for (const item of objects) {
      const kind = item.road ? "road" : item.model ? "model" : undefined;
      if (!kind) continue;
      const asset = item.road?.asset ?? item.model!.asset;
      const resource = leases.find(lease => lease.resource.dependency.kind === kind && lease.resource.dependency.asset === asset)?.resource;
      if (!resource) throw Error("A regional object's prepared model is missing.");
      resources.set(item.id, resource);
    }
    return { objects, resources, release };
  } catch (error) { release(); throw error; }
}
