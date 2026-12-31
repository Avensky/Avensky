import assert from "node:assert/strict";
import test from "node:test";
import plan from "../../avenlab-server/src/world/palmStreets.json" with {type:"json"};
import {samplePalm} from "../src/world/palmAvenue.ts";
import {faceElevation} from "../src/world/palmNorthGarden.ts";
import {palmStreets} from "../src/world/palmStreets.ts";
import {roadSigns} from "../src/world/roadSigns.ts";
import {streetEdgeProfile} from "../src/worldBuilder/roads/sideStreetFit.ts";
import {buildPalmGrid} from "../src/worldBuilder/roads/palmGrid.ts";
import {centerUse,coronadoCenter,turnsAt} from "../src/worldBuilder/roads/centerTurnLane.ts";

const street=plan.links.find(s=>s.centerLane);
const {rows,centerLane:band}=street;

test("Five vehicle lanes and two 1.8 m cycle lanes stay inside the same curb envelope",()=>{
  assert.deepEqual(band,coronadoCenter());
  const {segments}=buildPalmGrid();
  const terminal=segments.find(s=>s.id==="terminal");
  assert.deepEqual(terminal.stopLines,{westbound:3,eastbound:3,northbound:2,southbound:3});
  assert.deepEqual(terminal.lanes,{forward:2,backward:2,center:false});
  const grid=segments.filter(s=>s.bikes && s.group==="coronado-access");
  assert.deepEqual(grid.map(s=>s.to),["Nestor Way","Green Bay St","Saturn"]);
  for(const s of grid) {
    assert.equal(s.source,"photo");
    assert.deepEqual(s.lanes,{forward:2,backward:2,center:true});
    assert.equal(s.section.turn,0);
  }
  for(const side of [1,-1]) {
    const fit=streetEdgeProfile(street,true,side);
    assert.ok(fit(samplePalm(rows,6400)).yellow<.4);
    for(let s=6630;s<band.end;s++) {
      const f=fit(samplePalm(rows,s));
      assert.ok(f.separate && f.extra===1);
      assert.ok(Math.abs(f.outside-f.cycle-.9)<.0001);
      for(const w of [f.yellow*2,f.split-f.yellow,f.travel-f.split])
        assert.ok(Math.abs(w-3.35)<.0001);
    }
  }
});

test("The middle lane changes direction at the two crossings and feeds the long Hollister left",()=>{
  for(const site of band.sites) {
    const {from,to,west,east}=turnsAt(site);
    for(const [x,state] of [[from-1,"shared"],[west-1,"eastbound"],[site.x,"crossing"],
      [east+1,"westbound"],[to+1,"shared"]])assert.equal(centerUse(band,x),state);
  }
  assert.equal(centerUse(band,7100),"shared");
  assert.equal(centerUse(band,7310),"eastbound");
  assert.equal(centerUse(band,7364),"eastbound");
  const [green,nestor]=band.sites;
  assert.ok(Math.abs(green.x-green.north-8.5)<.001);
  assert.equal(nestor.x,nestor.north);
  for(const [site,path] of [[green,plan.routes.greenBayLeft],[nestor,plan.routes.nestorLeft]]) {
    const {east}=turnsAt(site);
    const inside=path.filter(([s])=>s>=east && s<east+12);
    assert.ok(inside.length>=4);
    for(const [s,,z] of inside)assert.ok(Math.abs(z-samplePalm(rows,s)[1])<.01);
    const [x,,z]=path.at(-1);
    assert.ok(x<site.x && x>site.x-5 && z>site.z+35);
  }
  for(const [s,,z] of plan.routes.coronadoApproach) {
    if(s<6630 || s>7295)continue;
    assert.ok(Math.abs(z-samplePalm(rows,s)[1]+3.35)<.001);
  }
});

test("Paint changes sides across Green Bay and Nestor and stops short of the bicycle lanes",t=>{
  const layers=palmStreets(true);
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  const signs=roadSigns(layers);
  assert.equal(signs.filter(s=>s.text==="GREEN BAY ST").length,2);
  assert.equal(signs.filter(s=>s.kind==="stop" && Math.abs(s.position[0]-7253.54)<12).length,2);
  const paint=new Map();
  for(const {layer,geometry} of layers)if([3,4,18].includes(layer)) {
    const p=geometry.attributes.position,faces=[];
    for(let i=0;i<p.count;i+=3)if(p.getX(i)>6850 && p.getZ(i)>15450)
      faces.push([0,1,2].map(n=>[p.getX(i+n),p.getY(i+n),p.getZ(i+n)]));
    paint.set(layer,faces);
  }
  const has=(id,x,d)=>paint.get(id).some(face=>faceElevation(face,x,samplePalm(rows,x)[1]+d)!==undefined);
  for(const site of band.sites) {
    const {west,east}=turnsAt(site);
    for(const [x,side] of [[east+4,-1],[west-4,1]]) {
      assert.ok(has(3,x,1.675*side) && has(4,x,-1.675*side));
      assert.ok(!has(4,x,1.675*side) && !has(3,x,-1.675*side));
    }
    for(const d of [-1,1]) {
      assert.ok(!has(4,site.x,d*1.675));
      if(site.signal) {
        const s=(d<0?east:west)-.2*d;
        for(const k of [0,1,2])assert.ok(has(3,s,d*k*3.35));
        assert.ok(!has(3,s,d*9.3) && !has(3,s,-d*3.35));
      }
    }
  }
  for(const side of [-1,1]) {
    assert.ok(has(4,7105,side*1.675) && has(4,7105,side*1.42));
    assert.ok(has(4,7110,side*1.675) && !has(4,7110,side*1.42));
    assert.ok(has(3,7105,side*8.375));
  }
});
