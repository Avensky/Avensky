import { BufferGeometry, Float32BufferAttribute, Matrix4, Triangle, Uint8BufferAttribute,
  Vector3, type Object3D } from "three";
import { carrierBody } from "./carrierEquipment.ts";

// Clip each projector aperture to the triangles of the curved bumper.
// A single flat disk would pass through the outer reflector on both sides.
function aperture(a: Vector3, b: Vector3, c: Vector3, u: number, v: number, rx: number, ry: number) {
  let polygon = Array.from({ length: 12 }, (_, i) => {
    const angle = i * Math.PI / 6;
    return new Vector3(u + rx * Math.cos(angle), v + ry * Math.sin(angle), 0);
  });
  const area = (p: Vector3, q: Vector3, x: Vector3) => (q.x-p.x)*(x.y-p.y) - (q.y-p.y)*(x.x-p.x);
  const sign = Math.sign(area(a,b,c));
  if (!sign) return [];
  for (const [p,q] of [[a,b],[b,c],[c,a]]) {
    const next: Vector3[] = [];
    for (let i = 0; i < polygon.length; ++i) {
      const start = polygon[i], stop = polygon[(i+1) % polygon.length];
      const d = sign * area(p,q,start), e = sign * area(p,q,stop);
      if (d >= 0) next.push(start);
      if (d * e < 0) next.push(start.clone().lerp(stop, d / (d - e)));
    }
    polygon = next;
  }
  return polygon;
}

export function measureCarrierLamps(root: Object3D) {
  const body = carrierBody(root);
  if (!body) return;
  const { mesh, g, p } = body;
  mesh.updateWorldMatrix(true, false);
  const frame = root.parent ? root.parent.matrixWorld.clone().invert() : new Matrix4();
  frame.multiply(mesh.matrixWorld);
  const point = (i: number) => new Vector3().fromBufferAttribute(p, i);
  // Reject a different unit scale, facing, or mount.
  if (!(point(4537).applyMatrix4(frame).distanceTo(new Vector3(.45822,.55853,4.48992)) < .002 &&
        point(2353).applyMatrix4(frame).distanceTo(new Vector3(.8736,.75459,-4.2646)) < .002)) return;

  const index = g.index!, uv = g.attributes.uv;
  const xyz: number[] = [], roles: number[] = [], faces: number[] = [];
  const vertices = new Map<string, number>();
  function vertex(role: number, v: Vector3) {
    const key = [role, Math.round(v.x*10000), Math.round(v.y*10000), Math.round(v.z*10000)].join("/");
    const found = vertices.get(key);
    if (found !== undefined) return found;
    const id = roles.length;
    vertices.set(key, id);
    xyz.push(...v.applyMatrix4(frame).toArray());
    roles.push(role);
    return id;
  }
  function fan(role: number, polygon: Vector3[]) {
    const ids = polygon.map(v => vertex(role,v));
    for (let i = 2; i < ids.length; i++) {
      const a = ids[0], b = ids[i-1], c = ids[i];
      if (a !== b && a !== c && b !== c) faces.push(a,b,c);
    }
  }
  function cells(role: number, start: number, count: number) {
    for (let i = 3*start; i < 3*(start+count); ++i) faces.push(vertex(role, point(index.getX(i))));
  }
  function bulb(role: number, start: number, count: number, x: number, y: number, rx: number, ry: number) {
    const before = faces.length;
    for (let t = start; t < start + count; ++t) {
      const ids = [0,1,2].map(j => index.getX(3*t+j));
      const [a,b,c] = ids.map(i => new Vector3(4096*uv.getX(i),4096*uv.getY(i),0));
      const [A,B,C] = ids.map(point);
      const ring = aperture(a,b,c,x,y,rx,ry);
      if (ring.length < 3) continue;
      fan(role, ring.map(v => {
        const weights = Triangle.getBarycoord(v,a,b,c,new Vector3())!;
        return A.clone().multiplyScalar(weights.x).addScaledVector(B,weights.y).addScaledVector(C,weights.z);
      }));
    }
    return faces.length - before >= 30;
  }

  // The two halves of the baked 4096 atlas have distinct UV offsets.
  for (const left of [true,false]) {
    const main = left ? 3794 : 3615, lower = left ? 1363 : 1343;
    if (!bulb(1, main, 6, left ? 2064 : 1829, 410, 14, 13) ||
        !bulb(12, main, 4, left ? 2026 : 1867, 410, 14, 13) ||
        !bulb(1, lower, 2, left ? 2980 : 2597, 390, 10, 9) ||
        !bulb(1, lower, 2, left ? 3007 : 2570, 390, 10, 9) ||
        !bulb(left ? 6 : 7, main+4, 4, left ? 2093 : 1799, 410, 7, 12)) return;
    cells(left ? 8 : 9, left ? 2360 : 2086, 8); // round stop / tail / turn
    cells(15, left ? 4743 : 4599, 20); // side markers
    cells(15, left ? 2032 : 2005, 4);  // beacon caps
    cells(15, left ? 4165 : 4123, 12);

    // The original has red lenses only. Fit a flush white reverse aperture
    // into the unoccupied top of each housing, above the red lens at Z 69.88.
    const sign = left ? 1 : -1;
    fan(11, [[90,70.35],[99,70.35],[99.6,70.95],[99.6,71.95],
      [99,72.55],[90,72.55],[89.4,71.95],[89.4,70.95]]
      .map(([x,z]) => new Vector3(sign*x,p.getY(2353),z)));
  }
  if (!xyz.every(Number.isFinite)) return;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(xyz,3));
  geometry.setAttribute("lensRole", new Uint8BufferAttribute(roles,1));
  geometry.setIndex(faces);
  geometry.userData.reverseLamps = true;
  let headlights = 0, brakes = 0;
  for (let i = 0; i < faces.length; i += 3) {
    const role = roles[faces[i]];
    if (role === 1 || role === 12) headlights++;
    if (role === 8 || role === 9) brakes++;
  }
  return { geometry, headlights, brakes };
}
