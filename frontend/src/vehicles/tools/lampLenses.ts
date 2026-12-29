import { applyReflector, opticRole } from "./vehicleOptics.ts";
import { ae86LampPart } from "./ae86Lamps.ts";
import {Mesh,MeshStandardMaterial,type Material,type Object3D} from 'three';

/** Own the lens variants and the AE86 reflector finish for this instance.
 * Keep the cached GLTF, unrelated trim and windows untouched. */
export function prepareLampLenses(root:Object3D, model?:string) {
  const owned=new Map<Material,Material>();
  const reflectors = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  const opticalParts: Material[] = [];
  const restore:Array<[Mesh,Material|Material[]]>=[];
  root.traverse(node=>{
    if (!(node instanceof Mesh)) return;
    const original=node.material;
    const adapt=(m:Material)=>{
      if (model === "ae86" && !Array.isArray(original)) {
        const part = ae86LampPart(node, m);
        if (part) { opticalParts.push(part); return part; }
      }
      if (m instanceof MeshStandardMaterial && !m.emissiveMap && (!m.emissiveIntensity || !m.emissive.getHex()) &&
          opticRole(m.name, Array.isArray(original) ? "" : node.name) === "reflector") {
        let copy = reflectors.get(m);
        if (!copy) {
          copy = m.clone();
          applyReflector(copy, m);
          reflectors.set(m, copy);
        }
        return copy;
      }
      const name=m.name.toLowerCase();
      const named=/(lamp|light).*(glass|cover|lens)|(glass|cover|lens).*(lamp|light)|^(glass(red|amber)|(red|orange|amber|ambar|oarnge)_glass)(\.|$)/.test(name);
      if (/housing|reflector|bulb|emitter|socket|bezel/.test(name) || m.alphaTest > 0) return m;
      const cover=named || (/^(head|tail)(light|lamp).*?(cover|lens|glass)|^lightlenses/i.test(node.name) && !Array.isArray(original));
      const alwaysRed=/^color_b03_1$/.test(name) && m instanceof MeshStandardMaterial;
      if(!cover&&!alwaysRed)return m;
      let lens=owned.get(m);
      if(!lens){
        lens=m.clone();
        if(cover){
          lens.transparent=true;lens.alphaTest=0;lens.depthWrite=false;
          lens.opacity=m.opacity>0 ? Math.min(m.opacity,named ? .48 : .32) : .22;
        }
        if(alwaysRed && lens instanceof MeshStandardMaterial) lens.emissiveIntensity=0;
        owned.set(m,lens);
      }
      return lens;
    };
    const next=Array.isArray(original)?original.map(adapt):adapt(original);
    if(Array.isArray(original)?(next as Material[]).some((m,i)=>m!==original[i]):next!==original){
      restore.push([node,original]);node.material=next;
    }
  });
  return () => {
    for (const [node, original] of restore) node.material = original;
    for (const m of owned.values()) m.dispose();
    for (const m of opticalParts) m.dispose();
    for (const m of reflectors.values()) m.dispose();
    reflectors.clear();
  };
}
