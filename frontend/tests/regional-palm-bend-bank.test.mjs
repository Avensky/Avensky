import test from "node:test";
import assert from "node:assert/strict";
import plan from "../../avenlab-server/src/world/palmExit4.json" with {type:"json"};
import survey from "../src/worldBuilder/roads/i5BendBank.json" with {type:"json"};
import {bankRows,bendBank} from "../src/worldBuilder/roads/i5BendBank.ts";
import {exit4PlantHeight} from "../src/world/palmExit4Surface.ts";
import {coronadoPlanting} from "../src/world/coronadoPlanting.ts";

test("The D24 verge joins the existing shoulder and tapers to both seats",()=>{
  const rows=bankRows(survey);
  assert.equal(rows.length,49);
  const terrain=plan.soil.slice(0,-266);
  bendBank(terrain);
  assert.deepEqual(terrain,plan.soil);
  for(const [i,row] of rows.entries()) {
    if(!i || i===rows.length-1)assert.deepEqual(row[0],row[3]);
    if(i>=6 && i<=42)assert.deepEqual(row.slice(1).map(p=>p[1]),survey[i].slice(5));
  }
  assert.throws(()=>bendBank([]),/Resurvey/);
});

test("The bend uses rooted catalog placements away from the merge",()=>{
  const sites=coronadoPlanting().filter(p=>p.z<15280);
  assert.ok(sites.length>=30);
  for(const {x,z} of sites)assert.ok(Number.isFinite(exit4PlantHeight(x,z)));
});
