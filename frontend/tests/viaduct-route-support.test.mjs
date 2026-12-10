import assert from "node:assert/strict";
import test from "node:test";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { bindDeckPanel } from "../src/navigation/lanes/viaductLaneSurface.ts";
import { measureRoutes, panelSurvey, surveyRoute } from "../../scripts/validation/viaduct-route-support.mjs";

test("saved ring and both directed crossings stay supported through trimmed lanes and turns", () => {
  const {sha256,routes}=measureRoutes();
  assert.equal(sha256,"0674d0f34114d3777361a21dead12a10d71b5bbd3f83a84a36680d30a6fed277");
  // Rounded baseline ceilings, not design limits. Allow improvements.
  for (const [name,lanes,limit] of [["ring",97,.001],["eastbound",58,.028],["westbound",58,.024]]) {
    const {straight,turns,...route}=routes[name];
    assert.equal(route.lanes,lanes);
    assert.ok(route.lengthM>(name==="ring" ? 4100 : 2100));
    assert.ok(straight.samples>5500 && turns.samples>4000);
    assert.equal(straight.gaps,0);
    assert.ok(straight.worst.errorM<1e-6,JSON.stringify(straight.worst));
    assert.ok(turns.worst.errorM<=limit,JSON.stringify(turns.worst));
    assert.ok(turns.gaps<=(name==="westbound" ? 2 : 0),JSON.stringify(turns.firstGap));
    assert.equal(turns.otherPanels.length,turns.gaps);
    for (const probe of turns.otherPanels) {
      assert.equal(probe.from,"inner-viaduct-chord-0");
      assert.equal(probe.to,"inner-viaduct-west-approach");
      assert.ok(Math.abs(probe.candidates["inner-viaduct-ring-4"]-probe.y)<.001,JSON.stringify(probe));
    }
  }
});

// Synthetic stacked roadway. The raised side strips are never drivable faces.
function deck(y) {
  const section=terrainPatch("deck","Deck",[0,10].map(z=>
    [[-4,y+1,z],[-2,y,z],[2,y,z],[4,y+1,z]]),"#111111","terrain-grid","firm");
  const panel=[0,10].flatMap(z=>[-2,2].map(x=>({x,y,z})));
  return {section,panel};
}

test("a lane bound to another level or parapet cannot satisfy deck identity", () => {
  const {section,panel}=deck(0);
  const at=panelSurvey(section,panel);
  assert.equal(at(0,2),0);
  assert.equal(at(3,2),undefined);
  assert.throws(()=>panelSurvey(section,deck(8).panel),/Unmatched panel/);
  section.solid=false;
  assert.throws(()=>panelSurvey(section,panel),/Missing physical/);
});

test("a lifted GPS endpoint is measured even with a valid panel binding", () => {
  const {section,panel}=deck(0);
  const lane={road:"deck",start:{x:0,y:0,z:1},end:{x:0,y:.12,z:9}};
  bindDeckPanel(lane,panel);
  const sections=new Map([["deck",section]]);
  const result=surveyRoute({lanes:[lane]},sections,[0]);
  assert.equal(result.straight.worst.errorM,.12);
  assert.throws(()=>surveyRoute({lanes:[lane]},sections,[]),/No route/);
});
