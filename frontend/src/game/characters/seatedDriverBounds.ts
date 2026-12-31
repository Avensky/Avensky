import {
  AttachedBindMode, Box3, Frustum, Matrix4, Mesh, MeshStandardMaterial, SkinnedMesh, Vector3,
  type BufferAttribute, type InterleavedBufferAttribute, type Object3D, type PerspectiveCamera, type Plane, type Skeleton,
} from "three";
import { sidePreparation } from "../../vehicles/cockpit/sidePreparation.ts";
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

function knownSurface(mesh: Mesh): mesh is Mesh<import("three").BufferGeometry, MeshStandardMaterial> {
  const prepared = surfaces.get(mesh);
  if (!prepared || mesh.material !== prepared.material || prepared.material.onBeforeCompile !== prepared.compile ||
      prepared.material.displacementMap || mesh.morphTargetInfluences?.some(value => value !== 0)) return false;
  return true;
}

function surfaceBounds(mesh: Mesh) {
  if (!knownSurface(mesh)) return;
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

type Attribute = BufferAttribute | InterleavedBufferAttribute;
const version = (a: Attribute) => ("data" in a ? a.data : a).version;

// A single box across the entire bind pose is much too wide for a side lens.
// Bound only the vertices actually influenced by each bone. At every pose,
// normalized skinning is a convex combination of those transformed positions.
function* bindSideBounds(position: Attribute, ids: Attribute, weights: Attribute) {
  const pv = version(position), iv = version(ids), wv = version(weights);
  const joints = new Map<number, Box3>(), point = new Vector3();
  if (ids.itemSize !== 4 || weights.itemSize !== 4 ||
      ids.count !== position.count || weights.count !== position.count) return;
  for (let i = 0; i < position.count; i++) {
    if ((i & 255) === 0) yield;
    point.fromBufferAttribute(position, i);
    let total = 0;
    for (let j = 0; j < 4; j++) {
      const w = weights.getComponent(i, j);
      if (w === 0) continue;
      const id = ids.getComponent(i, j);
      if (!(w > 0) || !Number.isInteger(id)) return;
      total += w;
      let box = joints.get(id);
      if (!box) { box = new Box3(); joints.set(id, box); }
      box.expandByPoint(point);
    }
    if (!(Math.abs(total - 1) < .0001)) return;
  }
  return {
    joints,
    matches: (p: Attribute, i: Attribute, w: Attribute) => p === position && i === ids && w === weights &&
      pv === version(p) && iv === version(i) && wv === version(w),
  };
}

type JointBounds = ReturnType<typeof bindSideBounds> extends Generator<void, infer T> ? NonNullable<T> : never;
const sideBounds = new WeakMap<SkinnedMesh, JointBounds>();

function* prepareSideDriver(root: Object3D) {
  const parts: SkinnedMesh[] = [];
  root.traverse(node => { if (node instanceof SkinnedMesh && surfaces.has(node)) parts.push(node); });
  for (const node of parts) {
    const { position, skinIndex, skinWeight } = node.geometry.attributes;
    if (!position || !skinIndex || !skinWeight || position.itemSize !== 3 ||
        sideBounds.get(node)?.matches(position, skinIndex, skinWeight)) continue;
    const bounds = yield* bindSideBounds(position, skinIndex, skinWeight);
    if (bounds) sideBounds.set(node, bounds);
  }
}

function sideDriver(root: Object3D) {
  const projection = new Matrix4(), frame = new Matrix4(), bone = new Matrix4(), clip = new Matrix4();
  const center = new Vector3(), frustum = new Frustum(), hidden: SkinnedMesh[] = [];
  let plane: Plane, scale: number;
  function visit(node: Object3D) {
    if (!(node instanceof SkinnedMesh) || node.children.length || node.bindMode !== AttachedBindMode ||
        !node.skeleton || !knownSurface(node)) return;
    const { position, skinIndex, skinWeight } = node.geometry.attributes;
    if (!position || !skinIndex || !skinWeight || position.itemSize !== 3) return;
    const bounds = sideBounds.get(node);
    if (!bounds?.matches(position, skinIndex, skinWeight)) return;
    // Only the lower outfit and sleeves can move vertices after skinning.
    // The other registered shaders alter shading, including facial details.
    const drape = node.name === "CLOTH_ARMS_SLEEVES" || node.material.name === "MAT_ClothLower" ||
      ["skirt", "underskirt", "sleeves"].includes(node.userData.clothingPiece);
    const allowance = (drape ? .5 : .01) * scale + .002;
    frame.multiplyMatrices(node.matrixWorld, node.bindMatrixInverse);
    const n = plane.normal;
    for (const [index, { min, max }] of bounds.joints) {
      const joint = node.skeleton.bones[index], inverse = node.skeleton.boneInverses[index];
      if (!joint || !inverse) return;
      bone.multiplyMatrices(joint.matrixWorld, inverse).multiply(node.bindMatrix);
      const e = clip.multiplyMatrices(frame, bone).elements;
      const x = n.x * e[0] + n.y * e[1] + n.z * e[2];
      const y = n.x * e[4] + n.y * e[5] + n.z * e[6];
      const z = n.x * e[8] + n.y * e[9] + n.z * e[10];
      const farthest = n.x * e[12] + n.y * e[13] + n.z * e[14] + plane.constant +
        x * (x > 0 ? max.x : min.x) + y * (y > 0 ? max.y : min.y) + z * (z > 0 ? max.z : min.z);
      if (!(farthest < -allowance)) return;
    }
    hidden.push(node);
    node.visible = false;
  }
  return <T>(camera: PerspectiveCamera, render: () => T): T => {
    if (!root.parent) return render();
    const [left, right] = frustum.setFromProjectionMatrix(projection.multiplyMatrices(
      camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth).planes;
    center.setFromMatrixPosition(root.parent.matrixWorld);
    plane = left.distanceToPoint(center) < right.distanceToPoint(center) ? left : right;
    const e = root.parent.matrixWorld.elements, n = plane.normal;
    scale = Math.hypot(n.x * e[0] + n.y * e[1] + n.z * e[2], n.x * e[4] + n.y * e[5] + n.z * e[6],
      n.x * e[8] + n.y * e[9] + n.z * e[10]);
    try { root.traverseVisible(visit); return render(); }
    finally { for (const mesh of hidden) mesh.visible = true; hidden.length = 0; }
  };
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
  const drawSide = sideDriver(root);
  function withRearDriver<T>({ camera, resources, side }: RearDriverView, render: () => T): T {
    if (!side && !behind(camera)) return render();
    if (!prepared.has(resources)) {
      const result = render();
      prepared.add(resources);
      return result;
    }
    if (side) return drawSide(camera, render);
    root.visible = false;
    try { return render(); }
    finally { root.visible = true; }
  }
  return Object.assign(withRearDriver, { warmSide: sidePreparation(prepareSideDriver(root)) });
}
