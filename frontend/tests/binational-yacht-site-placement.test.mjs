import assert from "node:assert/strict";
import test from "node:test";
import { emptyLayout, layoutJSON, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { geographicFrame } from "../src/worldBuilder/generation/geographicFrame.ts";
import { placeMaps, placesOnMap } from "../src/worldBuilder/generation/sanDiegoPlaces.ts";
import {
  previewRegionalYachtClub, regionalClubHeadings, regionalClubOffsets,
} from "../src/worldBuilder/generation/yachtClubSitePlacement.ts";

const clubId="southwestern-yacht-club";
const site=placesOnMap("binational_practice","Yacht clubs").find(item=>item.id===clubId);
const origin=geographicFrame(placeMaps.binational_practice).project(site.lon,site.lat);
const [x,z]=[origin.x,origin.z];

function draft() {
  const land=terrainPatch("authored-shore","Authored shore",[
    [[x-65,1,z-40],[x+65,1,z-40]],
    [[x-65,1,z+1],[x+65,1,z+1]],
  ],"#829569","terrain-grid","grass");
  const bed=terrainPatch("authored-seabed","Surveyed navigable bed",[
    [[x-65,-4,z+1],[x+65,-4,z+1]],
    [[x-65,-4,z+100],[x+65,-4,z+100]],
  ],"#8b806b","terrain-grid","sand");
  const water=colliderBox("harbor-water","coastal-water-visual",
    [x,-.04,z+57],[180,.04,114],"#497f92",0,false);
  return {...emptyLayout("binational_practice"),ground:false,repeat:false,
    objects:[land,bed,water],groups:[]};
}
function rotatedDraft() {
  const land=terrainPatch("authored-shore","Authored shore",[
    [[x-42,1,z-65],[x+2,1,z-65]],
    [[x-42,1,z+65],[x+2,1,z+65]],
  ],"#829569","terrain-grid","grass");
  const bed=terrainPatch("authored-seabed","Surveyed navigable bed",[
    [[x+1,-4,z-65],[x+100,-4,z-65]],
    [[x+1,-4,z+65],[x+100,-4,z+65]],
  ],"#8b806b","terrain-grid","sand");
  const water=colliderBox("harbor-water","coastal-water-visual",
    [x+57,-.04,z],[114,.04,180],"#497f92",0,false);
  return {...emptyLayout("binational_practice"),ground:false,repeat:false,objects:[land,bed,water],groups:[]};
}

test("regional club authoring previews full-size sources at 1:8 scale without modifying the draft",()=>{
  const base=draft(), before=layoutJSON(base);
  const result=previewRegionalYachtClub(base,"binational_practice",clubId,0,0);
  assert.equal(layoutJSON(base),before);
  assert.equal(result.base,base);
  assert.equal(result.doc.map_id,base.map_id);
  assert.ok(result.addedPieces.length>=10 && result.addedPieces.length<=20);
  assert.equal(result.doc.objects.length,base.objects.length+result.addedPieces.length);
  assert.deepEqual(result.anchor,[x,1,z]);
  assert.ok(result.addedPieces.some(o=>o.piece==="pier" && o.name.toLowerCase().includes("visiting yacht")));
  const guest=result.addedPieces.find(o=>o.id===result.id+"-guest-yacht");
  const waiting=result.addedPieces.find(o=>o.id===result.id+"-waiting-yacht");
  assert.ok(guest && waiting);
  assert.ok(guest.size[0]>0 && guest.size[0]<15,"superyacht is 1:8 scale, not full-size");
  assert.ok(Math.hypot(guest.position[0]-waiting.position[0],guest.position[2]-waiting.position[2])>15);
  const saved=parseLayoutText(layoutJSON(result.doc));
  assert.deepEqual(saved.groups.find(g=>g.id===result.id).objectIds,result.addedPieces.map(o=>o.id));
  assert.deepEqual(base.objects,draft().objects,"original modeled terrain and water have not been rewritten");
});
test("rotating a yacht club correctly changes its geographic approach and permits manual offsets",()=>{
  const base=rotatedDraft();
  const east=previewRegionalYachtClub(base,"binational_practice",clubId,90,0);
  const shifted=previewRegionalYachtClub(base,"binational_practice",clubId,90,4);
  assert.ok(east.addedPieces.every(o=>o.position.every(Number.isFinite)));
  assert.ok(Math.abs(shifted.anchor[0]-east.anchor[0]-4)<1e-7);
  assert.ok(Math.abs(shifted.anchor[2]-east.anchor[2])<1e-7);
  assert.equal(layoutJSON(base),layoutJSON(rotatedDraft()));
});
test("invalid, stale, non-club, and duplicate site requests cannot change a document",()=>{
  const base=draft(), saved=layoutJSON(base);
  for(const id of ["unknown-club","balboa-park-golf-course","oceanside-yacht-club"])
    assert.throws(()=>previewRegionalYachtClub(base,"binational_practice",id),id==="oceanside-yacht-club"?/No modeled land|No navigable|not continuously watered|too steep/:/Choose a yacht club/);
  assert.throws(()=>previewRegionalYachtClub(base,"mini_san_diego",clubId),/matching San Diego/);
  assert.throws(()=>previewRegionalYachtClub(base,"binational_practice",clubId,45),/listed shoreline heading/);
  assert.throws(()=>previewRegionalYachtClub(base,"binational_practice",clubId,0,99),/listed shoreline heading/);
  const placed=previewRegionalYachtClub(base,"binational_practice",clubId).doc;
  assert.throws(()=>previewRegionalYachtClub(placed,"binational_practice",clubId),/already has an authored location/);
  const installed={...base,objects:[...base.objects,colliderBox("bin-marina-sdyc-quay","pier",[x,0,z],[2,1,3])]};
  assert.throws(()=>previewRegionalYachtClub(installed,"binational_practice","sd-yacht-club"),/already modeled/);
  assert.equal(layoutJSON(base),saved);
});
test("shoreline preflight refuses missing water, obstruction and nearly full live maps",()=>{
  const base=draft();
  const noWater={...base,objects:base.objects.filter(o=>o.piece!=="coastal-water-visual")};
  assert.throws(()=>previewRegionalYachtClub(noWater,"binational_practice",clubId),/No navigable authored water/);
  const barrier=colliderBox("shop-blocker","city-building",[x,.05,z+8],[5,2,5],"#867969");
  barrier.name="Existing shop";
  const blocked={...base,objects:[...base.objects,barrier]};
  assert.throws(()=>previewRegionalYachtClub(blocked,"binational_practice",clubId),/Existing shop/);
  const crowded={...base,objects:[...base.objects,...Array.from({length:2040},(_,i)=>({
    ...colliderBox("background-"+i,"coastal-water-visual",[x+3000+i,0,z+3000],[1,.04,1],"#497f92",0,false)
  }))]};
  assert.throws(()=>previewRegionalYachtClub(crowded,"binational_practice",clubId),/free live pieces/);
});
test("water depth must clear the native yacht hulls, not merely display ocean water",()=>{
  const base=draft();
  const shallow={...base,objects:base.objects.map(o=>o.id==="authored-seabed"
    ? terrainPatch("authored-seabed","Shallow bar",[
        [[x-65,-.1,z+1],[x+65,-.1,z+1]],
        [[x-65,-.1,z+100],[x+65,-.1,z+100]],
      ],"#8b806b","terrain-grid","sand") : o)};
  assert.throws(()=>previewRegionalYachtClub(shallow,"binational_practice",clubId),/too shallow/);
});
test("editor-supported heading and offset controls stay bounded",()=>{
  assert.deepEqual([...regionalClubHeadings],[0,90,180,270]);
  assert.deepEqual([...regionalClubOffsets],[-12,-8,-4,0,4,8,12]);
});
