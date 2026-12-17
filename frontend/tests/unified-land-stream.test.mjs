import assert from "node:assert/strict";
import test from "node:test";
import {applyRegionalLand, validRegionalAdmission} from "../src/net/regionalLand.ts";
import source from "../../avenlab-server/src/assets/blocks/binational_practice_colliders.json" with {type:"json"};

const layout=source.authored_layout;
const land=layout.objects.filter(o=>o.id.startsWith("binational-land-"));
const [a,b,c]=land;
const [road,water]=[layout.objects[0],layout.objects.at(-1)];
const map={map_id:source.map_id,map_revision:"revision",combat_world_id:5,
  regionalLand:{start:1,count:2,sequence:0},authored_layout:{...layout,objects:[road,a,b,water]}};
const d={world_id:5,map_revision:"revision",sequence:1,order:[b.id,c.id],added:[c]};

test("a crossing preserves the shared road, water, tile identities and authored order",()=>{
  const next=applyRegionalLand(map,d);
  assert.deepEqual(next.authored_layout.objects,[road,b,c,water]);
  assert.equal(next.authored_layout.objects[1],b);
  assert.deepEqual(map.authored_layout.objects,[road,a,b,water]);
  assert.equal(applyRegionalLand(next,d),next);
  const empty=applyRegionalLand(next,{...d,sequence:2,order:[],added:[]});
  assert.deepEqual(empty.authored_layout.objects,[road,water]);
  const back=applyRegionalLand(empty,{...d,sequence:3,order:[a.id,b.id],added:[a,b]});
  assert.deepEqual(back.authored_layout,map.authored_layout);
});
test("late rooms and revisions are ignored, incomplete or repeated terrain forces resync",()=>{
  for (const diff of [{world_id:6},{map_revision:"old"},{sequence:0}])
    assert.equal(applyRegionalLand(map,{...d,...diff}),map);
  for (const diff of [{sequence:2},{added:[]},{added:[b]},{added:[road]},{order:[b.id,b.id]},
    {order:[a.id,b.id]},{order:[water.id]},{order:undefined}])
    assert.equal(applyRegionalLand(map,{...d,...diff}),null);
  const legacy={...map,regionalLand:undefined};
  assert.equal(applyRegionalLand(legacy,d),legacy);
});

test("a damaged retained window cannot duplicate or strand terrain on return",()=>{
  const returning={...d,order:[a.id,c.id]};
  const damaged=[
    {...map,regionalLand:{...map.regionalLand,count:1}},
    {...map,regionalLand:{...map.regionalLand,start:2,count:0}},
    {...map,authored_layout:{...layout,objects:[road,a,a,water]}},
    {...map,authored_layout:{...layout,objects:[road,a,b,water,c]}},
  ];
  for(const current of damaged){
    const before=structuredClone(current);
    assert.ok(applyRegionalLand(current,returning)===null,"request a fresh admission");
    assert.deepEqual(current,before);
  }
});

test("a broken incoming grid requests readmission before evicting good ground",()=>{
  const original=structuredClone(map);
  for (const tile of [
    {...c,terrain:{...c.terrain,points:[]}},
    {...c,terrain:{...c.terrain,points:c.terrain.points.slice(1)}},
    {...c,terrain:{...c.terrain,points:c.terrain.points.map(()=>[0,0,0])}},
    {...c,position:[0,0]}, {...c,size:[1,0,1]}, {...c,yaw:90},
  ]) {
    assert.ok(applyRegionalLand(map,{...d,added:[tile]})===null,"reject damaged tile");
    assert.deepEqual(map,original);
  }
  assert.equal(applyRegionalLand(map,d).regionalLand.sequence,1);
});

test("a damaged sequence cannot mask a lost delivery or advance a fresh window",()=>{
  for (const sequence of [-1,.5,NaN,"0",Number.MAX_SAFE_INTEGER+1]) {
    const bad={...map,regionalLand:{...map.regionalLand,sequence}};
    assert.ok(applyRegionalLand(bad,d)===null);
    assert.ok(applyRegionalLand(map,{...d,sequence})===null);
  }
  assert.equal(applyRegionalLand(map,{...d,world_id:6,sequence:-1}),map);
});

