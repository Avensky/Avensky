import assert from "node:assert/strict";
import test from "node:test";
import { emptyLayout, layoutJSON, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { landscapeRoad } from "../src/worldBuilder/generation/lakeAster.ts";
import { previewMobilityStop } from "../src/worldBuilder/generation/mobilityStopRegistration.ts";
import { authoredMobilityStops } from "../src/store/missions/mobilityStopContract.ts";

const street=()=>{
  const item=terrainPatch("local-open-street","Local neighborhood street",[
    [[-4.5,1,-40],[4.5,1,-40]],
    [[-4.5,1,0],[4.5,1,0]],
  ],"#55575c","terrain-grid","firm");
  item.terrain.traffic="two-way";
  return item;
};
const base=()=>({...emptyLayout("binational_practice"),ground:false,repeat:false,
  groups:[{id:"district-services",kind:"district",parentId:null,name:"Shops and community",objectIds:[]}],
  objects:[street()],
});
function parts() {
  const mk=(key,piece,position,size,solid=true)=>colliderBox(key,piece,position,size,"#c6bbb0",0,solid);
  return {
    curb:mk("unattached-curb","sidewalk",[9,1,25],[1.5,.11,7.2]),
    walk:terrainPatch("unattached-pedestrian-walk","Foot route",[
      [[9,1,25],[10.5,1,25]],
      [[9,1,30],[10.5,1,30]],
    ],"#c0afa0","terrain-grid","firm"),
    layby:mk("unattached-layby","garage-apron",[18,1,26],[9,.22,13]),
    "bay-0":mk("unattached-bay","parking-bay",[18,1,26],[2.9,.02,5.3],false),
    approachRoads:landscapeRoad([[0,1,0],[0,1,28]],"unattached",()=>"Service road"),
  };
}
test("new venue stop can be registered without editing map terrain or source roads",()=>{
  const draft=base(),original=layoutJSON(draft);
  const plan=previewMobilityStop(draft,"district-services","north-entrance",parts());
  assert.equal(layoutJSON(draft),original);
  assert.equal(plan.stop.id,"mobility-stop-v1-north-entrance");
  assert.equal(plan.stop.position[0],9);
  assert.equal(plan.doc.objects.length,draft.objects.length+plan.addedPieces.length);
  assert.equal(plan.doc.groups.find(g=>g.id===plan.id).parentId,"district-services");
  assert.ok(plan.addedPieces.some(o=>o.id.endsWith("approach-road-0")));
  assert.deepEqual(authoredMobilityStops(parseLayoutText(layoutJSON(plan.doc))),[plan.stop]);
  assert.throws(()=>previewMobilityStop(plan.doc,"district-services","north-entrance",parts()),/already exists/);
});
test("invalid, ungrouped, disconnected or too-close authoring attempts never change the draft",()=>{
  const draft=base(),saved=layoutJSON(draft);
  assert.throws(()=>previewMobilityStop(draft,"wrong-district","north",parts()),/valid destination district/);
  assert.throws(()=>previewMobilityStop(draft,"district-services","Capital Letters",parts()),/stable lowercase/);
  assert.throws(()=>previewMobilityStop(draft,"district-services","north",{...parts(),approachRoads:[]}),/one to eight/);
  const wrongType=parts();wrongType.curb.piece="garage-apron";
  assert.throws(()=>previewMobilityStop(draft,"district-services","north",wrongType),/do not satisfy|Invalid/);
  const far=parts();
  far.approachRoads=landscapeRoad([[500,1,0],[500,1,28]],"bad",()=>"Disconnected");
  assert.throws(()=>previewMobilityStop(draft,"district-services","north",far),/do not satisfy|not connected/);
  assert.equal(layoutJSON(draft),saved);
});
