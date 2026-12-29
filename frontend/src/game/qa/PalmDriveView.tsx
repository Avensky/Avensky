import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  AmbientLight, BackSide, Color, DirectionalLight, DoubleSide, Float32BufferAttribute,
  Fog, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera,
  Quaternion, Scene, SphereGeometry, Vector3, WebGLRenderer, type BufferGeometry,
} from "three";
import { bayColors } from "../../world/bayColors";
import { detailPalmMaterials } from "../../world/palmMaterials";
import { roadRows } from "../../world/bayGround";
import { palmVistas, type CameraMode as Mode } from "./palmVistas";
import { createRegionalHorizon } from "../../world/regionalHorizon";
import { palmCrossings } from "../../world/regionalSurface";
import { openRoadViewSurface, type Layer } from "../../world/roadViewSurface";
import { loadPalmBrz, validPose, type PalmFrame } from "./palmDriveCar";

export type { PalmFrame } from "./palmDriveCar";

type Props = {
  receipt: Record<string, unknown>;
  frame: { current: PalmFrame | null };
  mode: Mode;
};

// The generated bridge can appear before any downloaded pavement. Only
// indexed native layer 2 contributes to roadRows. Wait for the actual ramp.
function hasApproaches(sectors: Layer[][]) {
  const rows = roadRows(sectors, false);
  let upper = false;
  for (let z = 14652; z <= 14665; z++) {
    for (const band of rows.get(z) ?? []) for (const s of band.spans) {
      if (s.lo < 7118 && s.hi > 6965 && Math.min(s.left, s.right) > 14) upper = true;
    }
  }
  return upper;
}

function daylight(scene: Scene) {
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
  scene.add(dome, horizon.mesh, sun, sun.target,
    new HemisphereLight(0xfff7ee, 0xc0af96, 1.75), new AmbientLight(0xffedd5, .55));
  return {
    update(eye: Vector3, center: Vector3, dt: number) {
      dome.position.copy(eye);
      sun.position.copy(center).add(sunlight);
      sun.target.position.copy(center);
      horizon.update(eye, scene.fog, dt);
    },
    dispose() { sky.dispose(); dome.material.dispose(); horizon.dispose(); sun.shadow.dispose(); },
  };
}

function surfaceMaterials() {
  const asphalt = (color: string, bias: number) => new MeshStandardMaterial({
    color, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: bias, polygonOffsetUnits: bias,
  });
  return [
    new MeshStandardMaterial({ color: "#bba984" }), asphalt("#414647", -1),
    asphalt("#e9e6cd", -2), asphalt("#e4b638", -2),
    new MeshStandardMaterial({ color: "#989563" }),
    new MeshStandardMaterial({ color: "#367a89", roughness: .47 }),
    ...bayColors.map(color => new MeshStandardMaterial({
      color, side: DoubleSide, roughness: .88, emissive: color === 0xffeab1 ? color : 0, emissiveIntensity: .65,
    })),
  ];
}

