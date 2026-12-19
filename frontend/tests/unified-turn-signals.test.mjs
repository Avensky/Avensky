import test from "node:test";
import assert from "node:assert/strict";
import {makePieceObject} from "../src/worldBuilder/document/layoutDocument.ts";
import {profileSignals, regionalRepeaters, walkFaces} from "../src/worldBuilder/roads/downtownFixtures.ts";
import {profileLanePaths, roadProfile, turnJunction, streetProgram} from "../src/worldBuilder/roads/roadProfiles.ts";
import {controlFaces, controlledApproach, streetControls} from "../src/worldBuilder/roads/streetControls.ts";
import {regionalHead, regionalIndication, readRegionalSignals, regionalWalk} from "../src/worldBuilder/roads/regionalSignals.ts";
import {movementIndication, profileWalk} from "../src/worldBuilder/props/trafficSignal.ts";
import {pedestrianBuffer} from "../src/worldBuilder/props/downtownSignKit.ts";
import doc from "../../avenlab-server/src/assets/blocks/binational_practice_colliders.json" with {type:"json"};

const {objects}=doc.authored_layout;
const piece=(id,yaw=0)=>makePieceObject(roadProfile(id).piece,"test","Test",[0,0,0],yaw);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+" vs "+b);

test("dedicated arrows, GPS exits and approach queries agree on all twelve lanes",()=>{
  const junction=piece(turnJunction);
  const paths=profileLanePaths(junction,roadProfile(turnJunction));
  assert.equal(paths.length,12);
  const parts=profileSignals(junction);
  assert.equal(parts.length,20);
  const controls=streetControls(junction);
  const proxies=controlFaces(junction);
  assert.equal(proxies.length,12);
  const [x,,z]=junction.size;
  for(const [j,c] of controls.entries()){
    const [post,right,through,left,side]=parts.slice(5*j,5*j+5);
    assert.equal(post.piece,"downtown-signal-post");
    assert.deepEqual([left.movement,through.movement,right.movement],["left","through","right"]);
    assert.ok(side.repeater && side.signalGroup!==right.signalGroup);
    near(Math.cos((side.yaw-right.yaw)*Math.PI/180),0);
    const [dx,dz]=c.inbound;
    for(const [i,h] of [left,through,right].entries()){
      const k=3.075+3.35*i;
      const position=[-dx*x/2-dz*k,.34,-dz*z/2+dx*k];
      const exits=paths.filter(path=>Math.hypot(path[0][0]-position[0],path[0][2]-position[2])<.001);
      assert.equal(exits.length,1);
      const [u,,v]=exits[0].at(-1);
      near(u*dz-v*dx,[x/2,-k,-x/2][i]);
      assert.equal(h.movement,proxies[3*j+2-i].movement);
      for(const t of [0,23,27,28,51,55,56,63,67,68,75,79,80,88,114]){
        const result=controlledApproach(controls,position,c.inbound,t);
        assert.equal(result.control,c);
        assert.equal(result.indication,movementIndication(h.signalGroup,t,h.program,h.movement));
      }
    }
  }
});

