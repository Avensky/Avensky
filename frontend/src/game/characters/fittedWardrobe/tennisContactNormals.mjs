import { MathUtils, Quaternion, Vector3 } from 'three';

function shadingWeight(x, y, z) {
  const side = Math.abs(x);
  const armhole = MathUtils.smoothstep(side, .085, .115) * (1 - MathUtils.smoothstep(side, .225, .28))
    * MathUtils.smoothstep(y, 1.145, 1.19) * (1 - MathUtils.smoothstep(y, 1.32, 1.375));
  const skirt = MathUtils.smoothstep(z, .012, .055) * (1 - MathUtils.smoothstep(side, .12, .17))
    * MathUtils.smoothstep(y, .75, .82) * (1 - MathUtils.smoothstep(y, 1.00, 1.04));
  return Math.max(armhole, skirt);
}

// Rotate the authored normals with the fitted cloth. Across a UV seam identical
// position and normal pairs share the same rotation. A folded edge keeps its crease.
export function tennisContactNormals(source, fitted) {
  const position = source.getAttribute('position'), normal = source.getAttribute('normal');
  const fit = fitted.getAttribute('position'), output = fitted.getAttribute('normal');
  if (!source.index || !normal || !output) return;
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), faceNormal = new Vector3();
  const rotation = new Quaternion();
  function faceArea(attribute, i, j, k, target) {
    a.fromBufferAttribute(attribute, i);
    b.fromBufferAttribute(attribute, j).sub(a);
    c.fromBufferAttribute(attribute, k).sub(a);
    return target.crossVectors(b, c);
  }

  const seam = new Map(), groups = new Map(), incident = new Map();
  for (const i of new Set(source.index.array)) {
    a.fromBufferAttribute(position, i);
    const weight = shadingWeight(a.x, a.y, a.z);
    if (!weight) continue;
    b.fromBufferAttribute(normal, i);
    const key = [a.x, a.y, a.z, b.x, b.y, b.z].map(v => Math.round(v * 1e5)).join(',');
    let g = seam.get(key);
    if (!g) {
      g = { vertices: [], weight, original: new Vector3(), sum: new Vector3(), direction: new Vector3() };
      seam.set(key, g);
    }
    g.vertices.push(i);
    groups.set(i, g);
  }
  for (let n = 0; n < source.index.count; n += 3) {
    const i = source.index.getX(n), j = source.index.getX(n + 1), k = source.index.getX(n + 2);
    const corners = [groups.get(i), groups.get(j), groups.get(k)].filter(Boolean);
    if (!corners.length) continue;
    const area = faceArea(position, i, j, k, new Vector3());
    if (area.lengthSq() < 1e-20) continue;
    const face = { i, j, k, corners, area };
    for (const g of corners) g.original.add(area);
    for (const index of [i, j, k]) {
      let faces = incident.get(index);
      if (!faces) incident.set(index, faces = []);
      faces.push(face);
    }
  }
  for (const g of seam.values()) g.direction.copy(g.original).normalize();
  const faces = new Set(), changed = new Set();
  return {
    reset() {
      if (!changed.size) return;
      for (const g of changed) for (const i of g.vertices) {
        a.fromBufferAttribute(normal, i);
        output.setXYZ(i, a.x, a.y, a.z);
      }
      changed.clear();
      output.needsUpdate = true;
    },
    apply(moved) {
      faces.clear();
      for (const i of moved) {
        const adjacent = incident.get(i);
        if (adjacent) for (const face of adjacent) faces.add(face);
      }
      for (const face of faces) {
        faceArea(fit, face.i, face.j, face.k, faceNormal).sub(face.area);
        for (const g of face.corners) {
          if (!changed.has(g)) { g.sum.copy(g.original); changed.add(g); }
          g.sum.add(faceNormal);
        }
      }
      for (const g of changed) {
        if (g.direction.lengthSq() < .5 || g.sum.lengthSq() < 1e-20) continue;
        rotation.setFromUnitVectors(g.direction, g.sum.normalize());
        for (const i of g.vertices) {
          a.fromBufferAttribute(normal, i);
          b.copy(a).applyQuaternion(rotation);
          a.lerp(b, g.weight).normalize();
          output.setXYZ(i, a.x, a.y, a.z);
        }
      }
      if (changed.size) output.needsUpdate = true;
    },
  };
}
