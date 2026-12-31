import test from "node:test";
import assert from "node:assert/strict";
import streets from "../../avenlab-server/src/world/palmStreets.json" with {type:"json"};
import {palmStreetBlocks,palmStreetWalks} from "../src/world/palmStreets.ts";
import {elevation} from "../src/world/palmNorthGarden.ts";
import {streetBlockKey} from "../src/worldBuilder/roads/streetBlockStream.ts";
import {streetLinks} from "../src/worldBuilder/roads/sideStreetFit.ts";

const [lip,mid,grade,half]=streets.links.find(s=>s.centerLane).rows.at(-1);
const near=(a,b)=>assert.ok(Math.abs(a-b)<.001,"expected "+b+", got "+a);

test("The Hollister west zebra spans both bicycle lanes and all vehicle lanes without skew",t=>{
  const layers=palmStreetBlocks().blocks.get(streetBlockKey(lip,mid)).build(true,true);
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  const faces=id=>layers.filter(l=>l.layer===id).flatMap(({geometry})=>{
    const p=geometry.attributes.position,out=[];
    for(let i=0;i<p.count;i+=3){
      const face=[0,1,2].map(j=>[p.getX(i+j),p.getY(i+j),p.getZ(i+j)]);
      if(face.some(([x,,z])=>x>lip-4.49 && x<=lip+.001 && Math.abs(z-mid)<=half+.001))out.push(face);
    }
    return out;
  });
  const road=faces(2),white=faces(3);
  assert.equal(white.length,38);
  assert.equal(faces(4).length+faces(18).length,0);
  const stations=[...new Set(white.flat().map(p=>p[0]))].sort((a,b)=>a-b);
  assert.equal(stations.length,2);
  near(stations[0],lip-3.5);
  near(stations[1],lip-.5);
  const edges=[...new Set(white.flat().map(p=>p[2]))].sort((a,b)=>a-b);
  assert.equal(edges.length,38);
  edges.forEach((z,i)=>near(z,mid-half+2*half*i/(edges.length-1)));
  for(const [x,y,z] of white.flat())near(y-elevation(road,x,z),.057);
});

test("Both west curb ramps finish before the first bar and remain flush to the junction",()=>{
  for(const trail of [false,true]){
    const {runs}=palmStreetWalks(streetLinks(trail));
    for(const side of [-1,1]){
      const walk=runs.find(r=>r.at(-1)[0]===lip && r.at(-1)[2]===mid+side*half);
      assert.ok(walk);
      const start=walk.findIndex(([x])=>Math.abs(x-(lip-3.5))<.001);
      assert.ok(start>0 && walk[start-1][1]>grade+.12);
      for(const row of walk.slice(start))for(const y of [row[1],row[4]])near(y,grade);
    }
  }
});
