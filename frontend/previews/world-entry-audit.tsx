// Standalone local production-world browser audit; not an application entry point.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { addEffect, addAfterEffect, getRootState } from "@react-three/fiber";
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
import { useCockpitView } from "../src/ui/Cockpit/cockpitView";
import { useDriverCockpit } from "../src/vehicles/cockpit/cockpitProjection";
import { parseMapDocument } from "../src/worldBuilder/document/mapDocument";
import { applyUITheme } from "../src/theme/catalog";
import { weatherAt, weatherPeriod } from "../src/world/weather";
import { nearestStrike, strikeWindow } from "../src/world/stormEvents";
import { canDrive } from "../src/controls/inputRouting";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks";
import { useCameraAdjustmentStore } from "../src/components/camera/cameraAdjustment";
import { useVehicleEditorStore } from "../src/worldBuilder/vehicleEditor/vehicleEditorStore";
import "../src/index.css";
import "../src/App.css";

// Real GameUI/FullCanvas/WorldContents and local-hero lease. Only transport and
// physics are controlled; this is not an authenticated staging drive or GPU test.
// No private source assets or generated captures belong in this checkout.
const events: unknown[] = [];
const options = new URLSearchParams(location.search);
const deathAudit = options.has("death_audit");
const originalHudRespawn = options.has("original_hud_respawn");
type CadenceProbe = {
  bind(phase: () => string): void;
  beginLoop(stamp: number, state: ReturnType<typeof getRootState>): void;
  endLoop(): void;
  scene(render: number): void;
  finish(at: number, end: number): void;
  sceneEnd(): void;
  timed<F extends (...args: never[]) => unknown>(kind: string, fn: F): F;
  snapshot(): unknown;
  dispose(): void;
};
const cadence = deathAudit && options.has("frame_cadence")
  ? (window as Window & { auditCadence?: CadenceProbe }).auditCadence : undefined;
if (options.has("frame_cadence") && !cadence) throw Error("The frame cadence probe must be installed before the audit");
type TouchProbe = {
  bind(readContext: (submittedCamera?: THREE.Camera) => unknown): void;
  frame(covered: boolean, submittedCamera: THREE.Camera): void;
  finish(render: number): void;
  dispose(): void;
};
const touchProbe = deathAudit && options.has("touch_orbit")
  ? (window as Window & { auditTouch?: TouchProbe }).auditTouch : undefined;
if (options.has("touch_orbit") && !touchProbe) throw Error("The touch probe must be installed before the audit");
type FrameLimitProbe = {
  configure(mode: string, sample: (camera: THREE.Camera) => unknown, render: () => number): void;
  bind(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void;
  dispose(): void;
};
const frameLimitMode = options.get("frame_limit");
const frameLimit = deathAudit && frameLimitMode
  ? (window as Window & { auditFrameLimit?: FrameLimitProbe }).auditFrameLimit : undefined;
if (frameLimitMode && (!frameLimit || !touchProbe)) throw Error("Frame-limit audit requires the installed touch and frame-limit probes");
const weatherFirstUseReplay = deathAudit && options.has("weather_first_use");
let probePhase = "world-loading", heartbeat = 0;
const probeMarks = [{ phase: probePhase, at: performance.now() }];
function mark(phase: string) {
  if (deathAudit) { probePhase = phase; probeMarks.push({ phase, at: performance.now() }); }
}
const heartbeats: number[] = [];
const renderSamples: Record<string, unknown>[] = [];
const longTasks: { at: number; duration: number }[] = [];
const instanceWrites: Record<string, Record<string, { matrices: number; colors: number }>> = {};
const originalSetMatrix = THREE.InstancedMesh.prototype.setMatrixAt, originalSetColor = THREE.InstancedMesh.prototype.setColorAt;
const boundedPush = <T,>(items: T[], value: T, limit = 2400) => { if (items.length === limit) items.shift(); items.push(value); };
const phaseAt = (at: number) => [...probeMarks].reverse().find(mark => mark.at <= at)?.phase ?? "world-loading";
const longTaskObserver = deathAudit && PerformanceObserver.supportedEntryTypes.includes("longtask")
  ? new PerformanceObserver(list => { for (const entry of list.getEntries())
    boundedPush(longTasks, { at: entry.startTime, duration: entry.duration }, 500); }) : null;
if (deathAudit) {
  const wrote = (id: string, key: "matrices" | "colors") => {
    const phase = instanceWrites[probePhase] ??= {};
    const mesh = phase[id] ??= { matrices: 0, colors: 0 }; mesh[key]++;
  };
  THREE.InstancedMesh.prototype.setMatrixAt = function (index, matrix) { wrote(this.uuid, "matrices"); return originalSetMatrix.call(this, index, matrix); };
  THREE.InstancedMesh.prototype.setColorAt = function (index, color) { wrote(this.uuid, "colors"); return originalSetColor.call(this, index, color); };
  performance.setResourceTimingBufferSize(2000);
  const beat = (at: number) => { boundedPush(heartbeats, at, 6000); heartbeat = requestAnimationFrame(beat); };
  heartbeat = requestAnimationFrame(beat);
  longTaskObserver?.observe({ type: "longtask", buffered: true });
}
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
  receive(packet: unknown) {
    if (this.readyState !== AuditSocket.OPEN) return;
    const data = JSON.stringify(packet);
    const capture = respawnProbe;
    if (capture && capture.receiptAt === null && (packet as { type: string }).type === "snapshot") {
      capture.tick = (packet as { data: { tick: number } }).data.tick;
      capture.receiptAt = performance.mark("orbit:confirmed-respawn:snapshot").startTime;
      this.onmessage?.({ data });
      capture.dispatchReturn = respawnObservation(performance.mark("orbit:confirmed-respawn:dispatch-return").startTime);
      return;
    }
    this.onmessage?.({ data });
  }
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
  health: { hp: 415, max_hp: 500, defeated: false, damage_seq: 0, respawn_remaining_s: 0,
    recovery_window_s: 12, disabled_reason: "", spawn_protection_s: 0, revive_cooldown_s: 0,
    last_attacker: null, last_damage: 0, last_damage_kind: "", kills: 0, deaths: 0,
    stats: { current_kill_streak: 0, best_kill_streak: 0, damage_dealt: 0, healing_done: 0,
      self_healing: 0, gas_burned_liters: 0, gas_gained_liters: 0, assists: 0, resurrections: 0, respawns: 0 } } };
