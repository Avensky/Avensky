import { lazy, Suspense, useCallback, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Color, CylinderGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial,
  SphereGeometry, type BufferGeometry, type Object3D } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { useCommittedResource } from "../../game/characters/useCommittedResource";
import type { HubActor } from "../../game/hub/hubStore";
import { createWalkingDriverGeometries } from "../../vehicles/drivers/driverGeometry";

const DetailedGuest = lazy(async () => {
  const [{HubCharacter},{characterLook,VILLAGER_ID}]=await Promise.all([
    import("../../game/hub/HubCharacter"),import("../../game/characters/characterCatalog"),
  ]);
  const look=characterLook({id:VILLAGER_ID,outfit:"dockwear"})!;
  return {default:({id,readActor}:{id:string;readActor:()=>HubActor|undefined})=>
    <HubCharacter actorId={id} look={look} readActor={readActor}/>};
});

const guests = [
  {skin:"#be8664",hair:"#432c22",shirt:"#386b81",trousers:"#e4d6b6",long:true},
  {skin:"#875e45",hair:"#32231e",shirt:"#ded5ba",trousers:"#374955",long:false},
  {skin:"#d1a283",hair:"#80684d",shirt:"#bc725f",trousers:"#e7ded4",long:true},
  {skin:"#ad7855",hair:"#3a3026",shirt:"#719586",trousers:"#ccd1c9",long:false},
];

function oval(x:number,y:number,z:number,w:number,h:number,d:number) {
  return new SphereGeometry(1,12,8).scale(w,h,d).translate(x,y,z);
}
function taper(top:number,bottom:number,height:number,y:number,z=0) {
  return new CylinderGeometry(top,bottom,height,12).translate(0,y,z);
}

