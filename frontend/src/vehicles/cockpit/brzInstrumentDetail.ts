import type { Camera, Object3D, Vector3 } from "three";
import { projectCockpitPanel, type CockpitRect } from "./cockpitProjection";
import { brzWheelLift } from "./brzWheelFit";

type Face = { canvas: HTMLCanvasElement; corners: Vector3[]; material: { color: { r: number } } };

// Only the flat glass inside the bezels. Leave the physical pointer sweep,
// wheel, dash trim and pod housings in the depth-tested scene.
const clusterGlass = "polygon(2% 54%, 6% 33%, 14% 23%, 30% 17%, 40% 6%, 50% 3%, 60% 6%, 70% 17%, 86% 23%, 94% 33%, 98% 54%, 96% 78%, 90% 91%, 70% 89%, 50% 88%, 30% 89%, 10% 91%, 4% 78%)";
const podGlass = "circle(36% at 50% 50%)";

// Present the very same texture canvas at display resolution when the 3D
// buffer is undersampled. No extra scene pass, texture copy or hit target.
function glass(face: Face, clip: string) {
  const { canvas } = face;
  const style = canvas.style;
  canvas.setAttribute("aria-hidden", "true");
  style.cssText = "position:absolute;left:0;top:0;pointer-events:none;transform-origin:0 0;display:none";
  style.clipPath = clip;
  let lastGain = -1;
  return {
    corners: face.corners,
    show(parent: HTMLElement | null, panel?: CockpitRect) {
      if (!parent || !panel?.visible || !panel.transform) {
        if (style.display !== "none") style.display = "none";
        return;
      }
      if (canvas.parentElement !== parent) parent.appendChild(canvas);
      const gain = face.material.color.r;
      if (gain !== lastGain) {
        // Three multiplies in linear light. CSS brightness runs in sRGB.
        style.filter = gain === 1 ? "none" : `brightness(${Math.pow(gain, 1 / 2.2)})`;
        lastGain = gain;
      }
      style.width = `${panel.width}px`;
      style.height = `${panel.height}px`;
      style.transform = panel.transform;
      style.display = "block";
    },
    dispose() { canvas.remove(); },
  };
}

export function prepareBrzInstrumentDetail(cluster: Face | undefined, gauges: Face[]) {
  const dial = cluster && glass(cluster, clusterGlass);
  const pods = gauges.map(face => glass(face, podGlass));
  let compact = true;
  return {
    update(model: Object3D, camera: Camera, size: { width: number; height: number },
      parent: HTMLElement | null, eye: readonly number[], steer: number, lift: number, gaugesVisible: boolean, driverView = true) {
      const panel = driverView && dial ? projectCockpitPanel(model, camera, dial.corners, size) : undefined;
      // Hysteresis keeps road movement from switching scale artwork every frame.
      if (panel?.transform) compact = panel.width < (compact ? 320 : 290);
      // Outside the measured eye and straight-wheel envelope the real mesh
      // handles hand, spoke and rim occlusion, including custom seat profiles.
      const clear = Math.abs(steer) < .12 && Math.abs(eye[0] - .36) < .012 &&
        eye[1] > .96 && eye[1] < 1.08 && eye[2] > -.13 && eye[2] < -.06 &&
        Math.abs(lift - brzWheelLift(eye[1])) < .009;
      dial?.show(clear ? parent : null, panel);
      for (const pod of pods) {
        pod.show(parent, parent && gaugesVisible ? projectCockpitPanel(model, camera, pod.corners, size) : undefined);
      }
      return compact;
    },
    dispose() { dial?.dispose(); pods.forEach(pod => pod.dispose()); },
  };
}
