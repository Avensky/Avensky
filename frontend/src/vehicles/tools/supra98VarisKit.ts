import { Box3, DoubleSide, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3, type Material, type Object3D } from "three";
import {registerHoodHingeAccessory} from "../damage/roadParts.ts";
import {applyTrialPaint, finishes, type TrialStyle} from "../cosmetics/trialFinish.ts";

// Candidate-only adapter. Deliberately not imported by the live roster,
// garage or driving model until the private release and actual QA pass.
// Keep the saved vehicle identity, native chassis and factory rig unchanged.
const FACTORY = [
  ["bonnet_ok001_1",964,3222,0x5e884ec5], ["bonnet_ok001",38,90,1829204088],
  ["bonnet_ok001_3",140,204,619684413], ["boot_ok001_2",1935,7293,0xd083e715],
  ["boot_ok001",1645,3981,0x6584fba4], ["stiv_r34_tailgateglass",532,1494,0xf8cbb975],
  ["boot_ok001_1",96,288,0x347ac33b], ["boot_ok001_3",26,78,0xd5f13076],
  ["boot_ok001_4",74,114,0xa13ecf75], ["bonnet_ok001_2",23,69,0x6273d19],
] as const;
const PARTS = [
  ["varis-hatch-shell",2286*3,"selected-body-paint"],
  ["factory-lamp-flange",16*3,"selected-body-paint"],
  ["factory-retained-trim",203*3,"selected-body-paint"],
  ["lamp-mount-left",36,"interior-plastic"], ["lamp-mount-right",36,"interior-plastic"],
  ["varis-hood-paint",3378,"selected-body-paint"], ["varis-hood-carbon",992*3,"carbon-insert"],
] as const;
// Reviewed game-only pivot correction, measured using the A80 1.25
// model registration. This is not a claim about the original hinge hardware.
const HATCH_HINGE_RAISE_MM=25, A80_SOURCE_PHYSICAL_MM=1250;
const leases=new WeakSet<Object3D>();
const hash=(a:ArrayLike<number>)=>{let h=2166136261;for(let i=0;i<a.length;i++)h=Math.imul(h^a[i],16777619)>>>0;return h;};
function unique(root:Object3D,name:string) {
  const matches:Mesh[]=[];root.traverse(o=>{if(o instanceof Mesh&&o.name===name)matches.push(o);});
  return matches.length===1&&(matches[0].material instanceof MeshStandardMaterial)?matches[0]:undefined;
}
function rootPoints(root:Object3D,mesh:Mesh) {
  mesh.updateWorldMatrix(true,false);const transform=root.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const a=mesh.geometry.attributes.position;
  return Array.from({length:a.count},(_,i)=>new Vector3().fromBufferAttribute(a,i).applyMatrix4(transform));
}
// The two stock seat-support islands attach to the stock skin, but are
// detached from the fitted shell. Re-seat each whole island using the
// reviewed mirrored physical offset, preserving the original local UV,
// normal/tangent and index buffers and the factory geometry itself.
function fitVarisSeatSupports(root:Object3D,mesh:Mesh) {
  const points=rootPoints(root,mesh),index=mesh.geometry.index!.array,sides=points.map(p=>p.x<0?-1:1);
  const triangles=[0,0];
  for(let i=0;i<index.length;i+=3){
    const side=sides[index[i]];
    if(sides[index[i+1]]!==side||sides[index[i+2]]!==side)throw new Error("A80 mirrored seat support topology changed");
    triangles[side<0?0:1]++;
  }
  if(triangles[0]!==19||triangles[1]!==19||sides.filter(s=>s<0).length!==37||sides.filter(s=>s>0).length!==37)
    throw new Error("A80 seat support islands changed");
  const into=mesh.matrixWorld.clone().invert().multiply(root.matrixWorld),geometry=mesh.geometry.clone(),position=geometry.attributes.position;
  for(let i=0;i<points.length;i++){
    const p=points[i].clone().add(new Vector3(sides[i]*12,14,-3).divideScalar(A80_SOURCE_PHYSICAL_MM)).applyMatrix4(into);
    position.setXYZ(i,p.x,p.y,p.z);
  }
  position.needsUpdate=true;geometry.computeBoundingBox();geometry.computeBoundingSphere();
  return geometry;
}
function hatchPivot(root:Object3D,mesh:Mesh) {
  // Match the exact stock center island used by the offline sweep, not the
  // variant's lip or the stock high wing. The roof-edge estimate alone
  // collided throughout opening; lift its virtual axis 25 physical mm.
  // This keeps every attached panel on one fixed transverse rotation
  // and leaves the exact closed pose untouched.
  const points=rootPoints(root,mesh),indices=mesh.geometry.index!.array,parents=points.map((_,i)=>i),weld=new Map<string,number>();
  const find=(i:number):number=>parents[i]===i?i:parents[i]=find(parents[i]);
  const join=(a:number,b:number)=>{a=find(a);b=find(b);if(a!==b)parents[b]=a;};
  for(let i=0;i<points.length;i++){
    const key=points[i].toArray().map(n=>Math.round(n*10000)).join(","),old=weld.get(key);
    if(old!==undefined)join(i,old);else weld.set(key,i);
  }
  for(let i=0;i<indices.length;i+=3){join(indices[i],indices[i+1]);join(indices[i],indices[i+2]);}
  const groups=new Map<number,number[]>();for(let i=0;i<indices.length;i+=3){const k=find(indices[i]),g=groups.get(k)??[];g.push(indices[i],indices[i+1],indices[i+2]);groups.set(k,g);}
  const target=[...groups.values()].filter(g=>g.length===1034*3&&new Set(g).size===818);
  if(target.length!==1)throw new Error("A80 center hatch island changed");
  const frame=target[0].map(i=>points[i]),bounds=new Box3().setFromPoints(frame),top=bounds.max.z,edge=frame.filter(p=>p.z>=top-.025);
  if(!edge.length)throw new Error("A80 trial hatch hinge unavailable");
  const pivot=bounds.getCenter(new Vector3());pivot.set(pivot.x,edge.reduce((s,p)=>s+p.y,0)/edge.length+HATCH_HINGE_RAISE_MM/A80_SOURCE_PHYSICAL_MM,top);
  return pivot;
}
function restPose(root:Object3D,objects:readonly Mesh[]) {
  root.updateWorldMatrix(true,true);const inverse=root.matrixWorld.clone().invert();
  const rows=objects.map(mesh=>({mesh,rest:mesh.matrix.clone(),auto:mesh.matrixAutoUpdate,
    from:inverse.clone().multiply(mesh.matrixWorld),into:mesh.parent!.matrixWorld.clone().invert().multiply(root.matrixWorld)}));
  return {
    move(transform:Matrix4){for(const {mesh,from,into} of rows){mesh.matrixAutoUpdate=false;mesh.matrix.copy(into).multiply(transform).multiply(from);mesh.matrixWorldNeedsUpdate=true;}},
    restore(){for(const {mesh,rest,auto} of rows){mesh.matrix.copy(rest);mesh.matrixAutoUpdate=auto;mesh.matrixWorldNeedsUpdate=true;}},
  };
}
const rotate=(p:Vector3,radians:number)=>new Matrix4().makeTranslation(p.x,p.y,p.z)
  .multiply(new Matrix4().makeRotationX(radians)).multiply(new Matrix4().makeTranslation(-p.x,-p.y,-p.z));