test("a fresh regional window validates every tile before the first delta",()=>{
  const original=structuredClone(map);
  assert.ok(validRegionalAdmission(map));
  assert.ok(validRegionalAdmission({map_id:"harbor_loop"}));
  assert.ok(validRegionalAdmission({...map,regionalLand:{start:1,count:0,sequence:0},
    authored_layout:{...layout,objects:[road,water]}}));
  for (const change of [
    {map_id:"harbor_loop"}, {combat_world_id:undefined}, {map_revision:""},
    {authored_layout:undefined}, {regionalLand:null},
    {regionalLand:{start:1,count:2,sequence:1}},
    {regionalLand:{start:1,count:1,sequence:0}},
    {authored_layout:{...layout,objects:[road,a,a,water]}},
    {authored_layout:{...layout,objects:[road,a,{...b,terrain:{...b.terrain,points:[]}},water]}},
  ]) assert.equal(validRegionalAdmission({...map,...change}),false);
  assert.deepEqual(map,original);
  assert.ok(validRegionalAdmission({...map,authored_layout:layout,
    regionalLand:{start:layout.objects.indexOf(a),count:land.length,sequence:0}}));
});

test("a damaged tile outside the reconnect window cannot survive the next crossing",()=>{
  const damaged={...c,terrain:undefined};
  const snapshot={...map,authored_layout:{...layout,objects:[road,a,b,water,damaged]}};
  const before=structuredClone(snapshot);
  assert.equal(validRegionalAdmission(snapshot),false);
  assert.equal(applyRegionalLand(snapshot,d),null);
  assert.deepEqual(snapshot,before);
  const repaired=applyRegionalLand(map,d);
  assert.deepEqual(repaired.authored_layout.objects,[road,b,c,water]);
});

test("a retained global object cannot share an ID with an arriving terrain tile",()=>{
  // A global object's piece stays global even when its ID aliases a future tile.
  const alias={...layout.objects.find(o=>o.piece!=="terrain-grid"),id:c.id};
  const snapshot={...map,authored_layout:{...layout,objects:[alias,a,b,water]}};
  const original=structuredClone(snapshot);
  assert.ok(validRegionalAdmission(snapshot),"the first window has distinct identities");
  assert.equal(applyRegionalLand(snapshot,d),null);
  assert.deepEqual(snapshot,original);
  const collided={...snapshot,authored_layout:{...layout,objects:[alias,b,c,water]}};
  assert.equal(validRegionalAdmission(collided),false);
  const repaired=applyRegionalLand(map,d);
  assert.deepEqual(repaired.authored_layout.objects,[road,b,c,water]);
  assert.equal(repaired.regionalLand.sequence,1);
});

test("model receipts bind each ID to its original slot across terrain eviction and return",()=>{
  const models=layout.objects.filter(o=>o.model).slice(0,2);
  const snapshot={...map,regionalLand:{start:1,count:2,total:4,sequence:0},
    authored_layout:{...layout,objects:[models[0],a,b,models[1]]},
    regionalModels:{sources:[0,5],order:models.map(o=>o.id),sequence:0}};
  assert.ok(validRegionalAdmission(snapshot));
  const swapped={...snapshot.regionalModels,order:models.map(o=>o.id).reverse()};
  assert.equal(validRegionalAdmission({...snapshot,regionalModels:swapped}),false);
  const delta={...d,added:[],order:[],regional_models:{...snapshot.regionalModels,added:[],sequence:1}};
  const empty=applyRegionalLand(snapshot,delta);
  assert.deepEqual(empty.authored_layout.objects,models);
  assert.equal(empty.regionalLand.total,4);
  assert.equal(applyRegionalLand(snapshot,{...delta,regional_models:{...swapped,sequence:1}}),null);
  const restored=applyRegionalLand(empty,{...delta,sequence:2,added:[a,b],order:[a.id,b.id],
    regional_models:{...snapshot.regionalModels,added:[],sequence:2}});
  assert.deepEqual(restored.authored_layout.objects,snapshot.authored_layout.objects);
  for (const total of [1,3.5,Number.MAX_SAFE_INTEGER]) {
    assert.equal(validRegionalAdmission({...snapshot,regionalLand:{...snapshot.regionalLand,total}}),false);
  }
});

test("source-bound model admission reads only the selected model slot",()=>{
  const model=layout.objects.find(o=>o.model);
  let inactiveReads=0;
  const distant=Array.from({length:256},(_,index)=>({
    ...model,id:"distant-model-"+index,get model(){inactiveReads++;return model.model;},
  }));
  const snapshot={...map,regionalLand:{...map.regionalLand,total:4},
    authored_layout:{...layout,objects:[road,a,b,model,...distant]},
    regionalModels:{sources:[5],order:[model.id],sequence:0}};
  assert.ok(validRegionalAdmission(snapshot));
  assert.equal(inactiveReads,0);
  const unknown={sources:[5],order:["missing"],sequence:0};
  const legacy={...snapshot,regionalLand:map.regionalLand};
  assert.ok(validRegionalAdmission(legacy));
  assert.equal(validRegionalAdmission({...legacy,regionalModels:unknown}),false);
});

