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
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("lensRole", new Uint8BufferAttribute(roles, 1));
  geometry.setAttribute("lensLocal", new Float32BufferAttribute(coords, 2));
  geometry.setIndex(faces);
  geometry.userData.tacticalLamps = geometry.userData.reverseLamps = true;
  return { geometry, headlights: meshes.get(1)!.geometry.index!.count/3, brakes: meshes.get(4)!.geometry.index!.count/3 };
}
