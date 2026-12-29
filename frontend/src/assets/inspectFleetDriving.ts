import {
  Box3, DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial, NoColorSpace,
  PerspectiveCamera, Scene, SRGBColorSpace,
  Texture, Vector3, WebGLRenderer, WebGLRenderTarget,
} from "three";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { GLTFLoader, type GLTFParser } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import drivers from "../../scripts/staging-fleet-driving.json" with { type: "json" };
import { disposeVehicleAsset } from "../game/preview/disposeVehicleAsset.ts";
import { checkRoadModel } from "../game/preview/fleetCheck.ts";
import { applyTrialPaint } from "../vehicles/cosmetics/trialFinish.ts";
import { drivingModelUrl } from "../vehicles/drivingModelUrl.ts";
import { roadMetadata, stagingTestVehicle, type StagingTestVehicle } from "../vehicles/stagingTestVehicles.ts";
import { normalizedWheels } from "../vehicles/tools/normalizedWheels.ts";
import { splitRoadWheels } from "../vehicles/tools/packedRoadWheels.ts";
import { prepareTrialSurfaces } from "../vehicles/tools/trialSurfaces.ts";
import { embeddedTextureImages } from "./embeddedTextureImages.ts";
import { verifyStagingRevision } from "./fleetDeliveryCheck.ts";
import { compareNinjaFrames } from "./inspectNinjaDrive.ts";
import { assetReleaseId, assetUrl } from "./runtimeAssets.ts";

type Pin = { url: string; size: number; sha256: string };
type Layout = {
  prefix: number; first: number; count: number; resize: Record<number, number>;
  palette?: number; normal?: number; blends?: number[];
};
type Profile = Layout & { slug: string; label: string; geometry: string };
const profiles: Profile[] = [
  { slug: "sprinter-2006", label: "Sprinter", geometry: "cf40deec93279c7fe8d4b79625d84edb4ba999d3d439c7d4a88faab2cc1fe003",
    prefix: 1252592, first: 112, count: 9, normal: 7, blends: [0, 6, 8],
    resize: { 0:4096, 1:4096, 2:4096, 3:4096, 4:4096, 5:4096, 6:4096, 7:4096, 8:4096 } },
  { slug: "camry-xv70-hybrid", label: "Camry", geometry: "a8fcbc29c7e8f7f5f970dfdbb229b2f6666114107a89ad83c428f4b05b90ee85",
    prefix: 36080820, first: 1106, count: 18,
    palette: 0, resize: { 0:4096, 2:4096 } },
  { slug: "land-cruiser-lc300-vxr", label: "LC300", geometry: "bfbbf0bb9a35e601d873c815066e6666787231b67f299cecdc71f0a1f36b2c81",
    prefix: 30074956, first: 6530, count: 10, resize: { 0:4096, 6:3072 } },
  { slug: "fortuner-sigma4", label: "Fortuner", geometry: "d51ee61340100db5ed4384e7c9afccfbe314e4af9a0d0f605ea64fd684a06cc3",
    prefix: 44590096, first: 1386, count: 13, palette: 0, resize: { 0:4096 } },
];

class FleetFailure extends Error { override name = "FleetCheck"; }
function requireCheck(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new FleetFailure(reason);
}

