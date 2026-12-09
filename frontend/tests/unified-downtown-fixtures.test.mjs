import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, statSync} from "node:fs";
import {createHash} from "node:crypto";
import {makePieceObject, partTransform, pieceById} from "../src/worldBuilder/document/layoutDocument.ts";
import {roadProfile, profilePoint} from "../src/worldBuilder/roads/roadProfiles.ts";
import {profileSignals} from "../src/worldBuilder/roads/downtownFixtures.ts";
import {controlFaces, streetControls} from "../src/worldBuilder/roads/streetControls.ts";
import {fixturePlan} from "../src/worldBuilder/scene/fixtureLighting.ts";
import {downtownSource, signBuffers} from "../src/worldBuilder/props/downtownSignKit.ts";
import doc from "../../avenlab-server/src/assets/blocks/binational_practice_colliders.json" with {type:"json"};

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+" vs "+b);
for(const lanes of [2,4,6])test(lanes+" lanes on rotated T and four-way streets keep one head per inbound lane",()=>{
  for(const kind of ["tee","cross"]){
    const spec=roadProfile("junction-"+kind+"-signal-"+lanes);
    const parent=makePieceObject(pieceById(spec.piece.id),"junction","Test",[40,2,16],57);
    const parts=profileSignals(parent).filter(p=>!p.repeater), n=lanes/2, batch=1+n;
    assert.equal(parts.length,batch*spec.arms.length);
    assert.equal(streetControls(parent).length,spec.arms.length);
    assert.deepEqual(controlFaces(parent,true),[]);
    const proxies=controlFaces(parent);
    assert.equal(proxies.length,n*spec.arms.length);
    for(const [j,[x,z]] of spec.arms.entries()){
      const [post,...heads]=parts.slice(j*batch,(j+1)*batch);
      assert.equal(post.piece,"downtown-signal-post");
      assert.equal(post.size[1],lanes===6?8:lanes===4?7.65:7);
      const [lamp]=fixturePlan([post]);
      assert.ok(lamp.outdoor);
      const foot=partTransform(post,post.parts[0]).position;
      near(Math.hypot(lamp.position[0]-foot[0],lamp.position[2]-foot[2]),
        (.37+.443)*2.358+(lanes===6?2.7:lanes===4?1.6:0));
      for(const rail of post.parts.slice(1)){
        assert.equal(rail.solid,false);
        assert.ok(partTransform(post,rail).position[1]>parent.position[1]+spec.pavement+4.8);
      }
      for(const [i,head] of heads.entries()){
        assert.equal(head.signalGroup,x?0:1);
        assert.equal(head.id,parent.id);
        const k=spec.median/2+(n-i-.5)*spec.laneWidth, along=-spec.width/2-1.4;
        const expected=profilePoint(parent,spec,[along*x+z*k,spec.pavement+(lanes>2?5.1:4.85),along*z-x*k]);
        expected.forEach((v,axis)=>near(head.position[axis],v));
        for(const axis of [0,2])near(proxies[n*j+i].anchor[axis],expected[axis]);
      }
    }
  }
});

test("all 23 regional posts name the cross street, including opposite approaches at the T",()=>{
  const {objects}=doc.authored_layout;
  const stops=objects.filter(o=>o.piece==="regional-stop");
  const posts=objects.filter(o=>o.piece==="downtown-signal-post");
  assert.equal(posts.length,14);
  assert.equal(stops.length,9);
  for(const o of stops)assert.match(o.name,/^Stop · .+/);
  for(const o of posts)assert.match(o.name,/^Signal · .+/);
  for(const [site,names] of Object.entries({park:["30th St","University Ave","30th St"],horton:["F St","5th Ave","F St","5th Ave"]})){
    names.forEach((name,i)=>assert.equal(posts.find(p=>p.id==="bin-"+site+"-signal-post-"+i).name,"Signal · "+name));
  }
});

const headers={"Content-Range":"bytes 2139928-2145991/90585184"};
test("Downtown sign loader cancels full downloads and rejects stale or incomplete ranges",async()=>{
  let canceled=false;
  await assert.rejects(signBuffers(async(url,opts)=>{
    assert.ok(url.endsWith(downtownSource));
    assert.equal(opts.headers.Range,"bytes=2139928-2145991");
    return new Response(new ReadableStream({cancel(){canceled=true;}}));
  }),/range unavailable/);
  assert.equal(canceled,true);
  await assert.rejects(signBuffers(async()=>new Response(null,{status:206})),/range unavailable/);
  await assert.rejects(signBuffers(async()=>new Response(new Uint8Array(1),{status:206,headers})),/Incomplete/);
  await assert.rejects(signBuffers(async()=>new Response(new Uint8Array(6064),{status:206,headers})),/revision/);
});

test("Downtown LFS revision matches the two sign meshes",async()=>{
  const file=new URL("../public"+downtownSource,import.meta.url);
  const sha="99ae1923fec942c80e107e5c256754e566f98f078e5f3f57c3ad422df13c9972";
  if(statSync(file).size<200){
    assert.ok(readFileSync(file,"utf8").includes("oid sha256:"+sha+"\nsize 90585184"));
    return;
  }
  const glb=readFileSync(file);
  assert.equal(createHash("sha256").update(glb).digest("hex"),sha);
  const buffers=await signBuffers(async()=>new Response(glb.subarray(2139928,2145992),{status:206,headers}));
  assert.deepEqual(buffers.map(b=>b.byteLength),[771,5292]);
  for(const buffer of buffers)assert.equal(Buffer.from(buffer).toString("ascii",0,5),"DRACO");
});
