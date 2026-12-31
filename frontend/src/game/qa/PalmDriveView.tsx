import { createStationFleet } from "../../world/stationFleet";
import { stationCars } from "../../world/palmStation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  AmbientLight, BackSide, Color, DirectionalLight, DoubleSide, Float32BufferAttribute,
  Fog, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera,
  Quaternion, Scene, SphereGeometry, Vector3, WebGLRenderer, type BufferGeometry,
} from "three";
import { bayColors, bayEmission } from "../../world/bayColors";
import { detailPalmMaterials } from "../../world/palmMaterials";
import { createPalmStreetlights } from "../../world/palmStreetlights";
import { createPalmSigns } from "../../world/palmSigns";
import { createPalmVegetation } from "../../world/palmVegetation";
import { palmVistas, type CameraMode as Mode, type PalmVista } from "./palmVistas";
import { createRegionalHorizon } from "../../world/regionalHorizon";
import { palmCrossings, sectorsNear } from "../../world/regionalSurface";
import { onPalmDeck } from "../../world/palmCrossing";
import { onPalmWest } from "../../world/palmWest";
import { exit4KeyAt } from "../../world/palmExit4Surface";
import { palmStreetKeyAt } from "../../world/palmWestSurface";
import { onPalmMain } from "../../world/palmMainSurface";
import { openRoadViewSurface } from "../../world/roadViewSurface";
import { loadPalmBrz, validPose, type PalmFrame } from "./palmDriveCar";

export type { PalmFrame } from "./palmDriveCar";

type Props = {
  receipt: Record<string, unknown>;
  frame: { current: PalmFrame | null };
  mode: Mode;
};

// The authored concrete flyover replaces the indexed survey triangles.
// Check its live stream key and the nearest signed sector independently.
// A loop camera can focus on landscaping, with the road below the lens.
function staticView(
  mode: PalmVista, view: Awaited<ReturnType<typeof openRoadViewSurface>>, loaded: ReadonlySet<string>,
) {
  const { focus, eye } = palmVistas[mode];
  const [sector] = sectorsNear(view.manifest, ...focus);
  if (mode === "hollistersaturn") {
    // The center of this view can load before either end of the avenue.
    const ends = [focus, [6569.59,15471.48], palmVistas.exit4.focus];
    const keys = ends.map(([x,z]) => palmStreetKeyAt(x,z) ?? exit4KeyAt(x,z));
    return () => (!sector || loaded.has(sector)) && ends.every(([x,z],i) => {
      const key = keys[i];
      return !!key && loaded.has(key) && view.ready(x,z);
    });
  }
  if (mode === "parkride" || mode === "palmcourt" || mode === "platforms" || mode === "palmlights" ||
      mode === "station" || mode === "hollister" || mode === "harris" ||
      mode === "island" || mode === "eastgate" || mode === "turnwest" ||
      mode === "gates" || mode === "parking" || mode === "centerlane")
    return () => loaded.has("palm-station") && (!sector || loaded.has(sector)) && view.ready(...focus);
  if (mode === "rainbow" || mode === "bikeway" || mode === "seacoast")
    return () => loaded.has("palm-rainbow") && (!sector || loaded.has(sector)) && view.ready(...focus);
  if (mode === "wash" || mode === "queue" || mode === "divider")
    return () => loaded.has("palm-medians") && loaded.has("palm-west") && loaded.has("palm-walks") &&
      (!sector || loaded.has(sector)) && view.ready(...focus);
  if (mode === "median" || mode === "pocket")
    return () => loaded.has("palm-medians") && loaded.has("palm-west") && (!sector || loaded.has(sector)) && view.ready(...focus);
  for (const [x,z] of [focus, [eye[0],eye[2]]]) {
    const key = onPalmDeck(x,z) ? "palm-crossing" : onPalmMain(x,z) ? "palm-main"
      : onPalmWest(x,z) ? "palm-west" : palmStreetKeyAt(x,z) ?? exit4KeyAt(x,z);
    if (key) return () => loaded.has(key) && (!sector || loaded.has(sector)) && view.ready(x,z);
  }
  return () => !!sector && loaded.has(sector) && view.ready(...focus);
}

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
  const hemi = new HemisphereLight(0xfff7ee, 0xc0af96, 1.75);
  const ambient = new AmbientLight(0xffedd5, .55);
  scene.add(dome, horizon.mesh, sun, sun.target, hemi, ambient);
  return {
    night(dark: boolean) {
      sun.intensity = dark ? .075 : 2.1;
      hemi.intensity = dark ? .14 : 1.75;
      ambient.intensity = dark ? .05 : .55;
      dome.material.color.set(dark ? 0x172a46 : 0xffffff);
      if (scene.fog) scene.fog.color.set(dark ? 0x121f31 : haze);
      horizon.mesh.visible = !dark;
    },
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
      color, side: DoubleSide, roughness: .88, emissive: bayEmission(color), emissiveIntensity: .65,
    })),
  ];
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
    const roadMeshes = new Map<BufferGeometry, Mesh>();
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
      roadMeshes.clear();
      renderer?.dispose();
    }
    signal.addEventListener("abort", release, { once: true });

    async function open(element: HTMLCanvasElement) {
      const world = receipt.world_id, revision = receipt.map_revision;
      if (typeof world !== "number" || !Number.isSafeInteger(world) || typeof revision !== "string") return fail();
      let dirty = true;
      const loaded = new Set<string>();
      const lamps = createPalmStreetlights(scene,signal);
      const signs = createPalmSigns(scene,signal,()=>{ element.dataset.signs=signs.summary(); dirty=true; });
      const fleet = createStationFleet(scene,signal);
      const planting = createPalmVegetation(scene,signal);
      const view = await openRoadViewSurface(receipt, world, revision, signal, (key, layers) => {
        if(key==="palm-station") fleet.replace(key,layers.length?stationCars:[]);
        planting.replace(key,layers);
        lamps.replace(key,layers);
        signs.replace(key,layers);
        element.dataset.signs = signs.summary();
        if (layers.length) loaded.add(key);
        else loaded.delete(key);
        dirty = true;
      });
      if (signal.aborted) return;
      if (!palmCrossings.has(view.manifest) || !view.matches(receipt)) return fail();
      signal.addEventListener("abort", detailPalmMaterials(materials), { once: true });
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

      // A worker can replace or evict a sector between updates. The stream
      // owns each geometry, so detach old meshes without disposing it twice.
      let ready: (() => boolean) | undefined;
      function sync() {
        const sectors = [...view.layers()];
        const wanted = new Set<BufferGeometry>();
        for (const layers of sectors) for (const { geometry, layer } of layers) {
          wanted.add(geometry);
          if (roadMeshes.has(geometry)) continue;
          const mesh = new Mesh(geometry, materials[layer-1]);
          mesh.receiveShadow = layer === 2 || layer === 1;
          scene.add(mesh);
          roadMeshes.set(geometry, mesh);
          dirty = true;
        }
        for (const [geometry, mesh] of roadMeshes) if (!wanted.has(geometry)) {
          scene.remove(mesh);
          roadMeshes.delete(geometry);
          dirty = true;
        }
      }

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
          const night = choice==="night" || choice==="palmlights";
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
