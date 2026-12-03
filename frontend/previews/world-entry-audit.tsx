// Standalone local production-world browser audit; not an application entry point.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { GameUI } from "../src/game/GameUI";
import { AssetBoundary } from "../src/components/debugger/AssetBoundary";
import { StagingLoadError } from "../src/StagingLoadError";
import { connectRustServer, disconnectRustServer } from "../src/net/rustSocket";
import { useNetworkStore as network, type WheelId, type WheelSnapshot } from "../src/store/session/networkStore";
import { useGameStore as game } from "../src/store/presentation/gameStore";
import { useUIStore as ui } from "../src/store/menus/uiStore";
import { usePreferencesStore as prefs } from "../src/store/preferences/preferencesStore";
import { useRenderSettingsStore as settings } from "../src/store/presentation/renderSettingsStore";
import { useVehicleConfigStore as config } from "../src/store/session/vehicleConfigStore";
import { useWorldStore as world } from "../src/store/world/worldStore";
import { useVisualAlignmentStore as alignment } from "../src/store/presentation/visualAlignmentStore";
import { useInputStore as input } from "../src/store/input/inputStore";
import { useHubStore as hub } from "../src/game/hub/hubStore";
import { driverAppearance } from "../src/game/characters/driverAppearance";
import { readDriverEye } from "../src/vehicles/drivers/driverEye";
import { useDriverCockpit } from "../src/vehicles/cockpit/cockpitProjection";
import { parseMapDocument } from "../src/worldBuilder/document/mapDocument";
import { applyUITheme } from "../src/theme/catalog";
import { weatherAt, weatherPeriod } from "../src/world/weather";
import "../src/index.css";
import "../src/App.css";

// Real GameUI/FullCanvas/WorldContents and local-hero lease. Only transport and
// physics are controlled; this is not an authenticated staging drive or GPU test.
// No private source assets or generated captures belong in this checkout.
const events: unknown[] = [];
const options = new URLSearchParams(location.search);
const caughtErrors: { message: string; componentStack?: string | null }[] = [];
const originalCatch = AssetBoundary.prototype.componentDidCatch;
AssetBoundary.prototype.componentDidCatch = function (error, info) {
  caughtErrors.push({ message: error instanceof Error ? error.message : String(error), componentStack: info.componentStack });
  originalCatch?.call(this, error, info);
};
class AuditSocket {
  static OPEN = 1; static CONNECTING = 0;
  readyState = 0; bufferedAmount = 0; sent: unknown[] = [];
  onopen?: () => void; onclose?: () => void; onmessage?: (event: { data: string }) => void;
  send(value: string | ArrayBuffer) {
    if (typeof value !== "string") return;
    const packet = JSON.parse(value); this.sent.push(packet);
    if (packet.type === "ping") queueMicrotask(() => this.receive({ type: "pong" }));
  }
  open() { this.readyState = 1; this.onopen?.(); }
  close() { this.readyState = 3; this.onclose?.(); }
  receive(packet: unknown) { this.onmessage?.({ data: JSON.stringify(packet) }); }
}
Object.assign(window, { WebSocket: AuditSocket });
useGLTF.setDecoderPath("/draco/");
const raw = await fetch("/audit/harbor_gate_colliders.json").then(response => response.json());
const source = parseMapDocument(raw, "harbor_gate");
const map = { ...source, chunks: [{ x: 0, z: 0, origin: [0, 0, 0] }],
  collider_chunks: [{ x: 0, z: 0, boxes: [] }], visuals: [], combat_allowed: false,
  map_revision: "local-audit-harbor-gate" };
const choice = { id: "mara-vega", outfit: "shop-crew" };
const collider = { chassis_half_extents: [.89, .35, 2.12], chassis_offset: [0, 0, 0],
  wheel_radius: .34, wheel_count: 4, nominal_wheel_center_y: .34 };
let entity = { id: "audit-driver", kind: "vehicle", room_id: 7, vehicle_id: "brz", collider,
  position: [-57.2, .43, -270], rotation: [0, 0, 0, 1], speed: 0, rpm: 900, gear: 1,
  fuel: 34, temp: 93, vehicle_mask: 97, player_mask: 0, cockpit_mask: 192, cabin_mask: 4100,
  boost_fraction: .74, condition: .92, ultimate_fraction: .68, telemetry_mask: 127,
  wheels: [] as WheelSnapshot[], driver: driverAppearance(choice)!,
  health: { hp: 83, max_hp: 100, defeated: false, damage_seq: 0 } };
