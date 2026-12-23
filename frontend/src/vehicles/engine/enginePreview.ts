import {inspectionHood} from "./inspectionHood.ts";
import type { Box3, Object3D } from "three";
import { subscribeRide } from "../../net/rideSetup.ts";
import { installedEngine, type Setup } from "./engineBuild.ts";
import { buildHardware } from "./engineHardware.ts";
import { enginePose } from "./enginePose.ts";

export type EngineShot = "bay" | "detail" | "car";
type Preview = { vehicle: string; setup: Setup; shot: EngineShot; pulse: number };
let preview: Preview | null = null;
const listeners = new Set<() => void>();
export function watchEngine(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function currentEngine(vehicle: string) {
  return preview?.vehicle === vehicle ? preview : null;
}
export function presentEngine(next: Preview) {
  preview = next;
  listeners.forEach((fn) => fn());
  return () => {
    if (preview === next) {
      preview = null;
      listeners.forEach((fn) => fn());
    }
  };
}

export function bindEngine(
  root: Object3D,
  vehicle: string,
  bounds: Box3,
  hasHood: boolean,
  invalidate: () => void,
  nativeSupport=false,
) {
  const pose = enginePose(vehicle, bounds, hasHood);
  let model: ReturnType<typeof buildHardware> | undefined;
  let key = "",
    lastPulse = 0,
    remaining = 0;
  let releaseHood:(()=>void)|undefined;
  let installedVisible = false;
  function refresh() {
    const current =
      currentEngine(vehicle) ??
      (installedVisible ? { setup: installedEngine(vehicle), shot: "bay", pulse: 0 } : null);
    if(!current || current.shot==="car"){
      releaseHood?.();releaseHood=undefined;
    } else if(!releaseHood){
      model?.dispose();model=undefined;
      // The BRZ hinge positions its own prop as the latch releases.
      releaseHood=nativeSupport && pose.mount!=="cutaway" ? ()=>{} : inspectionHood(root,pose);
    }
    if (!current) {
      model?.dispose();
      model = undefined;
      key = "";
      lastPulse = remaining = 0;
    } else {
      const {
        setup: { kit, stages },
        shot,
        pulse,
      } = current;
      const intake = !!stages.intake,
        cooler = !!stages.intercooler;
      const signature = [kit, intake, cooler].join("/");
      if (!model || key !== signature) {
        model?.dispose();
        remaining = 0;
        model = buildHardware(kit, pose.mount==="cutaway"?"bay":pose.mount, intake, cooler, vehicle);
        model.root.position.copy(pose.center);
        if(pose.rear)model.root.rotation.y=Math.PI;
        model.root.scale.setScalar(pose.scale);
        root.add(model.root);
        key = signature;
      }
      model.root.visible = shot !== "car";
      if (pulse !== lastPulse) remaining = 1.9;
      if (!model.root.visible) remaining = 0;
      lastPulse = pulse;
    }
    invalidate();
  }
  const release = watchEngine(refresh);
  const stop = subscribeRide(() => {
    if (installedVisible && !currentEngine(vehicle)) refresh();
  });
  refresh();
  return {
    pose,
    // A manual hood opening elsewhere in the workshop shows the saved kit without a camera change.
    showInstalled(visible: boolean, inspect=false) {
      const next = visible && (inspect || pose.mount !== "cutaway");
      if (installedVisible !== next) {
        installedVisible = next;
        refresh();
      }
    },
    get active() {
      return !!currentEngine(vehicle);
    },
    get open() {
      return pose.mount !== "cutaway" && !!currentEngine(vehicle) && !!model?.root.visible;
    },
    step(dt: number, reduced: boolean) {
      if (reduced) remaining = 0;
      if (!model || !remaining || !model.rotors.length) return false;
      const t = Math.min(0.08, dt, remaining);
      remaining -= t;
      const rate = 14 * Math.min(1, remaining / 0.86, (1.9 - remaining) / 0.3);
      model.rotors.forEach((rotor) => {
        rotor.rotation.z += rate * t;
      });
      return remaining > 0;
    },
    dispose() {
      release();
      stop();
      releaseHood?.();
      model?.dispose();
      model = undefined;
      invalidate();
    },
  };
}
