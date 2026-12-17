import test from "node:test";
import assert from "node:assert/strict";
import {emptyLayout,makePieceObject,parseLayout} from "../src/worldBuilder/document/layoutDocument.ts";
import {profileLanePaths,roadProfile,profilePoint} from "../src/worldBuilder/roads/roadProfiles.ts";
import {controlFaces,streetControls,controlledApproach} from "../src/worldBuilder/roads/streetControls.ts";
import {walkFaces,profileSignals} from "../src/worldBuilder/roads/downtownFixtures.ts";
import {scenicJunction,scenicStreet,streetPlanting} from "../src/worldBuilder/roads/scenicBoulevard.ts";
import {buildDrivingMap} from "../src/navigation/lanes/drivingLanes.ts";
import {movementIndication} from "../src/worldBuilder/props/trafficSignal.ts";

const spec=roadProfile(scenicJunction);
const junction=makePieceObject(spec.piece,"junction","Palm & 5th Ave",[12,1,33],27);
const arms=spec.arms.map(([x,z],i)=>makePieceObject(roadProfile(scenicStreet).piece,"street"+i,"Palm",
  profilePoint(junction,spec,[x*96,0,z*96]),27+(x?90:0)));

test("boulevard saves, connects three through lanes and branches into both pockets on every arm",()=>{
  const objects=[junction,...arms];
  parseLayout({...emptyLayout("boulevard"),objects});
  const graph=buildDrivingMap(objects);
  assert.equal(profileLanePaths(junction,spec).length,20);
  assert.equal(spec.sockets.length,4);
  for(const [i,arm] of arms.entries()){
    assert.deepEqual(spec.sockets[i].traffic,{inbound:3,outbound:3});
    const links=graph.lanes.filter(l=>l.road===arm.id).map(l=>l.next.filter(n=>graph.lanes[n].road===junction.id).length);
    assert.equal(links.filter(n=>n>0).length,3);
    assert.equal(links.reduce((a,b)=>a+b,0),5);
  }
  assert.ok(streetPlanting(junction).length>=36);
  assert.equal(streetPlanting({...junction,piece:"junction-cross-signal-6"}).length,0);
});

test("all five lanes at each stop bar agree with the signal heads and leave the cycle lane out",()=>{
  const controls=streetControls(junction),heads=profileSignals(junction).filter(h=>h.movement&&!h.repeater);
  assert.equal(walkFaces(junction).length,8);
  assert.equal(controls.length,4);
  assert.equal(heads.length,20);
  assert.deepEqual(controlFaces(junction).map(h=>h.movement),heads.map(h=>h.movement));
  for(const [j,c] of controls.entries()){
    const [dx,dz]=c.inbound,[x,y,z]=c.stopLine;
    const pos=k=>[x-dx*5-dz*k,y,z-dz*5+dx*k];
    for(const [i,m] of ["left","through","through","through","right"].entries()){
      assert.equal(heads[j*5+4-i].movement,m);
      for(const t of [0,24,28,56,68,80]){
        const result=controlledApproach(controls,pos((i-2)*3.35),c.inbound,t);
        assert.equal(result.indication,movementIndication(c.group,t,c.program,m));
      }
    }
    assert.equal(controlledApproach(controls,pos(10),c.inbound,0),undefined);
  }
});

test("a T keeps a full sidewalk opposite the side street without a phantom fourth mouth",()=>{
  for(const lanes of [2,4,6])for(const rule of ["signal","stop","minor-stop"]){
    const {piece,width,sockets}=roadProfile("junction-tee-"+rule+"-"+lanes);
    assert.equal(sockets.length,3);
    const returnWalk=piece.parts.filter(p=>p.color==="#c5bfaf"&&p.position[2]>0);
    assert.equal(returnWalk.length,1);
    const [walk]=returnWalk;
    assert.equal(walk.solid,true);
    assert.equal(walk.size[0],1);
    const near=(walk.position[2]-walk.size[2]/2)*piece.size[2];
    assert.ok(Math.abs(near-width/2)<.0001);
    assert.ok(Math.abs(walk.position[2]+walk.size[2]/2-.5)<.0001);
  }
});
