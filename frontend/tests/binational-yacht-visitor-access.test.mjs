import assert from "node:assert/strict";
import test from "node:test";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { emptyLayout, layoutJSON, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { geographicFrame } from "../src/worldBuilder/generation/geographicFrame.ts";
import { placeMaps, placesOnMap } from "../src/worldBuilder/generation/sanDiegoPlaces.ts";
import { previewRegionalYachtClub } from "../src/worldBuilder/generation/yachtClubSitePlacement.ts";
import { previewYachtClubVisitorAccess } from "../src/worldBuilder/generation/yachtClubVisitorAccess.ts";

const siteId="southwestern-yacht-club";
const venue=placesOnMap("binational_practice","Yacht clubs").find(s=>s.id===siteId);
const {x,z}=geographicFrame(placeMaps.binational_practice).project(venue.lon,venue.lat);
const prefix="geo-yacht-"+siteId+"-access";
function baseWorld(withStreet=true) {
  const land=terrainPatch("club-dry-shore","Continuous dry shore",[
    [[x-65,1,z-105],[x+65,1,z-105]],
    [[x-65,1,z+1],[x+65,1,z+1]],
  ],"#81946b","terrain-grid","grass");
  const bed=terrainPatch("club-seabed","Navigable sand bed",[
    [[x-65,-4,z+1],[x+65,-4,z+1]],
    [[x-65,-4,z+100],[x+65,-4,z+100]],
  ],"#94856a","terrain-grid","sand");
  const water=colliderBox("club-bay-water","coastal-water-visual",
    [x,-.04,z+57],[180,.04,114],"#477f90",0,false);
  const empty={...emptyLayout("binational_practice"),ground:false,repeat:false,
    objects:[land,bed,water],groups:[]};
  const club=previewRegionalYachtClub(empty,"binational_practice",siteId).doc;
  if (!withStreet) return club;
  // Real two-way traffic ribbon with an open end pointed at the visitor
  // entrance. Not an arbitrary visual line on the map.
  const street=terrainPatch("club-neighborhood-street","Local approach road",[
    [[x+7.5,1.07,z-95],[x+16.5,1.07,z-95]],
    [[x+7.5,1.07,z-42],[x+16.5,1.07,z-42]],
  ],"#44494a","terrain-grid","firm");
  street.terrain.traffic="two-way";
  return {...club,objects:[...club.objects,street]};
}
test("visitor access adds a genuinely connected two-way road and eight standard parking returns",()=>{
  const base=baseWorld(),saved=layoutJSON(base);
  const plan=previewYachtClubVisitorAccess(base,siteId);
  assert.equal(layoutJSON(base),saved,"preview does not touch the live layout");
  assert.equal(plan.base,base);
  assert.equal(plan.parkingSpaces,8);
  assert.equal(plan.roadName,"Local approach road");
  assert.ok(plan.doc.groups.some(g=>g.id===prefix&&g.parentId==="geo-yacht-"+siteId));
  assert.equal(plan.addedPieces.filter(o=>o.piece==="parking-bay").length,8);
  assert.equal(plan.addedPieces.filter(o=>o.piece==="garage-apron").length,1);
  const curb=plan.addedPieces.find(o=>o.id===prefix+"-pickup-curb");
  assert.equal(curb.name,"Passenger pickup and drop-off curb");
  assert.ok(plan.addedPieces.some(o=>o.id===prefix+"-passenger-walk"&&o.terrain?.surface==="firm"));
  const graph=buildDrivingMap(plan.doc.objects);
  const links=graph.lanes.filter(l=>l.road.startsWith(prefix+"-visitor-"));
  assert.ok(links.length>=2);
  assert.ok(links.some(l=>l.next.some(i=>graph.lanes[i].road==="club-neighborhood-street")));
  const savedDoc=parseLayoutText(layoutJSON(plan.doc));
  assert.equal(savedDoc.objects.length,base.objects.length+plan.addedPieces.length);
  assert.equal(savedDoc.groups.find(g=>g.id===prefix).objectIds.length,plan.addedPieces.length);
});
test("the planner does not fake a road where no drivable, open street endpoint exists",()=>{
  assert.throws(()=>previewYachtClubVisitorAccess(baseWorld(false),siteId),
    /No nearby open ground-level road end/);
  const base=baseWorld();
  const road=base.objects.find(o=>o.id==="club-neighborhood-street");
  // A visually paved apron cannot be mistaken for a drivable lane socket.
  const noTraffic={...road,terrain:{...road.terrain,traffic:"apron"}};
  assert.throws(()=>previewYachtClubVisitorAccess({
    ...base,objects:base.objects.map(o=>o.id===road.id?noTraffic:o)
  },siteId),/No nearby open ground-level road end/);
});
test("previews refuse visitor parking obstructions or invalid supporting terrain",()=>{
  const base=baseWorld();
  const building=colliderBox("neighbor-cafe","city-building",[x+27,1,z-24],[7,5,9],"#8b7765");
  building.name="Existing restaurant";
  assert.throws(()=>previewYachtClubVisitorAccess(
    {...base,objects:[...base.objects,building]},siteId),/Existing restaurant/);
  const barrier=colliderBox("street-barrier","retaining-wall",[x+12,1,z-29],[5,2,4],"#8b7765");
  barrier.name="Road blockade";
  assert.throws(()=>previewYachtClubVisitorAccess(
    {...base,objects:[...base.objects,barrier]},siteId),/Road blockade/);
  const dry=base.objects.find(o=>o.id==="club-dry-shore");
  const tooShort=terrainPatch(dry.id,dry.name,[
    [[x-65,1,z-105],[x+65,1,z-105]],
    [[x-65,1,z-34],[x+65,1,z-34]],
  ],dry.color,"terrain-grid","grass");
  assert.throws(()=>previewYachtClubVisitorAccess({
    ...base,objects:base.objects.map(o=>o.id===dry.id?tooShort:o)
  },siteId),/No level land|contiguous|dry/);
});
test("the access is idempotent and protects prior club moorings and saved routes",()=>{
  const base=baseWorld(),original=base.objects.map(o=>o.id);
  const once=previewYachtClubVisitorAccess(base,siteId);
  assert.deepEqual(once.doc.objects.slice(0,base.objects.length).map(o=>o.id),original);
  assert.throws(()=>previewYachtClubVisitorAccess(once.doc,siteId),/already exists/);
  assert.ok(once.doc.objects.some(o=>o.id==="geo-yacht-"+siteId+"-guest-yacht"));
  assert.ok(once.doc.objects.some(o=>o.id==="geo-yacht-"+siteId+"-waiting-yacht"));
  assert.equal(layoutJSON(base),layoutJSON(baseWorld()));
});
