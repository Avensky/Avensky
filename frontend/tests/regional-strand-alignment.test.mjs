import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, Float32BufferAttribute } from "three";
import trace from "../src/worldBuilder/roads/strandTrace.json" with {type:"json"};
import rainbow from "../../avenlab-server/src/world/palmRainbow.json" with {type:"json"};
import { buildBaySector } from "../src/worldBuilder/roads/baySector.ts";
import { bayStreetFurniture } from "../src/world/bayStreetFurniture.ts";
import { finishPavement, onStrand } from "../src/world/regionalPavement.ts";
import { prepareRoad } from "../src/world/regionalRoadPreparation.ts";
import { palmRainbow } from "../src/world/palmRainbow.ts";
import { strandTaper } from "../src/world/strandAlignment.ts";

// The guide runs south at dx/dz = slope. Offset is measured perpendicular
// to the installed deck, positive toward the bay on either sampling axis.
function ribbon(x,z,slope,w=17.4,y=2,layer=2,span=80) {
  const d=w*Math.hypot(1,slope)/2, geometry=new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute([
    x-span*slope-d,y,z-span, x+span*slope-d,y,z+span,
    x+span*slope+d,y,z+span, x-span*slope+d,y,z-span,
  ],3));
  geometry.setIndex([0,1,2,0,2,3]);
  return {geometry,layer};
}
const ground=(x,z,y=2)=>ribbon(x,z,0,360,y,1,170);
const pos=(layers,layer)=>layers.find(l=>l.layer===layer)?.geometry.getAttribute("position");
const path=(x,z,...layers)=>pos(bayStreetFurniture(x,z,[layers],true),18);
const offset=(x,z,slope,p,i)=>(p.getX(i)-x-(p.getZ(i)-z)*slope)/Math.hypot(1,slope);

test("The full registered trace selects candidates including both approaches, away from parallel streets",()=>{
  for (const [x,z] of trace) assert.ok(onStrand(x,z));
  assert.equal(onStrand(-945,4020),false);
  assert.equal(onStrand(4000,14645),false);
  assert.equal(onStrand(-945+110,4284),false);
  const x=-835,z=4284,road=ribbon(x,z,1.2);
  assert.equal(path(x,z,ground(x,z),road),undefined);
  assert.equal(pos(finishPavement([road],true),4),undefined);
});

for(const [name,x,z,slope,w] of [
  ["Orange approach",-945,4284,1.2,17.4],
  ["45 degree bend",-388,4812,1,19],
  ["Palm approach",4050,14504,1.2,17.4],
  ["north-south cut",1583,8000,.42,19],
]) test(name+" follows the measured grade with one bay-side path and a single lane pattern",()=>{
  const road=ribbon(x,z,slope,w),layers=finishPavement([road],true);
  const yellow=pos(layers,4);
  assert.ok(yellow?.count>120);
  for(let i=0;i<yellow.count;i++) {
    const d=Math.abs(offset(x,z,slope,yellow,i));
    assert.ok(Math.abs(d-.5)<.079,"median moved off the shared centre");
  }
  const out=bayStreetFurniture(x,z,[[ground(x,z),road]],true);
  const p=pos(out,18),edge=pos(out,17);
  assert.ok(p?.count>120 && edge?.count>120);
  const strips=new Set(),centers=new Set();
  for(const attr of [p,edge]) for(let i=0;i<attr.count;i+=6) {
    const d=offset(x,z,slope,attr,i);
    assert.ok(d>11.09 && d<14.11);
    const key=[attr.getX(i),attr.getZ(i)].join();
    assert.ok(!strips.has(key),"duplicate bay path segment");
    strips.add(key);
    if(Math.abs(d-12.54)<.01) centers.add(attr===edge?"white":"green");
    const dx=attr.getX(i+1)-attr.getX(i),dz=attr.getZ(i+1)-attr.getZ(i);
    assert.ok(dz*(attr.getX(i+2)-attr.getX(i))>dx*(attr.getZ(i+2)-attr.getZ(i)),"downward face");
  }
  assert.equal(centers.size,2,"dashes and gaps survive negative X rows");
});

