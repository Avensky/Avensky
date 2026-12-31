import { MeshStandardMaterial, SkinnedMesh, Vector3, type Object3D } from "three";
import { faceMesh, rookDorianRoot } from "./driverFaceRig";
import { acquireSharedFaceGeometry } from "./sharedFaceGeometry";
import { browProfile, browTransform, type BrowProfile } from "./browShape";

// Actor-local metres, +Z toward the viewer. Sample only the expression endpoints
// that move this patch of the face. Never pose the actor or read its live weights.
function pose(mesh: SkinnedMesh, names: string[]) {
  const geometry = mesh.geometry, position = geometry.getAttribute("position");
  const points = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i));
  const delta = new Vector3();
  const eyelid = geometry.morphAttributes.position?.at(-1);
  if (eyelid?.name === "creator-eyelid-fit") {
    for (let i = 0; i < points.length; i++) points[i].add(delta.fromBufferAttribute(eyelid, i));
  }
  for (const name of names) {
    const index = mesh.morphTargetDictionary?.[name];
    const target = index === undefined ? undefined : geometry.morphAttributes.position?.[index];
    if (target) for (let i = 0; i < points.length; i++) points[i].add(delta.fromBufferAttribute(target, i));
  }
  return points;
}

// Bucket the forehead triangles once per pose. Interpolate the frontmost skin at
// the proposed XY, including between the widely spaced vertices of the garage LOD.
function forehead(mesh: SkinnedMesh, names: string[], low: number, high: number) {
  const points = pose(mesh, names), index = mesh.geometry.index;
  const bins = new Map<number, number[]>();
  const cell = (value: number) => Math.floor(value / .005);
  const key = (column: number, row: number) => row * 1024 + column;
  for (let i = 0; i < (index?.count ?? points.length) - 2; i += 3) {
    const a = index ? index.getX(i) : i, b = index ? index.getX(i + 1) : i + 1, c = index ? index.getX(i + 2) : i + 2;
    const p = points[a], q = points[b], r = points[c];
    if (Math.max(p.y, q.y, r.y) < low || Math.min(p.y, q.y, r.y) > high || Math.max(p.z, q.z, r.z) <= 0) continue;
    const right = cell(Math.max(p.x, q.x, r.x)), top = cell(Math.min(high, Math.max(p.y, q.y, r.y)));
    for (let x = cell(Math.min(p.x, q.x, r.x)); x <= right; x++) {
      for (let y = cell(Math.max(low, Math.min(p.y, q.y, r.y))); y <= top; y++) {
        const id = key(x, y);
        let bin = bins.get(id);
        if (!bin) bins.set(id, bin = []);
        bin.push(a, b, c);
      }
    }
  }
  return (x: number, y: number) => {
    const bin = bins.get(key(cell(x), cell(y)));
    let z = -Infinity;
    if (!bin) return z;
    for (let i = 0; i < bin.length; i += 3) {
      const a = points[bin[i]], b = points[bin[i + 1]], c = points[bin[i + 2]];
      const bx = b.x - a.x, by = b.y - a.y, cx = c.x - a.x, cy = c.y - a.y;
      const det = bx * cy - by * cx;
      if (Math.abs(det) < 1e-12) continue;
      const u = ((x - a.x) * cy - (y - a.y) * cx) / det;
      const v = ((y - a.y) * bx - (x - a.x) * by) / det;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1.000001) z = Math.max(z, a.z + u * (b.z - a.z) + v * (c.z - a.z));
    }
    return z;
  };
}

// Fit thickness around the local strand centre, including brows with uneven
// density. Pool both sides into 2 mm bins and interpolate between them.
function centreLine(mesh: SkinnedMesh, vertices: number[]) {
  const position = mesh.geometry.getAttribute("position");
  const sums = new Map<number, { y: number; count: number }>();
  for (const i of vertices) {
    const column = Math.round(Math.abs(position.getX(i)) / .002);
    for (let j = column - 1; j <= column + 1; j++) {
      const bin = sums.get(j) ?? { y: 0, count: 0 };
      bin.y += position.getY(i);
      bin.count++;
      sums.set(j, bin);
    }
  }
  return (x: number) => {
    const column = Math.floor(x / .002);
    const a = sums.get(column)!, b = sums.get(column + 1)!;
    const t = x / .002 - column;
    return (1 - t) * a.y / a.count + t * b.y / b.count;
  };
}

