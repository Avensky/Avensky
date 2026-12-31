import { Color, CylinderGeometry, Float32BufferAttribute, Group, LatheGeometry,
  SphereGeometry, TorusGeometry, Vector2 } from "three";
import { tasteDuration } from "./taste-motion.mjs";
import { tastingSpoon } from "./taste-room.mjs";
import { prepStation, reservePrep } from "./prep-station.mjs";
import { boardTop } from "./produce-motion.mjs";
import { dish, pepperGrain, seasonState, strokes } from "./season-motion.mjs";

export function seasonRoom(scene,occupied=new Map(),taste=false,options={}){
  const {root,part,box}=prepStation(scene,"board",options);
  const {x,z,radius,top}=dish;
  const brass=0xeeb95f,cream=0xffedca;
  const lathe=profile=>new LatheGeometry(profile.map(pair=>new Vector2(...pair)),80);
  const vessel=lathe([[0,0],[.079,0],[.106,.019],[radius,.048],[radius-.001,.052],
    [.126,.053],[.103,.029],[.077,.011],[0,.011]]);
  part(root,"dish",vessel,0x245b68,x,boardTop,z);
  const rim=part(root,"rim",new TorusGeometry(.128,.002,10,80),cream,x,boardTop+.052,z);
  rim.rotation.x=Math.PI/2;
  part(root,"soup",new CylinderGeometry(.115,.077,.03,80),0xe48432,x,top-.015,z);
  for(const r of [.056,.074]){
    const drizzle=part(root,"cream",new TorusGeometry(r,.002,8,60,4.74),cream,x,top,z);
    drizzle.rotation.x=Math.PI/2;
    drizzle.rotation.z=r===.056?1.2:-.62;
  }
  const leaf=new SphereGeometry(1,12,8);
  for(let i=0;i<3;i++){
    const a=i*2*Math.PI/3;
    const herb=part(root,"herb",leaf,0x4a812f,x+.07+.009*Math.cos(a),top+.001,.044+.009*Math.sin(a));
    herb.scale.set(.012,.002,.005);
    herb.rotation.y=-a;
  }

  // Separate spindle and barrel so the cap can turn against the steadying hand.
  const barrel=new Group(),cap=new Group();
  barrel.name="mill";
  cap.name="cap";
  root.add(barrel,cap);
  function turnedWood(parent,profile){
    const geometry=lathe(profile),colors=[];
    // A contrasting wood inlay follows the turning surface without protruding.
    for(let i=0;i<=80;i++){
      const tint=new Color(i%20===0?0xe1a45c:i%3===1?0x85442a:0x914d2e);
      for(let j=0;j<profile.length;j++)colors.push(tint.r,tint.g,tint.b);
    }
    geometry.setAttribute("color",new Float32BufferAttribute(colors,3));
    const wood=part(parent,"wood",geometry,0xffffff,0,0,0);
    wood.material.vertexColors=true;
  }
  turnedWood(barrel,[[0,-.074],[.036,-.074],[.036,-.065],[.03,-.062],[.033,-.05],
    [.033,.05],[.026,.057],[.022,.062],[0,.062]]);
  turnedWood(cap,[[0,-.062],[.023,-.062],[.03,-.054],[.033,-.045],
    [.033,.041],[.03,.05],[.021,.058],[.009,.061],[0,.061]]);
  part(barrel,"band",new CylinderGeometry(.0365,.0365,.004,80),brass,0,-.067,0);
  part(barrel,"spindle",new CylinderGeometry(.024,.024,.006,48),brass,0,.065,0);
  part(cap,"knob",new CylinderGeometry(.009,.009,.01,32),brass,0,.065,0);
  const speck=new SphereGeometry(.0019,8,6),grains=Array.from({length:strokes.length*12},()=>
    part(root,"pepper",speck,0x39211a,0,0,0));
  const bodyAnchor=barrel.position.clone(),capAnchor=cap.position.clone();
  const tasting=taste?tastingSpoon(root,part,box):null;
  function draw(time,hero){
    tasting?.draw(time,hero);
    const {left,right,t}=seasonState(taste?time-tasteDuration:time);
    for(const [group,q,anchor] of [[barrel,left,bodyAnchor],[cap,right,capAnchor]]){
      group.position.set(q.x,q.y,q.z);
      group.rotation.y=group===barrel?-q.yaw:q.yaw;
      anchor.copy(group.position);
    }
    grains.forEach((grain,i)=>{
      const point=pepperGrain(t,i);
      grain.visible=!!point;
      if(point)grain.position.set(point.x,point.y,point.z);
    });
  }
  draw(0);
  const required=[root,...root.children,...barrel.children,...cap.children,...(tasting?.spoon.children ?? [])]
    .filter(item=>item.name!=="pepper")
    .map(item=>({item,parent:item.parent,
      consumed:item===tasting?.sample?()=>item.scale.z===0:undefined,
      anchor:item===tasting?.sample?tasting.sampleAnchor:item===tasting?.spoon?tasting.anchor:item===barrel?bodyAnchor:item===cap?capAnchor:item.position.clone()}));
  const items=["dish","mill","peppercorns"];
  if(taste)items.push("spoon","spoon rest","sample");
  return reservePrep(root,occupied,items,required,draw,"board",undefined,options.fixedHeading);
}
