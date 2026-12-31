import { Box3, InstancedMesh, Matrix4, Mesh, SkinnedMesh, Vector3, type Object3D } from "three";

// Index ranges on the outward faces only. Omit shared dividers and walls.
// The sedan has a single L-shaped insert on each side of the trunk. The
// rally donor has two bulbs and two parabolic reflectors in each upper pod.
const sedan = [
  { role: 11, ranges: [[0,24], [912,936]], box: [.559,.995,-2.223,.640,1.056,-2.189] },
  { role: 6, ranges: [[24,72], [120,192], [408,456], [864,912], [936,960]], box: [.452,.922,-2.254,.575,1.054,-2.206] },
];
const rally = [
  { role: 11, ranges: [[138,225], [345,366]], box: [.493,.794,-2.069,.593,.862,-2.004] },
  { role: 6, ranges: [[96,138], [225,273], [324,345]], box: [.592,.801,-2.035,.695,.874,-1.965] },
];

export function wrxRearLamps(id: string, root: Object3D, local: Matrix4) {
  const spec = id === "review-wrx-sti-spec-c";
  if (!spec && id !== "review-wrx-sti-sti") return;
  const panels = new Map<string, Mesh>();
  let duplicate = false;
  root.traverseVisible(mesh => {
    if (!(mesh instanceof Mesh) || mesh instanceof InstancedMesh || mesh instanceof SkinnedMesh ||
        Array.isArray(mesh.material) || !mesh.material.visible) return;
    const { attributes: {position}, index, drawRange } = mesh.geometry;
    if (!index || position?.itemSize !== 3 || drawRange.start !== 0 || drawRange.count < index.count) return;
    if (spec) {
      if (!/^x0_light_rev_pod_b[lr]$/.test(mesh.name) || mesh.material.name !== "mat_3" ||
          position.count !== 135 || index.count !== 366) return;
    } else if (mesh.name !== "Back_Up_Lights001" || mesh.material.name !== "White Stained Glass.001" ||
               position.count !== 511 || index.count !== 1920) return;
    if (panels.has(mesh.name)) duplicate = true;
    panels.set(mesh.name, mesh);
  });
  if (duplicate || panels.size !== (spec ? 2 : 1)) return;

  // Build separately so a partial or repacked donor cannot take the primary
  // lamps down. Check both apertures relative to the model's optical axis.
  const xyz: number[] = [], roles: number[] = [], faces: number[] = [];
  const point = new Vector3(), frame = new Matrix4(), bounds = new Box3();
  for (const left of [true, false]) {
    const mesh = panels.get(spec ? (left ? "x0_light_rev_pod_bl" : "x0_light_rev_pod_br") : "Back_Up_Lights001");
    if (!mesh) return;
    const { attributes: {position}, index } = mesh.geometry;
    const offset = spec || left ? 0 : 960;
    frame.multiplyMatrices(local, mesh.matrixWorld);
    for (const {role, ranges, box} of spec ? rally : sedan) {
      // Do not weld across the seam between amber and clear glass.
      const remap = new Map<number, number>();
      bounds.makeEmpty();
      for (const [start, end] of ranges) {
        for (let i = start; i < end; i++) {
          const vertex = index!.getX(offset + i);
          if (vertex >= position.count) return;
          if (!remap.has(vertex)) {
            point.fromBufferAttribute(position, vertex).applyMatrix4(frame);
            if (!Number.isFinite(point.x + point.y + point.z)) return;
            remap.set(vertex, roles.length);
            xyz.push(point.x, point.y, point.z);
            roles.push(role === 6 && !left ? 7 : role);
            point.x = (point.x - (spec ? .00402 : .00505)) * (left ? 1 : -1);
            bounds.expandByPoint(point);
          }
          faces.push(remap.get(vertex)!);
        }
      }
      const measured = [...bounds.min.toArray(), ...bounds.max.toArray()];
      if (measured.some((v, i) => Math.abs(v - box[i]) > .002)) return;
    }
  }
  return { xyz, roles, faces };
}
