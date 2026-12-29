import { Mesh, MeshStandardMaterial, type Material, type Object3D } from "three";

// Never change the shared source material. An emblem texture can also be
// used on a grille, gauge or lamp. Leave these for a verified UV mask.
const isolated=/^(?:(?:front|rear|back|left|right|side|trunk|wheel|rim|hood|body|steering|center|cap|door|bumper)[ _.:-]*)*(?:logos?|badges?|emblems?|wordmarks?|sponsor[ _.-]?decals?)(?:[ ._-]*\d+)?$/i;
const shared=/police|sheriff|patrol|emergency|rescue|light|glass|lens|ornament|opening|rotor|brake|disc|caliper|surround|housing|holder|mount|grill|gauge|dash|display|screen|safety|steering.?wheel|bumper.?support/i;
export const brandHint=/logo|badge|emblem|wordmark|crest|name.?plate|sponsor|insignia/i;
const dedicated=/(?:badge[s]?|logo[s]?|emblem[s]?|wordmark|sponsor[ _.-]?decal)[a-z]?(?:[_. -]?(?:material|alpha|max)?[a-z]?\d*)?$/i;
const rubber=/(?:^|[:_. -])(?:tire|tyre)(?:[ _.:-]?(?:material|rubber|black|mat|tread))?(?:[_.]\d+)?$/i;

export function prepareRoadFinish(...roots:Object3D[]) {
  const hidden=new Set<Mesh>();
  const changed=new Map<Mesh,Mesh["material"]>();
  const copies=new Map<Material,Material>();
  for(const root of roots)root.traverseVisible(node=>{
    if(!(node instanceof Mesh))return;
    const old=node.material;
    if(!node.children.length && isolated.test(node.name.trim()) && !Array.isArray(old) &&
        !shared.test(old.name) && old.visible){
      hidden.add(node);node.visible=false;
      return;
    }
    function adapt(source:Material) {
      if(!source.visible || shared.test(node.name+" "+source.name))return source;
      // A generic body badge can also be a service insignia. Only cover
      // identified branding on a shared body, and flag the rest for review.
      const ambiguous=Array.isArray(old) && /^body(?:[_. ]*\d+)?$/i.test(node.name) && /^badges?$/i.test(source.name);
      const overlay=!ambiguous && dedicated.test(source.name) && (Array.isArray(old) || source.alphaTest>0 ||
        source.transparent || brandHint.test(node.name)) &&
        !/paint|bodywork|atlas|interior.?trim|housing|tread|license|plate/i.test(source.name);
      // Rubber is dielectric. Respect artwork, tread maps and authored PBR
      // channels, correcting only missing or implausible bare channels.
      const tire=source instanceof MeshStandardMaterial && rubber.test(source.name) &&
        !/blur|logo|badge|letter|whitewall|decal|paint|trim/i.test(source.name) &&
        !source.transparent && !source.alphaTest && !source.alphaMap &&
        ((!source.metalnessMap && source.metalness>.08) || (!source.roughnessMap && source.roughness<.60));
      if(!overlay&&!tire)return source;
      const previous=copies.get(source);
      if(previous)return previous;
      const m=source.clone();
      m.onBeforeCompile=source.onBeforeCompile;
      m.customProgramCacheKey=source.customProgramCacheKey;
      if(overlay)m.visible=false;
      else if(m instanceof MeshStandardMaterial) {
        if(!m.metalnessMap)m.metalness=0;
        if(!m.roughnessMap)m.roughness=Math.max(.8,m.roughness);
      }
      copies.set(source,m);
      return m;
    }
    const next=Array.isArray(old)?old.map(adapt):adapt(old);
    if(Array.isArray(old)&&Array.isArray(next)?next.some((m,i)=>m!==old[i]):old!==next) {
      changed.set(node,old);node.material=next;
    }
  });
  return ()=>{
    hidden.forEach(node=>{node.visible=true;});
    changed.forEach((material,node)=>{node.material=material;});
    copies.forEach(m=>m.dispose());
    hidden.clear();changed.clear();copies.clear();
  };
}
