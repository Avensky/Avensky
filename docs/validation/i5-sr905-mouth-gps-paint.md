# I-5/SR-905 receiving mouth · GPS and paint regression

Independent Validation checkpoint on `pipeline/world-road-regressions`, parent
`362e0b4a526ac5fca1edfc74d4d77e1e209b98d8`. The exact Road Integration target
is #542 `f311e2ca52ea68859198413a12b00d5a5b322749`. The disposable candidate remains
`south-bay-i5-sr905-receiver-fit-v1`, replacements SHA-256
`09c56630774320a0aaeaee809fdc0ecb1e0ecf05619e0a7b4fc32d20e071c7aa`, against
installed source `f786ff72879b2acc134aae3755ae703cfd0e4f34`.

The standalone test materializes #542's candidate and current-main paint logic
in temporary directories. It does not import #542's older map or write the
installed world. It independently checks three longitudinal chords through the
joined receiver, the exact six directed navigation lanes at the interchange,
and the lane-paint triangles derived from the fitted physical ribbons.

Run with the two pinned revisions fetched and frontend dependencies installed:

```sh
git fetch origin main refs/pull/542/head
node --test scripts/validation/i5-sr905-mouth-gps-paint.test.mjs
```

Node 24.24.0 with Rapier JS/WASM 0.12.0 passed one test. All three fitted mouth
stations joined within `1e-8 m`. Incoming grades measured 2.363%, 2.412% and
2.462%; fitted outgoing grades measured 3.601%, 3.337% and 3.110%. The outside
edges had 2.342 m and 2.343 m of pre-fit station separation.

The directed GPS sample covers lanes 4290, 4291 and their four SR-905 successors.
All 606 stations retained firm support. The fitted source attributed samples to
the ramp and both receivers instead of allowing the overlapping west receiver
to mask the ramp. The largest GPS-to-top-surface residual was +101.900 mm at the
start of lane 4290; the unchanged control measured +99.512 mm at that station.
Mean absolute residual changed from 17.994 mm to 23.782 mm. These are source
centerline/surface measurements, not suspension travel, wheel clearance or a
native driving failure.

Current-main paint generation retained 72 yellow and 216 white triangles. The
fit moved 42 of 216 yellow vertices and 315 of 648 white vertices; the largest
shifts were 1.261 m and 1.675 m. Every paint-triangle centroid hit one of the
three fitted pavement owners. Measured paint clearance was 13.143–26.098 mm.

Acceptance result: the revision-bound offline grade, directed GPS coverage and
derived paint-support fixture passes. Native stock-BRZ wheel contact IDs,
minimum chassis clearance, forward progress/reset count, staged driving,
two-player recovery and physical-device evidence remain open. Road Integration
owns any candidate change and the authorized integrator keeps this release
inactive. Independent Validation's separate Coronado 4600→4602 original-input
repeat still awaits the original trace and authorized native runner.

## Lane 4158 against its assigned receiver

Validation parent `ec32f1e1a2b431d115470b4678a9c3fdbe149a1a`.
The subsequent Road Integration fixture at
`82d10a7486f7d68ab8e28fb2cb4b9675c7c43eff` includes ten revised navigation
lanes on the same installed map and graph input. The independent check clips
lane 4158 to each triangle of its assigned pavement, `bi-sr905-0`, checks full
longitudinal coverage, and evaluates the signed GPS-minus-pavement height at
each clipped endpoint. The height difference varies linearly within a face,
so this captures a peak between regularly spaced sample points.

| Input | Position along lane at worst offset | GPS minus pavement |
| --- | ---: | ---: |
| Installed source control | 65.4854% | −7.710 mm |
| Disposable fitted receiver and revised GPS | 61.6705% | −33.047 mm |

At fitted X 1135.434382, Z 2052.863455, GPS Y is 7.067433 m and pavement Y
is 7.100480 m. The maximum absolute offset increases by 25.337 mm over the
control. Both triangles meet with continuous longitudinal coverage. These
coordinates and elevations are in game space.

From the validation checkout with Node 24:

```sh
git fetch --depth=1 origin f786ff72879b2acc134aae3755ae703cfd0e4f34 82d10a7486f7d68ab8e28fb2cb4b9675c7c43eff
node --test scripts/validation/i5-sr905-lane-4158.test.mjs
```

Two offline tests passed: a synthetic inter-sample crest and gap control, and
the pinned candidate/control measurement. The test binds the complete
collision/navigation input and replacement digests. Road Integration owns
the next change to the lane or fitted receiver. Independent Validation can
check its successor against the same control. The Coronado stock-BRZ replay
still requires its original trace and authorized native runner.
