# Hillcrest I-5 exit elevation checkpoint

Road Integration fixture `hillcrest-3716-4878-fixed-end-pitch-v1` measures the directed I-5 to Washington Street movement, lane 3716 → 4878. Use tooling on draft #542 after parent `2a143366af6639e4b42f9b5616fe115a869e0d13`. The input is the shared `binational_practice` world at `f786ff72879b2acc134aae3755ae703cfd0e4f34`. The script checks both collision and navigation SHA-256 digests before fitting.

**Decision.** Reject the single-pitch repair. Across the 40.672 m² where `bin-hillcrest-approach-0` overlaps `bi-i5-3-1`, keeping the far ramp edge fixed yields these source surface measurements. Heights are ramp minus feeder in game metres. The full footprint includes pavement outside the GPS centerline.

| Ramp surface | Grade along ramp | Lowest difference | Highest difference |
| --- | ---: | ---: | ---: |
| Authored | 15.19% | −0.088 m | +2.219 m |
| Best single pitch with unrestricted rise | 20.01% | −1.520 m | +1.520 m |
| Best single pitch within authored box limits | 19.89% | −1.483 m | +1.539 m |

The tool clips the solid ramp rectangle to each feeder terrain triangle. The extrema of the two plane heights occur at vertices of those clipped polygons. It minimizes the largest absolute difference while fixing the downstream edge, then applies the box rise and center-position limits from the pinned server layout validator. Paint parts supply no support.

At world XZ (−188.290074, −359.882000) the ramp starts 2.219407 m above the feeder. Matching the feeder at that point and preserving the downstream edge requires a 30.52% **average** climb over the remaining 14.477636 m along the same longitudinal line. This bounds a proposal to match the entire overlap. Whether that point belongs to the intended wheel corridor still needs verification.

## Reproduce

Use Node 24 from the repository root. In a shallow checkout fetch the world input first.

```sh
git fetch origin f786ff72879b2acc134aae3755ae703cfd0e4f34
node frontend/scripts/hillcrest-ramp-pitch-fit.mjs
node --max-old-space-size=96 --test --test-isolation=none frontend/scripts/hillcrest-ramp-pitch-fit.test.mjs frontend/scripts/freeway-exit-signage.test.mjs
```

The measurement script, its five focused tests and this checkpoint are the changed files. All 17 offline tests passed on Node 24.24.0. The JSON report includes both controlling world coordinates, signed residuals, grade and candidate box dimensions in normalized units. The effective room revision, wheel contacts, staging drive and physical-device behavior remain unverified.

**Handoff.** Independent Validation can check the reported signed extrema on the two pinned colliders. Road Integration owns the next geometry test. Clip both wheel paths for 3716 → 4878 to the overlap, then check continuation to 4880 on `bin-hillcrest-approach-1` before choosing the transition length. Keep this fit in review tooling.

## Directed tangent and BRZ footprint follow-up

The next road-side test is complete on tooling parent `aa169bfdd2149b85b311bf291baf73af06cfcade`. Fixture `hillcrest-3716-4878-4880-tangent-v1` uses the same verified world input and adds the onward connection from 4878 to 4880. Run `node frontend/scripts/hillcrest-ramp-tangent.mjs` to emit the reproducible front axle path, support IDs and wheel stations.

At the saved endpoint joins the scripted BRZ needs 78.48° of steering against a 34.38° stock limit. An 18.68 m trial radius connects the directed lines with both tangencies on their respective lane segments. Through the first 5 m of lane 4880 the modeled peak falls to 13.41°. At 50 mm maximum station spacing, every padded chassis rectangle on the candidate lies within the plan footprints of the three named pavement objects. The study measures a proposed path. Actual driver inputs and the effective room are unknown.

| First sampled wheel point inside both entry surfaces | Ramp above I-5 |
| --- | ---: |
| Front, −0.84 m lateral | 1.427 m |
| Front, +0.84 m lateral | 1.866 m |
| Rear, −0.89 m lateral | 1.455 m |
| Rear, +0.89 m lateral | 1.939 m |

These are paired source heights at the same wheel X/Z. They exclude suspension and other colliders. **Hold the candidate for elevation repair.** Independent Validation can use the emitted wheel coordinates and heights to check support attribution. Road Integration's next geometry comparison is a longer transition spanning both Hillcrest approach pieces, tied to the measured wheel corridor. A steering-only or single-box pitch change cannot clear this evidence.

Changes since the pitch-fit checkpoint are the tangent script and its two tests, shared pinned-input and inclined-deck readers in the pitch fixture, front axle pose in the existing chassis sweep and this handoff. The combined command exercises all 19 local tests.

```sh
node --max-old-space-size=96 --test --test-isolation=none frontend/scripts/hillcrest-ramp-*.test.mjs frontend/scripts/freeway-exit-signage.test.mjs
```

## Two-piece elevation transition

Road Integration fixture `hillcrest-two-piece-elevation-v1` on tooling parent
`80b398dd2a03fa3b08a1233a9eb7ffe147041475` emits two disposable firm pavement
grids under the existing approach IDs. The pinned world and directed lanes
are the same as the tangent fixture. At the four wheel sites independently
measured in validation commit `9b51dcd7d2800cd57b52bcae502cad485e081753`,
the candidate matches feeder height within 1 mm. The largest difference over
the entire 40.672 m² entry overlap is 0.0593 mm. The two pieces meet at a
shared miter and the padded BRZ footprint stays within their union with I-5.

The longitudinal profile uses cubic Hermite interpolation along each edge,
starting beyond the feeder overlap and ending before the overlap with lane
4882. It preserves both incoming and outgoing edge slopes at the blend ends.
The maximum sampled longitudinal edge grade is **25.55%**. The existing
**114.77 mm** discrepancy against the third approach persists. This is an
entry repair candidate only. Road Integration retains the downstream grade
and outlet repair. Paint, directed GPS heights, barrier clearance and native
wheel/chassis checks remain open.

Independent Validation can replace just the two original pavement objects
by ID in its disposable collider fixture and repeat the four upper/feeder
rays. Overlay SHA-256 is
`e4be15e1e7ad5aea7a598e6651c6244834372e4db278d9acc64916b76c28de4b`.
The emitted grids describe collision surfaces only. The source map, saves
and runtime remain untouched.

From the repository root with Node 24 and the input commit fetched:

```sh
git fetch origin f786ff72879b2acc134aae3755ae703cfd0e4f34
node frontend/scripts/hillcrest-long-transition.mjs > /tmp/hillcrest-transition.json
node --test --test-isolation=none frontend/scripts/{hillcrest-*,freeway-exit-signage}.test.mjs
```

All 22 offline tests passed. Changed files are the new long-transition
generator and focused test, the downstream lane lookup in the hillcrest
pitch-fit reader, and this checkpoint.

Parent CI placement job 155702323641 failed in separate SR-905 legacy
fixtures, including missing GPS links and a connector-count mismatch. Those
failures remain open under the hold on importing the old branch map.
