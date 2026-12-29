import { brandHint } from "../../vehicles/cosmetics/debrand.ts";
import { wheelSeats } from "../../vehicles/cosmetics/trialWheels.ts";
import { mountRallyLamps,rallyBase } from "../../vehicles/cosmetics/rallyKit.ts";
import { discoverPlateMounts } from "../../vehicles/cosmetics/plateDiscovery.ts";
import { inspectCabin } from "./cabinVisibility.ts";
import { airway, opticRole } from "../../vehicles/tools/vehicleOptics.ts";
import { Group, Mesh, Box3, Vector3, MeshStandardMaterial, type Material } from "three";
import { applyTrialPaint, finishes } from "../../vehicles/cosmetics/trialFinish.ts";
import { normalizedWheels } from "../../vehicles/tools/normalizedWheels.ts";
import { splitRoadWheels } from "../../vehicles/tools/packedRoadWheels.ts";
import { prepareTrialSurfaces } from "../../vehicles/tools/trialSurfaces.ts";
import { roadMetadata, type StagingTestVehicle } from "../../vehicles/stagingTestVehicles.ts";
import { bayFrame, trialDisplayScale } from "./workshopFraming.ts";
import { DEFAULT_WINDOW_TONE, WINDOW_TONES } from "./windowTones.ts";
import centers from "./roadCenters.json" with {type:"json"};

// Catch real post-load regressions separately from imported-name review hints.
function trackExterior(root:Group) {
  const slots: {mesh:Mesh,index:number,source:Material,part:string}[]=[];
  root.traverseVisible(mesh=>{
    if (!(mesh instanceof Mesh)) return;
    const multi=Array.isArray(mesh.material);
    const list: Material[]=Array.isArray(mesh.material)?mesh.material:[mesh.material];
    list.forEach((source,index)=>slots.push({mesh,index,source,part:multi?"":mesh.name}));
  });
  const failures=new Set<string>(), review=new Set<string>();
  const counts={window:0,mirror:0,head:0,tail:0,reflector:0,cutout:0};
  function check(initial=false){
    slots.forEach(({mesh,index,source,part},i)=>{
      const m:Material=Array.isArray(mesh.material)?mesh.material[index]:mesh.material;
      const role=opticRole(source.name,part,true);
      const id="slot "+i;
      if(!mesh.visible || !m.visible)return;
      if(brandHint.test(source.name+" "+part))review.add("Check shared or baked branding at "+id);
      if (airway.test(source.name+" "+part) && (source.alphaTest>0 ||
          source instanceof MeshStandardMaterial && source.alphaMap)) {
        if(initial)counts.cutout++;
        if (m.alphaTest < source.alphaTest || (source instanceof MeshStandardMaterial && source.alphaMap &&
            (!(m instanceof MeshStandardMaterial)||m.alphaMap!==source.alphaMap)))
          failures.add("Lost air passage mask at "+id);
      }
      if (m.userData.cabinWindow || role==="window") {
        if(initial)counts.window++;
        if(!m.transparent || m.opacity>=1 || m.depthWrite)
          (m.userData.cabinWindow ? failures : review).add("Opaque window at "+id);
      } else if (role) {
        if(initial)counts[role]++;
        if ((role==="head"||role==="tail") && (!m.transparent || m.depthWrite || m.opacity>=1))
          review.add("Check solid "+role+" cover at "+id);
        if (role==="mirror" && (!(m instanceof MeshStandardMaterial) || m.roughness>.4 || m.metalness<.5))
          review.add("Check mirror at "+id);
        if (role==="reflector" && !m.userData.passiveReflector)
          review.add("Check passive response at "+id);
      }
    });
  }
  return {check,report:()=>({counts,regressions:[...failures],review:[...review]})};
}

// Destructive rigging check. Call only on a freshly loaded diagnostic model.
export function checkRoadModel(root:Group, vehicle:StagingTestVehicle) {
  const row=roadMetadata.get(vehicle.id);
  if (!row || row.index<0) throw Error("Missing portrait slot");
  const center=(centers as Record<string,number[]>)[row.sha256];
  const bounds=new Box3().setFromObject(root,true);
  const size=bounds.getSize(new Vector3());
  if (!center || size.distanceTo(new Vector3().fromArray(row.dimensions))>.003 ||
      bounds.getCenter(new Vector3()).distanceTo(new Vector3().fromArray(center))>.003)
    throw Error("Model dimensions differ from catalog");
  const span=Math.hypot(size.x,size.z);
  const scale=trialDisplayScale(span,size.y);
  if (!(scale>0 && span*scale<=bayFrame.radius*2+.001 && size.y*scale<=bayFrame.halfHeight*2+.001))
    throw Error("Outside platform");
  const steering=new Group();
  let wheels=splitRoadWheels(root,row.id,steering);
  if(!wheels.length)wheels=normalizedWheels(root,vehicle,steering);
  root.add(steering);
  if(wheels.length!==(row.kind==="Motorcycle"?2:4) || !wheels.every(w=>w.definition.center.every(Number.isFinite)))
    throw Error("Incomplete wheel rig");
  const exterior=trackExterior(root);
  const release=prepareTrialSurfaces(row.id,root);
  try {
    exterior.check(true);
    const original=new Map<Mesh,Mesh["material"]>();
    let windows=0, opticalCovers=0;
    root.traverse(mesh=>{
      if(!(mesh instanceof Mesh))return;
      original.set(mesh,mesh.material);
      for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
        if(row.id==="review-model-3-standard-source" && m.name==="AL_MATERIAL_00010"){
          if(!m.transparent || m.depthWrite || m.userData.cabinWindow)throw Error("Optical cover mismatch");
          opticalCovers++;
        }
        if (!m.userData.cabinWindow)continue;
        if (!m.transparent || m.depthWrite || m.opacity!==WINDOW_TONES[DEFAULT_WINDOW_TONE].opacity)throw Error("Tint mismatch");
        windows++;
      }
    });
    if(!windows && row.kind!=="Motorcycle" && row.id!=="review-tacoma-baja")throw Error("Missing glazing");
    if(row.id==="review-model-3-standard-source" && opticalCovers!==4)throw Error("Missing optical covers");
    let paintedParts=0;
    for(const finish of Object.keys(finishes) as (keyof typeof finishes)[]){
      const reset=applyTrialPaint(root,row.id,{color:"#dd1100",finish});
      try {
        exterior.check();
        const changed=[...original].filter(([m,v])=>m.material!==v);
        if(!changed.length)throw Error("No paintable panels");
        paintedParts=changed.length;
        if(row.id==="review-model-3-standard-source" && (changed.length!==9 ||
          changed.some(([m])=>Array.isArray(m.material) || m.material.vertexColors)))throw Error("Model 3 shell coverage");
      } finally { reset(); }
      if([...original].some(([m,v])=>m.material!==v))throw Error("Paint restore failed");
    }
    const { mounts,candidates }=row.kind==="Motorcycle" ? {mounts:[],candidates:0} : discoverPlateMounts(root);
    const registration={candidates, fitted:mounts.length, review:row.kind!=="Motorcycle" && (!candidates||mounts.length!==candidates)};
    const assembly=row.id===rallyBase ? mountRallyLamps(root,row.id) : undefined;
    const options={wheelSet:vehicle.motion==="ground" && !!wheelSeats(steering,vehicle),rallyFit:row.id===rallyBase ? !!assembly : undefined};
    assembly?.dispose();
    return {options,registration,cabin:inspectCabin(root),exterior:exterior.report(),wheels:wheels.length,windows,paintedParts,finishes:Object.keys(finishes).length};
  } finally { release(); }
}
