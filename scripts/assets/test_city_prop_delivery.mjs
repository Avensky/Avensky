import test from "node:test";
import assert from "node:assert/strict";
import {cityPropDelivery} from "./city_prop_delivery.mjs";

test("request aliases share declared bytes but fail independently; a node affects only its consumers",()=>{
  const props=[["a",["first","alternate"],1],["b",["first"],2],["c",["alias"],1],["d",["absent"],1]]
    .map(([id,urls,node])=>({kind:"prop",id:"stage-prop-"+id,urls,node}));
  const maps=["west","east"].map(map_id=>({map_id,authored_layout:{
    objects:props.map(p=>({id:p.id,piece:p.id,parts:[{solid:false}]})),
  }}));
  const records=["first","alias","alternate"].map(url=>({url,size:64,sha256:(url==="alternate"?"b":"a").repeat(64)}));
  const report=cityPropDelivery(maps,props,records);
  assert.equal(report.placements,8);
  assert.equal(report.declaredBytes,64);
  assert.equal(report.missing.length,2);
  const [first,alias]=report.failures;
  assert.deepEqual([first.placements,alias.placements],[4,2]);
  assert.deepEqual(first.nodes,[{node:1,placements:2},{node:2,placements:2}]);
  assert.deepEqual(first.consumers.map(c=>c.preflightAlternate),["alternate",null,"alternate",null]);
  assert.ok(first.consumers.every(c=>c.cityProxy && c.authoredParts===1));
  const outage=cityPropDelivery(maps,props,records.filter(r=>r.url!=="first"));
  assert.deepEqual(outage.failures.map(f=>[f.url,f.placements]),[["alternate",2],["alias",2]]);
  assert.equal(outage.missing.length,4);
  assert.equal(outage.declaredBytes,128);
});

test("the saved city props select individual nodes in one delivered collection",()=>{
  const report=cityPropDelivery();
  assert.deepEqual(report.missing,[]);
  assert.equal(report.failures.length,1);
  const [pack]=report.failures;
  assert.equal(pack.declaredBytes,50388424);
  assert.equal(report.declaredBytes,pack.declaredBytes);
  assert.equal(pack.placements,70);
  assert.equal(pack.pieces,29);
  assert.equal(pack.nodes.reduce((sum,r)=>sum+r.placements,0),pack.placements);
  assert.ok(pack.consumers.every(c=>c.cityProxy && c.authoredParts>0 && c.preflightAlternate===null));
});
