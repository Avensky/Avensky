import { Box3, Frustum, Matrix4, type Camera, type Object3D, type Vector3 } from "three";
import { cockpitBlockerRevision, instrumentGlassSize, projectInstrumentGlass, type CockpitRect } from "./cockpitProjection";
import { brzWheelLift } from "./brzWheelFit";

type Face = { projectWidth?: (pixels: number) => void; bounds?: Box3; canvas: HTMLCanvasElement; corners: Vector3[]; material: { color: { r: number } } };

// Only the flat glass inside the bezels. Leave the physical pointer sweep,
// wheel, dash trim and pod housings in the depth-tested scene.
const clusterGlass = "polygon(2% 54%, 6% 33%, 14% 23%, 30% 17%, 40% 6%, 50% 3%, 60% 6%, 70% 17%, 86% 23%, 94% 33%, 98% 54%, 96% 78%, 90% 91%, 70% 89%, 50% 88%, 30% 89%, 10% 91%, 4% 78%)";
// CSS circle percentages use the normalized diagonal of the old moving
// box. Map that same circle to the fixed box before the perspective transform.
function podGlass({ width, height }: CockpitRect) {
  const radius = 36 * Math.hypot(width, height) / Math.SQRT2;
  return `ellipse(${radius / width}% ${radius / height}% at 50% 50%)`;
}

// Present the very same texture canvas at display resolution when the 3D
// buffer is undersampled. No extra scene pass, texture copy or hit target.
function glass(face: Face, kind: keyof typeof instrumentGlassSize) {
  let { canvas } = face;
  let style = canvas.style;
  canvas.setAttribute("aria-hidden", "true");
  style.cssText = "position:absolute;left:0;top:0;pointer-events:none;transform-origin:0 0;display:none";
  const size = instrumentGlassSize[kind];
  style.width = `${size.width}px`;
  style.height = `${size.height}px`;
  if (kind === "cluster") style.clipPath = clusterGlass;
  let lastGain = -1, shown = false;
  let applied: CockpitRect | undefined;
  return {
    corners: face.corners,
    panel: undefined as CockpitRect | undefined,
    show(parent: HTMLElement | null) {
      const panel = this.panel;
      if (!parent || !panel?.visible || !panel.transform) {
        if (shown) { style.display = "none"; shown = false; }
        return;
      }
      if (canvas !== face.canvas) {
        const next = face.canvas;
        next.setAttribute("aria-hidden", "true");
        next.style.cssText = style.cssText;
        if (canvas.parentElement === parent) parent.replaceChild(next, canvas);
        else canvas.remove();
        canvas = next;
        style = next.style;
      }
      if (canvas.parentElement !== parent) parent.appendChild(canvas);
      const gain = face.material.color.r;
      if (gain !== lastGain) {
        // Three multiplies in linear light. CSS brightness runs in sRGB.
        style.filter = gain === 1 ? "none" : `brightness(${Math.pow(gain, 1 / 2.2)})`;
        lastGain = gain;
      }
      if (panel !== applied) {
        if (kind === "pod" && (panel.width !== applied?.width || panel.height !== applied?.height))
          style.clipPath = podGlass(panel);
        if (panel.transform !== applied?.transform) style.transform = panel.transform;
        applied = panel;
      }
      if (!shown) { style.display = "block"; shown = true; }
    },
    dispose() { canvas.remove(); },
  };
}

// Travel leaves the rigid driver's view unchanged except for floating-point
// cancellation in the world transforms. Always compare with the pose that
// produced the panels so even a sequence of very small head movements adds up.
function samePose(current: Matrix4, projected: Matrix4) {
  for (let i = 0; i < 16; i++) {
    if (!(Math.abs(current.elements[i] - projected.elements[i]) <= 1e-10)) return false;
  }
  return true;
}

