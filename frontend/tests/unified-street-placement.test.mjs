import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { emptyLayout, layoutJSON, makePieceObject, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { createScope, scopeObjects } from "../src/worldBuilder/document/layoutScopes.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { placeStreetBlock, previewStreetBlock } from "../src/worldBuilder/generation/placeStreetBlock.ts";
import { roadProfile } from "../src/worldBuilder/roads/roadProfiles.ts";

const empty=()=>emptyLayout("binational_practice");
const zero=[0,0,0];
function template(lanes=2,bikes=false) {
  const profile=roadProfile("section-street-"+lanes+(bikes?"-cycle":""));
  const slab=makePieceObject(profile.piece,"center","Street",[0,-profile.pavement,0],0);
  const bay=colliderBox("parking","garage-apron",[profile.width/2+3.1,-.2,0],[6.2,.2,24]);
  const walk=colliderBox("walk","sidewalk",[profile.width/2+7.5,0,0],[2.6,.15,36]);
  return {name:"Diagonal parking",objects:[slab,bay,walk]};
}
function offset(x,y,z,angle=35) {
  const a=angle*Math.PI/180;
  return [18+x*Math.cos(a)+z*Math.sin(a),y+2,-5-x*Math.sin(a)+z*Math.cos(a)];
}

for (const lanes of [2,4,6,8]) for (const bikes of [false,true])
test(lanes+" lanes"+(bikes?" with bikes":"")+" snap and stay connected after rotating, saving and reopening",()=>{
  const block=template(lanes,bikes);
  const district=createScope(empty(),{kind:"district",name:"Test street",parentId:null,id:"district"});
  const first=placeStreetBlock(district,block,"district",offset(0,0,0),35);
  const before=layoutJSON(first.layout);
  const next=previewStreetBlock(first.layout,block,first.groupId,offset(.1,.3,35.7),34,2);
  assert.equal(next.previewOnly,undefined);
  assert.equal(next.snapped,true);
  assert.equal(next.yaw,35);
  next.origin.forEach((v,i)=>assert.ok(Math.abs(v-offset(0,0,36)[i])<1e-6));
  assert.equal(layoutJSON(first.layout),before);
  const saved=parseLayoutText(layoutJSON(next.layout),district.map_id);
  assert.deepEqual(saved,next.layout);
  assert.equal(saved.groups.length,2);
  assert.equal(next.groupId,first.groupId);
  assert.equal(saved.groups.at(-1).kind,"block");
  assert.deepEqual(scopeObjects(saved,first.groupId),saved.objects);
  assert.equal(saved.objects.length,6);
  const graph=buildDrivingMap(saved.objects);
  const connected=graph.lanes.filter(l=>l.next.some(j=>graph.lanes[j].road!==l.road));
  assert.equal(connected.length,lanes);
  assert.equal(new Set(connected.map(l=>l.road)).size,2);
});

test("different lane counts, high roads and interior joins never attract a block",()=>{
  const block=template(), base=placeStreetBlock(empty(),block,null,zero).layout;
  for (const [plan,position] of [[template(4),[0,0,36.3]],[block,[0,5,36.3]]]) {
    const next=previewStreetBlock(base,plan,null,position,0,2);
    assert.equal(next.snapped,false);
    assert.deepEqual(next.origin,position);
  }
  const long={...block,objects:[...block.objects,...block.objects.map(o=>({...o,position:[o.position[0],o.position[1],36]}))]};
  const overlap=previewStreetBlock(base,long,null,[0,0,.1],0,2);
  assert.equal(overlap.snapped,false);
  assert.match(overlap.previewOnly.reason,/overlaps/);
});

test("manual contact checks both sides of a T and the lane count before opening a join",()=>{
  const block=template(2);
  const tee=roadProfile("junction-tee-stop-2");
  const junction=makePieceObject(tee.piece,"tee","T junction",[0,-tee.pavement,0],0);
  const asBase={...empty(),objects:[junction]};
  const span=tee.piece.size[2]/2+18;
  const north=placeStreetBlock(asBase,block,null,[0,0,-span-.4],0,2);
  assert.equal(north.snapped,true);
  assert.deepEqual(north.origin,[0,0,-span]);
  assert.throws(()=>placeStreetBlock(asBase,block,null,[0,0,span],0,2),/open street end/);
  const wrong=template(4);
  assert.throws(()=>placeStreetBlock(asBase,wrong,null,[0,0,-span],0,2),/matching lanes/);
  const crossing=placeStreetBlock(empty(),block,null,zero).layout;
  assert.throws(()=>placeStreetBlock(crossing,wrong,null,[0,0,36],0,2),/matching lanes/);
  assert.throws(()=>placeStreetBlock(crossing,template(2,true),null,[0,0,36],0,2),/matching lanes/);
});

test("rotated street, curb parking and walk stay clear of existing objects even at the same level",()=>{
  const plan=template();
  for (const x of [0,6,12]){
    const obstruction=colliderBox("existing","garage-apron",offset(x,-.35,4),[.45,.35,.6]);
    const doc={...empty(),objects:[obstruction]};
    const result=previewStreetBlock(doc,plan,null,offset(0,0,0),35);
    assert.match(result.previewOnly.reason,/overlaps existing/);
    assert.equal(result.layout,doc);
    assert.equal(result.previewOnly.objects.length,plan.objects.length);
    assert.throws(()=>placeStreetBlock(doc,plan,null,offset(0,0,0),35),/overlaps existing/);
  }
  const room={...empty(),objects:[
    colliderBox("behind","building",offset(6,0,16),[1,4,1],"#777777",35),
    colliderBox("bridge","floor",offset(6,5,0),[30,.3,20],"#777777",35),
    colliderBox("paint","lane-paint",offset(0,.01,0),[1,.03,1],"#eeffdd",35,false),
  ]};
  assert.equal(placeStreetBlock(room,plan,null,offset(0,0,0),35).objects.length,3);
});

test("terrain that rises into a parking strip blocks placement, flat supporting grass remains usable",()=>{
  const plan=template();
  for (const height of [0,.8]) {
    const grass=terrainPatch("land","Ground",[[[5,0,0],[5,0,6]],[[7,height,0],[7,height,6]]],"#6a9053","terrain-grid","grass");
    const result=previewStreetBlock({...empty(),objects:[grass]},plan,null,zero);
    assert.equal(!!result.previewOnly,height>0);
  }
});

test("non-solid water blocks a ground street while marked coastal land supports it",()=>{
  const plan=template();
  const wet=colliderBox("wetland","coastal-water-visual",[0,-1,4],[8,1,6],"#7777aa",0,false);
  assert.throws(()=>placeStreetBlock({...empty(),objects:[wet]},plan,null,zero),/wetland/);
  const land=colliderBox("land","coastal-land",[0,-1,4],[8,1,6]);
  assert.equal(placeStreetBlock({...empty(),objects:[land]},plan,null,zero).objects.length,3);
});

test("live layout budget gives a read-only overlay without dropping pieces or raising the cap",()=>{
  const base=JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/binational_practice_colliders.json",import.meta.url))).authored_layout;
  const before=JSON.stringify(base);
  const position=[Math.max(...base.objects.map(o=>o.position[0]+o.size[0]+o.size[2]))+100,0,0];
  const result=previewStreetBlock(base,template(6),null,position);
  assert.match(result.previewOnly.reason,/collision shapes/);
  assert.equal(result.layout,base);
  assert.equal(result.objects.length,3);
  assert.deepEqual(result.objects,result.previewOnly.objects);
  assert.equal(JSON.stringify(base),before);
  assert.throws(()=>placeStreetBlock(base,template(6),null,position),/collision shapes/);
});

test("invalid coordinates and incorrect ownership never create a candidate layout",()=>{
  for (const [pos,angle,radius] of [[[0,NaN,0],0,2],[zero,Infinity,2],[zero,0,-1]]) {
    assert.throws(()=>previewStreetBlock(empty(),template(),null,pos,angle,radius),/position/);
  }
  const first=placeStreetBlock(empty(),template(),null,zero);
  const second=placeStreetBlock(first.layout,template(),first.groupId,[0,0,36]);
  const doc=createScope(second.layout,{id:"house",kind:"building",name:"House",parentId:second.groupId});
  assert.throws(()=>previewStreetBlock(doc,template(),"house",[0,0,72]),/Select a block/);
  assert.throws(()=>previewStreetBlock(doc,template(),"missing",[0,0,72]),/existing geographic/);
});
