import test from "node:test";
import assert from "node:assert/strict";
import catalog from "../src/worldBuilder/roads/southBayRoadSections.json" with { type: "json" };
import { bayLaneFit, bayLaneProfiles as profiles } from "../src/worldBuilder/roads/bayLaneProfiles.ts";

test("I-5 links and through lanes match the generated catalog even where widths agree", () => {
  const sections = Object.values(catalog.sections);
  function check(id, profile) {
    const rows = sections.filter(s => s.roadId === id);
    assert.ok(rows.length, id);
    for (const { lanes, width, centers } of rows) {
      assert.deepEqual(lanes, { forward: profile.forward, backward: profile.backward }, id);
      assert.equal(width, profile.width, id);
      assert.equal(centers.length, profile.forward, id);
      for (let i = 1; i < centers.length; i++)
        assert.ok(Math.abs(centers[i] - centers[i - 1] - profile.laneWidth) < 1e-6, id);
    }
  }
  for (const side of ["north", "south"]) {
    for (const end of [1, 5]) check(`i5-${side}-${end}`, profiles.i5Through);
    for (const dir of ["north", "south"]) check(`i5-link-${side}-${dir}`, profiles.i5Link);
  }
});

test("reviewed auxiliary lanes, tapers and feeds retain their own dimensions", () => {
  // The newer Sweetwater design differs from the older SR-54 base catalog.
  const sections = [profiles.i5Auxiliary, profiles.i5Taper, profiles.i5Through,
    profiles.sr54Feed, profiles.sr54Through, profiles.sr54Taper];
  assert.deepEqual(sections.map(p => [p.forward, p.backward, p.width]), [
    [6, 0, 27.9], [5, 0, 24.25], [4, 0, 17.9], [2, 0, 13.3], [4, 0, 20.6], [3, 0, 16.95],
  ]);
  for (const p of Object.values(profiles)) {
    if (p.shoulder === null) continue;
    const width = (p.forward + p.backward) * p.laneWidth + p.median + 2 * (p.shoulder + p.curbMargin);
    assert.ok(Math.abs(width - p.width) < 1e-6);
  }
});

test("same-width Strand and Coronado sections require different lane layouts", () => {
  const { strand, coronado } = profiles;
  assert.equal(strand.width, coronado.width);
  assert.deepEqual([strand.forward, strand.backward, strand.median, strand.shoulder], [2, 2, .8, 2.4]);
  assert.deepEqual([coronado.forward, coronado.backward, coronado.curbMargin, coronado.shoulder], [3, 2, .375, 0]);
  assert.equal(bayLaneFit(strand, 17), "below-nominal");
  assert.equal(bayLaneFit(coronado, 17), "too-narrow");
});

test("a missing travel lane is distinct from reduced margins or missing data", () => {
  assert.equal(bayLaneFit(profiles.i5Through, 8), "too-narrow");
  assert.equal(bayLaneFit(profiles.i5Through, 14.3), "too-narrow");
  assert.equal(bayLaneFit(profiles.i5Link, 14.3), "below-nominal");
  assert.equal(bayLaneFit(profiles.i5Through, 14.6), "below-nominal");
  assert.equal(bayLaneFit(profiles.i5Through, 17.9), "fits");
  for (const width of [NaN, Infinity, -1, 0]) assert.equal(bayLaneFit(profiles.i5Through, width), "invalid");
});
