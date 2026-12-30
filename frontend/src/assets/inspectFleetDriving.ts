import {
  Box3, DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial, NoColorSpace,
  PerspectiveCamera, Scene, SRGBColorSpace,
  Texture, Vector3, WebGLRenderer, WebGLRenderTarget,
} from "three";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { GLTFLoader, type GLTFParser } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import roadPins from "../../scripts/staging-fleet-road.json" with { type: "json" };
import detail from "../../scripts/staging-fleet-detail.json" with { type: "json" };
import drivers from "../../scripts/staging-fleet-driving.json" with { type: "json" };
import { disposeVehicleAsset } from "../game/preview/disposeVehicleAsset.ts";
import { checkRoadModel } from "../game/preview/fleetCheck.ts";
import { applyTrialPaint } from "../vehicles/cosmetics/trialFinish.ts";
import { drivingModelUrl } from "../vehicles/drivingModelUrl.ts";
import { roadMetadata, stagingTestVehicle, type StagingTestVehicle } from "../vehicles/stagingTestVehicles.ts";
import { normalizedWheels } from "../vehicles/tools/normalizedWheels.ts";
import { auditReviewLamps } from "../vehicles/tools/reviewLamps.ts";
import { prepareReviewLampDraw } from "../vehicles/tools/reviewLampDraw.ts";
import { VehicleFlags } from "../store/input/protocol/inputMasks.ts";
import { SERVICE_BRAKE_LAMP } from "../vehicles/tools/roadLensData.ts";
import { splitRoadWheels } from "../vehicles/tools/packedRoadWheels.ts";
import { prepareTrialSurfaces } from "../vehicles/tools/trialSurfaces.ts";
import { sharedFleetImage } from "./fleetImageCache.ts";
import { embeddedTextureImages } from "./embeddedTextureImages.ts";
import { verifyStagingRevision } from "./fleetDeliveryCheck.ts";
import { compareNinjaFrames } from "./inspectNinjaDrive.ts";
import { assetReleaseId, assetUrl } from "./runtimeAssets.ts";

type Pin = { url: string; size: number; sha256: string };
type Dimensions = number | [width: number, height: number];
type Layout = {
  prefix: number; first: number; count: number; resize: Record<number, Dimensions>;
  palette?: number; normals?: number[]; blends?: number[];
  masks?: number[]; packed?: number[]; emissive?: number[];
  jpeg?: number[]; sharedNormal?: number; target?: 1024 | 2048;
  aliases?: Record<number, number>;
};
type Profile = Layout & { slug: string; label: string; geometry: string };
const profiles: Profile[] = [
  { slug: "sprinter-2006", label: "Sprinter", geometry: "cf40deec93279c7fe8d4b79625d84edb4ba999d3d439c7d4a88faab2cc1fe003",
    prefix: 1252592, first: 112, count: 9, normals: [7], blends: [0, 6, 8],
    resize: { 0:4096, 1:4096, 2:4096, 3:4096, 4:4096, 5:4096, 6:4096, 7:4096, 8:4096 } },
  { slug: "camry-xv70-hybrid", label: "Camry", geometry: "a8fcbc29c7e8f7f5f970dfdbb229b2f6666114107a89ad83c428f4b05b90ee85",
    prefix: 36080820, first: 1106, count: 18,
    palette: 0, resize: { 0:4096, 2:4096 } },
  { slug: "land-cruiser-lc300-vxr", label: "LC300", geometry: "bfbbf0bb9a35e601d873c815066e6666787231b67f299cecdc71f0a1f36b2c81",
    prefix: 30074956, first: 6530, count: 10, resize: { 0:4096, 6:3072 } },
  { slug: "fortuner-sigma4", label: "Fortuner", geometry: "d51ee61340100db5ed4384e7c9afccfbe314e4af9a0d0f605ea64fd684a06cc3",
    prefix: 44590096, first: 1386, count: 13, palette: 0, resize: { 0:4096 } },
];

