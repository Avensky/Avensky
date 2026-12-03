import assert from "node:assert/strict";
import test from "node:test";
import { radialIndexAt, radialNeighbor, radialSector } from "../src/ui/Tactical/radialGeometry.ts";

const aim = (degrees, radius = 0.8) => [Math.sin(degrees * Math.PI / 180) * radius, -Math.cos(degrees * Math.PI / 180) * radius];
const near = (actual, expected) => assert(Math.abs(actual - expected) < 0.0001, `${actual} should be near ${expected}`);
const polygon = shape => [...shape.clipPath.matchAll(/([-\d.]+)% ([-\d.]+)%/g)].map(([, x, y]) => ({ x: Number(x), y: Number(y) }));
function contains(points, { x, y }) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j];
    if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

test("six and eight sectors follow the same clockwise screen directions as their labels", () => {
  for (const count of [6, 8]) {
    for (let index = 0; index < count; index++) {
      const { label } = radialSector(index, count);
      near(Math.hypot(label.x - 50, label.y - 50), 38);
      assert.equal(radialIndexAt((label.x - 50) / 50, (label.y - 50) / 50, count), index);
      for (const offset of [-0.49, 0, 0.49])
        assert.equal(radialIndexAt(...aim((index + offset) * 360 / count), count), index);
    }
    near(radialSector(0, count).label.x, 50);
    near(radialSector(0, count).label.y, 12);
  }
  for (const [point, expected] of [[[0, -1], 0], [[1, -1], 1], [[1, 0], 2], [[1, 1], 3], [[0, 1], 4], [[-1, 1], 5], [[-1, 0], 6], [[-1, -1], 7]])
    assert.equal(radialIndexAt(...point, 8), expected);
});

test("sector selection wraps through twelve o'clock without flicking to the opposite side", () => {
  for (const count of [6, 8]) {
    const half = 180 / count;
    assert.equal(radialIndexAt(...aim(half - 0.01), count), 0);
    assert.equal(radialIndexAt(...aim(half + 0.01), count), 1);
    assert.equal(radialIndexAt(...aim(-half + 0.01), count), 0);
    assert.equal(radialIndexAt(...aim(-half - 0.01), count), count - 1);
    for (const angle of [-360.01, -0.01, 0, 0.01, 359.99, 360.01])
      assert.equal(radialIndexAt(...aim(angle), count), 0);
  }
});

test("neutral stick and pointer outside the wheel never choose a sector", () => {
  for (const point of [[0, 0], [0.1, 0.1], [0.28, 0]]) assert.equal(radialIndexAt(...point, 8), null);
  assert.equal(radialIndexAt(0.281, 0, 8), 2);
  assert.equal(radialIndexAt(0.6, 0, 8, { deadzone: 0.61 }), null);
  assert.equal(radialIndexAt(0.98, 0, 8, { maxRadius: 0.98 }), 2);
  assert.equal(radialIndexAt(0.981, 0, 8, { maxRadius: 0.98 }), null);
  assert.equal(radialIndexAt(0.8, 0.8, 8, { maxRadius: 0.98 }), null);
  assert.equal(radialIndexAt(1, 1, 8), 3, "a diagonal controller vector may have magnitude above one");
});

test("curved hit regions stay in the circle, leave a center opening, and never overlap neighboring choices", () => {
  for (const count of [6, 8]) {
    const shapes = Array.from({ length: count }, (_, i) => radialSector(i, count));
    const areas = shapes.map(polygon);
    for (let index = 0; index < count; index++) {
      for (const point of areas[index]) {
        assert(point.x >= 1 && point.x <= 99 && point.y >= 1 && point.y <= 99);
        const radius = Math.hypot(point.x - 50, point.y - 50);
        assert(Math.abs(radius - 27) < 0.0001 || Math.abs(radius - 49) < 0.0001);
      }
      assert(!contains(areas[index], { x: 50, y: 50 }));
      for (const radius of [27.1, 38, 48.9]) {
        const [x, y] = aim(index * 360 / count, radius);
        assert.deepEqual(areas.map(area => contains(area, { x: 50 + x, y: 50 + y })),
          areas.map((_, other) => other === index), "each radial target has one owning sector");
      }
      const [gapX, gapY] = aim((index + 0.5) * 360 / count, 38);
      assert(areas.every(area => !contains(area, { x: 50 + gapX, y: 50 + gapY })), "visual separators are not overlapping targets");
    }
  }
});

test("arrow navigation follows nearby visible positions and includes the center action", () => {
  const ring = Array.from({ length: 8 }, (_, i) => radialSector(i, 8).label);
  const points = [...ring, { x: 50, y: 50 }];
  assert.equal(radialNeighbor(0, "right", points), 1);
  assert.equal(radialNeighbor(0, "left", points), 7);
  assert.equal(radialNeighbor(0, "down", points), 8);
  assert.equal(radialNeighbor(0, "up", points), null);
  assert.equal(radialNeighbor(1, "down", points), 2);
  assert.equal(radialNeighbor(2, "left", points), 8);
  assert.equal(radialNeighbor(4, "up", points), 8);
  assert.equal(radialNeighbor(6, "right", points), 8);
  for (const [direction, index] of [["up", 0], ["right", 2], ["down", 4], ["left", 6]])
    assert.equal(radialNeighbor(8, direction, points), index);
  const six = [...Array.from({ length: 6 }, (_, i) => radialSector(i, 6).label), { x: 50, y: 50 }];
  assert.equal(radialNeighbor(0, "right", six), 1);
  assert.equal(radialNeighbor(0, "left", six), 5);
  assert.equal(radialNeighbor(0, "down", six), 6);
  assert.equal(radialNeighbor(6, "right", six), 1, "symmetric ties retain clockwise order");
});

test("unavailable sectors, malformed targets and missing centers cannot capture directional focus", () => {
  const ring = Array.from({ length: 8 }, (_, i) => radialSector(i, 8).label);
  const points = [...ring.map((point, i) => ({ ...point, disabled: i === 1 })), { x: 50, y: 50, disabled: true }, { x: NaN, y: 0 }];
  assert.equal(radialNeighbor(0, "right", points), 2);
  assert.equal(radialNeighbor(0, "down", points), 4, "an unavailable center is skipped for the next aligned target");
  assert.equal(radialNeighbor(1, "down", points), 2, "focus can leave a choice that became disabled");
  assert.equal(radialNeighbor(0, "down", ring), 4);
  assert.equal(radialNeighbor(0, "right", ring.map(point => ({ ...point, disabled: true }))), null);
});

test("invalid geometry and input values fail safely", () => {
  for (const count of [0, 1, -1, 2.5, NaN, Infinity]) {
    assert.throws(() => radialSector(0, count), RangeError);
    assert.equal(radialIndexAt(1, 0, count), null);
  }
  for (const index of [-1, 8, 0.5, NaN, Infinity]) assert.throws(() => radialSector(index, 8), RangeError);
  for (const point of [[NaN, 0], [0, Infinity], [-Infinity, 0]]) assert.equal(radialIndexAt(...point, 8), null);
  for (const options of [{ deadzone: -1 }, { deadzone: NaN }, { deadzone: Infinity }, { maxRadius: NaN }, { maxRadius: -1 }, { maxRadius: 0 }])
    assert.equal(radialIndexAt(1, 0, 8, options), null);
  for (const current of [-1, 1, 0.5, NaN]) assert.equal(radialNeighbor(current, "up", [{ x: 0, y: 0 }]), null);
  assert.equal(radialNeighbor(0, "up", [{ x: NaN, y: 0 }, { x: 0, y: -1 }]), null);
});
