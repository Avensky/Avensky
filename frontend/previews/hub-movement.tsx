import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { Canvas, useFrame } from "@react-three/fiber";
import { HubAvatar } from "../src/game/hub/HubAvatars";
import { HubCamera } from "../src/game/hub/HubCamera";
import { HubHud } from "../src/game/hub/HubHud";
import { HubFeedback } from "../src/game/hub/HubFeedback";
import { Keyboard } from "../src/controls/Keyboard";
import { GameController } from "../src/controls/GameController";
import { canDrive } from "../src/controls/inputRouting";
import { resetHubControls, sendHubMotion } from "../src/game/hub/hubControls";
import { useHubStore, type HubActor } from "../src/game/hub/hubStore";
import { useNetworkStore } from "../src/store/session/networkStore";
import { useUIStore } from "../src/store/menus/uiStore";
import { useGameStore } from "../src/store/presentation/gameStore";
import { usePreferencesStore } from "../src/store/preferences/preferencesStore";
import { useWorldStore } from "../src/store/world/worldStore";
import { TacticalLifecycle, TacticalWheel } from "../src/ui/Tactical/TacticalWheel";
import { MissionsMenu } from "../src/game/menus/MissionsMenu";
import { SettingsMenu } from "../src/game/menus/SettingsMenu";
import { ThemeController } from "../src/theme/ThemeController";
import "../src/index.css";
import "../src/components/menus/menus.css";

// Visual/input fixture only: actual UI and camera, a small in-memory motion
// authority, and installed hero assets. No network, admission or saved progress.
const player = "movement-preview", world = 4;
const looks = { Vesper: { id: "mara-vega", outfit: "shop-crew" }, Rook: { id: "jules-okafor", outfit: "race-crew" } } as const;
let command = { x: 0, z: 0, yaw: 0, run: false, jump: 0 }, vertical = 0, jump = 0;
const connection = { send(value: string) { command = JSON.parse(value); } } as WebSocket;
const fixturePad = { connected: false, index: 7, id: "movement-fixture", mapping: "standard", timestamp: 0,
  axes: [0, 0, 0, 0], buttons: Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 })) };
const physicalPads = navigator.getGamepads?.bind(navigator);
navigator.getGamepads = () => fixturePad.connected ? [fixturePad as unknown as Gamepad] : physicalPads?.() ?? [];
function reset(nearWall = false) {
  resetHubControls(); command = { x: 0, z: 0, yaw: 0, run: false, jump: 0 }; vertical = jump = 0;
  const actor: HubActor = { id: player, feet: [0, 0, nearWall ? -4.2 : 0], yaw: 0, speed: 0, grounded: true };
  useHubStore.setState({ world, actors: { [player]: actor }, selected: null, nearby: null, pending: null });
  useUIStore.setState({ screen: "sandbox", overlay: null, isModeLoading: false });
}
useNetworkStore.setState({ connected: true, playerId: player, room_id: world, snapshot: {
  tick: 0, received_at_ms: performance.now(), entities: [{ id: player, kind: "vehicle", room_id: world, vehicle_id: "brz",
    position: [3, .6, 3], rotation: [0, 0, 0, 1], speed: 0, rpm: 0, gear: 1, vehicle_mask: 0, player_mask: 0 }],
} });
useGameStore.setState({ editor: false, screen: "sandbox", selectedVehicle: "brz" });
useWorldStore.setState({ map: {
  schema_version: 1, map_id: "movement_preview", map_revision: "fixture-v1",
  coordinate_system: { units: "meters", up_axis: "Y", forward_axis: "-Z" },
  cell: [35, 35], surface: { road_y: 0 }, layout: { kind: "fixed_grid", origin: [0, 0], size: [1, 1] },
  visuals: [], chunks: [],
} });
useHubStore.setState({ characters: { [player]: looks.Vesper } });
reset();

function MotionAuthority() {
  useFrame((_, delta) => {
    const dt = Math.min(.05, delta);
    const now = performance.now(), network = useNetworkStore.getState();
    if (network.connected && network.snapshot && now - (network.snapshot.received_at_ms ?? 0) >= 100) {
      useNetworkStore.setState({ snapshot: { ...network.snapshot, tick: network.snapshot.tick + 1, received_at_ms: now } });
    }
    if (!sendHubMotion(connection, now, !canDrive())) command = { ...command, x: 0, z: 0, run: false };
    const actor = useHubStore.getState().actors[player];
    if (!actor) return;
    if (command.jump !== jump) {
      jump = command.jump;
      if (actor.grounded) vertical = 5.15;
    }
    vertical -= dt * 14.5;
    const pace = command.run ? 5.15 : 2.45;
    const x = Math.max(-5, Math.min(5, actor.feet[0] + command.x * pace * dt));
    const z = Math.max(-5, Math.min(12, actor.feet[2] + command.z * pace * dt));
    const y = Math.max(0, actor.feet[1] + vertical * dt);
    if (!y) vertical = 0;
    useHubStore.setState({ actors: { [player]: { ...actor, feet: [x, y, z], yaw: command.yaw,
      speed: Math.hypot(x - actor.feet[0], z - actor.feet[2]) / Math.max(.001, dt), grounded: y === 0 } } });
  }, -2);
  return null;
}

