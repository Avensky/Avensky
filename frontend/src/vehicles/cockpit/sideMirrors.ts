import { bindBrzInspection } from "../damage/brzInspection";
import { Matrix4, Mesh, PerspectiveCamera, Vector3, type Camera, type Object3D } from "three";
import { bindCockpitKeepout } from "./cockpitKeepouts";
import { createRearCameraSurface, type RearViewFrame } from "./rearViewMirror";

type Viewport = { width: number; height: number };

function prepareSide(root: Object3D, side: "left" | "right", budget: object) {
  // In the BRZ vehicle frame +Z is forward and +X is the driver's left.
  const left = side === "left", sign = left ? 1 : -1;
  const source = root.getObjectByName(left ? "Mesh142_mirror_0" : "Mesh154_mirror_0");
  if (!(source instanceof Mesh) || !source.visible || !source.parent) return;
  const housing = root.getObjectByName(left ? "Mesh143_body_0" : "Mesh151_body_0");
  const camera = new PerspectiveCamera(34, 4 / 3, .025, 150);
  camera.name = "driver-" + side + "-side-camera";
  const surface = createRearCameraSurface(source, camera, undefined, root, budget);
  if (!surface) return;
  const { mirror } = surface;
  const neutral = mirror.matrix.clone(), tilt = new Matrix4(), pan = new Matrix4();
  mirror.name = "driver-" + side + "-side-mirror";
  // Start just behind the original glass, clear of the shell. Keep a sliver
  // of the car at the inner edge and center the adjacent lane behind it.
  root.add(camera);
  mirror.getWorldPosition(camera.position);
  root.worldToLocal(camera.position);
  camera.position.z -= .06;
  camera.rotation.set(-.065, -sign * .23, 0, "YXZ");
  const positions = mirror.geometry.getAttribute("position");
  const clip = new Matrix4(), point = new Vector3();
  const keepout = bindCockpitKeepout(mirror.name);
  const normal = new Vector3(), eye = new Vector3(), center = new Vector3();
  let active = false, suppressed = false;
  // Bring back the actual glass for a falling door or mirror. The live
  // camera and its render target always stay with this cockpit.
  const unbind = bindBrzInspection(root, () => {
    if (!active) return;
    keepout.update(undefined);
    surface.update({ active: false, compact: false, elapsedSeconds: 0, eye: [0,0,0] });
    active = false;
  });

  function inView(view: Camera, size: Viewport) {
    if (!view.layers.test(mirror.layers)) return;
    for (let parent = mirror.parent; parent; parent = parent.parent) if (!parent.visible) return;
    mirror.updateWorldMatrix(true, false);
    normal.setFromMatrixColumn(mirror.matrixWorld, 2);
    eye.setFromMatrixPosition(view.matrixWorld).sub(center.setFromMatrixPosition(mirror.matrixWorld));
    if (normal.dot(eye) <= 0) return;
    // The unused corners of this rounded face's rectangular bounds overlap
    // the parked view. Measure the actual 42 vertices before requesting a pass.
    clip.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse).multiply(mirror.matrixWorld);
    let left = 1, right = -1, bottom = 1, top = -1;
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(clip);
      if (!(point.z > -1 && point.z < 1)) continue;
      left = Math.min(left, point.x); right = Math.max(right, point.x);
      bottom = Math.min(bottom, point.y); top = Math.max(top, point.y);
    }
    left = Math.max(-1, left); top = Math.min(1, top);
    const width = (Math.min(right, 1) - left) * size.width / 2;
    const height = (top - Math.max(bottom, -1)) * size.height / 2;
    // An edge sliver is too small to carry a readable image.
    if (!(width >= Math.max(6, size.width * .01) && height >= 6)) return;
    return { visible: true, x: (1 + left) * size.width / 2, y: (1 - top) * size.height / 2, width, height };
  }
  return {
    mirror, source, camera,
    update(view: Camera, frame: RearViewFrame, size: Viewport) {
      const pitch = (frame.profile?.[`${side}MirrorPitch`] ?? 0) * Math.PI / 180;
      const yaw = (frame.profile?.[`${side}MirrorYaw`] ?? 0) * Math.PI / 180;
      if (camera.rotation.x !== -.065 + pitch || camera.rotation.y !== -sign * .23 + yaw) {
        camera.rotation.set(-.065 + pitch, -sign * .23 + yaw, 0, "YXZ");
        mirror.matrix.copy(neutral).multiply(pan.makeRotationY(yaw/2)).multiply(tilt.makeRotationX(pitch/2));
        mirror.matrixWorldNeedsUpdate = true;
        mirror.forceUpdate = true;
      }
      // A moving or missing mirror cannot use the fixed reflection plane.
      // Releasing the camera restores the glass, so hide it again if lost.
      if (housing && (!housing.visible || !housing.matrixAutoUpdate)) {
        if (active) {
          keepout.update(undefined);
          surface.update({ ...frame, active: false });
          active = false;
        }
        source.visible = housing.visible;
        suppressed = true;
        return;
      }
      if (suppressed) { source.visible = true; suppressed = false; }
      if (frame.active) surface.warmSide?.();
      const rect = frame.active && frame.eye.every(Number.isFinite) ? inView(view, size) : undefined;
      if (!rect && !active) return;
      active = !!rect;
      keepout.update(rect);
      surface.update(active ? frame : { ...frame, active: false });
    },
    dispose() {
      unbind();
      keepout.dispose();
      surface.dispose();
      camera.removeFromParent();
    },
  };
}

/** Only exposed glass requests a live view. Follow the actual camera after
 * touch orbit, controller look, saved seat offsets and FOV changes. */
export function prepareBrzSideMirrors(root: Object3D) {
  const budget = {};
  const left = prepareSide(root, "left", budget), right = prepareSide(root, "right", budget);
  let disposed = false;
  return {
    left, right,
    update(view: Camera, frame: RearViewFrame, size: Viewport) {
      if (disposed) return;
      left?.update(view, frame, size);
      right?.update(view, frame, size);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      left?.dispose();
      right?.dispose();
    },
  };
}
