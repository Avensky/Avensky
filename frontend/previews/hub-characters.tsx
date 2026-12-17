import { StrictMode, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Canvas, useFrame } from "@react-three/fiber";
import type { Group } from "three";
import { OrbitControls } from "@react-three/drei";
import { HubAvatar, type HubGesture } from "../src/game/hub/HubAvatars";
import { HubNpc } from "../src/game/hub/HubNpc";
import { useHubStore, type HubActor } from "../src/game/hub/hubStore";
import { useNetworkStore } from "../src/store/session/networkStore";
import type { CharacterChoice } from "../src/game/characters/characterCatalog";
import type { DriverAppearance } from "../src/game/characters/driverAppearance";

// Offline visual fixture: these are in-memory confirmed-state examples. This
// entry point mounts no socket, admission, quest progress or full game shell.
const id = "hero-preview";
const looks: Record<string, CharacterChoice> = {
  Vesper: { id: "mara-vega", outfit: "shop-crew" },
  Rook: { id: "jules-okafor", outfit: "race-crew" },
  "Vesper dyed": { id: "mara-vega", outfit: "shop-crew", appearance: {
    hair: "natural", hair_color: "copper", skin: "original", headwear: "hat", color: "#324c70",
    item_colors: { "shop-crew:skirt": { color: "#24283c" }, "shop-crew:corset": { color: "#436f8f" } },
  } },
};
const uri: DriverAppearance = { body: "male", skin: "#bd8d72", hair: "#302522", hairStyle: "short", headwear: "none", headwearColor: "#193e39", top: "#31564e", bottom: "#27313c" };
const inez: DriverAppearance = { body: "female", skin: "#b77e5f", hair: "#282222", hairStyle: "short", headwear: "none", headwearColor: "#315b55", top: "#386c61", bottom: "#28323a" };
const actor: HubActor = { id, feet: [-2.6, 0, 0], yaw: 0, speed: 0, grounded: true };
useNetworkStore.setState({ playerId: id });
useHubStore.setState({ actors: { [id]: actor }, characters: { [id]: looks.Vesper } });

/** Move the actor's confirmed fixture frame so production locomotion can
 * measure displayed travel, then recenter this inspection stage for framing.
 */
function MovingHero({ gesture }: { gesture?: HubGesture }) {
  const stage = useRef<Group>(null);
  useFrame((_, delta) => {
    const current = useHubStore.getState().actors[id], dt = Math.min(delta, .1);
    const feet: [number, number, number] = [current.feet[0] + Math.sin(current.yaw) * current.speed * dt,
      current.feet[1], current.feet[2] + Math.cos(current.yaw) * current.speed * dt];
    useHubStore.setState({ actors: { [id]: { ...current, feet } } });
    stage.current?.position.set(actor.feet[0] - feet[0], 0, -feet[2]);
  }, -3);
  return <group ref={stage}><HubAvatar id={id} gesture={gesture} /></group>;
}

export function Preview() {
  const [choice, setChoice] = useState("Vesper");
  const [mode, setMode] = useState("Idle");
  const [gesture, setGesture] = useState<HubGesture>();
  const [reduced, setReduced] = useState(false);
  const [visible, setVisible] = useState(true);
  function movement(value: string) {
    setMode(value);
    const current = useHubStore.getState().actors[id];
    useHubStore.setState({ actors: { [id]: { ...current, speed: value === "Walk" ? 2.45 : value === "Run" ? 5.1 : 0,
      grounded: value !== "Air", feet: [current.feet[0], value === "Air" ? .65 : 0, current.feet[2]] } } });
  }
  function turn() {
    const current = useHubStore.getState().actors[id];
    useHubStore.setState({ actors: { [id]: { ...current, yaw: current.yaw + Math.PI / 2 } } });
  }
  return <main style={{ height: "100dvh", display: "flex", flexDirection: "column", background: "#101d22", color: "#edf3f4", font: "14px system-ui, sans-serif" }}>
    <header style={{ padding: "10px 16px", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
      <strong style={{ marginRight: 10 }}>Hub heroes · offline fixture</strong>
      <label>Hero <select value={choice} onChange={event => {
        setChoice(event.target.value); useHubStore.setState({ characters: { [id]: looks[event.target.value] } });
      }}>{Object.keys(looks).map(name => <option key={name}>{name}</option>)}</select></label>
      <label>Motion <select value={mode} onChange={event => movement(event.target.value)}>{["Idle", "Walk", "Run", "Air"].map(name => <option key={name}>{name}</option>)}</select></label>
      <button onClick={turn}>Turn 90°</button>
      <button onClick={() => setGesture({ kind: "talk", startedAt: performance.now() })}>Uri talks</button>
      <button onClick={() => { movement("Idle"); setGesture({ kind: "toss", startedAt: performance.now() }); }}>Toss / catch</button>
      <button onClick={() => setGesture(undefined)}>Rest</button>
      <label><input type="checkbox" checked={reduced} onChange={event => setReduced(event.target.checked)} /> Reduced motion</label>
      <button onClick={() => setVisible(value => !value)}>{visible ? "Unmount" : "Remount"} actors</button>
    </header>
    <div style={{ flex: 1, minHeight: 0 }}>
      <Canvas shadows dpr={[1, 1.5]} camera={{ position: [4.4, 3.2, 7.8], fov: 40, near: .05, far: 100 }}
        onCreated={({ scene, gl, camera }) => Object.assign(window, { hubHeroQA: { scene, gl, camera, hub: useHubStore } })}>
        <color attach="background" args={["#15272d"]} />
        <hemisphereLight args={["#e6f0ff", "#82958d", 2]} />
        <directionalLight position={[3, 7, 5]} intensity={3} castShadow shadow-mapSize={[1024, 1024]} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[25, 25]} /><meshStandardMaterial color="#435452" roughness={1} /></mesh>
        <gridHelper args={[20, 40, "#a8b9ab", "#677c75"]} position={[0, .003, 0]} />
        {visible && <>
          <MovingHero gesture={!reduced && gesture?.kind === "toss" ? { kind: "catch", startedAt: gesture.startedAt } : undefined} />
          <HubNpc id="uri" name="Uri" role="Avensky Tech" position={[0, 0, 0]} yaw={0} appearance={uri} gesture={reduced ? undefined : gesture} />
          <HubNpc id="inez" name="Inez" role="Parts & repairs" position={[2.6, 0, 0]} yaw={0} appearance={inez} />
        </>}
        <OrbitControls target={[0, 1, 0]} minDistance={1.7} maxDistance={15} maxPolarAngle={Math.PI * .49} />
      </Canvas>
    </div>
    <footer style={{ padding: "8px 16px", color: "#c6d5d2" }}>Actual portrait-tier hero path; available local source fallback for Rook. Orbit and zoom to check feet, face, clothing and NPC headwear. Movement/identity are fixtures, not multiplayer or phone performance evidence.</footer>
    <style>{`button,select{min-height:44px;padding:7px 10px;background:#263b41;color:#fff;border:1px solid #759089;border-radius:4px}label{display:flex;align-items:center;gap:7px}button:focus-visible,select:focus-visible{outline:3px solid #e6bc75}footer{font-size:12px}`}</style>
  </main>;
}

createRoot(document.getElementById("root")!).render(<StrictMode><Preview /></StrictMode>);
