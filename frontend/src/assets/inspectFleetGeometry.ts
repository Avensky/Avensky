import { DoubleSide, FrontSide, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3, WebGLRenderer } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import packed from "../../scripts/staging-fleet-geometry.json" with { type: "json" };
import { disposeVehicleAsset } from "../game/preview/disposeVehicleAsset.ts";
import { prepareReviewLampDraw } from "../vehicles/tools/reviewLampDraw.ts";
import { auditReviewLamps } from "../vehicles/tools/reviewLamps.ts";
import { prepareTrialSurfaces } from "../vehicles/tools/trialSurfaces.ts";
import { drivingModelUrl } from "../vehicles/drivingModelUrl.ts";
import { roadMetadata, stagingTestVehicle, type StagingTestVehicle } from "../vehicles/stagingTestVehicles.ts";
import { miataCoordinates } from "./miataCoordinates.ts";
import { drivingTransfer, readFleetTransfer } from "./fleetTransfer.ts";
import { baselineTextureImages, embeddedTextureImages } from "./embeddedTextureImages.ts";
import { verifyStagingRevision } from "./fleetDeliveryCheck.ts";
import { compareGeometry, ensure, GeometryFailure } from "./fleetGeometryProof.ts";
import { sharedFleetImage } from "./fleetImageCache.ts";
import { changedPixels, ImageFailure } from "./fleetImageParity.ts";
import { fetchFleetModel, renderFleetViews } from "./inspectFleetDriving.ts";
import { assetReleaseId } from "./runtimeAssets.ts";

const batch = [
  { id: "review-miata-mx5-mx5", narrowed: 147, images: 12, accessors: 1076 },
  { id: "review-model-3-realistic-graphics", narrowed: 176, images: 22, accessors: 727 },
  { id: "review-model-3-standard-source", narrowed: 184, images: 23, accessors: 532 },
  { id: "review-tacoma-trd-pro-2024", narrowed: 110, images: 10, accessors: 846 },
];

const transferBatch = [
  batch[0],
  { id: "review-wrx-sti-sti", narrowed: 0, images: 11, accessors: 470 },
  { id: "review-wrangler-adventure-rubicon", narrowed: 0, images: 10, accessors: 672 },
  { id: "review-granvia-hybrid", narrowed: 0, images: 10, accessors: 2497 },
  { id: "review-trueno-ae86-1985", narrowed: 0, images: 17, accessors: 412 },
  { id: "review-corvette-stingray-c8-2019", narrowed: 0, images: 18, accessors: 461 },
];

// Front triangles, stop triangles, independent covers and unlit inserts.
// The Trueno's pop-ups stay closed. Only its rear red chambers are exposed.
const measured = new Map<string, [number, number, number, number]>([
  ["review-wrx-sti-sti", [192, 1024, 2, 3]],
  ["review-wrangler-adventure-rubicon", [320, 171, 6, 0]],
  ["review-granvia-hybrid", [656, 2746, 3, 0]],
  ["review-trueno-ae86-1985", [0, 408, 1, 0]],
  ["review-corvette-stingray-c8-2019", [388, 98, 3, 0]],
]);

function checkCovers(scene: Group, id: string, covers: number, inserts: number) {
  const restore = prepareTrialSurfaces(id, scene);
  let clear = 0, dark = 0, daytime = 0;
  try {
    scene.traverse(node => {
      if (!(node instanceof Mesh)) return;
      for (const m of Array.isArray(node.material) ? node.material : [node.material]) {
        if (m.userData.opticalCover) {
          ensure(m.visible && m.transparent && !m.depthWrite && m.opacity <= .14 && !m.userData.cabinWindow,
            "Owner tint on a lamp cover");
          clear++;
        }
        if (id === "review-wrx-sti-sti" && m.name === "Small Lights" && m.emissiveIntensity === .35) daytime++;
        if (m.userData.opticalInsert && m.emissiveIntensity === 0) dark++;
      }
    });
    if (id === "review-wrx-sti-sti") ensure(daytime === 1, "WRX daytime strip brightness");
    ensure(clear === covers && dark === inserts, "Clear covers " + clear + "/" + covers + " · unlit inserts " + dark + "/" + inserts);
  } finally {
    restore();
  }
}