const social = { profile: { id: "local-audit-profile", name: "Audit Driver", active_character_id: "audit-career",
    characters: [{ id: "audit-career", name: "Audit Driver", style: "dockwear", level: 1, appearance: choice }] },
  players: [], teammates: [], requests: [], groups: [], worlds: [], world_invites: [], maps: ["harbor_gate"],
  current_world_id: 7, limits: { active_worlds: 1, max_active_worlds: 10, active_players: 1, max_players: 24 } };
let socket: AuditSocket;
let tick = 0, weatherOffset = 0, drift = 0, lastSnapshot = performance.now();
let assetHealth: Record<string, number> | undefined;
let wreckPose: { position: number[]; rotation: number[] } | undefined;
const start = performance.now();
let latest: { scene: THREE.Scene; camera: THREE.Camera; renderer: THREE.WebGLRenderer } | undefined;
let renderCount = 0;
if (frameLimit && frameLimitMode) frameLimit.configure(frameLimitMode, camera => {
  const { screen, isModeLoading, overlay } = ui.getState(), { connected, tick } = network.getState();
  const eligible = screen === "sandbox" && !isModeLoading && !overlay && connected && document.visibilityState === "visible" &&
    !document.querySelector("[data-world-cover]");
  const body = [...entity.position], p = camera.position, q = camera.quaternion;
  return { eligible, map: world.getState().map?.map_id, tick, mode: game.getState().camera, defeated: entity.health.defeated, scene: latest?.scene.uuid,
    camera: camera.uuid, body, position: p.toArray(), phase: probePhase,
    lookYaw: Math.atan2(-2 * (q.x * q.z + q.w * q.y), 2 * (q.x * q.x + q.y * q.y) - 1),
    bearing: Math.atan2(p.x - body[0], p.z - body[2]) };
}, () => renderCount);
touchProbe?.bind(submittedCamera => {
  if (!latest) return null;
  const rootState = getRootState(latest.scene);
  return { camera: submittedCamera ?? rootState?.camera ?? latest.camera, controls: rootState?.controls, canvas: latest.renderer.domElement,
    render: renderCount, scene: latest.scene.uuid, mode: game.getState().camera, defeated: entity.health.defeated,
    body: entity.position, connected: network.getState().connected, tick: network.getState().tick,
    visible: document.visibilityState === "visible", loading: ui.getState().isModeLoading, overlay: ui.getState().overlay };
});
cadence?.bind(() => probePhase);
const stopBefore = cadence && addEffect(stamp => cadence.beginLoop(stamp, latest && getRootState(latest.scene)));
const stopAfter = cadence && addAfterEffect(() => cadence.endLoop());
const renderWaiters = new Set<{ target: number; resolve: (value: { render: number; at: number }) => void;
  reject: (error: Error) => void; timeout: number }>();
