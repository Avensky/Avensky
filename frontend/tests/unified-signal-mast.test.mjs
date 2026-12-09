import test from "node:test";
import assert from "node:assert/strict";
import doc from "../../avenlab-server/src/assets/blocks/binational_practice_colliders.json" with {type:"json"};
import {makePieceObject, partTransform, pieceById} from "../src/worldBuilder/document/layoutDocument.ts";
import {profileSignals,walkFaces} from "../src/worldBuilder/roads/downtownFixtures.ts";
import {mastHardware,mountWalkFaces} from "../src/worldBuilder/roads/signalMast.ts";

test("the truss runs left from the driver's right curb, over every lane with no low rail",()=>{
  for(const lanes of [2,4,6])for(const kind of ["tee","cross"]){
    const obj=makePieceObject(pieceById("junction-"+kind+"-signal-"+lanes),"test","Test",[10,5,7],37);
    const items=profileSignals(obj).filter(p=>!p.repeater);
    for(let i=0;i<items.length;i+=1+lanes/2){
      const post=items[i],end=items[i+lanes/2], shaft=partTransform(post,post.parts[0]).position;
      const hardware=mastHardware(post);
      const {position,size}=partTransform(post,hardware.parts[0]);
      const yaw=(end.yaw-90)*Math.PI/180;
      const left=(p)=>(shaft[0]-p[0])*Math.cos(yaw)+(p[2]-shaft[2])*Math.sin(yaw);
      assert.ok(Math.abs(left(position)-size[0]/2)<1e-6);
      assert.ok(size[0]>left(end.position) && size[0]<left(end.position)+.2);
      assert.ok(hardware.parts.length>=6 && hardware.parts.every(p=>p.solid===false));
      assert.ok(position[1]>end.position[1]+.95*end.size[1]);
      assert.ok(hardware.plate[2]<0 && hardware.width<size[0]);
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
