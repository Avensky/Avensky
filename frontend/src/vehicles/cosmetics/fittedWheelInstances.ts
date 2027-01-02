import { DynamicDrawUsage, InstancedMesh, Matrix4, type Mesh, type Object3D } from "three";

// Three's instanced normal transform supports non-uniform scale but neither
// reflections nor shear. Keep those corners on their original Mesh instead.
function supported(matrix: Matrix4) {
  const m = matrix.elements;
  const x = m[0]**2 + m[1]**2 + m[2]**2;
  const y = m[4]**2 + m[5]**2 + m[6]**2;
  const z = m[8]**2 + m[9]**2 + m[10]**2;
  const determinant = matrix.determinant();
  return determinant > 0 && determinant * determinant >= x * y * z * (1 - 1e-10);
}

function makeBatch(root: Object3D, wheels: Mesh[]) {
  const first = wheels[0], mask = first.layers.mask;
  const batch = new InstancedMesh(first.geometry, first.material, wheels.length);
  batch.name = "Fitted wheel instances";
  batch.layers.mask = mask;
  batch.castShadow = first.castShadow;
  batch.receiveShadow = first.receiveShadow;
  batch.renderOrder = first.renderOrder;
  batch.instanceMatrix.setUsage(DynamicDrawUsage);
  batch.count = 0;
  const local = new Matrix4();
  function sync() {
    let count = 0, changed = false;
    for (const wheel of wheels) {
      // Keep the original rolling nodes for steering, suspension, wheel
      // inspection and animations. Only suppress their individual draws.
      let node: Object3D | null = wheel, visible = true;
      local.identity();
      while (node && node !== root) {
        visible &&= node.visible;
        local.premultiply(node.matrix);
        node = node.parent;
      }
      if (!node || wheel.geometry !== batch.geometry || wheel.material !== batch.material ||
          !supported(local)) {
        wheel.layers.mask = mask;
        continue;
      }
      wheel.layers.disableAll();
      if (!visible) continue;
      // Avoid dirtying the GPU buffer for a stationary garage or a moving
      // vehicle whose wheels haven't moved relative to its presentation.
      const array = batch.instanceMatrix.array;
      for (let i = 0; i < 16; i++) {
        if (array[16 * count + i] !== Math.fround(local.elements[i])) {
          batch.setMatrixAt(count, local);
          changed = true;
          break;
        }
      }
      count++;
    }
    if (!changed && count === batch.count) return;
    batch.count = count;
    if (changed) batch.instanceMatrix.needsUpdate = true;
    batch.computeBoundingSphere();
    if (batch.boundingBox) batch.computeBoundingBox();
  }

  // Append after the four carriers. Their matrices have been updated at
  // this point in the scene traversal, before culling and shadow passes.
  batch.updateMatrixWorld = force => {
    InstancedMesh.prototype.updateMatrixWorld.call(batch, force);
    sync();
  };
  batch.updateWorldMatrix = (parents, children) => {
    InstancedMesh.prototype.updateWorldMatrix.call(batch, parents, children);
    sync();
  };
  root.add(batch);
  batch.updateWorldMatrix(false, false);
  return () => {
    batch.removeFromParent();
    batch.dispose(); // Only the instance buffer. The fitting owns the geometry and materials.
    for (const wheel of wheels) wheel.layers.mask = mask;
  };
}

/** Only generated, opaque replacements with identical owned assets can
 * share a draw. Never infer equivalence from a donor's name or position. */
export function instanceFittedWheels(root: Object3D, wheels: Mesh[]) {
  const groups: Mesh[][] = [];
  for (const wheel of wheels) {
    if (!Array.isArray(wheel.material) || wheel.material.some(m => m.transparent)) continue;
    const group = groups.find(([first]) => wheel.geometry === first.geometry && wheel.material === first.material &&
      wheel.layers.mask === first.layers.mask && wheel.castShadow === first.castShadow &&
      wheel.receiveShadow === first.receiveShadow && wheel.renderOrder === first.renderOrder);
    if (group) group.push(wheel);
    else groups.push([wheel]);
  }
  const releases = groups.filter(group => group.length > 1).map(group => makeBatch(root, group));
  return () => releases.forEach(release => release());
}
