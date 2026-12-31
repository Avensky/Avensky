# Bay Loop I-5 branch coverage

The directed sign inventory from Road Integration at
`f81160678ed94df925242e7268b1641ab53952e8` recognizes outgoing roads
whose IDs contain “ramp”. Two I-5 decisions on the Bay Loop have a
district-bound successor and a continuing I-5 successor for every feeder,
but neither district road appears among the inventory's 27 movement records.

| Junction | Incoming lanes | District branch | Continuing I-5 lanes in feeder order |
| --- | --- | --- | --- |
| 1167 from 1166 | 3624–3626 | 4922, bin-ib-palm-0 | 10748–10750 |
| 1168 from 1169 | 3633–3635 | 4865, bin-downtown-feeder-1 | 10577–10579 |

The test checks explicit directed adjacency, common junction IDs, road mode
and distinct onward nodes against binational_practice navigation at
`f786ff72879b2acc134aae3755ae703cfd0e4f34` (SHA-256
`361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f`).
The node and lane IDs are scoped to this graph. This evidence establishes an
inventory coverage gap. Access classification, legal sign copy and whether
signs are already present in the effective room require separate evidence.

Road Integration owns classification of these two movements and coverage
in its existing inventory. Independent Validation can feed the resulting
receipt into the checker below on the same graph. It reports missing feeder
links individually, so adding one lane cannot clear its siblings.

## Reproduce

Validation parent `844998ee3b905b0944b248ce308f85f575ed81d6` on draft #631.
The changes are this checkpoint and scripts/validation/bay-loop-exit-inventory{,.test}.mjs.
From the repository root with Bash and Node 24:

```sh
set -o pipefail
road=f81160678ed94df925242e7268b1641ab53952e8
world=f786ff72879b2acc134aae3755ae703cfd0e4f34
git fetch origin "$road" "$world"
node --test scripts/validation/bay-loop-exit-inventory.test.mjs
src=$(mktemp -d)
git show "${road}:frontend/scripts/freeway-exit-signage.mjs" > "$src/signage.mjs"
node "$src/signage.mjs" "$world" | node scripts/validation/bay-loop-exit-inventory.mjs
```

Both offline regression tests passed on Node 24.24.0. The last command exited
1 and printed six missing links. Native Coronado wheel contacts, driving
clearance and forward progression remain pending the independent replay.
