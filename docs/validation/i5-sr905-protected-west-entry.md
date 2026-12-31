# I-5/SR-905 protected west entry

Independent Validation reproduced the entry-grade failure on Road Integration
fixture `south-bay-i5-sr905-ramp-protected-west-v1` at
`7d852298aa31a602306d8678bca4a293001820ce`. On the in-memory replacement,
one edge of the retained SR-905 west pavement drops **0.459003 m over
2.198287 m**, a **20.880%** grade toward the new strip. The trial limit is
10%. This is a lateral pavement edge. Vehicle travel along it and actual
wheel-contact ownership remain unmeasured.

At game X/Z (1078.666908, 2085.529245) the source collision ribbons
`bi-sr905-west-0` and `bi-i5-0-1` overlap in plan. Interpolation on their
authored triangles gives Y 5.247025 m and Y 4.601170 m respectively, a
0.645855 m difference. The replacement keeps the higher west vertex. The
other endpoint lies on the replacement strip at X/Z (1080.634322, 2084.548556),
Y 4.788022 m. Keeping the freeway cap and straight strip alignment limits
its possible height to 4.797772 m at a 10% longitudinal grade. Even there,
the lateral edge requires **20.437%** while the west vertex remains fixed.

## Reproduce

From the validation branch root with Git, tar and Node 24:

```sh
git fetch origin 7d852298aa31a602306d8678bca4a293001820ce f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test scripts/validation/i5-sr905-protected-west-entry.test.mjs
```

The test regenerates the named fixture on `binational_practice` source
`f786ff72879b2acc134aae3755ae703cfd0e4f34`. It checks the pinned collision
and navigation digests, directed link 3602 → 4290, common triangle edge and
straight strip run. One offline test passed with zero skips on Node 24.24.0.
Validation parent `d96891f5501532e283321d862fe562bafb9dbaa5`. The changes
are this checkpoint and the test above.

Road Integration owns the next support-ownership and footprint decision.
Independent Validation can probe both source heights and the lateral grade on
its next candidate. The separate Coronado 4600 → 4602 stock-BRZ replay still
requires the original trace or an authorized matched reproduction. Effective
room, staged driving, multiplayer and device evidence remain open.
