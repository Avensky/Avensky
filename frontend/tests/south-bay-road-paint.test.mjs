import assert from "node:assert/strict";
import test from "node:test";
import catalog from "../src/worldBuilder/roads/southBayRoadSections.json" with { type:"json" };
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { cityAsphaltTerrain } from "../src/worldBuilder/roads/threeCityStreet.ts";
import { southBayAsphaltTerrain, southBayPaintSection } from "../src/worldBuilder/roads/southBayStreet.ts";
import { streetFinish } from "../src/worldBuilder/scene/streetSurface.ts";
import { cityRoadPaint } from "../src/worldBuilder/scene/cityRoadPaint.ts";

const entry=kind=>Object.entries(catalog.sections).find(([,section])=>section.kind===kind && section.offsets.length>3);
function road(kind) {
  const [id,section]=entry(kind), length=Math.max(60,section.offsets.length*14);
  const object=terrainPatch(id,kind,Array.from({length:section.offsets.length},(_,i)=>{
    const z=i/(section.offsets.length-1)*length;
    return [[-section.width/2,z*.04,z],[section.width/2,z*.04+.17,z]];
  }),"#515961","terrain-grid","firm");
  object.terrain.traffic=section.lanes.backward?"two-way":"one-way";
  return {object,section};
}
function supported(paint,object) {
  const surface=landSurvey([object]);let vertices=0;
  for(const points of [paint.white,paint.yellow])for(let i=0;i<points.length;i+=3) {
    const y=surface(points[i],points[i+2]);
    assert.notEqual(y,undefined,"paint remains within the actual resident pavement");
    assert.ok(Math.abs(points[i+1]-y-.026)<1e-7,"paint follows the collision diagonal on a banked road");vertices++;
  }
  assert.ok(vertices>20);
}

test("native South Bay streets, freeways and ramps select measured asphalt while aprons have no invented stripes",()=>{
  for(const kind of ["street","freeway","ramp","access"]) {
    const {object}=road(kind);assert.equal(streetFinish(object),"asphalt");assert.equal(cityAsphaltTerrain(object),true);
    assert.ok(southBayPaintSection(object));supported(cityRoadPaint([object]),object);
    const apron={...object,id:"south-bay-apron-test",terrain:{...object.terrain,traffic:"apron"}};
    assert.equal(streetFinish(apron),"asphalt");assert.equal(southBayPaintSection(apron),undefined);
    const paint=cityRoadPaint([apron]);assert.equal(paint.yellow.length+paint.white.length,0);
  }
});

test("one-way carriageways put yellow on the inside edge and retain their native lane count",()=>{
  for(const kind of ["freeway","ramp"]) {
    const {object,section}=road(kind),paint=cityRoadPaint([object]);
    const laneWidth=Math.min(3.65,section.width/section.lanes.forward);
    const edge=Math.min(section.width/2-.22,section.lanes.forward*laneWidth/2);
    const yellow=[];for(let i=0;i<paint.yellow.length;i+=3)yellow.push(paint.yellow[i]);
    assert.ok(yellow.every(x=>Math.abs(x+edge)<=.075001),"no two-way centreline through a one-way ramp");
    const offsets=new Set();for(let i=0;i<paint.white.length;i+=3)offsets.add(Math.round(paint.white[i]*1000)/1000);
    assert.ok([...offsets].some(x=>Math.abs(x-edge)<=.076));
    for(let lane=1;lane<section.lanes.forward;lane++) {
      const x=-section.lanes.forward*laneWidth/2+lane*laneWidth;
      assert.ok([...offsets].some(offset=>Math.abs(offset-x)<=.076));
    }
    if(kind==="ramp")assert.ok([...offsets].every(x=>Math.abs(x-edge)<=.076));
  }
});

test("two-way local roads have double yellow, same-direction dash separators and open junction ends",()=>{
  const {object,section}=road("street"),paint=cityRoadPaint([object]);
  const xs=[];for(let i=0;i<paint.yellow.length;i+=3)xs.push(paint.yellow[i]);
  assert.ok(xs.some(x=>x<-.05)&&xs.some(x=>x>.05));assert.ok(xs.every(x=>Math.abs(x)<=.205001));
  for(let i=2;i<paint.yellow.length;i+=3) if(section.first)
    assert.ok(paint.yellow[i]>=6-section.startStation-.001,"no marked cap across the street mouth");
});

test("paint follows edited native row geometry and rejects a stale row count",()=>{
  const {object}=road("freeway"),edited=structuredClone(object);
  edited.position=[250,19,-80];edited.size=edited.size.map((value,i)=>value*[1.2,2,.8][i]);edited.yaw=31;
  supported(cityRoadPaint([edited]),edited);
  const stale=structuredClone(edited);stale.terrain.points.splice(2,2);
  assert.equal(southBayPaintSection(stale),undefined);
  const paint=cityRoadPaint([stale]);assert.equal(paint.yellow.length+paint.white.length,0);
});

test("only the two reconciled native approach IDs extend the South Bay asphalt rule",()=>{
  const {object}=road("street");
  for(const id of ["bin-downtown-feeder-1","bin-ib-palm-0"]) {
    const native={...object,id};assert.equal(southBayAsphaltTerrain(native),true);assert.equal(streetFinish(native),"asphalt");
  }
  assert.equal(southBayAsphaltTerrain({...object,id:"bin-another-street-0"}),false);
  assert.equal(southBayAsphaltTerrain({...object,id:"bin-ib-palm-0",terrain:{...object.terrain,surface:"grass"}}),false);
});
