import {
  AttachedBindMode, Box3, Matrix4, Mesh, MeshStandardMaterial, SkinnedMesh, Vector3,
  type BufferAttribute, type InterleavedBufferAttribute, type Object3D, type PerspectiveCamera, type Skeleton,
} from "three";
import type { RearDriverView } from "../../vehicles/drivers/driverEye";

// Only the bundled outfit has a measured shader envelope. Replaced materials
// and newly attached gear use the ordinary render path.
const surfaces = new WeakMap<Mesh, { material: MeshStandardMaterial; compile: MeshStandardMaterial["onBeforeCompile"] }>();
const boxes = new WeakMap<BufferAttribute | InterleavedBufferAttribute, { version: number; box: Box3 }>();

export function registerBundledDriverSurfaces(root: Object3D) {
  root.traverse(mesh => {
    if (mesh instanceof Mesh && mesh.material instanceof MeshStandardMaterial)
      surfaces.set(mesh, { material: mesh.material, compile: mesh.material.onBeforeCompile });
  });
}

function surfaceBounds(mesh: Mesh) {
  const prepared = surfaces.get(mesh);
  if (!prepared || mesh.material !== prepared.material || prepared.material.onBeforeCompile !== prepared.compile ||
      prepared.material.displacementMap || mesh.morphTargetInfluences?.some(value => value !== 0)) return;
  // Equipping the bonnet substitutes its fitted geometry. Cache the actual
  // position stream, including interleaved GLTF buffers, rather than the mesh.
  const position = mesh.geometry.getAttribute("position");
  if (!position || position.itemSize !== 3) return;
  const version = ("data" in position ? position.data : position).version;
  const cached = boxes.get(position);
  if (cached && cached.version === version) return cached.box;
  const box = new Box3(), point = new Vector3();
  for (let i = 0; i < position.count; i++) box.expandByPoint(point.fromBufferAttribute(position, i));
  boxes.set(position, { version, box });
  return box;
}

/** Attached skinning blends bone transforms of the same bind-space point.
 * If even the nearest corner of the combined box stays behind the sensor
 * under EVERY bone, every normalized, nonnegative blend stays behind it too.
 * No CPU skinning, pose cache or vertex scan on subsequent captures. */
export function createRearDriverMask(root: Object3D) {
  const parent = root.parent;
  const bind = new Box3(), box = new Box3(), transform = new Matrix4();
  let skeleton: Skeleton | undefined, safe = false, clearance = 0;
  function visit(node: Object3D) {
    if (!safe || node.type === "Group" || node.type === "Bone" || node.type === "Object3D") return;
    if (!(node instanceof Mesh)) { safe = false; return; }
    const bounds = surfaceBounds(node);
    if (!bounds || bounds.isEmpty()) { safe = false; return; }
    if (node instanceof SkinnedMesh) {
      if (node.bindMode !== AttachedBindMode || !node.skeleton || (skeleton && skeleton !== node.skeleton)) {
        safe = false; return;
      }
      skeleton = node.skeleton;
      bind.union(box.copy(bounds).applyMatrix4(node.bindMatrix));
    } else {
      transform.multiplyMatrices(inverse, node.matrixWorld);
      safe = box.copy(bounds).applyMatrix4(transform).min.z > clearance;
    }
  }
  const inverse = new Matrix4();
  function behind(camera: PerspectiveCamera) {
    if (!root.visible || !parent || root.parent !== parent) return false;
    inverse.copy(camera.matrixWorldInverse);
    // The sleeve shader pulls cuffs toward the arm within 38 cm. Reserve
    // 50 cm in vehicle units, including a pitched or scaled seat frame.
    const e = transform.multiplyMatrices(inverse, parent.matrixWorld).elements;
    clearance = .5 * Math.hypot(e[2], e[6], e[10]) + .001;
    bind.makeEmpty(); safe = true; skeleton = undefined;
    root.traverseVisible(visit);
    return safe && behindBones(skeleton);
  }
  function behindBones(rig?: Skeleton) {
    if (!rig?.bones.length || rig.bones.length !== rig.boneInverses.length || bind.isEmpty()) return false;
    for (let i = 0; i < rig.bones.length; i++) {
      transform.multiplyMatrices(inverse, rig.bones[i].matrixWorld).multiply(rig.boneInverses[i]);
      if (!(box.copy(bind).applyMatrix4(transform).min.z > clearance)) return false;
    }
    return true;
  }
  // Preserve the ordinary first capture. It uploads head textures and buffers
  // under the entry cover, before first use in chase or recovery. Compiling
  // the canvas shaders alone does not upload these resources.
  const prepared = new WeakSet<object>();
  return function withRearDriver<T>({ camera, resources }: RearDriverView, render: () => T): T {
    if (!behind(camera)) return render();
    if (!prepared.has(resources)) {
      const result = render();
      prepared.add(resources);
      return result;
    }
    root.visible = false;
    try { return render(); }
    finally { root.visible = true; }
  };
}
