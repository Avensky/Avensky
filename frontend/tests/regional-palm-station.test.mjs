import assert from "node:assert/strict";
import test from "node:test";
import crossing from "../../avenlab-server/src/world/palmCrossing.json" with {type:"json"};
import plan from "../../avenlab-server/src/world/palmStation.json" with {type:"json"};
import { atGradeCrossings } from "../src/worldBuilder/generation/railCrossings.ts";
import { buildPalmStation, palmStationSite } from "../src/worldBuilder/roads/palmStation.ts";
import { samplePalm, avenueGrade, avenuePaint } from "../src/world/palmAvenue.ts";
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

test("Palm carries a painted merge lane from I-5 to Hollister and keeps the bridge divider",t=>{
  const bridge=avenuePaint(), station=palmStation();
  t.after(()=>[...bridge,...station].forEach(l=>l.geometry.dispose()));
  const seam=crossing.stations.at(-1)[0];
  function faces(layers,layer) {
    const a=layers.find(l=>l.layer===layer).geometry.attributes.position;
    return Array.from({length:a.count/3},(_,k)=>[0,1,2].map(d=>{
      const i=k*3+d;
      return [a.getX(i),a.getY(i),a.getZ(i)];
    }));
  }
  const divider=faces(bridge,7), yellow=[faces(bridge,4),faces(station,4)];
  assert.ok(elevation(divider,7120,14659)>avenueGrade(7120,14659)+.09);
  for(let x=7182.5;x<junctions[0].x-12.5;x++) {
    const [,,c]=x<seam?samplePalm(crossing.stations,x):samplePalm(lanes,x);
    const road=x<seam?divider:walks;
    for(const offset of [-1.7,-.8,0,.8,1.7])
      assert.equal(elevation(road,x,c+offset),-Infinity,"unexpected central curb at "+x);
    if(x<7197 || x>7336) continue;
    for(const d of [-1,1]) {
      const stripe=v=>Number.isFinite(elevation(yellow[Number(x>=seam)],x,c+v*d));
      assert.ok(stripe(2.2));
      assert.equal(stripe(1.91),Math.floor(x)%12<4,"inner stripe phase at "+x);
    }
  }
});

test("The westbound Hollister pocket opens before the first gate and stays open over the tracks",()=>{
  const [west,east]=plan.beds;
  const {x,z,offset}=rail;
  const turn=z-samplePalm(lanes,x)[4];
  for(const [i,bed] of plan.beds.entries()) {
    const d=i?1:-1,j=junctions[i],tip=i?bed.at(-1):bed[0];
    assert.ok((j.x-tip[0])*d>j.half+5.5);
    const [,,n,,s]=samplePalm(bed,x+d*offset);
    assert.ok(Math.abs(n-turn-3.15)<.01 && Math.abs(s-n-1)<.01);
    assert.ok(bed.every(([,,l,,r])=>r<=z+2 && l>=z-2));
    assert.ok(bed.slice(1).every((row,k)=>row[0]>bed[k][0]));
  }
  // The opposite turn into station access still has its own pocket.
  assert.ok(z+2.2-samplePalm(east,east.at(-1)[0]-2)[4]>3.4);
  assert.ok(samplePalm(east,x+18)[2]-turn<2);
  assert.ok(samplePalm(east,x+offset+3)[2]-turn>3.14);
  assert.ok(west.at(-1)[0]-west[0][0]<10.1);
  for(const [u,,n,,s] of west) {
    assert.ok(n-turn>=3.099 && n-turn<=3.451,"short island at "+u);
    assert.ok(s-n<=1.001);
  }
  const stop=junctions[0].x+junctions[0].half+5.5;
  // A 3 m clear strip from the rail stop bar to the signal, including
  // the left-turn arrow, must remain flush and outside raised geometry.
  for(let u=stop;u<=x+offset+2;u+=.15) for(const v of [turn+.05,turn+1.55,turn+3.05]) {
    assert.equal(elevation(walks,u,v),-Infinity);
    assert.ok(Math.abs(elevation(deck,u,v)-rail.y)<.001);
  }
});

test("The westbound stop stripe reaches the pocket and crossing paint clears every rail head",t=>{
  const layers=palmStation();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  const {x,z,offset,spacing}=rail;
  function paint(id) {
    const p=layers.find(l=>l.layer===id).geometry.attributes.position;
    const faces=[];
    for(let i=0;i<p.count;i+=3) if(Math.abs(p.getX(i)-x)<15 && p.getY(i)<rail.y+.06)
      faces.push([0,1,2].map(k=>[p.getX(i+k),p.getY(i+k),p.getZ(i+k)]));
    return (u,v)=>Number.isFinite(elevation(faces,u,v));
  }
  const white=paint(3),yellow=paint(4);
  for(const d of [-1,1]) {
    const bar=x-d*(offset+2);
    const [,,n,,s]=samplePalm(plan.beds[d<0?1:0],bar);
    const edge=d<0?n:s;
    assert.ok(white(bar,edge+d*.2) && white(bar,z+d*9));
    assert.ok(!white(bar,edge-d*.25));
    const track=x+d*spacing/2;
    for(const p of [-1,1]) {
      const head=track+p*(1.435+.07)/2;
      assert.ok(!white(head,z-2.2) && !yellow(head,z+.95) && !yellow(head,z+1.95));
    }
    assert.ok(white(track,z-2.2) && yellow(track,z+.95) && yellow(track,z+1.95));
  }
  assert.ok(white(x+11,z-2.2) && !yellow(x+11,z-2.2));
});

test("The panel approaches clear the rail bed at both sidewalks",()=>{
  for(const v of [rail.z-14.15,rail.z+14.15]) {
    for(let x=rail.x-4;x<=rail.x+4;x+=.25) {
      assert.ok(Math.abs(elevation(walks,x,v)-rail.y)<.001);
      assert.ok(elevation(plan.soil,x,v)<rail.y-.035);
    }
  }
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