export function PalmDriveView({ receipt, frame, mode }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const lens = useRef(mode);
  const [status, setStatus] = useState("Opening the signed road view…");
  useLayoutEffect(() => { lens.current = mode; }, [mode]);

  useEffect(() => {
    const target = canvas.current;
    if (!target) return;
    const life = new AbortController(), { signal } = life;
    const scene = new Scene(), camera = new PerspectiveCamera(52, 16/9, .18, 3800);
    const roadMeshes = new Map<BufferGeometry, Mesh>();
    const materials = surfaceMaterials(), sky = daylight(scene);
    let car: Awaited<ReturnType<typeof loadPalmBrz>> | undefined;
    let renderer: WebGLRenderer | undefined;
    let raf = 0, carFailed = false;
    const fail = () => {
      if (signal.aborted) return;
      setStatus("Road view unavailable. Check the signed staging installation and WebGL.");
      life.abort();
    };
    function release() {
      cancelAnimationFrame(raf);
      car?.dispose();
      sky.dispose();
      materials.forEach(m => m.dispose());
      scene.clear();
      roadMeshes.clear();
      renderer?.dispose();
    }
    signal.addEventListener("abort", release, { once: true });

    async function open(element: HTMLCanvasElement) {
      const world = receipt.world_id, revision = receipt.map_revision;
      if (typeof world !== "number" || !Number.isSafeInteger(world) || typeof revision !== "string") return fail();
      let dirty = true;
      const view = await openRoadViewSurface(receipt, world, revision, signal, () => { dirty = true; });
      if (signal.aborted) return;
      if (!palmCrossings.has(view.manifest) || !view.matches(receipt)) return fail();
      signal.addEventListener("abort", detailPalmMaterials(materials), { once: true });
      const gl = renderer = new WebGLRenderer({ canvas: element, antialias: true, alpha: false });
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

      // A worker can replace or evict a sector between updates. The stream
      // owns each geometry, so detach old meshes without disposing it twice.
      let crossingReady = false;
      function sync() {
        const sectors = [...view.layers()];
        const wanted = new Set<BufferGeometry>();
        let roadsChanged = false;
        for (const layers of sectors) for (const { geometry, layer } of layers) {
          wanted.add(geometry);
          if (roadMeshes.has(geometry)) continue;
          const mesh = new Mesh(geometry, materials[layer-1]);
          mesh.receiveShadow = layer === 2 || layer === 1;
          scene.add(mesh);
          roadMeshes.set(geometry, mesh);
          if (layer === 2 && geometry.index) roadsChanged = true;
          dirty = true;
        }
        for (const [geometry, mesh] of roadMeshes) if (!wanted.has(geometry)) {
          scene.remove(mesh);
          roadMeshes.delete(geometry);
          if (mesh.material === materials[1] && geometry.index) roadsChanged = true;
          dirty = true;
        }
        if (roadsChanged && lens.current !== "chase") crossingReady = hasApproaches(sectors);
      }

      const center = new Vector3(), forward = new Vector3(), aim = new Vector3(), q = new Quaternion();
      let last = 0, streamAt = -Infinity, previous: PalmFrame | null = null;
      let priorMode: Mode | undefined, message: string | undefined, still = 0;
      function draw(now: number) {
        if (signal.aborted) return;
        raf = requestAnimationFrame(draw);
        if (now-last < 1000/32 || document.hidden) return;
        try {
          const dt = Math.min(.1, (now-last)/1000);
          last = now;
          const choice = lens.current, pose = frame.current;
          const vista = palmVistas[choice === "chase" ? "overview" : choice];
          const moving = validPose(pose);
          const chase = choice === "chase" && moving;
          if (choice !== priorMode) {
            dirty = true;
            streamAt = -Infinity;
            camera.fov = choice === "chase" ? 52 : vista.fov;
            camera.updateProjectionMatrix();
            if (choice !== "chase") crossingReady = hasApproaches([...view.layers()]);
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
          sync();
          const next = choice === "chase"
            ? !moving ? "Waiting for the BRZ…" : carFailed ? "Stock BRZ unavailable" : !car ? "Loading the stock BRZ…"
              : !view.ready(center.x,center.z) ? "Loading pavement…" : ""
            : ["fork","ninth","florence","wetland","split","saturn","exit","climb","merge"].includes(choice)
              ? view.ready(...vista.focus) ? "" : "Loading Palm Avenue…"
              : !crossingReady ? "Loading the Palm approach and upper crossing…" : "";
          if (message !== next) { setStatus(next); message = next; }
          if (!dirty && ++still > 48) return;
          if (dirty) still = 0;
          dirty = false;
          if (car) {
            car.rig.visible = moving;
            if (moving) car.update(pose, fresh ? dt : 0);
          }
          camera.lookAt(aim);
          sky.update(camera.position, center, dt);
          gl.render(scene, camera);
        } catch { fail(); }
      }
      raf = requestAnimationFrame(draw);
    }
    setStatus("Opening the signed road view…");
    void open(target).catch(fail);
    return () => life.abort();
  }, [receipt, frame]);

  return <div style={{ position: "relative", margin: "12px 0", background: "#192226", borderRadius: 8, overflow: "hidden" }}>
    <canvas ref={canvas} aria-label={mode === "chase" ? "Stock BRZ chase view" : palmVistas[mode].title}
      data-testid="palm-drive-view" data-ready={!status} style={{ display: "block", width: "100%", height: "auto", aspectRatio: "16 / 9" }}/>
    {status && <span role="status" style={{ position: "absolute", left: 10, bottom: 10, padding: "6px 10px", borderRadius: 5, background: "#112328ed", color: "#f2f7f8", fontSize: 14 }}>{status}</span>}
  </div>;
}
