import {
  DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial, NoColorSpace,
  PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer, WebGLRenderTarget, type Texture,
} from "three";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import drivers from "../../scripts/staging-ninja-drive.json" with { type: "json" };
import { disposeVehicleAsset } from "../game/preview/disposeVehicleAsset.ts";
import { checkRoadModel } from "../game/preview/fleetCheck.ts";
import { drivingModelUrl } from "../vehicles/drivingModelUrl.ts";
import { stagingTestVehicle, roadMetadata, type StagingTestVehicle } from "../vehicles/stagingTestVehicles.ts";
import { splitRoadWheels } from "../vehicles/tools/packedRoadWheels.ts";
import { prepareTrialSurfaces } from "../vehicles/tools/trialSurfaces.ts";
import { embeddedTextureImages } from "./embeddedTextureImages.ts";
import { verifyStagingRevision } from "./fleetDeliveryCheck.ts";
import { assetReleaseId, assetUrl } from "./runtimeAssets.ts";

const id = "review-kawasaki-ninja-cyberpunk";
const sourcePath = "/models/staging-evaluation/vehicles/normalized/kawasaki-ninja-cyberpunk.glb";
const drivePath = "/models/staging-driving/kawasaki-ninja-cyberpunk-2k.glb";
const geometryBytes = 18_151_720;
const geometrySha = "4a113afecc2e0c1da94141ab025a2ec40b6b30f9dbd06d4fe9e8805de1205aa7";
const width = 640, height = 360;
type Pin = { url: string; size: number; sha256: string };
type MapRef = { index: number };
type NinjaDocument = {
  buffers: { byteLength: number; uri?: string }[];
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number }[];
  images: { mimeType: string; bufferView: number; uri?: string }[];
  textures: { source: number }[];
  materials: {
    name: string; alphaMode?: string; normalTexture: MapRef; emissiveTexture?: MapRef;
    pbrMetallicRoughness: { baseColorTexture: MapRef; metallicRoughnessTexture: MapRef };
  }[];
  samplers?: unknown[];
};

class CheckFailure extends Error { override name = "NinjaCheck"; }
function requireCheck(ok: unknown, message: string): asserts ok {
  if (!ok) throw new CheckFailure(message);
}

async function hash(bytes: BufferSource) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}

// Validate the container and all embedded image references before invoking the loader.
async function validate(bytes: ArrayBuffer, resolution: number) {
  const data = new DataView(bytes);
  const end = 20 + data.getUint32(12, true), bin = end + 8;
  requireCheck(data.getUint32(0, true) === 0x46546c67 && data.getUint32(4, true) === 2 &&
    data.getUint32(8, true) === bytes.byteLength && data.getUint32(16, true) === 0x4e4f534a &&
    bin + geometryBytes < bytes.byteLength && data.getUint32(end + 4, true) === 0x004e4942 &&
    data.getUint32(end, true) === bytes.byteLength - bin, "Invalid GLB");
  const doc: NinjaDocument = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, end - 20)));
  requireCheck(doc.buffers.length === 1 && doc.buffers[0].uri === undefined &&
    doc.buffers[0].byteLength <= bytes.byteLength - bin && doc.bufferViews.length === 58 &&
    doc.images.length === 13 && doc.textures.length === 13 && !doc.samplers?.length &&
    doc.materials.length === 4, "Unexpected asset layout");

  requireCheck(await hash(new Uint8Array(bytes, bin, geometryBytes)) === geometrySha, "Geometry digest mismatch");
  let cursor = geometryBytes;
  for (const [index, image] of doc.images.entries()) {
    const view = doc.bufferViews[image.bufferView], offset = view.byteOffset ?? 0;
    const start = bin + offset;
    requireCheck(image.bufferView === 45 + index && view.buffer === 0 && view.byteLength >= 33 &&
      offset === Math.ceil(cursor / 4) * 4 &&
      offset + view.byteLength <= doc.buffers[0].byteLength && image.uri === undefined &&
      image.mimeType === "image/png" && doc.textures[index].source === index &&
      data.getUint32(start) === 0x89504e47 && data.getUint32(start + 4) === 0x0d0a1a0a &&
      data.getUint32(start + 12) === 0x49484452 && data.getUint32(start + 16) === resolution &&
      data.getUint32(start + 20) === resolution &&
      data.getUint8(start + 25) === ([0,3,6,9,10].includes(index) ? 6 : 2), "PNG layout changed");
    cursor = offset + view.byteLength;
    // Normalize only the resized image spans for exact metadata comparison.
    view.byteOffset = view.byteLength = 0;
  }
  requireCheck(cursor === doc.buffers[0].byteLength, "Unexpected image tail");
  doc.buffers[0].byteLength = 0;
  for (const [slot, first] of [0,3,6,10].entries()) {
    const material = doc.materials.find(m => m.name === String(1001 + slot));
    requireCheck(material && (material.alphaMode ?? "OPAQUE") === (slot === 1 ? "BLEND" : "OPAQUE") &&
      material.pbrMetallicRoughness.baseColorTexture.index === first &&
      material.normalTexture.index === first + 1 &&
      material.pbrMetallicRoughness.metallicRoughnessTexture.index === first + 2 &&
      material.emissiveTexture?.index === (slot === 2 ? 9 : undefined), "Texture binding changed");
  }
  return JSON.stringify(doc, (_, v) => v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
}

