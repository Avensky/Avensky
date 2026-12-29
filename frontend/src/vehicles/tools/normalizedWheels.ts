import { pairedBounds, unpackAxles } from "./packedRoadWheels.ts";
import { Box3, Group, Mesh, SkinnedMesh, Vector3, type Object3D } from "three";
import { roadMetadata, type StagingTestVehicle } from "../stagingTestVehicles.ts";
import { registerWheelHub } from "./wheelAxis.ts";
import { bajaWheels } from "./bajaWheels.ts";

// The Baja export splits each brake assembly across six primitives. Two
// individually look like wheels. Keep the complete assembly on the upright
// so it steers without spinning or losing its authored internal offsets.
function bajaBrake(root:Object3D, target:Vector3) {
  const left=target.x<0;
  const name=target.z>0 ? (left?"obj_152":"obj_157") : (left?"obj_162":"obj_160");
  const group=root.getObjectByName(name);
  if (!group || group.children.length!==6 ||
      !group.children.every(child=>child instanceof Mesh && !(child instanceof SkinnedMesh) && !child.children.length)) return;
  const box=new Box3().setFromObject(group,true);
  const center=box.getCenter(new Vector3()), size=box.getSize(new Vector3());
  if (center.distanceTo(target)<.2 && size.x<.16 && size.y>.25 && size.y<.35 && size.z>.25 && size.z<.35) return group;
}

// These exports have no reliable node names. Match round components against
// each measured axle, then use the outer tyre's own center for the spin axis.
export function normalizedWheels(root:Object3D, vehicle:StagingTestVehicle, steering:Group) {
  const row=roadMetadata.get(vehicle.id);
  if (!row || vehicle.motion!=="ground") return [];
  if (vehicle.id==="review-tacoma-baja") {
    const wheels=bajaWheels(root,steering);
    if (wheels) return wheels;
  }
  unpackAxles(root,vehicle.id);
  const bike=row.kind==="Motorcycle";
  const baja=vehicle.id==="review-tacoma-baja" && vehicle.url===row.url &&
    row.sha256==="5e8be0027075230587de22ecb5b297b8a2d2409f9b8e471f3ad17a7f2af5e293";
  const hubs=[true,false].flatMap(steers=>(bike?[0]:[-1,1]).map(side=>({
    steers,side,
    target:new Vector3(side*(steers?vehicle.frontTrack:vehicle.rearTrack)/2,
      vehicle.wheelRadius,steers?vehicle.frontAxle:vehicle.rearAxle),
    parts:[] as {mesh:Mesh;center:Vector3;radius:number}[]
  })));
  const brakes=baja ? hubs.map(hub=>bajaBrake(root,hub.target)) : undefined;
  const box=new Box3(), size=new Vector3();
  root.traverse(mesh=>{
    if (!(mesh instanceof Mesh) || mesh.children.length || mesh instanceof SkinnedMesh) return;
    if (brakes && mesh.parent && brakes.includes(mesh.parent)) return;
    if (/cal+iper|steering|mudguard|fender/i.test(mesh.name+" "+mesh.material.name)) return;
    const pair=pairedBounds.get(mesh);
    if (pair) box.copy(pair).getSize(size);
    else box.setFromObject(mesh,true).getSize(size);
    const radius=(size.y+size.z)/4;
    if (size.x>.54 || radius<.08 || radius>vehicle.wheelRadius*1.28 || Math.abs(size.y-size.z)>.15*radius) return;
    const center=box.getCenter(new Vector3());
    const hub=hubs.find(({target})=>Math.abs(target.x-center.x)<.23 && Math.abs(target.z-center.z)<.17 && Math.abs(target.y-center.y)<.15);
    hub?.parts.push({mesh,center,radius});
  });
  return hubs.flatMap(({parts,steers,side},index)=>{
    const tire=parts.sort((a,b)=>b.radius-a.radius)[0];
    if (!tire || tire.radius<vehicle.wheelRadius*.6) return [];
    const center=tire.center;
    const pivot=new Group(),spin=new Group();
    pivot.position.copy(center);
    registerWheelHub(pivot);
    steering.add(pivot);
    pivot.add(spin);
    const brake=brakes?.[index];
    if (brake) pivot.attach(brake);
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
