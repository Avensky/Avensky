import assert from "node:assert/strict";
import test from "node:test";
import {Group} from "three";
import {californiaApproach,laneCenters} from "../src/worldBuilder/roads/californiaApproach.ts";
import {createPalmStreetlights} from "../src/world/palmStreetlights.ts";
import {palmStreetBlocks} from "../src/world/palmStreets.ts";
import {exit4Blocks} from "../src/world/palmExit4.ts";
import {palmLampSites} from "../src/world/palmAvenue.ts";
import {signalLenses} from "../src/world/palmSignalCycle.ts";
import {roadSigns} from "../src/world/roadSigns.ts";
import {onPalmStreet} from "../src/world/palmWestSurface.ts";
import {exit4KeyAt} from "../src/world/palmExit4Surface.ts";
import {streetBlockSize} from "../src/worldBuilder/roads/streetBlockStream.ts";

// Project the installed stop lines across the junction. Coordinates are
// world Z for avenue heads and world X for the side streets. Green Bay's
// approaches are staggered and only its southern arm has a bike stripe.
const crossings=[
  {name:"HOLLISTER ST",x:7379.97,z:15475.615,
    east:[15475.615,15478.965,15482.315],west:[15468.915,15472.265,15475.615],
    north:[7382.17,7385.57],south:[7376.37,7379.97,7383.57]},
  {name:"NESTOR WAY",x:7253.54,z:15474.17},
  {name:"GREEN BAY ST",x:6977.22,z:15474.94,
    east:[15474.85,15478.20,15481.55],west:[15468.24,15471.59,15474.94],
    north:[6979],south:[6966.545]},
  {name:"SATURN BLVD",x:6569.59,z:15471.48,
    east:[15473.55,15477.31],west:[15465.56,15469.31],south:[6565.92,6569.59]},
];

function corridor(t,full) {
  const blocks=[...palmStreetBlocks(true).blocks.values(),...exit4Blocks().values()];
  const nearby=blocks.filter(page=>crossings.some(({x,z})=>
    x>=page.x-32 && x<=page.x+streetBlockSize+32 && z>=page.z-32 && z<=page.z+streetBlockSize+32));
  const layers=nearby.flatMap(page=>page.build(full,true));
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  const lenses=layers.flatMap(({geometry})=>signalLenses(geometry).map(lens=>{
    const p=geometry.attributes.position;
    const middle=axis=>{
      let lo=Infinity,hi=-Infinity;
      for(let i=lens.start;i<lens.end;i++) {
        const value=p.getComponent(i,axis);
        lo=Math.min(lo,value);
        hi=Math.max(hi,value);
      }
      return (lo+hi)/2;
    };
    return {...lens,px:middle(0),pz:middle(2)};
  }));
  return {layers,lamps:palmLampSites(layers),signs:roadSigns(layers),lenses};
}

