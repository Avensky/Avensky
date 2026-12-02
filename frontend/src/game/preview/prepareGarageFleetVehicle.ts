import { Color, Material, Mesh, MeshStandardMaterial, type Group } from "three";
import type { HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts";
import { applyPaintFinish } from "./garageVehiclePaint";
import { garagePaintedFinish } from "./garagePaintedFinish";
import { prepareGaragePointLights } from "./garagePointLights";

/** Fleet geometry/textures remain shared. The garage owns only its cloned
 * materials, so previewing a finish cannot recolor traffic or another car. */
export function prepareGarageFleetVehicle(source: Group) {
  const root = source.clone(true);
  const materials = new Map<Material, Material>();
  const finishes: Array<{ material: MeshStandardMaterial; factory: Color }> = [];
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const own = (sourceMaterial: Material) => {
      const existing = materials.get(sourceMaterial);
      if (existing) return existing;
      const material = sourceMaterial.clone();
      if (material instanceof MeshStandardMaterial) {
        material.onBeforeCompile = garagePaintedFinish;
        if (node.name === "paint" || material.name === "paint")
          finishes.push({ material, factory: material.color.clone() });
      }
      materials.set(sourceMaterial, material);
      return material;
    };
    node.material = Array.isArray(node.material) ? node.material.map(own) : own(node.material);
  });
  prepareGaragePointLights(root);
  return {
    root,
    paint(appearance: HeroAppearance) {
      for (const { material, factory } of finishes) {
        if (/^#[0-9a-f]{6}$/i.test(appearance.body)) material.color.set(appearance.body);
        else material.color.copy(factory);
        applyPaintFinish(material, .45, appearance.finish, appearance.metallic);
      }
    },
    dispose() { for (const material of materials.values()) material.dispose(); },
  };
}
