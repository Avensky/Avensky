import { Box3, Matrix4, Mesh, Vector3, type Object3D } from "three";
import { fittedWheel } from "./fittedWheel.ts";
import { initialWheels, RIMS, TIRES, TREADS, WALLS, FINISHES, type Wheel } from "../../game/heroes/wheelStudio.ts";

export type RunningGear = Pick<Wheel,"rim"|"tire"|"tread"|"wall"|"finish">;
type Vehicle = {frontTrack:number; rearTrack:number; frontAxle:number; rearAxle:number; wheelRadius:number};
const styles={rim:RIMS,tire:TIRES,tread:TREADS,wall:WALLS,finish:FINISHES};
export const standardGear:RunningGear={rim:"rally",tire:"brz",tread:"at",wall:"black",finish:"satin"};
export function readRunningGear(v:unknown) {
  if(!v || typeof v!=="object")return;
  const gear=v as RunningGear;
  for(const key of Object.keys(styles) as (keyof RunningGear)[])
    if(typeof gear[key]!=="string"||!Object.hasOwn(styles[key],gear[key]))return;
  const {rim,tire,tread,wall,finish}=gear;
  return {rim,tire,tread,wall,finish};
}

type Anchor={host:Mesh;size:Vector3;center:Vector3;transform:Matrix4};
// A direct replacement requires four separate tires and four separate rims.
// Shared trim, combined brakes, a spare or a missing corner fail closed.
export function wheelSeats(root:Object3D, car:Vehicle) {
  root.updateWorldMatrix(true,true);
  const frame=(root.parent?.matrixWorld.clone()??new Matrix4()).invert();
  const tires:Anchor[]=[], rims:Anchor[]=[];
  root.traverseVisible(host=>{
    if(!(host instanceof Mesh) || Array.isArray(host.material) || !host.material.visible ||
      host.children.length || "isSkinnedMesh" in host || "isInstancedMesh" in host ||
      /brake|rotor|disc|caliper|steer|decal|letter|logo|whitewall|chrome.?trim/i.test(host.material.name)) return;
    const kind=/^(?:[fr][lr][_. -]?)?(tire|tyre|rim)(?:[_. -]?(?:\d+|[fr][lr]))?$/i.exec(host.name);
    if(!kind || !host.geometry.attributes.position)return;
    const transform=frame.clone().multiply(host.matrixWorld);
    if(Math.abs(transform.determinant())<1e-15)return;
    const box=new Box3(),point=new Vector3(),p=host.geometry.attributes.position;
    for(let i=0;i<p.count;i++)box.expandByPoint(point.fromBufferAttribute(p,i).applyMatrix4(transform));
    const size=box.getSize(new Vector3()),center=box.getCenter(new Vector3());
    (kind[1].toLowerCase()==="rim"?rims:tires).push({host,size,center,transform});
  });
  if(tires.length!==4||rims.length!==4)return;
  const corners=new Set<string>();
  const fits=[];
  for(const tire of tires){
    const {center:c,size:s}=tire;
    const front=c.z>0;
    const radius=(s.y+s.z)/4;
    if(!Number.isFinite(radius) || Math.abs(radius-car.wheelRadius)>.055 ||
       Math.abs(s.y-s.z)>.025 || s.x<.135 || s.x>.46 ||
       Math.abs(Math.abs(c.x)-(front?car.frontTrack:car.rearTrack)/2)>.10 ||
       Math.abs(c.z-(front?car.frontAxle:car.rearAxle))>.10 || Math.abs(c.y-car.wheelRadius)>.12)return;
    const i=rims.findIndex(r=>Math.hypot(r.center.y-c.y,r.center.z-c.z)<.035 &&
      Math.abs(r.center.x-c.x)<s.x*.65 && r.size.x<s.x*1.12 &&
      r.size.y>.48*s.y && r.size.y<.91*s.y && Math.abs(r.size.y-r.size.z)<.04);
    if(i===-1)return;
    const rim=rims.splice(i,1)[0];
    corners.add(String(front)+Math.sign(c.x));
    fits.push({tire,rim,radius});
  }
  return corners.size===4?fits:undefined;
}

export function installRunningGear(fits:NonNullable<ReturnType<typeof wheelSeats>>, gear:RunningGear) {
  const sets=new Map<string,ReturnType<typeof fittedWheel>>();
  const mounts:Mesh[]=[];
  const hidden=new Map<Mesh,boolean>();
  // The three local axes of the replacement have independent physical scales.
  // No handling, wheel width, hub offset or collision settings are changed.
  const setup:Wheel={...initialWheels("").front,...gear,rimWidth:88,
    face:gear.rim==="rally"?"#bc9150":gear.finish==="chrome"?"#d7dde2":"#858e9a"};
  for(const {tire,rim,radius} of fits){
    const c=tire.center;
    const ratio=Math.min(1.55,Math.max(1.25,radius*2/rim.size.y));
    const key=ratio.toFixed(3);
    let set=sets.get(key);
    if(!set){set=fittedWheel(setup,Number(key),1,0);sets.set(key,set);}
    const mesh=new Mesh(set.mesh.geometry,set.mesh.material);
    mesh.name="Avensky interchangeable wheel";
    mesh.matrixAutoUpdate=false;
    const outer=Number(key);
    const mounting=new Matrix4().makeRotationY(Math.sign(c.x)*Math.PI/2)
      .scale(new Vector3(radius/outer,radius/outer,tire.size.x)).setPosition(c);
    mesh.matrix.copy(tire.transform).invert().multiply(mounting);
    // Keep the replacement on the same rotating parent as the original tire.
    for(const {host} of [tire,rim]){
      hidden.set(host,host.visible);
      host.visible=false;
    }
    const parent=tire.host.parent!;
    mesh.matrix.premultiply(tire.host.matrix);
    parent.add(mesh); mounts.push(mesh);
  }
  return ()=>{
    for(const mesh of mounts)mesh.removeFromParent();
    hidden.forEach((state,host)=>{host.visible=state;});
    sets.forEach(set=>set.dispose());
    hidden.clear();sets.clear();
  };
}
