import assert from "node:assert/strict";
import test from "node:test";
import { buildStreetBlock,streetPresets } from "../src/worldBuilder/generation/streetBlock.ts";
import { previewStreetBlock } from "../src/worldBuilder/generation/placeStreetBlock.ts";
import { emptyLayout,layoutJSON,parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { roadProfile } from "../src/worldBuilder/roads/roadProfiles.ts";
import { streetSection,streetStandards } from "../src/worldBuilder/roads/streetSection.ts";
import { streetControls } from "../src/worldBuilder/roads/streetControls.ts";

const base=streetPresets[0].recipe;
const empty=()=>emptyLayout("binational_practice");
const modes=["none","parallel","diagonal"];
test("All 72 curb and lane combinations preserve cycling, walking and loading clearances",()=>{
  for(const lanes of [2,4,6,8])for(const bikes of [false,true])
    for(const left of modes)for(const right of modes){
      const recipe={...base,lanes,bikes,left,right,reserve:"bus",length:110,blocks:1};
      const plan=buildStreetBlock(recipe),section=streetSection(recipe);
      const road=roadProfile(plan.objects[0].piece);
      assert.ok(Math.abs(road.width-2*section.half)<1e-6);
      assert.equal(road.lanes,lanes);
      assert.equal(plan.objects.filter(o=>o.id.startsWith("bike-")).length,bikes?4:0);
      if(bikes)assert.ok(section.bikeOutside-section.bikeInside>=streetStandards.bike);
      for(const side of [-1,1]) {
        const {mode,curb}=section.side(side);
        const bays=plan.objects.filter(o=>o.piece==="parking-bay" && Math.sign(o.position[0])===side);
        assert.equal(bays.length>0,mode!=="none");
        for(const bay of bays) {
          const a=bay.yaw*Math.PI/180;
          const half=(i,j)=>(Math.abs(Math.cos(a))*bay.size[i]+Math.abs(Math.sin(a))*bay.size[j])/2;
          assert.ok(Math.abs(bay.position[0])-half(0,2)>section.half);
          assert.ok(Math.abs(bay.position[0])+half(0,2)<curb);
          assert.ok(Math.abs(bay.position[2])-half(2,0)>=9-1e-6);
          assert.ok(!bay.solid && bay.parts.every(p=>!p.solid));
        }
      }
    }
});

test("T, cross and continuous joins keep directed transfers on both sides after rotate and reopen",()=>{
  for(const join of ["tee-left","tee-right","cross","continuous"]) for(const lanes of [2,4,6,8]){
    const recipe={...base,join,lanes,bikes:true,control:"minor-stop",left:"diagonal",right:"parallel"};
    const plan=buildStreetBlock(recipe);
    const p=previewStreetBlock(empty(),plan,null,[26,5,70],37);
    assert.ok(!p.previewOnly);
    const saved=parseLayoutText(layoutJSON(p.layout));
    const map=buildDrivingMap(saved.objects);
    const exits=map.lanes.filter(l=>l.next.some(i=>map.lanes[i].road!==l.road));
    for(const i of [0,1]) {
      const id=saved.objects.filter(o=>o.piece.startsWith("section-street"))[i].id;
      assert.equal(exits.filter(l=>l.road===id).length,lanes/2);
    }
    const corners=plan.objects.filter(o=>o.name==="Flush curved corner");
    assert.equal(corners.length,join==="continuous"?0:join==="cross"?4:2);
    if(join==="continuous")continue;
    const joint=plan.objects.find(o=>o.piece.startsWith("junction-"));
    const stops=streetControls(joint);
    assert.equal(stops.length,join==="cross"?2:1);
    if(join!=="cross")assert.equal(Math.sign(stops[0].anchor[0]),join==="tee-right"?1:-1);
  }
});

test("All presets are reproducible, fit as a group and handle the longest six-block plan",()=>{
  for(const {recipe} of streetPresets) {
    const plan=buildStreetBlock(recipe);
    assert.deepEqual(plan,buildStreetBlock(JSON.parse(JSON.stringify(recipe))));
    assert.equal(plan.objects.length,new Set(plan.objects.map(o=>o.id)).size);
    const longest=buildStreetBlock({...recipe,blocks:6,length:180,left:"diagonal",right:"diagonal"});
    const p=previewStreetBlock(empty(),longest,null,[5,3,0],0);
    assert.equal(p.previewOnly,undefined);
    assert.equal(p.layout.groups.length,1);
  }
});
test("Corrupt stored settings cannot generate an invalid block",()=>{
  for(const key of Object.keys(base)) {
    const partial={...base};delete partial[key];
    assert.throws(()=>buildStreetBlock(partial),key);
  }
  for(const length of [NaN,Infinity,39,181])assert.throws(()=>buildStreetBlock({...base,length}));
});
