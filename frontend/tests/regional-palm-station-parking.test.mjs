import assert from "node:assert/strict";
import test from "node:test";
import plan from "../../avenlab-server/src/world/palmStation.json" with {type:"json"};
import { elevation } from "../src/world/palmNorthGarden.ts";
import { palmStation } from "../src/world/palmStation.ts";
import { roadSigns } from "../src/world/roadSigns.ts";

const {junctions,rail,deck,walks,lot}=plan;
const access=junctions[1], {y,z}=rail;
function pavement(x,v) {
  assert.ok(Math.abs(elevation(deck,x,v)-y)<.001,"missing pavement "+[x,v]);
  assert.ok(!Number.isFinite(elevation(walks,x,v)),"walk across pavement "+[x,v]);
  assert.ok(plan.bank.some(([w,e,n,s,h])=>x>=w && x<=e && v>=n && v<=s && h<y-.4));
}

test("The turn off westbound Palm and both station parking aisles have continuous pavement",()=>{
  const lane=access.x+2.6;
  const turn=(x,v,r,angle)=>{
    for(const tire of [-.82,.82]) pavement(x+(r+tire)*Math.cos(angle),v+(r+tire)*Math.sin(angle));
  };
  for(let i=0;i<=48;i++) {
    turn(lane+10.5,z-18.025,10.5,Math.PI/2+i*Math.PI/96);
    turn(lane-9.5,lot.aisles[1]+9.5,9.5,-i*Math.PI/96);
  }
  for(let v=z-18.1;v>=lot.aisles[0];v-=.5) for(const tire of [-.82,.82]) pavement(lane+tire,v);
  for(const v of lot.aisles) for(let x=lot.west+1;x<=lane;x+=.5)
    for(const tire of [-3,-1,1,3]) pavement(x,v+tire);
  for(let v=lot.aisles[0];v<=lot.aisles[1];v+=.5) pavement(lot.west+3.8,v);
});

test("Parked vehicles have full support and the pedestrian link meets the station ramp",()=>{
  const {west,first,pitch,count,aisles,aisleHalf,depth}=lot;
  assert.equal(count*2*aisles.length,28);
  for(const v of aisles) for(const d of [-1,1]) for(let i=0;i<count;i++) {
    const x=first+(i+.5)*pitch, centre=v+d*(aisleHalf+depth/2);
    for(const tire of [-.82,.82]) for(const axle of [-1.5,1.5]) pavement(x+tire,centre+axle);
  }
  const x=west-.75;
  let h=y;
  for(let v=aisles[1];v<=z-13;v+=.25) {
    const next=elevation(walks,x,v);
    assert.ok(Math.abs(next-h)<.021,"pedestrian step "+[x,v,h,next]);
    h=next;
  }
  assert.ok(Math.abs(h-y)<.001);
});

test("The parking entrance and north bus shelter are signed",t=>{
  const layers=palmStation();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  const signs=roadSigns(layers);
  for(const name of ["BUS","PARKING"]) assert.ok(signs.some(s=>s.text===name && s.position[2]<z-12));
});

test("The park and ride is busy but has open bays on both sides of the access road",()=>{
  const {cars,vacant,pitch,aisleHalf,depth}=lot;
  assert.equal(cars.length,169);
  assert.equal(vacant.length,19);
  const slots=new Set([...cars,...vacant]);
  for(const bank of [lot,lot.extension]) {
    const {west,east,aisles,count,first}=bank;
    assert.ok(vacant.some(p=>p.x>west && p.x<east));
    const outer=bank===lot?west+3.8:east-3.8;
    for(let v=aisles[0];v<=aisles.at(-1);v+=.5) for(const side of [-1,1]) pavement(outer+side,v);
    for(const v of aisles) {
      for(let x=Math.min(outer,access.x);x<=Math.max(outer,access.x);x+=.5)
        for(const d of [-3,-1,1,3]) pavement(x,v+d);
      for(const d of [-1,1]) for(let i=0;i<count;i++) {
        const x=first+(i+.5)*pitch, lane=v+d*(aisleHalf+depth/2);
        const matches=[...slots].filter(p=>Math.abs(p.x-x)<.11 && Math.abs(p.z-lane)<.12);
        assert.equal(matches.length,1);
        const [p]=matches;
        assert.equal(p.y,y);
        assert.ok(Math.abs(Math.sin(p.yaw))<.0001);
        for(const dx of [-1.08,1.08]) for(const dz of [-2.43,2.43]) {
          assert.ok(Math.abs(p.x+dx-x)<pitch/2 && Math.abs(p.z+dz-lane)<depth/2);
          pavement(p.x+dx,p.z+dz);
        }
        slots.delete(p);
      }
    }
  }
  assert.equal(slots.size,0);
});

test("Both canopies have numbered signs, clear boarding paths and continuous ramps",t=>{
  const layers=palmStation();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  const signs=roadSigns(layers);
  for(const [index,[w,e,start,end,high]] of [rail.platform,rail.opposite].entries()) {
    const within=s=>s.position[0]>w && s.position[0]<e;
    assert.equal(signs.filter(s=>within(s) && s.text?.startsWith("0"+(index+1))).length,6);
    assert.equal(signs.filter(s=>within(s) && s.text==="FARES").length,2);
    for(let x=(w+e)/2-.88;x<=(w+e)/2+.88;x+=.22) {
      let last=high;
      for(let v=start;v<z-12;v+=.25) {
        const h=elevation(walks,x,v);
        assert.ok(Math.abs(last-h)<.012 && (v>end || Math.abs(h-high)<.001));
        last=h;
      }
      assert.ok(Math.abs(last-y)<.001);
    }
    // Include poles, supports, fare screens and hanging boards.
    for(const {geometry} of layers) {
      const a=geometry.attributes.position.array;
      for(let i=0;i<a.length;i+=3) {
        if(a[i+2]<start || a[i+2]>end || Math.abs(a[i]-(w+e)/2)>.88) continue;
        assert.ok(a[i+1]<high+.04 || a[i+1]>high+2.3,"blocked platform at "+[a[i],a[i+1],a[i+2]]);
      }
    }
  }
});

test("The bus walk, bicycle forecourt and both return crossings meet without a step",t=>{
  const layers=palmStation();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  assert.ok(roadSigns(layers).some(s=>s.text==="BIKES"));
  const {west,east,plaza}=lot;
  for(const v of lot.aisles) for(let x=west-.75;x<west+2;x+=.1) {
    const surface=x<west?walks:deck;
    assert.ok(Math.abs(elevation(surface,x,v)-y)<.001);
  }
  for(let v=plaza.north+.1;v<z-12;v+=.1)
    assert.ok(Math.abs(elevation(walks,rail.x+24,v)-plaza.level)<.001);
  for(let x=west-.75;x<east+1;x+=.1)
    assert.ok(Math.abs(elevation(walks,x,plaza.north+7)-plaza.level)<.001);
});
