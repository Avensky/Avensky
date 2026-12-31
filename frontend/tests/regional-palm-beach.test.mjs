import test from "node:test";
import assert from "node:assert/strict";
import west from "../../avenlab-server/src/world/palmWest.json" with { type:"json" };
import walks from "../../avenlab-server/src/world/palmWalks.json" with { type:"json" };
import { buildPalmBeach } from "../src/worldBuilder/roads/palmBeach.ts";
import { samplePalm } from "../src/world/palmAvenue.ts";

const { street, deck, soil, beach } = buildPalmBeach();
const area = (a,b,c) => (b[2]-a[2])*(c[0]-a[0]) - (b[0]-a[0])*(c[2]-a[2]);

// Sample the generated triangles, including their interiors and seam edges.
function top(mesh,x,z) {
  let height = -Infinity;
  const p = [x,0,z];
  for (const [a,b,c] of mesh) {
    const d = area(a,b,c), u = area(a,p,c)/d, v = area(a,b,p)/d;
    if (Math.min(u,v,1-u-v)>=-1e-8)
      height = Math.max(height, a[1]+(b[1]-a[1])*u+(c[1]-a[1])*v);
  }
  return height;
}

test("Old Palm carries the existing one-way beach turn and its south sidewalk into 7th",()=>{
  const [x,y,n,s,w] = beach.at(-1);
  assert.deepEqual([x,y,n,y,s],west.beach[0]);
  assert.ok(walks.rows.some(run=>run[0][0]===x && run[0][1]===y+.13 &&
    run[0][2]===s && run[0][3]===w));
  assert.equal(beach[0][0],2925);
  for (const [u,width] of [[4199,6.6],[4189.635,6.6],[4177.635,17.9],[3450,17.9],[3338,11.1],[2925,11.1]]) {
    const [,,north,south] = samplePalm(beach,u);
    assert.ok(Math.abs(south-north-width)<.001);
  }
});

test("The raised walk descends only at the 7th crossing and has dry support to Seacoast",()=>{
  for (const mesh of [street,deck,soil]) for (const triangle of mesh) {
    assert.ok(triangle.flat().every(Number.isFinite));
    assert.ok(area(...triangle)>.001);
  }
  for (let i=1; i<beach.length; i++) {
    const [x,y] = beach[i], [prev,h] = beach[i-1];
    assert.ok(x>prev && x-prev<=12.001 && Math.abs(y-h)/(x-prev)<.02);
    for (const u of [prev,(prev+x)/2,x]) {
      const [,road,n,s,w] = samplePalm(beach,u);
      assert.ok(Math.abs(w-s-2.15)<.0001);
      for (const z of [n+.2,(n+s)/2,s-.2])
        assert.ok(Math.abs(top(street,u,z)-road)<.0001);
      for (const z of [s+.05,(s+w)/2,w-.05]) {
        const rise=.13*Math.min(1,Math.max(0,4177.635-u,u-4189.635)/2.15);
        if(u>4177.635 && u<4189.635) assert.equal(top(deck,u,z),-Infinity);
        else assert.ok(Math.abs(top(deck,u,z)-road-rise)<.0001);
        assert.ok(top(street,u,z)===-Infinity);
      }
      for (const z of [(n+s)/2,(s+w)/2,w+3]) {
        const fill = top(soil,u,z);
        assert.ok(fill>0 && fill<road);
      }
    }
  }
});

test("7th reaches the installed slanted street lip without a step or extra arms",()=>{
  for (const [x,h,z] of [[4177.635,5.645,14626.411],[4183.635,5.687,14629.197],[4189.635,5.733,14631.883]]) {
    const [,y,n] = samplePalm(beach,x);
    let last = top(street,x,z);
    assert.ok(Math.abs(last-h)<.002);
    for (let i=1; i<=40; i++) {
      const at = z+(n-z)*i/40, next = top(street,x,at);
      assert.ok(Math.abs(next-last)*40/(n-z)<.035);
      // At each outside edge the shoulder bank rises to meet the pavement.
      const gap = next-top(soil,x,at);
      assert.ok(gap>.10 && gap<.621);
      if (x===4183.635) assert.ok(Math.abs(gap-.62)<.001);
      last = next;
    }
    assert.ok(Math.abs(last-y)<.0001);
  }
  for (const [x,,n] of beach) if (x<4177.635 || x>4189.635)
    assert.equal(top(street,x,n-1),-Infinity);
});
