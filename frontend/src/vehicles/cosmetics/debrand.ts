import { Mesh, type Object3D } from "three";

// Work per leaf, never per shared material. A logo atlas may also contain a
// gauge, lamp or grille. Mixed geometry stays in the manual UV review queue.
const isolated=/^(?:(?:front|rear|back|left|right|side|trunk|wheel|rim|hood|body|steering|center|cap|door|bumper)[ _.:-]*)*(?:logos?|badges?|emblems?|wordmarks?|sponsor[ _.-]?decals?)(?:[ ._-]*\d+)?$/i;
const shared=/light|glass|lens|ornament|opening|rotor|disc|caliper|surround|housing|holder|mount|grill|gauge|dash|display|screen|safety/i;
export function hideBrandMarks(...roots:Object3D[]) {
  const changed=new Set<Mesh>();
  for(const root of roots)root.traverseVisible(node=>{
    if(!(node instanceof Mesh) || node.children.length || !isolated.test(node.name.trim()) ||
      Array.isArray(node.material) || shared.test(node.material.name) || !node.material.visible) return;
    changed.add(node);
    node.visible=false;
  });
  return ()=>{ for(const node of changed)node.visible=true; changed.clear(); };
}
