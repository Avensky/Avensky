import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import { Vector3, type Group } from "three";
import { palmStationInstallations } from "../../world/regionalSurface";
import { benchDesigns, setback } from "../../worldBuilder/props/parkBench";
import { heroVariant } from "../characters/heroVariants";
import { HubCharacter } from "../hub/HubCharacter";
import { benchById } from "../hub/hubBenches";
import type { HubActor } from "../hub/hubStore";
import { daylight, openPalmView, staticView, surfaceMaterials } from "./palmViewScene";
import { mountBenchPreview } from "./palmBenchPreview";
import { palmVistas } from "./palmVistas";

type Receipt = Record<string, unknown> | null;
type Seat = NonNullable<ReturnType<typeof benchById>>;
type Report = (message: string) => void;
type Check = { receipt: Receipt; seats: Seat[]; side: boolean; sit: boolean; report: Report };

const names = ["Dorian", "Vesper"];
const focus = palmVistas.benches.focus;
const choices = benchDesigns.map(({ key, label }) => {
  const slots = [0,1,2].map(i => benchById("palm-" + key + "-1-" + i)).filter((s): s is Seat => !!s);
  return { label, seats: slots.length >= 2 ? [slots[0], slots[slots.length - 1]] : [] };
});

// Read the actual rendered joints after HubCharacter updates. The requested
// state alone is never evidence that a hero loaded or finished a transition.
function posture(group: Group | null, seat: Seat, point: Vector3) {
  const hips = group?.getObjectByName("pelvis");
  if (!group || !hips) return "loading";
  for (let p = hips.parent; p && p !== group; p = p.parent) if (!p.visible) return "hidden";
  group.worldToLocal(hips.getWorldPosition(point));
  if (Math.abs(point.y - seat.height - .10) < .025 && Math.abs(point.z + setback + .015) < .025
      && Math.abs(point.x) < .03) return "seated";
  if (point.y > .78 && Math.abs(point.z) < .18) return "standing";
  return "moving";
}

function Riders({ seats, sit, report }: Pick<Check,"seats"|"sit"|"report">) {
  const groups = useRef<(Group | null)[]>([]);
  const point = useMemo(() => new Vector3(), []);
  const previous = useRef("");
  useFrame(() => {
    const text = seats.map((seat,i) => names[i]+" "+posture(groups.current[i], seat, point)).join(" · ");
    if (text !== previous.current) { previous.current = text; report(text); }
  });
  return seats.map((seat,i) => {
    const actor: HubActor = { id: "palm-seat-" + i, feet: [...seat.feet] as HubActor["feet"],
      yaw: seat.yaw, grounded: true, speed: 0, bench: sit ? seat.id : undefined };
    return <group key={actor.id} ref={node => { groups.current[i] = node; }}
      position={actor.feet} rotation={[0, actor.yaw, 0]}>
      <HubCharacter heroOnly actorId={actor.id} look={heroVariant(i)} readActor={() => actor}/>
    </group>;
  });
}

