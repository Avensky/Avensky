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
import { check, ImageFailure, pairedViews } from "./fleetImageParity.ts";

// Compare all slots at native resolution, including materials hidden by paint.
function pixels(image: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  try {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    check(ctx, "Image readback unavailable");
    ctx.drawImage(image, 0, 0);
    return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  } finally {
    canvas.width = canvas.height = 0;
  }
}

function pairImages(layout: SharedLayout, control: Map<number, HTMLImageElement>, shared: Map<number, HTMLImageElement>) {
  const pairs = new Map<HTMLImageElement, HTMLImageElement>();
  for (const [index, image] of shared) {
    const original = control.get(index);
    check(original && original !== image && original.complete && original.naturalWidth === image.naturalWidth &&
      original.naturalHeight === image.naturalHeight, "Invalid control at image " + index);
    const a = pixels(original), b = pixels(image);
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) throw new ImageFailure("Decoded pixels changed at image " + index);
    }
    pairs.set(image, original);
  }
  // Standard Model 3 slots 3 and 6 contain the same hub PNG. Both originals
  // must match every pixel, then one swap replaces both references.
  const distinct = new Set(layout.slots.map(([, pin]) => pin)).size;
  check(control.size === layout.slots.length && shared.size === control.size &&
    pairs.size === distinct, "Incomplete image pairs");
  return pairs;
}

// Hold decoded images only for the duration of this test. Model buffers, scenes
// and GPU resources are released one at a time, as in the garage.
function tracker(reuse: boolean) {
  const seen = new Set<HTMLImageElement>(), first = new Map<number, HTMLImageElement>();
  const owners = new WeakMap<object, string>();
  let bindings = 0;
  async function inspect(parser: GLTFParser, layout: SharedLayout) {
    const selected = new Map<number, HTMLImageElement>();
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
      selected.set(index, decoded);
      if (reuse && first.has(pin)) {
        check(first.get(pin) === decoded, "Repeated decode at image " + index);
      } else {
        check(!seen.has(decoded), "Unexpected image alias");
        seen.add(decoded);
        first.set(pin, decoded);
      }
    }
    return selected;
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
    path: string, views: ReturnType<typeof pairedViews>, originals?: Map<number, HTMLImageElement>) {
    const reuse = !!originals;
    const { scene, parser } = await loader(reuse).parseAsync(bytes, path);
    const rig = new Group(), images = new Set<HTMLImageElement>();
    rig.add(scene);
    try {
      const selected = await (reuse ? pooled : control).inspect(parser, layout);
      if (reuse && layout.id.startsWith("review-gr86-zn8-xeno-")) {
        const [inner, outer] = await Promise.all([21, 41].map(i => parser.getDependency("mesh", i)));
        check(inner.isMesh && outer.isMesh && inner.id < outer.id, "Lamp layers out of order");
      }
      const compare = views.compare(rig, originals && pairImages(layout, originals, selected));
      const result = renderFleetViews(renderer, rig, scene, vehicle, images, new Map(), undefined, compare);
      return { ...result, selected };
    } finally {
      disposeVehicleAsset(rig);
      renderer.renderLists.dispose();
      images.forEach(image => {
        if (!sharedFleetImage(image) && !control.seen.has(image)) image.removeAttribute("src");
      });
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
      const views = pairedViews(renderer);
      const before = await capture(vehicle, layout, bytes, path, views);
      step = pin.label + " · Shared";
      try {
        const after = await capture(vehicle, layout, bytes, path, views, before.selected);
        check(before.signature === after.signature, "Surface, paint or steering changed");
        check(before.frames.length === 3 && after.frames.length === 3, "Missing view");
        const difference = views.summary();
        check(!difference, "Independent render mismatch" + difference);
        lines.push(pin.label + " · Pass · 3 identical views and swaps · " + layout.slots.length +
          (layout.slots.length === 1 ? " image slot" : " image slots"));
      } finally {
        before.selected.forEach(image => image.removeAttribute("src"));
      }
      report(lines.length + " of " + sharedLayouts.length + " verified");
    }
    step = "Checking totals";
    await verifyStagingRevision(commit, garage);
    check(control.seen.size === 99 && pooled.seen.size === 36 && pooled.bindings() === 106 &&
      control.bindings() === pooled.bindings() && lines.length === 10, "Incomplete image comparison");
    report("10/10 verified · 30 identical views · 30 exact image swaps · 106 material bindings · " +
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