export type VarisPaint={color:string;roughness:number;metalness:number};
export type VarisKitChoice="factory"|"varis-shallow-clean";

/** Own the shared A80 finish for an isolated kit preview. The paint helper
 * remembers material references, so its cleanup must run before a kit
 * writes masks or removes parts. Repaint the resulting assembly afterward.
 * The live garage must delegate its paint effect while this lease is active;
 * it must not also run an independent applyTrialPaint on this root. */
export function createVarisFinishLease(root:Object3D) {
  let style:TrialStyle|undefined, release:(()=>void)|undefined;
  function clear(){const previous=release;release=undefined;previous?.();}
  function apply(){if(style)release=applyTrialPaint(root,"stage-supra-1998",style);}
  return {
    get active(){return Boolean(style);},
    set(next?:TrialStyle){
      if(next&&(!Object.hasOwn(finishes,next.finish)||(next.color!==""&&!/^#[0-9a-f]{6}$/i.test(next.color))))
        throw new Error("Invalid A80 trial finish");
      clear();style=next?.color?{...next}:undefined;apply();
    },
    transition(change:()=>void){
      clear();
      try{change();}finally{apply();}
    },
    dispose(){clear();style=undefined;},
  };
}


// The four painted pieces share a finish, but all have exposed back faces
// when lifted. Keep the stock paint values without its stock-only UV masks.
// The insert retains its own two texture references and never takes body dye.
export function createVarisKitFinish(factory: MeshStandardMaterial) {
  const paint = new MeshStandardMaterial({
    name: "wigeon", color: factory.color, roughness: factory.roughness,
    metalness: factory.metalness, side: DoubleSide,
  });
  return {
    paint,
    forPart(role: typeof PARTS[number][2], source: MeshStandardMaterial) {
      if (role === "selected-body-paint") {
        if (source.side !== DoubleSide) throw new Error("Unexpected A80 panel sidedness");
        return paint;
      }
      if (role === "carbon-insert" &&
          (!source.map?.isTexture || !source.normalMap?.isTexture || source.map === source.normalMap))
        throw new Error("Incomplete A80 carbon finish");
      return source.clone();
    },
  };
}

/** Assemble only into an explicitly isolated review clone. Callers may not
 * treat a successful mount or review motion as driving admission or an OEM/
 * live gameplay hatch joint.
 * The factory hood stays the parent, including for existing damage motion.
 * Do not clone/hide the entire car or replace lamp/glass materials. */
export function prepareSupra98VarisKitCandidate(root:Object3D,kit:Object3D) {
  if(leases.has(root))throw new Error("A80 candidate mount already owned");
  if(kit.userData.candidate!=="A80-varis-shallow-hood-clean-hatch"||
     kit.userData.activation!=="held-until-runtime-and-private-publication-verified")throw new Error("Unknown A80 private kit");
  root.updateWorldMatrix(true,true);kit.updateWorldMatrix(true,true);
  const source=new Map<string,Mesh>();for(const [name,v,i,h] of FACTORY){
    const mesh=unique(root,name);
    if(!mesh||!mesh.parent||mesh.geometry.attributes.position?.count!==v||mesh.geometry.index?.count!==i||hash(mesh.geometry.index.array)!==h)
      throw new Error("A80 source mesh changed: "+name);
    source.set(name,mesh);
  }
  const inputs=PARTS.map(([name,count,role])=>{
    const mesh=unique(kit,name);
    if(!mesh||mesh.geometry.index?.count!==count||mesh.userData.partRole!==role||
       !mesh.geometry.attributes.position||!mesh.geometry.attributes.normal||!mesh.geometry.attributes.uv)
      throw new Error("Incomplete A80 candidate part: "+name);
    return {name,role,mesh};
  });
  let meshCount=0;kit.traverse(o=>{if(o instanceof Mesh)meshCount++;});if(meshCount!==inputs.length)throw new Error("Unexpected A80 candidate parts");
  const get=(name:string)=>source.get(name)!;
  const hood=get("bonnet_ok001_1"),hatch=get("boot_ok001_2"),badge=get("bonnet_ok001_2"),
    hoodMaterial=hood.material as MeshStandardMaterial,hatchMaterial=hatch.material as MeshStandardMaterial,badgeVisible=badge.visible,
    seatSupport=get("boot_ok001_4"),supportMaterial=seatSupport.material as MeshStandardMaterial;
  if(hoodMaterial.name!=="wigeon"||hatchMaterial.name!=="wigeon"||supportMaterial.name!=="Toyota_Supra_Engine"||(badge.material as Material).name!=="Toyota_Supra_Badge")
    throw new Error("A80 factory paint/badge identity changed");
  const hoodObjects=[hood,get("bonnet_ok001"),get("bonnet_ok001_3")],hatchObjects=[hatch,get("boot_ok001"),get("stiv_r34_tailgateglass"),
    get("boot_ok001_1"),get("boot_ok001_3"),get("boot_ok001_4"),badge];
  const hoodPose=restPose(root,hoodObjects),hatchPose=restPose(root,hatchObjects),hp=hatchPivot(root,hatch);
  const allHoodPoints=hoodObjects.flatMap(o=>rootPoints(root,o)),hb=new Box3().setFromPoints(allHoodPoints),rear=allHoodPoints.filter(p=>p.z<=hb.min.z+1e-5);
  if(!rear.length||hb.isEmpty())throw new Error("A80 stock hood hinge unavailable");
  const bonnetPivot=hb.getCenter(new Vector3());bonnetPivot.set(bonnetPivot.x,(Math.min(...rear.map(p=>p.y))+Math.max(...rear.map(p=>p.y)))/2,hb.min.z);
  const fittedSupportGeometry=fitVarisSeatSupports(root,seatSupport);
  const fittedSupport=new Mesh(fittedSupportGeometry,supportMaterial);
  fittedSupport.name="varis-fitted-seat-supports";fittedSupport.castShadow=seatSupport.castShadow;fittedSupport.receiveShadow=seatSupport.receiveShadow;
  const {paint,forPart}=createVarisKitFinish(hoodMaterial);
  const maskHood=hoodMaterial.clone(),maskHatch=hatchMaterial.clone(),maskSupport=supportMaterial.clone();
  maskHood.visible=false;maskHatch.visible=false;maskSupport.visible=false;
  const owned=[paint,maskHood,maskHatch,maskSupport],hoodGroup=new Group(),hatchGroup=new Group();hoodGroup.name="A80 Varis shallow hood candidate";hatchGroup.name="A80 Varis clean hatch candidate";
  const kitInverse=kit.matrixWorld.clone().invert(),rootFrame=root.matrixWorld.clone();
  const attachBasis=(target:Mesh,group:Group)=>{group.matrixAutoUpdate=false;group.matrix.copy(target.matrixWorld.clone().invert().multiply(rootFrame));};
  attachBasis(hood,hoodGroup);attachBasis(hatch,hatchGroup);
  try{
    for(const {name,role,mesh} of inputs){
      const material=forPart(role,mesh.material as MeshStandardMaterial);
      if(material!==paint)owned.push(material);
      const part=new Mesh(mesh.geometry,material);part.name=name;part.userData.partRole=role;part.matrixAutoUpdate=false;
      part.matrix.copy(kitInverse).multiply(mesh.matrixWorld);part.castShadow=true;part.receiveShadow=true;
      if(name.startsWith("varis-hood-")){registerHoodHingeAccessory(part);hoodGroup.add(part);}else hatchGroup.add(part);
    }
  }catch(e){for(const material of owned)material.dispose();fittedSupportGeometry.dispose();throw e;}
  leases.add(root);let choice:VarisKitChoice="factory",disposed=false;
  const finish=createVarisFinishLease(root);
  const alive=()=>{if(disposed)throw new Error("Disposed A80 candidate mount");};
  function select(next:VarisKitChoice){
    alive();if(next!=="factory"&&next!=="varis-shallow-clean")throw new Error("Unknown A80 kit selection");
    if(next===choice)return;
    finish.transition(()=>{
      hoodPose.restore();hatchPose.restore();
      if(next==="factory"){
        hoodGroup.removeFromParent();hatchGroup.removeFromParent();fittedSupport.removeFromParent();
        hood.material=hoodMaterial;hatch.material=hatchMaterial;seatSupport.material=supportMaterial;badge.visible=badgeVisible;
      }else{
        // Keep the immutable source mesh in the scene and hide only its draw.
        // Child parts follow the factory hood transform, not a second pivot.
        hood.material=maskHood;hatch.material=maskHatch;seatSupport.material=maskSupport;badge.visible=false;
        hood.add(hoodGroup);hatch.add(hatchGroup);seatSupport.add(fittedSupport);
      }
      choice=next;root.updateWorldMatrix(true,true);
    });
  }
  // Low-level candidate-only material diagnostic, not a saved garage finish.
  function setPaint(style:VarisPaint){
    alive();if(finish.active)throw new Error("A80 trial finish owns paint");
    if(!/^#[0-9a-f]{6}$/i.test(style.color)||!Number.isFinite(style.roughness)||style.roughness<0||style.roughness>1||
      !Number.isFinite(style.metalness)||style.metalness<0||style.metalness>1)throw new Error("Invalid A80 paint");
    paint.color.set(style.color);paint.roughness=style.roughness;paint.metalness=style.metalness;
  }
  function setPreviewPose(hoodDegrees:number,hatchDegrees:number){
    alive();if(choice!=="varis-shallow-clean")throw new Error("Candidate preview is not mounted");
    if(!Number.isFinite(hoodDegrees)||hoodDegrees<0||hoodDegrees>90||!Number.isFinite(hatchDegrees)||hatchDegrees<0||hatchDegrees>80)
      throw new Error("Invalid A80 diagnostic pose");
    hoodPose.move(rotate(bonnetPivot,-hoodDegrees*Math.PI/180));hatchPose.move(rotate(hp,hatchDegrees*Math.PI/180));root.updateWorldMatrix(true,true);
  }
  function setTrialFinish(style?:TrialStyle){alive();finish.set(style);}
  return {select,setPaint,setTrialFinish,setPreviewPose,get choice(){return choice;},
    status:"isolated-preview-only" as const,
    dispose(){if(disposed)return;finish.dispose();select("factory");disposed=true;leases.delete(root);for(const material of owned)material.dispose();fittedSupportGeometry.dispose();}};
}
