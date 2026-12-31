import assert from "node:assert/strict";
import test from "node:test";
import { Color } from "three";
import { signalLayers } from "../src/world/bayColors.ts";
import { avenueBrush } from "../src/world/palmAvenue.ts";
import { createPalmSignalCycle, palmOffset, signalLenses } from "../src/world/palmSignalCycle.ts";

test("Fixed faces survive between scheduled lenses in stills and live street blocks",t=>{
  const life=new AbortController(),cycle=createPalmSignalCycle(life.signal);
  const site=7379.97,g=avenueBrush();
  const triangle=layer=>g.tri(layer,[0,0,0],[1,0,0],[0,1,0]);
  // The ramp right arrow is green in a still. The avenue waits on red.
  for(const green of [true,false]) {
    const id=green?signalLayers.green:signalLayers.red;
    triangle(id);
    for(let k=0;k<3;k++) {
      g.lens(site,!green,k,triangle,green?"south":"through",green);
      triangle(id);
    }
  }
  const layers=g.finish();
  t.after(()=>{
    life.abort();
    for(const {geometry} of layers)geometry.dispose();
  });
  assert.equal(layers.length,2);
  for(const {layer,geometry} of layers) {
    const visible=layer===signalLayers.green?1:5;
    const triangles=[0,2,4,6,visible].sort();
    assert.deepEqual([...geometry.index.array],triangles.flatMap(i=>[3*i,3*i+1,3*i+2]));
    assert.deepEqual(signalLenses(geometry).map(l=>l.start),[3,9,15]);
  }
  cycle.replace("palm-exit4",layers);
  const colors=[0x32ff99,0xffbb23,0xff3425,0x1b2629].map(hex=>new Color(hex).toArray().map(Math.fround));
  for(const [second,ramp,avenue] of [[0,2,0],[26,2,1],[63,0,2],[74,1,2]]) {
    cycle.tick(palmOffset(site)+second);
    for(const {layer,geometry} of layers) {
      assert.equal(geometry.index,null);
      const green=layer===signalLayers.green,active=green?ramp:avenue;
      const attr=geometry.attributes.color;
      for(let i=0;i<attr.count;i++) {
        const face=Math.floor(i/3);
        const expected=face%2===0?(green?0:2):face===2*active+1?active:3;
        const actual=new Color().fromBufferAttribute(attr,i);
        assert.deepEqual(actual.toArray(),colors[expected]);
      }
    }
  }
});