test("Coronado junctions keep one light per approach and leave Nestor on minor stops",t=>{
  const {lamps,signs,lenses}=corridor(t,true);
  for(const site of crossings) {
    const near=(x,z)=>Math.hypot(x-site.x,z-site.z)<19;
    const lights=lamps.filter(l=>site.east?l.mastGround!==undefined &&
      Math.hypot(l.x-site.x,l.z-site.z)<32:near(l.x,l.z));
    const heads=lenses.filter(l=>l.x===site.x);
    const directions=["east","west","north","south"].filter(dir=>site[dir]);
    assert.equal(lights.length,directions.length||2,site.name);
    for(const [index,lamp] of lights.entries()) {
      assert.ok(lights.slice(index+1).every(other=>Math.hypot(other.x-lamp.x,other.z-lamp.z)>1));
      for(const dx of [-.25,.25])for(const dz of [-.25,.25]) {
        const x=lamp.x+dx,z=lamp.z+dz;
        assert.ok(!onPalmStreet(x,z) && !exit4KeyAt(x,z),site.name+" pole on pavement");
      }
    }
    if(!site.east) {
      assert.equal(heads.length,0);
      assert.ok(lights.every(l=>l.mastGround===undefined && (l.z-site.z)*l.dz<0));
      assert.ok((lights[0].x-site.x)*(lights[1].x-site.x)<0 && (lights[0].z-site.z)*(lights[1].z-site.z)<0);
      assert.equal(signs.filter(s=>s.kind==="stop" && near(s.position[0],s.position[2])).length,2);
      continue;
    }
    assert.equal(heads.length,3*directions.flatMap(dir=>site[dir]).length,site.name);
    for(const dir of directions) {
      const main=dir==="east" || dir==="west",d=dir==="east" || dir==="south"?1:-1;
      const pole=lights.find(l=>main?l.dz===-d:l.dx===d);
      assert.ok(pole,site.name+" "+dir);
      assert.ok(signs.some(s=>s.color==="blue" && s.text===(main?site.name:"CORONADO AVE") &&
        Math.hypot(s.position[0]-pole.x,s.position[2]-pole.z)<.4));
      // Front of each lens faces the queue, half a metre before its arm.
      const faces=heads.filter(l=>l.main===main &&
        Math.abs(d*(main?pole.x-l.px:pole.z-l.pz)-.506)<.01);
      for(const k of [0,1,2]) {
        const actual=faces.filter(l=>l.k===k).map(l=>main?l.pz:l.px).sort((a,b)=>a-b);
        assert.equal(actual.length,site[dir].length,site.name+" "+dir);
        actual.forEach((value,i)=>assert.ok(Math.abs(value-site[dir][i])<.15,
          site.name+" "+dir+" head over "+value+" instead of "+site[dir][i]));
      }
    }
  }
});

test("Coarse street and exit blocks do not duplicate junction hardware",t=>{
  const {lamps,signs,lenses}=corridor(t,false);
  for(const {x,z} of crossings) {
    assert.ok(!lamps.some(l=>Math.hypot(l.x-x,l.z-z)<(l.mastGround===undefined?19:32)));
    assert.ok(!lenses.some(l=>l.x===x));
    assert.ok(!signs.some(s=>s.color==="blue" && Math.hypot(s.position[0]-x,s.position[2]-z)<32));
  }
});

test("Changing lane count or curb space moves the arm independently of the lane targets",()=>{
  for(const count of [1,2,3,4]) {
    const lanes=laneCenters(count,1.5,1.5+3.4*count);
    for(const extra of [1,3,6]) {
      const z=1.5+3.4*count+extra;
      const {masts:[mast]}=californiaApproach({heading:"east",curb:[10,2,z],street:"CROSS ST",lanes});
      assert.equal(mast.heads.length,count);
      assert.equal(mast.span,mast.heads[0].r);
      for(const [i,h] of mast.heads.entries())assert.ok(Math.abs(z+h.r-(3.2+3.4*i))<1e-6);
    }
  }
  assert.throws(()=>laneCenters(1.5,0,6));
  assert.throws(()=>californiaApproach({heading:"west",curb:[0,0,0],street:"X",lanes:laneCenters(2,0,7)}));
});

test("Coronado lights at night share the street budget and only serve existing movements",t=>{
  const {layers,lenses}=corridor(t,true);
  const root=new Group(),life=new AbortController(),lights=createPalmStreetlights(root,life.signal);
  t.after(()=>life.abort());
  lights.replace("palm-corridor",layers);
  for(const {x,z,name} of crossings) {
    lights.tick(x,z,0,1);
    const pools=root.children.filter(obj=>obj.isSpotLight && obj.intensity>0);
    assert.ok(pools.length>=2 && pools.length<=4,name);
    assert.ok(pools.every(p=>p.position.y>p.target.position.y+9));
    const heads=lenses.filter(l=>l.x===x && l.k===0);
    if(name==="SATURN BLVD")assert.ok(heads.every(h=>h.movement===undefined));
    if(name==="HOLLISTER ST")assert.deepEqual(heads.map(h=>h.movement).sort(),
      ["left","left","north","north","south","south","south","through","through","through","through"]);
  }
  lights.tick(7380,15475,1,0);
  assert.ok(!root.children.some(o=>o.isSpotLight));
});
