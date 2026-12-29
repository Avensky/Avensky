import { MeshBVH } from "three-mesh-bvh";
import { Box3, BufferGeometry, Mesh, Raycaster, Vector3, type Material, type Object3D } from "three";

type Part = { mesh: Mesh, id: number, box: Box3 };
const exhaust = /exhaust|tail[_. -]?pipe|muffler|silencer|cat[_. -]?back/i;
const bottle = /nitro(?:us)?|(?:^|[^a-z])(?:nos|n2o)(?:$|[^a-z])|bottle/i;
const accessory = /gauge.?pod|fire.?extinguisher|window.?net|roll.?cage|spare.?wheel|tool.?box|strut.?bar/i;

// Only the diagnostic page needs triangle-level confirmation. Give the BVH its
// own index so it cannot change face order in the rendered model.
function surface({mesh}: Part) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", mesh.geometry.getAttribute("position"));
  const index = mesh.geometry.getIndex();
  if (index) geometry.setIndex(index.clone());
  return geometry;
}

function glazingContacts(candidates:Part[], panes:Part[]) {
  const contacts:number[][] = [];
  for (const pane of panes) {
    const possible = candidates.filter(p => p.id !== pane.id && pane.box.intersectsBox(p.box));
    if (!possible.length || !pane.mesh.geometry.attributes.position?.count) continue;
    const glass = surface(pane);
    const bvh = new MeshBVH(glass);
    const inverse = pane.mesh.matrixWorld.clone().invert();
    for (const part of possible) {
      if (!part.mesh.geometry.attributes.position?.count) continue;
      const inside = surface(part);
      const toGlass = inverse.clone().multiply(part.mesh.matrixWorld);
      if (bvh.intersectsGeometry(inside, toGlass)) contacts.push([part.id, pane.id]);
      inside.dispose();
    }
    glass.dispose();
  }
  return contacts;
}

// Diagnostic copy only. Bounds overlaps are leads, not confirmed penetrations.
// Cast through visible surfaces from a real driver anchor when supplied.
export function inspectCabin(root:Object3D, driverEye?:Vector3) {
  root.updateWorldMatrix(true,true);
  let index=0,eye=driverEye?.clone();
  const cabinSolids:Part[]=[];
  const glass:Part[]=[], seats:Part[]=[], mirrors:Part[]=[], pipes:Part[]=[], gear:Part[]=[];
  const bottles:{part:number,center:number[],size:number[],axis:string}[]=[];
  const local=root.matrixWorld.clone().invert();
  const rounded=(v:Vector3)=>v.toArray().map(n=>+n.toFixed(4));
  root.traverseVisible(node=>{
    if(!eye && /^driver[_. -]?eye(?:[_. -]?point)?$/i.test(node.name)) eye=node.getWorldPosition(new Vector3());
    if(!(node instanceof Mesh))return;
    const id=index++;
    const mats:Material[]=Array.isArray(node.material)?node.material:[node.material];
    if(!mats.some(m=>m.visible))return;
    const label=[node.name,...mats.map(m=>m.name)].join(" ");
    const pane=mats.some(m=>m.userData.cabinWindow) ||
      (/window|wind[_. -]?(?:screen|shield)|back[_. -]?glass|quarter[_. -]?glass/i.test(label) &&
       !/frame|trim|seal|wiper|net/i.test(label));
    const mirror=/mirror.?glass|mirror.?face|rearview/i.test(label)||mats.some(m=>m.userData.mirrorFace);
    const seat=/bucket.?seat|seat.?back|driver.?seat|passenger.?seat|recaro|sparco/i.test(label);
    const pipe=exhaust.test(label), tank=bottle.test(label);
    const prop=pipe||tank||accessory.test(label);
    // Some export pipelines bake the pipe into a generic interior object.
    const interior = /interior|cockpit|cabin|roll.?bar|header.?pipe/i.test(label);
    if(!pane&&!mirror&&!seat&&!prop&&!interior)return;
    if(!node.geometry.boundingBox)node.geometry.computeBoundingBox();
    const bounds:Box3|null=node.geometry.boundingBox;
    if(!bounds||bounds.isEmpty())return;
    const part={id,mesh:node,box:bounds.clone().applyMatrix4(node.matrixWorld)};
    if(pane)glass.push(part);
    if(seat)seats.push(part);
    if(mirror)mirrors.push(part);
    if(pipe)pipes.push(part);
    if(prop)gear.push(part);
    if(!pane&&!mirror&&(prop||interior))cabinSolids.push(part);
    if(tank){
      const box=bounds.clone().applyMatrix4(local.clone().multiply(node.matrixWorld));
      const v=box.getSize(new Vector3()).toArray();
      const axis=["X","Y","Z"][v.indexOf(Math.max(...v))];
      bottles.push({part:id,center:rounded(box.getCenter(new Vector3())),size:v.map(n=>+n.toFixed(4)),axis});
    }
  });
  const overlaps:number[][]=[], sightlines:number[][]=[];
  for(const a of pipes)for(const b of [...glass,...seats])
    if(a.id!==b.id&&a.box.intersectsBox(b.box))overlaps.push([a.id,b.id]);
  let rays=0;
  if(eye)for(const target of [...glass,...mirrors]){
    const points=target.mesh.geometry.attributes.position;
    if(!points?.count)continue;
    const ray=new Raycaster();
    for(let i=0;i<9;i++){
      const point=new Vector3().fromBufferAttribute(points,Math.floor((i+.5)*points.count/9)).applyMatrix4(target.mesh.matrixWorld);
      const dir=point.sub(eye);
      ray.far=dir.length()-.001;
      if(ray.far<=0)continue;
      ray.set(eye,dir.normalize());
      rays++;
      for(const part of gear){
        if(part.id===target.id||!ray.ray.intersectsBox(part.box))continue;
        if(ray.intersectObject(part.mesh,false).length)sightlines.push([part.id,target.id,i]);
      }
    }
  }
  return {glazingContacts:glazingContacts(cabinSolids,glass),
    exhaustParts:pipes.map(p=>p.id),bottleCandidates:bottles,possibleExhaustConflicts:overlaps,
    eyeAvailable:!!eye,targets:glass.length+mirrors.length,rays,possibleSightlineBlocks:sightlines};
}