const detailProfiles: Profile[] = [
  { slug: "kawasaki-ninja-zx-6r", label: "ZX-6R", geometry: "b7d58327bcf227c6805bf459ee4c813f9b78d7ac91688e0145bb081fa50eac01",
    prefix: 9111088, first: 441, count: 13,
    masks: [0, 7], normals: [1, 5, 8, 11], packed: [2, 6, 9, 12], emissive: [3],
    resize: Object.fromEntries(Array.from({ length: 13 }, (_, i) => [i, 4096])) },
  { slug: "corvette-stingray-harlows", label: "Harlows Corvette", geometry: "827009abbd12816ac0b0c59524d54c25dd17e8c2c79c8322de0d91ad55faa3f0",
    prefix: 5435912, first: 293, count: 33, blends: [18, 20, 22, 28], normals: [0], sharedNormal: 0,
    jpeg: [12, 13], resize: { 12: 4096, 13: 4096, 18: 2134, 20: [1600, 3200], 22: 2134, 28: 4096 } },
  { slug: "trueno-ae86-project-d", label: "Project D AE86", geometry: "062cc412f45af8ff82f7cca202ddbe638e8d7b766bb2b46665d8ddff25a4655e",
    prefix: 2791780, first: 209, count: 22, blends: [12], resize: { 12: 4268 } },
];

const roadProfiles: Profile[] = [
  { slug: "bmw-m3-e46-m2-motoring", label: "M3 E46 M2 Motoring", geometry: "64c6ead16129a81ec6a60020012864188b6755a5508ea7043e7fc908c0089d2b",
    prefix: 2031612, first: 689, count: 27, target: 1024, blends: [5], resize: { 5: 2134 } },
  { slug: "wrx-sti-spec-c", label: "WRX STI Spec C", geometry: "7e3c750bc23186242cfed6499d21f8d268806f272f63efc781f99a8055c8ea1b",
    prefix: 1081776, first: 406, count: 16, target: 1024, resize: { 0: 2048 } },
  { slug: "civic-ek9-spoon", label: "Civic EK9 Spoon", geometry: "5436e74adaabe35c79aed2be3d21e391f807ca3a0f6da4a96b307c9477f0eb71",
    prefix: 12754556, first: 571, count: 64, target: 1024, blends: [10],
    aliases: { 18: 16, 25: 4, 28: 1, 46: 1, 53: 52 }, resize: { 10: 2048 } },
  { slug: "wrangler-rubicon-4xe-2024", label: "Wrangler Rubicon 4xe", geometry: "43f6fb80cbd3b3776e99324ebd49ab4d56ba566fbef518f8abf6917dfc7c722e",
    prefix: 27754708, first: 330, count: 33, target: 1024, jpeg: [14], masks: [25], resize: { 14: 2048, 25: 2048 } },
  { slug: "wrangler-sport-s-1941-2025", label: "Wrangler Sport S", geometry: "1ff933be489a1d1fc8e19c5f7a111164f3417c7415da2f19e0ebfef90692fc10",
    prefix: 23218372, first: 415, count: 59, target: 1024, masks: [56], resize: { 56: 2048 } },
];

class FleetFailure extends Error { override name = "FleetCheck"; }
function requireCheck(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new FleetFailure(reason);
}

export function fleetDrivingPlan(entries: Pin[] = drivers) {
  return plan(entries, profiles);
}

export function fleetDetailPlan(entries: Pin[] = detail) {
  return plan(entries, detailProfiles);
}

export function fleetRoadPlan(entries: Pin[] = roadPins) {
  return plan(entries, roadProfiles);
}

function plan(entries: Pin[], allowed: Profile[]) {
  requireCheck(entries.length > 0 && new Set(entries.map(entry => entry.url)).size === entries.length &&
    new Set(entries.map(entry => entry.sha256)).size === entries.length, "Missing or duplicate driving models");
  return entries.map(drive => {
    const profile = allowed.find(p => drive.url === "/models/staging-driving/" + p.slug + (p.target === 1024 ? "-1k.glb" : "-2k.glb"));
    requireCheck(profile, "Unexpected driving model");
    const id = "review-" + profile.slug;
    const vehicle = stagingTestVehicle(id), source = roadMetadata.get(id);
    requireCheck(vehicle && source && vehicle.url === source.url &&
      source.url === "/models/staging-evaluation/vehicles/normalized/" + profile.slug + ".glb" &&
      /^[a-f0-9]{64}$/.test(drive.sha256) && drive.sha256 !== source.sha256 &&
      Number.isSafeInteger(drive.size) && drive.size > profile.prefix && drive.size < source.size,
      "Invalid source or candidate pin");
    return { profile, vehicle, source, drive };
  });
}

function verifyFleetChoice(vehicle: StagingTestVehicle, candidate: string) {
  const selected = drivingModelUrl(vehicle);
  requireCheck(selected === candidate, "The network vehicle did not select the reviewed driving model");
  return selected;
}

function dimensions(shape: Dimensions, candidate: boolean, target = 2048) {
  const [w, h] = typeof shape === "number" ? [shape, shape] : shape;
  const scale = candidate ? target / Math.max(w, h) : 1;
  return [Math.round(w * scale), Math.round(h * scale)] as const;
}

