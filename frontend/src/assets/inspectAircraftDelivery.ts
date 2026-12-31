import {
  Box3, DirectionalLight, HemisphereLight, Mesh, PerspectiveCamera, Scene,
  Vector3, WebGLRenderer, type Group,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { disposeVehicleAsset } from "../game/preview/disposeVehicleAsset";
import { aircraftTiers, createAircraftReader } from "./aircraftTransfer.ts";
import { embeddedTextureImages } from "./embeddedTextureImages.ts";
import { verifyStagingRevision } from "./fleetDeliveryCheck.ts";
import { assetUrl } from "./runtimeAssets.ts";

// Exercise the inspector's exact decoder and texture plugin. Count only
// rendered pixels. No frames, credentials or model data leave the browser.
function draw(renderer: WebGLRenderer, root: Group) {
  const bounds = new Box3().setFromObject(root);
  const size = bounds.getSize(new Vector3()).length();
  if (!(size > 0 && Number.isFinite(size))) throw Error("Empty aircraft bounds");
  const target = bounds.getCenter(new Vector3());
  const camera = new PerspectiveCamera(43, 1, size / 100, size * 10);
  camera.position.copy(target).addScaledVector(new Vector3(4, 3, 4.8).normalize(), size * 1.45);
  camera.lookAt(target);
  const scene = new Scene();
  const key = new DirectionalLight(0xffffff, 3);
  key.position.set(-3, 5, 4);
  scene.add(root, new HemisphereLight(0xf1f6ff, 0x39465a, 2), key);
  const maps = new Set<string>();
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      for (const slot of ["map", "normalMap", "metalnessMap", "roughnessMap"]) {
        const image = material[slot]?.image;
        if (image?.width === 2048 && image.height === 2048) maps.add(slot);
      }
    }
  });
  if (maps.size !== 4) throw Error("Missing full-resolution material maps");
  renderer.render(scene, camera);
  const gl = renderer.getContext();
  const rgba = new Uint8Array(160 * 160 * 4);
  gl.readPixels(0, 0, 160, 160, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
  let covered = 0;
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i]) covered++;
  if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR || covered < 20 || covered === 160 * 160)
    throw Error("Aircraft frame failed");
  return covered;
}

export async function inspectAircraftDelivery(commit: string, garage: string, release: string,
  update: (summary: string) => void) {
  await verifyStagingRevision(commit, garage);
  const renderer = new WebGLRenderer({ alpha: true });
  renderer.setSize(160, 160, false);
  const loader = new GLTFLoader().register(embeddedTextureImages);
  let payload = 0, baseline = 0, full = 0, ranges = 0, rendered = 0, minimum = Infinity;
  let stage = "Start";
  try {
    const read = createAircraftReader(release, async (url, options) => {
      const response = await fetch(url, { ...options, cache: "no-store" });
      if (response.status === 206) ranges++;
      if (response.status === 200) full++;
      payload += Number(response.headers.get("content-length"));
      return response;
    });
    for (const tier of aircraftTiers) {
      stage = tier.label + " · " + ["Full", "Medium", "Far"][tier.lod];
      update(stage + " · " + rendered + " of 9 verified");
      if (!assetUrl(tier.url).endsWith("/" + release + tier.url)) throw Error("Wrong release");
      const result = await read(tier.url, AbortSignal.timeout(45_000));
      if (result.mode !== (tier.lod === 0 ? "full" : "shared")) throw Error("Unexpected full fallback");
      baseline += tier.size;
      const { scene } = await loader.parseAsync(result.bytes, "");
      try {
        minimum = Math.min(minimum, draw(renderer, scene));
        rendered++;
      } finally {
        disposeVehicleAsset(scene);
      }
    }
    await verifyStagingRevision(commit, garage);
    if (full !== 3 || ranges !== 10 || rendered !== 9 || payload !== 35828916 || baseline !== 91941036)
      throw Error("Transfer totals changed");
    update("9/9 files matched and rendered · " + full + " full responses and " + ranges + " ranges · " +
      payload.toLocaleString("en-US") + " of " + baseline.toLocaleString("en-US") +
      " bytes · Smallest visible area " + minimum + " pixels");
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const safe = ["Unexpected full fallback", "Missing full-resolution material maps", "Aircraft frame failed",
      "Transfer totals changed", "Aircraft checksum mismatch", "Staging revision mismatch"];
    throw Error(stage + " · " + (safe.includes(message) ? message : "Verification incomplete"));
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
