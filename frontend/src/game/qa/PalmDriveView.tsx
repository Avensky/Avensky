import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PerspectiveCamera, Quaternion, Scene, Vector3, WebGLRenderer } from "three";
import { palmVistas, type CameraMode as Mode } from "./palmVistas";
import { daylight, openPalmView, staticView, surfaceMaterials } from "./palmViewScene";
import { loadPalmBrz, validPose, type PalmFrame } from "./palmDriveCar";

export type { PalmFrame } from "./palmDriveCar";

type Props = {
  receipt: Record<string, unknown>;
  frame: { current: PalmFrame | null };
  mode: Mode;
};

// A parked BRZ has no new pose to invalidate its view. Keep the last image
// between frames and give a restored tab a fresh frame on the next tick.
function palmRedraw() {
  let activeUntil = -Infinity, nextIdle = -Infinity;
  return {
    invalidate() { nextIdle = -Infinity; },
    due(now: number, dirty: boolean) {
      if (dirty) activeUntil = now + 1500;
      if (now > activeUntil && now < nextIdle) return false;
      nextIdle = now + 500;
      return true;
    },
  };
}

export function PalmDriveView({ receipt, frame, mode }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const lens = useRef(mode);
  const [result, setResult] = useState<(Omit<Props,"mode"> & { mode: Mode | null; text: string }) | null>(null);
  const status = result && result.receipt === receipt && result.frame === frame
    && (result.mode === null || result.mode === mode) ? result.text : "Opening the signed road view…";
  useLayoutEffect(() => { lens.current = mode; }, [mode]);

  useEffect(() => {
    const target = canvas.current;
    if (!target) return;
    const life = new AbortController(), { signal } = life;
    const scene = new Scene(), camera = new PerspectiveCamera(52, 16/9, .18, 3800);
    const materials = surfaceMaterials(), sky = daylight(scene);
    let car: Awaited<ReturnType<typeof loadPalmBrz>> | undefined;
    let renderer: WebGLRenderer | undefined;
    let raf = 0, carFailed = false;
    const fail = () => {
      if (signal.aborted) return;
      setResult({ receipt, frame, mode: null, text: "Road view unavailable. Check the signed staging installation and WebGL." });
      life.abort();
    };
    function release() {
      cancelAnimationFrame(raf);
      car?.dispose();
      sky.dispose();
      materials.forEach(m => m.dispose());
      scene.clear();
      renderer?.dispose();
    }
    signal.addEventListener("abort", release, { once: true });

    async function open(element: HTMLCanvasElement) {
      let dirty = true;
      const { view, loaded, sync, lamps, fleet, planting } = await openPalmView(
        scene, materials, signal, receipt, summary => { element.dataset.signs = summary; dirty = true; },
      );
      if (signal.aborted) return;
      const gl = renderer = new WebGLRenderer({ canvas: element, antialias: true, alpha: false, preserveDrawingBuffer: true });
      gl.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
      gl.shadowMap.enabled = true;
      element.addEventListener("webglcontextlost", fail, { signal });
      function size() {
        if (signal.aborted) return;
        const w = element.clientWidth, h = element.clientHeight;
        if (w > 0 && h > 0) {
          gl.setSize(w, h, false);
          camera.aspect = w/h;
          camera.updateProjectionMatrix();
          dirty = true;
        }
      }
      size();
      const resize = new ResizeObserver(size);
      resize.observe(element);
      signal.addEventListener("abort", () => resize.disconnect(), { once: true });
      void loadPalmBrz(signal).then(vehicle => {
        if (signal.aborted) return vehicle.dispose();
        car = vehicle;
        scene.add(car.rig);
        dirty = true;
      }).catch(() => { carFailed = true; dirty = true; });

      let ready: (() => boolean) | undefined;
      const center = new Vector3(), forward = new Vector3(), aim = new Vector3(), q = new Quaternion();
      let last = 0, streamAt = -Infinity, previous: PalmFrame | null = null;
      const redraw = palmRedraw();
      document.addEventListener("visibilitychange", redraw.invalidate, { signal });
      window.addEventListener("pageshow", redraw.invalidate, { signal });
      window.addEventListener("focus", redraw.invalidate, { signal });
      let priorMode: Mode | undefined, message: string | undefined;
      function draw(now: number) {
        if (signal.aborted) return;
        raf = requestAnimationFrame(draw);
        if (now-last < 1000/32 || document.hidden) return;
        try {
          const dt = Math.min(.1, (now-last)/1000);
          last = now;
          const choice = lens.current, pose = frame.current;
          const vista = palmVistas[choice === "chase" ? "overview" : choice];
          const night = choice==="night" || choice==="palmlights" || choice==="hollisterlights";
          const moving = validPose(pose);
          const chase = choice === "chase" && moving;
          if (choice !== priorMode) {
            dirty = true;
            streamAt = -Infinity;
            sky.night(night);
            camera.fov = choice === "chase" ? 52 : vista.fov;
            camera.updateProjectionMatrix();
            ready = choice === "chase" ? undefined : staticView(choice, view, loaded);
            message = undefined;
            priorMode = choice;
          }
          const fresh = pose !== previous;
          if (fresh) { dirty = true; previous = pose; }
          if (moving) center.fromArray(pose.position);
          else center.set(7015, 11, 14640);
          if (chase) {
            q.fromArray(pose.rotation);
            forward.set(0,0,1).applyQuaternion(q);
            camera.position.copy(center).addScaledVector(forward, -7.75);
            camera.position.y += 2.55;
            aim.copy(center).addScaledVector(forward, 8);
            aim.y += .46;
          } else {
            camera.position.fromArray(vista.eye);
            aim.fromArray(vista.aim);
          }
          if (now-streamAt > 145) {
            view.update(chase ? center.x : vista.focus[0], chase ? center.z : vista.focus[1]);
            streamAt = now;
          }
          if (lamps.tick(camera.position.x,camera.position.z,now,night ? 1 : 0)) {
            element.dataset.streetlights = lamps.summary();
            dirty = true;
          }
          if (fleet.tick(camera.position.x,camera.position.z)) {
            element.dataset.fleet = fleet.summary();
            dirty = true;
          }
          if (planting.tick(camera.position.x,camera.position.z,now,gl)) {
            element.dataset.planting = planting.summary();
            dirty = true;
          }
          sync();
          const next = choice === "chase"
            ? !moving ? "Waiting for the BRZ…" : carFailed ? "Stock BRZ unavailable" : !car ? "Loading the stock BRZ…"
              : !view.ready(center.x,center.z) ? "Loading pavement…" : ""
            : ready?.() ? "" : "Loading Palm Avenue…";
          if (message !== next) dirty = true;
          if (!redraw.due(now, dirty)) return;
          dirty = false;
          if (car) {
            car.rig.visible = moving;
            if (moving) car.update(pose, fresh ? dt : 0);
          }
          camera.lookAt(aim);
          sky.update(camera.position, center, dt);
          gl.render(scene, camera);
          if (!signal.aborted && message !== next) {
            setResult({ receipt, frame, mode: choice, text: next });
            message = next;
          }
        } catch { fail(); }
      }
      raf = requestAnimationFrame(draw);
    }
    void open(target).catch(fail);
    return () => life.abort();
  }, [receipt, frame]);

  return <div style={{ position: "relative", margin: "12px 0", background: "#192226", borderRadius: 8, overflow: "hidden" }}>
    <canvas ref={canvas} aria-label={mode === "chase" ? "Stock BRZ chase view" : palmVistas[mode].title}
      data-testid="palm-drive-view" data-ready={!status} style={{ display: "block", width: "100%", height: "auto", aspectRatio: "16 / 9" }}/>
    {status && <span role="status" style={{ position: "absolute", left: 10, bottom: 10, padding: "6px 10px", borderRadius: 5, background: "#112328ed", color: "#f2f7f8", fontSize: 14 }}>{status}</span>}
  </div>;
}
