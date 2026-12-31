import { Box3, Group, Vector3, type Mesh, type MeshStandardMaterial } from "three";
import { AMBULANCE_ID, mountEmergencyLenses } from "../../vehicles/emergency/emergencyLenses.ts";
import { mountAmbulanceRoadLamps, ambulanceRoadPower } from "../../vehicles/emergency/ambulanceRoadLamps.ts";
import { mountAmbulanceWheel } from "../../vehicles/emergency/ambulanceWheelRig.ts";
import { emergencyFrame, emergencyLens } from "../../vehicles/emergency/emergencySignals.ts";
import { VehicleFlags as F } from "../../store/input/protocol/inputMasks.ts";
import { SERVICE_BRAKE_LAMP } from "../../vehicles/tools/roadLensData.ts";
import type { StagingTestVehicle } from "../../vehicles/stagingTestVehicles.ts";

const requireFit=(condition:unknown,message:string)=>{if(!condition)throw Error(message);};
const materials=(root:Group)=>{
  const found=new Set<MeshStandardMaterial>();
  root.traverse(o=>{const mesh=o as Mesh;if(mesh.isMesh)for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material])
    found.add(material as MeshStandardMaterial);});
  return [...found];
};

// Fresh, digest-verified diagnostic scene only; no player/session state or audio.
export function checkAmbulanceRelease(root:Group, vehicle:StagingTestVehicle) {
  requireFit(vehicle.id===AMBULANCE_ID && "fleetGroup" in vehicle && vehicle.fleetGroup==="utility", "Not the admitted Utility ambulance");
  root.updateMatrixWorld(true);
  const bounds=new Box3().setFromObject(root,true);
  requireFit(bounds.getSize(new Vector3()).distanceTo(new Vector3().fromArray(vehicle.dimensions))<.003, "Ambulance dimensions differ from profile");
  const doors=["door_lf_hi_ok","door_lr_hi_ok","door_rf_hi_ok","door_rr_hi_ok"];
  requireFit(doors.every(n=>root.getObjectByName(n)), "Missing repaired door");
  const before=materials(root);
  for(const name of ["AvenskyPlayerPlate:front","AvenskyPlayerPlate:rear","AvenskyGrilleMark","AvenskyGrillePlaque"])
    requireFit(before.some(m=>m.name===name), "Missing named plate or branding material");
  const steering=new Group();root.add(steering);
  requireFit(vehicle.wheels.length===4,"Incomplete wheel profile");
  for(const definition of vehicle.wheels){
    const wheel=root.getObjectByName(definition.name);
    requireFit(wheel,"Missing authored wheel");
    const pose=wheel!.matrixWorld.clone();
    const mounted=mountAmbulanceWheel(root,steering,definition);
    requireFit(mounted,"Missing wheel mount");
    root.updateMatrixWorld(true);
    requireFit(wheel!.matrixWorld.elements.every((v,i)=>Math.abs(v-pose.elements[i])<1e-6),"Wheel mounting changed authored pose");
  }
  const road=mountAmbulanceRoadLamps(root,vehicle.id);
  const emergency=mountEmergencyLenses(root,vehicle.id);
  try {
    if(!road || !emergency)throw Error("Incomplete lamp binding");
    const active=materials(root), roadLamps=active.filter(m=>m.name.startsWith("AvenskyRoadLamp:"));
    const emergencyLamps=active.filter(m=>m.name.startsWith("AvenskyEmergencyLens:"));
    requireFit(roadLamps.length===8&&emergencyLamps.length===8,"Missing released lamp surfaces");
    for(const [mask,cluster,elapsed] of [[F.HEADLIGHTS|F.BLINKER_LEFT,SERVICE_BRAKE_LAMP,.2],[F.HAZARDS,8,.2],[F.BLINKER_RIGHT,0,.2],[F.HAZARDS,0,.7],[0,0,0]]){
      road.update(mask,cluster,elapsed);
      for(const m of roadLamps){const [,role,side]=m.name.split(":");requireFit(m.emissiveIntensity===ambulanceRoadPower(role as "head"|"tail"|"turn",side as "left"|"right",mask,cluster,elapsed),"Road lamp output mismatch");}
    }
    for(const [mode,now] of [["wail",100],["yelp",450],["off",900],["wail",1700]] as const){
      const frame=emergencyFrame({mode,changedAtMs:0,receivedAtMs:100},now);
      emergency.update(frame);
      for(const m of emergencyLamps){const side=m.name.split(":")[1] as "negative-x"|"positive-x"|"center";requireFit(m.emissiveIntensity===emergencyLens(frame,side)*3.6,"Emergency phase mismatch");}
      requireFit(roadLamps.every(m=>m.emissiveIntensity===0),"Emergency mode changed road lamps");
    }
    return {wheels:4,doors:doors.length,plates:2,roadLamps:roadLamps.length,emergencyLamps:emergencyLamps.length};
  } finally {emergency?.dispose();road?.dispose();}
}
