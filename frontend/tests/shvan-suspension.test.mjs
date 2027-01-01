import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, Vector3 } from "three";
import { bindShvanSuspension } from "../src/vehicles/ambulance/shvanSuspension.ts";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";

const tags = ["FR", "BL", "FL", "BR"];
function fixture() {
  const root = new Group(), g = new BufferGeometry();
  const pos = new Float32BufferAttribute(new Float32Array(2317*3), 3);
  const norm = new Float32BufferAttribute(new Float32Array(2317*3), 3);
  const points = [[.20,.34,1.79],[.67,.29,1.83],[-.67,.29,1.83],
    [.65,.3,-1.3],[-.65,.3,-1.3],[.55,.45,-1.901],[0,.32,-1.3]];
  for (let i=0; i<pos.count; ++i) {
    pos.setXYZ(i,...points[i%points.length]);
    norm.setXYZ(i,0,1,0);
  }
  g.setAttribute("position",pos);
  g.setAttribute("normal",norm);
  const frame = new Mesh(g);
  frame.name = "Suspension";
  root.add(frame);
  for (const tag of tags) {
    const wheel = new Group();
    wheel.name = "Wheel_" + tag;
    wheel.position.set(tag[1] === "L" ? .829 : -.829,.35,tag[0] === "F" ? 1.835791 : -1.299444);
    root.add(wheel);
  }
  return root;
}

function exercise(root) {
  const hubs = tags.map(tag => {
    const pivot = new Group();
    pivot.position.copy(root.getObjectByName("Wheel_"+tag).position);
    return {pivot,definition:{center:pivot.position.toArray(),steers:tag[0]==="F"}};
  });
  const member = root.getObjectByName("Suspension");
  const source = member.geometry, copy = root.clone();
  assert.equal(bindShvanSuspension(root,hubs.slice(1)),undefined);
  assert.equal(bindShvanSuspension(root,[...hubs.slice(1),hubs[1]]),undefined);
  assert.equal(member.geometry,source);
  const rig = bindShvanSuspension(root,hubs);
  assert.ok(rig);
  assert.notEqual(member.geometry,source);
  assert.equal(copy.getObjectByName("Suspension").geometry,source);

  const {position:p,normal:n} = member.geometry.attributes, rest = source.attributes.position;
  const point = new Vector3();
  for(const [left,right,yaw] of [[.02,-.095,25],[-.095,.02,-25],[.02,.02,0],[0,0,0]]) {
    for(const {pivot,definition:d} of hubs) {
      pivot.position.y = d.center[1] + (d.center[0] > 0 ? left : right);
      pivot.rotation.y = d.steers ? yaw*Math.PI/180 : 0;
      rig.sample(pivot);
    }
    rig.update();
    let front=0, rear=0, fixed=0;
    for(let i=0;i<p.count;++i) {
      const x=rest.getX(i), z=rest.getZ(i);
      const shift=p.getY(i)-rest.getY(i);
      if (z>1.71 && Math.abs(x)>.62) {
        assert.ok(Math.abs(shift-(x>0?left:right))<1e-6);
        const center=hubs.find(h=>h.definition.steers && h.definition.center[0]*x>0).definition.center;
        const before=Math.hypot(x-center[0],z-center[2]);
        const after=Math.hypot(p.getX(i)-center[0],p.getZ(i)-center[2]);
        assert.ok(Math.abs(before-after)<1e-6);
        front++;
      }
      if (z< -1.20 && z> -1.41 && Math.abs(x)>.62) {
        assert.ok(Math.abs(shift-(x>0?left:right))<1e-6);
        rear++;
      }
      if ((z>0 && Math.abs(x)<.2) || z< -1.90) { assert.equal(shift,0); fixed++; }
      assert.ok(Math.abs(point.fromBufferAttribute(n,i).length()-1)<1e-4);
      assert.ok(member.geometry.boundingBox.containsPoint(point.fromBufferAttribute(p,i)));
    }
    assert.ok(front && rear && fixed);
    const version=p.version;
    for(const {pivot} of hubs) { pivot.rotation.x+=.5; rig.sample(pivot); }
    rig.update();
    assert.equal(p.version,version);
  }
  rig.dispose();
  rig.dispose();
  assert.equal(member.geometry,source);
}

test("Shvan axle follows split compression without bending the fixed hangers or spinning the backing plates",
  () => exercise(fixture()));
test("the fitted Shvan stays on the spindle centers across the full steering and travel envelopes", {
  skip: !process.env.AVENSKY_SHVAN_GLB && "requires the private Shvan workshop model",
}, async () => {
  const {scene}=await loadVehicleGeometry(await readFile(process.env.AVENSKY_SHVAN_GLB));
  exercise(scene);
});
