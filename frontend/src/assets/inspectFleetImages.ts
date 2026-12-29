import { Group, NoColorSpace, SRGBColorSpace, Texture, WebGLRenderer } from "three";
import { GLTFLoader, type GLTFParser } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { disposeVehicleAsset } from "../game/preview/disposeVehicleAsset.ts";
import { roadMetadata, stagingTestVehicle, type StagingTestVehicle } from "../vehicles/stagingTestVehicles.ts";
import { baselineTextureImages, embeddedTextureImages } from "./embeddedTextureImages.ts";
import { verifyStagingRevision } from "./fleetDeliveryCheck.ts";
import { sharedFleetImage } from "./fleetImageCache.ts";
import { sharedImages, sharedLayouts, type SharedLayout } from "./fleetImageCatalog.ts";
import { fetchFleetModel, renderFleetViews } from "./inspectFleetDriving.ts";
import { assetReleaseId } from "./runtimeAssets.ts";

class ImageFailure extends Error {}
function check(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new ImageFailure(reason);
}

// Hold decoded images only for the duration of this test. Model buffers, scenes
// and GPU resources are released one at a time, as in the garage.
function tracker(reuse: boolean) {
  const seen = new Set<HTMLImageElement>(), first = new Map<number, HTMLImageElement>();
  const owners = new WeakMap<object, string>();
  let bindings = 0;
  async function inspect(parser: GLTFParser, layout: SharedLayout) {
    for (const [index, pin, pairs] of layout.slots) {
      const expected = sharedImages[pin];
      let decoded: HTMLImageElement | undefined;
      for (const [slot, materialId] of pairs) {
        const material = await parser.getDependency("material", materialId);
        const texture: Texture = material[expected.role];
        check(texture instanceof Texture && parser.json.textures[slot]?.source === index &&
          texture.colorSpace === (expected.role === "map" ? SRGBColorSpace : NoColorSpace) &&
          material.transparent === (expected.alpha === "BLEND"), "Material binding mismatch");
        const image = texture.image;
        check(image instanceof HTMLImageElement && image.complete && image.naturalWidth === expected.width &&
          image.naturalHeight === expected.height && (!decoded || decoded === image), "Texture decode mismatch");
        check(sharedFleetImage(image) === reuse, "Unexpected reuse at image " + index);
        for (const wrapper of [texture, texture.source]) {
          check(!owners.has(wrapper) || owners.get(wrapper) === layout.id, "Texture settings shared between vehicles");
          owners.set(wrapper, layout.id);
        }
        decoded = image;
        bindings++;
      }
      check(decoded, "Missing binding");
      if (reuse && first.has(pin)) {
        check(first.get(pin) === decoded, "Repeated decode at image " + index);
      } else {
        check(!seen.has(decoded), "Unexpected image alias");
        seen.add(decoded);
        first.set(pin, decoded);
      }
    }
  }
  return { inspect, seen, bindings: () => bindings };
}

export async function inspectFleetImages(commit: string, garage: string, update: (status: string) => void) {
  check(location.origin === "https://staging.avensky.com" && assetReleaseId &&
    garage.startsWith("/__staging-assets/" + assetReleaseId + "/"), "Unexpected staging release");
  const renderer = new WebGLRenderer({ alpha: true, antialias: false });
  renderer.debug.onShaderError = () => { throw new ImageFailure("Shader error"); };
  const decoder = new DRACOLoader().setDecoderPath("/draco/").setWorkerLimit(2);
  const loader = (reuse: boolean) => new GLTFLoader().setDRACOLoader(decoder).setMeshoptDecoder(MeshoptDecoder)
    .register(reuse ? embeddedTextureImages : baselineTextureImages);
  const control = tracker(false), pooled = tracker(true);
  async function capture(vehicle: StagingTestVehicle, layout: SharedLayout, bytes: ArrayBuffer,
    path: string, reuse: boolean) {
    const { scene, parser } = await loader(reuse).parseAsync(bytes, path);
    const rig = new Group(), images = new Set<HTMLImageElement>();
    rig.add(scene);
    try {
      await (reuse ? pooled : control).inspect(parser, layout);
      return renderFleetViews(renderer, rig, scene, vehicle, images, new Map());
    } finally {
      disposeVehicleAsset(rig);
      renderer.renderLists.dispose();
      images.forEach(image => { if (!sharedFleetImage(image)) image.removeAttribute("src"); });
    }
  }

  const lines: string[] = [];
  let step = "Starting";
  const report = (message: string) => update([...lines, message].join("\n"));
  try {
    for (const layout of sharedLayouts) {
      step = "Checking release";
      await verifyStagingRevision(commit, garage);
      const vehicle = stagingTestVehicle(layout.id), pin = roadMetadata.get(layout.id);
      check(vehicle && pin && vehicle.url === pin.url, "Catalog mismatch");
      step = pin.label + " · Reading model";
      report(step + "…");
      const { bytes, url } = await fetchFleetModel(pin);
      const path = url.slice(0, url.lastIndexOf("/") + 1);
      step = pin.label + " · Original";
      const before = await capture(vehicle, layout, bytes, path, false);
      step = pin.label + " · Shared";
      const after = await capture(vehicle, layout, bytes, path, true);
      check(before.signature === after.signature, "Surface, paint or steering changed");
      check(before.frames.length === 3 && after.frames.length === 3 && before.frames.every((a, i) => {
        const b = after.frames[i];
        return a.calls === b.calls && a.triangles === b.triangles && a.pixels.length === b.pixels.length &&
          a.pixels.every((v, j) => v === b.pixels[j]);
      }), "Rendered pixels or draw counts changed");
      lines.push(pin.label + " · Pass · 3 identical views · " + layout.slots.length + " image slots");
      report(lines.length + " of " + sharedLayouts.length + " verified");
    }
    step = "Checking totals";
    await verifyStagingRevision(commit, garage);
    check(control.seen.size === 76 && pooled.seen.size === 25 && pooled.bindings() === 80 &&
      control.bindings() === pooled.bindings() && lines.length === 8, "Incomplete image comparison");
    report("8/8 verified · 24 identical views · 80 material bindings · " +
      control.seen.size + " → " + pooled.seen.size + " decoded images");
    return true;
  } catch (e) {
    report(step + " · Failed · " + (e instanceof ImageFailure ? e.message : "Check release and sign-in"));
    return false;
  } finally {
    decoder.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
