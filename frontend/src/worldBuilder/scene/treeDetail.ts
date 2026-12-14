import { Matrix4, type Group, type InstancedMesh, type Vector3 } from "three";
import type { LayoutObject } from "../document/layoutDocument.ts";
import { stagingScenery } from "../props/stagingScenery.ts";
import { uploadInstances, type pineBatches } from "./pineLod.ts";

// Limit the GLTF cache to two species per family, even on a long drive.
export function treePalette(broadleaf: boolean, available: (url: string) => boolean) {
  const family = broadleaf ? /^stage-tree-(beech|maple|birch|oak)-/ : /^stage-tree-(pine|spruce|fir)-/;
  return stagingScenery.filter(d => d.kind === "tree" && family.test(d.id) && d.urls.some(available))
    .sort((a,b) => {
      // Prefer slender crowns that fit street planters and narrow mountain trees.
      const ratio = (s:number[]) => Math.max(s[0],s[2])/s[1];
      return ratio(a.rawSize)-ratio(b.rawSize);
    }).slice(0,2).map(definition => ({ definition, url: definition.urls.find(available)! }));
}

// Adjacent street trees can have exactly the same yaw. Stagger their
// animation and species by permanent ID, independent of selection order.
export function treeSeed(id:string) {
  let seed=2166136261;
  for(let i=0;i<id.length;i++) seed=Math.imul(seed^id.charCodeAt(i),16777619);
  return seed>>>0;
}

// Use a retention bonus as well as a wider exit radius to prevent clone churn
// at the edge of a dense stand. Indices are always in authored order.
export function nearestTrees(items: LayoutObject[], eye: Vector3, previous: number[], radius=46, retention=9, limit=8) {
  const candidates: { i:number; distance:number }[] = [];
  for (let i=0;i<items.length;i++) {
    const {position:[x,y,z],size:[,h]} = items[i];
    const d2 = (eye.x-x)**2+(eye.y-y-h*.35)**2+(eye.z-z)**2;
    if (d2>(radius+retention)**2) continue;
    const distance = Math.sqrt(d2)-(previous.includes(i)?retention:0);
    if (distance<radius) candidates.push({i,distance});
  }
  return candidates.sort((a,b)=>a.distance-b.distance).slice(0,limit).map(c=>c.i).sort((a,b)=>a-b);
}

// Only mounted, successfully loaded models replace an instance. Keep the
// current wind transform on the replacement, including during a LOD swap.
export function treeModels() {
  const ready = new Map<number,Group>();
  const shown = new Map<number,Group>();
  const collapsed = new Matrix4();
  function sync(primary:InstancedMesh, lod:ReturnType<typeof pineBatches>|null) {
    function transfer(i:number,model:Group,enter:boolean) {
      const mesh = lod ? lod.meshes[lod.level[i]] : primary;
      const slot = lod ? lod.slot[i] : i;
      if (enter) {
        mesh.getMatrixAt(slot,model.matrix);
        model.matrixWorldNeedsUpdate=true;
        collapsed.copy(model.matrix).elements.fill(0,0,12);
        mesh.setMatrixAt(slot,collapsed);
        shown.set(i,model);
      } else {
        mesh.setMatrixAt(slot,model.matrix);
        shown.delete(i);
      }
      uploadInstances(mesh.instanceMatrix,mesh.count);
    }
    for (const [i,model] of shown) if (ready.get(i)!==model) transfer(i,model,false);
    for (const [i,model] of ready) if (!shown.has(i)) transfer(i,model,true);
  }
  return {ready,sync,reset:()=>shown.clear()};
}
