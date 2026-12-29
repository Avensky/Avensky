import assert from "node:assert/strict";
import test from "node:test";
import { referenceNames, streetAt, streetLabels, streetReference } from "../src/ui/Minimap/streetReference.ts";

test("street references preserve source parts and frame all vertices on portrait and landscape maps", () => {
  for (const [width,height] of [[310,418], [626,227], [980,375]]) {
    for (const name of ["", "district", ...referenceNames]) {
      const view = streetReference(name,width/height);
      const unit = view.range / Math.min(width,height);
      for (const line of view.lines) {
        if (name === "district") assert.equal(line.deck,false);
        if (name && name !== "district") assert.equal(line.name,name);
        assert.equal(line.d.split("M").length,2);
        for (const [x,z] of line.points) {
          assert.ok(Math.abs(x-view.x) < width*unit/2 && Math.abs(z-view.z) < height*unit/2);
        }
      }
      const labels = streetLabels(view,view,width,height,unit,[]);
      assert.ok(labels.length);
      assert.equal(new Set(labels.map(l=>l.name)).size,labels.length);
    }
  }
});

test("taps inspect only the visible reference geometry without joining unrelated streets", () => {
  const road = streetReference("Logan Ave",1);
  const bridge = streetReference("Coronado Bridge",1);
  const [[x,z],[bx,bz]] = bridge.lines[0].points;
  const mid = { x:(x+bx)/2, z:(z+bz)/2 };
  assert.equal(streetAt(bridge,mid,1),"Coronado Bridge");
  assert.equal(streetAt(road,mid,1),"");
  assert.equal(streetAt(road,{ x:0,z:0 },1),"");
  assert.equal(streetReference("unrecognized",1),null);
});
