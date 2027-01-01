import { BufferAttribute, type BufferGeometry } from "three";

// The bake welds vertices only within a single signal role. Fit each connected
// lens in its own XY plane, including dual headlights and stacked tail cells.
// Nothing is added to the housing or to the per-frame instance state.
export function fitLensCoordinates(geometry: BufferGeometry) {
  const position = geometry.getAttribute("position"), role = geometry.getAttribute("lensRole");
  const index = geometry.getIndex()!.array;
  const coordinates = new BufferAttribute(new Float32Array(position.count * 2), 2);
  const parent = Uint32Array.from({ length: position.count }, (_, i) => i);
  function root(i: number) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  for (let i = 0; i < index.length; i += 3) {
    const a = root(index[i]);
    parent[root(index[i + 1])] = a;
    parent[root(index[i + 2])] = a;
  }
  const faces = new Map<number, number[]>();
  for (let i = 0; i < index.length; i += 3) {
    const code = role.getX(index[i]);
    if (code !== 1 && code !== 12 && code !== 13 && code !== 4 && code !== 5 && code !== 8 && code !== 9) continue;
    const id = root(index[i]);
    if (!faces.has(id)) faces.set(id, []);
    faces.get(id)!.push(index[i], index[i + 1], index[i + 2]);
  }
  for (const [id, vertices] of faces) {
    const code = role.getX(id);
    let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
    for (const i of vertices) {
      const x = position.getX(i), y = position.getY(i);
      left = Math.min(left, x); right = Math.max(right, x);
      bottom = Math.min(bottom, y); top = Math.max(top, y);
    }
    const cx = (left + right) / 2, cy = (bottom + top) / 2;
    const width = Math.max(.001, right - left), height = Math.max(.001, top - bottom);
    let sx = 1, sy = 1;
    if (code === 1 || code === 12) {
      // A round projector can sit behind a solid cover. An open bezel
      // (Skyline, Sierra) needs the ring to follow the aperture instead.
      const cross = (a: number, b: number) => (position.getX(a) - cx) * (position.getY(b) - cy)
        - (position.getY(a) - cy) * (position.getX(b) - cx);
      let solid = false;
      for (let j = 0; j < vertices.length; j += 3) {
        const a = vertices[j], b = vertices[j + 1], c = vertices[j + 2];
        const ab = cross(a, b), bc = cross(b, c), ca = cross(c, a);
        if (Math.abs(ab + bc + ca) > 1e-10 &&
            (Math.min(ab, bc, ca) >= 0 || Math.max(ab, bc, ca) <= 0)) {
          solid = true;
          break;
        }
      }
      const radius = Math.min(.038, .33 * width, .33 * height);
      sx = .038 / (solid ? radius : .46 * width);
      sy = .038 / (solid ? radius : .46 * height);
    } else if (code === 5) {
      // Fit an integral number of LEDs across each high stop strip.
      sx = Math.max(1, Math.round(width / .019)) / width;
      sy = 2 / height;
    }
    for (const i of vertices) {
      coordinates.setXY(i, (position.getX(i) - (code === 5 ? left : cx)) * sx, (position.getY(i) - cy) * sy);
    }
  }
  return coordinates;
}
