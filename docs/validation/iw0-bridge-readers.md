# Coronado bridge source residency

Validation branch `pipeline/world-road-regressions`, parent
`c89ae2472fd1bca2af07a309d5497b484503c3dd`. World Core implementation
`95e47faf931b7be80dd8211f93064083bdef700f` from #624. The installed
`binational_practice` source SHA-256 is
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`.

From the validation checkout, with a clean separate checkout of that World
Core revision available at `../iw0`, run:

```sh
IW0_CHECKOUT=../iw0 node --test scripts/validation/iw0-bridge-readers.test.mjs
```

Node 24.24.0 passed one independent offline regression. The two reader
positions come from the actual first and last edge midpoints of the
two-column firm terrain strip `bay-bridge-1`. The deck belongs to the west
cell. The east reader alone still selected it after the west reader left.

| Reader positions (zero-cell radius) | Unique authored records |
| --- | ---: |
| West bridge end | 328 |
| East bridge end | 473 |
| Both bridge ends | 473 |
| East bridge end and Plaza Bonita | 640 |
| Both at east bridge end | 473 |
| Plaza Bonita alone | 167 |

Both ends together shared 328 records. Reversing the readers reproduced the
same ordered union. One synthetic marker added to the mall cell kept the
entire bridge-only union identical and increased the separated union by
exactly that placement and one authored complexity unit.

These are independent queries over source records. Native body and collider
lifetime, triangle counts, memory, tick cost, frames and reconnect state
remain unmeasured. Next owner is Independent Validation when World Core
provides a pinned IW1 native implementation: follow one shared deck handle
through separation, last-owner departure and return. The separate stock-BRZ
4600→4602 contact replay still awaits the original trace handoff.
