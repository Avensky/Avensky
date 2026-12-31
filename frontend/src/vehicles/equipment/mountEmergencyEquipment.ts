import { BoxGeometry, Group, Mesh, MeshStandardMaterial, type Object3D } from "three";
import { emergencyLens, type EmergencyFrame } from "../emergency/emergencySignals.ts";
import { equipmentPart, resolveEquipmentPlan, type EquipmentSelection, type EquipmentSurvey } from "./emergencyEquipment.ts";

type Side = "negative-x"|"positive-x"|"center";
const mountName="Avensky:EmergencyEquipmentPreview";
const validLight = (n:number) => Number.isFinite(n) ? Math.max(0,Math.min(1,n)) : 0;

/** Original low-poly equipment components, for a private/static equipment
 * inspection or future authenticated integration. The caller supplies the
 * accepted clock frame; no timers, new AudioContext, scene lights or shadows.
 * The preview never changes the donor or owns its cached GLTF resources. */
export function mountEmergencyEquipmentPreview(root:Object3D, survey:EquipmentSurvey,
  active:{vehicleId:string;assetSha256:string}, selections:readonly EquipmentSelection[]) {
  if(root.getObjectByName(mountName)) return {ok:false as const,reason:"equipment already mounted"};
  const plan=resolveEquipmentPlan(survey,active,selections);
  if(!plan.ok)return plan;
  const group=new Group();group.name=mountName;
  const geometry:BoxGeometry[]=[], materials:MeshStandardMaterial[]=[];
  const lenses:{material:MeshStandardMaterial;side:Side}[]=[];
  let disposed=false;
  const make=(parent:Group,name:string,size:readonly [number,number,number],
    position:readonly [number,number,number],color:number,emissive?:{color:number;side:Side})=>{
    const g=new BoxGeometry(...size), m=new MeshStandardMaterial({color,roughness:.35,metalness:.25});
    geometry.push(g);materials.push(m);
    if(emissive){m.emissive.setHex(emissive.color);m.emissiveIntensity=0;lenses.push({material:m,side:emissive.side});}
    const mesh=new Mesh(g,m);mesh.name=name;mesh.position.set(...position);parent.add(mesh);return mesh;
  };
  for(const item of plan.items){
    const {socket,part:id}=item, part=equipmentPart(id);
    const unit=new Group();unit.name=id;unit.position.set(...socket.origin);group.add(unit);
    const [w,h,z]=part.size;
    if(part.colors){
      const [left,right,center]=part.colors;
      make(unit,"lower housing",[w,.024,z],[0,.062,0],0x26313c);
      make(unit,"upper housing",[w-.012,.016,z-.012],[0,.132,0],0x26313c);
      for(const sign of [-1,1])make(unit,"roof support",[.083,.05,.126],[sign*socket.feet!,.025,0],0x27323d);
      make(unit,"negative-x optical lens",[.455,.046,.176],[-.326,.098,0],left,{color:left,side:"negative-x"});
      make(unit,"positive-x optical lens",[.455,.046,.176],[.326,.098,0],right,{color:right,side:"positive-x"});
      make(unit,"centre optical lens",[.15,.046,.176],[0,.098,0],center,{color:center,side:"center"});
    }else if(part.siren){
      make(unit,"speaker enclosure",[w,h,z-.014],[0,h/2,-.007],0x303b44);
      for(let i=0;i<5;i++)make(unit,"speaker grille",[w-.025,.012,.014],[0,.03+i*.025,z/2-.007],0x10171d);
    }else if(id==="medical-response-case"){
      make(unit,"case shell",[w,h-.065,z],[0,(h-.065)/2,0],0x1b625c);
      make(unit,"lid",[w,.037,z],[0,h-.065+.0185,0],0x17453f);
      for(const sign of [-1,1])make(unit,"clasp",[.045,.056,.012],[sign*.14,.235,z/2-.006],0xc9d5d3);
      make(unit,"handle",[.17,.028,.035],[0,h-.014,0],0x20272b);
    }else{
      make(unit,"stretcher mattress",[w-.06,.085,z-.08],[0,h-.085/2,0],0x245d66);
      for(const sign of [-1,1])make(unit,"stretcher rail",[.024,.075,z],[sign*(w-.024)/2,.13,0],0xc4c9cd);
      for(const sign of [-1,1])make(unit,"stretcher foot",[w-.06,.095,.065],[0,.0475,sign*.62],0x45515a);
    }
  }
  root.add(group);
  return {ok:true as const,group,
    update(frame:EmergencyFrame){
      if(disposed)return false;
      let changed=false;
      for(const {material,side} of lenses){
        const intensity=frame.mode==="off"?0:validLight(emergencyLens(frame,side))*3.6;
        if(material.emissiveIntensity!==intensity){material.emissiveIntensity=intensity;changed=true;}
      }
      return changed;
    },
    // Capability metadata only. Driving audio must be mounted by the shared
    // audio owner with server-authoritative state, never the preview.
    sirenMode(frame:EmergencyFrame){
      return !disposed && plan.items.some(item=>equipmentPart(item.part).siren) &&
        ((frame.mode==="wail"&&frame.siren==="wail")||(frame.mode==="yelp"&&frame.siren==="yelp"))?frame.siren:null;
    },
    dispose(){if(disposed)return;disposed=true;group.removeFromParent();
      geometry.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());},
  };
}
