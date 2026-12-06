/* eslint-disable react-refresh/only-export-components -- This standalone browser audit owns its roots; it is not a Fast Refresh component module. */
import { createRef, Suspense, useLayoutEffect, useRef } from "react";
import { createRoot as createDOMRoot } from "react-dom/client";
import { createRoot, extend, useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "meshoptimizer";
import { Brz } from "../src/vehicles/Brz";
import { RemoteFleet } from "../src/vehicles/RemoteFleet";
import type { RosterEntity } from "../src/vehicles/rosterSelector";
import Cameras from "../src/effects/Cameras";
import { getDriverWiperSweep, getWindshieldSurface } from "../src/effects/windshieldSurface";
import { useWiperMode } from "../src/ui/Cockpit/wiperMode";
import { DrivingOverlay } from "../src/ui/DrivingHUD";
import { CockpitPanel } from "../src/ui/Cockpit/CockpitPanel";
import { useNetworkStore as network, type VehicleColliderShape, type WheelId, type WheelSnapshot } from "../src/store/session/networkStore";
import { useGameStore as game } from "../src/store/presentation/gameStore";
import { useUIStore as ui } from "../src/store/menus/uiStore";
import { unpackCockpit } from "../src/store/input/protocol/cockpitMasks";
import { useInputStore as input } from "../src/store/input/inputStore";
import { useDebugViewStore as debug } from "../src/store/presentation/debugViewStore";
import { usePreferencesStore as prefs } from "../src/store/preferences/preferencesStore";
import { useVehicleConfigStore as config } from "../src/store/session/vehicleConfigStore";
import { useWorldStore as world } from "../src/store/world/worldStore";
import { useVisualAlignmentStore as alignment } from "../src/store/presentation/visualAlignmentStore";
import { useCombatStore as combat } from "../src/combat/combatStore";
import { useHubStore as hub } from "../src/game/hub/hubStore";
import { applyUITheme } from "../src/theme/catalog";
import { updateVehicleTelemetry, useVehicleTelemetryStore } from "../src/store/telemetry/vehicleTelemetryStore";
import { useCockpitView } from "../src/ui/Cockpit/cockpitView";
import { useDriverCockpit } from "../src/vehicles/cockpit/cockpitProjection";
import { prepareVillager, applyVillagerLook } from "../src/game/characters/villagerModel";
import { characterLook } from "../src/game/characters/characterCatalog";
import { prepareLocalHeroSeat } from "../src/vehicles/drivers/localHeroSeat";
import { readDriverEye } from "../src/vehicles/drivers/driverEye";
import { sampleDriverSteering } from "../src/vehicles/drivers/driverSteering";
import "../src/App.css";
import "../src/theme/theme.css";

// Local real-asset audit. This fixture has no server connection or profile writes.
// Serve the installed complete car/actor at their authored paths; do not commit
// those private source assets or captures to the public repository.
const canvas = document.querySelector<HTMLCanvasElement>("#canvas")!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  .setDRACOLoader(new DRACOLoader().setDecoderPath("/draco/"));
useGLTF.setDecoderPath("/draco/");
const heroSource = await loader.loadAsync("/audit-hero.glb");
const hero = prepareVillager(heroSource.scene, { female: true, animateFace: true });
applyVillagerLook(hero, characterLook({ id: "mara-vega", outfit: "shop-crew" })!);
const source = new THREE.Group(); source.add(hero.root);
const localCar = createRef<THREE.Group>();
let seat: ReturnType<typeof prepareLocalHeroSeat>;
const collider: VehicleColliderShape = { chassis_half_extents: [.89, .35, 2.12], chassis_offset: [0, 0, 0], wheel_radius: .34,
  wheel_count: 4, nominal_wheel_center_y: .34 };
let entity = { id: "audit-driver", kind: "vehicle", room_id: 7, vehicle_id: "brz", collider,
  position: [0, 0, 0], rotation: [0, 0, 0, 1], speed: 18, rpm: 3200, gear: 3, fuel: 34, temp: 93,
  vehicle_mask: 97, player_mask: 0, cockpit_mask: 192, cabin_mask: 4100,
  boost_fraction: .74, condition: .92, ultimate_fraction: .68, telemetry_mask: 127,
  wheels: [] as WheelSnapshot[],
  health: { hp: 83, max_hp: 100, defeated: false, damage_seq: 0 } };
let behind = { ...entity, id: "audit-rear-car", position: [0, 0, -9], appearance: { body: "#e63e24" } };
const rearRoster: RosterEntity[] = [{ id: behind.id, vehicle_id: "brz", collider }];
const wheelSources: [WheelId, string][] = [["fl", "WHEEL_FL"], ["fr", "WHEEL_FR"], ["rl", "WHEEL_RL"], ["rr", "WHEEL_RR"]];
let wheelHubs: { id: WheelId; carrier: THREE.Object3D; localAnchor: THREE.Vector3 }[] = [];
function measureAuditWheelHubs() {
  if (wheelHubs.length) return;
  const scene = localCar.current?.parent, offset = alignment.getState().reports[entity.id]?.offset;
  if (!scene || !offset) return;
  // Reuse the actual measuredWheelHub carriers from Brz's loaded source. Until
  // this fixture supplies its first wheel packet, they retain the imported
  // source pose. The body alone has already received the visual-height offset.
  const found = wheelSources.map(([id, name]) => {
    const wheel = scene.getObjectByName(name), carrier = wheel?.parent?.parent;
    if (!carrier || carrier.parent !== scene) return undefined;
    return { id, carrier, localAnchor: carrier.position.clone().add(new THREE.Vector3().fromArray(offset)) };
  });
  if (found.every(hub => hub !== undefined)) wheelHubs = found;
}
function auditWheelSnapshots(pose: typeof entity): WheelSnapshot[] {
  const body = new THREE.Vector3().fromArray(pose.position), rotation = new THREE.Quaternion().fromArray(pose.rotation);
  return wheelHubs.map(({ id, localAnchor }) => ({ id,
    position: localAnchor.clone().applyQuaternion(rotation).add(body).toArray(),
    rotation: rotation.toArray(), wheel_speed: 0, radius: collider.wheel_radius, grounded: true }));
}
let tick = 0, time = 0, weatherOffset = 0;
// The software renderer can spend seconds drawing one simulated 60 Hz frame.
// Keep network-age and input timing on this controlled clock, so a diagnostic
// render stall is not misrepresented as a production network disconnect.
const wallNow = performance.now.bind(performance);
Object.defineProperty(performance, "now", { configurable: true, value: () => time * 1000 });
const snapshot = () => {
  measureAuditWheelHubs();
  entity = { ...entity, wheels: auditWheelSnapshots(entity) };
  behind = { ...behind, wheels: auditWheelSnapshots(behind) };
  network.getState().setSnapshot({ tick: ++tick, simulation_time_s: time + weatherOffset, entities: [entity, behind] } as never, performance.now());
  updateVehicleTelemetry();
};
network.setState({ connected: true, playerId: entity.id, room_id: 7 });
config.getState().receive(entity.id, { max_speed: 62, hud: { cockpit_version: 7, cockpit_controls: true,
  telemetry_mask: 127, cluster_fields: 8191, fuel_capacity_liters: 50 } });
game.setState({ camera: "FIRST_PERSON", editor: false });
ui.setState({ screen: "sandbox", overlay: null, isModeLoading: false });
debug.setState({ interpolationEnabled: false });
prefs.setState({ fov: 75, dashboardBrightness: 1, highContrast: false, showTouchControls: true,
  showDriveControls: true, hudGroups: { ...prefs.getState().hudGroups, climate: false, futuristic: true } });
useCockpitView.setState({ integrated: true, centerConsole: true, consoleTab: "nav", gaugePlacement: "console" });
combat.setState({ scope: false });
hub.setState({ world: 7, actors: {}, walkingVehicles: ["brz"] });
applyUITheme(prefs.getState().theme);
world.setState({ map: { map_id: "sandbox", combat_allowed: false, combat_world_id: 7,
  collider_chunks: [{ boxes: [{ id: "street", kind: "road", center: [0, -.1, 0], half_extents: [5, .1, 100] },
    { id: "cross", kind: "road", center: [0, -.1, 35], half_extents: [100, .1, 5] }] }] } as never });
snapshot();
const ownership: string[] = [];
const stop = useDriverCockpit.subscribe(value => {
  const key = JSON.stringify([value.active, value.wheel, value.instruments, value.stalks, value.console]);
  if (ownership.at(-1) !== key) ownership.push(key);
});

function Actor() {
  useLayoutEffect(() => {
    seat = prepareLocalHeroSeat(hero.root, "brz", hero.fittedHair, entity.id);
    return () => seat?.stop();
  }, []);
  useFrame(() => {
    source.position.fromArray(entity.position);
    source.quaternion.fromArray(entity.rotation);
    const offset = new THREE.Vector3().fromArray(alignment.getState().reports[entity.id]?.offset ?? [0, 0, 0]);
    source.position.add(offset.applyQuaternion(source.quaternion));
    source.updateMatrixWorld(true);
  }, -20);
  useFrame((state, delta) => {
    const { steer, throttle, brake, handbrake } = input.getState().input;
    const controls = unpackCockpit(entity.cockpit_mask);
    seat?.update(game.getState().camera === "FIRST_PERSON",
      sampleDriverSteering(entity.id, "brz", steer, state.clock.elapsedTime), {
        automatic: controls.automatic, gear: entity.gear, speedKph: entity.speed * 3.6,
        throttle, brake, handbrake, parking: controls.parkingStrength / 3, delta,
        reducedMotion: prefs.getState().reducedMotion,
      });
  }, -10);
  return <primitive object={source} />;
}
function Scene() {
  const rear = useRef<THREE.Mesh>(null);
  return <>
    <color attach="background" args={["#91a8b7"]} />
    <hemisphereLight args={["#ffffff", "#56555a", 3]} />
    <directionalLight position={[3, 5, -3]} intensity={3} />
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -.06, 0]}>
      <planeGeometry args={[220, 220]} /><meshStandardMaterial color="#505a60" roughness={.8} />
    </mesh>
    <gridHelper args={[200, 100, "#d3d4cc", "#8b9295"]} />
    {[-1, 1].flatMap(side => Array.from({ length: 12 }, (_, i) => <mesh key={`${side}/${i}`}
      position={[side * 12, 5, i * 18 - 65]}>
      <boxGeometry args={[7, 10, 9]} /><meshStandardMaterial color={side === 1 ? "#738598" : "#9b9a8d"} />
    </mesh>))}
    <mesh ref={rear} name="rear-traffic-marker" position={[0, 1.6, -13]}>
      <boxGeometry args={[1, 1, .5]} /><meshBasicMaterial color="#00ff5a" />
    </mesh>
    <Suspense fallback={null}><Brz ref={localCar} entityId={entity.id} /><RemoteFleet cars={rearRoster} /></Suspense>
    <Actor /><Cameras />
  </>;
}
function Overlay() {
  const overlay = ui(s => s.overlay);
  return <><DrivingOverlay hud />{overlay === "cockpit" && <CockpitPanel />}</>;
}
extend(THREE);
const root = createRoot(canvas);
await root.configure({ gl: renderer, frameloop: "never", dpr: 1,
  size: { width: innerWidth, height: innerHeight, top: 0, left: 0 } });
