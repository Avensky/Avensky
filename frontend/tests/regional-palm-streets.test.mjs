import test from "node:test";
import assert from "node:assert/strict";
import plan from "../../avenlab-server/src/world/palmStreets.json" with {type:"json"};
import walks from "../../avenlab-server/src/world/palmWalks.json" with {type:"json"};
import west from "../../avenlab-server/src/world/palmWest.json" with {type:"json"};
import { gradeStreet,buildPalmStreets } from "../src/worldBuilder/roads/palmStreets.ts";
import { palmStreets } from "../src/world/palmStreets.ts";
import { palmWest,onPalmWest } from "../src/world/palmWest.ts";
import { palmWestEarth,supersededWest,onPalmStreet } from "../src/world/palmWestSurface.ts";
import { districtLabels,loganRevision } from "../src/ui/Minimap/cityChart.ts";

test("Street tooling keeps every control, rejects reversals, and regenerates from the installed Palm lips",()=>{
  assert.deepEqual(buildPalmStreets(west),plan);
  const controls=[[0,0,2,5,.01],[50,3,4,6,0],[60,3,4,6,0],[90,2,3,5,.01]];
  const graded=gradeStreet(controls,2);
  for(const r of controls) assert.ok(graded.includes(r));
  for(const [s,,y] of graded) if(s>=50 && s<=60) assert.equal(y,4);
  for(const bad of [[],controls.slice().reverse(),[controls[0],controls[0]],[controls[0],[1,1,NaN,4,0]]])
    assert.throws(()=>gradeStreet(bad));
  assert.deepEqual(plan.roads.filter(r=>r.name==="Saturn").map(r=>r.lanes),[4,3]);
  for(const road of [...plan.roads,...plan.links]) {
    const east=plan.links.includes(road);
    for(let j=0;j<road.rows.length;j++) {
      const [s,c,h,w,fall]=road.rows[j];
      const prev=road.rows[j-1];
      if(prev) {
        assert.ok(s>prev[0] && s-prev[0]<12.001);
        assert.ok(Math.abs(h-prev[2])/(s-prev[0])<.06);
      }
      for(const k of [-1,0,1]) {
        const a=c+k*(w-.1),x=east?s:a,z=east?a:s;
        assert.ok(onPalmStreet(x,z),String([road.name,x,z]));
        assert.ok(palmWestEarth(x,30,z)<h-w*fall-.3);
      }
    }
  }
  for(const [w,e,n,s] of plan.cut) {
    assert.ok(supersededWest(w,n));
    assert.ok(!supersededWest(e,n) && !supersededWest(w,s));
  }
  assert.equal(palmWestEarth(4700,10,15102),10);
  assert.equal(onPalmStreet(4700,15102),false);
});

test("Open streets share full-width flat lips with Donax, Southland and Imperial Beach / Coronado",()=>{
  const lips=[];
  for(const {rows} of plan.roads) for(const [s,c,h,w,g] of [rows[0],rows.at(-1)]) {
    if(g!==0) continue;
    for(const d of [-1,1]) lips.push([c+d*w,s,h]);
  }
  const deck=plan.links.flatMap(r=>r.rows.flatMap(([s,c,y,w])=>[-1,1].map(d=>[s,c+d*w,y])));
  // Donax ends in the west curb opening on Saturn.
  for(const [s,c,y,w] of plan.roads[1].rows) deck.push([c-w,s,y]);
  // The seven narrow Palm arms have one flat span between two corners.
  const palmLips=[...west.deck,...walks.lots.flatMap(l=>l.deck)].flat().map(([x,y,z])=>[x,z,y]);
  for(const p of lips) assert.ok([...deck,...palmLips].some(q=>p.every((v,k)=>Math.abs(v-q[k])<.001)),String(p));
  const [s,z,y,h]=plan.links[0].rows[0];
  for(const d of [-1,1]) assert.ok(plan.roads[0].rows.some(([v,c,u,w,g])=>s===c+w && v===z+d*h && y===u && g===0));
});

test("All four tire tracks stay on rendered pavement through the turn from Palm and each street drive",t=>{
  const layers=[...palmStreets(),...palmWest()];
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  const grid=new Map(), cell=(x,z)=>Math.floor(x/10)+4096*Math.floor(z/10);
  for(const {layer,geometry} of layers) {
    const p=geometry.attributes.position;
    assert.ok(p.array.every(Number.isFinite));
    if(layer!==2) continue;
    for(let i=0;i<p.count;i+=3) {
      const v=[0,1,2].map(j=>[p.getX(i+j),p.getY(i+j),p.getZ(i+j)]);
      const lo=k=>Math.floor(Math.min(...v.map(q=>q[k]))/10);
      const hi=k=>Math.floor(Math.max(...v.map(q=>q[k]))/10);
      for(let u=lo(0);u<=hi(0);u++) for(let w=lo(2);w<=hi(2);w++) {
        const key=u+4096*w;
        if(!grid.has(key)) grid.set(key,[]);
        grid.get(key).push(v);
      }
    }
  }
  function supported(x,y,z) {
    return grid.get(cell(x,z))?.some(([[u,h,v],b,c])=>{
      const dx=b[0]-u,dz=b[2]-v,ex=c[0]-u,ez=c[2]-v,det=dx*ez-dz*ex;
      const r=((x-u)*ez-(z-v)*ex)/det,s=((z-v)*dx-(x-u)*dz)/det;
      return Math.min(r,s,1-r-s)>=-.0001 && Math.abs(y-h-r*(b[1]-h)-s*(c[1]-h))<.12;
    });
  }
  for(const [name,route] of Object.entries(plan.routes)) for(let i=1;i<route.length;i++) {
    const a=route[i-1],b=route[i],dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
    for(let s=0;s<=len;s+=.5) {
      const [x,y,z]=a.map((v,k)=>v+(b[k]-v)*s/len);
      assert.ok(onPalmStreet(x,z)||onPalmWest(x,z),String([name,x,z]));
      for(const f of [-1.3,1.3]) for(const w of [-.83,.83])
        assert.ok(supported(x+(f*dx-w*dz)/len,y,z+(f*dz+w*dx)/len),String([name,x,y,z]));
    }
  }
});

test("Saturn labels use the close local chart and stay off other installations",()=>{
  const center={x:6400,z:14700};
  const visible=(unit,active)=>districtLabels(loganRevision,center,960,820,unit,[],{x:0,z:0},null,undefined,active)
    .some(p=>p.name==="Saturn Blvd");
  assert.ok(visible(2,true));
  assert.ok(!visible(2,false) && !visible(7,true));
});

test("The westbound stopping area beyond 9th fits a BRZ at rest without moving either road seam",()=>{
  const street=plan.links.find(l=>l.name==="Imperial Beach / Coronado");
  const [x,,z]=plan.routes.coronadoWest.at(-1);
  assert.equal(x,4521);
  assert.deepEqual(street.rows[0],[4515.635,15462.16,2.86,5.82,.021]);
  const [a,b]=street.rows.slice(1,3);
  assert.equal(a[2],b[2]);
  for(const row of [a,b]) {
    assert.equal(row[4],0);
    assert.ok(Math.abs(row[1]-z)+.83<row[3]);
  }
  // Both axles at the guided brake point and through the final settle.
  assert.ok(a[0]<=x+1.5-1.3 && b[0]>=x+4+1.3);
});
