import type { Mesh, MeshStandardMaterial, Object3D, Material } from "three";
import { emergencyLens, type EmergencyFrame } from "./emergencySignals.ts";

export const AMBULANCE_ID = "stage-silverado-ambulance";
export function isEmsVan(id: unknown) {
  return id === "review-vito-ambulance" || id === "review-shvan-92";
}

export function isEmergencyVehicle(id: unknown) {
  return id === AMBULANCE_ID || isEmsVan(id);
}

const tag = /^AvenskyEmergencyLens:(negative-x|positive-x|center):\d+$/;
type Side = "negative-x" | "positive-x" | "center";

function materialSide(material: Material): Side | undefined {
  return tag.exec(material.name)?.[1] as Side | undefined;
}

/** Only tagged, separately-authored lens surfaces; no geometry overlays.
 * Clone optical materials per instance, never mutate a shared GLTF material.
 * A wrong donor or incomplete mapping is rejected before any mutation.
 */
export function mountEmergencyLenses(root: Object3D, model: string) {
  if (model !== AMBULANCE_ID) return undefined;
  const candidates: { mesh: Mesh; original: Material | Material[] }[] = [];
  const sources = new Map<MeshStandardMaterial, Side>();
  let invalid = false;
  root.traverse(object => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    let found = false;
    for (const material of list) {
      if (!material.name.startsWith("AvenskyEmergencyLens:")) continue;
      const side = materialSide(material);
      const standard = material as MeshStandardMaterial;
      if (!side || !standard.isMeshStandardMaterial) { invalid = true; continue; }
      sources.set(standard, side);
      found = true;
    }
    if (found) candidates.push({mesh, original:mesh.material});
  });
  if (invalid || new Set(sources.values()).size !== 3) return undefined;
  const clones = new Map<Material,{material:MeshStandardMaterial;side:Side}>();
  for (const [source, side] of sources) {
    const material = source.clone();
    material.emissive.setRGB(1, 0.006, 0.012);
    material.emissiveIntensity = 0;
    clones.set(source,{material,side});
  }
  const changes = candidates.map(({mesh, original})=>{
    const replacement = (m:Material)=>clones.get(m)?.material ?? m;
    const installed = Array.isArray(original) ? original.map(replacement) : replacement(original);
    mesh.material=installed;
    return {mesh,original,installed};
  });
  let disposed = false;
  return {
    update(frame:EmergencyFrame) {
      if (disposed) return false;
      let changed = false;
      for (const {material,side} of clones.values()) {
        const intensity = emergencyLens(frame,side) * 3.6;
        if (material.emissiveIntensity !== intensity) {
          material.emissiveIntensity=intensity;
          changed=true;
        }
      }
      return changed;
    },
    dispose() {
      if(disposed)return;
      disposed=true;
      for(const {mesh,original,installed} of changes) {
        if(mesh.material===installed)mesh.material=original;
      }
      for(const {material} of clones.values())material.dispose();
    },
  };
}
