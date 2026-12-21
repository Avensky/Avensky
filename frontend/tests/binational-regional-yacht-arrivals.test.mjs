import assert from "node:assert/strict";
import test from "node:test";
import { emptyLayout, layoutJSON, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { geographicFrame } from "../src/worldBuilder/generation/geographicFrame.ts";
import { placeMaps, placesOnMap } from "../src/worldBuilder/generation/sanDiegoPlaces.ts";
import { previewRegionalYachtClub } from "../src/worldBuilder/generation/yachtClubSitePlacement.ts";
import { yachtArrivalSites, arrivalFirstGuestsAt, arrivalSampleAt } from "../src/worldBuilder/generation/yachtArrivalRehearsal.ts";
import { yachtClubLanding } from "../src/worldBuilder/generation/yachtClubLanding.ts";
import { useYachtArrivalPreview } from "../src/worldBuilder/state/yachtArrivalPreview.ts";

const siteId="southwestern-yacht-club";
const location=placesOnMap("binational_practice","Yacht clubs").find(s=>s.id===siteId);
const origin=geographicFrame(placeMaps.binational_practice).project(location.lon,location.lat);
const {x,z}=origin;
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));

function openShore() {
  const land=terrainPatch("shore","Dry club shore",[
    [[x-65,1,z-40],[x+65,1,z-40]],
    [[x-65,1,z+1],[x+65,1,z+1]],
  ],"#81946b","terrain-grid","grass");
  const bed=terrainPatch("bed","Open navigable seabed",[
    [[x-65,-4,z+1],[x+65,-4,z+1]],
    [[x-65,-4,z+100],[x+65,-4,z+100]],
  ],"#8b806b","terrain-grid","sand");
  const water=colliderBox("water","coastal-water-visual",
    [x,-.04,z+57],[180,.04,114],"#487f91",0,false);
  return {...emptyLayout("binational_practice"),ground:false,repeat:false,
    objects:[land,bed,water],groups:[]};
}
const created=()=>previewRegionalYachtClub(openShore(),"binational_practice",siteId).doc;

