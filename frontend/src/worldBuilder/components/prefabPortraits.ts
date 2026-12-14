import type { Piece } from "../document/layoutDocument.ts";
import { kitAsset } from "../mapKit/catalog.ts";
import { modelAsset } from "../models/modelCatalog.ts";
import { streetProp } from "../props/streetPropCatalog.ts";
import { roadAsset } from "../roads/roadCatalog.ts";
import { vehicleAsset } from "../vehicles/vehicleCatalog.ts";
import type { Group as ThreeGroup, Object3D, WebGLRenderer } from "three";
import { SHOPPING_MALL_ID, shoppingMallAssets } from "../models/shoppingMallCatalog.ts";
import { isModernHouse16 } from "../models/modernHouse16.ts";
import { house16Available, house16Url } from "../models/modernHouse16Art";
import { isCornerHotelAccessAsset } from "../models/cornerHotelAccess.ts";
import { cornerHotelAccessAvailable } from "../models/cornerHotelAccessArt";

export type PortraitSource = { url: string; node?: string };

/** Resolve the *actual* prefab geometry, never a lookalike image from another kit. */
export function portraitSource(piece: Piece): PortraitSource | null {
  const kit = kitAsset(piece.id);
  if (kit) return { url: `/models/roads/${kit.lodFiles[0]}`, node: kit.node };
  if (piece.road) {
    const road = roadAsset(piece.road.asset);
    return road ? { url: road.lods[0].url } : null;
  }
  if (piece.model) {
    const model = modelAsset(piece.model.asset);
    if (model && isModernHouse16(model.id))
      return house16Available() ? { url: house16Url(), node: model.source_node } : null;
    return model && !model.lods[0].url.startsWith("local:") ? { url: model.lods[0].url } : null;
  }
  if (piece.vehicle) {
    const vehicle = vehicleAsset(piece.vehicle.asset);
    return vehicle ? { url: vehicle.url } : null;
  }
  const prop = streetProp(piece.id);
  return prop
    ? { url: prop.source!, node: prop.node }
    : null;
}

// A single offscreen renderer serves the whole library. Do not mount a WebGL
// Canvas in every tile: browsers limit contexts and the editor already has one.
const portraits = new Map<string, Promise<string>>();
let queue: Promise<unknown> = Promise.resolve();
let renderer: WebGLRenderer | null = null;

export function prefabPortrait(piece: Piece): Promise<string> | null {
  if (piece.model && isCornerHotelAccessAsset(piece.model.asset) && !cornerHotelAccessAvailable()) return null;
  if (piece.model?.asset === SHOPPING_MALL_ID) {
    const asset = shoppingMallAssets[0];
    if (!asset) return null;
    return objectPortrait("mall-" + asset.chunks.filter(c => c.role === "shell").map(c => c.sha256).join("-"), async () => {
      const [{Group}, {readMallChunk, shoppingMallAvailable}, {releaseMallScene}] = await Promise.all([
        import("three"), import("../models/shoppingMallArt"), import("../models/shoppingMallTextures"),
      ]);
      if (!shoppingMallAvailable()) throw Error("Shopping mall is not ready");
      const object = new Group(), rooms: ThreeGroup[] = [];
      try {
        for (const chunk of asset.chunks.filter(c => c.role === "shell")) {
          const room = await readMallChunk(chunk, new AbortController().signal);
          rooms.push(room); object.add(room);
        }
        return {object, dispose: () => rooms.forEach(releaseMallScene)};
      } catch (error) {
        rooms.forEach(releaseMallScene);
        throw error;
      }
    });
  }
  const source = portraitSource(piece);
  if (!source) return null;
  const key = `${source.url}#${source.node ?? "scene"}`;
  return cachedPortrait(key, () => renderPortrait(source));
}

function cachedPortrait(key: string, render: () => Promise<string>): Promise<string> {
  let result = portraits.get(key);
  if (!result) {
    result = queue.then(render);
    // A missing/invalid asset should allow retry next time the library opens.
    result.catch(() => portraits.delete(key));
    portraits.set(key, result);
    queue = result.catch(() => undefined);
  }
  return result;
}

type PortraitObject = { object: Object3D; dispose: () => void };
type PortraitOptions = { background?: string; direction?: readonly [number, number, number]; warm?: boolean };

/** Authored procedural furnishings use the same queued renderer as model tiles.
 * The factory must own its resources, so disposal cannot affect the live room. */