async function hash(bytes: BufferSource) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}

type Document = {
  buffers: { byteLength: number; uri?: string }[];
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number }[];
  images: { mimeType: string; bufferView: number; uri?: string }[];
};

// Read dimensions from the first baseline or progressive JPEG frame header.
// Embedded metadata can contain thumbnails, so walk markers by segment size.
function jpegDimensions(view: DataView, width: number, height: number) {
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return false;
  let p = 2;
  while (p + 4 <= view.byteLength && view.getUint8(p++) === 0xff) {
    while (p < view.byteLength && view.getUint8(p) === 0xff) p++;
    if (p + 3 > view.byteLength) return false;
    const marker = view.getUint8(p++), length = view.getUint16(p);
    if (marker === 0xda || marker === 0xd9 || length < 2 || p + length > view.byteLength) return false;
    if (marker === 0xc0 || marker === 0xc2) {
      return length === 17 && view.getUint8(p + 2) === 8 && view.getUint8(p + 7) === 3 &&
        view.getUint16(p + 3) === height && view.getUint16(p + 5) === width;
    }
    p += length;
  }
  return false;
}

// Compare the entire GLB document, including indices, attributes, samplers,
// KHR_texture_transform and alpha settings. Normalize only relocated image
// offsets, resized lengths and the BIN size in this separate metadata copy.
export async function fleetGlbSignature(bytes: ArrayBuffer, profile: Layout, candidate: boolean) {
  const data = new DataView(bytes);
  const end = 20 + data.getUint32(12, true), bin = end + 8;
  requireCheck(data.getUint32(0, true) === 0x46546c67 && data.getUint32(4, true) === 2 &&
    data.getUint32(8, true) === bytes.byteLength && data.getUint32(16, true) === 0x4e4f534a &&
    bin + profile.prefix < bytes.byteLength && data.getUint32(end + 4, true) === 0x004e4942 &&
    data.getUint32(end, true) === bytes.byteLength - bin, "Invalid GLB");
  const doc: Document = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, end - 20)));
  const size = doc.buffers[0].byteLength;
  requireCheck(doc.buffers.length === 1 && doc.buffers[0].uri === undefined &&
    size <= bytes.byteLength - bin && bytes.byteLength - bin - size < 4 &&
    doc.images.length === profile.count && doc.bufferViews.length === profile.first + profile.count &&
    doc.bufferViews.slice(0, profile.first).every(v => v.buffer === 0 && (v.byteOffset ?? 0) >= 0 &&
      v.byteLength > 0 && (v.byteOffset ?? 0) + v.byteLength <= profile.prefix), "Unexpected geometry layout");
  const unchanged: string[] = [];
  const offsets = doc.bufferViews.slice(profile.first).map(v => v.byteOffset);
  let cursor = profile.prefix;
  for (const [i, image] of doc.images.entries()) {
    const view = doc.bufferViews[image.bufferView], offset = view.byteOffset ?? 0;
    const start = bin + offset;
    requireCheck(image.bufferView === profile.first + i && image.uri === undefined && view.buffer === 0 &&
      view.byteLength > 0 && offset + view.byteLength <= size, "Invalid image range");
    const donor = profile.aliases?.[i];
    if (donor === undefined) {
      requireCheck(offset === Math.ceil(cursor / 4) * 4, "Invalid image range");
      cursor = offset + view.byteLength;
    } else {
      // A shared image has its own glTF binding and no additional payload.
      requireCheck(donor >= 0 && donor < i && !Object.hasOwn(profile.resize, donor) &&
        !Object.hasOwn(profile.resize, i) && offset === offsets[donor] &&
        view.byteLength === doc.bufferViews[profile.first + donor].byteLength &&
        image.mimeType === "image/png" && doc.images[donor].mimeType === image.mimeType, "Invalid shared PNG");
    }
    view.byteOffset = 0;
    if (Object.hasOwn(profile.resize, i)) {
      const [w, h] = dimensions(profile.resize[i], candidate, profile.target);
      if (profile.jpeg?.includes(i)) {
        requireCheck(image.mimeType === "image/jpeg" &&
          jpegDimensions(new DataView(bytes, start, view.byteLength), w, h), "Wrong JPEG dimensions");
      } else {
        requireCheck(image.mimeType === "image/png" && view.byteLength >= 33 &&
          data.getUint32(start) === 0x89504e47 && data.getUint32(start + 4) === 0x0d0a1a0a &&
          data.getUint32(start + 12) === 0x49484452 && data.getUint32(start + 16) === w &&
          data.getUint32(start + 20) === h, "Wrong PNG dimensions");
        const type = data.getUint8(start + 25);
        const alpha = profile.blends?.includes(i) || profile.masks?.includes(i);
        const expected = alpha ? 6 : profile.palette === i ? 3 : 2;
        requireCheck(type === expected || (candidate && profile.palette === i && type === 2),
          "Unexpected PNG color type");
      }
      view.byteLength = 0;
    } else {
      const digest = await hash(new Uint8Array(bytes, start, view.byteLength));
      if (i === profile.sharedNormal) requireCheck(image.mimeType === "image/png" &&
        digest === "06d4c37a1bc741039d34af2f57b7fb493a4b50a4f26a7f73d0f63a60916c0327", "Shared normal changed");
      unchanged.push(digest);
    }
  }
  requireCheck(cursor === size, "Unexpected image tail");
  doc.buffers[0].byteLength = 0;
  const metadata = JSON.stringify(doc, (_, value) => value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]])) : value);
  return {
    geometry: await hash(new Uint8Array(bytes, bin, profile.prefix)),
    layout: await hash(new TextEncoder().encode(metadata)),
    retained: unchanged.join(""),
  };
}

