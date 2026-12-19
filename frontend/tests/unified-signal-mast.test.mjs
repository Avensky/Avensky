import test from "node:test";
import assert from "node:assert/strict";
import doc from "../../avenlab-server/src/assets/blocks/binational_practice_colliders.json" with {type:"json"};
import {makePieceObject, partTransform, pieceById} from "../src/worldBuilder/document/layoutDocument.ts";
import {curbRepeaters,profileSignals,regionalRepeaters,walkFaces} from "../src/worldBuilder/roads/downtownFixtures.ts";
import {mastHardware,mountWalkFaces} from "../src/worldBuilder/roads/signalMast.ts";

import {californiaHead,californiaMast} from "../src/worldBuilder/props/californiaSignalGeometry.ts";
import {fixturePlan} from "../src/worldBuilder/scene/fixtureLighting.ts";
import {movementIndication} from "../src/worldBuilder/props/trafficSignal.ts";

test("the curved arm spans the lanes with a hanging blade clear of the nearest head",()=>{
  for(const lanes of [2,4,6])for(const kind of ["tee","cross"]){
    const obj=makePieceObject(pieceById("junction-"+kind+"-signal-"+lanes),"test","Palm & 5th Ave",[10,5,7],37);
    const items=profileSignals(obj).filter(p=>!p.repeater);
    for(let i=0;i<items.length;i+=1+lanes/2){
      const post=items[i],end=items[i+lanes/2], shaft=partTransform(post,post.parts[0]).position;
      const hardware=mastHardware(post);
      const {length,elevation,hangers,top,plate,width,height}=hardware;
      const yaw=(end.yaw-90)*Math.PI/180;
      const left=(p)=>(shaft[0]-p[0])*Math.cos(yaw)+(p[2]-shaft[2])*Math.sin(yaw);
      assert.ok(length>left(end.position) && length<left(end.position)+.2);
      assert.ok(elevation(0)<elevation(length/2) && elevation(length/2)<elevation(length));
      assert.ok(elevation(length/2)>(elevation(0)+elevation(length))/2);
      const center=(plate[0]+.443)*post.size[0];
      assert.ok(center-width/2>0 && center+width/2<left(items[i+1].position)-.18);
      assert.ok(top-height>4.7);
      assert.ok(hangers.length===2 && hangers.every(x=>Math.abs(x-center)<width/2 && elevation(x)>top));
      const [lamp]=fixturePlan([post]);
      assert.ok(Math.abs(left(lamp.position)-hardware.lampReach)<1e-6);
      assert.ok(Math.abs(lamp.position[1]-post.position[1]-hardware.lampHeight)<1e-6);
      const mesh=californiaMast(post);
      assert.ok(mesh.attributes.position.array.every(Number.isFinite));
      mesh.dispose();
    }
  }
  for(const curb of [true,false]){
    const mesh=californiaHead(curb);
    assert.ok(mesh.attributes.normal.array.every(Number.isFinite));
    mesh.dispose();
  }
});

test("curb lights repeat through traffic and retain independent cross-street indications",()=>{
  const items=doc.authored_layout.objects;
  const near=curbRepeaters(items),cross=regionalRepeaters(items);
  assert.equal(near.length,14);
  assert.equal(cross.length,12);
  for(const head of near){
    const main=items.find(o=>o.id===head.adjacentId);
    assert.equal(main.piece,"downtown-signal-head");
    assert.ok(Math.abs(main.yaw-head.yaw)<1e-6);
    assert.ok(head.position[1]<main.position[1]);
    const side=cross.find(o=>o.id===head.id);
    if(side)assert.notEqual(side.adjacentId,head.adjacentId);
  }
  const assembly=profileSignals(makePieceObject(pieceById("junction-cross-arrows-6"),"test","Palm & Fifth",[0,0,0],21));
  const repeats=curbRepeaters(assembly);
  assert.equal(repeats.length,4);
  for(const [i,head] of repeats.entries()){
    const through=assembly.filter(item=>item.movement==="through" && !item.repeater)[i];
    assert.equal(head.program,through.program);
    assert.ok(Math.abs(head.yaw-through.yaw)<1e-6);
    for(let t=0;t<120;t++){
      assert.equal(movementIndication(head.signalGroup,t,head.program,head.movement),
        movementIndication(through.signalGroup,t,through.program,through.movement));
    }
  }
});

test("walk indications stay paired with the crossing and use one mast where it reaches",()=>{
  const items=doc.authored_layout.objects;
  const faces=items.flatMap(walkFaces),mounted=mountWalkFaces(faces,items);
  assert.equal(mounted.length,28);
  assert.equal(mounted.filter(f=>f.arm).length,23);
  for(const [i,f] of mounted.entries()){
    const source=faces[i];
    assert.equal(f.site,source.site);
    assert.equal(f.yaw,source.yaw);
    if(!f.arm){assert.equal(f,source);continue;}
    const x=f.position[0]-Math.cos(f.yaw)*f.arm,z=f.position[2]+Math.sin(f.yaw)*f.arm;
    assert.ok(items.some(o=>{
      if(o.piece!=="downtown-signal-post" || o.id.split("-post-")[0]!==source.id.split("-line-")[0])return false;
      const [px,,pz]=partTransform(o,o.parts[0]).position;
      return Math.hypot(x-px,z-pz)<1e-6;
    }));
  }
  assert.deepEqual(mountWalkFaces(faces,[]),faces);
});

test("explicit World Builder street pairs read across the approach after rotation",()=>{
  const parent=makePieceObject(pieceById("junction-cross-signal-4"),"cross","F St & 5th Ave",[0,0,0],58);
  const posts=profileSignals(parent).filter(p=>p.piece==="downtown-signal-post");
  assert.equal(posts.length,4);
  for(const post of posts){
    const alongZ=Math.abs(Math.cos((post.yaw-parent.yaw)*Math.PI/180))>.9;
    assert.equal(post.name,alongZ?"Signal · F St":"Signal · 5th Ave");
  }
  assert.ok(profileSignals({...parent,name:"Four lanes"}).every(p=>!p.name.startsWith("Signal · ")));
});
