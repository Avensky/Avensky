import { createStationFleet } from "../../world/stationFleet";
import { stationCars } from "../../world/palmStation";
import {
  AmbientLight, BackSide, Color, DirectionalLight, DoubleSide, Float32BufferAttribute,
  Fog, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Scene, SphereGeometry, Vector3, type BufferGeometry,
} from "three";
import { bayColors, bayEmission } from "../../world/bayColors";
import { detailPalmMaterials } from "../../world/palmMaterials";
import { createPalmSignalCycle } from "../../world/palmSignalCycle";
import { createPalmStreetlights } from "../../world/palmStreetlights";
import { createPalmSigns } from "../../world/palmSigns";
import { createPalmVegetation } from "../../world/palmVegetation";
import { palmVistas, type PalmVista } from "./palmVistas";
import { createRegionalHorizon } from "../../world/regionalHorizon";
import { palmCrossings, sectorsNear } from "../../world/regionalSurface";
import { onPalmDeck } from "../../world/palmCrossing";
import { onPalmWest } from "../../world/palmWest";
import { exit4KeyAt } from "../../world/palmExit4Surface";
import { palmStreetKeyAt } from "../../world/palmWestSurface";
import { onPalmMain } from "../../world/palmMainSurface";
import { openRoadViewSurface } from "../../world/roadViewSurface";

// The authored concrete flyover replaces the indexed survey triangles.
// Check its live stream key and the nearest signed sector independently.
// A loop camera can focus on landscaping, with the road below the lens.
export function staticView(
  mode: PalmVista, view: Awaited<ReturnType<typeof openRoadViewSurface>>, loaded: ReadonlySet<string>,
) {
  const { focus, eye } = palmVistas[mode];
  const [sector] = sectorsNear(view.manifest, ...focus);
  if (mode === "hollistersaturn" || mode === "coronadoterminal") {
    // The center of this view can load before either end of the avenue.
    const ends = mode === "hollistersaturn" ? [focus, palmVistas.coronadosaturn.focus, palmVistas.exit4.focus]
      : [focus,[7315,15475],[7364,15475]];
    const keys = ends.map(([x,z]) => palmStreetKeyAt(x,z) ?? exit4KeyAt(x,z));
    return () => (!sector || loaded.has(sector)) && ends.every(([x,z],i) => {
      const key = keys[i];
      return !!key && loaded.has(key) && view.ready(x,z);
    });
  }
  if (mode === "parkride" || mode === "palmcourt" || mode === "benches" ||
      mode === "platforms" || mode === "palmlights" || mode === "station" || mode === "hollister" || mode === "harris" ||
      mode === "island" || mode === "eastgate" || mode === "turnwest" ||
      mode === "gates" || mode === "parking" || mode === "centerlane")
    return () => loaded.has("palm-station") && (!sector || loaded.has(sector)) && view.ready(...focus);
  if (mode === "rainbow" || mode === "bikeway" || mode === "seacoast")
    return () => loaded.has("palm-rainbow") && (!sector || loaded.has(sector)) && view.ready(...focus);
  if (mode === "wash" || mode === "queue" || mode === "divider")
    return () => loaded.has("palm-medians") && loaded.has("palm-west") && loaded.has("palm-walks") &&
      (!sector || loaded.has(sector)) && view.ready(...focus);
  if (mode === "median" || mode === "pocket")
    return () => loaded.has("palm-medians") && loaded.has("palm-west") && (!sector || loaded.has(sector)) && view.ready(...focus);
  for (const [x,z] of [focus, [eye[0],eye[2]]]) {
    const key = onPalmDeck(x,z) ? "palm-crossing" : onPalmMain(x,z) ? "palm-main"
      : onPalmWest(x,z) ? "palm-west" : palmStreetKeyAt(x,z) ?? exit4KeyAt(x,z);
    if (key) return () => loaded.has(key) && (!sector || loaded.has(sector)) && view.ready(x,z);
  }
  return () => !!sector && loaded.has(sector) && view.ready(...focus);
}

