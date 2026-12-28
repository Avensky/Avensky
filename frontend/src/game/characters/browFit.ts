import { Float32BufferAttribute, MathUtils, MeshStandardMaterial, SkinnedMesh, Vector3, type Object3D } from "three";
import { faceMesh, rookDorianRoot } from "./driverFaceRig";
import { acquireSharedFaceGeometry } from "./sharedFaceGeometry";
import { browLift } from "./browStyle";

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

function fitStrands(skin: SkinnedMesh, strands: SkinnedMesh, native: boolean) {
  const source = strands.geometry, position = source.getAttribute("position"), uv = source.getAttribute("uv");
  const fit = new Float32BufferAttribute(new Float32Array(position.count * 4), 4);
  const vertices: number[] = [];
  for (let i = 0; i < position.count; i++) {
    // Both villagers share the strand atlas. Dorian's brows are their own mesh.
    if (!native && uv.getX(i) < .8) continue;
    const x = Math.abs(position.getX(i));
    fit.setX(i, MathUtils.smoothstep(x, .009, .036) * (1 - MathUtils.smoothstep(x, .041, .054)));
    // Retain Dorian's original arch slope where clear. The villagers' longer
    // cards bridge several skin triangles and need their full initial depth.
    if (native) fit.setZ(i, -.25 * browLift.arched * fit.getX(i));
    vertices.push(i);
  }

  const open = native && skin.morphTargetDictionary?.["rook-neutral-eyelids"] !== undefined ? ["rook-neutral-eyelids"] : [];
  const blink = native ? ["eyeBlinkLeft", "eyeBlinkRight"] : ["blink"];
  const raise = native ? ["browInnerUp", "browOuterUpLeft", "browOuterUpRight"] : ["brow"];
  const expressions = native ? [[], raise, ["browDownLeft", "browDownRight"]] : [[], raise];
  const lifts = [0, browLift.arched, browLift.straight];
  // Allow for skin curvature between adjacent strand vertices, in metres.
  const clearance = .0008;
  for (const expression of expressions) for (const eyes of [[], blink]) {
    const names = [...open, ...expression, ...eyes];
    if (names.some(name => skin.morphTargetDictionary?.[name] === undefined)) continue;
    const points = pose(strands, names);
    let low = Infinity, high = -Infinity;
    for (const i of vertices) {
      low = Math.min(low, points[i].y);
      high = Math.max(high, points[i].y);
    }
    const depth = forehead(skin, names, low + browLift.straight, high + browLift.arched);
    for (const i of vertices) {
      const { x, y, z } = points[i];
      for (let j = 0; j < lifts.length; j++) {
        const required = depth(x, y + lifts[j] * fit.getX(i)) + clearance - z;
        const offset = i * 4 + j + 1;
        fit.array[offset] = Math.max(fit.array[offset], required);
      }
    }
  }
  return source.clone().setAttribute("browFit", fit);
}

/** Sample the current eyelid shape before computing strand clearance. */
export function prepareBrowFit(root: Object3D, native: boolean) {
  const head = native ? rookDorianRoot(root) : faceMesh(root);
  const parts: SkinnedMesh[] = [];
  head?.traverse(mesh => { if (mesh instanceof SkinnedMesh) parts.push(mesh); });
  const skin = parts.find(m => !Array.isArray(m.material) && m.material.name === (native ? "Rook_SkinFace" : "MAT_SkinFace"));
  const strands = parts.find(m => !Array.isArray(m.material) && m.material.name === (native ? "Rook_Brows" : "MAT_LashBrow"));
  if (!skin || !strands || !(strands.material instanceof MeshStandardMaterial) || (!native && !strands.geometry.hasAttribute("uv"))) return;
  if ([skin, strands].some(m => !m.geometry.hasAttribute("position") ||
    (m.geometry.morphAttributes.position?.length && !m.geometry.morphTargetsRelative))) return;
  const source = strands.geometry;
  const key = JSON.stringify(["brows", native, skin.geometry.uuid, skin.morphTargetDictionary, strands.morphTargetDictionary]);
  const lease = acquireSharedFaceGeometry(source, key, () => fitStrands(skin, strands, native));
  strands.geometry = lease.geometry;
  return { material: strands.material, dispose() { strands.geometry = source; lease.release(); } };
}