type Alpha = { transparent: boolean; depthWrite: boolean; alphaTest: number };
export function checkFleetAlpha(material: Alpha, mode: string, cutoff = .5) {
  const blended = mode === "BLEND", masked = mode === "MASK";
  requireCheck((blended || masked || mode === "OPAQUE") && material.transparent === blended &&
    material.depthWrite !== blended && material.alphaTest === (masked ? cutoff : 0), "Alpha binding changed");
}

type Cutouts = Map<HTMLImageElement, number>;
async function checkDecodes(parser: GLTFParser, profile: Profile, candidate: boolean,
  images: Set<HTMLImageElement>, cutouts: Cutouts) {
  const verified = new Set<number>();
  let sharedNormal: Texture | undefined;
  for (const [slot, entry] of parser.json.materials.entries()) {
    const pbr = entry.pbrMetallicRoughness;
    const bindings = [
      ["map", pbr?.baseColorTexture], ["normalMap", entry.normalTexture],
      ["roughnessMap", pbr?.metallicRoughnessTexture], ["emissiveMap", entry.emissiveTexture],
    ] as const;
    for (const [role, binding] of bindings) {
      if (!binding) continue;
      const index: number = parser.json.textures[binding.index].source;
      const resized = Object.hasOwn(profile.resize, index);
      const shape = resized ? profile.resize[index] : index === profile.sharedNormal ? 512 : undefined;
      if (!shape) continue;
      const material = await parser.getDependency("material", slot);
      const map: Texture | null = material[role];
      const image = map?.image;
      const [w, h] = dimensions(shape, candidate && resized, profile.target);
      const expected = profile.normals?.includes(index) ? "normalMap" :
        profile.packed?.includes(index) ? "roughnessMap" : profile.emissive?.includes(index) ? "emissiveMap" : "map";
      const color = role === "map" || role === "emissiveMap";
      requireCheck(role === expected && map && map.colorSpace === (color ? SRGBColorSpace : NoColorSpace),
        "Texture role changed");
      requireCheck(image instanceof HTMLImageElement && image.complete &&
        image.naturalWidth === w && image.naturalHeight === h, "Image decode failed");
      if (role === "roughnessMap") {
        requireCheck(material.metalnessMap?.image === image && material.metalnessMap.colorSpace === NoColorSpace,
          "Packed material channels changed");
      }
      if (role === "map") {
        const mode = profile.masks?.includes(index) ? "MASK" : profile.blends?.includes(index) ? "BLEND" : "OPAQUE";
        requireCheck((entry.alphaMode ?? "OPAQUE") === mode, "Unexpected alpha mode");
        checkFleetAlpha(material, mode, entry.alphaCutoff);
        if (mode === "MASK") cutouts.set(image, entry.alphaCutoff ?? .5);
      }
      if (index === profile.sharedNormal) sharedNormal = map;
      verified.add(index);
      images.add(image);
    }
  }
  const expected = Object.keys(profile.resize).length + Number(profile.sharedNormal !== undefined);
  requireCheck(verified.size === expected && cutouts.size === (profile.masks?.length ?? 0), "Missing texture source");
  return sharedNormal;
}