export function fleetDrivingPlan(entries: Pin[] = drivers) {
  requireCheck(entries.length > 0 && new Set(entries.map(entry => entry.url)).size === entries.length &&
    new Set(entries.map(entry => entry.sha256)).size === entries.length, "Missing or duplicate driving models");
  return entries.map(drive => {
    const profile = profiles.find(p => drive.url === "/models/staging-driving/" + p.slug + "-2k.glb");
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
  // Before activation the game keeps its approved full model. The comparison
  // explicitly fetches a separate candidate and never changes the selection.
  requireCheck(drivingModelUrl(vehicle) === vehicle.url, "Unexpected driving selection");
  return candidate;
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
  let cursor = profile.prefix;
  for (const [i, image] of doc.images.entries()) {
    const view = doc.bufferViews[image.bufferView], offset = view.byteOffset ?? 0;
    const start = bin + offset;
    requireCheck(image.bufferView === profile.first + i && image.uri === undefined && view.buffer === 0 &&
      offset === Math.ceil(cursor / 4) * 4 && view.byteLength > 0 && offset + view.byteLength <= size,
      "Invalid image range");
    cursor = offset + view.byteLength;
    view.byteOffset = 0;
    if (Object.hasOwn(profile.resize, i)) {
      const edge = candidate ? 2048 : profile.resize[i];
      requireCheck(image.mimeType === "image/png" && view.byteLength >= 33 &&
        data.getUint32(start) === 0x89504e47 && data.getUint32(start + 4) === 0x0d0a1a0a &&
        data.getUint32(start + 12) === 0x49484452 && data.getUint32(start + 16) === edge &&
        data.getUint32(start + 20) === edge, "Wrong PNG dimensions");
      const type = data.getUint8(start + 25);
      const expected = profile.blends?.includes(i) ? 6 : profile.palette === i ? 3 : 2;
      requireCheck(type === expected || (candidate && profile.palette === i && type === 2),
        "Unexpected PNG color type");
      view.byteLength = 0;
    } else {
      unchanged.push(await hash(new Uint8Array(bytes, start, view.byteLength)));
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

async function checkDecodes(parser: GLTFParser, profile: Profile, candidate: boolean, images: Set<HTMLImageElement>) {
  const verified = new Set<number>();
  for (const [slot, entry] of parser.json.materials.entries()) {
    const bindings = [entry.pbrMetallicRoughness?.baseColorTexture, entry.normalTexture];
    for (const [role, binding] of bindings.entries()) {
      if (!binding) continue;
      const index: number = parser.json.textures[binding.index].source;
      if (!Object.hasOwn(profile.resize, index)) continue;
      const material = await parser.getDependency("material", slot);
      const normal = index === profile.normal;
      const blend = profile.blends?.includes(index) ?? false;
      const map: Texture | null = normal ? material.normalMap : material.map;
      const image = map?.image;
      const edge = candidate ? 2048 : profile.resize[index];
      requireCheck(normal === (role === 1) && (normal || (entry.alphaMode === "BLEND") === blend) &&
        (!blend || (material.transparent && !material.depthWrite)) &&
        map?.colorSpace === (normal ? NoColorSpace : SRGBColorSpace), "Texture role changed");
      requireCheck(image instanceof HTMLImageElement && image.complete &&
        image.naturalWidth === edge && image.naturalHeight === edge, "Image decode failed");
      verified.add(index);
      images.add(image);
    }
  }
  requireCheck(verified.size === Object.keys(profile.resize).length, "Missing texture source");
}

// Collect resolved runtime roles as well as the original GLB metadata. Vehicle
// preparation can change glazing, transparency, map selection and paint masks.
function surfaceSignature(root: Group, images: Set<HTMLImageElement>) {
  const slots: unknown[] = [];
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      const maps = [];
      for (const [key, value] of Object.entries(material)) {
        if (!(value instanceof Texture)) continue;
        const image = value.image as { width: number; height: number } | null;
        requireCheck(image && image.width > 0 && image.height > 0, "Broken material image");
        if (image instanceof HTMLImageElement) images.add(image);
        maps.push([key, value.channel, value.colorSpace, value.wrapS, value.wrapT, value.magFilter,
          value.minFilter, value.flipY, value.offset.toArray(), value.center.toArray(),
          value.repeat.toArray(), value.rotation]);
      }
      const finish = material instanceof MeshStandardMaterial
        ? [material.color.toArray(), material.roughness, material.metalness, material.normalScale.toArray()] : null;
      slots.push([material.name, material.type, finish, material.opacity, material.alphaTest, material.transparent,
        material.depthWrite, material.side, !!material.userData.cabinWindow, maps]);
    }
  });
  return JSON.stringify(slots);
}

const width = 640, height = 360;
type Frame = { pixels: Uint8Array; triangles: number; calls: number };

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

function render(renderer: WebGLRenderer, rig: Group, root: Group, vehicle: StagingTestVehicle,
  images: Set<HTMLImageElement>) {
  const bounds = new Box3().setFromObject(root, true);
  const center = bounds.getCenter(new Vector3());
  center.y -= vehicle.originY;
  const size = bounds.getSize(new Vector3());
  const distance = Math.max(size.z * 1.15, size.y * 2.7, size.x * 2.6);
  const road = checkRoadModel(root.clone(true), vehicle);
  requireCheck(road.wheels === 4 && road.windows > 0 && road.finishes >= 4 && road.paintedParts > 0,
    "Road fit, tint or paint mismatch");
  const steering = new Group();
  rig.add(steering);
  let wheels = splitRoadWheels(root, vehicle.id, steering);
  if (!wheels.length) wheels = normalizedWheels(root, vehicle, steering);
  requireCheck(wheels.length === 4 && wheels.every(w => w.spin.children.length > 0) &&
    new Set(wheels.map(({ definition: d }) => Number(d.left) + 2 * Number(d.steers))).size === 4,
    "Incomplete steering rig");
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
    const factory = surfaceSignature(rig, images);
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
        if (reset) painted = surfaceSignature(rig, images);
        frames.push(draw(renderer, scene, camera, target));
      } finally { reset?.(); }
    }
    requireCheck(painted !== factory && surfaceSignature(rig, images) === factory, "Paint or restore failed");
    return { frames, road, signature: JSON.stringify([road, hubs, factory, painted]) };
  } finally {
    renderer.setRenderTarget(null);
    target.dispose();
    restore();
  }
}

