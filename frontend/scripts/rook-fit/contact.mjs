import { BufferGeometry, BufferAttribute, Matrix4, Vector3 } from "three";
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