// Collect resolved runtime roles as well as the original GLB metadata. Vehicle
// preparation can change glazing, transparency, map selection and paint masks.
function surfaceSignature(root: Group, images: Set<HTMLImageElement>, cutouts: Cutouts) {
  const slots: unknown[] = [], visibleCutouts = new Set<HTMLImageElement>();
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      const maps = [];
      for (const [key, value] of Object.entries(material)) {
        if (!(value instanceof Texture)) continue;
        const image = value.image as { width: number; height: number } | null;
        requireCheck(image && image.width > 0 && image.height > 0, "Broken material image");
        if (image instanceof HTMLImageElement) {
          images.add(image);
          if (key === "map" && cutouts.has(image) && material.visible && node.visible) {
            checkFleetAlpha(material, "MASK", cutouts.get(image));
            visibleCutouts.add(image);
          }
        }
        maps.push([key, value.channel, value.colorSpace, value.wrapS, value.wrapT, value.magFilter,
          value.minFilter, value.flipY, value.offset.toArray(), value.center.toArray(),
          value.repeat.toArray(), value.rotation]);
      }
      const finish = material instanceof MeshStandardMaterial
        ? [material.color.toArray(), material.roughness, material.metalness, material.normalScale.toArray()] : null;
      slots.push([material.name, material.type, material.visible, finish, material.opacity, material.alphaTest, material.transparent,
        material.depthWrite, material.side, !!material.userData.cabinWindow, maps]);
    }
  });
  requireCheck(visibleCutouts.size === cutouts.size, "Missing rendered cutout");
  return JSON.stringify(slots);
}

const width = 640, height = 360;
export type Frame = { pixels: Uint8Array; triangles: number; calls: number };

function draw(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, target: WebGLRenderTarget): Frame {
  renderer.render(scene, camera);
  const pixels = new Uint8Array(width * height * 4);
  renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
  const gl = renderer.getContext();
  const { triangles, calls } = renderer.info.render;
  let covered = 0, lit = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    covered++;
    if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 24) lit++;
  }
  requireCheck(!gl.isContextLost() && gl.getError() === gl.NO_ERROR && triangles > 0 && calls > 0 &&
    covered > width * height * .01 && covered < width * height * .9 && lit > 100, "Invalid render");
  return { pixels, triangles, calls };
}

type LampDraw = NonNullable<ReturnType<typeof prepareReviewLampDraw>>;
type Lamps = { headlights: number; brakes: number; draw: LampDraw };

// Compare the actual network lamp mesh against the same unlit vehicle. Verify
// both sides independently, including a second render after releasing the brake.
function checkLights(lamps: Lamps, rig: Group, camera: PerspectiveCamera, center: Vector3,
  distance: number, frame: () => Frame) {
  const { draw: lamp, headlights, brakes } = lamps;
  function changed(a: Uint8Array, b: Uint8Array, red: boolean) {
    const sides = [0, 0];
    for (let i = 0; i < a.length; i += 4) {
      const delta = red ? (b[i] - b[i + 1]) - (a[i] - a[i + 1]) :
        b[i] + b[i + 1] + b[i + 2] - a[i] - a[i + 1] - a[i + 2];
      if (delta > 12) sides[Number((i / 4) % width >= width / 2)]++;
    }
    return Math.min(...sides);
  }
  rig.add(lamp.mesh);
  const counts: number[] = [];
  try {
    for (const rear of [false, true]) {
      if (!(rear ? brakes : headlights)) continue;
      camera.position.set(0, .035, rear ? -1 : 1).setLength(distance).add(center);
      camera.lookAt(center);
      lamp.update(0, 0);
      const off = frame();
      lamp.update(rear ? 0 : VehicleFlags.HEADLIGHTS, rear ? SERVICE_BRAKE_LAMP : 0);
      const on = frame();
      requireCheck(on.calls === off.calls + 1, "Lamp draw count changed");
      const pixels = changed(off.pixels, on.pixels, rear);
      requireCheck(pixels > 0, rear ? "Brake pair obscured" : "Headlight pair obscured");
      counts.push(pixels);
      if (!rear) {
        lamp.update(0, 8);
        const high = frame();
        requireCheck(changed(off.pixels, high.pixels, false) > 0, "High beams obscured");
      }
      lamp.update(0, 0);
      const reset = frame();
      requireCheck(reset.calls === off.calls && reset.pixels.every((v, i) => v === off.pixels[i]),
        "Lights stayed on");
    }
  } finally { rig.remove(lamp.mesh); }
  return Math.min(...counts);
}

type Hub = {
  definition: { left: boolean; steers: boolean };
  spin: { children: unknown[] };
};