export function daylight(scene: Scene) {
  const haze = new Color("#dce9ec"), blue = new Color("#4d99cf");
  scene.background = haze;
  scene.fog = new Fog(haze, 105, 710);
  const sky = new SphereGeometry(3650, 40, 32);
  const p = sky.getAttribute("position"), colors: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const t = Math.min(1, Math.max(0, p.getY(i)/2200));
    colors.push(...haze.clone().lerp(blue, Math.sqrt(t)).toArray());
  }
  sky.setAttribute("color", new Float32BufferAttribute(colors, 3));
  const dome = new Mesh(sky, new MeshBasicMaterial({
    side: BackSide, vertexColors: true, depthWrite: false, fog: false, toneMapped: false,
  }));
  dome.renderOrder = -100;
  const horizon = createRegionalHorizon();
  const sun = new DirectionalLight(0xffebcb, 2.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(512, 512);
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 50 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = .012;
  const sunlight = new Vector3(-11, 19, 8);
  const hemi = new HemisphereLight(0xfff7ee, 0xc0af96, 1.75);
  const ambient = new AmbientLight(0xffedd5, .55);
  scene.add(dome, horizon.mesh, sun, sun.target, hemi, ambient);
  return {
    night(dark: boolean) {
      sun.intensity = dark ? .075 : 2.1;
      hemi.intensity = dark ? .14 : 1.75;
      ambient.intensity = dark ? .05 : .55;
      dome.material.color.set(dark ? 0x172a46 : 0xffffff);
      if (scene.fog) scene.fog.color.set(dark ? 0x121f31 : haze);
      horizon.mesh.visible = !dark;
    },
    update(eye: Vector3, center: Vector3, dt: number) {
      dome.position.copy(eye);
      sun.position.copy(center).add(sunlight);
      sun.target.position.copy(center);
      horizon.update(eye, scene.fog, dt);
    },
    dispose() { sky.dispose(); dome.material.dispose(); horizon.dispose(); sun.shadow.dispose(); },
  };
}

export function surfaceMaterials() {
  const asphalt = (color: string, bias: number) => new MeshStandardMaterial({
    color, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: bias, polygonOffsetUnits: bias,
  });
  return [
    new MeshStandardMaterial({ color: "#bba984" }), asphalt("#414647", -1),
    asphalt("#e9e6cd", -2), asphalt("#e4b638", -2),
    new MeshStandardMaterial({ color: "#989563" }),
    new MeshStandardMaterial({ color: "#367a89", roughness: .47 }),
    ...bayColors.map(color => new MeshStandardMaterial({
      color, side: DoubleSide, roughness: .88, emissive: bayEmission(color), emissiveIntensity: .65,
    })),
  ];
}

// The same signed installation backs both the BRZ and the walking camera.
// The caller owns the scene and materials and aborts on error or unmount.
export async function openPalmView(
  scene: Scene, materials: MeshStandardMaterial[], signal: AbortSignal,
  receipt: Record<string, unknown>, onDirty: (signSummary: string) => void,
) {
  signal.throwIfAborted();
  const world = receipt.world_id, revision = receipt.map_revision;
  if (typeof world !== "number" || !Number.isSafeInteger(world) || typeof revision !== "string")
    throw new Error("Missing road view installation.");
  const loaded = new Set<string>();
  const signals = createPalmSignalCycle(signal);
  const lamps = createPalmStreetlights(scene, signal);
  const signs = createPalmSigns(scene, signal, () => onDirty(signs.summary()));
  const fleet = createStationFleet(scene, signal);
  const planting = createPalmVegetation(scene, signal);
  const view = await openRoadViewSurface(receipt, world, revision, signal, (key, layers) => {
    if (signal.aborted) return;
    if (key === "palm-station") fleet.replace(key, layers.length ? stationCars : []);
    planting.replace(key, layers);
    lamps.replace(key, layers);
    signals.replace(key, layers);
    signs.replace(key, layers);
    if (layers.length) loaded.add(key);
    else loaded.delete(key);
    onDirty(signs.summary());
  });
  signal.throwIfAborted();
  if (!palmCrossings.has(view.manifest) || !view.matches(receipt))
    throw new Error("The selected room has no matching Palm Avenue installation.");
  signal.addEventListener("abort", detailPalmMaterials(materials), { once: true });

  // The worker can replace a sector between frames. Detach stale meshes
  // without disposing the geometry owned by the stream.
  const meshes = new Map<BufferGeometry, Mesh>();
  signal.addEventListener("abort", () => {
    for (const mesh of meshes.values()) scene.remove(mesh);
    meshes.clear();
    loaded.clear();
  }, { once: true });
  function sync() {
    if (signal.aborted) return;
    // Review cameras have no simulation clock while stopped. Keep the
    // same timing and offsets across tabs, including after suspension.
    // Let the normal idle redraw pick up color changes, without waking
    // a full animation burst for every distant junction.
    signals.tick(Date.now()/1000);
    let changed=false;
    const wanted = new Set<BufferGeometry>();
    for (const layers of view.layers()) for (const { geometry, layer } of layers) {
      wanted.add(geometry);
      if (meshes.has(geometry)) continue;
      const mesh = new Mesh(geometry, signals.materialFor(geometry) ?? materials[layer - 1]);
      mesh.receiveShadow = layer === 2 || layer === 1;
      scene.add(mesh);
      meshes.set(geometry, mesh);
      changed = true;
    }
    for (const [geometry, mesh] of meshes) if (!wanted.has(geometry)) {
      scene.remove(mesh);
      meshes.delete(geometry);
      changed = true;
    }
    if (changed) onDirty(signs.summary());
  }
  return { view, loaded, sync, lamps, fleet, planting };
}
