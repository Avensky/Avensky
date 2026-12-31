# I-5/SR-905 graded widening overlap

Independent offline check on validation parent `d0444ae6aecfcfb204abea4db3e91d5521eb6f70`.
The disposable fixture `south-bay-i5-sr905-graded-edge-v1` comes from
Road Integration revision `bc45fdcad223d51dab8917206653a512dbb99d5e`.
The installed collision and navigation inputs come from `binational_practice`
at `f786ff72879b2acc134aae3755ae703cfd0e4f34`. The test checks their
digests, the generated mesh digest, and the directed link from lane 3602 to 4290.

Face 8 now rises 0.000519 m across the same 0.299913 m transverse edge.
The previous split rose 0.452174 m there. To check beyond that edge, the
test clips each widening triangle against each installed receiver triangle
in X/Z and evaluates both pavement elevations at every intersection vertex.
The difference between two planar faces is linear over each intersection,
so those vertices include both extremes within each positive-area overlap.

| Installed surface | Overlap (m²) | Widening minus installed Y (m), min to max | X/Z at minimum (m) |
| --- | ---: | ---: | --- |
| bi-sr905-west-0 | 60.667770 | −0.660986 to −0.006575 | 1081.403096, 2084.165348 |
| bi-i5-905-ramp-0 | 36.531143 | −0.359611 to +0.026064 | 1082.097808, 2078.161055 |

The full west overlap lies below the installed pavement. The ramp overlap
contains elevations on both sides of its installed surface. Road Integration
owns the terminal handoff. Independent Validation can reuse the extrema
check on the next candidate before native driving acceptance.

From the validation branch root, using Node 24:

```sh
git fetch origin bc45fdcad223d51dab8917206653a512dbb99d5e f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test --test-name-pattern='graded widening' scripts/validation/i5-sr905-early-taper-elevation.test.mjs
```

The offline regression passed on Node 24.24.0. Effective-room state, wheel
contact, chassis clearance, multiplayer and physical-device results remain
unverified for this candidate. The separate Coronado replay still requires
its original inputs or a separately identified matched native reproduction.
