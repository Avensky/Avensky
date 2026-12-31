import assert from "node:assert/strict";
import test from "node:test";
import { Euler, Group, Quaternion, Vector3 } from "three";
import { createFittingActorTransform, FITTING_STAGE_YAW } from "../src/game/characters/fittingStage.ts";
import { FITTING_BODY_DIRECTION } from "../src/game/characters/fullBodyFraming.ts";

const axis = new Vector3(0, 1, 0);
const near = (actual, expected, message) => assert.ok(actual.distanceTo(expected) < 1e-9, message);

test("the resting actor faces the established fitting camera with the original floor clearance", () => {
  const stage = createFittingActorTransform();
  const facing = new Vector3(0, 0, 1).transformDirection(stage);
  const cameraRotation = new Quaternion().setFromAxisAngle(axis, FITTING_STAGE_YAW);
  const cameraOffset = FITTING_BODY_DIRECTION.clone().applyQuaternion(cameraRotation);

  near(facing, new Vector3(1, 0, 0), "the actor faces the safe +X camera side, not its profile");
  assert.ok(facing.dot(cameraOffset) > .98, "Full body remains a slightly elevated front view");
  near(new Vector3().applyMatrix4(stage), new Vector3(0, .023, 0), "keep the existing floor height");
  for (const eyeY of [1.5583, 1.711]) {
    const leftEye = new Vector3(-.035, eyeY, .09).applyMatrix4(stage);
    const rightEye = new Vector3(.035, eyeY, .09).applyMatrix4(stage);
    assert.ok(Math.abs(leftEye.y - eyeY - .023) < 1e-9, "both starter rigs keep their eye height");
    assert.ok(Math.abs(leftEye.x - rightEye.x) < 1e-9, "both eyes face the camera at equal depth");
    assert.ok(Math.abs(leftEye.z - rightEye.z) > .069, "both eyes remain separated across the view");
  }
});

test("the fixed actor cancels vehicle placement while user turns and local contacts stay relative to the stage", () => {
  const cameraOffset = new Vector3(0, .25, 2)
    .applyAxisAngle(axis, FITTING_STAGE_YAW);
  const stage = createFittingActorTransform();
  const floorPoints = [new Vector3(-.13, 0, .05), new Vector3(.13, 0, .05)];
  const heldProp = new Vector3(.22, 1.12, .31);

  for (const [position, rotation, scale] of [
    [[0, 0, 0], [0, 0, 0], [1, 1, 1]],
    [[4, .7, -3], [0, 1.7, 0], [1.2, 1.2, 1.2]],
    [[-2, -.4, 6], [.1, -2.1, -.07], [.8, 1.1, 1.4]],
  ]) {
    const parent = new Group();
    parent.position.set(...position);
    parent.rotation.set(...rotation);
    parent.scale.set(...scale);
    parent.updateWorldMatrix(true, false);

    const actor = new Group();
    actor.matrixAutoUpdate = false;
    actor.matrix.copy(parent.matrixWorld).invert().multiply(stage);
    parent.add(actor);
    const turn = new Group();
    actor.add(turn);
    for (const yaw of [0, Math.PI / 12, Math.PI / 2, Math.PI, 0]) {
      turn.rotation.y = yaw;
      parent.updateWorldMatrix(true, true);
      near(actor.getWorldPosition(new Vector3()), new Vector3(0, .023, 0), "the car cannot move the fitting actor");
      near(actor.getWorldScale(new Vector3()), new Vector3(1, 1, 1), "the car cannot resize the fitting actor");
      const expectedFacing = new Vector3(0, 0, 1)
        .applyEuler(new Euler(0, FITTING_STAGE_YAW + yaw, 0));
      near(turn.getWorldDirection(new Vector3()), expectedFacing, "turn controls compose beneath the fixed front alignment");
      for (const foot of floorPoints) {
        assert.ok(Math.abs(turn.localToWorld(foot.clone()).y - .023) < 1e-9, "turning preserves floor contact height");
      }
      const propWorld = turn.localToWorld(heldProp.clone());
      const expectedProp = heldProp.clone().applyAxisAngle(axis, FITTING_STAGE_YAW + yaw)
        .add(new Vector3(0, .023, 0));
      near(propWorld, expectedProp, "held props turn with the actor without inheriting car placement or scale");
    }
  }
  near(cameraOffset, new Vector3(2, .25, 0), "the shared heading retains the established safe camera side");
  near(new Vector3().applyMatrix4(stage), new Vector3(0, .023, 0), "cancelling parents never mutates the stage transform");
});
