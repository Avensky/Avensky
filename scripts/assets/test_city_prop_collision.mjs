import test from "node:test";
import assert from "node:assert/strict";
import {comparePropParts,cityPropCollision} from "./city_prop_collision.mjs";

const box={shape:"box",position:[0,.5,0],size:[1,1,1]};
const grade={...box,rise:.5};
const panel={...box,shape:"wedge"};

test("reordering and appearance preserve a multiset of active part shapes",()=>{
  const template={parts:[box,grade,box,panel]};
  const placement={solid:true,parts:[panel,{...box,rise:0,color:"#876543"},grade,box,{...grade,solid:false}]};
  assert.deepEqual(comparePropParts(template,placement),{defaultActive:4,placedActive:4,missing:[],added:[]});
  placement.parts[3]={...box,position:[.25,.5,0]};
  assert.deepEqual(comparePropParts(template,placement),{defaultActive:4,placedActive:4,missing:[2],added:[3]});
});

test("signed grades, primitive shapes and independent masks affect coverage",()=>{
  const a={parts:[box,grade,panel]},b={parts:[box,{...grade,rise:-.5},{...panel,shape:"deck"}]};
  assert.deepEqual(comparePropParts(a,b),{defaultActive:3,placedActive:3,missing:[1,2],added:[1,2]});
  assert.deepEqual(comparePropParts(a,{...b,solid:false}),{defaultActive:3,placedActive:0,missing:[0,1,2],added:[]});
  assert.deepEqual(comparePropParts(a,{parts:[box,{...grade,solid:false},panel]}).missing,[1]);
});

test("an unregistered staged prop is actionable without treating other kit pieces as city props",()=>{
  const map={map_id:"fixture",authored_layout:{objects:[
    {id:"missing",piece:"stage-prop-unknown"},{id:"road",piece:"road-straight"},
  ]}};
  const [row]=cityPropCollision([map]);
  assert.equal(row.placements,0);
  assert.deepEqual(row.unknown,[{id:"missing",piece:"stage-prop-unknown"}]);
});

test("saved parasols preserve one active pole and benches replace a single stock box",()=>{
  const rows=cityPropCollision();
  assert.equal(rows.length,20);
  assert.equal(rows.reduce((n,r)=>n+r.placements,0),70);
  assert.equal(rows.reduce((n,r)=>n+r.activeParts,0),119);
  assert.equal(rows.reduce((n,r)=>n+r.passThrough,0),1);
  assert.deepEqual(rows.flatMap(r=>r.unknown),[]);
  const overrides=rows.flatMap(r=>r.overrides);
  assert.equal(overrides.length,7);
  for (const p of overrides) {
    assert.deepEqual(p.missing,[0]);
    assert.deepEqual(p.added,p.piece==="stage-prop-203"?[0]:[0,1,2,3]);
  }
});
