import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3, type Box3, type Mesh, type Object3D } from "three";

// A tensioned strap follows the top of the skin, bridging vents and recesses.
// Sample the actual indexed triangles once when the server confirms the tie.
export function mountHoodStrap(root: Object3D, meshes: Mesh[], bounds: Box3) {
  const z = bounds.min.z + (bounds.max.z - bounds.min.z) * .76;
  const section: Vector3[] = [];
  const into = new Matrix4(), inverse = root.matrixWorld.clone().invert();
  const triangle = [new Vector3(), new Vector3(), new Vector3()];
  for (const mesh of meshes) {
    into.multiplyMatrices(inverse, mesh.matrixWorld);
    const geometry = mesh.geometry, p = geometry.attributes.position, index = geometry.index;
    const { start, count } = geometry.drawRange;
    const end = Math.min(index?.count ?? p.count, start + count);
    for (let i = start; i + 2 < end; i += 3) {
      for (let j = 0; j < 3; j++) triangle[j].fromBufferAttribute(p, index?.getX(i + j) ?? i + j).applyMatrix4(into);
      for (let j = 0; j < 3; j++) {
        const a = triangle[j], b = triangle[(j + 1) % 3];
        if ((a.z < z) !== (b.z < z)) section.push(a.clone().lerp(b, (z - a.z) / (b.z - a.z)));
      }
    }
  }
  const top: Vector3[] = [];
  for (const c of section.sort((a,b) => a.x - b.x || b.y - a.y)) {
    if (top.length && c.x - top[top.length - 1].x < .001) continue;
    while (top.length >= 2) {
      const a = top[top.length - 2], b = top[top.length - 1];
      if ((b.y - a.y) * (c.x - b.x) > (c.y - b.y) * (b.x - a.x)) break;
      top.pop();
    }
    top.push(c);
  }
  if (top.length < 2) return;
  const left = top[0], right = top[top.length - 1];
  top.unshift(left.clone().add(new Vector3(-.006, -.065, 0)));
  top.push(right.clone().add(new Vector3(.006, -.065, 0)));
  const strap = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial({ roughness: .76 }), top.length);
  strap.name = "hood-tie-down";
  strap.raycast = () => {};
  const webbing = new Color(0xe67620), clasp = new Color(0x34373b);
  const mat = new Matrix4(), scale = new Vector3();
  const buckleX = left.x + (right.x - left.x) * .28;
  for (let i = 1; i < top.length; i++) {
    const a = top[i - 1], b = top[i];
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    mat.makeRotationZ(angle).scale(scale.set(a.distanceTo(b) + .002, .006, .04));
    mat.setPosition((a.x + b.x) / 2, (a.y + b.y) / 2 + .007, z);
    strap.setMatrixAt(i - 1, mat);
    strap.setColorAt(i - 1, webbing);
    if (a.x <= buckleX && b.x > buckleX) {
      mat.makeRotationZ(angle).scale(scale.set(.092, .021, .054));
      mat.setPosition(buckleX, a.y + (buckleX - a.x) * Math.tan(angle) + .015, z);
      strap.setMatrixAt(top.length - 1, mat);
      strap.setColorAt(top.length - 1, clasp);
    }
  }
  root.add(strap);
  return () => {
    strap.removeFromParent();
    strap.dispose();
    strap.geometry.dispose();
    strap.material.dispose();
  };
}
