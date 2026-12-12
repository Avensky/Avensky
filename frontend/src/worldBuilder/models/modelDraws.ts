import { BufferGeometry, Matrix4, Mesh, Vector3, type Material, type Object3D } from "three";
import { prepareGarageDisplay } from "../../game/preview/prepareGarageDisplay";
import type { ModelAsset } from "./modelCatalog";
import { buildingRole, garageRole, isGarageModule, type ModelRole } from "./modelRoles";
import { isLandingStageAsset, landingStageRole } from "./landingStageModel";
import { isLoftInterior13Asset, loftInterior13Role } from "./loftInterior13.ts";

export type ModelDraw = { role: ModelRole; geometry: BufferGeometry; material: Material };
const visualCache = new WeakMap<Object3D, ModelDraw[]>();
export function modelDraws(scene: Object3D, a: ModelAsset): ModelDraw[] {
  const cached = visualCache.get(scene);
  if (cached) return cached;
  // Garage lighting/material edits belong to the selection garage only; keep
  // incoming city buildings in their authored material state.
  const display =
    a.id === "selection_garage"
      ? prepareGarageDisplay(scene)
      : { root: scene.clone(true) };
  display.root.updateMatrixWorld(true);
  const out: ModelDraw[] = [];
  const classifyByFace = a.category === "buildings" || a.category === "city-props";
  const normalize = new Matrix4()
    .makeScale(...(a.size.map((v) => 1 / v) as [number, number, number]))
    .multiply(
      new Matrix4().makeTranslation(-a.origin[0], -a.origin[1], -a.origin[2]),
    )
    .multiply(
      new Matrix4().makeScale(a.source_scale, a.source_scale, a.source_scale),
    );
  display.root.traverseVisible((node) => {
    if (!(node instanceof Mesh)) return;
    let name = String(node.userData.name ?? node.name);
    for (let owner: Object3D | null = node; owner; owner = owner.parent) {
      const candidate = String(owner.userData.name ?? owner.name);
      if (isGarageModule(candidate)) {
        name = candidate;
        break;
      }
    }
    const g = node.geometry
        .clone()
        .applyMatrix4(
          new Matrix4().multiplyMatrices(normalize, node.matrixWorld),
        ),
      p = g.getAttribute("position"),
      materials = Array.isArray(node.material)
        ? node.material
        : [node.material];
    const groups = g.groups.length
      ? g.groups
      : [{ start: 0, count: g.index?.count ?? p.count, materialIndex: 0 }];
    // Keep garage detail on the fast node-role path; commercial building shells
    // use the same face classification as their measured collision catalog.
    const key = name.replace(/[^a-zA-Z0-9]/g, "").toLowerCase(),
      uniform =
        isLoftInterior13Asset(a.id)
          ? loftInterior13Role(node.userData.avenskyRole)
          : classifyByFace || key === "basefull" || key === "basesol"
          ? null
          : garageRole(name, 0, 0);
    for (const group of groups) {
      const material = materials[group.materialIndex ?? 0];
      const role = isLandingStageAsset(a.id) ? landingStageRole(name,material.name) : uniform;
      if (role !== null) {
        if (role !== "omit") {
          const geometry = g.clone();
          geometry.clearGroups();
          const indices = g.index
            ? Array.from(g.index.array).slice(
                group.start,
                group.start + group.count,
              )
            : Array.from({ length: group.count }, (_, i) => group.start + i);
          geometry.setIndex(indices);
          geometry.computeBoundingSphere();
          out.push({
            role,
            geometry,
            material,
          });
        }
        continue;
      }
      const byRole = new Map<ModelRole, number[]>();
      for (let i = group.start; i < group.start + group.count; i += 3) {
        const tri = [0, 1, 2].map((k) =>
            g.index ? g.index.getX(i + k) : i + k,
          ),
          v = tri.map(
            (k) =>
              new Vector3(
                p.getX(k) * a.size[0] + a.origin[0],
                p.getY(k) * a.size[1] + a.origin[1],
                p.getZ(k) * a.size[2] + a.origin[2],
              ),
          ),
          normal = v[1]
            .clone()
            .sub(v[0])
            .cross(v[2].clone().sub(v[0]))
            .normalize(),
          centerY = v.reduce((n, p) => n + p.y, 0) / 3,
          role = classifyByFace
            ? buildingRole(centerY, a.origin[1], a.size[1], normal.y)
            : garageRole(name, centerY, normal.y);
        if (role === "omit") continue;
        const list = byRole.get(role) ?? [];
        list.push(...tri);
        byRole.set(role, list);
      }
      for (const [role, indices] of byRole) {
        const geometry = g.clone();
        geometry.clearGroups();
        geometry.setIndex(indices);
        geometry.computeBoundingSphere();
        out.push({
          role,
          geometry,
          material: materials[group.materialIndex ?? 0],
        });
      }
    }
    g.dispose();
  });
  visualCache.set(scene, out);
  return out;
}
export function releaseModelDraws(scene: Object3D) {
  visualCache.get(scene)?.forEach(draw => draw.geometry.dispose());
  visualCache.delete(scene);
}
