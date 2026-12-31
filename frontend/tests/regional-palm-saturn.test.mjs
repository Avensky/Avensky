import test from "node:test";
import assert from "node:assert/strict";
import streets from "../../avenlab-server/src/world/palmStreets.json" with {type:"json"};
import west from "../../avenlab-server/src/world/palmWest.json" with {type:"json"};
import { saturnLanes, saturnQueue, saturnSouth, saturnStop, saturnThroat } from "../src/worldBuilder/roads/saturnApproach.ts";
import { buildPalmGrid } from "../src/worldBuilder/roads/palmGrid.ts";
import { streetEdgeProfile } from "../src/worldBuilder/roads/sideStreetFit.ts";
import { palmTurns } from "../src/worldBuilder/roads/palmTurns.ts";
import { saturnArm } from "../src/world/palmSaturnPaint.ts";
import { elevation } from "../src/world/palmNorthGarden.ts";

const origin=west.junctions.find(j=>j.name==="Saturn").x;
const approaches=[saturnQueue,saturnSouth];

test("Both Palm stop lines fit four approaching lanes and two receiving lanes, tapering to two each way",()=>{
  const {segments}=buildPalmGrid();
  for(const q of approaches) {
    const road=streets.roads.find(r=>r.queue?.dir===q.dir);
    const segment=segments.find(s=>s.queue?.dir===q.dir);
    assert.deepEqual(road.queue,q);
    assert.deepEqual(segment.queue,q);
    assert.deepEqual(segment.lanes,{forward:2,backward:2,center:false});
    assert.deepEqual([q.forward,q.backward],q.dir===1?[4,2]:[2,4]);
    const {rows}=road;
    const fit=[-1,1].map(d=>streetEdgeProfile(road,false,d));
    const arm=rows.filter(([s])=>(s-q.limit)*q.dir>=0);
    assert.ok(arm.some(([s])=>s===q.start));
    assert.ok(arm.some(([s])=>s===q.full));
    assert.equal(arm.find(([s])=>s===q.lip)[3],saturnThroat(q.lip,q));
    for(const row of arm) {
      const [s,,,half]=row;
      for(const edge of fit)assert.equal(edge(row).separate,false);
      const {lines}=saturnLanes(s,half,q);
      const widths=[0,1,2,3,5,6].map(i=>lines[i+1]-lines[i]);
      assert.ok(widths.every(w=>w>=0));
      if((s-q.start)*q.dir<=0)assert.equal(widths.filter(w=>w>0).length,4);
      if((s-q.full)*q.dir>=0)assert.ok(widths.every(w=>w>3));
    }
    const centers=saturnStop(q);
    for(let i=1;i<centers.length;i++)assert.ok(q.dir*(centers[i]-centers[i-1])>2.85);
  }
  assert.deepEqual(segments.find(s=>s.id==="saturn-donax-coronado").lanes,{forward:1,backward:1,center:true});
});

test("Saturn bars stop only the incoming lanes and each movement has a painted arrow clear of the crosswalk",()=>{
  for(const q of approaches) {
    const quads=[],triangles=[],shapes=[];
    const record=target=>(layer,...pts)=>{
      shapes.push(...pts);
      if(layer===3)target.push(pts);
    };
    saturnArm({quad:record(quads),tri:record(triangles)},west.deck,origin,-q.dir);
    for(const [x,y,z] of shapes) {
      assert.ok(Number.isFinite(y) && y>elevation(west.deck,x,z));
      assert.ok((q.curb-z)*q.dir>5);
    }
    const bars=quads.filter(p=>Math.abs(p[0][0]-p[3][0])>10);
    assert.equal(bars.length,1);
    const [a,,b]=bars[0];
    const offsets=saturnStop(q);
    assert.deepEqual(offsets.map(d=>q.dir*(origin+d-a[0])>0 && q.dir*(b[0]-origin-d)>0),
      [true,true,true,true,false,false]);
    assert.equal(triangles.length,4);
    const z=q.stop-8*q.dir,{centers}=saturnLanes(z,saturnThroat(z,q),q);
    const tips=triangles.map((p,i)=>q.dir*(p[0][0]-origin)-centers[i]);
    assert.ok(tips[0]<-1 && Math.abs(tips[1])<.15 && tips[2]>1 && tips[3]>1);
  }
});

test("Saturn's three double left turns have distinct approaches, bends and receiving lanes",()=>{
  const turns=palmTurns().filter(t=>t.name==="Saturn");
  for(const [from,to] of [["north","east"],["south","west"],["east","south"]]) {
    const [a,b]=turns.filter(t=>t.from===from && t.to===to);
    assert.equal(a.lane,1);
    assert.equal(b.lane,2);
    for(const [x,,z] of a.route)for(const [u,,v] of b.route)
      assert.ok(Math.hypot(x-u,z-v)>2.7,from+" to "+to);
  }
});
