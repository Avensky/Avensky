import {
  BoxGeometry, BufferGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute,
  Group, Mesh, MeshStandardMaterial, TorusGeometry, type Object3D,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { StreetParts } from "../cosmetics/streetParts.ts";

const tacoma = "review-tacoma-single-cab";
const ford = "review-cars3-ford-f-150-raptor";

// Keep the driving wheel radius and some bump travel. The stationary design
// study used smaller tires, and its full drop would put these into the arches.
export function streetDrop(id:string) {
  return id === tacoma ? .108 : id === ford ? .065 : 0;
}

function wheels(root:Object3D, cherry:boolean) {
  const corners = [];
  for (const axle of ["Front","Rear"]) for (const side of ["Right","Left"]) {
    const tag = axle + "_" + side;
    const hub = root.getObjectByName("Tire_Empty_" + tag);
    const tire = hub?.getObjectByName("Tire_" + tag);
    const wheel = tire?.getObjectByName("Wheel_" + tag);
    if (!hub || !tire || !wheel || !hub.getObjectByName("Wheel_" + tag + "_Brake")) return;
    let tread = false;
    const rims:Mesh[] = [];
    tire.traverse(node => {
      if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
      const slot = node.material.name;
      if (slot === "Tire_Truck" && node.geometry.index?.count === (cherry ? 13632 : 55698)) tread = true;
      if (cherry ? slot === "Satin graphite alloy wheels" ||
          (slot === "Coat_Black_R0.1_" && node.geometry.index?.count === 7278) : slot === "Street_Alloy")
        rims.push(node);
    });
    if (!tread || !rims.length) return;
    corners.push({rear:axle === "Rear", tire, rims});
  }
  return corners;
}

type Point = [number,number,number];
// Sweep closed profiles for the shaped bumper return and sill extensions.
function sweep(sections:Point[][]) {
  const points:number[] = [];
  for (let i=1;i<sections.length;i++) {
    const a=sections[i-1], b=sections[i];
    for (let j=0;j<a.length;j++) {
      const k=(j+1)%a.length;
      points.push(...a[j],...a[k],...b[k], ...a[j],...b[k],...b[j]);
    }
  }
  for (const edge of [sections[0],sections.at(-1)!]) {
    for (let j=2;j<edge.length;j++) points.push(...edge[0],...edge[j-1],...edge[j]);
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(points,3));
  geometry.computeVertexNormals();
  return geometry;
}

function hardware(cherry:boolean, parts:StreetParts, paint:MeshStandardMaterial) {
  const frame=new Group();
  frame.name="Street pickup hardware";
  const batches=new Map<MeshStandardMaterial,BufferGeometry[]>();
  function finish(name:string, color:number, metalness:number, roughness:number) {
    return new MeshStandardMaterial({name,color,metalness,roughness});
  }
  const black=finish("Graphite",0x23262a,.38,.32);
  const shadow=finish("Duct lining",0x0c0e12,.06,.78);
  const aluminum=finish("Brushed alloy",0xa8adb3,.82,.33);
  const chrome=finish("Polished lip",0xd6dbe1,.9,.19);
  const body=finish("Street aero",paint.color.getHex(),paint.metalness,paint.roughness);
  body.side=DoubleSide;
  function add(material:MeshStandardMaterial, shape:BufferGeometry) {
    const geometry=shape.index ? shape.toNonIndexed() : shape;
    if (geometry!==shape) shape.dispose();
    geometry.deleteAttribute("uv");
    if (!batches.has(material)) batches.set(material,[]);
    batches.get(material)!.push(geometry);
  }
  function box(material:MeshStandardMaterial, center:Point, size:Point) {
    add(material,new BoxGeometry(...size).translate(...center));
  }
  function ring(material:MeshStandardMaterial,x:number,y:number,z:number,r:number,tube:number,side=false) {
    const rim=new TorusGeometry(r,tube,6,32);
    if (side) rim.rotateY(Math.PI/2);
    add(material,rim.translate(x,y,z));
  }
  const y=cherry ? .617 : .56, z=cherry ? 2.689 : 2.645;
  if (parts.cooler) {
    box(black,[0,y,z-.033],[.659,.166,.065]);
    for (let i=-6;i<=6;i++) box(aluminum,[0,y+i*.0097,z],[.555,.004,.008]);
    for (const s of [-1,1]) {
      box(chrome,[0,y+s*.069,z-.006],[.587,.009,.024]);
      box(aluminum,[s*.293,y,z-.014],[.044,.147,.04]);
      box(chrome,[s*.27,y,z],[.008,.143,.009]);
      add(aluminum,new CylinderGeometry(.032,.032,.062,24).rotateZ(Math.PI/2).translate(s*.338,y,z-.029));
      ring(black,s*.344,y,z-.029,.034,.006,true);
    }
  }
  // Recessed bell mouths either side of the core, clear of the running lights.
  if (parts.turbos) for (const s of [-1,1]) {
    const x=s*.422, face=z-.012;
    add(black,new CylinderGeometry(.067,.06,.098,32).rotateX(Math.PI/2).translate(x,y,face-.049));
    add(shadow,new CylinderGeometry(.057,.057,.004,32).rotateX(Math.PI/2).translate(x,y,face));
    ring(chrome,x,y,face,.061,.006);
    for (let i=0;i<9;i++) add(aluminum,new BoxGeometry(.036,.004,.008)
      .rotateX(.63).rotateZ(.43*s).translate(.031,0,0).rotateZ(i*Math.PI*2/9).translate(x,y,face+.003));
    add(chrome,new CylinderGeometry(.005,.015,.017,16).rotateX(Math.PI/2).translate(x,y,face+.009));
  }
  if (parts.aero && cherry) {
    const left=[[-.836,2.309],[-.792,2.434],[-.73,2.512],[-.656,2.577],[-.576,2.601],[-.401,2.632]];
    const arc=[...left,[0,2.663],...left.map(([x,d])=>[-x,d]).reverse()];
    add(body,sweep(arc.map(([x,d])=>[
      [x,.32,d-.145],[x,.32,d+.018],[x,.35,d+.008],[x,.458,d-.069],[x,.458,d-.19],
    ])));
    black.side=DoubleSide;
    add(black,sweep(arc.map(([x,d])=>[
      [x,.309,d-.135],[x,.309,d+.033],[x,.326,d+.033],[x,.326,d-.135],
    ])));
    for (const s of [-1,1]) {
      const profile=[[.753,.365],[.875,.365],[.901,.382],[.861,.472],[.843,.506],[.73,.509]];
      add(body,sweep([[-.923,-.012],[-.859,.004],[-.315,0],[.133,-.008],[1.181,0],[1.242,-.034]]
        .map(([d,t])=>profile.map(([x,h])=>[s*(x+t),h,d]))));
      box(black,[s*.842,.355,.159],[.153,.025,2.15]);
    }
  }
  if (parts.exhaust) for (const s of [-1,1]) {
    const tip=cherry ? .946 : 1.053, height=cherry ? .418 : .310, at=cherry ? -.67 : -.285;
    // Tie the outlet surround into the lower rocker even with stock ride height.
    box(black,[s*(tip-.076),height,at],[.077,.119,.278]);
    box(black,[s*(tip-.13),height+.087,at],[.14,.135,.24]);
    for (const d of [at-.063,at+.063]) {
      add(aluminum,new CylinderGeometry(.049,.049,.442,32).rotateZ(Math.PI/2).translate(s*(tip-.23),height,d));
      ring(chrome,s*(tip-.019),height,d,.049,.004,true);
      ring(chrome,s*(tip-.004),height,d,.048,.004,true);
      add(shadow,new CylinderGeometry(.045,.045,.007,32).rotateZ(Math.PI/2).translate(s*(tip-.006),height,d));
    }
  }
  if (parts.cover) {
    const span=cherry ? 1.488 : 1.664, near=cherry ? -.33 : -.685, far=cherry ? -2.421 : -2.45;
    const slope=cherry ? .016 : 0, center=(near+far)/2;
    const height=(d:number)=>cherry ? 1.330-slope*(d-near) : 1.40;
    function slat(m:MeshStandardMaterial,x:number,h:number,d:number,w:number,t:number,l:number) {
      add(m,new BoxGeometry(w,t,l).rotateX(Math.atan(slope)).translate(x,height(d)+h,d));
    }
    slat(black,0,-.016,center,span,.032,near-far);
    if (!cherry) slat(black,0,-.034,far+.016,span,.07,.032);
    for (let i=0;i<23;i++) slat(shadow,0,0,far+.02+i*(near-far-.04)/22,span-.087,.004,.006);
    for (const s of [-1,1]) slat(black,s*(span/2-.024),.003,center,.03,.022,near-far);
  }
  // One draw per finish. Nothing in this group belongs to the GLTF cache.
  for (const [material,shapes] of batches) {
    const mesh=new Mesh(mergeGeometries(shapes),material);
    mesh.name="Street · "+material.name;
    frame.add(mesh);
    for (const g of shapes) g.dispose();
  }
  return {frame,dispose() {
    frame.removeFromParent();
    for (const mesh of frame.children) if (mesh instanceof Mesh) mesh.geometry.dispose();
    for (const m of [black,shadow,aluminum,chrome,body]) m.dispose();
  }};
}

export function fitStreetPickup(root:Object3D,id:string,parts:StreetParts,
    steering?:Object3D,previewLamps?:Object3D): (()=>void)|undefined {
  const cherry=id===tacoma;
  if (!streetDrop(id) || !(parts.lowered || parts.cooler || parts.exhaust || parts.wideRear ||
    parts.turbos || parts.cover || (parts.aero && cherry) || parts.rims!=="factory")) return;
  const shell=root.getObjectByName(cherry ? "Tacoma_TRD_SingleCab_LongBed" : "F150_Single_Cab");
  if (!shell || shell.parent!==root || shell.getObjectByName("Street pickup hardware")) return;
  const paint=shell.getObjectByName(cherry ? "bumper_front_01" : "F150_Body");
  if (!paint) return;
  const corners=wheels(steering ?? root,cherry);
  if (!corners) return;
  let finish:MeshStandardMaterial | undefined;
  paint.traverse(n=>{
    if (n instanceof Mesh && n.material instanceof MeshStandardMaterial &&
        n.material.name===(cherry ? "Deep Ocean Blue | Metallic flake + clearcoat" : "Street_Paint"))
      finish=n.material;
  });
  if (!finish) return;
  const kit=hardware(cherry,parts,finish);
  shell.add(kit.frame);
  const undo:(()=>void)[]=[kit.dispose];
  function hide(name:string) {
    const part=shell?.getObjectByName(name);
    if (!part?.visible) return;
    part.visible=false;
    undo.push(()=>{part.visible=true;});
  }
  if (parts.exhaust) hide(cherry ? "exhaust" : "F150_Exhaust");
  if (parts.lowered) {
    // Only the turntable retains the wheel sockets under the original root.
    // The parked and driving rigs split the hubs off into a sibling group.
    // On the turntable the lamp overlay is a sibling of the model. In
    // Free Drive the lights already follow the root through the beam fit.
    const targets=steering ? [root] : previewLamps ? [shell,previewLamps] : [shell];
    for (const target of targets) {
      const before=target.position.y;
      target.position.y=before-streetDrop(id);
      undo.push(()=>{target.position.y=before;});
    }
  }
  if (parts.aero && cherry) {
    hide("trunk_37");
    hide("fenders_02");
    for (const name of ["fenders_01","trunk_42"]) shell.getObjectByName(name)?.traverse(node=>{
      if (!(node instanceof Mesh) || node.material.name!=="Plastic_Black_R0.6_") return;
      const original=node.material;
      node.material=finish!;
      undo.push(()=>{node.material=original;});
    });
  }
  for (const {rear,tire,rims} of corners) {
    if (rear && parts.wideRear) {
      // The width axis on the authored Tacoma tire is local Y. The Ford is
      // already X-aligned. Do not change radius, brakes, or the steering pivot.
      const axis=cherry ? "y" : "x";
      const before=tire.scale[axis];
      tire.scale[axis]=before*1.10;
      undo.push(()=>{tire.scale[axis]=before;});
    }
    if (parts.rims==="factory") continue;
    for (const rim of rims) {
      const previous=rim.material as MeshStandardMaterial, next=previous.clone();
      const bronze=parts.rims==="bronze";
      next.color.setRGB(...(bronze ? [.395,.224,.095] : [.73,.748,.771]) as Point);
      next.roughness=bronze ? .265 : .21;
      next.metalness=bronze ? .76 : .94;
      next.map=next.roughnessMap=next.metalnessMap=null;
      next.vertexColors=false;
      rim.material=next;
      undo.push(()=>{rim.material=previous;next.dispose();});
    }
  }
  return ()=>{for (const reset of undo.splice(0).reverse()) reset();};
}
