import {
  BoxGeometry, CatmullRomCurve3, CylinderGeometry, Group, Matrix4, Mesh, Quaternion,
  TubeGeometry, Vector3, type Object3D,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { equipmentBatch } from "./equipmentBatch.ts";
import { workServices } from "../cosmetics/workServices.ts";

type Point = [number,number,number];
const up=new Vector3(0,1,0);
const iron=0x394854, rubber=0x18232b, pewter=0x8795a3, alloy=0xcfd9e2, white=0xf4f1dc;
const copper=0xc36a3e, brass=0xe79e42, orange=0xff6318, aqua=0x13c6c1, lime=0xbbe144;
const blue=0x0088d1, red=0xe53927, yellow=0xffbd13;
const name="Work van fittings";

// Check landmarks in body space so a moved, repacked or rescaled donor
// keeps its ordinary body. A transformed garage parent has no effect.
function accepts(root:Object3D, sprinter:boolean) {
  root.updateWorldMatrix(true,true);
  const inverse=new Matrix4().copy(root.matrixWorld).invert();
  function matches(part:string,count:number,indices:number,points:[number,number,number,number][]) {
    const mesh=root.getObjectByName(part);
    if(!(mesh instanceof Mesh) || !mesh.visible)return false;
    const pos=mesh.geometry.attributes.position;
    if(pos?.count!==count || mesh.geometry.index?.count!==indices)return false;
    const matrix=new Matrix4().multiplyMatrices(inverse,mesh.matrixWorld);
    return points.every(([i,x,y,z])=>new Vector3().fromBufferAttribute(pos,i)
      .applyMatrix4(matrix).distanceTo(new Vector3(x,y,z))<.0002);
  }
  return sprinter
    ? matches("Carrosserie",7319,22656,[[3552,-.529388,2.599883,-2.488133],[5298,.605374,2.581962,.436808]]) &&
      matches("Interieur",4909,16590,[[305,.64184,.513246,-2.870972]])
    : matches("Van01_Van01_0",3826,9831,[[911,.406133,2.153027,-2.370885],[898,-.733238,2.079148,.912611]]);
}

function parts() {
  const fixed=equipmentBatch(), metal=equipmentBatch(), cover=equipmentBatch();
  const batch=(c:number)=>[pewter,alloy,brass,copper].includes(c)?metal:fixed;
  const align=(v:Vector3)=>new Quaternion().setFromUnitVectors(up,v.normalize());
  function box(c:number,x:number,y:number,z:number,w:number,h:number,d:number,r=0,normal?:Point) {
    const shape=r ? new RoundedBoxGeometry(w,h,d,1,r) : new BoxGeometry(w,h,d);
    batch(c).add(shape,c,[x,y,z],normal && align(new Vector3(...normal)));
  }
  function rod(c:number,a:Point,b:Point,r:number,sides=10) {
    const p=new Vector3(...a),q=new Vector3(...b);
    const shape=new CylinderGeometry(r,r,p.distanceTo(q),sides);
    batch(c).add(shape,c,p.clone().lerp(q,.5).toArray(),align(q.sub(p)));
  }
  function line(c:number,points:Point[],r:number,steps:number) {
    const path=new CatmullRomCurve3(points.map(p=>new Vector3(...p)));
    fixed.add(new TubeGeometry(path,steps,r,6,false),c,[0,0,0]);
  }
  // A continuous helix replaces separate hose rings. The visible faces
  // have spokes, rolled side flanges, a hub and a folding rewind crank.
  function reel(x:number,y:number,z:number,r:number,c:number) {
    const depth=r*1.22, pitch=depth/8, hose:Point[]=[];
    rod(rubber,[x,y,z-depth*.5],[x,y,z+depth*.5],r*.58,16);
    for(let i=0;i<=84;i++){
      const a=Math.PI*i/6;
      hose.push([x+Math.cos(a)*r*.78,y+Math.sin(a)*r*.78,z-3.5*pitch+pitch*i/12]);
    }
    line(c,hose,.48*pitch,98);
    for(const s of [-1,1]) {
      const face=z+s*(depth*.5+.008);
      rod(iron,[x,y,face-.008],[x,y,face+.008],r*.61,16);
      for(let n=0;n<6;n++) {
        const a=n*Math.PI/3;
        rod(pewter,[x,y,face],[x+Math.cos(a)*r*.92,y+Math.sin(a)*r*.92,face],r*.057,6);
      }
      rod(brass,[x,y,face-.017],[x,y,face+.017],r*.19);
    }
    const front=z-depth*.5-.025;
    rod(alloy,[x,y,front],[x+r*.42,y-r*.32,front],.012);
    rod(rubber,[x+r*.42,y-r*.32,front],[x+r*.42,y-r*.32,front-.033],.017);
  }

  // The tool tray is level. Its lid is built around a local hinge on
  // the front rim, so the case always opens away from the rear doors.
  function chest(x:number,base:number,z:number,w:number,d:number,c:number) {
    const h=.173, top=base+h;
    box(iron,x,base+.017,z,w,.034,d,.012);
    for(const s of [-1,1]) {
      box(iron,x+s*(w/2-.014),base+h/2,z,.028,h,d);
      box(iron,x,base+h/2,z+s*(d/2-.014),w-.056,h,.028);
      box(c,x+s*(w/2-.012),base+.08,z,.028,.033,d+.002);
      box(alloy,x+s*w*.33,top-.024,z-d/2-.005,.052,.058,.014);
      box(rubber,x+s*w*.33,top-.021,z-d/2-.014,.02,.022,.007);
      rod(pewter,[x+s*w*.32-.04,top,z+d/2],[x+s*w*.32+.04,top,z+d/2],.014);
    }
    box(rubber,x,base+.062,z,w-.056,.06,d-.056);
    for(let n=-1;n<=1;n++) {
      const a=z+n*d*.235;
      rod(n===0?c:orange,[x-w*.35,base+.12,a],[x-w*.043,base+.12,a],.024);
      rod(alloy,[x-w*.043,base+.12,a],[x+w*.32,base+.12,a],n===0?.012:.008);
      if(n===0)box(alloy,x+w*.27,base+.12,a,.054,.044,.095,.009);
    }
    cover.add(new RoundedBoxGeometry(w+.008,.04,d+.008,1,.014),c,[0,.02,-d*.5]);
    cover.add(new BoxGeometry(w-.07,.009,d-.068),iron,[0,.044,-d*.5]);
    for(const s of [-1,1]) {
      cover.add(new BoxGeometry(.024,.042,.034),rubber,[s*.077,.061,-d*.5]);
      cover.add(new BoxGeometry(.026,.014,d-.056),pewter,[s*w*.39,.047,-d*.5]);
    }
    cover.add(new BoxGeometry(.177,.022,.034),rubber,[0,.085,-d*.5]);
    return new Vector3(x,top,z+d/2);
  }
  return {fixed,metal,cover,box,rod,line,reel,chest};
}
type Parts=ReturnType<typeof parts>;

function carrier(p:Parts, tall:boolean) {
  const {box}=p;
  const feet=tall
    ? [[-2.35,2.59603,.06377,.0091],[-1.2,2.5863,.06376,.00793],[.15,2.58415,.06047,.00014]]
    : [[-2.25,2.13289,.09674,.00266],[-.7,2.12697,.08662,.01019],[.7,2.09577,.08005,.03147]];
  const y=tall?2.64:2.19, x=tall?.57:.61, width=tall?1.35:1.48;
  for(const [z,roof,nx,nz] of feet) {
    box(pewter,0,y+.021,z,width,.042,.081);
    for(const side of [-1,1]) {
      box(rubber,side*x,roof+.008,z,tall?.07:.11,.018,tall?.14:.18,0,[side*nx,.996,nz]);
      box(iron,side*x,(roof+.014+y)/2,z,.059,y-roof-.012,.091);
      box(rubber,side*(width/2-.013),y+.021,z,.03,.046,.084);
      box(orange,side*(width/2+.003),y+.021,z,.004,.02,.056);
    }
  }
  for(const side of [-1,1]) {
    const mid=tall?-1.14:-.74, length=tall?3.08:3.4;
    box(iron,side*x,y+.059,mid,.057,.034,length);
    box(alloy,side*x,y+.077,mid,.042,.004,length);
    box(rubber,side*x,y+.058,mid-length/2,.062,.04,.029);
  }
  return y+.079;
}

function van(p:Parts,base:number,plumbing:boolean) {
  const {box,rod,reel,line,chest}=p;
  const c=plumbing?aqua:lime;
  // Slats run between the rails. Rear reel and tool case share a bed.
  for(const z of [-2.21,-1.78,-1.03,-.52,.06,.61])box(pewter,0,base-.016,z,1.19,.032,.088);
  box(iron,-.318,base+.009,-1.075,.59,.018,2.46);
  const y=base+.018;
  reel(-.319,y+.226,-2.017,.22,c);
  for(const s of [-1,1]) {
    const x=-.319+s*.178;
    rod(iron,[x,y,-2.015],[-.319,y+.226,-2.015],.023);
    box(pewter,x,y+.02,-2.015,.045,.04,.307);
  }
  if(plumbing) {
    for(const [x,r,finish] of [[.168,.088,white],[.394,.075,white],[.549,.051,copper]]) {
      const h=base+r+.024;
      rod(finish,[x,h,-2.354],[x,h,.864],r,18);
      for(const z of [-2.35,.858]){
        rod(alloy,[x,h,z-.027],[x,h,z+.027],r+.006,18);
        rod(rubber,[x,h,z-.03],[x,h,z+.03],r*.82,18);
        rod(finish,[x,h,z-.032],[x,h,z+.032],r*.61,18);
      }
      for(const z of [-2.21,-.52,.61]) {
        box(iron,x,base+.027,z,r*1.92,.054,.083);
        rod(copper,[x,h,z-.027],[x,h,z+.027],r+.005,16);
      }
    }
  } else {
    box(iron,.333,base+.012,-1.08,.548,.024,2.43);
    const h=base+.229;
    box(white,.319,h,-.62,.476,.41,1.322,.111);
    for(const z of [-1.033,-.219]) {
      box(iron,.319,h,z,.486,.422,.068,.031);
      box(lime,.319,h,z,.49,.425,.031,.014);
    }
    rod(pewter,[.32,h+.192,-.635],[.32,h+.23,-.635],.097,16);
    rod(iron,[.32,h+.227,-.635],[.32,h+.261,-.635],.104,16);
    box(lime,.32,h+.26,-.635,.151,.021,.043);
    box(rubber,.342,base+.056,-1.724,.409,.079,.543,.032);
    rod(iron,[.32,base+.173,-1.532],[.32,base+.173,-1.928],.096,16);
    rod(lime,[.32,base+.173,-1.846],[.32,base+.173,-1.924],.101,16);
    line(iron,[[.32,h,-1.278],[.32,h,-1.423],[.32,base+.173,-1.54]],.024,10);
    line(lime,[[.32,base+.173,-1.928],[.32,h,-2.095],[.118,h,-2.188],[-.136,h,-2.095]],.013,16);
    rod(alloy,[.613,base+.073,-1.29],[.613,base+.073,.39],.014);
    rod(rubber,[.613,base+.073,-1.29],[.613,base+.073,-.973],.031);
    rod(brass,[.613,base+.073,.39],[.613,base+.073,.468],.022);
    for(const z of [-1.03,.06])box(iron,.61,base+.035,z,.063,.07,.063);
  }
  return chest(-.311,y,-.735,.54,.625,c);
}

function sprinter(p:Parts,base:number,electrical:boolean) {
  const {box,rod,line,reel,chest}=p;
  const c=electrical?yellow:blue;
  // Secured two-section extension ladder and conduit or insulated lines.
  for(const z of [-2.35,-1.2,.15])box(pewter,0,base-.017,z,1.16,.034,.074);
  for(const n of [0,1]) {
    const h=base+.034+n*.068;
    for(const s of [-1,1]) {
      const x=-.29+s*(.245-n*.057);
      box(alloy,x,h,-1.1,.046,.065,2.882);
      box(pewter,x+.024*s,h,-1.1,.004,.032,2.808);
      for(const z of [-2.56,.36])box(rubber,x,h,z,.051,.069,.08);
    }
    for(let i=0;i<10;i++)box(pewter,-.29,h,-2.39+i*.285,.49-n*.114,.026,.032);
  }
  for(const x of [.164,.372,.517]) {
    const r=x===.164?.084:.049, y=base+r;
    rod(electrical?pewter:rubber,[x,y,-2.508],[x,y,.272],r,16);
    for(const z of [-2.513,.272]) {
      rod(electrical?alloy:copper,[x,y,z-.037],[x,y,z+.037],r+.004,16);
      rod(c,[x,y,z-.041],[x,y,z+.041],r*.76,16);
    }
  }
  for(const z of [-2.35,.15]) {
    box(orange,-.29,base+.147,z,.578,.022,.06);
    for(const x of [-.571,-.009])box(orange,x,base+.074,z,.019,.15,.06);
    box(iron,-.161,base+.163,z,.075,.024,.079);
    box(iron,.162,base+.177,z,.205,.022,.054);
    box(iron,.449,base+.109,z,.374,.022,.054);
    for(const x of [.067,.269])box(iron,x,base+.087,z,.019,.174,.052);
    box(iron,.627,base+.054,z,.018,.11,.052);
  }

  for(const s of [-1,1]) {
    for(const [z,y,nx,nz] of [[-2.74,.51245,.00347,.00795],[-2.41,.50995,.00097,.0073]]) {
      box(rubber,s*.57,(y+.522)*.5,z,.08,.524-y,.08,0,[nx*s,1,nz]);
    }
    box(pewter,s*.637,1.144,-2.369,.04,1.22,.043);
    box(iron,s*.637,1.144,-2.757,.04,1.22,.043);
  }
  for(const h of [.541,1.752])box(iron,0,h,-2.565,1.32,.042,.489);
  box(iron,0,1.15,-2.361,.038,1.19,.043);
  box(iron,0,1.15,-2.757,.038,1.19,.043);
  box(pewter,.32,1.211,-2.564,.626,.04,.466);
  if(electrical) {
    // Two stacked cable reels in the left bay. A third travels below the tray.
    for(const [x,y,wire] of [[-.327,.837,red],[-.327,1.429,yellow],[.326,.877,blue]]) {
      reel(x,y,-2.566,.244,wire);
      for(const s of [-1,1]) {
        rod(pewter,[x+s*.217,y-.28,-2.568],[x,y,-2.568],.024);
        rod(iron,[x+s*.217,y-.28,-2.758],[x+s*.217,y-.28,-2.364],.021);
      }
    }
    box(pewter,-.324,1.126,-2.564,.626,.04,.466);
    box(iron,.323,.591,-2.564,.614,.06,.438);
  } else {
    for(const [x,color] of [[-.464,blue],[-.187,red]]) {
      rod(color,[x,.57,-2.563],[x,1.349,-2.563],.124,18);
      rod(iron,[x,.562,-2.563],[x,.623,-2.563],.128,18);
      rod(color,[x,1.34,-2.563],[x,1.39,-2.563],.098,16);
      rod(alloy,[x,1.388,-2.563],[x,1.454,-2.563],.044);
      rod(brass,[x,1.454,-2.563],[x,1.512,-2.563],.026);
      rod(rubber,[x,1.51,-2.563],[x,1.529,-2.563],.054);
      for(const h of [.756,1.217])rod(rubber,[x,h,-2.563],[x,h+.044,-2.563],.128,18);
      rod(white,[x,1.01,-2.563],[x,1.102,-2.563],.125,18);
    }
    for(const h of [.775,1.236])box(pewter,-.325,h,-2.698,.615,.041,.024);
    box(iron,.313,.619,-2.557,.482,.114,.367,.035);
    rod(blue,[.109,.784,-2.558],[.519,.784,-2.558],.122,16);
    for(const x of [.108,.52])rod(iron,[x-.018,.784,-2.558],[x+.018,.784,-2.558],.127,16);
    box(rubber,.262,.96,-2.558,.286,.124,.25,.034);
    for(let i=0;i<6;i++)box(pewter,.15+i*.043,.986,-2.558,.015,.096,.255);
    rod(brass,[.463,.891,-2.552],[.463,1.017,-2.552],.028);
    rod(iron,[.463,1.019,-2.656],[.463,1.019,-2.702],.071,16);
    rod(white,[.463,1.019,-2.701],[.463,1.019,-2.709],.057,16);
    rod(red,[.463,1.019,-2.71],[.49,1.049,-2.71],.005);
    line(copper,[[.11,.784,-2.572],[.069,.897,-2.601],[.072,1.025,-2.601],[.16,1.01,-2.601]],.011,12);
  }
  return chest(.321,1.231,-2.584,.526,.300,c);
}

function assemble(tall:boolean,service:string) {
  const p=parts(), base=carrier(p,tall);
  const hinge=tall?sprinter(p,base,service==="electrician"):van(p,base,service==="plumbing");
  const group=new Group();
  group.name=name;
  const lid=p.cover.finish("Tool case lid",.19,.43);
  lid.position.copy(hinge);
  group.add(p.fixed.finish("Secured load",.13,.59),p.metal.finish("Rack hardware",.51,.38),lid);
  return group;
}

// Copies share immutable buffers and materials, never hinge state. Keep no
// assets resident after the last copy leaves the scene.
const kits=new Map<string,{model:Group; users:number}>();
export function mountTradeGear(root:Object3D,id:string,service:string) {
  if(!workServices(id).some(s=>s.id===service && s.equipment))return;
  const tall=id==="review-sprinter-2006";
  if(root.getObjectByName(name) || !accepts(root,tall))return;
  const entry=kits.get(service) ?? {model:assemble(tall,service),users:0};
  kits.set(service,entry);
  entry.users++;
  const group=entry.model.clone(), lid=group.children[2];
  root.add(group);
  let live=true;
  function set(t:number) {
    if(!live)return;
    lid.rotation.x=Number.isFinite(t) ? Math.min(1,Math.max(0,t))*Math.PI*.48 : 0;
  }
  function dispose() {
    if(!live)return;
    set(0);
    live=false;
    group.removeFromParent();
    if(--entry.users===0) {
      kits.delete(service);
      for(const mesh of entry.model.children)if(mesh instanceof Mesh) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    }
  }
  return {group,set,dispose};
}