// Each joint gets one draw with vertex colours. The walking-driver torso and hair
// supply the same proportions and silhouettes used by the game's passenger art.
function guestFigure(slot:number, fishing=false) {
  const p=guests[slot], kit=createWalkingDriverGeometries();
  const material=new MeshStandardMaterial({vertexColors:true,roughness:.92});
  const meshes:BufferGeometry[]=[];
  type Part=[BufferGeometry,string];
  const piece=(parent:Object3D, ...parts:Part[]) => {
    const shapes=parts.map(([shape,colour])=>{
      const vertices=shape.index ? shape.toNonIndexed() : shape;
      if(vertices!==shape) shape.dispose();
      vertices.deleteAttribute("uv");
      const color=new Color(colour),count=vertices.getAttribute("position").count;
      const colors=new Float32Array(count*3);
      for(let i=0;i<count;i++) color.toArray(colors,i*3);
      vertices.setAttribute("color",new Float32BufferAttribute(colors,3));
      return vertices;
    });
    const geometry=mergeGeometries(shapes);
    shapes.forEach(g=>g.dispose());
    meshes.push(geometry);
    const mesh=new Mesh(geometry,material);
    mesh.raycast=()=>{};
    parent.add(mesh);
    return mesh;
  };
  const joint=(parent:Object3D,x:number,y:number,z:number)=>{
    const group=new Group();group.position.set(x,y,z);parent.add(group);return group;
  };
  const root=new Group(), hips=joint(root,0,.865,0);
  const parts:Part[]=[
    [p.long ? kit.female : kit.male,p.shirt],[p.long ? kit.longHair : kit.shortHair,p.hair],
    [oval(0,.645,-.024,.102,.143,.102),p.skin],[taper(.047,.053,.105,.496,-.022),p.skin],
    [oval(0,.638,.075,.023,.027,.025),p.skin],[oval(0,.607,.070,.027,.005,.007),"#936a59"],
    [taper(.089,.073,.039,.469,-.020),"#f0e7d9"],[oval(0,.021,0,.155,.111,.108),p.trousers],
  ];
  for (const side of [-1,1]) {
    parts.push([oval(side*.038,.666,.067,.012,.006,.006),"#3e322a"],
      [oval(side*.102,.634,-.022,.012,.025,.016),p.skin]);
  }
  piece(hips,...parts);
  (p.long ? kit.male : kit.female).dispose();
  (p.long ? kit.shortHair : kit.longHair).dispose();
  kit.neutral.dispose();
  const legs: {thigh:Group;shin:Group}[]=[], arms: {shoulder:Group;elbow:Group}[]=[];
  for (const side of [-1,1]) {
    const thigh=joint(hips,side*.085,-.015,0),shin=joint(thigh,0,-.411,0);
    piece(thigh,[taper(.08,.064,.43,-.197),p.trousers]);
    piece(shin,[taper(.065,.047,.36,-.161),p.trousers],[oval(0,-.391,.053,.056,.047,.125),"#4a403a"]);
    legs.push({thigh,shin});
    const shoulder=joint(hips,side*(p.long ? .159 : .195),.425,-.021);
    shoulder.rotation.z=side*.09;
    const elbow=joint(shoulder,0,-.285,0);
    piece(shoulder,[oval(0,-.068,0,.061,.093,.070),p.shirt],[taper(.051,.040,.18,-.202),p.skin]);
    piece(elbow,[taper(.043,.030,.21,-.094),p.skin],[oval(0,-.234,.012,.036,.061,.034),p.skin]);
    arms.push({shoulder,elbow});
  }
  if (fishing) {
    const rod = joint(root,.18,1.05,.39);
    rod.rotation.x=.94;
    piece(rod,[new CylinderGeometry(.009,.023,2.15,6).translate(0,1.05,0),"#44382c"],
      [oval(0,.16,-.055,.047,.058,.043),"#3b4c4e"]);
  }
  return {root,pose(phase:number,visible:boolean){
    root.visible=visible;
    if (!visible) return;
    if (fishing) {
      for (const [i,arm] of arms.entries()) {
        arm.shoulder.rotation.x = i ? -.72 : -.55;
        arm.shoulder.rotation.y = i ? 0 : -.45;
        arm.elbow.rotation.x = -.73 + .04*Math.sin(phase);
      }
      return;
    }
    // Swinging the thigh forward raises its toe. Flex the trailing knee during
    // that leg's recovery while the other shoe carries weight.
    legs.forEach(({thigh,shin},i)=>{
      const a=phase+i*Math.PI;
      thigh.rotation.x=-.34*Math.sin(a);
      shin.rotation.x=.05+.47*Math.max(0,Math.cos(a));
      arms[i].shoulder.rotation.x=.26*Math.sin(a);
      arms[i].elbow.rotation.x=-.2-.12*Math.cos(a);
    });
    hips.position.y=.865+.013*Math.cos(phase*2);
    hips.rotation.y=.034*Math.sin(phase);
  },dispose(){meshes.forEach(g=>g.dispose());material.dispose();}};
}

export function YachtArrivalGuest({slot,id,detailed,readActor,time}:{slot:number;id:string;detailed:boolean;
  readActor:()=>HubActor|undefined;time:()=>number}) {
  const create=useCallback(()=>guestFigure(slot),[slot]);
  const figure=useCommittedResource(create);
  const hero=useRef<Object3D|null>(null);
  useFrame(()=>{
    if (!figure) return;
    // Keep the dressed low-detail passenger on screen while a close-up model loads.
    if (detailed && !hero.current) hero.current=figure.root.parent?.getObjectByName("garage-villager-female") ?? null;
    if (!detailed) hero.current=null;
    figure.pose(time()*5.9+slot*1.87,!hero.current?.visible);
  },-5);
  return <>
    {figure && <primitive object={figure.root} name={"walking-dining-guest-"+slot} dispose={null}/>}
    {detailed && <Suspense fallback={null}><DetailedGuest id={id} readActor={readActor}/></Suspense>}
  </>;
}

export function DeckAngler({slot}:{slot:number}) {
  const create=useCallback(()=>guestFigure(slot,true),[slot]);
  const figure=useCommittedResource(create);
  useFrame(({clock})=>figure?.pose(clock.elapsedTime*.8+slot,true));
  return figure ? <primitive object={figure.root} dispose={null}/> : null;
}
