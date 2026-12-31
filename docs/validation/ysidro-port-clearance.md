# Internacional deck exit to Ysidro Port

**Acceptance failed in offline Rapier.** Validation regenerated the route from
the first garage-departure seam to the Palm curb bay on #520 target
`4583495551e1596d78456fc9cdc68ff9a582374e`. Its existing GPS test passed
with 20 lanes. The independent replay cast a line along route points 21–22
at 1.5 m above their interpolated Y, against the installed solid triangles
of `bi-internacional-deck-parapet--1-20`. The first hit was at fraction
0.614534, game XYZ (1551.943, 16.938, 2425.609). A parallel line at +4 m
cleared the same rail. Two invocations produced identical output.

Use Node 24 with locked frontend dependencies in both checkouts. Set
`TARGET` to a clean checkout of the target SHA above. From the validation
checkout run:

```sh
node --test "$TARGET/frontend/tests/regional-garage-trip-route.test.mjs"
node frontend/tests/fixtures/ysidro-port-clearance.mjs "$TARGET"
```

The second command exits 1 after printing the hit. The check uses the target
GPS implementation and the validation branch's Rapier mesh builder. It tests
a specified clearance line, without inferring a vehicle's actual pose or
contact manifold. The route's first seam and the physical obstruction occur
at different locations.

Only the standalone fixture and this checkpoint changed from validation parent
`4c6cb224437094e42e36d7c4b2618d2d1faafa76`. Road integration owns the
traversable exit. For a candidate correction, regenerate the route on that
revision, verify the segment at the transition and repeat the collider check
before requesting a driven crossing.
