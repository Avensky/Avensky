import assert from "node:assert/strict";
import test from "node:test";
import west from "../../avenlab-server/src/world/palmWest.json" with {type:"json"};
import medians from "../../avenlab-server/src/world/palmMedians.json" with {type:"json"};
import { samplePalm } from "../src/world/palmAvenue.ts";
import { palmWest } from "../src/world/palmWest.ts";
import { westSection } from "../src/world/palmWestSurface.ts";
import { palmSection } from "../src/worldBuilder/roads/streetSection.ts";

test("Early lefts on Palm have one white arrow, a dashed entry and solid queue line clear of the island",t=>{
  const layers=palmWest();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  const edge=palmSection.edge(0),center=palmSection.edge(-.5);
  for(const [name,dir,reach,full] of [["12th",-1,76,44],["11th",1,58.5,32.5],["10th",-1,58.5,32.5]]) {
    const {x,half}=west.junctions.find(j=>j.name===name);
    const end=half+(name==="11th"?5.5:6.4);
    const bed=medians.beds.find(rows=>rows[0][0]<x-dir*24 && rows.at(-1)[0]>x-dir*24);
    const stripes=[],arrow=[];
    for(const {layer,geometry} of layers) {
      if(layer!==3 && layer!==4)continue;
      const p=geometry.attributes.position;
      for(let i=0;i<p.count;i+=3) {
        if(Math.abs(x-p.getX(i))>reach+2)continue;
        const tri=[i,i+1,i+2].map(k=>{
          const u=p.getX(k),z=p.getZ(k);
          return {s:(x-u)*dir,d:(z-westSection(u)[2])*dir,u,z};
        });
        if(!tri.every(v=>Math.abs(v.d)<edge+.1))continue;
        assert.equal(layer,3,name+" no yellow median line");
        if(name!=="11th") {
          assert.ok(tri.every(v=>v.s>=end-.001),name+" no stop bar, crosswalk or mirrored bay");
        }
        if(!tri.every(v=>v.s>=end-.001 && v.s<=reach+.001))continue;
        for(const {u,z} of tri) {
          const [,,n,,s]=samplePalm(bed,u);
          assert.ok(dir<0?z<n:z>s,name+" white paint clears the raised curb at "+u);
        }
        if(tri.every(v=>Math.abs(v.d-edge)<.08)) {
          const stations=tri.map(v=>v.s);
          stripes.push([Math.min(...stations),Math.max(...stations)]);
        } else arrow.push(...tri);
      }
    }
    const painted=s=>stripes.some(([a,b])=>a<=s && s<=b);
    for(let s=end+.1;s<full;s+=.25)assert.ok(painted(s),name+" solid separator at "+s);
    for(let s=full+.25;s<reach;s+=.5)
      assert.equal(painted(s),(s-full)%4>=2,name+" entry dashes at "+s);
    // A single left-pointing tip reaches 1.49 m left of the centered stem.
    const tips=arrow.filter(v=>v.d<center-1.4);
    assert.equal(tips.length,1,name+" arrowhead count");
    assert.ok(arrow.every(v=>v.s<=full && v.d<center+.2),name+" turns left in the full bay");
    const base=arrow.filter(v=>v.s>tips[0].s+3).map(v=>v.d);
    assert.ok(Math.abs((Math.min(...base)+Math.max(...base))/2-center)<.002,name+" stem alignment");
  }
});
