import test from "node:test";
import assert from "node:assert/strict";
import { avenueGrade, avenueLanes, avenuePaint, samplePalm } from "../src/world/palmAvenue.ts";
import { palmEarth, supersededPalm } from "../src/world/palmSurface.ts";
import { palmVistas } from "../src/game/qa/palmVistas.ts";
import plan from "../../avenlab-server/src/world/palmCrossing.json" with {type:"json"};

test("Saturn's double left, through three and long right lead into the eight-lane approach and 2+2 bridge",()=>{
  for(const [x,west,east] of [[6526,6,3],[6559,6,3],[6658,3,5],[6700,3,5],[6850,3,2],[7050,2,2],[7120,2,2]]) {
    const {wb,eb,mn,ms}=avenueLanes(x);
    const full=lanes=>lanes.filter(l=>l.width>=3);
    assert.equal(full(wb).length,west);
    assert.equal(full(eb).length,east);
    assert.ok([...full(wb),...full(eb)].every(l=>l.width<=3.85));
    if(x>7000) assert.ok(Math.abs(ms-mn-4.4)<.001);
  }
  const exit=avenueLanes(6888);
  assert.ok(Math.abs(exit.wb[2].center-14654.575)<.01);
  assert.ok(Math.abs(exit.wb[3].center-14658.225)<.01);
  assert.ok(Math.abs(exit.eb[0].center-14661.65)<.32);
  assert.ok(avenueLanes(6600).wb[0].width>avenueLanes(6600).wb[4].width);
});

test("Both northbound lanes climb together and the low road joins the southbound edge",()=>{
  const split=avenueLanes(6760);
  assert.ok(Math.abs(split.eb[1].hi-14667.3)<.04);
  assert.ok(Math.abs(split.eb[3].hi-14674.3)<.04);
  const [x,,z,w]=plan.flyover[0];
  assert.equal(x,6760);
  assert.ok(Math.abs(split.eb[2].lo-(z-w))<.01);
  assert.ok(Math.abs(split.eb[3].hi-(z+w))<.01);
  assert.ok(Math.abs(split.eb[4].center-plan.low[0][2])<.01);
  assert.ok(Math.abs(plan.low[0][2]-plan.low[0][3]-z-w)<.01);
  for(const rows of [plan.low,plan.flyover]) {
    assert.equal(rows[0][1],avenueGrade(6760,rows[0][2]));
    for(let i=1;i<rows.length;i++) {
      const a=rows[i-1], b=rows[i];
      assert.ok(b[0]>a[0] && Math.abs(b[1]-a[1])<.102*(b[0]-a[0]));
    }
  }
  assert.ok(samplePalm(plan.flyover,6890)[1]-samplePalm(plan.low,6890)[1]>4);
  assert.deepEqual(plan.lowJoin[0].slice(0,3),plan.low.at(-1).slice(0,3));
  for(const [x,y,z,dx] of plan.lowJoin.filter(r=>r[2]>=14820)) {
    const [,main,level]=samplePalm(plan.south,z);
    assert.ok(Math.abs(x-dx-(main-8.95))<.02);
    assert.ok(Math.abs(y-level)<.01);
  }
});
test("Only the replaced surface is removed and the lower trails remain unobstructed",()=>{
  assert.ok(supersededPalm(6770,8,14660));
  assert.ok(supersededPalm(7010,10.95,14660));
  assert.ok(supersededPalm(7035,15,14659));
  assert.ok(supersededPalm(7099,5.9,14576));
  for(const [x,y,z] of [[7010,11.5,14660],[6930,10.5,14639],[7058,2.5,14660],[6450,2,14660]])
    assert.ok(!supersededPalm(x,y,z));
  for(const [x,y,z] of plan.bike) assert.ok(palmEarth(x,y+2,z)<y-.3);
  for(const view of Object.values(palmVistas)) {
    assert.ok(Math.hypot(view.focus[0]-view.eye[0],view.focus[1]-view.eye[2])<215);
  }
});
test("Avenue markings and fixtures are finite, bounded, and drawn without visual-only road triangles",t=>{
  const paint=avenuePaint();
  t.after(()=>paint.forEach(p=>p.geometry.dispose()));
  assert.ok(paint.some(p=>p.layer===18) && paint.some(p=>p.layer===4));
  assert.ok(paint.length<20);
  for(const {geometry,layer} of paint) {
    assert.ok(layer>=3 && layer<=24);
    assert.ok(geometry.getAttribute("position").array.every(Number.isFinite));
    assert.ok(Number.isFinite(geometry.boundingSphere.radius));
  }
});

test("The planted slope removes both old ramp ridges and leaves the low road intact",()=>{
  for(const x of [6955.635,6959.635,6968.635,6975.635]) {
    const [,y,z]=samplePalm(plan.bike,x);
    let h=palmEarth(x,20,z);
    for(let d=1;d<=22;d++) {
      const next=palmEarth(x,20,z+d);
      assert.ok(next<=h && h-next<.7);
      h=next;
    }
    assert.ok(h<1.8 && palmEarth(x,20,z)<y-.3);
  }
  assert.ok(palmEarth(6959.635,16.07,14685.39)<8);
  assert.ok(palmEarth(6968.635,17.22,14697.39)<2);
  assert.equal(palmEarth(6968.635,1.2,14697.39),1.2);
  assert.equal(palmEarth(6968.635,10.1,14720),10.1);
});

test("The ramp mouth follows the original crown without a step across the right turns",()=>{
  const mouth=plan.stations.filter(([x])=>x>=6919 && x<6936);
  const heights=mouth.map(([x,y,c,n,,,,s])=>[x,y-(c-n)*s]);
  for(let i=1;i<heights.length;i++) {
    const [x,a]=heights[i-1], [u,b]=heights[i];
    assert.ok(Math.abs(a-b)/(u-x)<.01);
  }
  // A tire near the outer edge of the approach crosses here at 10.797 m.
  const i=heights.findIndex(([x])=>x>=6931.86);
  const [x,y]=heights[i-1], [u,v]=heights[i];
  assert.ok(Math.abs(y+(v-y)*(6931.86-x)/(u-x)-10.797)<.006);
});
