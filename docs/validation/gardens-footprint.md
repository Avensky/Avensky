# Gardens closure footprint review

Validation parent `7e83236b3ae040c5e8639e01698cf25468b73bcc`, December 10, 2026.
Compared main `38420b5`, #520 `48ebbbd`, #542 `f8afd6b` and #547
`ef66a1c`. The saved Three Cities collider file, live graph wrapper,
viaduct deck sampler and vehicle forces match this branch at all four
revisions. The lane builder differs on #520 and #547. Their viaduct
navigation tests and #542's 905 apron trials are separate coverage.
Only the validation checkout was executed.

From the root with Node 24 and frontend dependencies, run

```sh
node --test frontend/tests/gardens-footprint.test.mjs
node frontend/tests/fixtures/gardensFootprint.mjs
node frontend/tests/fixtures/gardensFootprint.mjs --strict
```

Each report includes HEAD and the input SHA-256. Take the four GPS
turns from Gardens approach to ring-0 after closing ring-1. Compare
identical plan positions and tangent headings on intact and reduced
collision layouts. Each midpoint represents at most 5 cm of horizontal
centerline distance. The two rectangular footprints assume wheelbase
and track in metres. Each corner needs an upward hit within 16 cm of
the route elevation. The counts array runs from zero to four supported
corners. Gaps require all four misses at the same pose. Strict mode
rejects any loss. The test separately bounds the known closure losses
and requires full support in the intact control.

The eight-file road suite passed 32 tests. The six-file paired recovery
suite passed 48. No skips. Both CLI outputs matched, with exits 0 and 1.
ESLint passed for both new modules. These are synthetic static ray
screens. Next, compare the same poses with the server suspension and
keep moving, weather and multiplayer evidence separate.
