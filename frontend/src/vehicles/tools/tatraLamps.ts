import { Box2, Box3, BufferGeometry, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh,
  SkinnedMesh, Uint8BufferAttribute, Vector2, Vector3, type Object3D } from "three";

// The two rear boxes sit 33 mm off mirror symmetry. The front and side
// lenses also have different offsets, so measure each in the shell frame.
// Bounds are millimetres. Atlas coordinates are pixels in the 1024 map.
type Lens = [role: 1 | 6 | 7 | 12 | "rear", count: number,
  min: [number, number, number], max: [number, number, number], uv: [number, number, number, number]];
const banks: Lens[] = [
  [1, 194, [797,849,3532], [995,1046,3558], [593,900,693,1000]],
  [1, 194, [-1002,849,3532], [-805,1046,3558], [593,900,693,1000]],
  [12, 52, [473,579,3545], [658,762,3556], [465,901,560,995]],
  [12, 52, [-669,579,3544], [-484,762,3556], [465,901,560,995]],
  [6, 12, [1057,954,3532], [1143,1038,3532], [210,904,299,991]],
  [7, 12, [-1150,954,3532], [-1065,1038,3532], [210,904,299,991]],
  [6, 172, [1229,1362,1870], [1272,1448,1957], [34,857,169,991]],
  [7, 172, [-1280,1362,1870], [-1237,1448,1957], [34,857,169,991]],
  ["rear", 6, [703,872,-3207], [1082,995,-3207], [36,725,376,819]],
  ["rear", 6, [-1114,878,-3214], [-735,1001,-3214], [36,725,376,819]],
];

export function measureTatraLamps(root: Object3D) {
  const slots = banks.map(() => ({ box: new Box3(), atlas: new Box2(), count: 0, ids: new Map<string, number>() }));
  const xyz: number[] = [], roles: number[] = [], indices: number[] = [];
  const vertex = (x: number, y: number, z: number, role: number) => {
    xyz.push(x, y, z);
    return roles.push(role) - 1;
  };
  root.updateWorldMatrix(true, true);
  const local = root.parent ? root.parent.matrixWorld.clone().invert() : new Matrix4();
  const parts: Mesh[] = [];
  root.traverseVisible(mesh => {
    if (mesh instanceof Mesh && (mesh.name === "Object_6" || mesh.name === "Object_14")) parts.push(mesh);
  });
  if (parts.length !== 2) return;
  for (const mesh of parts) {
    const side = mesh.name === "Object_14";
    const { geometry, material } = mesh;
    const { position: p, uv } = geometry.attributes, idx = geometry.index;
    if (mesh instanceof InstancedMesh || mesh instanceof SkinnedMesh || Array.isArray(material) ||
        !material.visible || material.name !== (side ? "Material.006" : "Material.005") ||
        p?.itemSize !== 3 || p.count !== (side ? 413 : 500) || uv?.itemSize !== 2 || uv.count !== p.count ||
        idx?.count !== (side ? 1500 : 1848) || geometry.groups.length ||
        geometry.drawRange.start || geometry.drawRange.count < idx.count) return;
    const frame = new Matrix4().multiplyMatrices(local, mesh.matrixWorld);
    const points = Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p,i).applyMatrix4(frame));
    const cross = new Vector3(), edge = new Vector3(), tex = new Vector2();
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i), b = idx.getX(i+1), c = idx.getX(i+2);
      const u = points[a], v = points[b], w = points[c];
      if (!u || !v || !w || u.x*v.x <= 0 || u.x*w.x <= 0) return;
      // The side assembly includes a black mounting stem. Draw only its
      // curved lens. At the ends exclude the return walls of each housing.
      if (side && uv.getY(a) < .8) continue;
      const back = u.z < 0;
      if (!side) {
        cross.subVectors(v,u).cross(edge.subVectors(w,u)).normalize();
        if (back ? cross.z > -.95 : cross.z < .25) continue;
      }
      const pair = side ? 6 : back ? 8 : u.y < .8 ? 2 : Math.abs(u.x) > 1.02 ? 4 : 0;
      const k = pair + Number(u.x < 0);
      const slot = slots[k], role = banks[k][0];
      slot.count++;
      for (const j of [a,b,c]) {
        const point = points[j];
        slot.box.expandByPoint(point);
        slot.atlas.expandByPoint(tex.set(uv.getX(j), uv.getY(j)).multiplyScalar(1024));
        if (role === "rear") continue;
        const key = point.toArray().join(",");
        if (!slot.ids.has(key)) slot.ids.set(key, vertex(point.x,point.y,point.z,role));
        indices.push(slot.ids.get(key)!);
      }
    }
  }
  for (const [k,[role,count,min,max,[u,v,s,t]]] of banks.entries()) {
    const slot = slots[k], { box, atlas } = slot;
    if (slot.count !== count || !(box.min.distanceTo(new Vector3(...min).multiplyScalar(.001)) < .002 &&
        box.max.distanceTo(new Vector3(...max).multiplyScalar(.001)) < .002 &&
        atlas.min.distanceTo(new Vector2(u,v)) < 1.5 && atlas.max.distanceTo(new Vector2(s,t)) < 1.5)) return;
    if (role !== "rear") continue;

    // A single flat cover spans the entire stop/turn cluster. Map each
    // inset polygon to this side's measured face, leaving the ribs dark.
    // Repurpose the lower middle chamber as the white reversing light.
    const sign = box.min.x > 0 ? 1 : -1;
    const pane = (code: number, outline: [number, number][]) => {
      const start = roles.length;
      for (const [x,y] of outline) {
        const tx = (x-atlas.min.x)/(atlas.max.x-atlas.min.x), ty = (y-atlas.min.y)/(atlas.max.y-atlas.min.y);
        vertex(box.min.x + (sign > 0 ? tx : 1-tx)*(box.max.x-box.min.x),
          box.min.y + ty*(box.max.y-box.min.y), box.min.z, code);
      }
      for (let j = 2; j < outline.length; j++) {
        if (sign > 0) indices.push(start, start+j, start+j-1);
        else indices.push(start, start+j-1, start+j);
      }
    };
    pane(4, [[48,731],[140,731],[140,813],[48,813],[41,783],[41,761]]);
    pane(4, [[154,778],[260,778],[260,813],[154,813]]);
    pane(11, [[154,731],[260,731],[260,766],[154,766]]);
    pane(sign > 0 ? 6 : 7, [[274,731],[364,731],[371,761],[371,783],[364,813],[274,813]]);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(xyz,3));
  geometry.setAttribute("lensRole", new Uint8BufferAttribute(roles,1));
  geometry.setIndex(indices);
  geometry.userData.reverseLamps = true;
  geometry.userData.moldedLenses = true;
  let headlights = 0, brakes = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const code = roles[indices[i]];
    if (code === 1 || code === 12) headlights++;
    if (code === 4) brakes++;
  }
  return { geometry, headlights, brakes };
}
