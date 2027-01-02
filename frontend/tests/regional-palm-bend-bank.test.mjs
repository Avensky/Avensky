import trunks from "../../avenlab-server/src/world/i5Trunks.json" with {type:"json"};
import test from "node:test";
import assert from "node:assert/strict";
import plan from "../../avenlab-server/src/world/palmExit4.json" with {type:"json"};
import survey from "../src/worldBuilder/roads/i5BendBank.json" with {type:"json"};
import {bankRows,bendBank,exitBankRows} from "../src/worldBuilder/roads/i5BendBank.ts";
import {exit4PlantHeight} from "../src/world/palmExit4Surface.ts";
import {coronadoPlanting} from "../src/world/coronadoPlanting.ts";

test("The D24 verge joins the existing shoulder and tapers to both seats",()=>{
  const rows=bankRows(survey);
  assert.equal(rows.length,49);
  const terrain=plan.soil.slice(0,-502);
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
  assert.ok(sites.filter(p=>p.x>7280).length>=20);
  assert.ok(sites.filter(p=>p.x<7280).length>=20);
  for(const {x,z} of sites)assert.ok(Number.isFinite(exit4PlantHeight(x,z)));
});

test("The west bank falls away without an intervening ridge beside Exit 4",()=>{
  const west=exitBankRows();
  assert.equal(west.length,44);
  for(const row of west){
    const sign=Math.sign(row[3][1]-row[0][1]);
    for(let i=1;i<row.length;i++){
      assert.ok(row[i][0]<=row[i-1][0]);
      assert.ok(sign*(row[i][1]-row[i-1][1])>=0);
    }
  }
});

test("Both slopes have tall sycamores, two palm sizes and low flowering groups",()=>{
  const roots=[];
  const record=kind=>([x,y,z],height,flower)=>roots.push({x,y,z,height,kind:flower?"flower":kind});
  const garden={replay:(_seed,_instances,paint)=>paint(),tree:record("tree"),palm:record("palm"),bush:record("bush")};
  for(const site of coronadoPlanting().filter(p=>p.z<15280))site.draw(null,garden,true);
  for(const east of [false,true]){
    const side=roots.filter(p=>(p.x>7280)===east);
    assert.ok(side.some(p=>p.kind==="tree" && p.height>10));
    assert.ok(side.some(p=>p.kind==="palm" && p.height>=9.4));
    assert.ok(side.some(p=>p.kind==="palm" && p.height<9.4));
    assert.ok(side.filter(p=>p.kind==="flower").length>=18);
    for(const p of side)assert.equal(p.y,exit4PlantHeight(p.x,p.z));
  }
  assert.equal(new Set(roots.map(p=>p.x+"/"+p.z)).size,roots.length);
});

test("Every Exit 4 canopy has one native trunk at its grounded foot",()=>{
  const roots=[];
  const save=flag=>([x,y,z],height)=>roots.push([x,y,z,height,flag]);
  const garden={replay:(_seed,_instances,paint)=>paint(),tree:save(0),palm:save(1),bush(){}};
  for(const site of coronadoPlanting())site.draw(null,garden,true);
  assert.equal(roots.length,34);
  assert.equal(trunks.length,roots.length);
  for(const root of roots){
    const matches=trunks.filter(row=>row.every((value,i)=>Math.abs(value-root[i])<.001));
    assert.equal(matches.length,1,JSON.stringify(root));
  }
});
