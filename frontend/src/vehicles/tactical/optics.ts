import {
  BufferGeometry, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial,
  SkinnedMesh, Uint8BufferAttribute, Vector3, type Object3D,
} from "three";

// Projections of the stock atlas cutouts, in metres in the shell frame.
// The two front indicators have slightly different apertures. Each side has
// three red cells, one clear reversing cell and a separate rear indicator.
const codes = new Map([["low", 1], ["stop", 4], ["turnL", 6], ["turnR", 7], ["reverse", 11]]);
const panes = [-1, 1].flatMap(side => {
  const turn = side > 0 ? 6 : 7;
  const pane = (role: number, x: number, y: number, w: number, h: number, z = -3.4243, depth = .005) =>
    ({ role, x: x * side, y, z, w, h, depth, side });
  return [
    pane(1, 1.0933, 1.119, .2988, .141, 2.9, .08),
    ...[1.0654, 1.5356, 2.0129].map(y => pane(4, 1.023, y, .0691, .0641)),
    pane(11, 1.023, 1.2257, .0691, .0712),
    pane(turn, 1.0265, .5809, .1314, .0356),
    side > 0 ? pane(turn, 1.0904, .9103, .1268, .0311, 3.013, .035)
      : pane(turn, 1.0938, .9117, .1168, .0352, 3.011, .035),
  ];
});

// The two fixed driving lights share the body atlas with the housings.
// Select their sloped front faces in the shell frame. Role 12 uses high
// beam only and never moves the two road projector origins (role 1).
function roofPair(root: Object3D, local: Matrix4) {
  const shell = root.getObjectByName("Body_Shell");
  if (!shell || !shell.visible) return;
  const mesh = shell.children.find(m => m instanceof Mesh && m.material.name === "body");
  if (!(mesh instanceof Mesh) || !mesh.visible || mesh instanceof InstancedMesh || mesh instanceof SkinnedMesh ||
      !(mesh.material instanceof MeshStandardMaterial) || !mesh.material.visible || !mesh.material.map) return;
  for (let n = shell.parent; n && n !== root; n = n.parent) if (!n.visible) return;
  const g: BufferGeometry = mesh.geometry, p = g.attributes.position, idx = g.index;
  if (p?.itemSize !== 3 || !idx?.count || idx.count % 3 || g.drawRange.start || g.drawRange.count < idx.count) return;
  const frame = new Matrix4().multiplyMatrices(local, mesh.matrixWorld);
  const point = new Vector3(), corners = new Map<number, number>();
  const xyz: number[] = [], uv: number[] = [], triangles: number[] = [];
  // The three amber cab clearance lights sit below the floods. Select
  // only the tapered lens walls, leaving the bases and armor untouched.
  const markers = new Map<number, number>(), hubs = [-.701606,0,.701606];
  const walls: number[][] = [[],[],[]];
  // One bit per corner. Adjacent panels can share vertices at the rim.
  for (let i = 0; i < p.count; i++) {
    point.fromBufferAttribute(p,i).applyMatrix4(frame);
    if (Math.abs(point.y-2.76063) <= .0233) {
      const center = point.x < -.5 ? 0 : point.x > .5 ? 2 : 1;
      const radius = Math.hypot(point.x-hubs[center],point.z-(center===1 ? 1.53494 : 1.47705));
      if (Math.abs(radius-(point.y>2.76 ? .0407 : .0488)) < .0015) markers.set(i,center);
    }
    const {x,y,z} = point, u = Math.abs(x) - 1.031735, v = y - 2.833915;
    if (!(Math.abs(Math.abs(u)-.103455) < .001 && Math.abs(Math.abs(v)-.069275) < .001 &&
        Math.abs(z-(v > 0 ? 1.43127 : 1.39854)) < .001)) continue;
    const corner = (x > 0 ? 4 : 0) + (v > 0 ? 2 : 0) + (u > 0 ? 1 : 0);
    corners.set(i,corner);
    point.toArray(xyz,corner*3);
    uv[corner*2] = Math.sign(u);
    uv[corner*2+1] = Math.sign(v);
  }
  const sides: number[][] = [[],[]];
  for (let i=0; i<idx.count; i+=3) {
    const marker=markers.get(idx.getX(i));
    if (marker!==undefined && markers.get(idx.getX(i+1))===marker && markers.get(idx.getX(i+2))===marker) {
      walls[marker].push(idx.getX(i),idx.getX(i+1),idx.getX(i+2));
    }
    const a=corners.get(idx.getX(i)), b=corners.get(idx.getX(i+1)), c=corners.get(idx.getX(i+2));
    if (a===undefined || b===undefined || c===undefined) continue;
    if ((a>>2)!==(b>>2) || (a>>2)!==(c>>2) || a===b || b===c || c===a) return;
    sides[a>>2].push(1<<(a%4) | 1<<(b%4) | 1<<(c%4));
    triangles.push(a,b,c);
  }
  // Each pair must share a diagonal, not an edge or a repeated face.
  if (!sides.every(f => f.length===2 && [6,9].includes(f[0]&f[1]))) return;
  const roles = Array<number>(8).fill(12);
  if (walls.every(indices=>indices.length===60)) {
    const added = new Map<number,number>();
    for (const i of walls.flat()) {
      if (!added.has(i)) {
        point.fromBufferAttribute(p,i).applyMatrix4(frame);
        added.set(i,roles.length);
        xyz.push(point.x,point.y,point.z);
        uv.push(0,(point.y-2.76063)/.02323);
        roles.push(13);
      }
      triangles.push(added.get(i)!);
    }
  }
  return {xyz, uv, roles, triangles};
}