function checkTacomaOptics(scene: Group, id: string) {
  const restore = prepareTrialSurfaces(id, scene);
  let cool = 0, covers = 0;
  try {
    scene.traverse(node => {
      if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
      const part = node.parent?.name, m = node.material;
      if (part && /^headlight_(01|03|04|11|12|14)$/.test(part) && m.emissiveIntensity === 0) cool++;
      if (part === "headlight_17" && m.transparent && m.opacity <= .14 && !m.depthWrite && !m.userData.cabinWindow)
        covers++;
    });
    ensure(cool === 6 && covers === 1, "Tacoma projector inserts " + cool + "/6 · covers " + covers + "/1");
  } finally {
    restore();
  }
}

function checkTruenoCabin(scene: Group, id: string) {
  const restore = prepareTrialSurfaces(id, scene);
  const panes: Mesh[] = [];
  let cabin = 0, trim = 0;
  try {
    scene.updateMatrixWorld(true);
    scene.traverse(mesh => {
      if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial)) return;
      const m = mesh.material;
      if (m.userData.cabinWindow) {
        ensure(mesh.visible && m.visible && m.side === FrontSide && m.transparent && m.depthTest &&
          !m.depthWrite && m.opacity > 0 && m.opacity < 1, "Invalid Trueno glass");
        panes.push(mesh);
      }
      const masked = m.name.startsWith("AE86:MI_Cabin");
      if (!masked && m.name !== "AE86:MI_Dashboard1" && m.name !== "AE86:MI_Exhaust1") return;
      ensure(mesh.visible && m.visible && m.depthTest && m.depthWrite && !m.transparent &&
        m.opacity === 1 && m.map && m.alphaTest === (masked ? .5 : 0), "Invalid depth or mask on " + m.name);
      if (m.name === "AE86:MI_Exhaust1") trim++;
      else cabin++;
    });
    ensure(panes.length === 6 && cabin === 24 && trim === 11,
      "Trueno glass " + panes.length + " · interior " + cabin + " · trim " + trim);
    // Stop at the centerline when looking in. A ray crossing two surfaces
    // of the same window tints twice, and a missed ray leaves a bare opening.
    const ray = new Raycaster();
    function probe(origin: Vector3, end: Vector3, pane: string) {
      ray.far = origin.distanceTo(end);
      ray.set(origin, end.clone().sub(origin).normalize());
      const hits = ray.intersectObjects(panes, false);
      ensure(hits.length === 1, "Trueno " + pane + " · " + hits.length + " glass layers");
    }
    for (const sign of [-1, 1]) {
      const windows: [string, Vector3, Vector3][] = [
        ["quarter", new Vector3(0, 1.08, -.9), new Vector3(sign * 1.25, 1.08, -.9)],
        ["door", new Vector3(0, 1.075, 0), new Vector3(sign * 1.25, 1.075, 0)],
        [sign < 0 ? "hatch" : "windshield", new Vector3(.2, 1.08, 0), new Vector3(.2, 1.08, sign * 2.6)],
      ];
      for (const [name, inside, outside] of windows) {
        probe(inside, outside, name + " from inside");
        probe(outside, inside, name + " from outside");
      }
    }
  } finally {
    restore();
  }
}

