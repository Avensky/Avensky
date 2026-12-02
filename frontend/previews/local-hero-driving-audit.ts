import { Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Scene, Vector3, WebGLRenderer } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "meshoptimizer";
import { prepareVillager, applyVillagerLook } from "../src/game/characters/villagerModel";
import { characterLook } from "../src/game/characters/characterCatalog";
import { createPreparedHeroLeasePool, preparedHeroKey } from "../src/game/characters/preparedHeroLease";
import { prepareLocalHeroSeat } from "../src/vehicles/drivers/localHeroSeat";
import { createDriverFleet } from "../src/vehicles/drivers/driverFleet";
import { GARAGE_STATIONS } from "../src/game/preview/garageStations";
import { VEHICLE_MODEL_PATHS } from "../src/vehicles/tools/vehicleModelPaths";
import { starterDriverCameraPreset } from "../src/utils/starterDriverCamera";

// Controlled renderer probe using existing private assets. No server/profile
// writes. Rendered images remain outside the repository; publish metrics only.
const scene = new Scene(); scene.background = new Color("#8da4ac");
scene.add(new HemisphereLight("#e6f0ff", "#596e62", 3));
const sun = new DirectionalLight("#fff2de", 4); sun.position.set(3, 7, 5); scene.add(sun);
const floor = new Mesh(new PlaneGeometry(60, 60), new MeshStandardMaterial({ color: "#566361", roughness: .8 }));
floor.rotation.x = -Math.PI / 2; floor.position.y = -.45; scene.add(floor);
const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(960, 600); renderer.setPixelRatio(1); document.body.append(renderer.domElement);
const camera = new PerspectiveCamera(60, 960 / 600, .03, 100);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setDRACOLoader(new DRACOLoader().setDecoderPath("/draco/"));
let assetLoads = 0;
const load = (url: string) => { assetLoads++; return loader.loadAsync(url); };
const frame = new Group(); scene.add(frame);
const garage = new Group();
type Hero = "Vesper" | "Rook";
type Car = "brz" | "ae86";
type View = "exterior" | "chase" | "driver";
const appearance = { body: "female", skin: "#d49673", hair: "#4a251b", hairStyle: "long", headwear: "hat", headwearColor: "#eed29a", top: "#6f203f", bottom: "#172b4a" } as const;