export function prepareBrzInstrumentDetail(cluster: Face | undefined, gauges: Face[], radio?: Face) {
  const stereo = radio && glass(radio, "radio");
  const dial = cluster && glass(cluster, "cluster");
  const pods = gauges.map(face => glass(face, "pod"));
  const relative = new Matrix4(), previous = new Matrix4(), lens = new Matrix4();
  const clipFromModel = new Matrix4(), frustum = new Frustum();
  const bounds = gauges.map(face => face.corners.length === 4
    ? new Box3().setFromPoints(face.corners).expandByScalar(.001) : undefined);
  let clusterInView = true, projectedCamera: Camera | undefined, frustumReady = false;
  let poseRevision = 0;
  function currentFrustum() {
    if (!projectedCamera) return undefined;
    if (!frustumReady) {
      frustum.setFromProjectionMatrix(clipFromModel, projectedCamera.coordinateSystem, projectedCamera.reversedDepth);
      frustumReady = true;
    }
    return frustum;
  }
  function inView(box: Box3 | undefined) {
    return !box || (currentFrustum()?.intersectsBox(box) ?? true);
  }
  let width = 0, height = 0, blockers = -1, compact = true;
  return {
    get revision() { return poseRevision; },
    get frustum() { return currentFrustum(); },
    get clusterInView() { return clusterInView; },
    // Only queried on a changed reading. A hidden overlay can still have a
    // visible physical face at the edge of the frame or under a HUD control.
    podInView(index: number) { return pods[index]?.panel?.visible || inView(bounds[index]); },
    project(model: Object3D, camera: Camera, size: { width: number; height: number },
      driverView = true, showPods = true, showRadio = false) {
      if (!driverView) {
        if (projectedCamera) poseRevision++;
        projectedCamera = undefined;
        clusterInView = true;
        if (stereo) stereo.panel = undefined;
        if (dial) dial.panel = undefined;
        for (const pod of pods) pod.panel = undefined;
        return compact;
      }
      relative.multiplyMatrices(camera.matrixWorldInverse, model.matrixWorld);
      const revision = cockpitBlockerRevision();
      const changed = width !== size.width || height !== size.height || blockers !== revision ||
        !lens.equals(camera.projectionMatrix) || !samePose(relative, previous);
      if (changed || !projectedCamera) poseRevision++;
      projectedCamera = camera;
      if (changed) {
        frustumReady = false;
        width = size.width; height = size.height; blockers = revision;
        previous.copy(relative); lens.copy(camera.projectionMatrix);
        clipFromModel.multiplyMatrices(lens, relative);
      }
      if (dial && (changed || !dial.panel)) {
        dial.panel = projectInstrumentGlass(clipFromModel, dial.corners, size, "cluster");
        // A clipped or HUD-covered glass overlay can still leave the real
        // mesh visible. Defer paint only when its full bounds miss the view.
        clusterInView = dial.panel.visible || inView(cluster?.bounds);
        // Hysteresis keeps road movement from switching the scale artwork.
        if (dial.panel.transform) {
          compact = dial.panel.width < (compact ? 320 : 290);
          const density = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1;
          cluster?.projectWidth?.(dial.panel.width * density);
        }
      }
      if (stereo) {
        if (!showRadio) stereo.panel = undefined;
        else if (changed || !stereo.panel) stereo.panel = projectInstrumentGlass(clipFromModel, stereo.corners, size, "radio");
      }
      for (const pod of pods) {
        if (!showPods) pod.panel = undefined;
        else if (changed || !pod.panel) pod.panel = projectInstrumentGlass(clipFromModel, pod.corners, size, "pod");
      }
      return compact;
    },
    // Brightness and occlusion can change independently of the projection.
    // Read both after this frame's instruments have updated their materials.
    show(parent: HTMLElement | null, eye: readonly number[], steer: number, lift: number) {
      // Outside the measured eye and straight-wheel envelope the real mesh
      // handles hand, spoke and rim occlusion, including custom seat profiles.
      const clear = Math.abs(steer) < .12 && Math.abs(eye[0] - .36) < .012 &&
        eye[1] > .96 && eye[1] < 1.08 && eye[2] > -.13 && eye[2] < -.06 &&
        Math.abs(lift - brzWheelLift(eye[1])) < .009;
      dial?.show(clear ? parent : null);
      for (const pod of pods) pod.show(parent);
    },
    showRadio(parent: HTMLElement | null) { stereo?.show(parent); },
    dispose() { stereo?.dispose(); dial?.dispose(); pods.forEach(pod => pod.dispose()); },
  };
}