function checkMaterials(rig: Group, resolution: number) {
  const names = new Set<string>();
  const decoded = new Set<HTMLImageElement>();
  function check(texture: Texture | null, color: boolean) {
    const image = texture?.image;
    requireCheck(texture && image instanceof HTMLImageElement && image.complete &&
      image.naturalWidth === resolution && image.naturalHeight === resolution &&
      texture.colorSpace === (color ? SRGBColorSpace : NoColorSpace), "Material image decode failed");
    decoded.add(image);
  }
  rig.traverse(node => {
    if (!(node instanceof Mesh)) return;
    for (const m of Array.isArray(node.material) ? node.material : [node.material]) {
      // The imported atlas is BLEND. Only the four masked islands may
      // discard fragments after the shared vehicle finish has run.
      requireCheck(m instanceof MeshStandardMaterial && !m.transparent && m.depthWrite &&
        m.opacity === 1 && m.alphaTest === (m.name === "1002" ? .5 : 0) &&
        node.geometry.getAttribute("uv"), "Surface coverage or UV mismatch");
      names.add(m.name);
      check(m.map, true);
      check(m.normalMap, false);
      check(m.roughnessMap, false);
      check(m.metalnessMap, false);
      if (m.name === "1003") {
        check(m.emissiveMap, true);
        // A broken alpha channel can leave two equally incomplete silhouettes.
        // Check this atlas independently of the comparison between resolutions.
        const sample = document.createElement("canvas");
        sample.width = sample.height = 32;
        const ctx = sample.getContext("2d");
        requireCheck(ctx && m.opacity === 1 && m.map, "Missing Ninja shell");
        ctx.drawImage(m.map.image as HTMLImageElement, 0, 0, 32, 32);
        const pixels = ctx.getImageData(0, 0, 32, 32).data;
        requireCheck(pixels.every((value, i) => i % 4 !== 3 || value === 255) &&
          pixels.some((value, i) => i % 4 !== 3 && value > 16), "Transparent or blank Ninja shell");
      }
    }
  });
  requireCheck(decoded.size === 13 && ["1001", "1002", "1003", "1004"].every(n => names.has(n)),
    "Incomplete surface bindings");
  return decoded;
}

