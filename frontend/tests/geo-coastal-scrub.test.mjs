import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fittedLayout } from "../src/world/fittedLayout.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { excavationRun } from "../src/worldBuilder/generation/excavationProfile.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { coastalPlanting, plantingGround } from "../src/worldBuilder/generation/coastalPlanting.ts";
import { coastalScrub } from "../src/worldBuilder/generation/coastalScrub.ts";
import { geo, landCoverAt } from "../src/worldBuilder/generation/miniSanDiegoGeo.ts";
import { geographicTreeCanopy } from "../src/worldBuilder/scene/geographicTreeCanopy.ts";

const file=new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json",import.meta.url);
const {objects}=fittedLayout(JSON.parse(readFileSync(file)).authored_layout);

test("a hiker in the Torrey bluffs sees dry-ground chaparral away from roadbeds; a return visit reproduces it",()=>{
  const ground=plantingGround(objects), flowers=coastalPlanting(objects,ground);
  const scrub=coastalScrub(ground,flowers), {x,z}=geo(-117.256,32.921);
  const bluff=scrub(x,z,64,260);
  assert.ok(bluff.length>85 && bluff.length<=260);
  assert.deepEqual(new Set(bluff.map(p=>p.species)),new Set(["chamise","laurel-sumac"]));
  assert.ok(bluff.some(p=>!ground.atRoadMargin(p.x,p.z) && landCoverAt(p.x,p.z)===20));
  for(const p of bluff){
    assert.equal(p.y,ground.surface(p.x,p.z));
    assert.ok(!ground.blocked(p.x,p.y,p.z,.72*p.size));
  }
  const sea=geo(-117.30,32.85);
  assert.deepEqual(scrub(sea.x,sea.z,64,260),[]);
  assert.deepEqual(scrub(x,z,64,260),bluff);
  assert.ok(scrub(x,z,54,110).length<=110);
});

test("shrubs regenerate around the actual trail triangles and keep growing beside a curved tread",()=>{
  const {x,z}=geo(-117.256,32.921);
  const soil=terrainPatch("test-hill","Open scrub",[
    [[x-72,9,z-72],[x+72,9,z-72]],[[x-72,9,z+72],[x+72,9,z+72]]],"#759658");
  const trail=terrainPatch("new-hiking-trail","Curved trail",[
    [[x-48,9.02,z-24],[x-46,9.02,z-26]],
    [[x-9,9.02,z+7],[x-7,9.02,z+5]],
    [[x+42,9.02,z-7],[x+40,9.02,z-9]]
  ],"#a18c69","terrain-grid","dirt");
  trail.terrain.trail=true;
  const original=coastalScrub(plantingGround([soil]),[])(x,z,52,2000);
  const ground=plantingGround([soil,trail]), next=coastalScrub(ground,[])(x,z,52,2000);
  assert.ok(next.length<original.length);
  assert.ok(next.some(p=>p.x>x-42 && p.x<x+38 && p.z>z-21 && p.z<z+4));
  assert.ok(next.every(p=>!ground.blocked(p.x,p.y,p.z,.72*p.size)));
});

test("two wind-ready shrub forms share the public foliage atlas and fit the streamed crown clearances",()=>{
  for(const kind of ["chamise","laurel-sumac"]){
    const mesh=geographicTreeCanopy(kind,"middle"), vertices=mesh.getAttribute("position");
    const uv=mesh.getAttribute("uv"), flex=mesh.getAttribute("leafFlex");
    assert.ok(mesh.index.count/3<=200);
    assert.ok(Array.from(flex.array).some(n=>n>.8));
    for(let i=0;i<vertices.count;i++){
      assert.ok(Math.hypot(vertices.getX(i),vertices.getZ(i))<.72);
      assert.ok(uv.getX(i)>=0 && uv.getX(i)<=1 && uv.getY(i)>=0 && uv.getY(i)<=1);
    }
    mesh.dispose();
  }
});

test("median planting stays inside the raised turf, clear of the noses and the palm trunks",()=>{
  const flowers=coastalPlanting(objects);
  const beds=objects.filter(o=>o.piece==="parkway-planting-bed");
  assert.ok(beds.length>=3);
  for(const bed of beds){
    const grew=flowers.filter(p=>p.road===bed.id);
    assert.ok(grew.length>=2, bed.id);
    const a=bed.yaw*Math.PI/180;
    for (const p of grew) {
      const dx=p.x-bed.position[0], dz=p.z-bed.position[2];
      assert.ok(Math.abs(dx*Math.cos(a)-dz*Math.sin(a))+.30 < bed.size[0]/2);
      assert.ok(Math.abs(dx*Math.sin(a)+dz*Math.cos(a)) < bed.size[2]/2-1.58);
      assert.equal(p.y,bed.position[1]+bed.size[1]+.018);
      assert.ok(objects.filter(o=>o.piece==="coastal-feather-palm").every(o=>Math.hypot(p.x-o.position[0],p.z-o.position[2])>.9));
    }
  }
  const garden=objects.find(o=>o.id==="sd-valley-roundabout-island");
  assert.ok(garden);
  const island=flowers.filter(p=>p.road==="sd-valley-roundabout");
  assert.ok(island.length>12);
  assert.ok(island.every(p=>Math.hypot(p.x-garden.position[0],p.z-garden.position[2]) < 6.7));
});


test("the open turning aprons and circulating pavement remain completely clear of streamed shrubs",()=>{
  const ground=plantingGround(objects), flowers=coastalPlanting(objects,ground);
  const scrub=coastalScrub(ground,flowers);
  const paving=objects.filter(o=>o.terrain?.traffic);
  const contains=landSurvey(paving);
  const bulbs=paving.filter(o=>o.terrain.traffic==="apron");
  assert.equal(bulbs.length,2);
  for(const b of bulbs){
    const [cx,y,cz]=b.position;
    assert.ok(ground.blocked(cx,y,cz,.6));
    const nearby=scrub(cx,cz,42,500);
    for(const plant of nearby){
      const clearance=1.44*plant.size;
      assert.equal(contains.footprint(plant.x,plant.z,clearance,clearance,0),undefined);
    }
  }
});

test("mature trees along the La Jolla descent are rooted on the slope with clear crowns across the roadway",()=>{
  const ground=landSurvey(objects);
  const trees=objects.filter(o=>o.id.startsWith("scene-sd-tree-summit-canopy-"));
  assert.ok(trees.length>=4 && trees.length<=7);
  assert.deepEqual(new Set(trees.map(o=>o.piece)),new Set(["stage-tree-oak-1","stage-tree-sycamore"]));
  const roads=objects.filter(o=>o.id.startsWith("sd-summit-road-")).map(o=>({deck:excavationRun(o),width:o.size[o.parts[0].rise?2:0]}));
  for(const t of trees){
    const [x,y,z]=t.position, crown=Math.max(t.size[0],t.size[2])/2;
    assert.ok(t.size[1]>=24 && t.size[1]<=30);
    assert.ok(Math.abs(ground(x,z)-y)<.1);
    const setbacks=roads.map(({deck:{a,b},width})=>{
      const dx=b[0]-a[0], dz=b[2]-a[2];
      const fraction=Math.min(1,Math.max(0,((x-a[0])*dx+(z-a[2])*dz)/(dx*dx+dz*dz)));
      return Math.hypot(x-a[0]-dx*fraction,z-a[2]-dz*fraction)-width/2-crown;
    });
    const nearest=Math.min(...setbacks);
    assert.ok(nearest>.44 && nearest<15,t.id+" clearance "+nearest);
  }
});
