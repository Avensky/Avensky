import assert from "node:assert/strict";
import test from "node:test";
import plan from "../../avenlab-server/src/world/palmStreets.json" with {type:"json"};
import walks from "../../avenlab-server/src/world/palmWalks.json" with {type:"json"};
import { streetStandards } from "../src/worldBuilder/roads/streetSection.ts";
import { fitStreetSide, fitStreetWalks, streetEdgeProfile } from "../src/worldBuilder/roads/sideStreetFit.ts";
import { palmStreets, palmStreetWalks } from "../src/world/palmStreets.ts";
import { onPalmStreet } from "../src/world/palmWestSurface.ts";
import { onPalmWest } from "../src/world/palmWest.ts";
import { onBajaTrail } from "../src/world/bajaTrail.ts";
import { palmLampSites } from "../src/world/palmAvenue.ts";

test("Street width protects through lanes first, then cycle space, then its buffer",()=>{
  const {bike,buffer}=streetStandards;
  assert.equal(fitStreetSide(5.2,2,0,true).separate,false);
  assert.equal(fitStreetSide(5.65,2,0,true).separate,true);
  assert.ok(fitStreetSide(5.65,2,0,true).margin<buffer);
  assert.equal(fitStreetSide(8,3,0,false).yellow,1.79);
  assert.equal(fitStreetSide(8,4,1,false).separate,false);
  assert.equal(fitStreetSide(10.5,4,1,false).margin,buffer);
  for(const group of [plan.roads,plan.links]) for(const street of group) for(const side of [-1,1]) {
    const profile=streetEdgeProfile(street,group===plan.links,side);
    for(const r of street.rows) {
      const {yellow,split,travel,outside,extra,margin,cycle,separate}=profile(r);
      assert.ok(split-yellow>=3.25-1e-6);
      assert.ok(travel-split>=extra*3.25-1e-6);
      if(separate) {
        assert.ok(Math.abs(cycle-bike/2-travel-margin)<1e-6);
        assert.ok(Math.abs(cycle+bike/2-outside)<1e-6);
        assert.ok(outside<r[3]);
      }
    }
  }
});

test("Saturn keeps its asymmetric widening and removes orphan bike stripes on short tapers",()=>{
  const saturn=plan.roads.find(r=>r.name==="Saturn" && r.lanes===4);
  const side=d=>streetEdgeProfile(saturn,false,d);
  const row=saturn.rows.find(r=>r[0]===14392);
  assert.ok(side(-1)(row).extra>.75);
  assert.equal(side(1)(row).extra,0);
  for(const d of [-1,1]) {
    const profile=side(d);
    assert.equal(profile(saturn.rows[0]).separate,false);
    assert.equal(profile(saturn.rows.at(-1)).separate,false);
    const bands=saturn.rows.map(r=>profile(r).separate);
    assert.equal(bands.filter((v,i)=>v&&!bands[i-1]).length,1);
  }
  const boulevard=plan.links.find(r=>r.lanes===4);
  assert.equal(streetEdgeProfile(boulevard,true,1)(boulevard.rows.at(-1)).extra,1);
  const donax=plan.links.find(r=>r.name==="Donax");
  assert.ok(donax.rows.every(r=>!streetEdgeProfile(donax,true,1)(r).separate));
});

test("95 curved corners meet both walks and 29 Palm connectors meet the original graded landings",()=>{
  const {runs,corners}=palmStreetWalks(plan.links);
  const ends=runs.flatMap(run=>[run[0],run.at(-1)]);
  const connected=arc=>ends.filter(end=>end.every((v,k)=>v===arc[k])).length;
  assert.equal(corners.length,95);
  for(const {arc} of corners) {
    assert.equal(connected(arc[0]),1);
    assert.equal(connected(arc.at(-1)),1);
  }
  assert.equal(walks.corners.reduce((n,c)=>n+connected(c.arc.at(-1)),0),29);
  for(const run of [...runs,...corners.map(c=>c.arc)]) for(let i=0;i<run.length;i++) {
    const a=run[i];
    assert.ok(Math.abs(Math.hypot(a[3]-a[0],a[5]-a[2])-streetStandards.walk)<.01);
    if(!i) continue;
    const b=run[i-1];
    for(const k of [0,3]) assert.ok(Math.abs(a[k+1]-b[k+1])<=.08001*Math.hypot(a[k]-b[k],a[k+2]-b[k+2]));
  }
  const raised=structuredClone(plan.links);
  raised.forEach(s=>s.rows.forEach(r=>r[2]+=4));
  assert.equal(fitStreetWalks(plan.roads,raised,[]).corners.length,0);
});

test("Sidewalks clear street pavement and the two active trail mouths without shifting lamps or road triangles",t=>{
  const streets=palmStreets(),trail=palmStreets(true);
  t.after(()=>[...streets,...trail].forEach(l=>l.geometry.dispose()));
  const points=(layers,n)=>layers.find(l=>l.layer===n).geometry.attributes.position;
  assert.deepEqual(palmLampSites(streets),palmLampSites(trail));
  for(const n of [2,4,5]) assert.deepEqual(points(streets,n).array,points(trail,n).array);
  const pos=points(trail,7);
  for(let i=0;i<pos.count;i+=3) {
    const x=j=>pos.getX(i+j),z=j=>pos.getZ(i+j);
    const normal=(z(1)-z(0))*(x(2)-x(0))-(x(1)-x(0))*(z(2)-z(0));
    assert.ok(normal>=0);
    if(!normal) continue;
    const u=(x(0)+x(1)+x(2))/3, v=(z(0)+z(1)+z(2))/3;
    assert.ok(!onPalmStreet(u,v) && !onPalmWest(u,v) && !onBajaTrail(u,v),String([u,v]));
  }
});

test("The pavement reaches each rounded curb without a concrete wedge in the turn",t=>{
  const layers=palmStreets(true);
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  const key=face=>face.map(p=>p.map(Math.fround).join()).sort().join("/");
  const fans=new Set();
  for(const {origin,arc} of walks.side.corners)for(let i=1;i<arc.length;i++)
    fans.add(key([origin,arc[i-1].slice(0,3),arc[i].slice(0,3)]));
  const paved=new Set();
  for(const {layer,geometry} of layers)if(layer===2 || layer===7){
    const {array}=geometry.attributes.position;
    for(let i=0;i<array.length;i+=9){
      const face=key([0,3,6].map(k=>array.subarray(i+k,i+k+3)));
      if(!fans.has(face))continue;
      assert.equal(layer,2);
      assert.ok(!paved.has(face));
      paved.add(face);
    }
  }
  assert.equal(paved.size,fans.size);
});
