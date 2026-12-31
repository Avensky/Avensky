import assert from "node:assert/strict";
import test from "node:test";
import {buildStreetBlock, streetPresets} from "../src/worldBuilder/generation/streetBlock.ts";
import {previewStreetBlock} from "../src/worldBuilder/generation/placeStreetBlock.ts";
import {emptyLayout,layoutJSON,parseLayoutText} from "../src/worldBuilder/document/layoutDocument.ts";
import {roadProfile,profileLanePaths} from "../src/worldBuilder/roads/roadProfiles.ts";
import {controlFaces,streetControls} from "../src/worldBuilder/roads/streetControls.ts";
import {profileSignals} from "../src/worldBuilder/roads/downtownFixtures.ts";
import {buildDrivingMap} from "../src/navigation/lanes/drivingLanes.ts";

const defaults=streetPresets[0].recipe;
const empty=()=>emptyLayout("binational_practice");

test("Counts alone build a street, preserve balanced saves and reject invalid traffic",()=>{
  for(const n of [1,2,3,4]) {
    assert.deepEqual(buildStreetBlock({lanes:{forward:n,backward:n}}),buildStreetBlock({...defaults,lanes:n*2}));
  }
  for(const lanes of [0,3,-1,null,{},[2,3],{forward:1},{forward:0,backward:0},{forward:-1,backward:3},
    {forward:4,backward:5},{forward:2.5,backward:1},{forward:2,backward:"1"}])
    assert.throws(()=>buildStreetBlock({lanes}));
  assert.equal(roadProfile("junction-cross-stop-9x1"),undefined);
  assert.equal(roadProfile("section-street-0x0"),undefined);
});

test("Every split has matching flow, median and paint, including one-way curb parking",()=>{
  for(let forward=0;forward<=4;forward++)for(let backward=0;backward<=4;backward++) {
    if(!forward&&!backward)continue;
    const plan=buildStreetBlock({...defaults,lanes:{forward,backward},left:"diagonal",right:"diagonal",blocks:1});
    const street=plan.objects[0], spec=roadProfile(street.piece);
    assert.deepEqual(spec.sockets.map(s=>s.traffic),[{inbound:forward,outbound:backward},{inbound:backward,outbound:forward}]);
    const paths=profileLanePaths(street,spec);
    assert.equal(paths.length,forward+backward);
    assert.equal(paths.filter(([a,b])=>a[2]<b[2]).length,forward);
    assert.equal(street.parts.some(p=>p.color==="#e3b94b"),!!(forward&&backward));
    for(const [p] of paths) {
      assert.ok(Math.abs(p[0])<spec.width/2-spec.shoulder);
      const split=(forward-backward)*spec.laneWidth/2;
      assert.ok(Math.abs(p[0]-split)>=spec.median/2+spec.laneWidth/2-1e-8);
    }
    if(forward&&backward)continue;
    assert.equal(spec.median,0);
    for(const bay of plan.objects.filter(o=>o.piece==="parking-bay")) {
      const a=bay.yaw*Math.PI/180;
      assert.equal(Math.sign(Math.cos(a)),forward?1:-1);
      assert.equal(Math.sign(Math.sin(a)),Math.sign(bay.position[0]));
    }
  }
});

test("Rotated and reopened segments keep every lane across both T orientations, cross and continuous joins",()=>{
  for(const [forward,backward] of [[2,3],[3,1],[1,0],[0,2],[3,4]])
    for(const join of ["tee-left","tee-right","cross","continuous"]) {
      const plan=buildStreetBlock({...defaults,lanes:{forward,backward},join,bikes:true,control:"signal"});
      const placement=previewStreetBlock(empty(),plan,null,[6100,9.3,14661],90);
      assert.ok(!placement.previewOnly);
      const {objects}=parseLayoutText(layoutJSON(placement.layout));
      const {lanes}=buildDrivingMap(objects);
      const roads=objects.filter(o=>o.piece.startsWith("section-street"));
      assert.equal(roads.length,2);
      for(const [i,road] of roads.entries()) {
        const here=lanes.filter(l=>l.road===road.id);
        assert.equal(here.length,forward+backward);
        assert.equal(here.filter(l=>l.start.x<l.end.x).length,forward);
        assert.equal(here.filter(l=>l.next.length).length,i?backward:forward);
        for(const entry of here.filter(l=>l.next.length)) {
          const next=entry.next.map(k=>lanes[k]);
          const through=next.find(n=>Math.abs(n.end.z-entry.end.z)<1e-6);
          assert.ok(through,"must continue straight without moving laterally");
          if(join!=="continuous")assert.ok(through.next.some(k=>lanes[k].road===roads[1-i].id));
        }
      }
      if(join==="continuous")continue;
      const joint=objects.find(o=>o.piece.startsWith("junction-"));
      const spec=roadProfile(joint.piece);
      const incoming=spec.sockets.map(s=>s.traffic.inbound).filter(Boolean);
      const starts=profileLanePaths(joint,spec).map(([a])=>a.map(v=>v.toFixed(3)).join());
      assert.equal(new Set(starts).size,incoming.reduce((a,b)=>a+b,0));
      assert.deepEqual(streetControls(joint).map(c=>c.laneCount),incoming);
      assert.equal(joint.parts.filter(p=>p.color==="#eceadf").length,incoming.length);
      const count=incoming.reduce((a,b)=>a+b,0);
      assert.equal(controlFaces(joint).length,count);
      assert.equal(profileSignals(joint).filter(p=>p.piece==="downtown-signal-head"&&!p.repeater).length,count);
    }
});
