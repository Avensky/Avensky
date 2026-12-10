import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, Group, Mesh } from "three";
import { measureHitch } from "../scripts/measure-hitch.mjs";

test("front and rear cable gaps use the aligned shell in chassis space", () => {
  const frame = new Group(), chassis = new Group();
  frame.position.y = 3;
  frame.add(chassis);
  const box = new Mesh(new BoxGeometry(2,1,4));
  box.position.z = .25;
  chassis.add(box);
  const rear = measureHitch(chassis,[0,3,-2]);
  const front = measureHitch(chassis,[0,3,2]);
  assert.equal(rear.nearestM,.25);
  assert.equal(rear.outwardShellDeltaM,-.25);
  assert.equal(front.outwardShellDeltaM,.25);
  assert.throws(()=>measureHitch(chassis,[0,4,2]),/Missing chassis/);
});

test("off-axis hardware can be closer than the first shell crossing", () => {
  const chassis = new Group();
  const shell = new Mesh(new BoxGeometry(2,1,4).toNonIndexed());
  const trim = new Mesh(new BoxGeometry(.25,.25,.25));
  trim.position.set(.25,0,2.5);
  chassis.add(shell,trim);
  const front = measureHitch(chassis,[0,0,2.5]);
  assert.equal(front.nearestM,.125);
  assert.equal(front.outwardShellDeltaM,-.5);
});
