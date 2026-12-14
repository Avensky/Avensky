import { Box3, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, type Frustum } from "three";

const groupSize = 16, capacity = 1024, margin = .05;

// Project the three half-axes of a unit box. Column 0 includes the vertical
// rise of a sloping rail. Destroyed slots can have all three axes collapsed.
export function boxOutsideFrustum(frustum: Frustum, m: Float32Array, slot: number) {
  const i = slot * 16;
  for (const { normal: { x, y, z }, constant } of frustum.planes) {
    const center = x * m[i+12] + y * m[i+13] + z * m[i+14] + constant;
    const reach = .5 * (Math.abs(x * m[i] + y * m[i+1] + z * m[i+2]) +
      Math.abs(x * m[i+4] + y * m[i+5] + z * m[i+6]) +
      Math.abs(x * m[i+8] + y * m[i+9] + z * m[i+10]));
    if (center + reach < -margin) return true;
  }
  return false;
}

// Authored rail runs are consecutive. Keep their order and reject a whole
// group only when its local-space bounds miss the current sensor frustum.
function updateBounds(groups: Box3[], m: Float32Array, count: number) {
  for (let first = 0; first < count; first += groupSize) {
    const box = (groups[first / groupSize] ??= new Box3()).makeEmpty();
    const end = 16 * Math.min(first + groupSize, count);
    for (let i = first * 16; i < end; i += 16) {
      for (let axis = 0; axis < 3; axis++) {
        const j = i + axis;
        const extent = .5 * (Math.abs(m[j]) + Math.abs(m[j+4]) + Math.abs(m[j+8])) + margin;
        box.min.setComponent(axis, Math.min(box.min.getComponent(axis), m[j+12] - extent));
        box.max.setComponent(axis, Math.max(box.max.getComponent(axis), m[j+12] + extent));
      }
    }
  }
}

export function copyBoxSlots(source: InstancedBufferAttribute, target: InstancedBufferAttribute, slots: Uint16Array, count: number) {
  const size = source.itemSize;
  for (let i = 0; i < count; i++) {
    const from = slots[i] * size;
    for (let k = 0; k < size; k++) target.array[i * size + k] = source.array[from + k];
  }
  target.clearUpdateRanges();
  target.addUpdateRange(0, count * size);
  target.needsUpdate = true;
}

function trim(mesh: InstancedMesh, end: number) {
  const count = mesh.count;
  if (end === count) return;
  mesh.count = end;
  return () => { mesh.count = count; };
}

function trimTail(mesh: InstancedMesh, frustum: Frustum, m: Float32Array) {
  const limit = Math.max(0, mesh.count - 2048);
  let end = mesh.count;
  while (end > limit && boxOutsideFrustum(frustum, m, end - 1)) end--;
  return trim(mesh, end);
}

/** The rear mesh owns only its two instance buffers. Keep the source intact
 * for the forward render list, picking, destruction and partial GPU updates. */
export function createRearBoxDraw(mesh: InstancedMesh) {
  const groups: Box3[] = [];
  let slots: Uint16Array | undefined, proxy: InstancedMesh | undefined;
  let matrices: InstancedBufferAttribute | undefined, colors: InstancedBufferAttribute | undefined;
  let version = -1, colorVersion = -1, size = 0, cached = -1;

  function apply(frustum: Frustum) {
    const { count, instanceMatrix, instanceColor } = mesh;
    const m = instanceMatrix.array;
    if (!(m instanceof Float32Array)) return;
    // Small batches and very large custom maps retain the bounded tail scan.
    if (count < 2048 || count > 16384 || !instanceColor || instanceColor.count < count ||
        instanceColor.itemSize !== 3 || !(instanceColor.array instanceof Float32Array) ||
        instanceColor.normalized || !mesh.boundingSphere || mesh.children.length || !mesh.layers.mask) {
      return trimTail(mesh, frustum, m);
    }
    if (matrices !== instanceMatrix || version !== instanceMatrix.version || size !== count) {
      updateBounds(groups, m, count);
      matrices = instanceMatrix;
      version = matrices.version;
      size = count;
      cached = -1;
    }
    slots ??= new Uint16Array(capacity);
    let visible = 0, changed = false;
    for (let first = 0; first < count; first += groupSize) {
      if (!frustum.intersectsBox(groups[first / groupSize])) continue;
      const end = Math.min(first + groupSize, count);
      for (let i = first; i < end; i++) {
        if (boxOutsideFrustum(frustum, m, i)) continue;
        if (visible === capacity) {
          // Never truncate a dense view. The scratch list is now incomplete.
          cached = -1;
          return trimTail(mesh, frustum, m);
        }
        if (slots[visible] !== i) changed = true;
        slots[visible++] = i;
      }
    }
    if (!visible) return trim(mesh, 0);
    if (!proxy) {
      proxy = new InstancedMesh(mesh.geometry, mesh.material, capacity);
      proxy.name = "rear-visible-boxes";
      proxy.instanceMatrix.setUsage(DynamicDrawUsage);
      proxy.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage);
    }
    if (changed || cached !== visible || colors !== instanceColor || colorVersion !== instanceColor.version) {
      copyBoxSlots(instanceMatrix, proxy.instanceMatrix, slots, visible);
      copyBoxSlots(instanceColor, proxy.instanceColor!, slots, visible);
      cached = visible;
      colors = instanceColor;
      colorVersion = colors.version;
    }
    const mask = mesh.layers.mask;
    proxy.count = visible;
    proxy.layers.mask = mask;
    proxy.renderOrder = mesh.renderOrder;
    proxy.receiveShadow = mesh.receiveShadow;
    proxy.frustumCulled = mesh.frustumCulled;
    proxy.boundingSphere = mesh.boundingSphere;
    proxy.matrixWorld.copy(mesh.matrixWorld);
    // A layer mismatch skips this draw but still traverses its identity child.
    // The caller restores the source even when the nested render throws.
    const child = proxy;
    mesh.add(child);
    mesh.layers.mask = 0;
    return () => { mesh.layers.mask = mask; child.removeFromParent(); };
  }

  return { apply, dispose() { proxy?.dispose(); proxy = undefined; } };
}
