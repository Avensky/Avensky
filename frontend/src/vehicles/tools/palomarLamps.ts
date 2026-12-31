import { Box3, BufferGeometry, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh,
  SkinnedMesh, Uint8BufferAttribute, Vector3, type Object3D } from "three";

// The same atlas covers the recessed bulbs, chrome, reflectors and the
// centre stop. Each pair names two index offsets and a face count per side.
// Compare both mirrored bounds in vehicle metres before emitting a draw.
type Cell = [role: 1 | 4 | 5 | 6 | 11 | 12, positive: number, negative: number | null,
  triangles: number, min: [number, number, number], max: [number, number, number]];
const front: Cell[] = [
  [1, 9312, 9402, 30, [.54612,.56481,1.86837], [.60826,.62682,1.87924]],
  [12, 8874, 9030, 52, [.37107,.52612,1.85678], [.50229,.64443,1.87847]],
  [6, 5112, 5316, 68, [.62656,.52462,1.75814], [.77658,.65198,1.92628]],
  [6, 1284, 3210, 14, [.86231,.48673,.81570], [.86395,.50665,.92546]],
];
const rear: Cell[] = [
  [11, 2226, 2613, 40, [.39275,.73202,-2.27874], [.49858,.77390,-2.24584]],
  [6, 3264, 3459, 65, [.55175,.78570,-2.23425], [.68072,.84869,-2.19592]],
  [4, 2346, 2733, 50, [.37658,.66909,-2.28919], [.48169,.72971,-2.25917]],
  [4, 3654, 3774, 40, [.54807,.68043,-2.20700], [.67563,.78367,-2.19458]],
];
const stop: Cell[] = [
  [5, 0, null, 6, [-.15753,1.23063,-1.27524], [.15753,1.25403,-1.27490]],
];

export function measurePalomarLamps(root: Object3D) {
  const meshes: Mesh[] = [];
  root.updateWorldMatrix(true, true);
  root.traverseVisible(mesh => {
    if (mesh instanceof Mesh && !(mesh instanceof InstancedMesh || mesh instanceof SkinnedMesh) &&
        !Array.isArray(mesh.material) && mesh.material.visible && mesh.material.name === "m:MAT_Lights_014")
      meshes.push(mesh);
  });
  const local = root.parent ? root.parent.matrixWorld.clone().invert() : new Matrix4();
  const xyz: number[] = [], roles: number[] = [], faces: number[] = [];
  const v = new Vector3();
  function append(vertices: number, indices: number, cells: Cell[]) {
    const matches = meshes.filter(({geometry: g}) => g.attributes.position?.itemSize === 3 &&
      g.attributes.position.count === vertices &&
      g.index?.count === indices && !g.drawRange.start && g.drawRange.count >= indices);
    if (matches.length !== 1) return false;
    const mesh = matches[0], { position } = mesh.geometry.attributes, index = mesh.geometry.index!;
    const frame = new Matrix4().multiplyMatrices(local, mesh.matrixWorld);

    for (const [role, positive, negative, triangles, min, max] of cells) {
      for (const offset of [positive, negative]) {
        if (offset === null) continue;
        const sign = offset === negative ? -1 : 1;
        const box = new Box3(), remap = new Map<string, number>();
        for (let i = offset; i < offset + 3 * triangles; i++) {
          v.fromBufferAttribute(position, index.getX(i)).applyMatrix4(frame);
          if (!Number.isFinite(v.x + v.y + v.z)) return false;
          const key = v.toArray().join(",");
          if (!remap.has(key)) {
            remap.set(key, roles.length);
            roles.push(role === 6 && sign < 0 ? 7 : role);
            xyz.push(v.x, v.y, v.z);
          }
          faces.push(remap.get(key)!);
          v.x *= sign;
          box.expandByPoint(v);
        }
        if (box.min.distanceTo(v.fromArray(min)) > .002 || box.max.distanceTo(v.fromArray(max)) > .002) {
          return false;
        }
      }
    }
    return true;
  }
  if (!append(3216, 9492, front) || !append(1286, 3894, rear)) return;
  // A missing auxiliary strip cannot disable the primary lights.
  const count = roles.length, primary = faces.length;
  if (!append(10, 18, stop)) {
    faces.length = primary;
    roles.length = count;
    xyz.length = count * 3;
  }
  let headlights = 0, brakes = 0;
  for (let i = 0; i < faces.length; i += 3) {
    const role = roles[faces[i]];
    if (role === 1 || role === 12) headlights++;
    if (role === 4 || role === 5) brakes++;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("lensRole", new Uint8BufferAttribute(roles, 1));
  geometry.setIndex(faces);
  geometry.userData.reverseLamps = true;
  return { geometry, headlights, brakes };
}