// In the weather replay, keep each sample inside its forecast interval and
// advance every packet. Vehicle interpolation accepts strictly increasing
// server times. Drift and input still run on the ordinary transport clock.
let weatherSample: "clear" | "rain" | "lightning" = "clear";
let sampleStart = 40, samplePackets = 0;
let seekingWeather = false, weatherPacketAt = 0;
const sampleTime = () => sampleStart + .2 * samplePackets / (200 + samplePackets);
const frames: unknown[] = [];
const reveals: unknown[] = [];
const coveredScenes = new WeakMap<THREE.Object3D, boolean>();
const wheelHubs: { id: WheelId; anchor: THREE.Vector3 }[] = [];
const snapshot = cadence?.timed("snapshot", deliverSnapshot) ?? deliverSnapshot;
function deliverSnapshot() {
  if (socket.readyState !== AuditSocket.OPEN || seekingWeather) return;
  const now = performance.now(), dt = Math.min(.25, Math.max(0, (now - lastSnapshot) / 1000));
  lastSnapshot = now;
  if (deathAudit && drift) entity = { ...entity, position: [entity.position[0], entity.position[1], entity.position[2] + drift * dt], speed: Math.abs(drift) };
  const position = new THREE.Vector3().fromArray(entity.position), rotation = new THREE.Quaternion().fromArray(entity.rotation);
  entity = { ...entity, wheels: wheelHubs.map(({ id, anchor }) => ({ id,
    position: anchor.clone().applyQuaternion(rotation).add(position).toArray(), rotation: rotation.toArray(),
    wheel_speed: 0, radius: .34, grounded: true })) };
  if (weatherFirstUseReplay) { samplePackets++; weatherPacketAt = performance.now(); }
  socket.receive({ type: "snapshot", world_id: 7,
    data: { tick: ++tick, simulation_time_s: weatherFirstUseReplay ? sampleTime() : (performance.now() - start) / 1000 + weatherOffset,
      entities: [entity], ...(assetHealth ? { asset_health: assetHealth } : {}) } });
}

