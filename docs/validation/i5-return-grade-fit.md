# Independent I-5 return grade-fit result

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
