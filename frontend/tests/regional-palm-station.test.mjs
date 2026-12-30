import assert from "node:assert/strict";
import test from "node:test";
import crossing from "../../avenlab-server/src/world/palmCrossing.json" with {type:"json"};
import plan from "../../avenlab-server/src/world/palmStation.json" with {type:"json"};
import { atGradeCrossings } from "../src/worldBuilder/generation/railCrossings.ts";
import { buildPalmStation, palmStationSite } from "../src/worldBuilder/roads/palmStation.ts";
import { samplePalm, avenueGrade } from "../src/world/palmAvenue.ts";
import { palmStation } from "../src/world/palmStation.ts";
import { elevation } from "../src/world/palmNorthGarden.ts";
import { onPalmStation, stationEarth, supersededStation } from "../src/world/palmStationSurface.ts";
import { roadSigns } from "../src/world/roadSigns.ts";

test("Splitting a street at a track or sampling every metre preserves one pair of gates",()=>{
  const rail=[[0,2,-30],[0,2,0],[0,2,30]];
  const detect=(points,options={})=>atGradeCrossings(rail,[{id:"road",width:24,points,...options}],2.3);
  const dense=Array.from({length:65},(_,i)=>[i-32,2,0]);
  const expected=detect([dense[0],dense.at(-1)]);
  assert.equal(expected.length,1);
  assert.deepEqual(detect(dense),expected);
  assert.deepEqual(detect([dense[0],dense[32],dense[32],dense.at(-1)]),expected);
  assert.deepEqual(detect(dense.slice(0,37)),[]);
  assert.deepEqual(detect([[1,2,0],[40,2,0]]),[]);
  assert.deepEqual(detect([[-50,2,0],[1,2,0],[6,2,6],[50,2,6]]),[]);
  for(const k of ["tunnel","elevated","freeway"]) assert.deepEqual(detect(dense,{[k]:true}),[]);
  assert.deepEqual(detect(dense.map(([x,,z])=>[x,8,z])),[]);
});

const {junctions,rail,deck,walks,lanes}=plan;
test("Hollister, tracks, Harris and station access retain separate openings on a repeat build",()=>{
  assert.deepEqual(buildPalmStation(crossing),plan);
  for(const j of junctions) {
    assert.equal(j.id,"junction-cross-signal-4-cycle");
    assert.equal(j.arms.filter(a=>a.rule==="signal").length,4);
    for(const dir of [-1,1]) for(let d=0;d<80;d+=.5) {
      const x=j.x+dir*2.6,z=rail.z+dir*d;
      assert.ok(onPalmStation(x,z) && Number.isFinite(elevation(deck,x,z)));
    }
  }
  assert.deepEqual(junctions.map(j=>j.westWalk),[true,false]);
  assert.equal(plan.beds.length,2);
  for(const bed of plan.beds) for(const [x] of bed) assert.ok(Math.abs(x-rail.x)>rail.spacing/2+2);
  const invalid=structuredClone(palmStationSite);
  invalid.streets[0].x=rail.x-14;
  assert.throws(()=>buildPalmStation(crossing,invalid),/clearance/);
  const next=structuredClone(palmStationSite);
  next.streets[1].x+=8;
  const moved=buildPalmStation(crossing,next);
  assert.ok(!Number.isFinite(elevation(moved.deck,junctions[1].x,rail.z-40)));
  assert.equal(elevation(moved.deck,junctions[1].x+8,rail.z-18),rail.y);
});

test("All four through lanes cross both rails without a step and the I-5 edge retains its crown",()=>{
  const [start,,,north,south]=crossing.stations.at(-1);
  for(let v=north;v<=south;v+=.5) assert.ok(Math.abs(elevation(deck,start,v)-avenueGrade(start,v))<.0002);
  for(const side of [-1,1]) for(const lane of [0,1]) for(const tire of [-.82,.82]) {
    let last;
    for(let x=start;x<=lanes.at(-1)[0];x+=.5) {
      const [,,c,,l,r,w,e]=samplePalm(lanes,x);
      const inner=side>0?r:l,outer=side>0?e:w;
      const z=c+side*(inner+(outer-inner)*(.25+lane*.5))+tire;
      const h=elevation(deck,x,z);
      assert.ok(Number.isFinite(h) && (last===undefined || Math.abs(last-h)<.035),String([x,z,h,last]));
      if(Math.abs(x-rail.x)<10) assert.ok(Math.abs(h-rail.y)<.0002);
      assert.ok(stationEarth(x,35,z)<h-.25);
      last=h;
    }
  }
  assert.ok(!onPalmStation(rail.x,rail.z-60));
  assert.ok(supersededStation(rail.x,rail.z) && !supersededStation(7350,rail.z-55));
  assert.equal(stationEarth(7220,35,rail.z),35);
});

test("The entire station ramp meets a flush walk and all collision faces survive f32 paging",()=>{
  const [w,e,top,bottom,y]=rail.platform;
  for(const x of [w+.1,e-.1]) {
    for(let z=top;z<=rail.z-12;z+=.25) {
      const h=elevation(walks,x,z);
      assert.ok(Number.isFinite(h) && h>=rail.y-.001 && h<=y+.001);
      if(z<bottom) assert.ok(Math.abs(h-y)<.001);
      if(z>rail.z-14) assert.ok(Math.abs(h-rail.y)<.001);
    }
  }
  for(const faces of [walks,deck,plan.soil]) for(const tri of faces) {
    const [a,b,c]=tri.map(p=>p.map(Math.fround));
    const [u,v,w]=b.map((x,i)=>x-a[i]),[r,s,t]=c.map((x,i)=>x-a[i]);
    const up=w*r-u*t;
    assert.ok(up>.00001);
    assert.ok(Math.hypot(v*t-w*s,u*s-v*r)<.081*up);
  }
});

test("The station streams the native road triangles and names both signals and the platform",t=>{
  const layers=palmStation();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  const sites=roadSigns(layers);
  for(const text of ["PALM AVE STATION","STATION ACCESS","HARRIS AVE","HOLLISTER ST"])
    assert.ok(sites.some(s=>s.text===text),text);
  const road=layers.find(l=>l.layer===2).geometry.attributes.position.array;
  assert.deepEqual(road,new Float32Array(deck.flat(2)));
  for(const {geometry} of layers) assert.ok(geometry.attributes.position.array.every(Number.isFinite));
});