test("new model payloads prepare completely before the visible window commits",()=>{
  const models=layout.objects.filter(o=>o.model).slice(0,2);
  const snapshot={...map,regionalLand:{start:1,count:2,total:4,sequence:0},
    authored_layout:{...layout,objects:[models[0],a,b,models[1]]},
    regionalModels:{sources:[0],order:[models[0].id],sequence:0}};
  const receipt={sources:[5],order:[models[1].id],sequence:1,
    added:[{source:5,object:models[1]}]};
  const delta={...d,added:[],order:[a.id,b.id],regional_models:receipt};
  const committed=applyRegionalLand(snapshot,delta);
  assert.deepEqual(committed.regionalModels,receipt);
  assert.deepEqual(committed.authored_layout,snapshot.authored_layout);
  for (const regional_models of [
    {...receipt,added:undefined},
    {...receipt,added:[]},
    {...receipt,added:[{source:0,object:models[1]}]},
    {...receipt,added:[{source:5,object:models[0]}]},
    {...receipt,added:[{source:5,object:{...models[1],position:[1,2,3]}}]},
    {...receipt,added:[...receipt.added,...receipt.added]},
  ]) {
    const before=structuredClone(snapshot);
    assert.equal(applyRegionalLand(snapshot,{...delta,regional_models}),null);
    assert.deepEqual(snapshot,before,"failed preparation must retain the previous window");
  }
  const retained={sources:[0],order:[models[0].id],sequence:1,added:[]};
  assert.deepEqual(applyRegionalLand(snapshot,{...delta,regional_models:retained}).regionalModels,retained);
});

test("bounded model admission keeps source slots and swaps prepared payloads atomically",()=>{
  const models=layout.objects.filter(o=>o.model).slice(0,2);
  const inactive={...models[1]};
  delete inactive.model;
  const catalog=[{source:0,id:models[0].id},{source:5,id:models[1].id}];
  const snapshot={...map,regionalLand:{start:1,count:2,total:4,sequence:0},
    authored_layout:{...layout,objects:[models[0],a,b,inactive]},
    regionalModels:{sources:[0],order:[models[0].id],catalog,sequence:0}};
  assert.ok(validRegionalAdmission(snapshot));
  assert.equal(validRegionalAdmission({...snapshot,authored_layout:{...layout,
    objects:[models[0],a,b,models[1]]}}),false,"inactive model payload must stay omitted");

  const east={sources:[5],order:[models[1].id],catalog,sequence:1,
    added:[{source:5,object:models[1]}]};
  const transition={...east};
  delete transition.catalog;
  const moved=applyRegionalLand(snapshot,{...d,added:[],order:[a.id,b.id],regional_models:transition});
  assert.ok(moved);
  assert.equal(moved.authored_layout.objects[0].model,undefined);
  assert.deepEqual(moved.authored_layout.objects[3],models[1]);
  assert.deepEqual(moved.regionalModels,east);
  assert.ok(JSON.stringify(transition).length<JSON.stringify(east).length,
    "movement packets do not repeat the world-scale model catalog");

  const forgedCatalog=[...catalog];
  forgedCatalog[1]={...forgedCatalog[1],id:"changed-authored-id"};
  assert.equal(applyRegionalLand(snapshot,{...d,added:[],order:[a.id,b.id],
    regional_models:{...east,catalog:forgedCatalog}}),null,
  "a transition cannot replace immutable admission metadata");

  const changed={...models[1],position:[models[1].position[0]+1,...models[1].position.slice(1)]};
  assert.equal(applyRegionalLand(snapshot,{...d,added:[],order:[a.id,b.id],
    regional_models:{...east,added:[{source:5,object:changed}]}}),null,
  "changed placement must fail before the previous model window is replaced");

  const west={sources:[0],order:[models[0].id],catalog,sequence:2,
    added:[{source:0,object:models[0]}]};
  const returned=applyRegionalLand(moved,{...d,sequence:2,added:[],order:[a.id,b.id],regional_models:west});
  assert.deepEqual(returned.authored_layout.objects[0],models[0]);
  assert.equal(returned.authored_layout.objects[3].model,undefined);
  assert.deepEqual(returned.regionalModels,west);
});
