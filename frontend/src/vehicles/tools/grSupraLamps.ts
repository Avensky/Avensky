import { BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, Mesh, SkinnedMesh, Vector3, type Object3D } from "three";

// A generic search for red glass also finds the bumper and side reflectors.
// Measure only the paired covers and the raised stop in the lighting atlas.
const a91 = "review-gr-supra-a91-cf";
const apex = "review-gr-supra-lb-silhouette";
export function isGrKit(id: string) { return id === a91 || id === apex; }

type Pane = [slot: string, vertices: number, indices: number, role: 1 | 4 | 5, triangles: number];
const carbon: Pane[] = [
  ["Light_Glass", 1730, 8100, 1, 1120],
  ["red_glass", 800, 3918, 4, 984],
  ["Supra:Toyota_GRSupraV2TNR0_2021LightA_Material1", 11916, 36528, 5, 70],
];
const silhouette: Pane[] = [
  ["light_glass", 631, 2346, 1, 592],
  ["red_glas", 1265, 4278, 4, 498],
  ["GR:Toyota_LBGRSupraRewardRecycled_2020LightB_Material1", 9271, 32544, 5, 36],
];

export function grPane(id: string, mesh: Mesh) {
  if (!isGrKit(id) || Array.isArray(mesh.material)) return;
  const g = mesh.geometry, slot = mesh.material.name;
  return (id === a91 ? carbon : silhouette).find(([name, vertices, indices]) =>
    name === slot && g.attributes.position?.count === vertices && g.index?.count === indices);
}

function inside(role: number, p: Vector3) {
  const x = Math.abs(p.x);
  if (role === 1) return x > .23 && x < .83 && p.y > .48 && p.y < .71 && p.z > 1.5;
  if (role === 4) return x > .28 && x < .8 && p.y > .58 && p.y < .85 && p.z < -1.72;
  return x < .18 && p.y > 1.05 && p.z < -1.15;
}

export function measureGrKit(id: string, root: Object3D) {
  root.updateWorldMatrix(true, true);
  const local = root.parent ? root.parent.matrixWorld.clone().invert() : new Matrix4();
  const found = new Map<Pane, Mesh[]>();
  root.traverseVisible(mesh => {
    if (!(mesh instanceof Mesh) || mesh instanceof InstancedMesh || mesh instanceof SkinnedMesh ||
        Array.isArray(mesh.material) || !mesh.material.visible) return;
    const pane = grPane(id, mesh);
    if (pane) found.set(pane, [...found.get(pane) ?? [], mesh]);
  });
  const coords: number[] = [], roles: number[] = [], indices: number[] = [];
  let headlights = 0, brakes = 0;
  for (const pane of id === a91 ? carbon : silhouette) {
    const matches = found.get(pane);
    if (matches?.length !== 1) return;
    const mesh = matches[0], g = mesh.geometry, index = g.index!;
    if (g.drawRange.start || g.drawRange.count < index.count) return;
    const matrix = new Matrix4().multiplyMatrices(local, mesh.matrixWorld);
    const [, , , role, expected] = pane;
    const ids = new Map<number, number>(), point = new Vector3();
    const start = indices.length;
    let left = 0;
    for (let i = 0; i < index.count; i += 3) {
      point.fromBufferAttribute(g.attributes.position, index.getX(i)).applyMatrix4(matrix);
      if (!inside(role, point)) continue;
      const positive = point.x > 0;
      if (positive) left++;
      for (let j = i; j < i + 3; j++) {
        const source = index.getX(j);
        point.fromBufferAttribute(g.attributes.position, source).applyMatrix4(matrix);
        if (!inside(role, point) || (role !== 5 && (point.x > 0) !== positive)) return;
        if (!ids.has(source)) {
          ids.set(source, roles.length);
          coords.push(point.x, point.y, point.z);
          roles.push(role);
        }
        indices.push(ids.get(source)!);
      }
    }
    if (indices.length - start !== expected * 3 || (role !== 5 && left * 2 !== expected)) return;
    if (role === 1) headlights += expected;
    else brakes += expected;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(coords), 3));
  geometry.setAttribute("lensRole", new BufferAttribute(new Uint8Array(roles), 1));
  geometry.setIndex(indices);
  geometry.userData.grLensOffset = id === a91 ? .025 : -.043;
  return { geometry, headlights, brakes };
}