async function capture(pin: Pin, candidate: boolean, profile: Profile, vehicle: StagingTestVehicle,
  renderer: WebGLRenderer, loader: GLTFLoader) {
  const url = assetUrl(pin.url);
  requireCheck(url === "/__staging-assets/" + assetReleaseId + pin.url, "Incorrect release route");
  const response = await fetch(url, { mode: "same-origin", credentials: "same-origin",
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(180_000) });
  requireCheck(response.status === 200 && !response.headers.has("content-encoding") &&
    !response.headers.has("content-range") && response.headers.get("content-length") === String(pin.size),
    "Unexpected model response");
  const bytes = await response.arrayBuffer();
  requireCheck(bytes.byteLength === pin.size && await hash(bytes) === pin.sha256, "File digest mismatch");
  const glb = await fleetGlbSignature(bytes, profile, candidate);
  requireCheck(glb.geometry === profile.geometry, "Geometry digest mismatch");
  const { scene, parser } = await loader.parseAsync(bytes, url.slice(0, url.lastIndexOf("/") + 1));
  const rig = new Group(), images = new Set<HTMLImageElement>();
  rig.add(scene);
  try {
    await checkDecodes(parser, profile, candidate, images);
    return { ...glb, ...render(renderer, rig, scene, vehicle, images) };
  } finally {
    disposeVehicleAsset(rig);
    renderer.renderLists.dispose();
    images.forEach(image => image.removeAttribute("src"));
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
    requireCheck(renderer.capabilities.maxTextureSize >= 4096, "4K textures unsupported");
    renderer.debug.onShaderError = () => { throw new FleetFailure("Shader error"); };
    const loader = new GLTFLoader().setDRACOLoader(decoder).setMeshoptDecoder(MeshoptDecoder)
      .register(embeddedTextureImages);
    progress("Checking original");
    const original = await capture(source, false, profile, vehicle, renderer, loader);
    progress("Checking 2K candidate");
    const candidate = await capture({ ...drive, url: selected }, true, profile, vehicle, renderer, loader);
    progress("Comparing views");
    requireCheck(original.geometry === candidate.geometry, "Geometry changed");
    requireCheck(original.layout === candidate.layout, "Material or GLB metadata changed");
    requireCheck(original.retained === candidate.retained, "Unselected image changed");
    requireCheck(original.signature === candidate.signature, "Steering, paint or surface mismatch");
    const { pass, rgb, alpha, mask } = compareFleetViews(original.frames, candidate.frames);
    const metrics = "RGB " + rgb.toFixed(2) + " · alpha " + alpha.toFixed(2) + " · mask " + mask.toFixed(2) + "%";
    requireCheck(pass, "View limit exceeded · " + metrics);
    const resized = Object.keys(profile.resize).length;
    return "3 views · " + resized + " resized · " + (profile.count - resized) + " unchanged · " +
      candidate.road.windows + " panes · " + metrics;
  } finally {
    decoder.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

// Only safe numeric summaries leave each comparison. Never retain model bytes,
// captures, raw exceptions or upstream URLs in the page or persistent storage.
export async function inspectFleetDriving(commit: string, garage: string, update: (status: string) => void) {
  requireCheck(location.origin === "https://staging.avensky.com" && assetReleaseId &&
    garage.startsWith("/__staging-assets/" + assetReleaseId + "/"), "Unexpected staging release");
  const jobs = fleetDrivingPlan(), rows: string[] = [];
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
  report(passed + "/" + jobs.length + " passed · Each pass verifies 2 digests, 4 wheels and 4 paint finishes.");
  return passed === jobs.length;
}