async function weatherFirstUse(stage: "rain" | "lightning", phase: "defeat-mouse-orbit" | "rain-preparation" | "weather-strike") {
  if (!weatherFirstUseReplay || !latest || seekingWeather || drift !== 0)
    throw Error("Weather sampling requires a stationary vehicle in an active weather replay");
  if (stage === "rain" ? phase === "weather-strike" : phase !== "weather-strike")
    throw Error("Unexpected weather sampling phase");
  const { camera } = latest;
  const { x, z } = camera.position;
  const current = sampleTime();
  let time: number | undefined;
  let strike: { slot: number; time: number; x: number; z: number; projected: number[] } | undefined;
  if (stage === "rain" && weatherSample === "clear") {
    for (let next = Math.ceil(current); next <= current + weatherPeriod; next++) {
      const slot = Math.floor(next / strikeWindow);
      if (weatherAt(next, x, z).rain >= .57 && !nearestStrike(slot, x, z)) { time = next; break; }
    }
  } else if (stage === "lightning" && weatherSample === "rain") {
    const firstSlot = Math.floor(current / strikeWindow) + 1;
    for (let slot = firstSlot; slot < firstSlot + 80; slot++) {
      const event = nearestStrike(slot, x, z);
      if (!event) continue;
      // The authored billboard center is 154 m high. Require its center to
      // land inside the active camera, including its asymmetric cockpit view.
      const projected = new THREE.Vector3(event.x, 154, event.z).project(camera);
      if (Math.abs(projected.x) >= .9 || Math.abs(projected.y) >= .9 ||
          projected.z <= -1 || projected.z >= 1) continue;
      // Presentation interpolates up to 90 ms behind a snapshot. Sampling
      // 180–380 ms into the actual 700 ms pulse keeps it active across frames.
      time = event.time + .18;
      strike = { slot, time: event.time, x: event.x, z: event.z, projected: projected.toArray() };
      break;
    }
  }
  if (time === undefined) throw Error(`No forward ${stage} weather sample from ${weatherSample} at ${current}`);
  // A clock seek with back-to-back poses would leave interpolation waiting
  // for the previous timeline. Its existing stale-gap path accepts the new
  // time on the next measured packet. Keep the stationary pose through the
  // gap, and open the detailed weather window only when that packet is due.
  const previousPacketAt = weatherPacketAt;
  const waitMs = 275 - (performance.now() - previousPacketAt);
  seekingWeather = true;
  try {
    if (waitMs > 0) await new Promise<void>(resolve => setTimeout(resolve, Math.ceil(waitMs)));
  } finally { seekingWeather = false; }
  weatherSample = stage; sampleStart = time; samplePackets = 0;
  mark(phase);
  snapshot();
  const packetGapMs = weatherPacketAt - previousPacketAt;
  if (packetGapMs <= 250) throw Error("Weather seek did not reach the pose interpolation gap");
  return { stage, simulationTime: sampleTime(), camera: camera.position.toArray(),
    forecastRain: weatherAt(time, x, z).rain, packetGapMs, strike };
}
// Read the same four SVG needles the driver sees. DOM and CSS are sampled
// separately from the WebGL scene and Chromium's presentation timestamp.
function originalHudState() {
  const section = document.querySelector(".instrument-hud .driving-dashboard");
  const bounds = section?.getBoundingClientRect();
  const needles = Array.from(section?.querySelectorAll<SVGGElement>(".gauge-needle") ?? [], needle => {
    let opacity = 1;
    for (let node: Element | null = needle; node; node = node.parentElement)
      opacity *= Number(getComputedStyle(node).opacity);
    return { meter: needle.closest('[role="meter"]')?.getAttribute("aria-label"), opacity,
      visible: needle.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
      angle: needle.style.transform };
  });
  return { selection: useCockpitView.getState().gaugeDisplay, enabled: prefs.getState().hudGroups.gauges,
    inViewport: Boolean(bounds && bounds.width && bounds.height && bounds.right > 0 && bounds.left < innerWidth &&
      bounds.bottom > 0 && bounds.top < innerHeight), needles };
}
type RespawnRender = { render: number; marker: string; scene: string; camera: string; position: number[];
  body?: number[]; tick: number; respawns?: number; mode: string; covered: boolean; canDrive: boolean;
  ready: boolean; hud: ReturnType<typeof originalHudState>; centerTargets: string[]; faceDraws: number; finished: boolean;
  readiness: { connected: boolean; pageVisible: boolean; loading: boolean; overlayOpen: boolean;
    cockpitActive: boolean; cockpitInstruments: boolean; defeatedBanner: boolean };
  sceneAt: number; loop: RespawnLoop | null };
type WreckRender = { render: number; marker: string; scene: string; camera: string; distance: number };
let drawingWreck: WreckRender | null = null, lastCompletedWreck: WreckRender | null = null;
function respawnObservation(at: number) {
  const state = network.getState(), me = state.getMe();
  return { at, tick: state.tick, player: me?.id, respawns: me?.health?.stats?.respawns,
    defeated: me?.health?.defeated, mode: game.getState().camera };
}
type RespawnLoop = { index: number; at: number; scene: string; renders: number[]; returned: boolean };
type RespawnProbe = { receiptAt: number | null; tick: number | null; player: string; frames: RespawnRender[];
  firstLoop: RespawnLoop | null; dispatchReturn: ReturnType<typeof respawnObservation> | null;
  cameraChanges: ReturnType<typeof respawnObservation>[] };
