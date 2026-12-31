import test from "node:test";
import assert from "node:assert/strict";
import station from "../../avenlab-server/src/world/palmStation.json" with {type:"json"};
import {buildOuterRoad} from "../src/worldBuilder/roads/outerRoad.ts";
import {elevation} from "../src/world/palmNorthGarden.ts";

const lip=15475.615-14;
const road=[],walks=[],white=[],yellow=[];
const {outerRoadNorth:guide,outerLamps}=buildOuterRoad((layer,a,b,c,d)=>{
  if(layer===2)road.push([a,b,c],[a,c,d]);
  if(layer===3)white.push([a,b,c],[a,c,d]);
  if(layer===4)yellow.push([a,b,c],[a,c,d]);
},walks,lip);

test("Outer Road shares the exact Hollister crown, sidewalks and approach at Palm Station",()=>{
  const {x,half,south}=station.junctions[0],z=station.rail.z+south;
  const near=(a,b)=>assert.ok(Math.abs(a-b)<.001,"seam heights "+[a,b]);
  for(const dx of [-half,-3,0,3,half]){
    near(elevation(road,x+dx,z),elevation(station.deck,x+dx,z));
    assert.equal(elevation(road,x+dx,z-.01),-Infinity);
  }
  const ends=new Map(),panels=[];
  for(const [a,b,c,d] of walks){
    panels.push([a,b,d],[a,d,c]);
    for(const [u,v] of [[a,c],[b,d]]){
      const key=[...u,...v].join();
      ends.set(key,(ends.get(key)??0)+1);
    }
  }
  for(const side of [-1,1])for(const d of [0,1,2.15]){
    const u=x+side*(half+d);
    near(elevation(panels,u,z),elevation(station.walks,u,z));
  }
  // Only the two Hollister ends and the two rounded Coronado corners are open.
  const open=[...ends].filter(([,count])=>count!==2).map(([key])=>key.split(",").map(Number));
  assert.deepEqual(open.map(([u,,v])=>[u,v]).sort(),[[Number((x-half).toFixed(4)),z],[Number((x+half).toFixed(4)),z],[7698,lip],[7725,lip]].sort());
  assert.ok(outerLamps.length>=16);
  for(const [u,h,v] of outerLamps){
    near(elevation(panels,u,v),h+.12);
    assert.equal(elevation(road,u,v),-Infinity);
  }
});

test("Outer Road flares to right-only and shared left/through at Coronado and keeps the receiver open",()=>{
  const right=7706.125,shared=7709.775,receiver=7713.425;
  assert.deepEqual(guide[0],[receiver,10.75,lip]);
  for(const x of [7711.6-.14,7711.6+.14])assert.ok(elevation(yellow,x,lip-10)>10.75);
  const paint=(x,z)=>elevation(white,x,z)>10.75;
  assert.ok(paint((right+shared)/2,lip-11));
  for(const x of [right,shared])assert.ok(paint(x,lip-5.35));
  assert.ok(!paint(receiver,lip-5.35));
  // Southbound drivers turn right toward lower x, left toward higher x.
  assert.ok(paint(right-1,lip-9.08) && !paint(right,lip-8.1));
  assert.ok(paint(shared+1,lip-9.08) && paint(shared,lip-8.1));
  // No extra lane divider continues onto the two-way frontage street.
  for(const face of white)for(const [x,,z] of face)
    assert.ok(Math.hypot(x-7711.6,z-lip)<45);
});

test("Both directions clear the Outer Road bends and the seam to the existing Palm approach",()=>{
  const deck=[...road,...station.deck];
  let length=0;
  assert.equal(guide[0][2],lip);
  assert.ok(guide.at(-1)[2]<station.rail.z+28);
  for(let i=1;i<guide.length;i++){
    const [x,y,z]=guide[i-1],[u,h,v]=guide[i];
    const step=Math.hypot(u-x,v-z),dx=(u-x)/step,dz=(v-z)/step;
    assert.ok(step>0 && Math.abs(h-y)/step<.04);
    length+=step;
    // The two lanes sit on opposite sides of the crown. Probe a wheel
    // on each side, with the same forward direction for both sets.
    for(let s=0;s<step;s+=.8)for(const centre of [0,-3.65])for(const wheel of [-.95,.95]){
      const offset=centre+wheel;
      const surface=elevation(deck,x+dx*s-dz*offset,z+dz*s+dx*offset);
      assert.ok(Math.abs(surface-(y+(h-y)*s/step))<.1,"wheel leaves the street at station "+length);
    }
  }
  assert.ok(length>950 && length<980);
});
