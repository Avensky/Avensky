import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {Group, Mesh, BoxGeometry, MeshStandardMaterial} from "three";
import {checkAmbulanceRelease} from "../src/game/preview/ambulanceReleaseCheck.ts";
import {stagingTestVehicles} from "../src/vehicles/stagingTestVehicles.ts";
import {loadVehicleGeometry} from "../scripts/load-vehicle-geometry.mjs";
const vehicle=stagingTestVehicles.find(v=>v.id==="stage-silverado-ambulance");
const pin=JSON.parse(await readFile(new URL("../scripts/staging-ems-ambulance.json",import.meta.url),"utf8"))[vehicle.url];
function fixture(){
 const root=new Group();
 const box=(name,material,size,center)=>{
   const ob=new Mesh(new BoxGeometry(...size),new MeshStandardMaterial({name:material}));
   ob.name=name;ob.position.set(...center);root.add(ob);return ob;
 };
 box("body","body",vehicle.dimensions,[0,vehicle.dimensions[1]/2,0]);
 for(const w of vehicle.wheels)box(w.name,"wheel",[.1,.1,.1],w.center);
 for(const n of ["door_lf_hi_ok","door_lr_hi_ok","door_rf_hi_ok","door_rr_hi_ok"])box(n,"door",[.04,.04,.04],[0,1,0]);
 for(const n of ["AvenskyPlayerPlate:front","AvenskyPlayerPlate:rear","AvenskyGrilleMark","AvenskyGrillePlaque"])box(n,n,[.04,.04,.04],[0,1,0]);
 for(const [i,role] of ["head:left","head:right","tail:left","tail:right","turn:left","turn:right","turn:left","turn:right"].entries())box("road"+i,"AvenskyRoadLamp:"+role+":"+i,[.04,.04,.04],[0,1,0]);
 for(const [i,side] of ["negative-x","positive-x","center","negative-x","positive-x","center","negative-x","positive-x"].entries())box("emergency"+i,"AvenskyEmergencyLens:"+side+":"+i,[.04,.04,.04],[0,1,0]);
 return root;
}
test("diagnostic validates complete fixture and rejects a missing repaired door or lens",()=>{
 const root=fixture();
 assert.deepEqual(checkAmbulanceRelease(root,vehicle),{wheels:4,doors:4,plates:2,roadLamps:8,emergencyLamps:8});
 const door=fixture();door.getObjectByName("door_lf_hi_ok").removeFromParent();
 assert.throws(()=>checkAmbulanceRelease(door,vehicle),/door/);
 const lamp=fixture();lamp.getObjectByName("road0").removeFromParent();
 assert.throws(()=>checkAmbulanceRelease(lamp,vehicle),/lamp/i);
});
test("exact private release geometry passes staging diagnostic",{skip:!process.env.AVENSKY_PRIVATE_DRIVING_GLB},async()=>{
 const bytes=await readFile(process.env.AVENSKY_PRIVATE_DRIVING_GLB);
 assert.equal(bytes.length,pin.size);
 assert.equal(createHash("sha256").update(bytes).digest("hex"),pin.sha256);
 const {scene}=await loadVehicleGeometry(bytes);
 assert.deepEqual(checkAmbulanceRelease(scene,vehicle),{wheels:4,doors:4,plates:2,roadLamps:8,emergencyLamps:8});
});