export function checkFleetHubs(wheels: Hub[], bike: boolean) {
  // Motorcycle wheels share a centerline, so the distinguishing axis is the
  // steering axle. A four-wheeler also needs a left and right hub per axle.
  const expected = bike ? 2 : 4;
  const positions = wheels.map(({ definition: d }) => Number(d.steers) * 2 + Number(!bike && d.left));
  requireCheck(wheels.length === expected && wheels.every(w => w.spin.children.length > 0) &&
    new Set(positions).size === expected, "Incomplete steering rig");
}

export function renderFleetViews(renderer: WebGLRenderer, rig: Group, root: Group, vehicle: StagingTestVehicle,
  images: Set<HTMLImageElement>, cutouts: Cutouts, lamps?: Lamps,
  compare?: (view: number, drawView: () => Frame) => Frame) {
  const bounds = new Box3().setFromObject(root, true);
  const center = bounds.getCenter(new Vector3());
  center.y -= vehicle.originY;
  const size = bounds.getSize(new Vector3());
  const distance = Math.max(size.z * 1.15, size.y * 2.7, size.x * 2.6);
  const road = checkRoadModel(root.clone(true), vehicle);
  const bike = roadMetadata.get(vehicle.id)?.kind === "Motorcycle";
  requireCheck(road.wheels === (bike ? 2 : 4) && (bike || road.windows > 0) &&
    road.finishes >= 4 && road.paintedParts > 0, "Road fit, tint or paint mismatch");
  const steering = new Group();
  rig.add(steering);
  let wheels = splitRoadWheels(root, vehicle.id, steering);
  if (!wheels.length) wheels = normalizedWheels(root, vehicle, steering);
  checkFleetHubs(wheels, bike);
  const hubs = wheels.map(w => [w.definition.center, w.definition.steers, w.definition.left, w.spin.children.length]);
  rig.position.y = -vehicle.originY;
  const restore = prepareTrialSurfaces(vehicle.id, root, steering);
  const target = new WebGLRenderTarget(width, height);
  target.texture.colorSpace = SRGBColorSpace;
  try {
    const scene = new Scene(), key = new DirectionalLight(0xfff5eb, 2.4);
    key.position.set(4, 7, 5);
    const fill = new DirectionalLight(0xc9e0ff, 2.1);
    fill.position.set(-4, 3, -3);
    scene.add(rig, key, fill, new HemisphereLight(0xeaf6ff, 0x435264, 1.8));
    const camera = new PerspectiveCamera(42, width / height, .05, 50);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0, 0);
    if (vehicle.id === "review-corvette-stingray-harlows") {
      let clear = 0, solid = 0;
      root.traverse(node => {
        if (!(node instanceof Mesh) || !Array.isArray(node.material)) return;
        const [rear, front] = node.material;
        if (!rear?.transparent || !front?.visible || !node.visible) return;
        if (rear.name === "Light_glass" && front.userData.opticalCover && front.transparent &&
            !front.depthWrite && front.opacity <= .14) clear++;
        if (rear.name === "Light" && front.map === rear.map && front.normalMap === rear.normalMap &&
            !front.transparent && front.depthWrite && front.depthTest) solid++;
      });
      requireCheck(clear === 1 && solid === 1, "Torrey cover or reflector mismatch");
    }
    const factory = surfaceSignature(rig, images, cutouts);
    const frames: Frame[] = [];
    // Rear chase, side profile, then front three-quarter with metallic paint
    // and the front hubs turned. Keep the same poses for both representations.
    const poses = [[-.18, .32, -1], [1, .13, .04], [-.7, .27, 1]];
    let painted = "";
    for (const [view, [x, y, z]] of poses.entries()) {
      camera.position.set(x, y, z).setLength(distance).add(center);
      camera.lookAt(center);
      for (const wheel of wheels) {
        wheel.pivot.rotation.y = view === 2 && wheel.definition.steers ? .22 : 0;
        wheel.spin.rotation.x = .65 * view;
      }
      const reset = view === 2 ? applyTrialPaint(root, vehicle.id, { color: "#dd1100", finish: "Metallic" }) : undefined;
      try {
        if (reset) painted = surfaceSignature(rig, images, cutouts);
        const drawView = () => draw(renderer, scene, camera, target);
        frames.push(compare ? compare(view, drawView) : drawView());
      } finally { reset?.(); }
    }
    requireCheck(painted !== factory && surfaceSignature(rig, images, cutouts) === factory, "Paint or restore failed");
    const lampPixels = lamps ? checkLights(lamps, rig, camera, center, distance,
      () => draw(renderer, scene, camera, target)) : 0;
    return { frames, road, lampPixels, signature: JSON.stringify([road, hubs, factory, painted,
      lamps?.headlights, lamps?.brakes]) };
  } finally {
    renderer.setRenderTarget(null);
    target.dispose();
    restore();
  }
}

