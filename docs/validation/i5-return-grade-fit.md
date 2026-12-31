# Independent I-5 return grade-fit result

## Independent winding repair check

Road revision `22e3f03fc6e2d98d200fe2af766d706cdb054a33` passes the winding
check for all 84 ramp faces and 17 receiver-wing faces on the 4291 → 3608
return. Reversing each face restores the original control digest below,
verifying that all coordinates and face indices survived the repair. The
replacement mesh hashes to
`4340827a751004655f47cbb0dfa91b5655cceb11ae99e4b6ef086597f7a682b1`.

**Keep the candidate inactive.** Independent measurements still find 44 ramp
faces and 9 wing faces above the 3% trial limit. The peaks and witness indices
in the control table below also apply to this revision. Road Integration owns
the next fitted geometry. Validation will check its vertices before native
wheel-contact testing. The separate Coronado original-trace replay is pending.

From validation parent `51ed828fa2c8549568358ca7e44ce76e4fc5339c` plus
this test update, Node 24.24.0 passed the new offline case with zero skips.
The test checks the pinned navigation and collision bytes before measuring faces.

```sh
git fetch origin 22e3f03fc6e2d98d200fe2af766d706cdb054a33 e5538aceb9724de52be45b7444d93a65ec425bff
node --test --test-name-pattern='winding repair' scripts/validation/i5-return-grade-fit.test.mjs
```

## Original control

**Hold the 4291 → 3608 collider candidate.** Road Integration revision
`3c5015a03edbd1896b79751b9a1f26f2b5734f63` emits 101 downward-facing triangles.
Of these, 53 exceed the candidate's 3% whole-face grade limit.

| Region | Downward faces | Faces over 3% | Peak grade | Witness face (zero-based) |
| --- | ---: | ---: | ---: | ---: |
| Ramp strip | 84 of 84 | 44 | 3.758144% | 1 |
| Receiver wing | 17 of 17 | 9 | 3.976797% | 85 |

The new regression in `scripts/validation/i5-return-grade-fit.test.mjs`
generates the disposable fixture from the exact road commit. It verifies the
collision and navigation digests against `binational_practice` at
`e5538aceb9724de52be45b7444d93a65ec425bff`, including the directed connection
from `bi-i5-905-ramp-0` to `bi-i5-1-0`. The triangle array hashes to
`6a04336ef9ebfe37db984864d5e7ffb8f13d4cd55ace6a02d3b5cfd4ec6c7d74`.
The independent reader calculates signed Y normals and grades directly from
vertices using the validation lane's existing face metric.

From the repository root on Node 24:

```sh
git fetch origin 3c5015a03edbd1896b79751b9a1f26f2b5734f63 e5538aceb9724de52be45b7444d93a65ec425bff
node --test scripts/validation/i5-return-grade-fit.test.mjs
```

One test passed, reproducing the geometry hold. Validation parent:
`a098944fd19a496a675cf30fada1a0fb1c3a9f80`. Road Integration owns the
next upward-wound strip and receiver fit within the grade bound. Independent
Validation should repeat these vertex measurements on the replacement digest
before requesting wheel-contact replay. The Coronado original-trace gate,
effective-room checks and device measurements remain open.
