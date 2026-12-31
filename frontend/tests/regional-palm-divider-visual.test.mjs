import test from "node:test";
import assert from "node:assert/strict";
import freeway from "../../avenlab-server/src/world/palmExit4.json" with {type:"json"};
import crossing from "../../avenlab-server/src/world/palmCrossing.json" with {type:"json"};
import {exit4Blocks} from "../src/world/palmExit4.ts";
import {northBridge} from "../src/world/palmStructure.ts";
import {samplePalm} from "../src/world/palmAvenue.ts";
import {elevation} from "../src/world/palmNorthGarden.ts";

// Inspect the actual concrete batch. A collider without visible concrete,
// a floating section or a missing far-tier segment should all fail.
function concrete(layers) {
  const points=new Map();
  for(const {layer,geometry} of layers) {
    if(layer===7) {
      const p=geometry.getAttribute("position");
      for(let i=0;i<p.count;i++) {
        const station=p.getZ(i);
        if(!points.has(station))points.set(station,[]);
        points.get(station).push([p.getX(i),p.getY(i)]);
      }
    }
    geometry.dispose();
  }
  return points;
}

function checkSection(mesh,[z,x,y,half]) {
  const section=mesh.get(Math.fround(z))??[];
  for(const sign of [-1,1]) {
    const face=x+sign*half;
    const at=h=>section.filter(([,v])=>Math.abs(v-y-h)<.002).map(([u])=>sign*(face-u));
    assert.ok(at(.12).some(d=>Math.abs(d)<.002),"foot at "+z);
    assert.ok(at(.42).some(d=>d>.05 && d<half),"bevel at "+z);
    assert.ok(at(1.02).some(d=>d>.10 && d<half),"crest at "+z);
  }
}

test("Both freeway detail levels cover each native divider station and meet the Palm guard",()=>{
  const blocks=[...exit4Blocks().values()];
  for(const full of [false,true]) {
    const mesh=concrete(blocks.flatMap(block=>block.build(full,false)));
    for(const row of freeway.divider) checkSection(mesh,row);
  }
  const connected=concrete(northBridge(true));
  checkSection(connected,freeway.divider[0]);
  const original=concrete(northBridge(false));
  const [z,x,y]=crossing.north.at(-1);
  const oldWall=mesh=>mesh.get(Math.fround(z))?.some(([u,v])=>
    Math.abs(u-x+8.95)<.002 && Math.abs(v-y-.19)<.002)??false;
  assert.ok(oldWall(original));
  assert.ok(!oldWall(connected),"remove the duplicate barrier on the inside shoulder");
});

test("The northbound shoulder follows the curved guard up to the first divider section",()=>{
  const [end]=freeway.divider[0];
  const lead=freeway.road.filter(tri=>tri.every(([,y,z])=>y<4 && z>=14460 && z<=end));
  const stations=[...new Set(lead.flat().map(p=>p[2]))].sort((a,b)=>a-b);
  assert.equal(stations[0],14460);
  assert.ok(stations.includes(14520),"retain the intermediate grade joint");
  assert.equal(stations.at(-1),end);
  const connected=concrete(northBridge(true));
  for(const z of stations) {
    const [,x,y]=samplePalm(crossing.north,z);
    const edge=x-8.95;
    const center=Math.min(...lead.flat().filter(p=>p[2]===z).map(p=>p[0]));
    const foot=connected.get(Math.fround(z))??[];
    assert.ok(foot.some(([u,v])=>Math.abs(u-center-.35)<.02 && v<y));
    for(const fraction of [.1,.5,.9]) {
      const h=elevation(lead,center+fraction*(edge-center),z);
      assert.ok(Math.abs(h-y)<.04,"paved taper at "+z);
    }
  }
});
