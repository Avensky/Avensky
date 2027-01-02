import {
  BoxGeometry, CylinderGeometry, Euler,
  Group, LatheGeometry, Mesh, Quaternion, Vector2, Vector3, type Object3D
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

import { equipmentBatch } from "./equipmentBatch.ts";

type P = [number,number,number];
const steel=0xc9d4d6, zinc=0x84929b, iron=0x414f58, black=0x192229, tire=0x21272b;
const lime=0xabe33b, moss=0x548725, orange=0xff7623, amber=0xffb134, fabric=0x394548;
const kitName="Grounds crew · F150 bed";
const X:P=[1,0,0], Y:P=[0,1,0], Z:P=[0,0,1];

function draw() {
  const coated=equipmentBatch(), hardware=equipmentBatch();
  const layer=(color:number)=>color===steel||color===zinc||color===iron?hardware:coated;
  const align=(v:Vector3)=>new Quaternion().setFromUnitVectors(new Vector3(...Y),v.normalize());
  function box(c:number,p:P,d:P,r=0,angles?:P) {
    const g=r ? new RoundedBoxGeometry(...d,1,r) : new BoxGeometry(...d);
    layer(c).add(g,c,p,angles ? new Quaternion().setFromEuler(new Euler(...angles)):undefined);
  }
  function rod(c:number,from:P,to:P,r:number,segments=8) {
    const a=new Vector3(...from),b=new Vector3(...to),dir=b.clone().sub(a);
    layer(c).add(new CylinderGeometry(r,r,dir.length(),segments),c,a.lerp(b,.5).toArray(),align(dir));
  }
  function path(c:number,r:number,...points:P[]){
    for(let i=1;i<points.length;i++)rod(c,points[i-1],points[i],r);
  }
  function disc(c:number,p:P,r:number,h:number,axis:P=Y,n=16) {
    layer(c).add(new CylinderGeometry(r,r,h,n),c,p,align(new Vector3(...axis)));
  }
  function spun(c:number,p:P,section:[number,number][],axis:P,n:number) {
    const g=new LatheGeometry(section.map(([r,t])=>new Vector2(r,t)),n);
    layer(c).add(g,c,p,align(new Vector3(...axis)));
  }

  // The stock bed ribs crest at 0.8368 m on the two mower tracks.
  const floor=.83745;
  const nose=-.977,rear=-1.595,deck=-1.284;
  for(const z of [nose,rear]){
    const r=z===nose?.092:.121;
    const y=floor+r;
    rod(iron,[-.301,y,z],[.301,y,z],.011,10);
    for(const side of [-1,1]) {
      const x=.295*side;
      const face:P=[side,0,0];
      spun(tire,[x,y,z],[[r*.59,-.028],[r*.88,-.029],[r,-.021],[r,.021],[r*.88,.029],[r*.59,.028],[r*.59,-.028]],face,16);
      disc(iron,[x,y,z],r*.63,.055,X);
      disc(zinc,[x+.029*side,y,z],r*.51,.006,X);
      disc(black,[x+.033*side,y,z],r*.395,.005,X);
      disc(lime,[x+.036*side,y,z],.018,.01,X,10);
      for(let i=0;i<6;i++) {
        const a=i*Math.PI/3;
        box(zinc,[x+.036*side,y+Math.cos(a)*r*.23,z+Math.sin(a)*r*.23],[.004,r*.36,.009],0,[a,0,0]);
      }
      // A pair of wedges stop the wheels moving along the ribbed bed.
      const dz=z===nose?1:-1;
      box(black,[x,floor+.015,z+dz*r*.93],[.076,.03,.042]);
      box(orange,[x,floor+.033,z+dz*r*.93],[.073,.006,.044]);
    }
  }

  // Pressed cutting deck, drive motor, removable pack and vented fan cover.
  box(black,[0,.945,deck],[.496,.09,.695],.032);
  box(lime,[0,.979,deck],[.491,.081,.686],.03);
  disc(black,[0,.932,deck],.267,.063,Y,28);
  spun(lime,[0,.972,deck],[[.269,-.026],[.268,.015],[.24,.057],[.207,.079],[.15,.079]],Y,28);
  disc(moss,[0,1.05,deck],.211,.014,Y,24);
  disc(iron,[0,1.067,deck],.181,.033,Y,24);
  box(black,[0,1.115,deck],[.329,.126,.331],.034);
  box(lime,[0,1.183,deck-.018],[.314,.118,.327],.035);
  box(black,[0,1.221,deck-.024],[.265,.074,.243],.02);
  box(iron,[0,1.259,deck-.024],[.236,.016,.212],.008);
  for(const s of [-1,1]) {
    box(black,[s*.058,1.274,deck-.024],[.105,.026,.177],.008);
    for(let k=0;k<6;k++)box(iron,[s*.058,1.288,deck-.071+.018*k],[.078,.005,.008]);
    box(orange,[s*.058,1.285,deck+.043],[.069,.013,.023]);
    for(let k=0;k<5;k++)box(black,[s*.157,1.172,deck-.091+.035*k],[.005,.048,.012],0,[-.32,0,0]);
    box(black,[s*.187,1.015,-1.01],[.039,.018,.108]);
  }
  box(black,[0,1.057,-1.06],[.24,.063,.097],.019);
  for(let k=-5;k<=5;k++)box(iron,[.018*k,1.09,-1.06],[.009,.006,.063]);
  box(amber,[0,1.027,-.97],[.112,.008,.033]);

  // Rear catcher with webbing, telescoping handle and a separate control bail.
  box(black,[0,1.042,-1.57],[.42,.17,.16],.035);
  box(fabric,[0,1.044,-1.824],[.39,.245,.428],.041,[-.13,0,0]);
  box(black,[0,1.037,-2.018],[.367,.182,.039],.013,[-.13,0,0]);
  for(const s of [-1,1]){
    const x=.127*s;
    box(black,[x,1.166,-1.817],[.025,.014,.391],0,[-.13,0,0]);
    box(black,[x,1.02,-2.039],[.026,.167,.011],0,[-.13,0,0]);
    disc(black,[.232*s,1.027,-1.55],.052,.037,X);
    disc(lime,[.253*s,1.027,-1.55],.033,.013,X);
    const a:P=[.23*s,1.027,-1.55],b:P=[.225*s,1.385,-1.877],c:P=[.209*s,1.722,-2.194];
    rod(iron,a,b,.015);rod(steel,b,c,.012);
    box(black,b,[.043,.096,.044],.009,[-.75,0,0]);
    box(orange,[.244*s,1.38,-1.88],[.013,.068,.026],0,[-.75,0,0]);
    rod(black,[.213*s,1.635,-2.11],c,.019);
    rod(lime,[.19*s,1.667,-2.148],[.19*s,1.761,-2.176],.006);
  }
  rod(black,[-.215,1.722,-2.194],[.215,1.722,-2.194],.019,12);
  rod(lime,[-.196,1.761,-2.176],[.196,1.761,-2.176],.007);
  box(black,[0,1.722,-2.194],[.115,.066,.065],.014);
  box(orange,[0,1.755,-2.194],[.056,.011,.032],.004);
  path(black,.004,[.184,1.713,-2.194],[.201,1.421,-1.928],[.215,1.219,-1.83],[.209,1.069,-1.54]);
  path(iron,.012,[-.072,1.17,-1.74],[-.072,1.212,-1.74],[.072,1.212,-1.74],[.072,1.17,-1.74]);

  // Clamps land on the ribbed cap, without crossing the gate plane.
  for(const side of [-1,1]) {
    const x=.813*side;
    for(const z of [-1.177,-1.891]){
      box(black,[x,1.408,z],[.07,.014,.112]);
      box(iron,[.731*side,1.428,z],[.217,.027,.085]);
      box(iron,[.652*side,1.469,z],[.046,.098,.046]);
      box(black,[.652*side,1.522,z],[side<0?.066:.209,.034,.065],.008);
      disc(steel,[x,1.449,z],.012,.016,Y,6);
      for(const offset of side<0?[0]:[-.086,.064]){
        const xx=.652*side+offset;
        disc(black,[xx,1.555,z],.033,.045,Z,10);
        disc(orange,[xx,1.555,z],.034,.016,Z,10);
      }
    }
    // Diagonal ratchet straps to the rack bases.
    for(const [z,tz] of [[-1.177,-1.01],[-1.891,-1.55]]){
      const a:P=[side*.218,1.009,tz],b:P=[side*.668,1.426,z];
      const from=new Vector3(...a),to=new Vector3(...b),dir=to.clone().sub(from);
      const buckle=from.clone().lerp(to,.72).toArray();
      const orientation=align(dir.clone());
      coated.add(new BoxGeometry(.029,dir.length(),.004),orange,from.lerp(to,.5).toArray(),orientation);
      hardware.add(new BoxGeometry(.041,.068,.014),iron,buckle,orientation);
      hardware.add(new BoxGeometry(.044,.027,.017),steel,buckle,orientation);
    }
  }
  // Cordless string trimmer. The curved shield surrounds only the operator side.
  const tx=-.652,ty=1.555;
  rod(steel,[tx,ty,-.935],[tx,ty,-2.152],.014,12);
  box(orange,[tx,ty,-.94],[.14,.128,.221],.027);
  box(black,[tx,ty,-.841],[.152,.14,.121],.021);
  box(orange,[tx,ty+.071,-.837],[.091,.009,.038]);
  for(let i=0;i<5;i++)box(black,[tx,ty+.064,-.947-.017*i],[.085,.007,.008]);
  rod(black,[tx,ty,-1.058],[tx,ty,-1.138],.023);
  rod(black,[tx,ty,-1.294],[tx,ty,-1.51],.021);
  path(black,.013,[tx-.029,ty,-1.461],[tx-.098,ty+.112,-1.479],[tx+.098,ty+.112,-1.479],[tx+.029,ty,-1.461]);
  box(black,[tx,ty,-1.46],[.087,.046,.053],.008);
  box(orange,[tx,ty-.017,-1.33],[.023,.031,.067]);
  const end=-2.188;
  rod(black,[tx,ty,-2.104],[tx,1.518,end],.033);
  disc(orange,[tx,1.518,end],.061,.055,Y);
  disc(black,[tx,1.468,end],.049,.051,Y);
  disc(orange,[tx,1.443,end],.029,.011,Y);
  const arc=Math.PI*.82;
  coated.add(new CylinderGeometry(.159,.178,.048,18,1,true,-arc/2,arc),black,[tx,1.487,end]);
  coated.add(new CylinderGeometry(.159,.159,.013,18,1,false,-arc/2,arc),black,[tx,1.513,end]);
  for(const a of [-.78,0,.78])rod(iron,[tx,1.52,end],[tx+.147*Math.sin(a),1.52,end+.147*Math.cos(a)],.004);
  rod(amber,[tx-.143,1.463,end],[tx+.143,1.463,end],.0025,5);

  // Aluminum fan rake and a compact D-grip spade, individually retained.
  const rake=.566,spade=.716;
  rod(amber,[rake,1.555,-.801],[rake,1.555,-1.965],.016,10);
  rod(black,[rake,1.555,-.8],[rake,1.555,-1.025],.02);
  disc(iron,[rake,1.555,-1.978],.03,.089,Z,10);
  for(let k=-8;k<=8;k++){
    const x=rake+k*.023;
    path(zinc,.0037,[rake+k*.003,1.565,-1.995],[x,1.571,-2.276],[x,1.526,-2.306]);
  }
  rod(moss,[rake-.132,1.57,-2.179],[rake+.132,1.57,-2.179],.009);
  rod(amber,[spade,1.555,-.962],[spade,1.555,-2.01],.018);
  path(black,.014,[spade,1.555,-.97],[spade,1.62,-.836],[spade,1.49,-.836],[spade,1.555,-.97]);
  rod(lime,[spade,1.617,-.836],[spade,1.493,-.836],.016);
  rod(iron,[spade,1.555,-1.96],[spade+.039,1.555,-2.126],.024);
  box(zinc,[spade+.057,1.555,-2.185],[.017,.202,.238],.008,[0,-.168,0]);
  box(iron,[spade+.041,1.555,-2.067],[.044,.21,.018]);
  return [coated.finish("Grounds crew · tools",.085,.59),hardware.finish("Grounds crew · metal",.72,.37)];
}

function fitted(root:Object3D,id:string) {
  if (id!=="review-cars3-ford-f-150-raptor" || root.getObjectByName(kitName)) return;
  const host=root.getObjectByName("F150_Single_Cab");
  if (!host || host.parent!==root || !host.visible) return;
  for(const [name,v,n] of [["F150_Graphite",67722,195867],["F150_Body",35636,157620],["F150_Smoke_Glass",2846,10410]] as const) {
    const mesh=host.getObjectByName(name);
    if(!(mesh instanceof Mesh)||!mesh.visible||mesh.parent!==host||mesh.geometry.attributes.position?.count!==v||mesh.geometry.index?.count!==n) return;
    if(mesh.position.lengthSq()>1e-10 || Math.abs(mesh.quaternion.w)<.999999 || mesh.scale.x!==1||mesh.scale.y!==1||mesh.scale.z!==1) return;
  }
  return host;
}

export function mountLandscaping(root:Object3D,id:string){
  const host=fitted(root,id);
  if(!host)return;
  const group=new Group();
  group.name=kitName;
  const meshes=draw();
  group.add(...meshes);
  host.add(group);
  let active=true;
  return {group,dispose(){
    if(!active)return;
    active=false;
    group.removeFromParent();
    for(const m of meshes){m.geometry.dispose();m.material.dispose();}
    group.clear();
  }};
}