function checkModel3Glazing(scene: Group, id: string) {
  const restore = prepareTrialSurfaces(id, scene);
  const glazing: Mesh[] = [];
  let roof = 0, windows = 0, mirrors = 0;
  try {
    scene.updateMatrixWorld(true);
    scene.traverse(mesh => {
      if (!(mesh instanceof Mesh)) return;
      const multiple = Array.isArray(mesh.material);
      const slots = multiple ? mesh.material : [mesh.material];
      for (const [slot, m] of slots.entries()) {
        if (m.userData.cabinWindow || m.userData.opaqueRoof) {
          if (!glazing.includes(mesh)) glazing.push(mesh);
          ensure(mesh.visible && m.visible && m.side === DoubleSide, "Hidden glazing");
        }
        if (m.userData.cabinWindow) {
          ensure(m.transparent && !m.depthWrite && m.opacity > 0 && m.opacity < 1, "Opaque Model 3 window");
          windows++;
        }
        if (!m.userData.opaqueRoof && !m.userData.mirrorFace) continue;
        ensure(m instanceof MeshStandardMaterial && !m.userData.cabinWindow && !m.transparent && m.depthWrite &&
          m.opacity === 1 && !m.alphaMap && m.visible && mesh.visible, "Unexpected Model 3 transparency");
        ensure(m.flatShading === !mesh.geometry.hasAttribute("normal"), "Model 3 normal binding mismatch");
        if (m.userData.mirrorFace) {
          ensure(m.metalness >= .9 && m.roughness <= .08, "Dull Model 3 mirror");
          mirrors++;
        } else {
          roof += (multiple ? mesh.geometry.groups[slot].count : mesh.geometry.index.count) / 3;
        }
      }
    });
    ensure(roof === 3120 && mirrors === 3 && windows === (id.endsWith("standard-source") ? 8 : 7),
      "Model 3 roof triangles " + roof + " · windows " + windows + " · mirrors " + mirrors);
    // Probe above both rows of seats from inside and outside. The same
    // rays through the windshield and backlight must hit tintable glass.
    const ray = new Raycaster();
    for (const x of [-.28, .28]) for (const z of [0, -.93, .7, -1.76]) {
      const solid = z === 0 || z === -.93;
      for (const direction of [1, -1]) {
        ray.set(new Vector3(x, direction === 1 ? .74 : 2, z), new Vector3(0, direction, 0));
        const hit = ray.intersectObjects(glazing, false)[0];
        ensure(hit?.object instanceof Mesh && hit.face, "Missing Model 3 pane at " + z);
        const surface = hit.object.material;
        const m = Array.isArray(surface) ? surface[hit.face.materialIndex] : surface;
        ensure(solid ? m.userData.opaqueRoof : m.userData.cabinWindow, "Wrong Model 3 surface at " + z);
      }
    }
  } finally {
    restore();
  }
}

type Model = Awaited<ReturnType<typeof fetchFleetModel>>;
async function capture(model: Model, vehicle: StagingTestVehicle, renderer: WebGLRenderer, baseline = false) {
  const { bytes, url } = model;
  const miata = vehicle.id === batch[0].id;
  const { scene, parser } = await new GLTFLoader().register(miata && baseline ? baselineTextureImages : embeddedTextureImages)
    .parseAsync(bytes, url.slice(0, url.lastIndexOf("/") + 1));
  const rig = new Group(), images = new Set<HTMLImageElement>();
  rig.add(scene);
  let lamps: Parameters<typeof renderFleetViews>[6];
  try {
    if (miata) {
      const uv = miataCoordinates(scene);
      ensure(uv.safe && uv.primary === 147 && uv.extra === (baseline ? 374 : 0) && uv.bytes === (baseline ? 15021552 : 0),
        "Miata UV sets " + uv.primary + " primary, " + uv.extra + " secondary, " + uv.bytes + " bytes, safe " + uv.safe);
    }
    if (vehicle.id === "review-trueno-ae86-1985") checkTruenoCabin(scene, vehicle.id);
    if (vehicle.id.startsWith("review-model-3-")) checkModel3Glazing(scene, vehicle.id);
    if (vehicle.id === "review-tacoma-trd-pro-2024") checkTacomaOptics(scene, vehicle.id);
    const profile = measured.get(vehicle.id);
    if (profile && (profile[2] || profile[3])) checkCovers(scene, vehicle.id, profile[2], profile[3]);
    const expected = vehicle.id === "review-tacoma-trd-pro-2024" ? [2488, 1048] :
      miata ? [2048, 312] : vehicle.id.startsWith("review-model-3-") ? [579, 544] : profile;
    ensure(expected, "Unmeasured vehicle");
    const audit = auditReviewLamps(vehicle.id, scene);
    ensure(audit?.ok && audit.headlights === expected[0] && audit.brakes === expected[1],
      "Lamp triangles " + audit?.headlights + " front · " + audit?.brakes + " rear");
    const draw = prepareReviewLampDraw(vehicle.id, scene);
    ensure(draw, "Missing lamp surface");
    lamps = { ...audit, draw };
    // Include textures absent from the visible paint pass.
    for (let i = 0; i < parser.json.textures.length; i++) {
      const texture = await parser.getDependency("texture", i);
      const image = texture?.image;
      ensure(image instanceof HTMLImageElement && image.complete &&
        image.naturalWidth > 0 && image.naturalHeight > 0, "Missing texture " + i);
      images.add(image);
    }
    return renderFleetViews(renderer, rig, scene, vehicle, images, new Map(), lamps);
  } finally {
    lamps?.draw.dispose();
    disposeVehicleAsset(rig);
    renderer.renderLists.dispose();
    images.forEach(image => { if (!sharedFleetImage(image)) image.removeAttribute("src"); });
  }
}

