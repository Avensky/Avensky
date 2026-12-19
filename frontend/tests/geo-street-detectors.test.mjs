import test from "node:test";
import assert from "node:assert/strict";
import { roadProfile, turnJunction } from "../src/worldBuilder/roads/roadProfiles.ts";
import {
  circleYieldSigns, controlledApproach, meterPieces, streetControls
} from "../src/worldBuilder/roads/streetControls.ts";

function placed(piece, yaw, sx = 1, sz = 1) {
  return { piece: piece.id, position: [73, 8, -35], yaw,
    size: [piece.size[0] * sx, piece.size[1], piece.size[2] * sz] };
}

// Test the bumper at an approach-relative offset, including rotated layouts.
function detect(c, offset, { height = 0, direction = c.inbound, time = 0 } = {}) {
  const [x, y, z] = c.stopLine, [dx, dz] = c.inbound;
  return controlledApproach([c],
    [x - 6*dx - offset*dz, y + height, z - 6*dz + offset*dx], direction, time);
}

function checkBoundaries(c, lanes, pitch) {
  for (let i = 0; i < lanes; i++) {
    const center = (i + .5 - lanes/2) * pitch;
    assert.equal(detect(c, center)?.control, c, "missed inbound lane " + i);
  }
  for (const side of [-1, 1]) {
    assert.equal(detect(c, side * (lanes * pitch/2 - .01))?.control, c, "missed pavement edge");
    assert.equal(detect(c, side * (lanes * pitch/2 + .01)), undefined, "read beyond approach");
  }
  const [dx, dz] = c.inbound;
  assert.equal(detect(c, 0, { height: 5 }), undefined, "other deck");
  assert.equal(detect(c, 0, { direction: [-dx, -dz] }), undefined, "exiting traffic");
  assert.equal(detect(c, 0, { direction: [dz, -dx] }), undefined, "cross traffic");
}

test("roundabout signs detect one, two or three inbound lanes without covering adjacent traffic", () => {
  for (const yaw of [0, 37, 97.5, 232.5, 359]) {
    for (const [i, sign] of circleYieldSigns.entries()) {
      const [c] = streetControls(placed(sign, yaw));
      const road = roadProfile("section-street-" + 2*(i+1));
      checkBoundaries(c, i+1, road.laneWidth);
      assert.equal(detect(c, 0).indication, "yield");
    }
  }
});

test("entry meters cover the full six-lane boulevard approach and preserve phase groups", () => {
  for (const meter of meterPieces) {
    const [c] = streetControls(placed(meter, 37));
    checkBoundaries(c, 3, roadProfile("section-street-6").laneWidth);
    assert.equal(detect(c, 0, {time: c.group * 28}).indication, "green");
    assert.equal(detect(c, 0, {time: c.group * 28 + 26}).indication, "red");
  }
});

test("rotated T and cross junctions use each arm's actual stop bar span after resizing", () => {
  for (const kind of ["tee", "cross"]) for (const rule of ["stop", "minor-stop", "signal"]) {
    for (const lanes of [2,4,6]) {
      const spec = roadProfile("junction-" + kind + "-" + rule + "-" + lanes);
      const item = placed(spec.piece, 37, .75, 1.25), controls = streetControls(item);
      assert.equal(controls.length, rule === "minor-stop" ? (kind === "tee" ? 1 : 2) : spec.arms.length);
      const paint = spec.piece.parts.filter(p => p.color === "#eceadf");
      assert.equal(controls.length, paint.length);
      controls.forEach((c, i) => {
        const span = Math.max(item.size[0]*paint[i].size[0], item.size[2]*paint[i].size[2]);
        checkBoundaries(c, lanes/2, span/(lanes/2));
      });
    }
  }
});

test("dedicated turn lanes retain their separate arrow indications", () => {
  const spec = roadProfile(turnJunction);
  for (const c of streetControls(placed(spec.piece, 37))) {
    checkBoundaries(c, 3, spec.laneWidth);
    const time = 56 + 12*c.group;
    assert.equal(detect(c, -c.pitch, {time}).indication, "green");
    assert.equal(detect(c, 0, {time}).indication, "red");
    assert.equal(detect(c, c.pitch, {time}).indication, "red");
  }
});

test("standalone stop signs retain their unprofiled detection range", () => {
  const [c] = streetControls({piece:"regional-stop", position:[3,0,7], yaw:37});
  assert.equal(detect(c, 4.99).indication, "stop");
  assert.equal(detect(c, 5.01), undefined);
});
