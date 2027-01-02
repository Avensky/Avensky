import { mountWorkShell, workShellSource } from "./workShell.ts";
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, InstancedMesh, Mesh, MeshStandardMaterial, SkinnedMesh, Sphere, Vector3,
  type Object3D } from "three";
import { indexFingerprint } from "../damage/roadPartSlices.ts";

// The cab, lamps and both decks share one indexed atlas. The 24 lower
// ramp triangles (4871..4894) alone own vertices 6374..6425 on this export.
export function carrierBody(root: Object3D) {
  const mesh = root.getObjectByName("BigTruck01_BigTruck02_0");
  if (!(mesh instanceof Mesh) || mesh instanceof InstancedMesh || mesh instanceof SkinnedMesh ||
      !(mesh.material instanceof MeshStandardMaterial) || mesh.material.name !== "BigTruck02") return;
  const g: BufferGeometry = workShellSource(mesh.geometry);
  const { position: p, normal: n, uv } = g.attributes;
  if (g.groups.length || g.drawRange.start || !(g.drawRange.count >= 17181) || g.index?.count !== 17181 ||
      !(p instanceof BufferAttribute && n instanceof BufferAttribute) ||
      p.count !== 7800 || p.itemSize !== 3 || n.count !== p.count || n.itemSize !== 3 ||
      uv?.count !== p.count || uv.itemSize !== 2 || indexFingerprint(g) !== 2183887243 ||
      !(Math.abs(p.getX(4312) + 45.82227) < .001 && Math.abs(p.getY(4537) + 277.61826) < .001 &&
        Math.abs(p.getZ(5176) - 307.13702) < .001 && Math.abs(p.getY(2353) - 597.83423) < .001 &&
        Math.abs(uv.getX(4537) * 4096 - 1957.687) < .01 && Math.abs(uv.getY(4312) * 4096 - 436.01) < .01)) return;
  return { mesh, g, p, n };
}

// The export sends the plates through solid blue panels and the ends of
// the guide rails. Clear just those two channels on the working copy. Keep
// the same atlas by interpolating each split edge in every attribute.
function openGuides(g: BufferGeometry) {
  const p = g.attributes.position;
  const extra: { a: number, b: number, t: number, v: Vector3 }[] = [];
  const point = (i: number) => i < p.count ? new Vector3().fromBufferAttribute(p, i) : extra[i-p.count].v;
  const faces = Array.from(g.index!.array);
  for (const face of [2041,2063,2135,2136,2141,2142,4245,4246,4261,4262,4275,4276,4493,4494,4495,4496]) {
    const slotHeight = face >= 2135 && face <= 2142 ? 66.6 : 63.4;
    const start = face * 3;
    let pieces = [faces.slice(start, start+3)];
    for (const side of [-1, 1]) {
      const outside: number[][] = [];
      for (let poly of pieces) {
        for (const distance of [
          (v: Vector3) => side*v.x - 33.5, (v: Vector3) => 87.1 - side*v.x,
          (v: Vector3) => v.y - 387, (v: Vector3) => v.z - 58.1, (v: Vector3) => slotHeight - v.z,
        ]) {
          const keep: number[] = [], inside: number[] = [];
          for (let i = 0; i < poly.length; ++i) {
            const a = poly[i], b = poly[(i+1) % poly.length];
            const d = distance(point(a)), e = distance(point(b));
            if (d <= 0) keep.push(a);
            if (d >= 0) inside.push(a);
            if (d * e < 0) {
              const t = d / (d - e), j = p.count + extra.length;
              extra.push({ a,b,t,v:point(a).clone().lerp(point(b),t) });
              inside.push(j);
              keep.push(j);
            }
          }
          if (keep.length >= 3) outside.push(keep);
          poly = inside;
          if (poly.length < 3) break;
        }
      }
      pieces = outside;
    }
    const replacement: number[] = [];
    for (const poly of pieces) for (let i = 2; i < poly.length; ++i) {
      replacement.push(poly[0],poly[i-1],poly[i]);
    }
    faces.splice(start,3,...replacement.slice(0,3));
    faces.push(...replacement.slice(3));
  }
  const copy = new BufferGeometry();
  for (const [key, attr] of Object.entries(g.attributes)) {
    const size = attr.itemSize;
    const length = (p.count + extra.length)*size;
    // The mirror fit contributes a byte mask on the prepared work model.
    const out = attr.array instanceof Uint8Array ? new Uint8Array(length) : new Float32Array(length);
    out.set(attr.array);
    let offset = attr.count * size;
    for (const {a,b,t} of extra) for (let i = 0; i < size; ++i) {
      out[offset++] = (1-t)*out[size*a+i] + t*out[size*b+i];
    }
    copy.setAttribute(key, new BufferAttribute(out,size));
  }
  copy.setIndex(faces);
  return copy;
}

