import { indexFingerprint } from "../damage/roadPartSlices.ts";
import { Mesh, type Object3D } from "three";

// The two thin axle-wide overlays share their silver material with interior
// trim. Each sits less than half a millimetre above the plain black caps.
// unpackAxles retains the full attributes and splits only the index buffer.
function hubMark(mesh: Mesh, left: number) {
  const { index, attributes: { position } } = mesh.geometry;
  if (position?.count !== 2618 || !index || (index.count !== 14544 && index.count !== 7272)) return false;
  let negative = 0;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    if (x < 0) negative++;
    if (!(Math.abs(x - (x < 0 ? left : .127367)) < .00022 &&
        Math.hypot(position.getY(i), position.getZ(i)) < .0231)) return false;
  }
  if (negative !== 1309) return false;
  if (index.count === 7272) {
    const side = position.getX(index.getX(0)) < 0;
    for (let i = 1; i < index.count; i++) {
      if ((position.getX(index.getX(i)) < 0) !== side) return false;
    }
  }
  return true;
}

// Each front caliper has a separate four-vertex print above the casting.
function brakeMark(mesh: Mesh, x: number) {
  const { index, attributes: { position, uv } } = mesh.geometry;
  if (position?.count !== 4 || uv?.count !== 4 || index?.count !== 6) return false;
  for (let i = 0; i < 4; i++) {
    if (!(Math.abs(position.getX(i) - x) < .00001 && Math.abs(position.getY(i) + .164) < .017 &&
        Math.abs(position.getZ(i) - .01) < .069 && uv.getX(i) > .072 && uv.getX(i) < .952 &&
        uv.getY(i) > .801 && uv.getY(i) < .985)) return false;
  }
  return true;
}

export function cleanModel3Wheels(id: string, root: Object3D) {
  const standard = id === "review-model-3-standard-source";
  if (!standard && id !== "review-model-3-realistic-graphics") return;
  const hidden: Mesh[] = [];
  root.traverse(mesh => {
    if (!(mesh instanceof Mesh) || !mesh.visible || mesh.children.length || Array.isArray(mesh.material)) return;
    const slot = mesh.material.name;
    // The two raised body emblems share their chrome slot with interior
    // trim. Keep the continuous painted hood and hatch underneath them.
    const hood = mesh.name === (standard ? "AL_UNCLASSIFIED_00172" : "Object_448");
    const hatch = mesh.name === (standard ? "AL_UNCLASSIFIED_00005" : "Object_258");
    if ((hood || hatch) && slot === (standard ? "AL_MATERIAL_00000" : "movsteer_1.0.1") &&
        mesh.geometry.attributes.position?.count === 2026 && mesh.geometry.index?.count === 11244 &&
        indexFingerprint(mesh.geometry) === (hood ? 2758764117 : 2646503996)) {
      mesh.visible = false;
      hidden.push(mesh);
    }
    if (standard) return;
    if (slot === "movsteer_1.0.1" && (
        (mesh.name === "Object_458" && hubMark(mesh, -1.977371)) ||
        (mesh.name === "Object_473" && hubMark(mesh, -1.944533))) ||
        slot === "hub_rf.1" && (
        (mesh.name === "Object_17" && brakeMark(mesh, .109567)) ||
        (mesh.name === "Object_22" && brakeMark(mesh, -.097067)))) {
      mesh.visible = false;
      hidden.push(mesh);
    }
  });
  if (hidden.length) return () => {
    for (const mesh of hidden.splice(0)) mesh.visible = true;
  };
}
