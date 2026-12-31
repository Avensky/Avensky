import {Mesh, MeshStandardMaterial, type Material, type Object3D} from 'three';
import type {Axle, Setup} from '../heroes/wheelStudio.ts';

type Slot = 'face' | 'lip';
type Corner = 'FL' | 'FR' | 'RL' | 'RR';
type Binding = {
  mesh: Mesh;
  index: number;
  material: MeshStandardMaterial;
  axle: Axle;
  slot: Slot;
};

export function colorChannels(id: string) {
  switch (id) {
    case 'mini': return 'Face and barrel';
    case 'charger70': return 'Rim face';
    case 'brz': return 'Face and chrome';
    default: return null;
  }
}
function channel(id: string, name: string): Slot | null {
  if (id === 'charger70' && name === 'rim') return 'face';
  if (id === 'mini' && name === 'Rim_Face') return 'face';
  if (id === 'mini' && name === 'Rim') return 'lip';
  if (id === 'brz' && /_rim$/i.test(name)) return 'face';
  if (id === 'brz' && /_rim_chrome$/i.test(name)) return 'lip';
  return null;
}
function cornerOf(mesh: Mesh, root: Object3D) {
  let result: Corner | undefined;
  for (let p: Object3D | null = mesh; p && p !== root; p = p.parent) {
    const key = /^WHEEL_(FL|FR|RL|RR)$/.exec(p.name);
    if (key) {
      if (result) return undefined;
      result = key[1] as Corner;
    }
  }
  return result;
}

// The receiver is the prepared garage instance. Never recolor a source
// material, even if a body or an accessory shares its material slot.
export function bindGarageRims(root: Object3D, id: string) {
  if (!colorChannels(id)) return null;
  const bindings = new Map<string, Binding>();
  let ambiguous = false;
  root.traverse(item => {
    if (!(item instanceof Mesh) || 'isInstancedMesh' in item) return;
    const corner = cornerOf(item, root);
    if (!corner) return;
    const materials: Material[] = Array.isArray(item.material) ? item.material : [item.material];
    materials.forEach((material, index) => {
      const slot = channel(id, material.name);
      if (!slot) return;
      const key = corner + '/' + slot;
      if (bindings.has(key) || !(material instanceof MeshStandardMaterial)
          || material.transparent || material.opacity !== 1 || material.map) {
        ambiguous = true;
        return;
      }
      bindings.set(key, {mesh: item, index, material, axle: corner[0] === 'F' ? 'front' : 'rear', slot});
    });
  });
  if (ambiguous || bindings.size !== (id === 'charger70' ? 4 : 8)) return null;
  const originals = new Map<Mesh, Material | Material[]>();
  const slots = [...bindings.values()].map(({mesh,index,material,axle,slot}) => {
    const copy = material.clone();
    // Material.clone() does not carry the scene's lighting hooks.
    copy.onBeforeCompile = material.onBeforeCompile;
    copy.customProgramCacheKey = material.customProgramCacheKey;
    if (!originals.has(mesh)) originals.set(mesh, mesh.material);
    if (Array.isArray(mesh.material)) {
      const next = [...mesh.material];
      next[index] = copy;
      mesh.material = next;
    } else mesh.material = copy;
    return {copy, axle, slot};
  });
  return {
    apply(setup: Setup) {
      for (const {copy, axle, slot} of slots) {
        const color = setup[axle][slot];
        if (/^#[0-9a-f]{6}$/i.test(color)) copy.color.set(color);
      }
    },
    dispose() {
      for (const [mesh, material] of originals) mesh.material = material;
      for (const {copy} of slots) copy.dispose();
    },
  };
}