const first = 6374, end = 6426;
function ease(t: number) {
  const x = Math.max(0, Math.min(t, 1));
  return x * x * (3 - 2 * x);
}

export function carrierEquipment(root: Object3D) {
  const body = carrierBody(root);
  if (!body) return;
  const { mesh, g, p, n } = body;
  if (g !== mesh.geometry || Object.values(g.attributes).some(a => !(a instanceof BufferAttribute) ||
      !(a.array instanceof Float32Array || a.array instanceof Uint8Array) || a.count !== p.count || a.normalized)) return;
  if (!(Math.abs(p.getY(first) - 387.396) < .001 && Math.abs(p.getZ(first) - 63.148) < .001 &&
        Math.abs(p.getX(6400) - 86.882) < .001 && Math.abs(p.getY(6399) - 632.2369) < .001 &&
        Math.abs(p.getY(6425) - 632.2369) < .001 && Math.abs(p.getZ(6425) - 58.3135) < .001)) return;

  // Source centimetres, +Y aft, +Z up. Slide beneath the fixed floor
  // before tipping out of the two pockets. The hinge stays just inside
  // the crossmember (Y 590.21..597.83, slot top Z 66.6).
  const hingeY = 387.41, hingeZ = 60.725, socketY = 596, rise = 3.25;
  const run = p.getY(6425) - hingeY, drop = p.getZ(6425) - hingeZ;
  const ground = -5.9995;
  const pitch = Math.asin((ground - hingeZ - rise) / Math.hypot(run, drop)) - Math.atan2(drop, run);
  let copy: BufferGeometry | undefined, closed = false;
  function release() {
    if (!copy) return;
    if (mesh.geometry === copy) mesh.geometry = g;
    copy.dispose();
    copy = undefined;
  }
  function set(t: number) {
    if (closed || !Number.isFinite(t) || mesh.geometry !== (copy ?? g)) return;
    if (t <= 0) { release(); return; }
    // Preserve the draw and atlas. Only the moving vertices get uploaded
    // after initialisation. Never dispose attributes from the loader cache.
    if (!copy) {
      copy = openGuides(g);
      for (const a of [copy.attributes.position, copy.attributes.normal]) (a as BufferAttribute).setUsage(DynamicDrawUsage);
      copy.computeBoundingBox();
      copy.boundingBox!.max.y = socketY + run + .05;
      copy.boundingBox!.min.z = ground - .01;
      copy.boundingSphere = copy.boundingBox!.getBoundingSphere(new Sphere());
      mountWorkShell(mesh, copy);
    }
    const slide = (socketY - hingeY) * ease(t / .65), tilt = ease((t - .65) / .35);
    const c = Math.cos(pitch * tilt), s = Math.sin(pitch * tilt);
    const pos = copy.attributes.position as BufferAttribute, norm = copy.attributes.normal as BufferAttribute;
    for (let i = first; i < end; ++i) {
      const y = p.getY(i) - hingeY, z = p.getZ(i) - hingeZ;
      pos.setXYZ(i, p.getX(i), hingeY + slide + y*c - z*s, hingeZ + rise*tilt + y*s + z*c);
      norm.setXYZ(i, n.getX(i), n.getY(i)*c - n.getZ(i)*s, n.getY(i)*s + n.getZ(i)*c);
    }
    for (const attr of [pos, norm]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(first * 3, (end - first) * 3);
      attr.needsUpdate = true;
    }
  }
  return {
    label: "Loading ramps", seconds: 5, set,
    stops: [{ name: "Stowed", at: 0 }, { name: "Ground", at: 1 }],
    reset() { closed = true; release(); },
  };
}
