import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { LoadingManager, Texture, type Group } from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { releaseLocalScene } from "../scene/releaseLocalScene";
import { cityScenePool } from "./cityScenePool";
import { GarageGLTFLoader } from "./garageLoader";
import { decodeMallCollision, mallTexturePath, shoppingMallAssets, shoppingMallDescriptor, verifyMallBytes, type MallChunk } from "./shoppingMallCatalog";
import { releaseMallScene, retainMallTextures } from "./shoppingMallTextures";

const listeners = new Set<() => void>();
let ready = false;
let loading: AbortController | undefined;
let retry: ReturnType<typeof setTimeout> | undefined;
// A configured release can be staging or an explicitly installed local review
// catalog. Generic local asset fallback does not establish private mall delivery.
export function shoppingMallDeliveryAvailable() {
  const {ready: activated, collision} = shoppingMallDescriptor;
  return stagingAssetsEnabled && activated && collision !== null && assetAvailable(collision.url)
    && shoppingMallAssets.length === 1 && shoppingMallAssets[0].chunks.every(c => assetAvailable(c.url))
    && shoppingMallAssets[0].textures.every(texture => assetAvailable(texture.url));
}
export const shoppingMallAvailable = () => ready && shoppingMallDeliveryAvailable();

async function prepareCollision() {
  if (ready || loading || !shoppingMallDeliveryAvailable()) return;
  const controller = new AbortController();
  loading = controller;
  try {
    const expected = shoppingMallDescriptor.collision!;
    const response = await fetch(assetUrl(expected.url), {signal: controller.signal, credentials: "same-origin"});
    if (!response.ok) throw Error("Mall collision is unavailable");
    const length = response.headers.get("content-length");
    if (length !== null && Number(length) !== expected.size) throw Error("Mall collision byte count mismatch");
    const bytes = await response.arrayBuffer();
    await verifyMallBytes(bytes, expected);
    const colliders = decodeMallCollision(JSON.parse(new TextDecoder("utf-8", {fatal: true}).decode(bytes)), shoppingMallDescriptor);
    controller.signal.throwIfAborted();
    // One verified immutable collision revision serves every placement and every
    // visual quality setting. It is retained when visual chunks leave memory.
    shoppingMallAssets[0].colliders = colliders;
    ready = true;
    for (const notify of listeners) notify();
  } catch {
    if (!controller.signal.aborted && listeners.size) retry = setTimeout(() => void prepareCollision(), 5000);
  } finally {
    if (loading === controller) loading = undefined;
  }
}
function subscribe(notify: () => void) {
  listeners.add(notify);
  void prepareCollision();
  return () => {
    listeners.delete(notify);
    if (listeners.size) return;
    clearTimeout(retry);
    loading?.abort();
    loading = undefined;
  };
}
export function useShoppingMallReady(requested = true) {
  const watch = useCallback((notify: () => void) => requested ? subscribe(notify) : () => {}, [requested]);
  return useSyncExternalStore(watch, shoppingMallAvailable, () => false);
}

const scenes = cityScenePool<Group>();
let decoding = 0;
const decodeQueue: (() => void)[] = [];
function takeDecodeSlot(signal: AbortSignal): Promise<() => void> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      const index = decodeQueue.indexOf(start);
      if (index >= 0) decodeQueue.splice(index, 1);
      reject(signal.reason);
    };
    const start = () => {
      signal.removeEventListener("abort", abort);
      if (signal.aborted) { reject(signal.reason); return; }
      decoding++;
      resolve(() => { decoding--; decodeQueue.shift()?.(); });
    };
    if (signal.aborted) { reject(signal.reason); return; }
    if (decoding < 3) start();
    else { decodeQueue.push(start); signal.addEventListener("abort", abort, {once:true}); }
  });
}
export async function readMallChunk(chunk: MallChunk, signal: AbortSignal) {
  // Opening a room can admit many nearby chunks at once. Bound decoding and
  // duplicate image peaks while references still cancel rooms already left.
  const releaseSlot = await takeDecodeSlot(signal);
  try {
    const response = await fetch(assetUrl(chunk.url), {signal, credentials: "same-origin"});
    if (!response.ok) throw Error("Mall room is unavailable");
    const bytes = await response.arrayBuffer();
    await verifyMallBytes(bytes, chunk);
    signal.throwIfAborted();
    const textures = shoppingMallAssets[0].textures;
    const manager = new LoadingManager();
    let failedImage = false;
    manager.onError = () => { failedImage = true; };
    manager.setURLModifier(url => assetUrl(mallTexturePath(url, textures)));
    const loader = new GarageGLTFLoader();
    loader.manager = manager;
    loader.setMeshoptDecoder(MeshoptDecoder);
    const {scene, parser} = await loader.parseAsync(bytes, "/models/world/shopping-mall/");
    try {
      signal.throwIfAborted();
      if (failedImage) throw Error("Mall texture unavailable");
      const sources = new Map<Texture["source"], string>();
      for (const [object, reference] of parser.associations) {
        if (!(object instanceof Texture)) continue;
        const index = reference?.textures;
        const source = index === undefined ? undefined : parser.json.textures[index]?.source;
        const uri = source === undefined ? undefined : parser.json.images[source]?.uri;
        if (typeof uri === "string") sources.set(object.source, mallTexturePath(uri, textures));
      }
      // UV-set and texture-transform variants can clone a texture without a new
      // parser association. Their Source still identifies the exact same JPEG.
      retainMallTextures(scene, texture => sources.get(texture.source));
      return scene;
    } catch (error) {
      releaseLocalScene(scene);
      throw error;
    }
  } finally {
    releaseSlot();
  }
}
export function useMallChunk(chunk: MallChunk) {
  const [loaded, setLoaded] = useState<{digest: string; scene?: Group}>();
  useEffect(() => scenes(chunk.sha256, signal => readMallChunk(chunk, signal), releaseMallScene,
    scene => setLoaded({digest: chunk.sha256, scene})), [chunk]);
  return loaded?.digest === chunk.sha256 ? loaded.scene : undefined;
}