// Compare the union of the two visible silhouettes. Empty background must
// never dilute surface errors or hide a missing part.
export function compareNinjaFrames(a: Uint8Array, b: Uint8Array) {
  requireCheck(a.length === b.length && a.length % 4 === 0, "Frame dimensions changed");
  let source = 0, drive = 0, visible = 0, edges = 0, rgb = 0, alpha = 0;
  for (let i = 0; i < a.length; i += 4) {
    const left = a[i + 3] > 0, right = b[i + 3] > 0;
    if (!left && !right) continue;
    source += Number(left);
    drive += Number(right);
    visible++;
    edges += Number(left !== right);
    alpha += Math.abs(a[i + 3] - b[i + 3]);
    for (let channel = 0; channel < 3; channel++) rgb += Math.abs(a[i + channel] - b[i + channel]);
  }
  requireCheck(source > 0 && drive > 0, "Empty frame");
  const colorError = rgb / (visible * 3), alphaError = alpha / visible, maskError = edges / visible;
  return { source, drive, colorError, alphaError, maskError,
    pass: colorError <= 4 && alphaError <= 2 && maskError <= .01 };
}

function render(renderer: WebGLRenderer, root: Group, vehicle: StagingTestVehicle, resolution: number) {
  // The road check mutates a separate hierarchy to exercise fit, wheels and
  // paint restoration. Render the driving rig, including both rotating hubs.
  const road = checkRoadModel(root.clone(true), vehicle);
  requireCheck(road.wheels === 2 && road.finishes >= 4 && road.paintedParts > 0, "Road check failed");
  const rig = new Group(), steering = new Group();
  const wheels = splitRoadWheels(root, id, steering);
  requireCheck(wheels.length === 2 && wheels[0].definition.steers && !wheels[1].definition.steers,
    "Wheel split failed");
  rig.add(root, steering);
  rig.position.y = -vehicle.originY;
  const restore = prepareTrialSurfaces(id, root, steering);
  let images: Set<HTMLImageElement> | undefined;
  const target = new WebGLRenderTarget(width, height);
  target.texture.colorSpace = SRGBColorSpace;
  try {
    images = checkMaterials(rig, resolution);
    const scene = new Scene(), key = new DirectionalLight(0xfff5eb, 2.4);
    key.position.set(4, 7, 5);
    const fill = new DirectionalLight(0xc9e0ff, 2.1);
    fill.position.set(-4, 3, -3);
    scene.add(rig, key, fill, new HemisphereLight(0xeaf6ff, 0x435264, 1.8));
    const camera = new PerspectiveCamera(42, width / height, .05, 30);
    const gl = renderer.getContext();
    renderer.setRenderTarget(target);
    renderer.setClearColor(0, 0);
    // Fixed rear chase, side and front three-quarter views, shared by both models.
    const frames = [[-.6, .95, -3.65], [3.1, .38, .1], [-1.9, .72, 2.7]].map(([x,y,z], view) => {
      camera.position.set(x, y, z);
      camera.lookAt(.11754, .60482 - vehicle.originY, -.00708);
      wheels[0].pivot.rotation.y = view === 2 ? .2 : 0;
      for (const wheel of wheels) wheel.spin.rotation.x = view * .65;
      renderer.render(scene, camera);
      const pixels = new Uint8Array(width * height * 4);
      renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
      let covered = 0, lit = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (!pixels[i + 3]) continue;
        covered++;
        if (pixels[i] + pixels[i+1] + pixels[i+2] > 24) lit++;
      }
      const { triangles, calls } = renderer.info.render;
      requireCheck(!gl.isContextLost() && gl.getError() === gl.NO_ERROR && triangles > 0 && calls > 0 &&
        covered > width * height * .01 && covered < width * height * .9 && lit > 100, "Invalid render");
      return { pixels, triangles, calls };
    });
    return { frames, road };
  } finally {
    renderer.setRenderTarget(null);
    target.dispose();
    restore();
    disposeVehicleAsset(rig);
    renderer.renderLists.dispose();
    // Release the independent 4K decode before fetching the second model.
    images?.forEach(image => image.removeAttribute("src"));
  }
}

