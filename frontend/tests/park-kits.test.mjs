import test from "node:test";
import assert from "node:assert/strict";
import { emptyLayout, layoutJSON, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { placeSceneKit } from "../src/worldBuilder/generation/sceneKits.ts";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { specimens } from "../src/worldBuilder/planting/verges.ts";

const place=id=>parseLayoutText(layoutJSON(placeSceneKit(emptyLayout("parks"),id,null,[165,3,-70],32).layout)).objects;
for(const id of ["park-fair","park-play"])test(id+" keeps editable equipment, palm varieties and shrub beds after rotation and save",()=>{
  const objects=place(id);
  const count=piece=>objects.filter(o=>o.piece===piece).length;
  assert.equal(count("stage-prop-10"),1);
  assert.equal(count("stage-prop-166"),6);
  assert.equal(count("park-big-top"),Number(id==="park-fair"));
  assert.equal(count("park-slide"),id==="park-fair"?1:2);
  assert.equal(count("park-monkey-bars"),count("park-slide"));
  assert.equal(count("plant-hedge-row"),4);
  for(const v of ["06","12","13"])assert.equal(count("plant-Gardenp"+v+"_1"),4);
  for(const v of [9,110])for(let i=1;i<=4;i++)assert.equal(count("plant-Garden"+v+"_"+i),1);
  const shrubs=specimens(objects,true);
  assert.ok(shrubs.some(p=>p.model.group==="Flowers"));
  assert.equal(new Set(objects.map(o=>o.id)).size,objects.length);
});
test("Lake drive keeps two closed directions, level water and a separate walk",()=>{
  const objects=place("park-lake");
  assert.equal(objects.filter(o=>o.name==="Shore promenade").length,1);
  const water=objects.filter(o=>o.piece==="excavated-water");
  assert.ok(water.length>0 && water.every(o=>o.position[1]===water[0].position[1] && !o.solid));
  const {lanes,junctions}=buildDrivingMap(objects);
  assert.equal(lanes.length,256);
  const unvisited=new Set(lanes.map((_,i)=>i));
  for(let direction=0;direction<2;direction++){
    const start=unvisited.values().next().value;
    let current=start;
    for(let i=0;i<128;i++){
      assert.ok(unvisited.delete(current));
      const lane=lanes[current];
      const a=junctions[lane.from], b=junctions[lane.to];
      assert.ok(Math.abs(a.y-b.y)<.09*Math.hypot(a.x-b.x,a.z-b.z));
      assert.equal(lane.next.length,1);
      current=lane.next[0];
    }
    assert.equal(current,start);
  }
  assert.equal(unvisited.size,0);
});