test("A dry road cannot extend the trail across water, another trail or protected Cays approaches",()=>{
  const x=-945,z=4284,slope=1.2,road=ribbon(x,z,slope);
  assert.equal(path(x,z,road),undefined);
  for(const y of [-2,.12,9]) assert.equal(path(x,z,road,ground(x,z,y)),undefined);
  const other=ribbon(x+13*Math.hypot(1,slope),z,slope,3,2,2,125);
  assert.equal(path(x,z,road,ground(x,z),other),undefined);
  const split=path(x,z,road,ribbon(x,z-78,0,380,2,1,70),ribbon(x,z+78,0,380,2,1,70));
  assert.ok(split?.count>0);
  for(let i=0;i<split.count;i++)assert.ok(Math.abs(split.getZ(i)-z)>=8);
  const cays=ribbon(2287,10108,.39);
  assert.equal(path(2287,10108,cays,ground(2287,10108)),undefined);
  assert.equal(pos(finishPavement([cays],true),4),undefined);
});

test("The streamed paved branch owns the bike path south of its landing and joins only on dry ground",()=>{
  const x=3769,z=13700,road=ribbon(x,z,.08,17.4,1.76,2,125),branch=palmRainbow();
  const dry=ground(x,z,1.76);
  const edge=pos(bayStreetFurniture(x,z,[[dry,road],branch],true),17);
  assert.ok(edge?.count>0);
  const end=rainbow.lanes.at(-1);
  for(const [sx,,sz] of end) {
    let gap=Infinity;
    for(let i=0;i<edge.count;i++) {
      gap=Math.min(gap,Math.hypot(edge.getX(i)-sx,edge.getZ(i)-sz));
      assert.ok(edge.getZ(i)<=end[0][2]+.001);
    }
    assert.ok(gap<.001,"path edge did not reach the installed tip");
  }
  assert.equal(pos(bayStreetFurniture(x,z,[[ground(x,z,-1),road],branch],true),18),undefined);
  const bare=path(x,z,dry,road);
  assert.ok(bare.array.some((v,i)=>i%3===2 && v>z+50),"evicted branch left an invisible mask");
});

test("The narrowing cycle buffer fits the shoulder before the bus bypass",()=>{
  const p=pos(palmRainbow(),3);
  for(const x of [4164,4116,4050,4000,3982,3938]) {
    const r=rainbow.edge.find(a=>a[0]===x),samples=[];
    for(let i=0;i<p.count;i++) {
      const dx=p.getX(i)-r[0],dz=p.getZ(i)-r[2];
      if(Math.abs(dx*r[4]-dz*r[3])<.002 && Math.abs(p.getY(i)-r[1])<.3) samples.push(dx*r[3]+dz*r[4]);
    }
    if(x<3982) {
      assert.ok(samples.some(d=>d>r[5]+4),"missing raised bypass");
      continue;
    }
    const buffer=-3.65+1.85*strandTaper(x);
    // The same layer now owns the vehicle lanes in this cross-section.
    // The two edges of the bike buffer must still be in the original place.
    for(const sign of [-1,1])
      assert.ok(samples.some(d=>Math.abs(d-buffer+sign*.06)<.004));
    assert.ok(Math.max(...samples)<0,"paint crossed the outer curb");
  }
});

test("Road preparation relinquishes just the bike-side edge with the Rainbow installation",()=>{
  const x=4050,z=14504,slope=1.2;
  const {surface}=buildBaySector([{id:"strand",profile:"strand",source:"bend",structure:"road",
    guide:[[x-72,2,z-60],[x,2,z],[x+72,2,z+60]]}],
    {positions:[3900,2,14300,3900,2,14700,4200,2,14700,4200,2,14300],indices:[0,1,2,0,2,3]});
  for(const rainbow of [true,false]) {
    const layers=prepareRoad({id:1,surface:surface.slice(0),coastal:true,rainbow});
    const p=pos(layers,3), offsets=[];
    for(let i=0;i<p.count;i++)if(Math.abs(p.getX(i)-x)<8)offsets.push(offset(x,z,slope,p,i));
    assert.ok(offsets.some(d=>d< -6.9));
    assert.equal(offsets.some(d=>d>6.9),!rainbow);
    assert.ok(pos(layers,4)?.count>120);
  }
});