// Copy the actual indexed faces. The stock materials, variants and beacon
// controls remain independent, even when two owned copies share a texture.
export function measureTacticalLamps(root: Object3D) {
  const meshes = new Map<number, Mesh>();
  let rejected = false;
  root.updateWorldMatrix(true, true);
  root.traverseVisible(node => {
    if (!(node instanceof Mesh) || Array.isArray(node.material)) return;
    const code = codes.get(node.material.name);
    if (!code) return;
    if (meshes.has(code) || node instanceof InstancedMesh || node instanceof SkinnedMesh ||
        !(node.material instanceof MeshStandardMaterial) || !node.material.visible || !node.material.map) rejected = true;
    meshes.set(code, node);
  });
  if (rejected || meshes.size !== codes.size) return;
  const local = root.matrixWorld.clone().invert(), point = new Vector3();
  const positions: number[] = [], roles: number[] = [], coords: number[] = [], faces: number[] = [];
  const areas = panes.map(() => 0);
  for (const [code, mesh] of meshes) {
    const g: BufferGeometry = mesh.geometry, p = g.attributes.position, uv = g.attributes.uv, idx = g.index;
    if (p?.itemSize !== 3 || uv?.itemSize !== 2 || p.count !== uv.count ||
        !idx?.count || idx.count % 3 || g.drawRange.start || g.drawRange.count < idx.count) return;
    const frame = new Matrix4().multiplyMatrices(local, mesh.matrixWorld);
    const first = roles.length, cells: number[] = [];
    for (let i = 0; i < p.count; i++) {
      point.fromBufferAttribute(p, i).applyMatrix4(frame);
      const cell = panes.findIndex(lens => lens.role === code && Math.abs(point.z-lens.z) <= lens.depth &&
        Math.abs(point.x-lens.x) <= lens.w*.51 && Math.abs(point.y-lens.y) <= lens.h*.51);
      if (cell < 0) return;
      const lens = panes[cell];
      cells.push(cell);
      positions.push(point.x, point.y, point.z);
      roles.push(code);
      coords.push(2*(point.x-lens.x)*lens.side/lens.w, 2*(point.y-lens.y)/lens.h);
    }
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i), b = idx.getX(i+1), c = idx.getX(i+2);
      if (Math.max(a,b,c) >= p.count || cells[a] !== cells[b] || cells[a] !== cells[c]) return;
      const uvArea = (uv.getX(b)-uv.getX(a))*(uv.getY(c)-uv.getY(a)) -
        (uv.getX(c)-uv.getX(a))*(uv.getY(b)-uv.getY(a));
      if (!Number.isFinite(uvArea) || Math.abs(uvArea) < 1e-10) return;
      const u = 2*(first+a), v = 2*(first+b), w = 2*(first+c);
      areas[cells[a]] += Math.abs((coords[v]-coords[u])*(coords[w+1]-coords[u+1]) -
        (coords[w]-coords[u])*(coords[v+1]-coords[u+1])) / 2;
      faces.push(first+a, first+b, first+c);
    }
  }
  // Atlas seams split the same opening into different triangle counts on
  // opposite sides. Check each projected [-1,1]² aperture for full coverage.
  if (areas.some(area => Math.abs(area - 4) > .08)) return;
  const roof = roofPair(root,local);
  if (roof) {
    const offset = roles.length;
    positions.push(...roof.xyz);
    coords.push(...roof.uv);
    for (const i of roof.triangles) faces.push(offset+i);
    roles.push(...roof.roles);
  }
  const geometry = new BufferGeometry();
  geometry.userData.tacticalRoof = !!roof;
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("lensRole", new Uint8BufferAttribute(roles, 1));
  geometry.setAttribute("lensLocal", new Float32BufferAttribute(coords, 2));
  geometry.setIndex(faces);
  geometry.userData.tacticalLamps = geometry.userData.reverseLamps = true;
  return { geometry, headlights: meshes.get(1)!.geometry.index!.count/3, brakes: meshes.get(4)!.geometry.index!.count/3 };
}
