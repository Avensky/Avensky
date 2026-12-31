import { Box3, InstancedMesh, Matrix4, Mesh, SkinnedMesh, Vector3, type Object3D } from "three";

type Cell = {
  mesh: string;
  slot: string;
  vertices: number;
  indices: number;
  role: 3 | 5 | 6 | 11 | 12 | 13;
  rightMesh?: string;
  // Paired index offsets, followed by the triangle count on each side.
  ranges: [number, number | null, number][];
  bounds: number[];
};

// Both XV70 exports have two coincident copies of the trunk emitters. Use
// Mesh082 only. The narrow guides and checked stop strips share a housing
// but no triangles. The two bumper reflectors stay entirely outside the fit.
const rear: Cell[] = [
  { mesh: "Mesh075", slot: "Light_Emiss", vertices: 156, indices: 444, role: 13,
    ranges: [[0,222,74]], bounds: [.58173,.79898,-2.36562,.82209,.92373,-1.94121] },
  { mesh: "Mesh082", slot: "Light_Emiss", vertices: 172, indices: 492, role: 13,
    ranges: [[0,246,82]], bounds: [.32148,.81274,-2.42030,.60950,.91869,-2.34693] },
  { mesh: "Mesh075_1", slot: "Checker_Emiss", vertices: 249, indices: 564, role: 5,
    ranges: [[0,282,94]], bounds: [.58598,.81589,-2.35972,.72361,.83771,-2.28101] },
  { mesh: "Mesh082_1", slot: "Checker_Emiss", vertices: 184, indices: 528, role: 5,
    ranges: [[0,264,88]], bounds: [.34956,.82462,-2.41260,.56876,.88753,-2.35879] },
  // The first 1,524 indices are crossed flare cards. Power the actual
  // outboard sockets and only the inboard clear pane over the reverse bulbs.
  { mesh: "TOYOTA_CAMRY_EX_FEAT_TAILLAMP_BLINKER_MESH001", slot: "Light_Emiss", vertices: 1208, indices: 3990, role: 6,
    ranges: [[1524,2757,411]], bounds: [.61276,.84679,-2.33677,.75874,.88967,-2.20765] },
  { mesh: "Mesh085_1", slot: "Glass_Light", vertices: 3092, indices: 10596, role: 11,
    ranges: [[198,1689,18],[447,1791,42],[753,2130,47],[1068,2481,48],[1395,2823,48]],
    bounds: [.39722,.85538,-2.41105,.48264,.89257,-2.39171] },
];

// The parcel-shelf stop shares its material with the cabin controls.
const highStop: Cell = { mesh: "Mesh002", slot: "Decals", vertices: 2563, indices: 8343, role: 5,
  ranges: [[2496,null,146]], bounds: [-.09582,1.12277,-1.89338,.09582,1.14184,-1.89129] };

// The lower signal guides have separate mirror repeaters. Both the fog
// lamps and the inner high beams sit in the shared polycarbonate draw.
const front: Cell[] = [
  { mesh: "TOYOTA_CAMRY_EX_FEAT_HEADLAMP_BLINKER_MESH", slot: "Light_Emiss", vertices: 557, indices: 2274, role: 6,
    ranges: [[0,1137,379]], bounds: [.444,.622,2.096,.652,.680,2.228] },
  { mesh: "Mesh_4", slot: "Glass_Light", vertices: 19767, indices: 54780, role: 12,
    ranges: [[1074,38199,26]], bounds: [.524,.690,2.082,.639,.742,2.170] },
  { mesh: "Mesh_4", slot: "Glass_Light", vertices: 19767, indices: 54780, role: 3,
    ranges: [[3240,2175,355],[39303,39306,1]], bounds: [.646,.273,2.132,.739,.366,2.167] },
];
const repeater: Cell = { mesh: "Mesh074_6", rightMesh: "Mesh073_6", slot: "Glass_Light",
  vertices: 681, indices: 2565, role: 6, ranges: [[0,0,855]], bounds: [.992,.949,.561,1.042,.974,.640] };

function fit(id: string, root: Object3D, local: Matrix4, cells: Cell[], auxiliary: Cell) {
  if (id !== "review-camry-xv70-hybrid") return;
  const draws = new Map<string, Mesh | null>();
  root.traverseVisible(mesh => {
    if (!(mesh instanceof Mesh) || mesh instanceof InstancedMesh || mesh instanceof SkinnedMesh ||
        Array.isArray(mesh.material) || !mesh.material.visible) return;
    const cell = mesh.name === auxiliary.mesh || mesh.name === auxiliary.rightMesh ? auxiliary :
      cells.find(c => c.mesh === mesh.name);
    if (!cell || mesh.material.name !== cell.slot) return;
    const { attributes: { position }, index, groups, drawRange } = mesh.geometry;
    if (groups.length || drawRange.start || drawRange.count < cell.indices || position?.itemSize !== 3 ||
        position.count !== (mesh.name === repeater.rightMesh ? 680 : cell.vertices) || index?.count !== cell.indices) return;
    draws.set(mesh.name, draws.has(mesh.name) ? null : mesh);
  });

  const xyz: number[] = [], roles: number[] = [], faces: number[] = [];
  const frame = new Matrix4(), point = new Vector3(), box = new Box3();
  function append(cell: Cell) {
    for (const side of [0, 1]) {
      if (side && cell === highStop) break;
      const mesh = draws.get(side && cell.rightMesh || cell.mesh);
      if (!mesh) return false;
      const { attributes: { position }, index } = mesh.geometry;
      frame.multiplyMatrices(local, mesh.matrixWorld);
      box.makeEmpty();
      const remap = new Map<number, number>();
      for (const [left, right, count] of cell.ranges) {
        const start = side ? right! : left;
        for (let i = start; i < start + count * 3; i++) {
          const v = index!.getX(i);
          if (!remap.has(v)) {
            point.fromBufferAttribute(position, v).applyMatrix4(frame);
            if (!Number.isFinite(point.x + point.y + point.z)) return false;
            remap.set(v, roles.length);
            xyz.push(point.x, point.y, point.z);
            roles.push(side && cell.role === 6 ? 7 : cell.role);
            // The installed optical centre is 1.09 mm to the left of origin.
            point.x = (point.x - .00109) * (side ? -1 : 1);
            box.expandByPoint(point);
          }
          faces.push(remap.get(v)!);
        }
      }
      const measured = [...box.min.toArray(), ...box.max.toArray()];
      if (measured.some((v, i) => Math.abs(v - cell.bounds[i]) > .002)) return false;
    }
    return true;
  }
  if (!cells.every(append)) return;
  const vertices = roles.length, primary = faces.length;
  if (!append(auxiliary)) {
    xyz.length = 3 * vertices;
    roles.length = vertices;
    faces.length = primary;
  }
  return { xyz, roles, faces };
}

export function camryFront(id: string, root: Object3D, local: Matrix4) {
  return fit(id, root, local, front, repeater);
}

export function camryRear(id: string, root: Object3D, local: Matrix4) {
  const group = fit(id, root, local, rear, highStop);
  if (!group) return;
  const { roles, faces } = group;
  let brakes = 0;
  for (let i = 0; i < faces.length; i += 3) if (roles[faces[i]] === 5) brakes++;
  return { ...group, brakes };
}
