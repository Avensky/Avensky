import assert from "node:assert/strict";
import test from "node:test";
import { Fog, Vector3 } from "three";
import { createRegionalHorizon } from "../src/world/regionalHorizon.ts";

const logan = new Vector3(1600, 18, 1900);
const bridge = new Vector3(900, 75, 2920);
const clear = new Fog("#b9d7e7", 160, 930);

function settle(horizon, eye, fog = clear) {
  for (let i = 0; i < 75; i++) horizon.update(eye, fog, 1 / 60);
  return horizon.mesh.geometry.getAttribute("position");
}

test("Logan sees surveyed inland and Tijuana ridges and an open Pacific", () => {
  const horizon = createRegionalHorizon();
  const p = settle(horizon, logan);
  assert.equal(horizon.mesh.visible, true);
  const bearings = p.count / 4;
  // Each pair is a horizon vertex and the silhouette above it.
  const far = degrees => p.getY(2 * Math.round(degrees * bearings / 360) + 1);
  assert.ok(far(90) > 140);
  assert.ok(far(157.5) > 45);
  assert.equal(far(270), 0);
  for (let i = 0; i < p.count; i++) {
    assert.ok(Math.hypot(p.getX(i), p.getY(i), p.getZ(i)) < 3800);
  }
  const before = far(90);
  assert.equal(settle(horizon, bridge), p);
  assert.ok(far(90) < before, "higher bridge camera lowers the inland skyline");
  horizon.dispose();
});

test("the skyline reuses buffers and respects fog, night, and submersion", () => {
  const horizon = createRegionalHorizon();
  const p = settle(horizon, logan);
  const version = p.version;
  const night = new Fog("#060b16", 230, 1000);
  settle(horizon, logan, night);
  assert.ok(horizon.mesh.material.color.equals(night.color));
  assert.equal(horizon.mesh.material.opacity, 1);
  horizon.update(logan, new Fog("#637381", 40, 550), 1 / 60);
  assert.equal(horizon.mesh.material.opacity, .5);
  horizon.update(logan, new Fog("#113744", 4, 110), 1 / 60);
  assert.equal(horizon.mesh.visible, false);
  horizon.update(logan, clear, 1 / 60);
  assert.equal(horizon.mesh.visible, true);
  assert.equal(p.version, version);
  const hits = [];
  horizon.mesh.raycast(null, hits);
  assert.deepEqual(hits, []);
  let disposed = 0;
  horizon.mesh.geometry.addEventListener("dispose", () => disposed++);
  horizon.mesh.material.addEventListener("dispose", () => disposed++);
  horizon.dispose();
  assert.equal(disposed, 2);
});

test("the Coronado span keeps its bearings from the Strand and Tijuana, and intervening hills hide it",t=>{
  const horizon=createRegionalHorizon();
  t.after(()=>horizon.dispose());
  const landmark=horizon.mesh.getObjectByName("Coronado Bridge distant deck");
  const [deck,outline]=landmark.children;
  // Group priority precedes mesh draw order in Three's transparent pass.
  assert.equal(landmark.renderOrder,0);
  for(const part of [deck,outline])assert.ok(part.renderOrder>horizon.mesh.renderOrder);
  const geometry=deck.geometry;
  assert.ok(geometry.index.count>300);
  assert.ok(outline.geometry.index.count>100);
  assert.equal(geometry.getAttribute("position"),outline.geometry.getAttribute("position"));
  const visibility=geometry.getAttribute("color");
  const points=geometry.getAttribute("position");
  const visibleVertices=()=>Array.from({length:points.count},(_,i)=>visibility.getW(i)).filter(a=>a>.08).length;
  const eye=new Vector3();
  for(const [x,y,z] of [[3948.55,7,14398],[2540,4.3,10490],[3770,8.44,21140]]) {
    eye.set(x,y,z);
    const ridge=settle(horizon,eye);
    const bearings=ridge.count/4;
    assert.ok(ridge.getY(2*(bearings/4)+1)>100,"missing eastern ranges");
    assert.equal(ridge.getY(2*(3*bearings/4)+1),0,"Pacific horizon filled with hills");
    assert.ok(visibleVertices()>points.count/2);
    horizon.mesh.updateMatrixWorld(true);
    for(let i=0;i<points.count;i+=8) {
      const actual=new Vector3().fromBufferAttribute(points,i);
      const projected=deck.localToWorld(actual.clone());
      assert.ok(projected.distanceTo(eye)<=3100);
      const direction=actual.sub(eye).normalize();
      assert.ok(projected.sub(eye).normalize().dot(direction)>.9999999);
    }
    const version=visibility.version;
    horizon.update(eye,clear,1/60);
    assert.equal(visibility.version,version);
  }
  // From this low inland Tijuana street, an intervening ridge crosses the
  // entire sightline. The elevated coastal site above sees the high spans.
  settle(horizon,new Vector3(13000,26.75,20000));
  assert.equal(visibleVertices(),0);
  settle(horizon,eye,new Fog("#bfc5cb",20,180));
  assert.equal(landmark.visible,false);
  assert.equal(geometry.getAttribute("position"),points);
});