test("regional yacht arrivals share the full-size playback but animate guests at 1:8 scale",()=>{
  const doc=created(), before=layoutJSON(doc);
  const sites=yachtArrivalSites(doc);
  assert.equal(sites.length,1);
  const [site]=sites;
  assert.equal(site.scale,.125);
  assert.equal(site.boats.length,2);
  assert.equal(site.id,"geo-yacht-"+siteId+"-guest-dock");
  assert.equal(site.boats[0].piece,"stage-marina-stepped-glass-superyacht");
  assert.equal(site.boats[1].piece,"stage-yacht");
  assert.ok(site.visits[0].gone<site.visits[1].start,"the second arrival waits until the first departs");
  assert.ok(site.visits[0].walk.length>6 && site.visits[0].walk.length<20);
  const initial=arrivalSampleAt(site,0);
  assert.equal(initial.guests.length,0);
  assert.equal(initial.boats.length,2);
  assert.ok(dist(initial.boats[1].position,site.boats[1].position)<1e-5);
  const firstGuests=arrivalSampleAt(site,arrivalFirstGuestsAt(site));
  assert.ok(firstGuests.guests.length>=2);
  for(const guest of firstGuests.guests) {
    assert.ok(guest.position.every(Number.isFinite));
    assert.equal(guest.speed,1.45*.125);
  }
  const mid=arrivalSampleAt(site,site.visits[1].unload+1);
  assert.equal(mid.boats[0],null);
  assert.ok(mid.boats[1] && mid.guests.length>0);
  assert.ok(Math.hypot(mid.boats[1].position[0]-site.boats[0].position[0],
    mid.boats[1].position[2]-site.boats[0].position[2])<.01,
    "both yachts share the same horizontal berth, despite their different hull drafts");
  const finished=arrivalSampleAt(site,site.duration);
  assert.equal(finished.status,"Both yachts departed · 7 guests ashore");
  assert.deepEqual(finished.boats,[null,null]);
  assert.equal(finished.guests.length,0);
  assert.equal(layoutJSON(doc),before,"transient arrivals must not write keyframes into the saved world");
});
test("visiting yachts remain separated throughout the sequential berth rehearsal",()=>{
  const [site]=yachtArrivalSites(created());
  const radii=site.boats.map(b=>Math.hypot(b.size[0],b.size[2])/2);
  for(let t=0;t<=site.duration;t+=.35) {
    const {boats,guests}=arrivalSampleAt(site,t);
    if(boats.every(Boolean))
      assert.ok(dist(boats[0].position,boats[1].position)>radii[0]+radii[1],
        "visiting yachts must remain disjoint at t="+t);
    assert.ok(guests.length<=4 && guests.every(g=>g.position.every(Number.isFinite)));
  }
});
test("regional ramps connect different deck heights, survive save/reopen and have no floating passenger jumps",()=>{
  const doc=created(), reloaded=parseLayoutText(layoutJSON(doc));
  const [site]=yachtArrivalSites(reloaded);
  assert.ok(site);
  const ramps=site.visits.map(visit=>visit.walk.points);
  for (const points of ramps) {
    assert.ok(points.every(point=>point.every(Number.isFinite)));
    assert.ok(points.slice(1).every((point,i)=>dist(point,points[i])>0));
    assert.ok(Math.abs(points[1][1]-points[2][1])<.00001);
    assert.ok(Math.abs(points[3][1]-points[4][1])<.00001);
  }
  const high=reloaded.objects.find(o=>o.id==="geo-yacht-"+siteId+"-boat-ramp-high");
  const low=reloaded.objects.find(o=>o.id==="geo-yacht-"+siteId+"-boat-ramp-low");
  assert.ok(high.terrain && low.terrain);
  assert.equal(high.terrain.columns,2);
  assert.equal(low.terrain.columns,2);
  assert.equal(layoutJSON(reloaded),layoutJSON(doc));
});
test("disrupted boarding ramps, moved docks and new route obstacles disable the affected preview",()=>{
  const doc=created(), prefix="geo-yacht-"+siteId+"-";
  for(const suffix of ["boat-ramp-high","boat-ramp-low","gangway","guest-dock","cafe"]) {
    const deleted={...doc,objects:doc.objects.filter(o=>o.id!==prefix+suffix)};
    assert.equal(yachtArrivalSites(deleted).length,0,"must refuse missing "+suffix);
  }
  const moved={...doc,objects:doc.objects.map(o=>o.id===prefix+"boat-ramp-high"
    ? {...o,position:[o.position[0]+2,o.position[1],o.position[2]]}:o)};
  assert.equal(yachtArrivalSites(moved).length,0);
  const blocker=colliderBox("new-quay-fence","retaining-wall",
    [x,0,z+9.5],[5,2,1],"#736c65");
  const obstructed={...doc,objects:[...doc.objects,blocker]};
  assert.equal(yachtArrivalSites(obstructed).length,0,"a newly added solid fence must block the boat/guest path");
  assert.equal(yachtArrivalSites(doc).length,1);
});
test("regional boat movement never crosses dry channels or newly exposed shoals",()=>{
  const doc=created();
  const shallowBar=terrainPatch("unexpected-shoal","Shallow entrance bar",[
    [[x-9,-.1,z+38],[x+9,-.1,z+38]],
    [[x-9,-.1,z+42],[x+9,-.1,z+42]],
  ],"#96866a","terrain-grid","sand");
  assert.equal(yachtArrivalSites({...doc,objects:[...doc.objects,shallowBar]}).length,0,
    "the second yacht must not depart through the newly exposed sand bar");
  const shortWater={...doc,objects:doc.objects.map(o=>o.id==="water"
    ? {...o,position:[x,-.04,z+17.5],size:[180,.04,35]} : o)};
  assert.equal(yachtArrivalSites(shortWater).length,0,
    "a rehearsal must not sail a departing yacht beyond the modeled water surface");
  assert.equal(yachtArrivalSites(doc).length,1);
});
test("starting, scrubbing and stopping regional arrivals never modify saved club or history",()=>{
  const doc=created(), [site]=yachtArrivalSites(doc),saved=layoutJSON(doc);
  const store=useYachtArrivalPreview;
  store.getState().start(doc,site);
  assert.equal(store.getState().session.doc,doc);
  store.getState().seek(arrivalFirstGuestsAt(site));
  assert.ok(arrivalSampleAt(site,store.getState().session.clock.seconds).guests.length);
  store.getState().seek(site.duration+500);
  assert.equal(store.getState().session.clock.seconds,site.duration);
  store.getState().stop();
  assert.equal(store.getState().session,null);
  assert.equal(layoutJSON(doc),saved);
});
test("existing full-size yacht arrival cadence and rendered scale stay unchanged",()=>{
  const [site]=yachtArrivalSites(yachtClubLanding(17));
  assert.ok(site);
  assert.equal(site.scale,undefined);
  assert.equal(arrivalSampleAt(site,site.duration).status,"Both yachts departed · 7 guests ashore");
});