async function inspect(pin: Pin, resolution: number, vehicle: StagingTestVehicle, renderer: WebGLRenderer,
  loader: GLTFLoader, update: (status: string) => void) {
  const url = assetUrl(pin.url);
  requireCheck(url === "/__staging-assets/" + assetReleaseId + pin.url, "Wrong asset release");
  update(resolution + " px · Reading and verifying model…");
  const response = await fetch(url, { mode: "same-origin", credentials: "same-origin",
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(180_000) });
  requireCheck(response.status === 200 && !response.headers.has("content-encoding") &&
    !response.headers.has("content-range") && response.headers.get("content-length") === String(pin.size),
    "Unexpected model response");
  const bytes = await response.arrayBuffer();
  requireCheck(bytes.byteLength === pin.size && await hash(bytes) === pin.sha256, "Model digest mismatch");
  const layout = await validate(bytes, resolution);
  update(resolution + " px · Checking materials and rendering 3 views…");
  const { scene } = await loader.parseAsync(bytes, url.slice(0, url.lastIndexOf("/") + 1));
  return { layout, ...render(renderer, scene, vehicle, resolution) };
}

// Only this opt-in diagnostic requests both representations. Never persist
// pixels or publish diagnostics, URLs or loader errors outside this page.
export async function inspectNinjaDrive(commit: string, garage: string, update: (status: string) => void) {
  const vehicle = stagingTestVehicle(id);
  const source = roadMetadata.get(id), drive = drivers[0];
  requireCheck(location.origin === "https://staging.avensky.com" && assetReleaseId &&
    garage.startsWith("/__staging-assets/" + assetReleaseId + "/") && vehicle && source &&
    source.url === sourcePath && vehicle.url === sourcePath && drivers.length === 1 &&
    drive.url === drivePath && drive.size < source.size, "Unexpected release or model");
  const selected = drivingModelUrl(vehicle);
  requireCheck(selected === drive.url, "The network vehicle did not select the 2K model");

  await verifyStagingRevision(commit, garage);
  const renderer = new WebGLRenderer({ alpha: true, antialias: false });
  const decoder = new DRACOLoader().setDecoderPath("/draco/").setWorkerLimit(2);
  try {
    requireCheck(renderer.capabilities.maxTextureSize >= 4096, "4096 px textures unsupported");
    renderer.debug.onShaderError = () => { throw new CheckFailure("Shader error"); };
    const loader = new GLTFLoader().setDRACOLoader(decoder).setMeshoptDecoder(MeshoptDecoder)
      .register(embeddedTextureImages);
    const original = await inspect(source, 4096, vehicle, renderer, loader, update);
    const candidate = await inspect({ ...drive, url: selected }, 2048, vehicle, renderer, loader, update);
    requireCheck(original.layout === candidate.layout &&
      JSON.stringify(original.road) === JSON.stringify(candidate.road), "Geometry, rig or material mismatch");

    const checks = original.frames.map((frame, i) => {
      const other = candidate.frames[i];
      requireCheck(frame.triangles === other.triangles && frame.calls === other.calls, "Render counts changed");
      return compareNinjaFrames(frame.pixels, other.pixels);
    });
    await verifyStagingRevision(commit, garage);
    const summary = checks.map((c, i) => ["Rear", "Side", "Front"][i] + " · " +
      c.source + "/" + c.drive + " pixels · RGB " + c.colorError.toFixed(2) + " · alpha " +
      c.alphaError.toFixed(2) + " · mask " + (100 * c.maskError).toFixed(2) + "%").join("\n");
    requireCheck(checks.every(c => c.pass), "Visual difference above limit.\n" + summary);
    update("Driving selector verified · 2K for driving, 4K for garage inspection\n" +
      "2 digests · 13 PNGs per model · 4 materials · opaque shell · 1 masked surface · 2 wheels · " +
      candidate.road.finishes + " finishes · " + (source.size - drive.size).toLocaleString("en-US") +
      " fewer bytes\n" + summary);
  } catch (error) {
    throw error instanceof CheckFailure ? error : new CheckFailure("Verification incomplete. Reload to retry.");
  } finally {
    decoder.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