function fitStrands(skin: SkinnedMesh, strands: SkinnedMesh, native: boolean, profile: BrowProfile) {
  const source = strands.geometry, position = source.getAttribute("position"), uv = source.getAttribute("uv");
  const geometry = source.clone(), fitted = geometry.getAttribute("position");
  const vertices: number[] = [];
  for (let i = 0; i < position.count; i++) {
    // Both villagers share the strand atlas. Dorian's brows are their own mesh.
    if (native || uv.getX(i) >= .8) vertices.push(i);
  }
  if (!vertices.length) return geometry;
  const centre = centreLine(strands, vertices);
  for (const i of vertices) {
    const x = position.getX(i), y = position.getY(i);
    const { shift, lift, scale } = browTransform(profile, Math.abs(x));
    fitted.setXY(i, x + Math.sign(x) * shift, y + lift + (scale - 1) * (y - centre(Math.abs(x))));
  }

  const open = native && skin.morphTargetDictionary?.["rook-neutral-eyelids"] !== undefined ? ["rook-neutral-eyelids"] : [];
  const blink = native ? ["eyeBlinkLeft", "eyeBlinkRight"] : ["blink"];
  const raise = native ? ["browInnerUp", "browOuterUpLeft", "browOuterUpRight"] : ["brow"];
  const expressions = native ? [[], raise, ["browDownLeft", "browDownRight"]] : [[], raise];
  // Compute against the *final* XY rather than interpolating old depth values
  // across a change of spacing or thickness. Keep the authored strand relief
  // as the hair moves around the forehead, subject to all expression limits.
  const clearance = .00095;
  const index = source.index;
  const count = index?.count ?? position.count;
  const at = (i: number) => index ? index.getX(i) : i;
  for (const expression of expressions) for (const eyes of [[], blink]) {
    const names = [...open, ...expression, ...eyes];
    if (names.some(name => skin.morphTargetDictionary?.[name] === undefined)) continue;
    const points = pose(strands, names);
    let low = Infinity, high = -Infinity;
    for (const i of vertices) {
      const y = points[i].y;
      points[i].x += fitted.getX(i) - position.getX(i);
      points[i].y += fitted.getY(i) - position.getY(i);
      low = Math.min(low, y, points[i].y);
      high = Math.max(high, y, points[i].y);
    }
    const depth = forehead(skin, names, low, high);
    for (const i of vertices) {
      const { x, y, z } = points[i];
      const target = depth(x, y);
      if (!Number.isFinite(target)) continue;
      if (!expression.length && !eyes.length) {
        const original = depth(position.getX(i), position.getY(i));
        if (Number.isFinite(original)) fitted.setZ(i, position.getZ(i) + target - original);
      }
      fitted.setZ(i, Math.max(fitted.getZ(i), position.getZ(i) + target + clearance - z));
    }
    // Long strand triangles can cut across a convex ridge despite both tips
    // clearing it. Probe only long edges and lift their endpoints together.
    function bridge(a: number, b: number) {
      const p = points[a], q = points[b];
      const dx = q.x - p.x, dy = q.y - p.y;
      const span = Math.max(Math.abs(dx), Math.abs(dy));
      if (span < .0011) return;
      const divisions = Math.ceil(span / .0011);
      const za = p.z + fitted.getZ(a) - position.getZ(a);
      const zb = q.z + fitted.getZ(b) - position.getZ(b);
      let lift = 0;
      for (let step = 1; step < divisions; step++) {
        const t = step / divisions;
        lift = Math.max(lift, depth(p.x + t * dx, p.y + t * dy) + .00075 - (za + t * (zb - za)));
      }
      if (lift > 0) {
        fitted.setZ(a, fitted.getZ(a) + lift);
        fitted.setZ(b, fitted.getZ(b) + lift);
      }
    }
    for (let i = 0; i + 2 < count; i += 3) {
      const a = at(i), b = at(i + 1), c = at(i + 2);
      if (!native && (uv.getX(a) < .8 || uv.getX(b) < .8 || uv.getX(c) < .8)) continue;
      bridge(a, b); bridge(b, c); bridge(c, a);
    }
  }
  geometry.boundingBox = geometry.boundingSphere = null;
  return geometry;
}

/** Sample the current eyelid shape before computing strand clearance. */
export function prepareBrowFit(root: Object3D, native: boolean, profile = browProfile()) {
  const head = native ? rookDorianRoot(root) : faceMesh(root);
  const parts: SkinnedMesh[] = [];
  head?.traverse(mesh => { if (mesh instanceof SkinnedMesh) parts.push(mesh); });
  const skin = parts.find(m => !Array.isArray(m.material) && m.material.name === (native ? "Rook_SkinFace" : "MAT_SkinFace"));
  const strands = parts.find(m => !Array.isArray(m.material) && m.material.name === (native ? "Rook_Brows" : "MAT_LashBrow"));
  if (!skin || !strands || !(strands.material instanceof MeshStandardMaterial) || (!native && !strands.geometry.hasAttribute("uv"))) return;
  if ([skin, strands].some(m => !m.geometry.hasAttribute("position") ||
    (m.geometry.morphAttributes.position?.length && !m.geometry.morphTargetsRelative))) return;
  const source = strands.geometry;
  const key = JSON.stringify(["brows", native, profile, skin.geometry.uuid, skin.morphTargetDictionary, strands.morphTargetDictionary]);
  const lease = acquireSharedFaceGeometry(source, key, () => fitStrands(skin, strands, native, profile));
  strands.geometry = lease.geometry;
  return { material: strands.material, dispose() { strands.geometry = source; lease.release(); } };
}