export async function fetchFleetModel(pin: Pin) {
  const url = assetUrl(pin.url);
  requireCheck(url === "/__staging-assets/" + assetReleaseId + pin.url, "Incorrect release route");
  const response = await fetch(url, { mode: "same-origin", credentials: "same-origin",
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(180_000) });
  requireCheck(response.status === 200 && !response.headers.has("content-encoding") &&
    !response.headers.has("content-range") && response.headers.get("content-length") === String(pin.size),
    "Unexpected model response");
  const bytes = await response.arrayBuffer();
  requireCheck(bytes.byteLength === pin.size && await hash(bytes) === pin.sha256, "File digest mismatch");
  return { bytes, url };
}

async function capture(pin: Pin, candidate: boolean, profile: Profile, vehicle: StagingTestVehicle,
  renderer: WebGLRenderer, loader: GLTFLoader) {
  const { bytes, url } = await fetchFleetModel(pin);
  const glb = await fleetGlbSignature(bytes, profile, candidate);
  requireCheck(glb.geometry === profile.geometry, "Geometry digest mismatch");
  const { scene, parser } = await loader.parseAsync(bytes, url.slice(0, url.lastIndexOf("/") + 1));
  const rig = new Group(), images = new Set<HTMLImageElement>();
  const cutouts: Cutouts = new Map();
  rig.add(scene);
  let lamps: Lamps | undefined;
  let phase = "Decoding textures";
  try {
    const sharedNormal = await checkDecodes(parser, profile, candidate, images, cutouts);
    if (roadProfiles.includes(profile) || vehicle.id === "review-corvette-stingray-harlows") {
      phase = "Measuring lenses";
      const audit = auditReviewLamps(vehicle.id, scene);
      requireCheck(audit?.ok, "Measured lamp geometry changed");
      if (vehicle.id === "review-corvette-stingray-harlows")
        requireCheck(audit.headlights === 296 && !audit.brakes, "Torrey projector count changed");
      phase = "Preparing lamp geometry";
      const draw = prepareReviewLampDraw(vehicle.id, scene);
      requireCheck(draw, "Missing lamp surface");
      lamps = { ...audit, draw };
    }
    phase = "Rendering vehicle";
    return { ...glb, sharedNormal, ...renderFleetViews(renderer, rig, scene, vehicle, images, cutouts, lamps),
      lights: lamps ? [lamps.headlights && "headlights", lamps.brakes && "brakes"].filter(Boolean).join(" + ") : "" };
  } catch (error) {
    if (error instanceof FleetFailure) throw error;
    const kind = error instanceof TypeError ? "type" : error instanceof RangeError ? "range" :
      error instanceof ReferenceError ? "reference" : "render";
    throw new FleetFailure(phase + " failed (" + kind + ")");
  } finally {
    lamps?.draw.dispose();
    disposeVehicleAsset(rig);
    renderer.renderLists.dispose();
    images.forEach(image => {
      if (!sharedFleetImage(image) && (image.naturalWidth > 512 || image.naturalHeight > 512))
        image.removeAttribute("src");
    });
  }
}

export function compareFleetViews(a: Frame[], b: Frame[]) {
  requireCheck(a.length === 3 && b.length === 3, "Incomplete views");
  const views = a.map((frame, i) => {
    const other = b[i];
    requireCheck(frame.triangles === other.triangles && frame.calls === other.calls, "Draw counts changed");
    return compareNinjaFrames(frame.pixels, other.pixels);
  });
  const rgb = Math.max(...views.map(v => v.colorError));
  const alpha = Math.max(...views.map(v => v.alphaError));
  const mask = Math.max(...views.map(v => v.maskError)) * 100;
  return { pass: views.every(v => v.pass), rgb, alpha, mask };
}

