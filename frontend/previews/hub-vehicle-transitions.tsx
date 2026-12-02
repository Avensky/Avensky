import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { HubAvatars } from "../src/game/hub/HubAvatars";
import { HubCamera } from "../src/game/hub/HubCamera";
import { useHubStore, type HubActor } from "../src/game/hub/hubStore";
import { useHubTransitionStore, type HubVehicleTransition } from "../src/game/hub/hubTransitionStore";
import { readHubVehicleRig } from "../src/game/hub/hubVehicleRig";
import { VehicleRoster } from "../src/vehicles/VehicleRoster";
import { useNetworkStore } from "../src/store/session/networkStore";
import { useUIStore } from "../src/store/menus/uiStore";
import { useWorldStore } from "../src/store/world/worldStore";
import { useRenderSettingsStore } from "../src/store/presentation/renderSettingsStore";

// Presentation fixture: production actor, door rig and vehicle components.
// The local timeline below does not simulate network admission or collision.
const actorId = "transition-preview", world = 4;
const fixture = { model: "brz" as "brz" | "camaro", kind: "exit" as "exit" | "enter", side: 1 as 1 | -1,
  observer: false, follow: false, seconds: 0, playing: false, sequence: 0, hero: "mara-vega" };
let transition: HubVehicleTransition;
function reset() {
  fixture.seconds = 0; fixture.playing = false;
  const half = fixture.model === "brz" ? .89 : 1.05;
  transition = { id: ++fixture.sequence, kind: fixture.kind, vehicle: fixture.model, side: fixture.side,
    start_tick: 0, duration_ticks: fixture.kind === "exit" ? 348 : 342,
    position: [0, 0, 0], rotation: [0, 0, 0, 1], stance: [fixture.side * (half + .55), .025, -.65], yaw: -fixture.side * .59 };
  const actor: HubActor = { id: actorId, feet: [...transition.stance], yaw: transition.yaw, speed: 0, grounded: true, transition };
  if (fixture.kind === "enter") { actor.feet[2] -= .55; actor.yaw = 0; }
  useHubStore.setState({ world, tick: 0, actors: { [actorId]: actor },
    characters: { [actorId]: { id: fixture.hero, outfit: fixture.hero === "mara-vega" ? "shop-crew" : "race-crew" } } });
  useHubTransitionStore.setState({ world, tick: 0, receivedAt: performance.now(), transitions: { [actorId]: transition }, preparing: null, awaiting: null });
  useNetworkStore.setState({ connected: true, playerId: fixture.observer ? "observer" : actorId, room_id: world, snapshot: {
    tick: 0, received_at_ms: performance.now(), entities: [{ id: actorId, kind: "vehicle", room_id: world, vehicle_id: fixture.model,
      position: [0, 0, 0], rotation: [0, 0, 0, 1], speed: 0, rpm: 0, gear: 1, vehicle_mask: 0, player_mask: 0,
      collider: { chassis_half_extents: [half, .35, 2.12], chassis_offset: [0, 0, 0], wheel_radius: .34, wheel_count: 4, nominal_wheel_center_y: .34 },
    }],
  } });
}
function sample(seconds: number) { fixture.playing = false; fixture.seconds = Math.max(0, Math.min(transition.duration_ticks / 60, seconds)); }
function complete(cancelled = false) {
  fixture.playing = false;
  useHubTransitionStore.setState({ transitions: {} });
  const actor = useHubStore.getState().actors[actorId];
  useHubStore.setState({ actors: !cancelled && fixture.kind === "enter" ? {} : actor ? { [actorId]: { ...actor, transition: undefined } } : {} });
}
useUIStore.setState({ screen: "sandbox", overlay: null, isModeLoading: false });
useWorldStore.setState({ mode: "glb" });
useRenderSettingsStore.setState({ vehicleLights: false });
reset();
function Timeline() {
  useFrame((_, delta) => {
    if (!useHubTransitionStore.getState().transitions[actorId]) return;
    if (fixture.playing) fixture.seconds = Math.min(transition.duration_ticks / 60, fixture.seconds + Math.min(.1, delta));
    useHubTransitionStore.setState({ tick: fixture.seconds * 60, receivedAt: performance.now() });
  }, -3);
  return null;
}
function Preview() {
  const [view, setView] = useState({ ...fixture });
  const change = (fn: () => void) => { fn(); setView({ ...fixture }); };
  useEffect(() => { const timer = setInterval(() => setView({ ...fixture }), 100); return () => clearInterval(timer); }, []);
  const duration = view.kind === "exit" ? 5.8 : 5.7;
  return <main style={{ width: "100vw", height: "100dvh", background: "#1b2e36", color: "#fff", font: "14px system-ui" }}>
    <Canvas shadows dpr={[1, 1.5]} camera={{ position: [5.2, 3.1, 5.2], fov: 43, near: .05, far: 70 }}
      onCreated={({ scene, camera, gl }) => Object.assign(window, { hubTransitionQA: {
        scene, camera, gl, fixture, sample: (seconds: number) => change(() => sample(seconds)), reset: () => change(reset),
        complete: (cancelled = false) => change(() => complete(cancelled)), rig: () => readHubVehicleRig(actorId),
        cameraStatus: () => ({ followMounted: Boolean(scene.getObjectByName("hub-selected-vehicle")), position: camera.position.toArray() }),
        hub: useHubStore, transitions: useHubTransitionStore,
        configure(values: Partial<typeof fixture>) { Object.assign(fixture, values); reset(); setView({ ...fixture }); },
      } })}>
      <color attach="background" args={["#1b2e36"]} />
      <hemisphereLight args={["#eff5ff", "#7b8d86", 2.4]} /><directionalLight position={[3, 8, 5]} intensity={3.2} castShadow />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[35, 35]} /><meshStandardMaterial color="#586464" roughness={.9} /></mesh>
      <gridHelper args={[20, 40, "#8faaa1", "#718583"]} position={[0, .002, 0]} />
      <Timeline /><VehicleRoster /><HubAvatars />
      {view.follow ? <HubCamera player={actorId} /> : <OrbitControls target={[0, .8, 0]} />}
    </Canvas>
    <section className="transition-preview-tools" aria-label="Transition preview controls" data-camera-mode={view.follow ? "follow" : "orbit"}>
      <h1>Vehicle handoff</h1><p>Actual hero + real door meshes. Local presentation fixture.</p>
      <div><select aria-label="Vehicle" value={view.model} onChange={event => change(() => { fixture.model = event.target.value as typeof fixture.model; reset(); })}><option value="brz">BRZ</option><option value="camaro">Camaro</option></select>
        <select aria-label="Hero" value={view.hero} onChange={event => change(() => { fixture.hero = event.target.value; reset(); })}><option value="mara-vega">Vesper</option><option value="jules-okafor">Rook</option></select>
        <select aria-label="Action" value={view.kind} onChange={event => change(() => { fixture.kind = event.target.value as typeof fixture.kind; reset(); })}><option value="exit">Get out + close</option><option value="enter">Get in + close</option></select></div>
      <div><button onClick={() => change(() => { fixture.side = fixture.side === 1 ? -1 : 1; reset(); })}>{view.side === 1 ? "Driver side" : "Opposite side"}</button>
        <button onClick={() => change(() => { fixture.observer = !fixture.observer; reset(); })}>{view.observer ? "Observer view" : "Local player"}</button>
        <button aria-pressed={view.follow} onClick={() => change(() => { fixture.follow = !fixture.follow; })}>{view.follow ? "Follow camera" : "Orbit camera"}</button>
        <button onClick={() => change(() => { fixture.playing = !fixture.playing; })}>{view.playing ? "Pause" : "Play"}</button></div>
      <label>Timeline {view.seconds.toFixed(2)} s<input aria-label="Animation time" type="range" min="0" max={duration} step=".01" value={view.seconds} onChange={event => change(() => sample(Number(event.target.value)))} /></label>
      <div>{(view.kind === "exit" ? [["Door open", 1.5], ["Seat pivot", 2.05], ["Feet plant", 2.65], ["Stand", 3.75], ["Close", 4.65], ["Closed", 5.7]] : [["Approach", .35], ["Door open", 1.85], ["Pivot", 2.6], ["Seated", 3.7], ["Close", 4.85], ["Closed", 5.6]]).map(([name, seconds]) =>
        <button key={name} onClick={() => change(() => { reset(); sample(Number(seconds)); })}>{name}</button>)}</div>
      <div><button onClick={() => change(reset)}>Restart</button><button onClick={() => change(() => complete(false))}>Authority completes</button><button onClick={() => change(() => complete(true))}>Authority cancels</button></div>
    </section>
    <style>{`.transition-preview-tools{position:absolute;left:10px;top:10px;max-width:360px;max-height:calc(100dvh - 20px);overflow:auto;background:#14262de8;padding:12px;border:1px solid #8ca69f;border-radius:6px}.transition-preview-tools h1{font-size:18px;margin:0}.transition-preview-tools p{font-size:12px;margin:7px 0}.transition-preview-tools>div{display:flex;flex-wrap:wrap;gap:5px;margin:7px 0}.transition-preview-tools button,.transition-preview-tools select{min-height:44px;padding:5px 9px;background:#2c424b;border:1px solid #89a39a;color:#fff;border-radius:4px}.transition-preview-tools label{display:block}.transition-preview-tools input{width:100%;min-height:30px}@media(max-height:500px){.transition-preview-tools{max-width:270px;font-size:11px}.transition-preview-tools h1,.transition-preview-tools p{display:none}.transition-preview-tools button{font-size:11px}}`}</style>
  </main>;
}
createRoot(document.getElementById("root")!).render(<StrictMode><Preview /></StrictMode>);
