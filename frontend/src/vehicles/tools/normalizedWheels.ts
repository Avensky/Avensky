import { miataFitId, miataModifiedId } from "../miataBase.ts";
import { miataWheels } from "./miataWheels.ts";
import { pandemId, pandemWheels } from "./pandemWheels.ts";
import { pairedBounds, unpackAxles } from "./packedRoadWheels.ts";
import { Box3, Group, Mesh, SkinnedMesh, Vector3, type Object3D } from "three";
import { roadMetadata, workshopMetadata, type StagingTestVehicle } from "../stagingTestVehicles.ts";
import { registerWheelHub } from "./wheelAxis.ts";
import { bajaWheels } from "./bajaWheels.ts";
import { workshopWheels } from "./workshopWheels.ts";
import { isPickupCenter } from "./pickupGrille.ts";

// These exports have no reliable node names. Match round components against
// each measured axle, then use the outer tyre's own center for the spin axis.
export function normalizedWheels(root:Object3D, vehicle:StagingTestVehicle, steering:Group) {
  if (vehicle.motion !== "ground") return [];
  const workshop = workshopMetadata.get(vehicle.id);
  if (workshop) return workshop.url === vehicle.url ? workshopWheels(root, vehicle, steering) : [];
  const row=roadMetadata.get(vehicle.id);
  if (!row) return [];
  if (miataFitId(vehicle.id) === miataModifiedId) {
    const wheels = miataWheels(root, steering);
    if (wheels) return wheels;
  }
  if (vehicle.id === pandemId) {
    const wheels = pandemWheels(root, steering);
    if (wheels) return wheels;
  }
  if (vehicle.id==="review-tacoma-baja") {
    const wheels=bajaWheels(root,steering);
    if (wheels) return wheels;
  }
  unpackAxles(root,vehicle.id);
  const bike=row.kind==="Motorcycle";
  const hubs=[true,false].flatMap(steers=>(bike?[0]:[-1,1]).map(side=>({
    steers,side,
    target:new Vector3(side*(steers?vehicle.frontTrack:vehicle.rearTrack)/2,
      vehicle.wheelRadius,steers?vehicle.frontAxle:vehicle.rearAxle),
    parts:[] as {mesh:Mesh;center:Vector3;radius:number}[]
  })));
  const box=new Box3(), size=new Vector3();
  root.traverse(mesh=>{
    if (!(mesh instanceof Mesh) || mesh.children.length || mesh instanceof SkinnedMesh) return;
    if (/cal+iper|steering|mudguard|fender/i.test(mesh.name+" "+mesh.material.name)) return;
    const pair=pairedBounds.get(mesh);
    if (pair) box.copy(pair).getSize(size);
    else box.setFromObject(mesh,true).getSize(size);
    const radius=(size.y+size.z)/4;
    // The 43 mm cap otherwise stays behind when the black hub steers.
    const smallCap=radius<.08 && vehicle.id==="review-tacoma-trd-pro-2024" && isPickupCenter(mesh);
    if (size.x>.54 || (radius<.08 && !smallCap) || radius>vehicle.wheelRadius*1.28 || Math.abs(size.y-size.z)>.15*radius) return;
    const center=box.getCenter(new Vector3());
    const hub=hubs.find(({target})=>Math.abs(target.x-center.x)<.23 && Math.abs(target.z-center.z)<.17 && Math.abs(target.y-center.y)<.15);
    hub?.parts.push({mesh,center,radius});
  });
  return hubs.flatMap(({parts,steers,side})=>{
    const tire=parts.sort((a,b)=>b.radius-a.radius)[0];
    if (!tire || tire.radius<vehicle.wheelRadius*.6) return [];
    const center=tire.center;
    const pivot=new Group(),spin=new Group();
    pivot.position.copy(center);
    registerWheelHub(pivot);
    steering.add(pivot);
    pivot.add(spin);
    for (const {mesh,center:axis} of parts) {
      if (Math.hypot(axis.y-center.y,axis.z-center.z)>.06) continue;
      mesh.matrixAutoUpdate=false;
      mesh.matrix.makeTranslation(-center.x,-axis.y,-axis.z).multiply(mesh.matrixWorld);
      spin.add(mesh);
    }
    const definition={name:steers?"front":"rear",left:side<0,steers,center:center.toArray()};
    return [{definition,pivot,spin}];
  });
}
