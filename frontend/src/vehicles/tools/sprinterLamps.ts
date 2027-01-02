import { BufferGeometry, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh,
  SkinnedMesh, Uint8BufferAttribute, Vector3, type Object3D } from "three";
import { clipLampBand } from "./workLampLenses.ts";

// Both resolutions use the same curved front covers and striped rear atlas.
// Read only the original fixed pillars. Neither freight door carries a lamp.
type Mark = [triangle: number, x: number, y: number, z: number, u: number, v: number];
export function measureSprinterLamps(root: Object3D) {
  root.updateWorldMatrix(true, true);
  const local = root.parent ? root.parent.matrixWorld.clone().invert() : new Matrix4();
  const xyz: number[] = [], roles: number[] = [], faces: number[] = [];
  const welded = new Map<string, number>();
  let headlights = 0, brakes = 0;
  function pane(role: number, points: Vector3[]) {
    if (points.length < 3) return;
    const ids = points.map(p => {
      const key = [role, Math.round(1e5*p.x), Math.round(1e5*p.y), Math.round(1e5*p.z)].join(",");
      const known = welded.get(key);
      if (known !== undefined) return known;
      xyz.push(p.x,p.y,p.z);
      const i = roles.push(role) - 1;
      welded.set(key,i);
      return i;
    });
    for (let k=2; k<ids.length; k++) {
      if (ids[0] === ids[k-1] || ids[0] === ids[k] || ids[k-1] === ids[k]) continue;
      faces.push(ids[0],ids[k-1],ids[k]);
      if (role === 1) headlights++;
      if (role === 4 || role === 5) brakes++;
    }
  }
  function draw(name: string, vertices: number, triangles: number, marks: Mark[]) {
    const found: Mesh[] = [];
    root.traverseVisible(node => {
      if (node instanceof Mesh && node.name === name) found.push(node);
    });
    const mesh = found[0];
    if (found.length !== 1 || mesh instanceof SkinnedMesh || mesh instanceof InstancedMesh ||
        Array.isArray(mesh.material) || !mesh.material.visible || mesh.material.name !== name) return;
    const g: BufferGeometry = mesh.geometry, idx = g.index;
    const { position,uv } = g.attributes;
    if (idx?.count !== triangles*3 || position?.count !== vertices || uv?.count !== vertices ||
        position.itemSize !== 3 || uv.itemSize !== 2 || g.groups.length || g.drawRange.start ||
        g.drawRange.count < idx.count) return;
    const frame = local.clone().multiply(mesh.matrixWorld);
    const point = (i: number) => new Vector3().fromBufferAttribute(position,idx.getX(i)).applyMatrix4(frame);
    if (!marks.every(([t,x,y,z,u,v]) => {
      const i = idx.getX(t*3);
      return point(t*3).multiplyScalar(1000).distanceTo(new Vector3(x,y,z)) < 1 &&
        Math.abs(uv.getX(i)*10000-u)<.6 && Math.abs(uv.getY(i)*10000-v)<.6;
    })) return;
    return { face: (t: number) => [point(t*3),point(t*3+1),point(t*3+2)], idx, uv };
  }
  const cover = draw("Vitre",180,258,[[4,-807,805,2646,660,9179],[42,924,990,2401,8539,7901]]);
  const rear = draw("Chassis",2222,2455,[[166,963,841,-2915,8372,1128],[1012,-878,1295,-2971,8288,146]]);
  const trim = draw("Autre",5737,6048,[[443,-1000,614,-1200,9558,4469],[2630,998,600,556,8167,9233]]);
  if (!cover || !rear || !trim) return;

  for (const [start,end] of [[4,5],[8,49],[54,65],[74,75],[149,149],[205,211],[216,257]]) {
    for (let t=start; t<=end; t++) {
      const tri = cover.face(t), center = tri[0].clone().add(tri[1]).add(tri[2]).divideScalar(3);
      const x = Math.abs(center.x);
      if (x < .56 || x > .94 || center.z < 2.33 || center.y > 1.11) return;
      // Amber chambers sit above the low beam. The inner reflector is high-only.
      pane(center.y > 1.02 && x > .80 ? center.x > 0 ? 6 : 7 : x < .69 ? 12 : 1, tri);
    }
  }
  // Clip the shoulders across adjacent triangles at the actual color changes.
  // The red bands flank the clear turn and reversing chambers.
  let pairs = 0;
  for (let t=0; t<2455; t++) {
    const atlas = (corner: number) => {
      const i = rear.idx.getX(t*3+corner), u = rear.uv.getX(i), v = rear.uv.getY(i);
      return u > .806 && u < .851 && v > 0 && v < .1259;
    };
    if (!atlas(0) || !atlas(1) || !atlas(2)) continue;
    const tri = rear.face(t);
    if (tri.some(p => p.z > -2.85 || Math.abs(p.x) < .78 || p.y < .78 || p.y > 1.37)) continue;
    pairs++;
    const flash = tri[0].x > 0 ? 6 : 7;
    for (const [role,lo,hi] of [[4,.785,.834],[11,.837,.878],[11,.896,.936],
      [4,.939,1.05],[flash,1.054,1.21],[4,1.217,1.32]]) {
      pane(role,clipLampBand(clipLampBand(tri,lo,true),hi,false));
    }
  }
  if (pairs !== 242) return;
  for (const [start,end] of [[443,444],[491,500],[605,612],[2568,2570],[2593,2601],[2624,2637],[2662,2671],[2696,2697]]) {
    for (let t=start; t<=end; t++) {
      const tri = trim.face(t), stop = t >= 2568 && t <= 2629;
      if (tri.some(p => stop ? Math.abs(p.x) > .22 || p.z > -2.96 || p.y < 2.48 :
          Math.abs(p.x) < .98 || p.y > .65 || p.y < .57)) return;
      pane(stop ? 5 : 15, tri);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(xyz,3));
  geometry.setAttribute("lensRole",new Uint8BufferAttribute(roles,1));
  geometry.setIndex(faces);
  geometry.userData.reverseLamps = true;
  return { geometry, headlights, brakes };
}