let respawnProbe: RespawnProbe | null = null;
let respawnRender: RespawnRender | null = null;
let respawnLoop: RespawnLoop | null = null;
let warmCenter: { target: string; render: number; scene: string } | null = null;
const originalRender = THREE.Scene.prototype.onBeforeRender;
const originalAfterRender = THREE.Scene.prototype.onAfterRender;
THREE.Scene.prototype.onAfterRender = function (...args) {
  originalAfterRender.apply(this, args);
  const [renderer, scene, camera] = args;
  if (originalHudRespawn && scene === latest?.scene && camera.name === "driver-rear-exterior-camera") {
    const target = renderer.getRenderTarget()?.texture.uuid;
    if (target) {
      warmCenter = { target, render: renderCount, scene: scene.uuid };
      respawnRender?.centerTargets.push(target);
    }
  }
  // Optional software-renderer pacing: finish each actual GPU frame instead of
  // accumulating a long command queue ahead of a screenshot. No game time,
  // camera, asset, scene or weather behavior is replaced by this audit option.
  if (options.has("sync_gpu") && renderer.getRenderTarget() === null && scene === latest?.scene) {
    const at = cadence ? performance.now() : 0;
    renderer.getContext().finish();
    cadence?.finish(at, performance.now());
  }
  if (deathAudit && renderer.getRenderTarget() === null && scene === latest?.scene) {
    const sample = renderSamples.at(-1);
    if (sample?.render === renderCount) sample.finishedAt = performance.now();
    cadence?.sceneEnd();
    touchProbe?.finish(renderCount);
    if (drawingWreck?.render === renderCount) {
      performance.mark(drawingWreck.marker + ":return");
      lastCompletedWreck = drawingWreck;
      drawingWreck = null;
    }
    if (respawnRender?.render === renderCount) {
      respawnRender.finished = true;
      respawnRender = null;
    }
    if (renderWaiters.size) for (const waiter of renderWaiters) {
      if (renderCount < waiter.target) continue;
      renderWaiters.delete(waiter);
      clearTimeout(waiter.timeout);
      waiter.resolve({ render: renderCount, at: performance.now() });
    }
  }
};
THREE.Scene.prototype.onBeforeRender = function (...args) {
  const [renderer, scene, camera] = args;
  const main = renderer.getRenderTarget() === null && Boolean(scene.getObjectByName("occupied-gameplay-drivers"));
  if (main) {
    latest = { scene: scene as THREE.Scene, camera, renderer };
    frameLimit?.bind(renderer, latest.scene);
    renderCount++;
    cadence?.scene(renderCount);
    const covered = Boolean(document.querySelector("[data-world-cover]"));
    touchProbe?.frame(covered, camera);
    if (originalHudRespawn && !respawnProbe && entity.health.defeated && game.getState().camera === "DEFAULT" &&
        network.getState().connected && document.visibilityState === "visible" && !covered &&
        !ui.getState().isModeLoading && !ui.getState().overlay) {
      const marker = "orbit:pre-respawn-wreck:frame:" + renderCount;
      performance.mark(marker);
      drawingWreck = { render: renderCount, marker, scene: scene.uuid, camera: camera.uuid,
        distance: Math.hypot(camera.position.x - entity.position[0], camera.position.z - entity.position[2]) };
    }
    if (respawnProbe) {
      const marker = "orbit:confirmed-respawn:frame:" + renderCount;
      const sceneAt = performance.mark(marker).startTime;
      respawnLoop?.renders.push(renderCount);
      const state = network.getState(), me = state.getMe();
      const cockpit = useDriverCockpit.getState(), screen = ui.getState();
      const readiness = { connected: state.connected, pageVisible: document.visibilityState === "visible",
        loading: screen.isModeLoading, overlayOpen: Boolean(screen.overlay), cockpitActive: cockpit.active,
        cockpitInstruments: cockpit.instruments, defeatedBanner: Boolean(document.querySelector(".vehicle-defeated-banner")) };
      respawnRender = { render: renderCount, marker, scene: scene.uuid, camera: camera.uuid, sceneAt, loop: respawnLoop,
        position: camera.position.toArray(), body: me?.position, tick: state.tick, respawns: me?.health?.stats?.respawns,
        mode: game.getState().camera, covered, canDrive: canDrive() && !me?.health?.defeated,
        readiness, ready: readiness.connected && readiness.pageVisible && !readiness.loading && !readiness.overlayOpen &&
          readiness.cockpitActive && readiness.cockpitInstruments && !readiness.defeatedBanner,
        hud: originalHudState(), centerTargets: [], faceDraws: 0, finished: false };
      respawnProbe.frames.push(respawnRender);
    }
    const currentFrame = { render: renderCount, screen: ui.getState().screen,
      covered, mode: game.getState().camera, camera: camera.position.toArray(), body: [...entity.position],
      eye: readDriverEye(entity.id, "brz"), fullModel: useDriverCockpit.getState().instruments };
    if (deathAudit) boundedPush(renderSamples, { at: performance.now(), phase: probePhase, render: renderCount,
      scene: scene.uuid, cameraId: camera.uuid, roster: scene.getObjectByName("network-vehicle-roster")?.uuid,
      drivers: scene.getObjectByName("occupied-gameplay-drivers")?.uuid,
      avatar: scene.getObjectByName(`hub-avatar-${entity.id}`)?.uuid,
      windshield: scene.getObjectByName("driver-windshield")?.uuid,
      mode: currentFrame.mode, camera: currentFrame.camera, body: currentFrame.body,
      tick: network.getState().tick, connected: network.getState().connected,
      defeated: entity.health.defeated, covered, loading: ui.getState().isModeLoading,
      overlay: ui.getState().overlay });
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
if (originalHudRespawn) {
  useCockpitView.setState({ integrated: true, gaugeDisplay: "on-screen" });
  prefs.getState().setHudGroup("gauges", true);
}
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
function readAuditState() {
    const scene = latest?.scene, camera = latest?.camera, me = network.getState().getMe();
    const avatar = scene?.getObjectByName(`hub-avatar-${entity.id}`);
    const windshield = scene?.getObjectsByProperty("name", "driver-windshield") as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] ?? [];
    const rain = scene?.getObjectByName("world-rain") as THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial> | undefined;
    const bolt = weatherFirstUseReplay ? scene?.getObjectByName("storm-lightning") as
      THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | undefined : undefined;
    return { frames: [...frames], reveals: [...reveals], caughtErrors: [...caughtErrors], events: [...events], renders: renderCount, cameraMode: game.getState().camera,
      camera: camera?.position.toArray(), body: me?.position, eye: readDriverEye(entity.id, "brz"),
      cameraDraft: useCameraAdjustmentStore.getState().session,
      savedCamera: useVehicleEditorStore.getState().cameras.brz ?? null,
      projection: camera instanceof THREE.PerspectiveCamera ? { fov: camera.fov, aspect: camera.aspect, view: camera.view } : null,
      health: me?.health, canDrive: canDrive(), input: input.getState().input,
      connected: network.getState().connected, socketState: socket.readyState, tick: network.getState().tick,
      identities: deathAudit ? { scene: scene?.uuid, camera: camera?.uuid,
        roster: scene?.getObjectByName("network-vehicle-roster")?.uuid,
        drivers: scene?.getObjectByName("occupied-gameplay-drivers")?.uuid, avatar: avatar?.uuid } : undefined,
      layoutInstances: deathAudit ? (() => {
        const instances: { id: string; count: number; geometry: string; matrixVersion: number }[] = [];
        scene?.getObjectByName("authored-world")?.traverse(object => {
          const mesh = object as THREE.InstancedMesh;
          if (mesh.isInstancedMesh) instances.push({ id: mesh.uuid, count: mesh.count,
            geometry: mesh.geometry.uuid, matrixVersion: mesh.instanceMatrix.version });
        });
        return instances;
      })() : undefined,
      assetHealth: deathAudit ? network.getState().snapshot?.asset_health : undefined,
      cameraActionDisabled: document.querySelector<HTMLButtonElement>(".driving-camera-action")?.disabled,
      recovery: document.querySelector(".vehicle-defeated-banner")?.textContent ?? null,
      recoveryLabel: document.querySelector(".vehicle-defeated-banner [role=timer]")?.getAttribute("aria-label") ?? null,
      look: camera?.getWorldDirection(new THREE.Vector3()).toArray(),
      cameraDistance: camera && me ? camera.position.distanceTo(new THREE.Vector3().fromArray(me.position)) : null,
      screen: ui.getState().screen, overlay: ui.getState().overlay, loading: ui.getState().isModeLoading,
      map: world.getState().map?.map_id, authoredObjects: world.getState().map?.authored_layout?.objects.length,
      cockpit: useDriverCockpit.getState(), avatar: avatar && { visible: avatar.visible, children: avatar.children.length,
        position: avatar.getWorldPosition(new THREE.Vector3()).toArray() },
      windshieldCount: windshield.length, mirror: Boolean(scene?.getObjectByName("driver-rear-view-mirror")),
      eyeMarker: Boolean(scene?.getObjectByName("driver-eye-marker")),
      windshieldWater: windshield[0]?.material.uniforms.water.value,
      weather: { rain: rain?.material.uniforms.rain.value ?? 0, visible: rain?.visible ?? false },
      weatherReplay: weatherFirstUseReplay ? { stage: weatherSample, simulationTime: sampleTime(),
        boltVisible: bolt?.visible ?? false, boltLevel: bolt?.material.uniforms.level.value ?? 0 } : undefined,
      wheels: wheelHubs.length, legacyWheels: document.querySelectorAll(".wheel-hud").length,
      fatal: document.body.textContent?.includes("Staging could not load"),
      exit: document.querySelector(".driving-exit-action")?.textContent,
      renderer: latest && { memory: latest.renderer.info.memory, calls: latest.renderer.info.render.calls,
        triangles: latest.renderer.info.render.triangles, lines: latest.renderer.info.render.lines,
        programs: latest.renderer.info.programs?.length,
        pixelRatio: latest.renderer.getPixelRatio(), synchronousGpu: options.has("sync_gpu") } };
}
Object.assign(window, { audit: {
  state: cadence?.timed("state", readAuditState) ?? readAuditState,
  gameplayWebGLContext: () => latest?.renderer.getContext() ?? null,
  originalHudState,
  async captureOriginalHudRespawn() {
    const face = latest?.scene.getObjectByName("driver-rear-view-mirror");
    if (!originalHudRespawn || !face || !latest || respawnProbe) throw Error("Expected one mounted BRZ for the respawn audit");
    const warm = warmCenter, before = renderCount, previousWreck = lastCompletedWreck;
    const after = face.onAfterRender;
    face.onAfterRender = function (...args) {
      if (respawnRender && args[0].getRenderTarget() === null && args[2] === latest?.camera) respawnRender.faceDraws++;
      return after.apply(this, args);
    };
    const capture: RespawnProbe = { receiptAt: null, tick: null, player: entity.id, frames: [],
      firstLoop: null, dispatchReturn: null, cameraChanges: [] };
    let loopCount = 0;
    // Global R3F before/after effects bracket the per-root subscribers and automatic renders.
    // Use callback execution time, not the earlier browser-supplied rAF timestamp.
    const stopLoop = addEffect(() => {
      if (capture.receiptAt === null || !latest) return;
      respawnLoop = { index: ++loopCount, at: performance.now(), scene: latest.scene.uuid, renders: [], returned: false };
      capture.firstLoop ??= respawnLoop;
    });
    const stopLoopEnd = addAfterEffect(() => {
      if (respawnLoop) respawnLoop.returned = true;
      respawnLoop = null;
    });
    const stopCamera = game.subscribe((next, previous) => {
      if (capture.receiptAt !== null && previous.camera === "DEFAULT" && next.camera === "FIRST_PERSON")
        capture.cameraChanges.push(respawnObservation(performance.mark("orbit:confirmed-respawn:camera-store").startTime));
    });
    respawnProbe = capture;
    try {
      this.respawn();
      await this.waitForRenders(8);
      return { ...capture, before, warm, previousWreck };
    } finally {
      stopCamera(); stopLoop(); stopLoopEnd(); respawnLoop = null;
      respawnProbe = null;
      respawnRender = null;
      face.onAfterRender = after;
    }
  },
  renderCount: () => renderCount,
  touchRoads() {
    if (!touchProbe || !latest) throw Error("Road context requires a mounted touch replay");
    let visual = 0, fallback = 0;
    latest.scene.traverseVisible(object => {
      if (!(object as THREE.Mesh).isMesh) return;
      if (object.name.startsWith("road-visual-")) visual++;
      else if (object.name.startsWith("road-fallback-") || object.name.startsWith("road-collision-")) fallback++;
    });
    return { world: network.getState().room_id, map: world.getState().map?.map_id,
      scene: latest.scene.uuid, render: renderCount, visual, fallback };
  },
  waitForRenders(count: number) {
    if ((!cadence && !touchProbe) || !Number.isSafeInteger(count) || count < 1) throw Error("Expected a positive cadence render count");
    return new Promise<{ render: number; at: number }>((resolve, reject) => {
      const target = renderCount + count;
      const checkMs = 120_000, deadline = performance.now() + 3 * checkMs;
      let lastCheckedRender = renderCount;
      // Wait for real scene completions. Only the watchdog wakes on a timer.
      function checkProgress() {
        const remaining = deadline - performance.now();
        if (renderCount === lastCheckedRender || remaining <= 0) {
          renderWaiters.delete(waiter);
          const reason = remaining <= 0 ? "six-minute deadline" : "no render progress for two minutes";
          reject(Error(`Timed out waiting for cadence render ${target} (observed ${renderCount}, ${reason})`));
          return;
        }
        lastCheckedRender = renderCount;
        waiter.timeout = window.setTimeout(checkProgress, Math.min(checkMs, remaining));
      }
      const waiter = { target, resolve, reject, timeout: window.setTimeout(checkProgress, checkMs) };
      renderWaiters.add(waiter);
    });
  },
  view(value: "FIRST_PERSON" | "DEFAULT" | "GALLERY") { game.setState({ camera: value }); },
  mark,
  diagnostics() {
    if (!deathAudit) return null;
    return { marks: probeMarks, frames: renderSamples, heartbeats, longTasks, instanceWrites, cadence: cadence?.snapshot(),
      resources: performance.getEntriesByType("resource").map(value => {
        const entry = value as PerformanceResourceTiming;
        return { path: new URL(entry.name, location.href).pathname, phase: phaseAt(entry.startTime),
          at: entry.startTime, duration: entry.duration, initiator: entry.initiatorType,
          transferred: entry.transferSize, decoded: entry.decodedBodySize };
      }) };
  },
  drift(value: number) { if (deathAudit) drift = Math.max(-2, Math.min(2, Number.isFinite(value) ? value : 0)); },
  cadenceWreckPose() {
    if ((!cadence && !touchProbe) || !wreckPose || entity.health.defeated || drift !== 0)
      throw Error("Replaying the measured wreck pose requires a recovered stationary driver");
    entity = { ...entity, position: [...wreckPose.position], rotation: [...wreckPose.rotation], speed: 0 };
    snapshot();
  },
  disconnect() { socket.close(); },
  openCamera() { ui.getState().openCockpit("camera"); },
  weatherFirstUse,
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
  fullSpeed() {
    input.getState().setInput({ throttle: 1, steer: .65 });
    entity = { ...entity, speed: 62, rpm: 7400, gear: 6 }; snapshot();
  },
  // Replay the server's public defeat contract. This exercises the complete
  // production scene/UI lifecycle; it does not replace an actual Rapier impact
  // test or claim to reproduce a particular user's hardware crash.
  impact(destroyRail = false) {
    if (deathAudit && destroyRail) assetHealth = { ...assetHealth, "harbor-38": 0 };
    entity = { ...entity, position: [-54, .43, -247], speed: 2, rpm: 0, condition: 0,
      vehicle_mask: entity.vehicle_mask & ~(VehicleFlags.ENGINE_ON | VehicleFlags.BOOST), player_mask: 0,
      health: { ...entity.health, hp: 0, defeated: true, disabled_reason: "combat",
        respawn_remaining_s: 12, damage_seq: entity.health.damage_seq + 1,
        last_damage: entity.health.hp, last_damage_kind: "impact", deaths: entity.health.deaths + 1 } };
    if (cadence || touchProbe) wreckPose = { position: [...entity.position], rotation: [...entity.rotation] };
    snapshot();
  },
  recovery(seconds: number) {
    entity = { ...entity, health: { ...entity.health, respawn_remaining_s: Math.max(0, seconds) } }; snapshot();
  },
  respawn() {
    drift = 0;
    entity = { ...entity, position: [-57.2, .43, -270], rotation: [0, 0, 0, 1], speed: 0,
      rpm: 900, gear: 1, fuel: 50, condition: 1, boost_fraction: 1, ultimate_fraction: 0,
      vehicle_mask: 97, player_mask: 0, cockpit_mask: 192, cabin_mask: 4100,
      health: { ...entity.health, hp: entity.health.max_hp, defeated: false,
        respawn_remaining_s: 0, disabled_reason: "", spawn_protection_s: 2,
        last_attacker: null, last_damage: 0, last_damage_kind: "",
        stats: { ...entity.health.stats, respawns: entity.health.stats.respawns + 1 } } };
    snapshot();
  },
  reconnect() { socket.close(); login(); },
  remount() { disconnectRustServer(); ui.setState({ screen: "welcome" }); game.setState({ camera: "GALLERY" });
    setTimeout(login, 250); },
  dispose() {
    for (const waiter of renderWaiters) {
      clearTimeout(waiter.timeout);
      waiter.reject(Error("Frame cadence audit disposed"));
    }
    renderWaiters.clear();
    stopBefore?.(); stopAfter?.(); cadence?.dispose(); touchProbe?.dispose(); frameLimit?.dispose();
    clearInterval(timer); cancelAnimationFrame(heartbeat); longTaskObserver?.disconnect(); disconnectRustServer(); root.unmount(); THREE.Scene.prototype.onBeforeRender = originalRender;
    THREE.Scene.prototype.onAfterRender = originalAfterRender;
    if (deathAudit) { THREE.InstancedMesh.prototype.setMatrixAt = originalSetMatrix; THREE.InstancedMesh.prototype.setColorAt = originalSetColor; }
    AssetBoundary.prototype.componentDidCatch = originalCatch; },
}, ready: true });
