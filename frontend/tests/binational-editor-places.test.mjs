import assert from "node:assert/strict";
import test from "node:test";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { geographicFrame } from "../src/worldBuilder/generation/geographicFrame.ts";
import { placeMaps, placesOnMap, locateSanDiegoPlace } from "../src/worldBuilder/generation/sanDiegoPlaces.ts";

const golfIds=["torrey-pines","mission-bay","balboa-park","mission-trails","coronado","chula-vista"].map(name=>name+"-golf-course");
const draft=(map_id,objects=[])=>({map_id,objects});

test("each native survey includes its local golf facilities and only the regional map reaches Oceanside",()=>{
  const oceanside="oceanside-yacht-club";
  for(const map of ["binational_practice","mini_san_diego"]) {
    const courses=placesOnMap(map,"Golf courses");
    assert.deepEqual(courses.map(site=>site.id).sort(),[...golfIds].sort());
    const clubs=placesOnMap(map,"Yacht clubs").map(site=>site.id);
    assert.ok(clubs.includes("coronado-cays-yacht-club"));
    assert.equal(clubs.includes(oceanside),map==="binational_practice");
    assert.equal(Boolean(locateSanDiegoPlace(draft(map),map,"Yacht clubs",oceanside)),map==="binational_practice");
  }
});

test("unknown maps, stale draft IDs and sites outside the requested category have no focus target",()=>{
  const regional=draft("binational_practice");
  for(const map of ["harbor_gate","missing-map","constructor"]) {
    assert.deepEqual(placesOnMap(map,"Golf courses"),[]);
    assert.equal(locateSanDiegoPlace(draft(map),map,"Golf courses",golfIds[0]),undefined);
  }
  assert.equal(locateSanDiegoPlace(regional,"mini_san_diego","Golf courses",golfIds[0]),undefined);
  assert.equal(locateSanDiegoPlace(regional,"binational_practice","Yacht clubs",golfIds[0]),undefined);
  assert.equal(locateSanDiegoPlace(regional,"binational_practice","Golf courses","removed-venue"),undefined);
});

test("the editor focus uses the active draft's graded ground and tracks a change in surface elevation",()=>{
  for(const map of ["mini_san_diego","binational_practice"]) {
    const category="Golf courses",site=placesOnMap(map,category).find(p=>p.id==="balboa-park-golf-course");
    const {x,z}=geographicFrame(placeMaps[map]).project(site.lon,site.lat);
    const slope=terrainPatch("clubhouse-grade","Club entrance",
      [[[x-4,24,z-4],[x+4,32,z-4]],[[x-4,24,z+4],[x+4,32,z+4]]],"#798656","terrain-grid","grass");
    function inspect(objects){return locateSanDiegoPlace(draft(map,objects),map,category,site.id);}
    const target=inspect([slope]);
    assert.equal(target.name,site.name);
    assert.ok(target.radius>0);
    assert.deepEqual(target.center,[x,28,z]);
    const lowered={...slope,position:[slope.position[0],slope.position[1]-12,slope.position[2]]};
    assert.deepEqual(inspect([lowered]).center,[x,16,z]);
    assert.deepEqual(inspect([]).center,[x,0,z]);
  }
});
