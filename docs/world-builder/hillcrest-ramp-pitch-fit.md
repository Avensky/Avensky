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

## Hillcrest outlet handoff to Independent Validation

Fixture `hillcrest-fitted-outlet-v1` fits the same two disposable approach
objects on directed lanes 3716 → 4878 → 4880 → 4882. It keeps the third
object, `bin-hillcrest-approach-2`, fixed. The original two-piece fixture
remains available as the control. Tooling parent is
`d7fb6b3a626a8e94c8d6476db6fab64fca20dc6d`. Both fixtures use the collider
and navigation digests checked by `hillcrestInputs` at world revision
`f786ff72879b2acc134aae3755ae703cfd0e4f34`.

| Offline pavement measure | Two-piece control | Fitted outlet |
|---|---:|---:|
| Height gap at X −170.7, Z −406.8 | 111.843 mm | <0.001 mm |
| Largest height gap over the 11.489 m² outlet overlap | 114.767 mm | <0.001 mm |
| Largest height gap over the feeder overlap | 0.0593 mm | 0.0593 mm |
| Steepest sampled longitudinal edge | 25.55% | 24.52% |

The fit follows the receiving deck throughout the overlap. A constant middle
grade and linear grade transitions over each end quarter distribute the rise
across the available run. Both horizontal footprints and the shared miter
are preserved. With these tie elevations and edge lengths, at least one
edge must average 19.07% from feeder tie to outlet tie. A gentler grade
below that bound requires changing the run or its endpoint elevations.

From repository root with Node 24:

```sh
git fetch origin f786ff72879b2acc134aae3755ae703cfd0e4f34
node frontend/scripts/hillcrest-long-transition.mjs --fit-outlet > /tmp/hillcrest-outlet.json
node --test --test-isolation=none frontend/scripts/{hillcrest-*,freeway-exit-signage}.test.mjs
```

All 24 focused tests passed. Changed files are the long-transition
generator, its focused test and this checkpoint. The fitted overlay digest
is `cc2e4b684173c12701fad23b281803aa7796aca657ab8a613f6358cf711aac26`.
Independent Validation can replace approach objects 0 and 1 by ID in its
disposable fixture and repeat the outlet ray against approach 2 at the
coordinates above. Road Integration retains the grade and GPS review.
The evidence covers source triangles. Native suspension, chassis clearance,
effective-room geometry and staged driving remain open.

### GPS height comparison on the fitted pavement

The same command now emits `navigationOffsets` for the original authored
deck tops and the fitted overlay from
`56f6323163a0defb1c1d4a8ec4ebb53f8b8d5754`. It clips each directed GPS
line to its named pavement triangles. It also checks the straight
diagnostic chord between the end of 4878 and the start of 4880 against
both road objects. That chord is 13.585 m long. The graph identifies a
successor there but does not specify this straight driving trajectory.

| GPS minus pavement, in metres | Authored range | Fitted range |
|---|---:|---:|
| Lane 4878 | within 0.00001 of zero | +1.058 to +2.765 |
| Straight endpoint chord to lane 4880 | −0.097 to +0.000004 | +1.774 to +2.765 |
| Lane 4880 | within 0.00001 of zero | −0.312 to +1.774 |

All three plan lines had continuous coverage in this comparison. At 14.483 m
along 4878, GPS sits 2.765 m above the fitted approach. Lane 4880 ends with
GPS 0.312 m below its fitted pavement. The JSON retains signed extrema,
support IDs and stations. Road Integration keeps the fitted surface out
of installation pending grade review and a matching GPS profile, including
the external handoffs at 3716 and 4882. Independent Validation can use the
unchanged overlay digest for the downstream collision check.

The same generator, focused test and this checkpoint changed. All 25 focused
offline tests passed with the commands above.

### Directed GPS overlay on the fitted outlet

From #542 parent `6e59ccece9979e8222ec3423befb1011d0ce40fd`, the disposable
`hillcrest-fitted-navigation-v1` fixture applies the existing SR-905 lane
profiler to both directions on both fitted Hillcrest approaches. It checks the
collision and navigation blobs against main `7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd`.
The four source entry indices 4878–4881 keep their horizontal endpoints.
The overlay appends 67 lane segments and 67 junctions at triangle boundaries.
Each chain retains its original final junction and outgoing successors.
The maximum absolute source-triangle height residual across the 71 segments
was 7.11e-15 m in the offline clipping test.

The fixture remains held for successor review. From 4878 to 4880 the absolute
endpoint height difference increased from 2.020 m to 3.012 m across 13.585 m
of horizontal separation. From 4881 to 4879 it increased from 2.020 m to
3.111 m across 14.267 m. These are distances between GPS endpoints. They do
not measure a physical pavement step. Road Integration owns the next test of
continuous, supported connector paths in both directions and their grades.

Independent Validation can apply the lane replacements by index and append
the returned lanes and junctions in order before repeating its 99%-station
probe along the original 4878 plan line. Pair navigation digest
`03b44d8d24976044ff96e58e6e9194a84c599e79c68f8d9dedc1417c64bfab4c`
with the existing fitted collider digest
`cc2e4b684173c12701fad23b281803aa7796aca657ab8a613f6358cf711aac26`.
The original Coronado trace, native driving and effective-room gates remain open.

Changed the shared offline profiler, added the Hillcrest generator and its
focused test, and updated this checkpoint. From the repository root on Node 24:

```sh
git fetch origin 7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd f786ff72879b2acc134aae3755ae703cfd0e4f34
node frontend/scripts/hillcrest-profiled-navigation.mjs
node --test --test-isolation=none frontend/scripts/{hillcrest-*,i5-sr905-profiled-navigation,freeway-exit-signage}.test.mjs
```

All 29 focused offline tests passed. Parent placement job 155989370297
failed on separate legacy SR-905 fixtures. This checkpoint covers the
source overlay only.
