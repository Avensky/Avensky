import { BufferAttribute, Matrix4, Mesh, MeshStandardMaterial, type Object3D, type PerspectiveCamera } from "three";

type Support = { version: number; x: number; y: number; z: number; max: number; extent: number };
const supports = new WeakMap<BufferAttribute, Support>();

// The bumper and roof share batches whose bounding spheres straddle the
// sensor. In clip space every visible point has w >= |y|, so w + y/4 >= 0.
// This intermediate plane separates the sloping body from the rear view even
// when neither the near nor the bottom frustum plane can reject it alone.
function outside(position: BufferAttribute, clip: Matrix4) {
  const e = clip.elements;
  const x = e[3] + e[1] * .25, y = e[7] + e[5] * .25, z = e[11] + e[9] * .25;
  const offset = e[15] + e[13] * .25;
  let bound = supports.get(position);
  if (!bound || bound.version !== position.version) {
    let max = -Infinity, extent = 0;
    for (let i = 0; i < position.count; i++) {
      const a = position.getX(i), b = position.getY(i), c = position.getZ(i);
      max = Math.max(max, x * a + y * b + z * c);
      extent = Math.max(extent, Math.abs(a), Math.abs(b), Math.abs(c));
    }
    bound = { version: position.version, x, y, z, max, extent };
    supports.set(position, bound);
  }
  // Bound the change in every vertex's dot product since the one-time scan.
  // A moving trunk or a different projection can only make us draw extra.
  const drift = Math.abs(x - bound.x) + Math.abs(y - bound.y) + Math.abs(z - bound.z);
  const upper = bound.max + bound.extent * drift + offset;
  return Number.isFinite(upper) && upper < -.001;
}

export function createRearCameraBatchMask(owner: Object3D, camera: PerspectiveCamera) {
  const viewProjection = new Matrix4(), clip = new Matrix4();
  const hidden: Mesh[] = [];
  function visit(object: Object3D) {
    if (!Array.isArray(object.userData.staticVehicleParts) || !(object instanceof Mesh) ||
        object.constructor !== Mesh || object.children.length || !object.frustumCulled) return;
    const { geometry, material } = object;
    if (!(material instanceof MeshStandardMaterial) || material.transparent || material.displacementMap ||
        material.onBeforeCompile !== MeshStandardMaterial.prototype.onBeforeCompile ||
        geometry.morphAttributes.position || geometry.hasAttribute("skinIndex")) return;
    const position = geometry.getAttribute("position");
    if (!(position instanceof BufferAttribute) || position.itemSize !== 3) return;
    object.updateWorldMatrix(true, false);
    if (!outside(position, clip.multiplyMatrices(viewProjection, object.matrixWorld))) return;
    hidden.push(object);
    object.visible = false;
  }
  // Batches may be installed or replaced after the cockpit mounts. Restrict
  // discovery to this vehicle and restore only leaves visible on entry.
  return (render: () => void) => {
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    try {
      owner.traverseVisible(visit);
      render();
    } finally {
      for (const mesh of hidden) mesh.visible = true;
      hidden.length = 0;
    }
  };
}
