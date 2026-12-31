import test from "node:test";
import assert from "node:assert/strict";
import { renderStudy, studyInfo, disposeStudy } from "../src/reviews/roadStudy.ts";

// Run the full fixture, compiler, decoder and pixel pass in Node. Only the
// browser's 2D pixel upload is stubbed. No map grants, WebGL or timers.
function surface() {
  return {
    width: 320, height: 180, allocations: 0,
    getContext(type) {
      assert.equal(type, "2d");
      return this;
    },
    createImageData(width, height) {
      this.allocations++;
      return { width, height, data: new Uint8ClampedArray(width*height*4) };
    },
    putImageData(image) {
      assert.equal(image.width, this.width);
      assert.equal(image.height, this.height);
      this.frame = Buffer.from(image.data);
    },
  };
}

for (const [site, lanes] of [["palm",2], ["i5",8], ["strand",4], ["coronado",5]]) {
  test(site + " renders graded, painted geometry and repeatable camera positions", () => {
    const canvas = surface();
    const { laneCount, length, gradeMin, gradeMax } = studyInfo(site);
    assert.equal(laneCount, lanes);
    assert.ok(length >= 720 && length < 900);
    assert.ok(gradeMin < 0 && gradeMax > 0 && gradeMin > -6 && gradeMax < 6);
    renderStudy(canvas, site, "driver");
    const first = canvas.frame;
    let white = 0, yellow = 0;
    for (let i = 0; i < first.length; i += 4) {
      assert.equal(first[i+3], 255);
      if (first[i] > 245 && first[i+1] > 245 && first[i+2] > 230) white++;
      if (first[i] > 245 && first[i+1] < 220 && first[i+2] < 135) yellow++;
    }
    assert.ok(white > 50 && yellow > 10, "both paint layers visible from driver's seat");
    renderStudy(canvas, site, "aerial");
    const aerial = canvas.frame;
    assert.ok(!aerial.equals(first));
    renderStudy(canvas, site, "profile");
    assert.ok(!canvas.frame.equals(aerial) && !canvas.frame.equals(first));
    renderStudy(canvas, site, "driver", 1);
    assert.ok(!canvas.frame.equals(first));
    renderStudy(canvas, site, "driver", .36);
    assert.ok(canvas.frame.equals(first));
    assert.equal(canvas.allocations, 1);
    disposeStudy(canvas);
    renderStudy(canvas, site, "driver");
    assert.equal(canvas.allocations, 2);
    assert.ok(canvas.frame.equals(first));
    disposeStudy(canvas);
  });
}

test("wrong study settings cannot silently show a different road or viewpoint", () => {
  const canvas = surface();
  assert.throws(() => renderStudy(canvas, "unknown", "driver"), /Unknown road study/);
  assert.throws(() => renderStudy(canvas, "coronado", "driver", NaN), /Invalid road study frame/);
  assert.throws(() => renderStudy(canvas, "coronado", "unknown"), /Unknown road study camera/);
  assert.equal(canvas.frame, undefined);
  renderStudy(canvas, "coronado", "aerial", -1);
  const beginning = canvas.frame;
  renderStudy(canvas, "coronado", "aerial", 0);
  assert.ok(beginning.equals(canvas.frame));
  renderStudy(canvas, "palm", "aerial");
  assert.ok(!beginning.equals(canvas.frame));
  canvas.width = 240;
  renderStudy(canvas, "palm", "aerial");
  assert.equal(canvas.frame.length, 240*180*4);
  disposeStudy(canvas);
});
