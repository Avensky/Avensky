import { Mesh, Quaternion, type BufferGeometry, type Object3D } from "three";

// The stock export combines both sides in each draw, including the two
// covers attached at setup. Only the covers have a translated local origin.
// The shared hinge still owns normal raising, lowering and high-beam flashes.
const identity = new Quaternion();
const draws = [
  ["Plane021", 5966, 31530],
  ["Plane021_1", 1190, 6684],
  ["Plane021_2", 1380, 7212],
  ["HeadlightLenses", 4248, 24192],
] as const;

function part(pivot: Object3D, [name, vertices, indices]: typeof draws[number]) {
  const mesh = pivot.getObjectByName(name);
  if (!(mesh instanceof Mesh) || mesh.parent !== pivot) return;
  const source: BufferGeometry = mesh.geometry;
  const { position, normal } = source.attributes;
  if (source.index?.count !== indices || position?.count !== vertices || normal?.count !== vertices ||
      source.groups.length || source.hasAttribute("tangent") || mesh.quaternion.angleTo(identity) > .00001 ||
      Math.max(Math.abs(mesh.scale.x - 1), Math.abs(mesh.scale.y - 1), Math.abs(mesh.scale.z - 1)) > .00001) return;
  const offset = mesh.position;
  let copy: BufferGeometry | undefined;
  return {
    set(left: number, right: number) {
      if (!left && !right) {
        if (mesh.geometry === copy) mesh.geometry = source;
        return;
      }
      // Allocate only on the first wink. Preserve indices, paint selection
      // and the number of draws. Always sample the original resting geometry.
      copy ??= source.clone();
      const p = copy.attributes.position, n = copy.attributes.normal;
      const lc = Math.cos(left), ls = Math.sin(left), rc = Math.cos(right), rs = Math.sin(right);
      for (let i = 0; i < vertices; i++) {
        const positive = position.getX(i) + offset.x > 0;
        const c = positive ? lc : rc, s = positive ? ls : rs;
        const y = position.getY(i) + offset.y, z = position.getZ(i) + offset.z;
        p.setY(i, c * y - s * z - offset.y);
        p.setZ(i, s * y + c * z - offset.z);
        const ny = normal.getY(i), nz = normal.getZ(i);
        n.setY(i, c * ny - s * nz);
        n.setZ(i, s * ny + c * nz);
      }
      p.needsUpdate = n.needsUpdate = true;
      copy.boundingBox = copy.boundingSphere = null;
      mesh.geometry = copy;
    },
    dispose() {
      if (mesh.geometry === copy) mesh.geometry = source;
      copy?.dispose();
    },
  };
}

export function fitAe86Wink(pivot: Object3D) {
  const parts = draws.map(draw => part(pivot, draw));
  if (parts.some(p => !p)) return;
  let a = 0, b = 0;
  return {
    // Radians in the existing X hinge frame. Positive X is the left lid.
    set(left: number, right: number) {
      if (a === left && b === right || !Number.isFinite(left) || !Number.isFinite(right)) return;
      a = left;
      b = right;
      for (const p of parts) p!.set(left, right);
    },
    dispose() {
      for (const p of parts.splice(0)) p!.dispose();
    },
  };
}