test("protected arrows and walking intervals cannot conflict, including on a rotated junction",()=>{
  for(const id of [turnJunction,"junction-tee-signal-4","junction-cross-signal-2"]){
    const junction=piece(id,37),spec=roadProfile(id);
    const p=streetProgram(junction,spec),faces=walkFaces(junction);
    const heads=profileSignals(junction).filter(o=>o.piece==="downtown-signal-head");
    assert.equal(faces.length,spec.arms.length*2);
    assert.equal(heads.filter(h=>h.repeater).length,id===turnJunction?4:spec.lanes===4?2:0);
    for(const h of heads.filter(h=>h.repeater)){
      assert.ok(heads.some(other=>!other.repeater && other.signalGroup===h.signalGroup &&
        Math.cos((other.yaw-h.yaw)*Math.PI/180)>.999));
    }
    const vehicles=p.dedicated?80:56;
    assert.equal(profileWalk(p,vehicles),"walk");
    assert.equal(profileWalk(p,vehicles+7),p.clearance);
    assert.equal(profileWalk(p,vehicles+7+p.clearance),"wait");
    for(let t=0;t<250;t+=.125){
      const open=heads.filter(h=>movementIndication(h.signalGroup,t,p,h.movement)!=="red");
      if(profileWalk(p,t)!=="wait")assert.equal(open.length,0);
      assert.ok(new Set(open.map(h=>h.signalGroup)).size<=1);
      if(open.some(h=>h.movement==="left"))assert.ok(open.every(h=>h.movement==="left"));
    }
    if(p.dedicated){
      for(const group of [0,1]){
        const phases=t=>["left","through","right"].map(m=>movementIndication(group,t,p,m));
        assert.deepEqual(phases(28*group),["red","green","green"]);
        assert.deepEqual(phases(56+12*group),["green","red","red"]);
        assert.deepEqual(phases(63+12*group),["amber","red","red"]);
      }
    }
  }
});

test("both ends face across each regional crosswalk and angled repeaters follow the real adjacent arm",()=>{
  const faces=objects.flatMap(walkFaces);
  assert.equal(faces.length,28);
  for(let i=0;i<faces.length;i+=2){
    const [a,b]=faces.slice(i,i+2),x=b.position[0]-a.position[0],z=b.position[2]-a.position[2];
    assert.equal(a.id,b.id);
    near(Math.sin(a.yaw)*x+Math.cos(a.yaw)*z,Math.hypot(x,z));
    near(Math.cos(a.yaw-b.yaw),-1);
  }
  const heads=regionalRepeaters(objects);
  assert.equal(heads.length,12);
  for(const h of heads){
    const main=objects.find(o=>o.id===h.adjacentId);
    near(Math.cos((main.yaw-h.yaw)*Math.PI/180),1);
    const a=regionalHead(h.adjacentId),b=regionalHead(h.id.replace("-post-","-head-"));
    assert.equal(a.key,b.key);assert.notEqual(a.group,b.group);
    assert.deepEqual(regionalRepeaters(objects.filter(o=>o.id===h.id),objects),[h]);
  }
});

test("WALK needs a fresh, matching all-red packet and never appears during ordinary clearance",()=>{
  const head=regionalHead("bin-horton-signal-head-1"), map={map_id:doc.map_id,combat_world_id:5,map_revision:"A"};
  const base={world_id:5,map_revision:"A",junctions:{horton:["red","red"],park:["red","green"],east:["green","red"],barrio:["red","red","red"]}};
  const read=horton=>readRegionalSignals({...base,pedestrians:{horton,park:"wait",east:"wait",barrio:"wait"}},5,map,100);
  assert.equal(regionalWalk(head,readRegionalSignals(base,5,map,100),101,true),"wait");
  for(const indication of ["walk",12,7,1,"wait"]){
    const state=read(indication);
    assert.equal(regionalWalk(head,state,101,true),indication);
    assert.equal(regionalWalk(head,state,3600,true),"wait");
    assert.equal(regionalIndication(head,state,101,true),"red");
  }
  for(const invalid of [0,-1,13,3.5,"go",null])assert.equal(read(invalid),null);
  base.junctions.horton[0]="amber";assert.equal(read("walk"),null);
  for(let ms=0;ms<160000;ms+=250)if(regionalWalk(head,null,ms,false)!=="wait")
    assert.equal(regionalIndication(head,null,ms,false),"red");
});

test("pedestrian housing requests only its own authenticated Draco view",async()=>{
  await assert.rejects(pedestrianBuffer(async(_,opts)=>{
    assert.equal(opts.headers.Range,"bytes=4446876-4455883");
    return new Response(new Uint8Array(9008),{status:206,headers:{"Content-Range":"bytes 4446876-4455883/90585184"}});
  }),/revision/);
});
