import { garageContextAvailable, privateRegionalStaging, softwareGarage, softwareDpr } from "./garageBudget";
import { useCallback, Component, useState, Suspense, useLayoutEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import { Canvas, useFrame, useLoader, useThree, type RootState } from "@react-three/fiber";
import { Box3, Mesh, PerspectiveCamera, type Material, type WebGLRenderTarget } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { GarageResidenceBackdrop } from "./GarageResidenceBackdrop";
import { GarageDoorWall } from "./GarageDoorWall";
import { prepareGarageDisplay } from "./prepareGarageDisplay";
import { garagePlacement } from "./garagePlacement";
import { applyGarageLighting } from "../../theme/garageLighting";
import { isUITheme } from "../../theme/catalog";
import { DEFAULT_GARAGE_THEME } from "../../theme/garageEntry";
import { collectGarageFixtures } from "./garageFixtures";
import { setFloorFinish } from "./mechanicsFloor";
import { nearestRestYaw } from "./garageOrbitAngles";
import { GarageCameraTravel } from "./garageCameraTravel";
import { embeddedTextureImages } from "../../assets/embeddedTextureImages";

import { runtime, subscribe, revealGarage, type GarageEntryShot } from "./liveGarageRuntime";
declare const __GARAGE_MODEL_URL__: string;
const decoder = new DRACOLoader().setDecoderPath("/draco/");
const configure = (loader: GLTFLoader) => { loader.setDRACOLoader(decoder).register(embeddedTextureImages); };
function GarageObject({ host, camera, entry, shot, detailedDoors }: { host: HTMLElement; camera: PerspectiveCamera; entry: boolean; shot?: GarageEntryShot; detailedDoors: boolean }) {
  const residence = useSyncExternalStore(subscribe, () => runtime.residence ?? "family");
  const { scene } = useLoader(GLTFLoader, __GARAGE_MODEL_URL__, configure);
  const invalidate = useThree(state => state.invalidate);
  const getScene = useThree(state => state.get);
  const limited = useThree(state => softwareGarage(state.gl));
  const introduced = useRef(false);
  useFrame(() => {
    if (!introduced.current) {
      introduced.current = true;
      requestAnimationFrame(() => revealGarage(host));
    }
  }, -2);
  const display = useMemo(() => {
    const garage = prepareGarageDisplay(scene);
    garage.root.name = "garage-special-environment";
    garage.root.scale.multiplyScalar(.06);
    const [x, y, z] = garagePlacement(garage.root, "Plane_PISTE");
    garage.root.position.set(x, y, z);
    // The vehicle preview supplies the optional rotating disk.
    for (const name of ["Plane_PISTE", "RB_Tour", "RB_Tour001", "RB_Tour.001"]) {
      const part = garage.root.getObjectByName(name);
      if (part) part.visible = false;
    }
    garage.root.updateWorldMatrix(true, true);
    const walls = garage.root.getObjectByName("SEMI_Murs") ?? garage.root;
    const bounds = new Box3().setFromObject(walls);
    bounds.min.y = 0;
    const ceiling = garage.root.getObjectByName("FOND_01");
    if (ceiling) {
      const height = new Box3().setFromObject(ceiling).min.y;
      if (height > 1) bounds.max.y = height;
    }
    let wallSurface: Material | undefined;
    walls.traverse(node => {
      if (wallSurface || !(node instanceof Mesh)) return;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      wallSurface = materials.find(material => material.userData.garageSurface === "garage-wall");
    });
    return { ...garage, wallSurface, fixtures: collectGarageFixtures(garage.root, limited), envelope: { bounds }, cameraBounds: bounds.clone().expandByScalar(-.30) };
  }, [scene, limited]);
  useLayoutEffect(() => {
    const { gl, scene: world } = getScene();
    const root = document.documentElement;
    let probe: WebGLRenderTarget | undefined;
    let lightingKey = "";
    let floorKey = "";
    const slab = display.root.getObjectByName("BASE_Full");
    const repaint = () => {
      const { garageTheme, garageBrightness, highContrast, garageEnvironment, garageFloor, garageReflectivity, garageRack, garageWork, garageCeiling, garageGlow } = root.dataset;
      const nextFloorKey = [garageFloor, garageReflectivity].join("|");
      const floorChanged = floorKey !== nextFloorKey;
      if (floorChanged && slab instanceof Mesh && Array.isArray(slab.material))
        setFloorFinish(slab.material[1], garageFloor === "metal", Number(garageReflectivity ?? 1));
      floorKey = nextFloorKey;
      const key = [garageTheme, garageBrightness, highContrast, garageEnvironment, garageRack, garageWork, garageCeiling, garageGlow].join("|");
      const lightingChanged = lightingKey !== key;
      if (lightingChanged) {
        lightingKey = key;
        applyGarageLighting(display.root, isUITheme(garageTheme) ? garageTheme : DEFAULT_GARAGE_THEME,
          highContrast === "true", Number(garageBrightness ?? 1) * .64);
        display.fixtures.updateEmission({
          rack: Number(garageRack ?? 1), work: Number(garageWork ?? 1), ceiling: Number(garageCeiling ?? 1),
          glow: Number(garageGlow ?? .5), warmth: highContrast === "true" ? 0 : 1,
        });
        const next = garageEnvironment === "false" ? undefined : display.fixtures.capture(gl);
        world.environment = next?.texture ?? null;
        probe?.dispose();
        probe = next;
      }
      if (lightingChanged || floorChanged) invalidate();
    };
    const changes = new MutationObserver(repaint);
    changes.observe(root, { attributes: true, attributeFilter: ["data-garage-theme", "data-garage-brightness", "data-high-contrast",
      "data-garage-environment", "data-garage-floor", "data-garage-reflectivity", "data-garage-rack", "data-garage-work", "data-garage-ceiling", "data-garage-glow"] });
    repaint();
    host.setAttribute("data-garage-object", display.root.uuid);
    return () => {
      changes.disconnect();
      host.removeAttribute("data-garage-object");
      world.environment = null;
      probe?.dispose();
      display.fixtures.dispose();
      display.dispose();
    };
  }, [display, host, invalidate, getScene]);
  return <>
    <primitive object={display.root} dispose={null} />
    <primitive object={display.fixtures.lights} />
    <GarageResidenceBackdrop residence={residence} />
    <GarageDoorWall surface={display.wallSurface} detailed={detailedDoors} cullOutsideShot={entry} />
    <EntryCamera camera={camera} active={entry} shot={shot} bounds={display.cameraBounds} />
    <object3D name="garage-camera-envelope" userData={display.envelope} />
  </>;
}

function EntryCamera({ camera, active, shot, bounds }: { camera: PerspectiveCamera; active: boolean; shot?: GarageEntryShot; bounds: Box3 }) {
  const { width, height } = useThree(state => state.size);
  const dpr = useThree(state => state.viewport.dpr);
  const invalidate = useThree(state => state.invalidate);
  const previousFrame = useRef(0);
  const reducedMotion = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  const travel = useMemo(() => new GarageCameraTravel(), []);
  const renderedShot = useRef(shot);
  useLayoutEffect(() => {
    if (!active) return;
    runtime.motion.invalidate = invalidate;
    previousFrame.current = performance.now();
    const changed = () => invalidate();
    const visibility = () => {
      travel.resume();
      if (!document.hidden) changed();
    };
    const preferences = new MutationObserver(changed);
    preferences.observe(document.documentElement, { attributes: true, attributeFilter: ["data-reduce-motion"] });
    reducedMotion?.addEventListener("change", changed);
    document.addEventListener("visibilitychange", visibility);
    invalidate();
    return () => {
      runtime.motion.idle?.cancel();
      runtime.motion.targetYaw = runtime.motion.targetPitch = undefined;
      runtime.motion.invalidate = undefined;
      preferences.disconnect();
      reducedMotion?.removeEventListener("change", changed);
      document.removeEventListener("visibilitychange", visibility);
      delete document.documentElement.dataset.garageShot;
    };
  }, [active, invalidate, reducedMotion, travel]);
  useLayoutEffect(() => { if (active) invalidate(); }, [active, shot, width, height, dpr, invalidate]);
  useFrame(() => {
    if (!active || document.hidden || !width || !height) return;
    const motion = runtime.motion;
    const now = performance.now();
    const started = motion.dragging ? motion.dragStarted : motion.lastInput;
    const elapsed = Math.max(0, now - Math.max(previousFrame.current, started ?? 0)) / 1000;
    previousFrame.current = now;
    if (renderedShot.current !== shot && shot?.subject !== "loading") {
      renderedShot.current = shot;
      if (!motion.dragging && !motion.stickActive) {
        motion.idle?.cancel();
        motion.targetYaw = motion.targetPitch = undefined;
        motion.yaw = motion.pitch = 0;
      }
    }
    const yaw = motion.targetYaw ?? nearestRestYaw(motion.yaw);
    const pitch = motion.targetPitch ?? 0;
    const following = motion.targetYaw !== undefined;
    const immediate = reducedMotion?.matches || document.documentElement.dataset.reduceMotion === "true";
    const blend = immediate ? 1 : -Math.expm1(-(following ? 16 : 1.7) * elapsed);
    motion.yaw += (yaw - motion.yaw) * blend;
    motion.pitch += (pitch - motion.pitch) * blend;
    const moving = (yaw - motion.yaw) ** 2 + (pitch - motion.pitch) ** 2 > travel.settledAngleSquared;
    if (!moving) {
      motion.yaw = following ? yaw : 0;
      motion.pitch = pitch;
    }
    travel.frame(camera, shot, width, height, dpr, motion.yaw, motion.pitch, now, Boolean(immediate || motion.onFoot), bounds);
    const page = document.documentElement.dataset;
    if (page.garageShot !== travel.phase) {
      if (travel.phase) {
        page.garageShot = travel.phase;
        if (travel.phase !== "waiting") window.dispatchEvent(new CustomEvent("avensky:roster-" + travel.phase, { detail: shot?.subject }));
      } else delete page.garageShot;
    }
    if (moving || travel.moving) invalidate();
  }, -1);
  return null;
}

class GarageFailure extends Component<{ children: ReactNode; host: HTMLElement }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.host.setAttribute("data-garage-unavailable", ""); revealGarage(this.props.host); }
  render() { return this.state.failed ? null : this.props.children; }
}