function GardenCourt({ receipt, seats, side, sit, report }: Check) {
  const scene = useThree(state => state.scene);
  const tick = useRef<((now: number, dt: number) => void) | undefined>(undefined);
  const [ready, setReady] = useState(receipt === null);
  const center = useMemo(() => new Vector3(), []);
  const camera = useThree(state => state.camera), gl = useThree(state => state.gl);
  useEffect(() => {
    const life = new AbortController(), { signal } = life;
    const materials = surfaceMaterials(), sky = daylight(scene);
    let displayed = false, streamAt = -Infinity;
    function fail() {
      if (signal.aborted) return;
      report("Palm Station unavailable. Check the signed staging installation.");
      setReady(false);
      life.abort();
    }
    signal.addEventListener("abort", () => {
      tick.current = undefined;
      sky.dispose();
      materials.forEach(material => material.dispose());
    }, { once: true });
    if (!receipt) {
      const dispose = mountBenchPreview(scene, materials);
      tick.current = (_, dt) => sky.update(camera.position, center, dt);
      return () => { dispose(); life.abort(); };
    }
    openPalmView(scene, materials, signal, receipt, () => {}).then(road => {
      if (signal.aborted) return;
      const { view, loaded, sync, lamps, fleet, planting } = road;
      if (!palmStationInstallations.has(view.manifest)) return fail();
      const available = staticView("benches", view, loaded);
      tick.current = (now, dt) => {
        try {
          if (now - streamAt > 145) {
            view.update(...focus);
            streamAt = now;
          }
          const { x, z } = camera.position;
          lamps.tick(x,z,now,0);
          fleet.tick(x,z);
          planting.tick(x,z,now,gl);
          sync();
          sky.update(camera.position,center,dt);
          const next = available();
          if (next !== displayed) {
            displayed = next;
            setReady(displayed);
            report(displayed ? "Loading dressed heroes…" : "Loading Palm Station…");
          }
        } catch { fail(); }
      };
    }).catch(fail);
    return () => life.abort();
  }, [receipt, scene, camera, gl, center, report]);
  useFrame((state,dt) => {
    const [a,b] = seats, c = Math.cos(a.yaw), s = Math.sin(a.yaw);
    center.set((a.feet[0]+b.feet[0])/2 - .42*s, a.feet[1]+.94, (a.feet[2]+b.feet[2])/2 - .42*c);
    const u = side ? -3.12 : 1.15, v = side ? 1.86 : 3.33;
    camera.position.set(center.x+c*u+s*v, center.y+.45, center.z+c*v-s*u);
    camera.lookAt(center);
    tick.current?.(state.clock.elapsedTime * 1000, Math.min(dt,.1));
  });
  return ready ? <Riders seats={seats} sit={sit} report={report}/> : null;
}

export default function PalmBenchCheck({ receipt }: { receipt: Receipt }) {
  const [choice, choose] = useState(2), [sit, setSit] = useState(false), [side, setSide] = useState(false);
  const [status, report] = useState("Loading Palm Station…");
  const [slow, setSlow] = useState(false);
  const loading = /loading|hidden/i.test(status);
  useEffect(() => {
    if (!loading) return;
    const timer = window.setTimeout(() => setSlow(true), 30000);
    return () => window.clearTimeout(timer);
  }, [loading]);
  const { seats, label } = choices[choice];
  if (!seats.length) return <p role="alert">Missing {label} seats in the station manifest.</p>;
  return <section aria-label="Garden court seating">
    <small>{receipt ? "Installed Palm Station map · Your player stays in place."
      : "Animation preview · Uses the Palm Station benches without joining Free Drive. You can keep your game open."}</small>
    <div style={{ width:"100%",aspectRatio:"16/9",margin:"12px 0",borderRadius:8,overflow:"hidden" }}>
      <Canvas flat shadows dpr={[1,1.5]} camera={{near:.08,far:3900,fov:39}}
        gl={{antialias:true,alpha:false,preserveDrawingBuffer:true}}>
        <GardenCourt receipt={receipt} seats={seats} sit={sit} side={side} report={report}/>
      </Canvas>
    </div>
    <div className="staging-lap-actions">
      {choices.map((item,i) => <button type="button" key={item.label} aria-pressed={choice===i}
        onClick={() => { choose(i); setSit(false); }}>{item.label}</button>)}
      <button type="button" aria-pressed={side} onClick={() => setSide(!side)}>Side view</button>
      <button type="button" onClick={() => setSit(!sit)}>{sit ? "Stand up" : "Sit down"}</button>
    </div>
    <p role="status">{label} · {status}</p>
    {slow && loading && <p role="alert">The scene is taking longer than usual. Check your staging sign-in or{" "}
      <button type="button" onClick={() => location.reload()}>Reload preview</button></p>}
  </section>;
}
