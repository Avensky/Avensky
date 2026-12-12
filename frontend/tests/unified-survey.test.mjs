import test from "node:test";
import assert from "node:assert/strict";
import atlas from "../src/worldBuilder/generation/unifiedDistrictAtlas.json" with {type:"json"};
import map from "../../avenlab-server/src/assets/blocks/binational_practice_colliders.json" with {type:"json"};
import {districtSurvey,districtReferences} from "../src/worldBuilder/generation/unifiedSurvey.ts";
import {coastalScrub} from "../src/worldBuilder/generation/coastalScrub.ts";
import {plantingGround} from "../src/worldBuilder/generation/coastalPlanting.ts";
import * as survey from "../src/worldBuilder/generation/binationalGeo.ts";

test("district and landmark references stay inside the unified frame, with no guessed lake coordinates",()=>{
  const ids=new Set(atlas.districts.map(d=>d.id));
  const {west,east,north,south}=survey.region.bounds;
  for(const id of Object.keys(districtReferences)){
    assert.ok(ids.has(id));
    for(const s of districtSurvey(id)){
      assert.ok(s.x>=west && s.x<=east && s.z>=north && s.z<=south);
      assert.deepEqual(s.sector,[Math.floor(s.x/512),Math.floor(s.z/512)]);
      assert.ok(s.y===null || Number.isFinite(s.y));
    }
  }
  assert.ok(districtSurvey("la_jolla").some(s=>s.name==="Mount Soledad"));
  assert.ok(districtSurvey("tijuana").some(s=>s.name==="El Soler"));
  assert.deepEqual(districtSurvey("lake_aster"),[]);
});

test("regional scrub follows the correct survey, avoids water and pavement, and survives a return trip",()=>{
  const ground=plantingGround(map.authored_layout.objects,true);
  const scrub=coastalScrub(ground,[],survey);
  const {x,z}=survey.region.project(-117.256,32.921);
  const plants=scrub(x,z,88,110);
  assert.ok(plants.length>0 && plants.length<=110);
  for(const p of plants){
    assert.equal(ground.surface(p.x,p.z),p.y);
    assert.equal(survey.waterAt(p.x,p.z),false);
    assert.ok([10,20,30].includes(survey.landCoverAt(p.x,p.z)));
    assert.equal(ground.blocked(p.x,p.y,p.z,.72*p.size),false);
  }
  const ocean=survey.region.project(-117.35,32.80);
  assert.deepEqual(scrub(ocean.x,ocean.z,88,110),[]);
  assert.deepEqual(scrub(x,z,88,110),plants);
});
