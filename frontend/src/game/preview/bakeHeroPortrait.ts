import { pageVisible } from "./pageVisibility";
import { mountLicensePlate } from "../../vehicles/cosmetics/licensePlate";
import { mountWorkshopPaint } from "../../vehicles/cosmetics/panelFinish";
import { assetUrl } from "../../assets/runtimeAssets";
/** One-shot personalized portrait using the same materials as the showroom.
 * Requests are serialized/cached by heroPortraitCache; no per-card canvases. */
import {
  AmbientLight,
  Box3,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  ACESFilmicToneMapping,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { FACTORY_APPEARANCE, type HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts";
import {isDrivingScreen, useUIStore} from "../../store/menus/uiStore";
import { prepareGarageVehiclePaint, applyShowroomPaint, applyShowroomHighlights } from "./garageVehiclePaint";
import { VEHICLE_PORTRAIT, vehiclePortraitCamera, vehiclePortraitForwardYaw } from "./vehiclePortraitCamera.ts";
import { disposeVehicleAsset } from "./disposeVehicleAsset";
import { prepareVehicleVisual } from "../../vehicles/tools/vehicleMaterials";
import { vehicleSystems } from "../../vehicles/vehicleSystems";
import { applyWindowTone, DEFAULT_WINDOW_TONE, type WindowTone } from "./windowTones";
import { applyGarageRims } from "../../vehicles/cosmetics/garageRims";
import { mountGarageWrap } from "../../vehicles/cosmetics/garageWrap";
import { ae86Installed, ae86Donors } from "../../vehicles/ae86Installed";
import { loadAe86Parts, heroPaint } from "../../vehicles/loadAe86Parts";
import { assembleAe86Parts } from "../../vehicles/tools/ae86Parts";
import {
  VEHICLE_MODEL_PATHS,
  type VehicleModelId,
} from "../../vehicles/tools/vehicleModelPaths";

function requireMenu() {
  if (!pageVisible() || isDrivingScreen(useUIStore.getState().screen)) throw Error("Styled portraits are generated in menus, not during gameplay.");
}

export async function bakeHeroPortrait(model: VehicleModelId, appearance: HeroAppearance = FACTORY_APPEARANCE, tone: WindowTone = DEFAULT_WINDOW_TONE, signal?: AbortSignal): Promise<string> {
  signal?.throwIfAborted();
  requireMenu();
  const decoder = new DRACOLoader().setDecoderPath("/draco/");
  const loader = new GLTFLoader().setDRACOLoader(decoder);
  let gltf: Awaited<ReturnType<GLTFLoader["loadAsync"]>> | undefined;
  let renderer: WebGLRenderer | undefined;
  let plate: ReturnType<typeof mountLicensePlate>;
  let panels: ReturnType<typeof mountWorkshopPaint>;
  let wrap: ReturnType<typeof mountGarageWrap>;
  let releaseRims: (() => void) | undefined;
  let prepared: ReturnType<typeof prepareVehicleVisual> | undefined;
  let fitted: ReturnType<typeof assembleAe86Parts> | undefined;
  let pmrem: PMREMGenerator | undefined;
  let room: RoomEnvironment | undefined;
  let environment: ReturnType<PMREMGenerator["fromScene"]> | undefined;
  try {
    gltf = await loader.loadAsync(assetUrl(VEHICLE_MODEL_PATHS[model]));
    // An in-flight menu download can finish after entering the world. Release
    // it without creating a second renderer, compiling shaders or baking PMREM.
    requireMenu();
    signal?.throwIfAborted();
    if (model === "ae86" && ae86Installed && ae86Donors(appearance.ae86_parts)) {
      const donors = await loadAe86Parts(appearance.ae86_parts);
      requireMenu();
      signal?.throwIfAborted();
      fitted = assembleAe86Parts(donors);
    }
    renderer = new WebGLRenderer({antialias:true, alpha:true, preserveDrawingBuffer:true});
    renderer.setSize(VEHICLE_PORTRAIT.width, VEHICLE_PORTRAIT.height);
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.9;
    renderer.setClearColor(new Color(0x06111d), 0);
    prepared = prepareVehicleVisual(gltf.scene, model);
    prepareGarageVehiclePaint(prepared.root, model);
    panels = mountWorkshopPaint(prepared.root, model);
    if (panels && !await panels.update(appearance)) throw Error("Panel artwork unavailable for portrait");
    applyShowroomPaint(prepared.root, model, "factory", appearance.body === "factory" ? undefined : appearance.body);
    applyShowroomHighlights(prepared.root, .45, appearance.finish, appearance.metallic, model);
    wrap = mountGarageWrap(prepared.root, model, appearance.wrap, { studio: true, crop: appearance.wrapCrop });
    if (wrap && !await wrap.ready) throw Error("Wrap unavailable for portrait");
    requireMenu();
    signal?.throwIfAborted();
    plate = mountLicensePlate(prepared.root, model, appearance);
    releaseRims = applyGarageRims(prepared.root, model, appearance.rimStyle, appearance.rimColor, prepared.root, appearance.wheels);
    const marine = vehicleSystems(model) === "marine";
    if (!marine) applyWindowTone(prepared.glassMaterials, tone);
    if (fitted) {
      fitted.choose(appearance, 0, heroPaint(prepared.root));
      // Box3 includes hidden meshes. A wing in an unused slot must not
      // shrink a portrait of the same car fitted with only side skirts.
      for (const group of [...fitted.root.children]) if (!group.visible) group.removeFromParent();
      prepared.root.add(fitted.root);
    }
    const scene = new Scene();
    pmrem = new PMREMGenerator(renderer);
    room = new RoomEnvironment();
    environment = pmrem.fromScene(room, 0.04);
    scene.environment = environment.texture;
    scene.add(new HemisphereLight(0xd5efff, 0x223344, 1.2), new AmbientLight(0xffffff, 0.25));
    const key = new DirectionalLight(0xfff0d2, 2);
    key.position.set(4, 8, 6);
    scene.add(key);
    const fill = new DirectionalLight(0x79bfff, 0.8);
    fill.position.set(-6, 4, -3);
    scene.add(fill);
    const pivot = new Group();
    pivot.add(prepared.root);
    scene.add(pivot);
    const bounds = new Box3().setFromObject(prepared.root, !marine);
    const center = bounds.getCenter(new Vector3()), size = bounds.getSize(new Vector3());
    prepared.root.position.sub(center);
    pivot.scale.setScalar(4.8 / Math.max(size.x, size.y, size.z));
    bounds.setFromCenterAndSize(new Vector3(), size.multiplyScalar(pivot.scale.x));
    const camera = vehiclePortraitCamera(bounds, vehiclePortraitForwardYaw(model));
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL("image/webp", 0.88);
  } finally {
    fitted?.dispose();
    releaseRims?.();
    plate?.dispose();
    wrap?.dispose();
    panels?.dispose();
    prepared?.dispose();
    if (gltf) disposeVehicleAsset(gltf.scene);
    room?.dispose();
    environment?.dispose();
    pmrem?.dispose();
    decoder.dispose();
    renderer?.dispose();
    renderer?.forceContextLoss();
  }
}
