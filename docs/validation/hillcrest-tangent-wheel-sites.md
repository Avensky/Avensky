# I-5 to Hillcrest tangent, independent collider check

On validation parent `08e02253052b6f947e910f43698fc6e29a200792`, the existing
Hillcrest probe covered the straight GPS chord. This follow-up checks the
four wheel coordinates emitted by Road Integration's proposed 18.68 m tangent
at `3f0e27f36ccc1774d18dfc7790d8d38624ffba90`. The coordinates represent
the first overlap sampled for each wheel at different points along the turn.

World input is `binational_practice` on main at
`7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd`. Both the navigation and
collider Git blobs match the road fixture's input at
`f786ff72879b2acc134aae3755ae703cfd0e4f34`. The test checks those blob
identities and the directed links 3716 → 4878 → 4880.

From Y = 15 m, each downward Rapier ray hits `bin-hillcrest-approach-0`
first among the solid non-model objects. A second ray at the same X/Z
isolates `bi-i5-3-1`. The difference between their hit heights is:

| Axle | Signed lateral offset | Ramp above I-5 |
| --- | ---: | ---: |
| Front | −0.84 m | 1.427429 m |
| Front | +0.84 m | 1.865997 m |
| Rear | −0.89 m | 1.455246 m |
| Rear | +0.89 m | 1.938937 m |

All four agree with the analytic road fixture within 1 mm. The existing
20 mm flush-join criterion fails. This is offline collision attribution with
Rapier WASM 0.12.0. The effective room revision, suspension response and
uninterrupted driving require separate evidence.

## Reproduce

With the frontend dependencies installed, run from the repository root:

```sh
git fetch origin 7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd
node --test scripts/validation/hillcrest-tangent-wheel-sites.test.mjs
REQUIRE_HILLCREST_FLUSH_JOIN=1 node --test scripts/validation/hillcrest-tangent-wheel-sites.test.mjs
```

Node 24.24.0 passed the baseline and the strict command exited 1 on the
1.938937 m gap. Changed files are this checkpoint and the standalone test.
Road Integration owns the elevation transition. Independent Validation can
repeat the rays against its next named collider revision before a driven test.
The original-input Coronado repeat awaits the trace and authorized native runner.