const social = { profile: { id: "local-audit-profile", name: "Audit Driver", active_character_id: "audit-career",
    characters: [{ id: "audit-career", name: "Audit Driver", style: "dockwear", level: 1, appearance: choice }] },
  players: [], teammates: [], requests: [], groups: [], worlds: [], world_invites: [], maps: ["harbor_gate"],
  current_world_id: 7, limits: { active_worlds: 1, max_active_worlds: 10, active_players: 1, max_players: 24 } };
let socket: AuditSocket;
let tick = 0, weatherOffset = 0;
const start = performance.now();
let latest: { scene: THREE.Scene; camera: THREE.Camera; renderer: THREE.WebGLRenderer } | undefined;
let renderCount = 0;
const frames: unknown[] = [];
const reveals: unknown[] = [];
const coveredScenes = new WeakMap<THREE.Object3D, boolean>();
const wheelHubs: { id: WheelId; anchor: THREE.Vector3 }[] = [];
function snapshot() {
  const position = new THREE.Vector3().fromArray(entity.position), rotation = new THREE.Quaternion().fromArray(entity.rotation);
  entity = { ...entity, wheels: wheelHubs.map(({ id, anchor }) => ({ id,
    position: anchor.clone().applyQuaternion(rotation).add(position).toArray(), rotation: rotation.toArray(),
    wheel_speed: 0, radius: .34, grounded: true })) };
  socket.receive({ type: "snapshot", world_id: 7,
    data: { tick: ++tick, simulation_time_s: (performance.now() - start) / 1000 + weatherOffset, entities: [entity] } });
}
const originalRender = THREE.Scene.prototype.onBeforeRender;
const originalAfterRender = THREE.Scene.prototype.onAfterRender;
THREE.Scene.prototype.onAfterRender = function (...args) {
  originalAfterRender.apply(this, args);
  const [renderer, scene] = args;
  // Optional software-renderer pacing: finish each actual GPU frame instead of
  // accumulating a long command queue ahead of a screenshot. No game time,
  // camera, asset, scene or weather behavior is replaced by this audit option.
  if (options.has("sync_gpu") && renderer.getRenderTarget() === null && scene === latest?.scene)
    renderer.getContext().finish();
};
THREE.Scene.prototype.onBeforeRender = function (...args) {
  const [renderer, scene, camera] = args;
  const main = renderer.getRenderTarget() === null && Boolean(scene.getObjectByName("occupied-gameplay-drivers"));
  if (main) {
    latest = { scene: scene as THREE.Scene, camera, renderer };
    renderCount++;
    const covered = Boolean(document.querySelector("[data-world-cover]"));
    const currentFrame = { render: renderCount, screen: ui.getState().screen,
      covered, mode: game.getState().camera, camera: camera.position.toArray(), body: [...entity.position],
      eye: readDriverEye(entity.id, "brz"), fullModel: useDriverCockpit.getState().instruments };
    if (frames.length < 12) frames.push(currentFrame);
    if (!covered && coveredScenes.get(scene) !== false) reveals.push(currentFrame);
    coveredScenes.set(scene, covered);
    const offset = alignment.getState().reports[entity.id]?.offset;
    if (!wheelHubs.length && offset) {
      const ids: [WheelId, string][] = [["fl", "WHEEL_FL"], ["fr", "WHEEL_FR"], ["rl", "WHEEL_RL"], ["rr", "WHEEL_RR"]];
      const found = ids.map(([id, name]) => {
        const carrier = scene.getObjectByName(name)?.parent?.parent;
        return carrier ? { id, anchor: carrier.position.clone().add(new THREE.Vector3().fromArray(offset)) } : null;
      });
      if (found.every(item => item !== null)) { wheelHubs.push(...found); queueMicrotask(snapshot); }
    }
  }
  return originalRender.apply(this, args);
};
for (const type of ["webglcontextlost", "webglcontextrestored"]) document.addEventListener(type, event => {
  events.push({ type, at: performance.now(), canvas: (event.target as HTMLElement)?.outerHTML.slice(0, 240) });
}, true);
ui.subscribe((next, previous) => {
  if (next.screen !== previous.screen) events.push({ type: "screen", screen: next.screen, camera: game.getState().camera,
    body: network.getState().getMe()?.position, at: performance.now() });
});
prefs.setState({ fov: 75, dashboardBrightness: 1, showTouchControls: true, showDriveControls: true,
  hudGroups: { ...prefs.getState().hudGroups, climate: false, futuristic: true } });
settings.setState({ hud: true, dpr: Math.max(.25, Math.min(1, Number(options.get("dpr") ?? 1))), shadows: false, reflections: false });
applyUITheme(prefs.getState().theme);
game.setState({ camera: "GALLERY", editor: false });
ui.setState({ screen: "welcome", overlay: null, isModeLoading: false });
const root = createRoot(document.querySelector("#root")!);
root.render(<StrictMode><AssetBoundary fallback={<StagingLoadError />}><GameUI /></AssetBoundary></StrictMode>);

