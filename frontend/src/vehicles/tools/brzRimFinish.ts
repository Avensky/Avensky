import { Mesh, MeshStandardMaterial, type Material, type Object3D } from "three";
import { finishDarkAlloy } from "./fleetFinish.ts";

// This slot identifies only the factory alloy face; keep the separate chrome,
// emblem, brake and rubber primitives authored.
export const BRZ_FACTORY_RIM = "M_2022_Subaru_Impreza_WRX_rim";
export function isBrzFactoryRim(material: Material): material is MeshStandardMaterial {
  return material instanceof MeshStandardMaterial && material.name === BRZ_FACTORY_RIM;
}

/** Finish the cloned body and detached wheel carriers with one material cache. */
export function prepareBrzFactoryRims(roots: readonly Object3D[]) {
  const owned = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  const originals = new Map<Mesh, Material | Material[]>();
  function repair(source: Material) {
    if (!isBrzFactoryRim(source)) return source;
    let material = owned.get(source);
    if (!material) {
      material = source.clone();
      finishDarkAlloy(material);
      owned.set(source, material);
    }
    return material;
  }
  const visit = (object: Object3D) => {
    if (!(object instanceof Mesh) || originals.has(object)) return;
    const source = object.material;
    if (Array.isArray(source) ? !source.some(isBrzFactoryRim) : !isBrzFactoryRim(source)) return;
    originals.set(object, source);
    object.material = Array.isArray(source) ? source.map(repair) : repair(source);
  };
  for (const root of roots) root.traverse(visit);
  return { dispose() {
    for (const [object, source] of originals) object.material = source;
    for (const material of owned.values()) material.dispose();
    originals.clear();
    owned.clear();
  } };
}
