import test from "node:test";
import assert from "node:assert/strict";
import { Matrix4, Vector3 } from "three";
import { buildRecoveryFleet } from "../src/world/recoveryFleet.ts";
import { patrolContact, patrolReentry } from "../scripts/patrol-cable-contact.mjs";

const patrol = {
  id: 1, pose: [0,0,0], next: [0,0,0], stopped: true, since: 10, target: [0,.65,-17], pulling: false,
};
const rope = { from: [2,1,2], to: [14,1,2], pulling: false };
function position(mesh,i = 0) {
  const m = new Matrix4();
  mesh.getMatrixAt(i,m);
  return new Vector3().setFromMatrixPosition(m);
}

test("patrol interpolation wraps at pi, then a roadside worker exits, reaches the rig and stands clear", () => {
  const { update, root, dispose } = buildRecoveryFleet();
  const trucks = root.getObjectByName("Tow trucks"), crew = root.getObjectByName("Roadside operators");
  const cables = root.getObjectByName("Recovery cables");
  update([{ ...patrol, pose: [2,3,Math.PI-.1], next: [4,5,-Math.PI+.1], stopped: false, since: null, target: null }], [], 2.25,2,false);
  assert.deepEqual(position(trucks).toArray(), [3,0,4]);
  assert.ok(trucks.instanceMatrix.array[10] < -.999);
  assert.equal(root.children.filter(m => m.visible).length, 2);
  update([patrol], [], 10.8,10.5,false);
  assert.equal(root.getObjectByName("Cone taper").count,4);
  assert.equal(root.getObjectByName("Diversion boards").count,1);
  const door = position(crew);
  assert.ok(door.z > 1 && door.x < -1.2);
  assert.equal(cables.count,0);
  update([patrol], [], 13.5,13.5,false);
  const rig = position(crew);
  assert.ok(rig.z < -2.5);
  assert.equal(cables.count,12);
  const sag = position(cables,6).y;
  update([{ ...patrol, pulling:true }], [], 14.7,14.5,false);
  assert.ok(position(crew).x < rig.x-.6);
  assert.ok(position(cables,6).y > sag+.5);
  update([{ ...patrol, target:null }], [], 17,17,false);
  assert.equal(cables.count,0);
  assert.ok(crew.visible);
  dispose();
});

test("player line renders without patrols and each batch is capped under full load", () => {
  const { update, root, dispose } = buildRecoveryFleet();
  const line = root.getObjectByName("Recovery cables");
  update([], [rope], 0,0,false);
  assert.deepEqual(root.children.filter(m => m.visible), [line]);
  const looseY = position(line,5).y;
  update([], [{ ...rope,pulling:true }], 0,0,false);
  assert.ok(position(line,5).y > looseY+.5);
  const trucks = Array.from({length: 5}, (_,i) => ({...patrol,id:i}));
  const lines = Array(8).fill(rope);
  update(trucks,lines,15,15,true);
  assert.equal(line.count,13*12);
  assert.ok(root.children.length <= 7);
  const pose = () => root.children.map(m => [Array.from(m.instanceMatrix.array),Array.from(m.instanceColor?.array ?? [])]);
  const fixed = pose();
  update(trucks,lines,16,16,true);
  assert.deepEqual(pose(),fixed);
  for (const m of root.children) {
    assert.ok(m.count <= m.instanceMatrix.count);
    assert.ok(m.instanceMatrix.array.every(Number.isFinite));
  }
  update([],[],17,17,false);
  assert.equal(root.visible,false);
  dispose();
});

test("rotated patrol cable follows the boom and moving hitch until release", () => {
  const { update, root, dispose } = buildRecoveryFleet();
  const lines = root.getObjectByName("Recovery cables");
  const pose = [8, 4, Math.PI / 2];
  const truck = { ...patrol, pose, next: pose };
  const endpoint = (index, y) => {
    const matrix = new Matrix4();
    lines.getMatrixAt(index, matrix);
    return new Vector3(0, y, 0).applyMatrix4(matrix);
  };
  try {
    for (const pulling of [false, true]) {
      const target = pulling ? [-5, .7, 6] : [-7, .8, 7];
      update([{ ...truck, pulling, target }], [], 15, 15, false);
      assert.equal(lines.count, 12);
      // Spans overlap by 5 mm, placing each end 2.5 mm past the anchor.
      assert.ok(endpoint(0, -.5).distanceTo(new Vector3(8 - 3.48, 2.52, 4)) < .003);
      assert.ok(endpoint(11, .5).distanceTo(new Vector3(...target)) < .003);
    }
    update([{ ...truck, target: null, stopped: false }], [], 16, 16, false);
    assert.equal(lines.count, 0);
    assert.equal(lines.visible, false);
  } finally {
    dispose();
  }
});

test("only the assigned patrol intersects the first cable span, until release", () => {
  const {update,root,dispose}=buildRecoveryFleet();
  const trucks=root.getObjectByName("Tow trucks"), lines=root.getObjectByName("Recovery cables");
  const other={...patrol,id:2,target:null,pose:[30,0,0],next:[30,0,0]};
  const tow={...patrol,pose:[10,8,Math.PI/2],next:[10,8,Math.PI/2],target:[-7,.65,8]};
  try {
    for (const pulling of [false,true]) {
      update([other,{...tow,pulling}],[],14,14,false);
      assert.equal(patrolContact(trucks,0,lines),null);
      const distance=patrolContact(trucks,1,lines);
      assert.ok(distance>.14 && distance<.16);
    }
    // A loose segment crossing the pulley from outside is not attached.
    const across=new Matrix4().makeRotationZ(-Math.PI/2).scale(new Vector3(.044,1.4,.044));
    lines.setMatrixAt(0,across.setPosition(6.52,2.52,8));
    assert.equal(patrolContact(trucks,1,lines),null);
    update([other,tow],[],14,14,false);
    assert.ok(patrolContact(trucks,1,lines)>.14);
    // The line and truck matrices are reused. A detached line must
    // not report a hit against the previous frame's geometry.
    update([other,{...tow,target:null}],[],15,15,false);
    assert.equal(patrolContact(trucks,1,lines),null);
  } finally { dispose(); }
});

test("patrol body screen detects later cable entries on synthetic forward pulls", () => {
  const {update,root,dispose}=buildRecoveryFleet();
  const trucks=root.getObjectByName("Tow trucks"), lines=root.getObjectByName("Recovery cables");
  try {
    for (const pulling of [false,true]) {
      for (const side of [-1,1]) {
        const entries=[];
        // Bearings from rearward, in truck space. These are geometry
        // probes only, without dispatch or line-of-sight authorization.
        for (let degrees=0; degrees<=180; degrees+=5) {
          const angle=degrees*Math.PI/180;
          const target=[side*16*Math.sin(angle),.88,-3.48-16*Math.cos(angle)];
          update([{...patrol,pulling,target}],[],15,15,false);
          const hit=patrolReentry(trucks,0,lines);
          if (degrees<=90) {
            assert.ok(patrolContact(trucks,0,lines)>.003);
            assert.equal(hit,null);
          }
          if (hit) entries.push(degrees);
        }
        assert.deepEqual(entries,pulling ? [170,175,180] : [160,165,170,175,180]);
      }
    }
    update([],[],16,16,false);
    assert.throws(()=>patrolReentry(trucks,0,lines),/incomplete cable/);
  } finally { dispose(); }
});
