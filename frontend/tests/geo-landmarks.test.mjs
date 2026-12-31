import test from "node:test";
import assert from "node:assert/strict";
import { emptyLayout, parseLayout, partTransform } from "../src/worldBuilder/document/layoutDocument.ts";
import { geoLandmark } from "../src/worldBuilder/generation/geoLandmarks.ts";

test("each landmark has one solid foundation and keeps all of its trim inside the assigned rotated lot",()=>{
  for(const [width,depth,yaw] of [[24,21,37],[40,35,-55]]){
    const objects=["depot","tower","museum","plaza"].map(kind=>
      geoLandmark(kind,"landmark-"+kind,[13,7.5,-82],width,depth,yaw));
    const doc=parseLayout(JSON.parse(JSON.stringify({...emptyLayout("coastal_district"),objects})));
    assert.deepEqual(doc.objects,objects);
    for(const o of doc.objects){
      const base=partTransform(o,o.parts[0]);
      assert.ok(o.parts[0].solid && o.solid);
      assert.ok(base.position[1]-base.size[1]/2<o.position[1]-2);
      assert.ok(base.position[1]+base.size[1]/2>=o.position[1]);
      assert.ok(o.parts.some(p=>!p.solid));
      const c=Math.cos(base.yaw),s=Math.sin(base.yaw);
      for(const p of o.parts){
        const {position:[x,,z],size:[w,,d]}=partTransform(o,p);
        const dx=x-o.position[0],dz=z-o.position[2];
        assert.ok(Math.abs(c*dx-s*dz)+w/2<=width/2+1e-6,o.name);
        assert.ok(Math.abs(s*dx+c*dz)+d/2<=depth/2+1e-6,o.name);
        assert.ok(p.position[1]+(Math.abs(p.rise??0)+p.size[1])/2<=1,o.name);
      }
    }
  }
});

test("the station keeps its twin peaks and the crown keeps two roof slopes after compression",()=>{
  const depot=geoLandmark("depot","depot",[0,0,0],24,21,0);
  const peaks=depot.parts.filter(p=>p.position[1]>.95);
  assert.equal(peaks.length,2);
  assert.ok(peaks[0].position[0]<0 && peaks[1].position[0]>0);
  const tower=geoLandmark("tower","tower",[0,0,0],24,21,0);
  const slopes=tower.parts.filter(p=>p.solid && p.rise);
  assert.ok(slopes.some(p=>p.rise>0) && slopes.some(p=>p.rise<0));
});