function login() {
  socket = connectRustServer() as unknown as AuditSocket;
  socket.open(); socket.receive({ type: "welcome", player_id: entity.id });
  socket.receive({ type: "world_changed", world: { id: 7, map: "harbor_gate" } });
  socket.receive({ type: "session_restored", preserved: true });
  socket.receive({ type: "map_snapshot", world_id: 7, data: map });
  socket.receive({ type: "social_state", data: social });
  config.getState().receive(entity.id, { max_speed: 62, hud: { cockpit_version: 7, cockpit_controls: true,
    telemetry_mask: 127, cluster_fields: 8191, fuel_capacity_liters: 50 } });
  hub.setState({ world: 7, actors: {}, characters: { [entity.id]: choice }, walkingVehicles: ["brz"] });
  snapshot();
}
login();
const timer = setInterval(snapshot, 100);
Object.assign(window, { audit: {
  state() {
    const scene = latest?.scene, camera = latest?.camera, me = network.getState().getMe();
    const avatar = scene?.getObjectByName(`hub-avatar-${entity.id}`);
    const windshield = scene?.getObjectsByProperty("name", "driver-windshield") as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] ?? [];
    const rain = scene?.getObjectByName("world-rain") as THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial> | undefined;
    return { frames: [...frames], reveals: [...reveals], caughtErrors: [...caughtErrors], events: [...events], renders: renderCount, cameraMode: game.getState().camera,
      camera: camera?.position.toArray(), body: me?.position, eye: readDriverEye(entity.id, "brz"),
      look: camera?.getWorldDirection(new THREE.Vector3()).toArray(),
      cameraDistance: camera && me ? camera.position.distanceTo(new THREE.Vector3().fromArray(me.position)) : null,
      screen: ui.getState().screen, overlay: ui.getState().overlay, loading: ui.getState().isModeLoading,
      map: world.getState().map?.map_id, authoredObjects: world.getState().map?.authored_layout?.objects.length,
      cockpit: useDriverCockpit.getState(), avatar: avatar && { visible: avatar.visible, children: avatar.children.length,
        position: avatar.getWorldPosition(new THREE.Vector3()).toArray() },
      windshieldCount: windshield.length, mirror: Boolean(scene?.getObjectByName("driver-rear-view-mirror")),
      windshieldWater: windshield[0]?.material.uniforms.water.value,
      weather: { rain: rain?.material.uniforms.rain.value ?? 0, visible: rain?.visible ?? false },
      wheels: wheelHubs.length, legacyWheels: document.querySelectorAll(".wheel-hud").length,
      fatal: document.body.textContent?.includes("Staging could not load"),
      exit: document.querySelector(".driving-exit-action")?.textContent,
      renderer: latest && { memory: latest.renderer.info.memory, calls: latest.renderer.info.render.calls,
        triangles: latest.renderer.info.render.triangles, programs: latest.renderer.info.programs?.length,
        pixelRatio: latest.renderer.getPixelRatio(), synchronousGpu: options.has("sync_gpu") } };
  },
  view(value: "FIRST_PERSON" | "DEFAULT" | "GALLERY") { game.setState({ camera: value }); },
  rain() {
    const now = (performance.now() - start) / 1000;
    const current = now + weatherOffset;
    let peak = current + 1, strongest = -1;
    for (let time = current + 1; time < current + weatherPeriod; time += 5) {
      const sustained = [0, 20, 40].reduce((sum, ahead) => sum + weatherAt(time + ahead, entity.position[0], entity.position[2]).rain, 0);
      if (sustained > strongest) { strongest = sustained; peak = time; }
    }
    weatherOffset = peak - now;
    entity = { ...entity, cockpit_mask: (entity.cockpit_mask & ~12) | 12 };
    snapshot();
  },
  steer(amount: number) { input.getState().setInput({ steer: amount }); },
  move() { entity = { ...entity, position: [-54, .43, -250], speed: 12, rpm: 3000, gear: 2 }; snapshot(); },
  reconnect() { socket.close(); login(); },
  remount() { disconnectRustServer(); ui.setState({ screen: "welcome" }); game.setState({ camera: "GALLERY" });
    setTimeout(login, 250); },
  dispose() { clearInterval(timer); disconnectRustServer(); root.unmount(); THREE.Scene.prototype.onBeforeRender = originalRender;
    THREE.Scene.prototype.onAfterRender = originalAfterRender;
    AssetBoundary.prototype.componentDidCatch = originalCatch; },
}, ready: true });