async function comparePair({ profile, vehicle, source, drive }: ReturnType<typeof fleetDrivingPlan>[number],
  progress: (status: string) => void) {
  const selected = verifyFleetChoice(vehicle, drive.url);
  const renderer = new WebGLRenderer({ alpha: true, antialias: false });
  const decoder = new DRACOLoader().setDecoderPath("/draco/").setWorkerLimit(2);
  try {
    const largest = Math.max(...Object.values(profile.resize)
      .flatMap(shape => dimensions(shape, false)));
    requireCheck(renderer.capabilities.maxTextureSize >= largest, "Source texture exceeds device limit");
    renderer.debug.onShaderError = () => { throw new FleetFailure("Shader error"); };
    const loader = new GLTFLoader().setDRACOLoader(decoder).setMeshoptDecoder(MeshoptDecoder)
      .register(embeddedTextureImages);
    progress("Checking original");
    const original = await capture(source, false, profile, vehicle, renderer, loader);
    progress("Checking selected driving model");
    const candidate = await capture({ ...drive, url: selected }, true, profile, vehicle, renderer, loader);
    progress("Comparing views");
    requireCheck(original.geometry === candidate.geometry, "Geometry changed");
    if (profile.sharedNormal !== undefined) {
      requireCheck(original.sharedNormal && candidate.sharedNormal &&
        original.sharedNormal !== candidate.sharedNormal &&
        original.sharedNormal.source !== candidate.sharedNormal.source, "Independent normal wrappers required");
      requireCheck(original.sharedNormal.image === candidate.sharedNormal.image, "Shared normal decoded twice");
    }
    requireCheck(original.layout === candidate.layout, "Material or GLB metadata changed");
    requireCheck(original.retained === candidate.retained, "Unselected image changed");
    requireCheck(original.signature === candidate.signature, "Steering, paint or surface mismatch");
    const { pass, rgb, alpha, mask } = compareFleetViews(original.frames, candidate.frames);
    const metrics = "RGB " + rgb.toFixed(2) + " · alpha " + alpha.toFixed(2) + " · mask " + mask.toFixed(2) + "%";
    requireCheck(pass, "View limit exceeded · " + metrics);
    const resized = Object.keys(profile.resize).length;
    const surfaces = candidate.road.wheels + " wheels · " + candidate.road.windows +
      (candidate.road.windows === 1 ? " pane" : " panes") +
      (profile.masks ? " · " + profile.masks.length + (profile.masks.length === 1 ? " cutout" : " cutouts") : "") +
      (profile.sharedNormal !== undefined ? " · normal image reused" : "");
    return "Driving selector verified · 3 views · " + resized + " resized · " + (profile.count - resized) +
      " unchanged · " + surfaces + (candidate.lights ? " · " + candidate.lights + " ≥" +
        Math.min(original.lampPixels, candidate.lampPixels) + " px/side" : "") + " · " + metrics;
  } finally {
    decoder.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

// Only safe numeric summaries leave each comparison. Never retain model bytes,
// captures, raw exceptions or upstream URLs in the page or persistent storage.
export async function inspectFleetDriving(commit: string, garage: string, update: (status: string) => void) {
  return inspectBatch(commit, garage, update, fleetDrivingPlan());
}

export async function inspectFleetDetail(commit: string, garage: string, update: (status: string) => void) {
  // Offline verification keeps the Project D pins. Staging serves its parts on the AE86 hero.
  const jobs = fleetDetailPlan().filter(({ vehicle }) => vehicle.id !== "review-trueno-ae86-project-d");
  requireCheck(jobs.length === 2, "Unexpected detail catalog size");
  return inspectBatch(commit, garage, update, jobs);
}

export async function inspectFleetRoad(commit: string, garage: string, update: (status: string) => void) {
  return inspectBatch(commit, garage, update, fleetRoadPlan());
}

async function inspectBatch(commit: string, garage: string, update: (status: string) => void,
  jobs: ReturnType<typeof fleetDrivingPlan>) {
  requireCheck(location.origin === "https://staging.avensky.com" && assetReleaseId &&
    garage.startsWith("/__staging-assets/" + assetReleaseId + "/"), "Unexpected staging release");
  const rows: string[] = [];
  let passed = 0;
  const report = (line: string) => update([...rows, line].join("\n"));
  try {
    for (const job of jobs) {
      await verifyStagingRevision(commit, garage);
      const label = job.profile.label + " · ";
      let phase = "Preparing renderer";
      report(label + phase + "…");
      try {
        const summary = await comparePair(job, progress => {
          phase = progress;
          report(label + phase + "…");
        });
        rows.push(label + "Pass · " + summary);
        passed++;
      } catch (error) {
        const reason = error instanceof FleetFailure ? error.message : "Verification incomplete";
        rows.push(label + "Failed · " + phase + " · " + reason);
      }
    }
    await verifyStagingRevision(commit, garage);
  } catch {
    report("Check stopped. Verify the staging revision and sign-in, then reload.");
    return false;
  }
  const wheels = jobs.some(job => job.source.kind === "Motorcycle") ? "2 or 4 wheels" : "4 wheels";
  report(passed + "/" + jobs.length + " passed · Each pass verifies 2 digests, " + wheels + " and 4 paint finishes.");
  return passed === jobs.length;
}
