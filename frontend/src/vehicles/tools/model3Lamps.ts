import { Box3, InstancedMesh, Matrix4, Mesh, SkinnedMesh, Vector3, type Object3D } from "three";
import { model3Part, model3VisualId } from "./model3Optics.ts";

const frontCells = [
  [1520, .6536,.6895,1.6265, .8058,.7845,1.8537], // white brow
  [384,  .6113,.3885,1.9542, .8107,.4081,2.0821], // fog
  [308,  .6760,.6173,1.7061, .8380,.7235,1.8555], // main indicator
  [580,  .8104,.3949,1.9369, .8445,.4179,1.9643], // bumper indicator
];

// Both exports put amber inserts behind an opaque copy of the same strip.
// Fit the visible face once. Its slanted row at 525 mm separates the inboard
// reverse cell from the outboard signal. Keep the red light guides on their
// own circuit so the two stop bars and centre stop can remain brake-only.
const rearCells = [
  [1072, .62401,.78460,-2.30849, .82491,.93641,-2.11941], // outer guide
  [592,  .40752,.83850,-2.38047, .63068,.93592,-2.26567], // trunk guide
  [116,  .47151,.86916,-2.35373, .52667,.87730,-2.33251], // reverse
  [196,  .52356,.86848,-2.33575, .61914,.87730,-2.29180], // turn
];

export function model3LampGroup(id: string, root: Object3D, local: Matrix4, end: "front" | "rear") {
  if (id !== "review-model-3-realistic-graphics" && id !== "review-model-3-standard-source") return;
  const visual = model3VisualId(id, root);
  const front = end === "front";
  const cells = front ? frontCells : rearCells;
  const panels = new Map<string, Mesh>();
  let duplicate = false;
  root.traverseVisible(mesh => {
    if (!(mesh instanceof Mesh) || mesh instanceof InstancedMesh || mesh instanceof SkinnedMesh ||
        Array.isArray(mesh.material) || !mesh.material.visible) return;
    const insert = model3Part(visual, mesh)?.[4];
    if (!insert || (typeof insert === "number") !== front) return;
    if (panels.has(mesh.name)) duplicate = true;
    panels.set(mesh.name, mesh);
  });
  if (duplicate || panels.size !== (front ? 8 : 4)) return;

  const xyz: number[] = [], roles: number[] = [], faces: number[] = [];
  const checks = Array.from({ length: 8 }, () => ({ box: new Box3(), count: 0 }));
  const frame = new Matrix4();
  for (const mesh of panels.values()) {
    const insert = model3Part(visual, mesh)![4];
    const { attributes: {position}, index, drawRange, groups } = mesh.geometry;
    if (!index || position.itemSize !== 3 || groups.length || drawRange.start || drawRange.count < index.count) return;
    frame.multiplyMatrices(local, mesh.matrixWorld);
    const points = Array.from({ length: position.count }, (_, i) =>
      new Vector3().fromBufferAttribute(position, i).applyMatrix4(frame));
    // Duplicate only the seam vertices. No triangle interpolates lamp roles.
    const remap = new Map<number, number>();
    for (let i = 0; i < index.count; i += 3) {
      const a = points[index.getX(i)], b = points[index.getX(i+1)], c = points[index.getX(i+2)];
      if (!a || !b || !c || a.x * b.x <= 0 || a.x * c.x <= 0) return;
      const left = a.x > 0;
      if ((insert === "left" && !left) || (insert === "right" && left)) return;
      const cell = front ? (insert === 14 ? 0 : insert === 3 ? 1 : position.count === 181 ? 2 : 3) :
        insert === "bar" ? (Math.abs(a.x + b.x + c.x) < 3 * .525 ? 2 : 3) :
        insert === "outer" ? 0 : 1;
      const turn = left ? 6 : 7;
      const role = front ? (cell === 0 ? 14 : cell === 1 ? 3 : turn) :
        cell < 2 ? 13 : cell === 2 ? 11 : turn;
      const check = checks[cell * 2 + (left ? 0 : 1)];
      check.count++;
      for (let j = i; j < i + 3; j++) {
        const vertex = index.getX(j), key = vertex + role * position.count;
        if (!remap.has(key)) {
          const p = points[vertex];
          if (!Number.isFinite(p.x + p.y + p.z)) return;
          check.box.expandByPoint(p);
          remap.set(key, roles.length);
          xyz.push(p.x, p.y, p.z);
          roles.push(role);
        }
        faces.push(remap.get(key)!);
      }
    }
  }
  for (const [i, {box: {min, max}, count}] of checks.entries()) {
    const [expected, ...bounds] = cells[Math.floor(i / 2)];
    const measured = [i % 2 ? -max.x : min.x, min.y, min.z, i % 2 ? -min.x : max.x, max.y, max.z];
    if (count !== expected || measured.some((v, j) => Math.abs(v - bounds[j]) > .002)) return;
  }
  return { xyz, roles, faces };
}
