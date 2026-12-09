import { Box3, BufferGeometry, BufferAttribute, Matrix4, Vector3 } from "three";
import { MeshBVH } from "three-mesh-bvh";

const identity = new Matrix4();

// Keep authored indices stable across the source and trial. BVH leaf order can change.
export function surface(mesh) {
  const geometry = new BufferGeometry();
  geometry.setIndex(mesh.geometry.index.clone());
  const count = mesh.geometry.attributes.position.count;
  const positions = new BufferAttribute(new Float32Array(3 * count), 3);
  geometry.setAttribute("position", positions);
  const armWeight = new Float32Array(count);
  if (mesh.isSkinnedMesh) {
    const { skinIndex, skinWeight } = mesh.geometry.attributes;
    const arm = mesh.skeleton.bones.map((b) => /^(upperarm|lowerarm|hand|clavicle)/.test(b.name));
    for (let i = 0; i < count; i++)
      for (let j = 0; j < 4; j++) {
        if (arm[skinIndex.getComponent(i, j)]) armWeight[i] += skinWeight.getComponent(i, j);
      }
  }
  const point = new Vector3(),
    bind = new Vector3();
  return {
    mesh,
    geometry,
    update(field, layer) {
      for (let i = 0; i < count; i++) {
        mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
        if (field) field(point, bind.fromBufferAttribute(mesh.geometry.attributes.position, i), layer, armWeight[i]);
        if (!Number.isFinite(point.lengthSq())) throw Error("Nonfinite skinned position");
        positions.setXYZ(i, point.x, point.y, point.z);
      }
      if (!this.tree) this.tree = new MeshBVH(geometry, { indirect: true, maxLeafTris: 3 });
      else this.tree.refit();
    },
  };
}

// Contact includes touching faces. It does not by itself prove visible breakthrough.
export function contacts(a, b) {
  const hits = [];
  a.tree.bvhcast(b.tree, identity, {
    intersectsTriangles(left, right, i, j) {
      if (left.intersectsTriangle(right)) hits.push([a.tree.resolveTriangleIndex(i), b.tree.resolveTriangleIndex(j)]);
      return false;
    },
  });
  return hits;
}

// Both surfaces have already been skinned into the same world frame.
// A refit updates the BVH, but the geometry's cached bounds can be stale.
export function nearestSurface(a, b) {
  b.geometry.boundsTree = b.tree;
  b.geometry.boundingBox = b.tree.getBoundingBox(b.geometry.boundingBox ?? new Box3());
  const other = {};
  const hit = a.tree.closestPointToGeometry(b.geometry, identity, {}, other);
  if (!Number.isFinite(hit?.distance)) throw Error("Missing surface distance");
  return { distance: hit.distance, face: b.tree.resolveTriangleIndex(other.faceIndex) };
}

// Attribute the nearest triangle by its summed skin weights. This is a
// diagnostic for which finger is closest, independent of the IK target.
export function dominantBone(mesh, face) {
  const { skinWeight, skinIndex } = mesh.geometry.attributes;
  const weights = new Map();
  for (let i = 0; i < 3; i++) {
    const vertex = mesh.geometry.index.getX(3 * face + i);
    for (let j = 0; j < 4; j++) {
      const weight = skinWeight.getComponent(vertex, j);
      if (weight <= 0) continue;
      const name = mesh.skeleton.bones[skinIndex.getComponent(vertex, j)].name;
      weights.set(name, (weights.get(name) ?? 0) + weight);
    }
  }
  if (!weights.size) throw Error("Unweighted grip triangle");
  return [...weights].sort((a, b) => b[1] - a[1])[0][0];
}