export function Preview() {
  const [device, setDevice] = useState(usePreferencesStore.getState().inputDevice);
  const overlay = useUIStore(state => state.overlay);
  return <main style={{ width: "100vw", height: "100dvh", position: "relative", overflow: "hidden", background: "#15272d", font: "14px system-ui", color: "#edf3f4" }}>
    <ThemeController /><Keyboard /><GameController /><TacticalLifecycle /><HubFeedback />
    <Canvas shadows dpr={[1, 1.5]} camera={{ fov: 50, near: .05, far: 100 }}
      onCreated={({ scene, camera, gl }) => Object.assign(window, { hubMovementQA: { scene, camera, gl, reset, pad: fixturePad,
        hub: useHubStore, ui: useUIStore, network: useNetworkStore, command: () => command } })}>
      <color attach="background" args={["#15272d"]} />
      <hemisphereLight args={["#e6f0ff", "#82958d", 2]} />
      <directionalLight position={[4, 8, 6]} intensity={3} castShadow />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[35, 35]} /><meshStandardMaterial color="#435452" roughness={1} /></mesh>
      <gridHelper args={[30, 60, "#a8b9ab", "#677c75"]} position={[0, .003, 0]} />
      <mesh position={[0, 1.8, -5.5]}><boxGeometry args={[12, 3.6, .3]} /><meshStandardMaterial color="#617d80" /></mesh>
      <mesh position={[-5.5, 1.4, 2]}><boxGeometry args={[.3, 2.8, 15]} /><meshStandardMaterial color="#8c6a50" /></mesh>
      <mesh position={[5.5, 1.4, 2]}><boxGeometry args={[.3, 2.8, 15]} /><meshStandardMaterial color="#8c6a50" /></mesh>
      <mesh position={[3, .65, 3]}><boxGeometry args={[1.8, 1.2, 4.1]} /><meshStandardMaterial color="#658dc0" /></mesh>
      <MotionAuthority /><HubAvatar id={player} /><HubCamera player={player} />
    </Canvas>
    {overlay === null && <HubHud walking drivingVehicle={false} />}
    <details className="movement-preview-tools">
      <summary>Movement fixture</summary>
      <p>Actual hero, camera and controls. Local motion simulation; no server or saved progress.</p>
      <div><button onClick={() => reset()}>Reset position</button><button onClick={() => reset(true)}>Near wall</button>
        <button onClick={() => useUIStore.getState().openPause()}>Pause</button></div>
      <label>Hints <select value={device} onChange={event => {
        const value = event.target.value as typeof device; setDevice(value); usePreferencesStore.getState().update({ inputDevice: value });
      }}>{["browser", "keyboard", "controller", "touch"].map(value => <option key={value}>{value}</option>)}</select></label>
      <label>Hero <select onChange={event => useHubStore.setState({ characters: { [player]: looks[event.target.value as keyof typeof looks] } })}>
        <option>Vesper</option><option>Rook</option></select></label>
    </details>
    {overlay === "tactical" && <TacticalWheel />}
    {overlay === "missions" && <MissionsMenu />}
    {overlay === "settings" && <SettingsMenu />}
    {overlay === "pause" && <div className="movement-preview-pause" role="dialog" aria-modal="true" aria-label="Paused fixture">
      <h2>Paused</h2><p>Release the stick before resuming.</p><button onClick={() => useUIStore.setState({ overlay: null })}>Resume</button>
    </div>}
    <style>{`.movement-preview-tools{position:absolute;z-index:25;top:8px;left:8px;max-width:310px;background:#142624ed;border:1px solid #92c9be;border-radius:6px;font-size:12px}.movement-preview-tools summary{cursor:pointer;padding:12px;min-height:20px}.movement-preview-tools p,.movement-preview-tools label,.movement-preview-tools>div{margin:8px 12px}.movement-preview-tools label{display:flex;align-items:center;gap:8px}.movement-preview-tools button,.movement-preview-tools select,.movement-preview-pause button{min-height:44px;background:#263b41;color:#fff;border:1px solid #759089;border-radius:4px;padding:6px 10px}.movement-preview-tools>div{display:flex;flex-wrap:wrap;gap:6px}.movement-preview-pause{position:absolute;z-index:40;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#102322ee}.movement-preview-tools[open]{max-height:70vh;overflow:auto}`}</style>
  </main>;
}
createRoot(document.getElementById("root")!).render(<StrictMode><Preview /></StrictMode>);
