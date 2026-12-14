import test from "node:test";
import assert from "node:assert/strict";
import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import { recoveryTrailerModel, trailerAxles, trailerTire } from "../src/world/recoveryTrailerModel.ts";
import { RecoveryTrailerPose } from "../src/world/recoveryTrailerPose.ts";

const close = (actual,expected) => assert.ok(Math.abs(actual-expected)<1e-6, actual+" differs from "+expected);
const identity = [0,0,0,1];
const origin = [0,1.09,0];

test("the actual deck, load, axles and receiver fit the physics rig and use three indexed batches", () => {
  const {body,bareDeck,wheel,receiver} = recoveryTrailerModel();
  let triangles = 0;
  for (const geometry of [body,wheel,receiver]) {
    assert.equal(geometry.groups.length,0);
    for (const attr of ["position","normal","color"]) assert.ok(geometry.getAttribute(attr).array.every(Number.isFinite));
    triangles += geometry.index.count/3 * (geometry===wheel ? 4 : 1);
    geometry.computeBoundingBox();
  }
  assert.ok(triangles<=5000);
  const {min,max} = body.boundingBox;
  close(max.x-min.x,2.36);
  close(min.z,-2.7);
  close(max.y,1.43);
  assert.ok(receiver.boundingBox.containsPoint(new Vector3(0,-.54,-3.14)));
  const rig = new RecoveryTrailerPose();
  rig.update(origin,identity,[0,0,0]);
  close(new Vector3().setFromMatrixPosition(rig.body).z,-7.34);
  for (const side of [-1,1]) for (const axle of trailerAxles) {
    const transform = rig.wheel(side,axle);
    const center = new Vector3().setFromMatrixPosition(transform);
    close(center.x,side*.99);
    close(center.z,axle-7.34);
    const tire = wheel.boundingBox.clone().applyMatrix4(transform);
    close(tire.min.y,0);
    assert.ok(tire.max.x<=1.18 && tire.min.x>=-1.18);
  }
  bareDeck.computeBoundingBox();
  close(bareDeck.boundingBox.min.z, min.z);
  close(bareDeck.boundingBox.max.z, max.z);
  assert.ok(bareDeck.boundingBox.max.y < 1, "player cargo deck contains no covered contract car");
  assert.ok(bareDeck.index.count < body.index.count);
  body.dispose(); bareDeck.dispose(); wheel.dispose(); receiver.dispose();
});

test("the ball stays in its socket on a bank, grade and both limits of articulation", () => {
  const rig = new RecoveryTrailerPose();
  const tractor = new Quaternion().setFromEuler(new Euler(.27,.85,-.11,"YXZ"));
  const position = [-292,3.8,-316];
  const ball = new Vector3(0,-.54,-3.14).applyQuaternion(tractor).add(new Vector3(...position));
  for (const [yaw,pitch,roll] of [[-64,-10,8],[64,5,-8],[12,18,6],[0,0,0]]) {
    const m = rig.update(position,tractor.toArray(),[yaw,pitch,roll]);
    const socket = new Vector3(0,-.1,4.2).applyMatrix4(m);
    close(socket.distanceTo(ball),0);
    close(new Vector3(0,-.54,-3.14).applyMatrix4(rig.receiver).distanceTo(ball),0);
    const expected = new Quaternion().setFromEuler(new Euler(pitch*Math.PI/180,yaw*Math.PI/180,roll*Math.PI/180,"YXZ"));
    const relative = new Quaternion().setFromRotationMatrix(m).premultiply(tractor.clone().invert());
    close(relative.angleTo(expected),0);
  }
});

test("wheel roll follows signed travel and does not wind up after a relocation", () => {
  const rig = new RecoveryTrailerPose();
  rig.update(origin,identity,[0,0,0]);
  const top = () => new Vector3(0,1,0).transformDirection(new Matrix4().copy(rig.wheel(1,.05)));
  rig.update([0,1.09,Math.PI*.5*trailerTire],identity,[0,0,0]);
  close(top().z,1);
  rig.update(origin,identity,[0,0,0]);
  close(top().y,1);
  rig.update([0,1.09,200],identity,[0,0,0]);
  close(top().y,1);
});
