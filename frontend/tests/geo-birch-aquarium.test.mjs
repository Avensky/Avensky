import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { aquariumSite, aquariumTrim, hasAquariumHalls } from "../src/worldBuilder/generation/birchAquarium.ts";
import { makePieceObject, pieceById } from "../src/worldBuilder/document/layoutDocument.ts";
import { geo } from "../src/worldBuilder/generation/miniSanDiegoProjection.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { local } from "../src/worldBuilder/generation/miniSanDiegoDestinations.ts";
import { miniSanDiegoRoads, nearestSanDiegoRoad } from "../src/worldBuilder/generation/miniSanDiegoRoads.ts";
import { signNames, waterfrontSign } from "../src/worldBuilder/generation/waterfrontSigns.ts";
import { birchAquariumGeometry } from "../src/worldBuilder/scene/birchAquariumGeometry.ts";

const file = new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json",import.meta.url);
const {objects,groups} = JSON.parse(readFileSync(file)).authored_layout;
const item = objects.find(o=>o.id==="sd-birch-aquarium");
test("the named aquarium is seated in the surveyed bluff beside Torrey Road",()=>{
  const {x,z}=geo(-117.2506888,32.8658117), {w,d,yaw}=aquariumSite;
  assert.equal(item.position[0],x);assert.equal(item.position[2],z);
  assert.equal(groups.find(g=>g.id==="sd-places-scripps").objectIds.includes(item.id),true);
  const surface = landSurvey(objects), levels = surface.footprint(x,z,w,d,yaw);
  const base=item.parts[0], h=item.size[1];
  assert.equal(item.position[1],levels.high+.035);
  const low=item.position[1]+h*(base.position[1]-base.size[1]/2);
  assert.ok(low < levels.low);
  assert.ok(hasAquariumHalls(item));
  assert.equal(item.parts.filter(p=>p.solid!==false).length,4);
  assert.ok(!objects.some(o=>o.id==="sd-parcel-344"));
  const {paths}=miniSanDiegoRoads();
  for(const u of [-.5,0,.5]) for(const v of [-.5,0,.5]){
    const [px,pz]=local(aquariumSite,u*w,v*d), road=nearestSanDiegoRoad(paths,px,pz);
    assert.equal(road.path.id,"sd-torrey");
    assert.ok(road.distance-road.width/2 > 4);
  }
});

test("the entry, roof, lettering and whale court follow the building and honor edits",()=>{
  const catalog=pieceById("geo-birch-aquarium");
  assert.equal(catalog.category,"buildings");
  const copy=makePieceObject(catalog,"custom-aquarium","Aquarium",[71,4,35],120);
  assert.ok(hasAquariumHalls(copy));
  assert.notEqual(copy.parts[1],catalog.parts[1]);
  const transformed={...item, position:[80,12,45],yaw:12,size:[22,7,16]};
  assert.ok(hasAquariumHalls(transformed));
  assert.ok(!hasAquariumHalls({...item,parts:item.parts.filter((_,i)=>i!==2)}));
  const sign=waterfrontSign(transformed);
  assert.equal(signNames[sign.row], "Birch Aquarium at Scripps");
  assert.equal(waterfrontSign({...item,parts:item.parts.filter(p=>p!==sign.plate)}),undefined);
  const detail=aquariumTrim(item.parts);
  assert.deepEqual(detail.slice(0,item.parts.length),item.parts);
  assert.ok(detail.slice(item.parts.length).every(p=>p.solid===false));
  assert.ok(detail.some(p=>p.rise>0) && detail.some(p=>p.rise<0));
  const geometry=birchAquariumGeometry(), positions=geometry.getAttribute("position");
  assert.ok(geometry.index.count/3<1000);
  for(let i=0;i<positions.count;i++){
    assert.ok(Math.abs(positions.getX(i))<.5 && Math.abs(positions.getZ(i))<.5);
    assert.ok(positions.getY(i)>=0 && positions.getY(i)<1);
  }
  geometry.dispose();
});