const store = root.render(<Scene />);
const domRoot = createDOMRoot(document.querySelector("#ui")!); domRoot.render(<Overlay />);
const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
async function advance(count = 1, movement = false) {
  for (let i = 0; i < count; i++) {
    time += 1 / 60;
    if (movement) {
      const yaw = Math.sin(time * .5) * .45, pitch = Math.sin(time * 2) * .028, roll = Math.cos(time * 1.4) * .018;
      entity = { ...entity, position: [Math.sin(time * .5) * 4, Math.sin(time * 2.1) * .04, time * 5],
        rotation: new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, "YXZ")).toArray() };
      const rear = new THREE.Vector3(0, 0, -9).applyQuaternion(new THREE.Quaternion().fromArray(entity.rotation))
        .add(new THREE.Vector3().fromArray(entity.position));
      behind = { ...behind, position: rear.toArray(), rotation: [...entity.rotation] };
    }
    snapshot(); await frame(); store.getState().advance(time, false); await frame();
  }
}
const audit = {
  advance,
  async resize(width: number, height: number) {
    await root.configure({ size: { width, height, top: 0, left: 0 } });
    renderer.setSize(width, height); await advance(4);
  },
  async dpr(value: number) {
    await root.configure({ dpr: value });
    await advance(6);
  },
  steer(value: number) { input.getState().setInput({ steer: value }); },
  speed(value: number) { entity = { ...entity, speed: value }; },
  tab(tab: "nav" | "radio" | "car") { useCockpitView.setState({ consoleTab: tab }); },
  close() { ui.getState().closeOverlay(); },
  integrated(value: boolean) { useCockpitView.setState({ integrated: value }); },
  view(value: "FIRST_PERSON" | "DEFAULT") { game.setState({ camera: value }); },
  combat(value: boolean) { world.setState({ map: { ...world.getState().map!, combat_allowed: value } }); },
  rear(x: number, z = -9) { behind = { ...behind, position: [x, 0, z] }; },
  rain() { weatherOffset = 125; },
  wipers(mode: 0 | 1 | 2 | 3) {
    useWiperMode.setState({ automatic: false });
    entity = { ...entity, cockpit_mask: (entity.cockpit_mask & ~12) | (mode << 2) };
  },
  async windshieldStep(seconds: number, wash = false) {
    time += seconds;
    entity = { ...entity, cockpit_mask: wash ? entity.cockpit_mask | 4096 : entity.cockpit_mask & ~4096 };
    snapshot(); await frame(); store.getState().advance(time, false); await frame();
  },
  async withProceduralBlades(inspect: () => Promise<void>) {
    const binding = getWindshieldSurface(entity.id);
    if (!binding) throw Error("Missing authored windshield");
    // Exercise an authored windshield with no model-provided blade hardware.
    const { hasPhysicalWipers, wipers } = binding;
    try {
      binding.hasPhysicalWipers = false; binding.wipers = null;
      await inspect();
    } finally { binding.hasPhysicalWipers = hasPhysicalWipers; binding.wipers = wipers; }
  },
  sleeveDrape(enabled: boolean) {
    // Diagnostic isolation only: keep the same visible garment, camera and
    // settled skeleton while comparing its existing post-skinning drape.
    hero.root.traverse(part => {
      if (!(part instanceof THREE.Mesh)) return;
      for (const material of Array.isArray(part.material) ? part.material : [part.material]) {
        const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
        material.onBeforeCompile(shader, renderer);
        const uniforms = shader.uniforms as Record<string, { value: number }>;
        if (uniforms.garageSleeve?.value && uniforms.garageLap) uniforms.garageLap.value = enabled ? 1 : 0;
      }
    });
    renderer.render(store.getState().scene, store.getState().camera);
  },
  mirrorImage() {
    const mirror = store.getState().scene.getObjectByName("driver-rear-view-mirror") as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> & {
      getRenderTarget(): THREE.WebGLRenderTarget;
    };
    if (!mirror) return null;
    const target = mirror.getRenderTarget(), width = target.width, height = target.height;
    const half = target.texture.type === THREE.HalfFloatType;
    const pixels = half ? new Uint16Array(width * height * 4) : new Uint8Array(width * height * 4);
    renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
    const picture = document.createElement("canvas"); picture.width = width; picture.height = height;
    const context = picture.getContext("2d")!, output = context.createImageData(width, height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let channel = 0; channel < 4; channel++) {
      const value = pixels[((height - 1 - y) * width + x) * 4 + channel];
      const linear = half ? THREE.DataUtils.fromHalfFloat(value) : value / 255;
      const srgb = channel === 3 ? 1 : linear <= .0031308 ? linear * 12.92 : 1.055 * Math.pow(linear, 1 / 2.4) - .055;
      output.data[(y * width + x) * 4 + channel] = Math.round(Math.max(0, Math.min(1, srgb)) * 255);
    }
    context.putImageData(output, 0, 0);
    // The fixture's following BRZ has red paint. Its sensor-space bounds must
    // stay fixed when the main canvas changes resolution scale.
    let redPixels = 0, minX = width, minY = height, maxX = -1, maxY = -1;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4;
      const [r, g, b] = output.data.subarray(offset, offset + 3);
      if (r > 100 && r > g * 1.6 && r > b * 1.4) {
        redPixels++; minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
      }
    }
    // A planar mirror's target covers the whole virtual camera, while its face
    // samples only a small projective region. Inspect that actual sampled area.
    const bounds = mirror.geometry.boundingBox!, matrix = mirror.material.uniforms?.textureMatrix?.value as THREE.Matrix4 | undefined;
    const uv = matrix ? [[bounds.min.x, bounds.min.y], [bounds.max.x, bounds.min.y],
      [bounds.min.x, bounds.max.y], [bounds.max.x, bounds.max.y]].map(([x, y]) => {
      const point = new THREE.Vector4(x, y, 0, 1).applyMatrix4(matrix);
      return [point.x / point.w, point.y / point.w];
    }) : [[0, 0], [1, 0], [0, 1], [1, 1]];
    const left = Math.max(0, Math.floor(Math.min(...uv.map(p => p[0])) * width));
    const top = Math.max(0, Math.floor((1 - Math.max(...uv.map(p => p[1]))) * height));
    const right = Math.min(width, Math.ceil(Math.max(...uv.map(p => p[0])) * width));
    const bottom = Math.min(height, Math.ceil((1 - Math.min(...uv.map(p => p[1]))) * height));
    const face = document.createElement("canvas"); face.width = Math.max(1, right - left); face.height = Math.max(1, bottom - top);
    face.getContext("2d")!.drawImage(picture, left, top, face.width, face.height, 0, 0, face.width, face.height);
    return { face: face.toDataURL("image/png"), raw: picture.toDataURL("image/png"), uv,
      traffic: { width, height, redPixels, bounds: [minX, minY, maxX, maxY] } };
  },
  state() {
    const state = store.getState(), current = useDriverCockpit.getState();
    const camera = state.camera;
    const body = new THREE.Vector3().fromArray(entity.position), inverse = new THREE.Quaternion().fromArray(entity.rotation).invert();
    const wheelPoses = wheelHubs.map(({ id, carrier, localAnchor }) => {
      const actual = carrier.getWorldPosition(new THREE.Vector3());
      const expected = new THREE.Vector3().fromArray(entity.wheels.find(wheel => wheel.id === id)!.position);
      return { id, actual: actual.toArray(), expected: expected.toArray(), error: actual.distanceTo(expected),
        bodyRelative: actual.clone().sub(body).applyQuaternion(inverse).toArray(), localAnchor: localAnchor.toArray() };
    });
    const mirror = state.scene.getObjectByName("driver-rear-view-mirror") as THREE.Mesh;
    const screen = state.scene.getObjectByName("Mesh116__Color_B05_1_0") as THREE.Mesh;
    const wheel = state.scene.getObjectByName("Mesh128__19_0");
    const windshield = state.scene.getObjectByName("driver-windshield") as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    const fleet: { name: string; count: number }[] = [];
    state.scene.traverse(part => { if (part instanceof THREE.InstancedMesh && part.parent?.name.startsWith("fleet-brz-"))
      fleet.push({ name: part.name, count: part.count }); });
    const mainFrustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    return { ownership: [...ownership], cockpit: current, eye: readDriverEye(entity.id, "brz"),
      camera: camera.position.toArray(), look: camera.getWorldDirection(new THREE.Vector3()).toArray(),
      mirror: mirror && { visible: mirror.visible, position: mirror.getWorldPosition(new THREE.Vector3()).toArray() },
      screen: screen && { visible: screen.visible, materialCount: Array.isArray(screen.material) ? screen.material.length : 1 },
      wheel: wheel?.quaternion.toArray(), wheelPoses, telemetry: useVehicleTelemetryStore.getState().data,
      exit: document.querySelector(".driving-exit-action")?.textContent, input: inputSnapshot(),
      overlay: ui.getState().overlay, legacyWheels: document.querySelectorAll(".wheel-hud").length,
      legacyMaps: document.querySelectorAll(".hud-utilities .minimap").length,
      legacyRadio: document.querySelectorAll(".hud-utilities .radio-panel").length,
      targets: [...document.querySelectorAll<HTMLElement>(".world-cockpit-target")].map(node => ({
        class: node.className, hidden: node.hidden, rect: node.getBoundingClientRect().toJSON() })),
      fleet, rearInMainView: mainFrustum.intersectsSphere(new THREE.Sphere(new THREE.Vector3().fromArray(behind.position), 3)),
      windshield: windshield && { visible: windshield.visible, vertices: windshield.geometry.getAttribute("position").count,
        water: windshield.material.uniforms.water.value, physicalWipers: windshield.material.uniforms.physicalWipers.value,
        sweep: getDriverWiperSweep(entity.id) },
      pixelRatio: renderer.getPixelRatio(), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  },
  store, renderer,
  dispose() { stop(); domRoot.unmount(); root.unmount(); Object.defineProperty(performance, "now", { configurable: true, value: wallNow }); },
};
function inputSnapshot() {
  const state = input.getState().input;
  return { steer: state.steer, brake: state.brake, throttle: state.throttle };
}
Object.assign(window, { audit });
await advance(5);
Object.assign(window, { ready: true });
