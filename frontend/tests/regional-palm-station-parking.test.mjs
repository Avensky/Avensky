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

test("Tires clear both turns off Palm, the outer loop and every cross aisle",()=>{
  const lane=access.x+2.8;
  const turn=(x,v,r,angle)=>{
    for(const tire of [-.82,.82]) pavement(x+(r+tire)*Math.cos(angle),v+(r+tire)*Math.sin(angle));
  };
  for(let i=0;i<=48;i++) {
    turn(lane+10.5,z-18.025,10.5,Math.PI/2+i*Math.PI/96);
    turn(lane-12,z-43.4,12,-i*Math.PI/96);
  }
  for(let v=18.1;v<=43.4;v+=.5) for(const tire of [-.82,.82]) pavement(lane+tire,z-v);
  const obstacles=[...lot.cars.map(p=>({...p,w:2.2,d:4.86})),...lot.beds];
  const run=points=>{
    for(let i=1;i<points.length;i++) {
      const [a,b]=points[i-1],[u,v]=points[i], dist=Math.hypot(u-a,v-b);
      for(let t=0;t<dist;t+=.65) {
        const x=rail.x+a+(u-a)*t/dist,q=z-b-(v-b)*t/dist;
        for(const tire of [-1.2,1.2]) pavement(x+tire*(v-b)/dist,q+tire*(u-a)/dist);
        for(const p of obstacles) {
          const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
          assert.ok(Math.abs((x-p.x)*c-(q-p.z)*s)>p.w/2+1.2 ||
            Math.abs((x-p.x)*s+(q-p.z)*c)>p.d/2+1.2,"blocked lane "+[x,q]);
        }
      }
    }
  };
  run([[47,44],[49,50],[56,55],[80,66],[88,73],[91.6,81],
    [91.6,187],[90,193],[84,195.5],[27,195.5],[22,191],[22,55.4],[37,55.4]]);
  for(const v of [85,107,129,151,173]) run([[22,v],[91.6,v]]);
});

test("Each striped bay has one supported pose, including diagonal and parallel rows",()=>{
  const {cars,vacant,rows}=lot;
  assert.equal(cars.length,201);
  assert.equal(vacant.length,29);
  assert.equal(rows.find(r=>r.yaw>.35 && r.yaw<.6).count,14);
  assert.ok(rows.some(r=>r.pitch>r.depth));
  const remaining=new Set([...cars,...vacant]);
  for(const {x,z,yaw,pitch,count,depth} of rows) {
    const c=Math.cos(yaw),s=Math.sin(yaw);
    for(let i=0;i<count;i++) {
      const matches=[...remaining].filter(p=>Math.hypot(p.x-x-i*pitch*c,p.z-z+i*pitch*s)<.15);
      assert.equal(matches.length,1);
      const [p]=matches;
      remaining.delete(p);
      assert.equal(p.y,y);
      assert.ok(Math.abs(Math.sin(p.yaw-yaw-(pitch>depth?Math.PI/2:0)))<.0002);
      for(const w of [-1.09,1.09]) for(const d of [-2.42,2.42]) {
        const u=p.x+w*Math.cos(p.yaw)+d*Math.sin(p.yaw);
        const v=p.z-w*Math.sin(p.yaw)+d*Math.cos(p.yaw);
        pavement(u,v);
        assert.ok(Math.abs((u-x)*c-(v-z)*s-i*pitch)<pitch/2);
        assert.ok(Math.abs((u-x)*s+(v-z)*c)<depth/2);
      }
    }
  }
  assert.equal(remaining.size,0);
  for(const b of lot.beds) if(b.y===y) assert.ok(Math.abs(elevation(walks,b.x,b.z)-b.y-.11)<.001);
});

test("Three shaded rest areas have level pads and two-sided payment signs",t=>{
  const layers=palmStation();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  const signs=roadSigns(layers);
  for(const name of ["BUS","PARKING","BIKES"]) assert.ok(signs.some(s=>s.text===name && s.position[2]<z-12));
  assert.equal(lot.pavilions.length,3);
  for(const p of lot.pavilions) {
    const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
    const near=signs.filter(a=>a.text==="PAY STATION" &&
      Math.hypot(a.position[0]-p.x-4.27*c,a.position[2]-p.z+4.27*s)<.4);
    assert.equal(near.length,2);
    for(const u of [-5.74,0,5.74]) for(const v of [-2.48,0,2.48])
      assert.ok(Math.abs(elevation(walks,p.x+c*u+s*v,p.z-s*u+c*v)-p.y)<.001);
  }
});

test("The bus walk, platform promenade and marked crossings connect without a step",()=>{
  const {west,level}=lot.plaza;
  for(let v=13;v<=43;v+=.2)
    assert.ok(Math.abs(elevation(walks,rail.x+24,z-v)-level)<.001);
  let last=y;
  for(let v=14.2;v<196;v+=.2) {
    const next=elevation(walks,west-1.7,z-v);
    assert.ok(Math.abs(next-last)<.018,"walk step at "+v);
    last=next;
  }
  for(const v of lot.links) for(let u=west-1.7;u<=lot.spine;u+=.2)
    assert.ok(Math.abs(elevation(u<west+6?walks:deck,u,v)-y)<.001);
  for(let v=86;v<206;v+=.5) pavement(lot.spine,z-v);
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
