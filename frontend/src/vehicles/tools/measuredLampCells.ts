import { Box3, BufferGeometry, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh,
  SkinnedMesh, Uint8BufferAttribute, Vector3, type Material, type Object3D } from "three";

// The same atlas covers the recessed bulbs, chrome, reflectors and the
// centre stop. Each pair names two index offsets and a face count per side.
// Compare both mirrored bounds in vehicle metres before emitting a draw.
type Cell = [role: 1 | 4 | 5 | 6 | 11 | 12, positive: number, negative: number | null,
  triangles: number, min: [number, number, number], max: [number, number, number]];
export type LampDraw = [name: string, vertices: number, indices: number, cells: Cell[]];
type Original = (mesh: Mesh) => { geometry: BufferGeometry, material: Material } | undefined;

export function measureLampCells(root: Object3D, required: LampDraw[], optional?: LampDraw, original?: Original) {
  const meshes: { name: string, geometry: BufferGeometry, frame: Matrix4 }[] = [];
  root.updateWorldMatrix(true, true);
  root.traverseVisible(mesh => {
    if (!(mesh instanceof Mesh) || mesh instanceof InstancedMesh || mesh instanceof SkinnedMesh) return;
    // The garage may have split the atlas into opaque bowls and transparent trim.
    // Read the original index order only while that exact split is installed.
    const { material, geometry } = original?.(mesh) ?? mesh;
    if (Array.isArray(material) || !material.visible || geometry.groups.length) return;
    meshes.push({ name: material.name, geometry, frame: mesh.matrixWorld });
  });
  const local = root.parent ? root.parent.matrixWorld.clone().invert() : new Matrix4();
  const xyz: number[] = [], roles: number[] = [], faces: number[] = [];
  const v = new Vector3();
  function append([name, vertices, indices, cells]: LampDraw) {
    const matches = meshes.filter(({name: material, geometry: g}) => material === name && g.attributes.position?.itemSize === 3 &&
      g.attributes.position.count === vertices &&
      g.index?.count === indices && !g.drawRange.start && g.drawRange.count >= indices);
    if (matches.length !== 1) return false;
    const mesh = matches[0], { position } = mesh.geometry.attributes, index = mesh.geometry.index!;
    const frame = new Matrix4().multiplyMatrices(local, mesh.frame);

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
  if (!required.every(append)) return;
  // A missing auxiliary strip cannot disable the primary lights.
  const count = roles.length, primary = faces.length;
  if (optional && !append(optional)) {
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