export function LiveGarage({ host }: { host: HTMLElement }) {
  const view = useSyncExternalStore(subscribe, () => runtime.preview);
  const hold = useSyncExternalStore(subscribe, () => Boolean(runtime.holdFrame));
  const coarse = useMemo(() => window.matchMedia?.("(pointer: coarse)")?.matches, []);
  const camera = useMemo(() => new PerspectiveCamera(55, 1, .05, 150), []);
  const [limit, setLimit] = useState<number>();
  const [unavailable,setUnavailable] = useState(false);
  useLayoutEffect(() => {
    if (unavailable || !privateRegionalStaging()) return;
    const lost = () => {
      host.setAttribute("data-garage-unavailable", "");
      setUnavailable(true);
      revealGarage(host);
    };
    // webglcontextlost does not bubble. Only observe the garage, never the world.
    host.addEventListener("webglcontextlost", lost, true);
    return () => host.removeEventListener("webglcontextlost", lost, true);
  }, [host, unavailable]);
  const attach = useCallback((canvas: HTMLCanvasElement | null) => {
    if (!canvas || canvas.dataset.garageChecked) return;
    canvas.dataset.garageChecked = "true";
    if (!garageContextAvailable(canvas)) {
      host.setAttribute("data-garage-unavailable", "");
      setUnavailable(true);
      revealGarage(host);
    }
  }, [host]);
  const onCreated = (state: RootState) => {
    state.gl.setClearColor("#080808", 1);
    state.gl.localClippingEnabled = true;
    if (softwareGarage(state.gl)) {
      host.setAttribute("data-garage-renderer", "limited");
      setLimit(softwareDpr(state.size.width,state.size.height));
    }
  };
  const limited = limit !== undefined;
  useLayoutEffect(()=>{
    if(!limited || typeof ResizeObserver==="undefined")return;
    const observer=new ResizeObserver(([entry])=>{
      const {width,height}=entry.contentRect;
      if(width && height)setLimit(softwareDpr(width,height));
    });
    observer.observe(host);
    return ()=>observer.disconnect();
  },[host,limited]);
  if (unavailable) return null;
  return <GarageFailure host={host}>
    <Canvas ref={attach} className={view ? "garage-canvas" : undefined} camera={camera} onCreated={onCreated}
      dpr={limit===undefined ? view?.dpr ?? (coarse ? 1 : [1, 1.5]) : Math.min(limit,view?.dpr ?? 1)} shadows={limit===undefined && Boolean(view?.shadows)}
      frameloop={hold ? "never" : view && !view.demand ? "always" : "demand"}
      gl={{ antialias: false, alpha: false, powerPreference: "high-performance" }} fallback={null}>
      <GarageFailure host={host}><Suspense fallback={null}><GarageObject host={host} camera={camera} entry={!view || Boolean(view.shot)} shot={view?.shot} detailedDoors={Boolean(runtime.detailedBayDoors)} /></Suspense></GarageFailure>
      {view?.room}
      {view?.contents}
    </Canvas>
  </GarageFailure>;
}
