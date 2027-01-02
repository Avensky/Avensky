import test from "node:test";
import assert from "node:assert/strict";
import { palmRainbow } from "../src/world/palmRainbow.ts";
import { palmLampSites } from "../src/world/palmAvenue.ts";
import { plantPlacements } from "../src/world/palmPlacements.ts";
import { rainbowPoint } from "../src/worldBuilder/roads/palmRainbow.ts";
import profile from "../../avenlab-server/src/world/palmRainbow.json" with {type:"json"};
import fixtures from "../../avenlab-server/src/world/rainbowFixtures.json" with {type:"json"};

test("Rainbow lamp feet match the installed edge and exclude planting at every socket",t=>{
  const layers=palmRainbow();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  const lamps=palmLampSites(layers), plants=plantPlacements(layers);
  assert.equal(fixtures.lamps.length,7);
  assert.ok(plants.length);
  for(const [station,x,y,z] of fixtures.lamps){
    const row=profile.edge.find(r=>r[0]===station);
    assert.deepEqual(rainbowPoint(row,row[5]+row[7]+2.45,-.36),[x,y,z]);
    assert.equal(lamps.filter(p=>p.x===x && p.y===y && p.z===z).length,1);
    assert.ok(!plants.some(p=>Math.hypot(p.x-x,p.z-z)<.15));
  }
  const row=profile.edge.find(r=>r[0]===3927);
  assert.deepEqual(fixtures.stop,[...rainbowPoint(row,row[5],row[6]),row[3],row[4]]);
});
