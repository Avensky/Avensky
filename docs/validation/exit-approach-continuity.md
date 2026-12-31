# SR-54 exit approach continuity

Independent Validation compared Road Integration's directed sign inventory at
`15d5d1d04696da7be159b734a91e1658bedb685f` with its pinned
`binational_practice` navigation graph at
`f786ff72879b2acc134aae3755ae703cfd0e4f34`. Main at
`9c55ee1ecab01be3157b04cca2699051bf673743` has the identical navigation
blob `60481f2d5d3e3352e373a490b71d61bcf45f4fd7`. This comparison covers
the 27 movement records returned by the existing inventory, grouped into
25 directed approaches. Exit discovery and access classification remain with
Road Integration.

Four lanes have an explicit road predecessor meeting their start node and
zero road successors at their end node. All three movement records at these
two junctions are classified as lane drops. Only the third approach lane in
each direction connects to a ramp.

| SR-54 approach | Incoming → terminal lane | Connected sibling → ramp |
| --- | --- | --- |
| East, 3801 → 2301, toward SR-125 | 10232 → 10235 and 10233 → 10236 | 10237 → 6211 or 6268 |
| West, 3906 → 1947, toward I-5 | 10571 → 10574 and 10572 → 10575 | 10576 → 5866 |

Road Integration owns the next decision on each terminal lane. Check its
intended merge, termination or continuation against the source road layout
before assigning a lane arrow or yellow EXIT ONLY panel. Supply a revised
directed graph or documented lane-ending treatment for the next independent
repeat. The inventory already blocks sign generation on these movements.

## Reproduction

From the validation branch root with Bash and Node 24:

```sh
set -o pipefail
road=15d5d1d04696da7be159b734a91e1658bedb685f
world=f786ff72879b2acc134aae3755ae703cfd0e4f34
git fetch origin "$road" "$world"
node --test scripts/validation/exit-approach-continuity.test.mjs
src=$(mktemp -d)
git show "${road}:frontend/scripts/freeway-exit-signage.mjs" > "$src/signage.mjs"
node "$src/signage.mjs" "$world" |
  node scripts/validation/exit-approach-continuity.mjs "$world"
```

The two offline tests passed on Node 24.24.0. The last command prints each
lane and intentionally exits 1 for the four arrivals without successors.
A synthetic stacked-node and rail control shows that a link to the wrong
node or travel mode cannot clear a road discontinuity. The checker also
verifies the world revision and navigation digest against the producer receipt.

Validation parent was `c38f03a8c252afad6f56afafb03cdaf4f73387f0` on draft
#631. Changes comprise this checkpoint and
`scripts/validation/exit-approach-continuity{,.test}.mjs`. Evidence covers
authored GPS connectivity only. Effective-room identity, placed sign
readability/clearance, native driving and the original-input Coronado repeat
remain open.
