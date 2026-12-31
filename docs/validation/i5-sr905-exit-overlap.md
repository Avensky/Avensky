# I-5 exit shared-pavement overlap

Independent Validation measured the inactive
`south-bay-i5-sr905-profiled-navigation-v2` road candidate at
`fe37e968a01e4c5c00332b9d6a662388882fcf66` against installed-source control
`f786ff72879b2acc134aae3755ae703cfd0e4f34`.

The standalone fixture reconstructs terrain triangles directly from the pinned
collision blob, clips every ramp triangle against every I-5 triangle and solves
the affine height difference at every clipped-polygon vertex. It does not import
Road Integration's overlap or exit-grade helpers. The receiver-fit generator is
used only to reproduce its revision-bound candidate geometry.

| Shared pavement | Plan overlap | Minimum ramp minus I-5 | Maximum ramp minus I-5 | Equal-height tie |
| --- | ---: | ---: | ---: | --- |
| Current-main control | 164.874913 m² | -0.008165 m | +0.491774 m | yes |
| Fitted candidate | 164.874913 m² | +0.104803 m | +0.581968 m | no |

The fitted ramp stays at least 104.803 mm above I-5 throughout their complete
plan overlap. This independently reproduces the source-only blocker; moving the
handoff inside the current shared footprint cannot create a same-height pavement
tie. A tie by itself would still not prove wheel continuity.

The same receipt confirms the directed source connection `3600 → 4290`, its
2.875509 m plan run and +9.464216% GPS endpoint chord. These are authored
game-space measurements, not surveyed deck elevations, native suspension contact
or evidence that the turn is legal and driveable.

Reproduce from `pipeline/world-road-regressions` with Node 24 and the existing
locked frontend dependencies:

```sh
git fetch origin f786ff72879b2acc134aae3755ae703cfd0e4f34 fe37e968a01e4c5c00332b9d6a662388882fcf66
node --test scripts/validation/i5-sr905-exit-overlap.test.mjs
```

Road Integration owns a revised disposable transition and full-width support
review. Native stock-BRZ wheel contacts, uninterrupted forward progression,
staging, multiplayer recovery and physical-device evidence remain open. The
original-input Coronado 4600→4602 replay remains separately blocked on its
original control trace and an authorized native runner.