try {
  const sources = {
    Vesper: await load("/models/characters/villagers/villager-female/villager-female.portrait.glb"),
    Rook: await load("/models/characters/villagers/villager-male/villager-male.glb"),
  };
  const cars = { brz: (await load(VEHICLE_MODEL_PATHS.brz)).scene, ae86: (await load(VEHICLE_MODEL_PATHS.ae86)).scene };
  for (const car of Object.values(cars)) { frame.add(car); car.visible = false; }
  const pools = { Vesper: createPreparedHeroLeasePool<ReturnType<typeof prepareVillager>, { look: ReturnType<typeof characterLook> }>(),
    Rook: createPreparedHeroLeasePool<ReturnType<typeof prepareVillager>, { look: ReturnType<typeof characterLook> }>() };
  const counts = { Vesper: { prepares: 0, prepareMs: 0 }, Rook: { prepares: 0, prepareMs: 0 } };
  const owners = { garage: Symbol("garage"), driving: Symbol("driving"), walking: Symbol("walking") };
  const looks = { Vesper: characterLook({ id: "mara-vega", outfit: "shop-crew" })!, Rook: characterLook({ id: "jules-okafor", outfit: "race-crew" })! };
  const create = (name: Hero) => () => {
    const start = performance.now();
    const model = prepareVillager(sources[name].scene, { female: name === "Vesper", animateFace: true });
    applyVillagerLook(model, looks[name]); counts[name].prepareMs += performance.now() - start; counts[name].prepares++;
    return model;
  };
  const factories = { Vesper: create("Vesper"), Rook: create("Rook") };
  let shown: { name: Hero; lease: NonNullable<ReturnType<typeof pools.Vesper.acquire>>; seat: ReturnType<typeof prepareLocalHeroSeat> } | undefined;
  const releaseShown = () => { if (!shown) return; shown.seat?.stop(); shown.lease.release(); shown = undefined; };
  const placeCamera = (model: Car, view: View) => {
    const station = GARAGE_STATIONS[model];
    if (station.kind !== "wheel") return;
    if (view === "driver") {
      // Use the production default. The fixture's car/hero frame is the GLB
      // source frame; body alignment and saved overrides have separate tests.
      const preset = starterDriverCameraPreset("FIRST_PERSON", model)!;
      camera.position.fromArray(preset.offset);
      camera.lookAt(...preset.targetOffset); camera.fov = 70;
    } else if (view === "chase") { camera.position.set(0, 2.25, -5.6); camera.lookAt(0, 1.05, 5.8); camera.fov = 60; }
    else { camera.position.set(Math.sign(station.seat[0]) * 2.1, 1.5, 2.15); camera.lookAt(station.seat[0], .75, .15); camera.fov = 42; }
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  };
  const sample = (name: Hero, car: Car, view: View = "exterior") => {
    releaseShown();
    for (const [id, model] of Object.entries(cars)) model.visible = id === car;
    const pool = pools[name], preview = { look: looks[name] }, key = preparedHeroKey(looks[name]);
    const lease = pool.acquire(key, preview, owners.driving, factories[name])!;
    frame.add(lease.model.root); applyVillagerLook(lease.model, looks[name]);
    const seat = prepareLocalHeroSeat(lease.model.root, car, lease.model.fittedHair);
    seat?.update(view === "driver"); shown = { name, lease, seat };
    placeCamera(car, view); renderer.render(scene, camera);
    document.getElementById("label")!.textContent = `${name} · ${car.toUpperCase()} · ${view} · actual selected hero`;
    const point = (joint: string) => frame.worldToLocal(lease.model.root.getObjectByName(joint)!.getWorldPosition(new Vector3())).toArray();
    return { draws: renderer.info.render.calls, triangles: renderer.info.render.triangles,
      rootId: lease.model.root.uuid, hip: point("thigh_l"), head: point("head"),
      hands: [point("hand_l"), point("hand_r")], parent: lease.model.root.parent?.uuid === frame.uuid };
  };
  const lifecycle = (name: Hero) => {
    releaseShown();
    const pool = pools[name], key = preparedHeroKey(looks[name]), preview = { look: looks[name] };
    const local = pool.acquire(key, preview, owners.garage, factories[name])!; garage.add(local.model.root);
    const initial = counts[name].prepares, beforeLoads = assetLoads;
    const overlap = pool.acquire(key, preview, owners.driving, factories[name]);
    const oldParentPreserved = local.model.root.parent === garage;
    local.release();
    const driving = pool.acquire(key, preview, owners.driving, factories[name])!; frame.add(driving.model.root);
    const seat = prepareLocalHeroSeat(driving.model.root, "brz", driving.model.fittedHair); seat?.stop(); driving.release();
    const walking = pool.acquire(key, preview, owners.walking, factories[name])!; frame.add(walking.model.root); walking.release();
    const reentered = pool.acquire(key, preview, owners.driving, factories[name])!; frame.add(reentered.model.root);
    const sameRoot = [driving, walking, reentered].every(lease => lease.model.root === local.model.root); reentered.release();
    return { extraPreparationCount: counts[name].prepares - initial, overlapWaited: overlap === null, oldParentPreserved,
      sameRoot, sourceAssetRequestsDuringHandoff: assetLoads - beforeLoads };
  };
  const measure = () => {
    const rows: Record<string, unknown> = {};
    for (const name of ["Vesper", "Rook"] as const) {
      const handoff = lifecycle(name);
      const variants: Record<string, unknown> = {};
      for (const car of ["brz", "ae86"] as const) {
        const exterior = sample(name, car, "exterior"), chase = sample(name, car, "chase"), driver = sample(name, car, "driver");
        sample(name, car, "exterior");
        const actor = shown!.lease.model.root; actor.visible = false;
        const proxy = createDriverFleet([{ id: "local", vehicle_id: car }], { pose: () => ({ position: [0, 0, 0], rotation: [0, 0, 0, 1] }),
          appearance: () => ({ ...appearance, body: name === "Vesper" ? "female" : "male" }), offset: (_, out) => out.set(0, 0, 0) });
        scene.add(proxy.root); proxy.update(camera, 600, 1, false); renderer.render(scene, camera);
        const oldProxy = { draws: renderer.info.render.calls, triangles: renderer.info.render.triangles };
        proxy.dispose(); actor.visible = true;
        variants[car] = { exterior, chase, driver, baselineProceduralProxy: oldProxy };
      }
      rows[name] = { ...counts[name], lifecycle: handoff, variants };
    }
    return rows;
  };
  Object.assign(window, { localHeroDrivingAudit: { sample, measure,
    renderer: renderer.getContext().getParameter(renderer.getContext().RENDERER) } });
  sample("Vesper", "brz");
} catch (error) {
  Object.assign(window, { localHeroDrivingAuditError: String(error) });
  document.getElementById("label")!.textContent = String(error);
}