export async function inspectFleetGeometry(commit: string, garage: string, update: (summary: string) => void, transfer = false) {
  const items = transfer ? transferBatch : batch;
  ensure(location.origin === "https://staging.avensky.com" && assetReleaseId &&
    garage.startsWith("/__staging-assets/" + assetReleaseId + "/"), "Unexpected release");
  const renderer = new WebGLRenderer({ alpha: true, antialias: false });
  renderer.debug.onShaderError = () => { throw new GeometryFailure("Shader error"); };
  const lines: string[] = [];
  const report = (status: string) => update([...lines, status].join("\n"));
  let passed = 0, saved = 0, arrays = 0, images = 0;
  try {
    ensure(packed.length === batch.length, "Unexpected geometry catalog size");
    for (const item of items) {
      await verifyStagingRevision(commit, garage);
      const vehicle = stagingTestVehicle(item.id), original = roadMetadata.get(item.id);
      ensure(vehicle && original && vehicle.url === original.url, "Unexpected vehicle profile");
      const selected = drivingModelUrl(vehicle);
      const delivery = transfer ? drivingTransfer(vehicle, selected) : undefined;
      const candidate = delivery?.pin ?? packed.find(pin => pin.url === selected);
      const previousSize = delivery?.size ?? original.size;
      ensure(candidate && (transfer ? delivery : selected !== original.url) && candidate.size < previousSize,
        "Driving model not selected for " + original.label);
      let phase = "Reading original";
      const label = original.label + " · ";
      const step = (next: string) => { phase = next; report(label + next + "…"); };
      try {
        step(phase);
        const source = await fetchFleetModel(original);
        step("Reading driving model");
        const drive = delivery ? await readFleetTransfer(delivery, true) : await fetchFleetModel(candidate);
        step("Comparing attributes, indices and images");
        const proof = compareGeometry(source.bytes, drive.bytes);
        ensure(proof.narrowed === item.narrowed && proof.images === item.images &&
          proof.accessors === item.accessors, "Unexpected model layout");
        step("Rendering original");
        const before = await capture(source, vehicle, renderer, true);
        step("Rendering driving model");
        const after = await capture(drive, vehicle, renderer);
        ensure(before.signature === after.signature, "Vehicle surfaces or wheel rig changed");
        ensure(before.frames.length === 3 && after.frames.length === 3, "Missing render");
        step("Comparing views");
        const changes = before.frames.map((frame, i) =>
          changedPixels(frame, after.frames[i], ["Rear", "Side", "Front"][i]));
        ensure(!changes.some(Boolean), "Changed pixels in rear, side, front · " + changes.join(", "));
        const reduction = previousSize - candidate.size;
        const optics = measured.get(item.id);
        const signals = !optics || optics[0] && optics[1] ? "Headlights and brakes" : optics[0] ? "Headlights" : "Brakes";
        const lit = Math.min(before.lampPixels, after.lampPixels);
        lines.push(label + "Pass · 3 identical views · " +
          (proof.narrowed ? proof.narrowed + " narrower index arrays · " : "") +
          (item.id === batch[0].id ? "15,021,552 fewer secondary UV bytes · " : "") +
          proof.images + " original images · " + (reduction / 1e6).toFixed(2) + " MB saved" +
          (item.id === "review-trueno-ae86-1985" ? " · 24 solid cabin draws · 6 windows checked inside and out" : "") +
          (item.id.startsWith("review-model-3-") ? " · Solid roof both sides · transparent windows · 3 reflective faces" : "") +
          (lit ? " · " + signals + " ≥" + lit + " px/side" : ""));
        passed++;
        saved += reduction;
        arrays += proof.accessors;
        images += proof.images;
      } catch (e) {
        const why = e instanceof GeometryFailure || e instanceof ImageFailure ||
          (e instanceof Error && e.name === "FleetCheck") ? e.message : "Check incomplete";
        lines.push(label + "Failed · " + phase + " · " + why);
      }
    }
    await verifyStagingRevision(commit, garage);
    report(passed + "/" + items.length + " verified · " + arrays + " matching arrays · " +
      images + " matching images · " + saved.toLocaleString("en-US") + " fewer bytes");
    return passed === items.length;
  } catch {
    report("Check stopped. Verify the staging release and sign-in, then reload.");
    return false;
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

