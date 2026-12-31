import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {liveCircuit,liveDrivingMap} from "../src/navigation/lanes/liveDrivingMap.ts";
import {viaductLapTimer} from "../src/navigation/lanes/viaductLap.ts";
import {pilotCourse} from "../src/navigation/lanes/lanePilot.ts";
import {viaductPaint} from "../src/worldBuilder/scene/threeCityViaductPaint.ts";

const world=JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json",import.meta.url)));
const map=liveDrivingMap(world,""), track=liveCircuit(map)?.track;
assert.ok(track?.timing);
const timing=track.timing;
function sampled(station) {
  const s=(station%timing.length+timing.length)%timing.length;
  const i=timing.stations.findIndex(d=>d>s),a=timing.frames[i-1].point,b=timing.frames[i].point;
  const t=(s-timing.stations[i-1])/(timing.stations[i]-timing.stations[i-1]);
  return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t+.9,z:a.z+(b.z-a.z)*t};
}

test("the saved municipal ring binds a directed circuit and times successive four-lane viaduct laps",()=>{
  assert.equal(track.name,"Municipal Viaduct Circuit");
  assert.equal(timing.gates.length,8);
  const roads=track.lanes.map(i=>map.lanes[i].road);
  assert.deepEqual(roads.filter((r,i)=>r!==roads[i-1]),[0,1,2,3,4,5,6,7,0].map(i=>"inner-viaduct-ring-"+i));
  const pilot=pilotCourse(track,true);
  assert.ok(pilot.length>4100 && pilot.length<4250 && pilot.pace.target(250)>20);
  const run=viaductLapTimer(timing);
  let tick=0,reading;
  const next=[];
  // Drive on the bound GPS line, including its actual bank and lane offset.
  for(let s=-12;s<2*pilot.length+12;s+=4) {
    const p=pilot.sample((s+2*pilot.length)%pilot.length);
    reading=run({...p,y:p.y+.9},tick+=8);
    if(reading.next!==null && next.at(-1)!==reading.next)next.push(reading.next);
  }
  assert.equal(reading.laps,2);
  assert.ok(reading.last>135 && reading.last<145 && Math.abs(reading.best-reading.last)<.15);
  assert.deepEqual(next.slice(0,9),[1,2,3,4,5,6,7,0,1]);
  // Every start/checkpoint strip is painted inside the matching two racing lanes.
  for(const [i,g] of timing.gates.entries()) {
    const piece=world.authored_layout.objects.find(o=>o.id==="inner-viaduct-ring-"+i);
    const white=viaductPaint([piece]).white;
    assert.ok(white.some((x,k)=>k%3===0 && Math.hypot(x-g.point.x,white[k+2]-g.point.z)<2.1));
  }
});

test("wrong-way driving, the Downtown chord and travel below the viaduct cannot finish a lap",()=>{
  const wrong=viaductLapTimer(timing);
  let reading,tick=0;
  for(let s=12;s>-timing.length-12;s-=5)reading=wrong(sampled(s),tick+=10);
  assert.equal(reading.laps,0);
  assert.equal(reading.next,null);

  const cut=viaductLapTimer(timing);tick=0;
  const west=timing.frames.findIndex(f=>Math.abs(f.point.z)<.01 && f.point.x<0);
  const east=timing.frames.findIndex(f=>Math.abs(f.point.z)<.01 && f.point.x>0);
  for(let s=-10;s<timing.stations[west];s+=4)reading=cut(sampled(s),tick+=8);
  assert.ok(reading.next>=3);
  for(let x=-680;x<645;x+=4)reading=cut({x,y:39,z:2},tick+=8);
  assert.equal(reading.next,null);
  for(let s=timing.stations[east];s<timing.length+15;s+=4)reading=cut(sampled(s),tick+=8);
  assert.equal(reading.laps,0);

  const lower=viaductLapTimer(timing);tick=0;
  for(let s=-8;s<timing.length+15;s+=5)reading=lower({...sampled(s),y:.9},tick+=10);
  assert.equal(reading.laps,0);
  assert.equal(reading.next,null);
});

test("a destroyed, missing or disconnected ring sector withdraws the lap while chord closures leave it open",()=>{
  assert.equal(liveCircuit(liveDrivingMap(world,"inner-viaduct-ring-4")).track,null);
  assert.ok(liveCircuit(liveDrivingMap(world,"inner-viaduct-chord-1")).track?.timing);
  for(const remove of [true,false]) {
    const objects=world.authored_layout.objects.flatMap(o=>o.id!=="inner-viaduct-ring-3"?[o]:remove?[]:
      [{...o,position:[o.position[0]+25,o.position[1],o.position[2]]}]);
    const modified={...world,authored_layout:{...world.authored_layout,objects}};
    assert.equal(liveCircuit(liveDrivingMap(modified,"")).track,null);
  }
});
