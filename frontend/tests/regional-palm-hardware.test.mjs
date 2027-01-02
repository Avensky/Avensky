import assert from "node:assert/strict";
import test from "node:test";
import crossing from "../../avenlab-server/src/world/palmCrossing.json" with {type:"json"};
import exit from "../../avenlab-server/src/world/palmExit4.json" with {type:"json"};
import lead from "../../avenlab-server/src/world/palmDividerLead.json" with {type:"json"};
import {dividerLead} from "../src/worldBuilder/roads/dividerLead.ts";

test("Native guard follows every rendered divider approach joint",()=>{
  const edge=crossing.north.map(([z,x,y])=>[x-8.95,y,z]);
  const expected=dividerLead(edge,exit.divider).map(({center,grade,station})=>
    [center,grade,station].map(value=>Math.round(value*10000)/10000));
  assert.deepEqual(lead,expected);
});