export function objectPortrait(key: string, create: () => Promise<PortraitObject>, options: PortraitOptions = {}): Promise<string> {
  return cachedPortrait(`object:${key}`, async () => {
    const asset = await create();
    try { return await renderObject(asset.object, options); }
    finally { asset.dispose(); }
  });
}

async function renderPortrait(source: PortraitSource): Promise<string> {
  const [three, { GLTFLoader }, { DRACOLoader }, { assetUrl }] = await Promise.all([
    import("three"),
    import("three/addons/loaders/GLTFLoader.js"),
    import("three/addons/loaders/DRACOLoader.js"),
    import("../../assets/runtimeAssets.ts"),
  ]);
  const decoder = new DRACOLoader();
  decoder.setDecoderPath("/draco/");
  const loader = new GLTFLoader();
  loader.setDRACOLoader(decoder);
  try {
    const gltf = await loader.loadAsync(assetUrl(source.url));
    const original = source.node
      ? gltf.scene.getObjectByName(source.node)
      : gltf.scene;
    if (!original) throw Error(`Missing portrait node ${source.node}`);
    const object = original.clone(true);
    const image = await renderObject(object);
    // Our GLTFLoader is private to thumbnails, so its temporary GPU resources
    // can go away once the photo has been captured.
    gltf.scene.traverse((item) => {
      if (!(item instanceof three.Mesh)) return;
      item.geometry.dispose();
      for (const material of Array.isArray(item.material) ? item.material : [item.material]) {
        for (const value of Object.values(material)) {
          if (value instanceof three.Texture) value.dispose();
        }
        material.dispose();
      }
    });
    return image;
  } finally {
    decoder.dispose();
  }
}

async function renderObject(object: Object3D, options: PortraitOptions = {}): Promise<string> {
  const three = await import("three");
  renderer ??= new three.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
  const target = renderer;
  target.setSize(240, 144);
  target.setPixelRatio(1);
  target.outputColorSpace = three.SRGBColorSpace;
  target.toneMapping = three.ACESFilmicToneMapping;
  target.toneMappingExposure = 1.15;
  const scene = new three.Scene();
  scene.background = new three.Color(options.background ?? "#172534");
  scene.add(new three.HemisphereLight(options.warm ? "#fff0d7" : "#eff6ff", options.warm ? "#544a40" : "#354255", 2.1));
  const light = new three.DirectionalLight("#ffffff", 2.8);
  light.position.set(7, 14, 10);
  scene.add(light);
  try {
    // Catalog nodes are positioned at their module inlet; center the rendered
    // bounds, including all meshes rather than relying on that inlet pivot.
    scene.add(object);
    const bounds = new three.Box3().setFromObject(object);
    if (bounds.isEmpty()) throw Error("Empty portrait geometry");
    const center = bounds.getCenter(new three.Vector3());
    const size = bounds.getSize(new three.Vector3());
    const camera = new three.PerspectiveCamera(35, 240 / 144, 0.01, 1e6);
    const direction = new three.Vector3(...(options.direction ?? [0.95, 1.25, 1.5] as const)).normalize();
    // Fit the projected extent to both axes (a long bridge must not be cropped).
    const distance = Math.max(size.length() * 1.65, 1);
    camera.position.copy(center).addScaledVector(direction, distance);
    camera.lookAt(center);
    camera.updateMatrixWorld();
    const boxCorners = [
      [bounds.min.x, bounds.min.y, bounds.min.z],
      [bounds.min.x, bounds.min.y, bounds.max.z],
      [bounds.min.x, bounds.max.y, bounds.min.z],
      [bounds.min.x, bounds.max.y, bounds.max.z],
      [bounds.max.x, bounds.min.y, bounds.min.z],
      [bounds.max.x, bounds.min.y, bounds.max.z],
      [bounds.max.x, bounds.max.y, bounds.min.z],
      [bounds.max.x, bounds.max.y, bounds.max.z],
    ];
    let maxX = 0, maxY = 0;
    for (const [x, y, z] of boxCorners) {
      const p = new three.Vector3(x, y, z).project(camera);
      maxX = Math.max(maxX, Math.abs(p.x));
      maxY = Math.max(maxY, Math.abs(p.y));
    }
    const fit = Math.max(maxX / 0.83, maxY / 0.80, 0.01);
    camera.position.copy(center).addScaledVector(direction, distance * fit);
    camera.lookAt(center);
    target.render(scene, camera);
    return target.domElement.toDataURL("image/webp", 0.78);
  } finally {
    scene.remove(object);
    target.renderLists.dispose();
  }
}
