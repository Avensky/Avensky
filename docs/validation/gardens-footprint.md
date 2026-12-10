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

## Matched server suspension checks

Validation parent `9964f91fb8e600ff88f3beb3065a1a4d6139d048`. Compared
main `38420b5`, #520 `48ebbbd`, #542 `28575b8` and #547 `12dcb76`.
The saved Three Cities fixture, live graph wrapper, deck sampler, vehicle
setup and wheel solver match all four. The lane builder and authored
layout implementation differ on #520 and #547. Only this branch ran.

From the repository root on Linux with Node 24, frontend dependencies,
stable Rust and the locked server dependencies cached locally, run

```sh
node scripts/validation/viaduct-wheel-contact.mjs --from-gardens
node scripts/validation/viaduct-wheel-contact.mjs --from-gardens --pickup
```

Each command uses the same 1,365 GPS poses as the static footprint
screen above. The BRZ and Sierra use their server axle positions and
track widths. The report lists front and rear axle Z followed by front
and rear track width, in metres. For each vehicle the server refreshes
suspension snapshots at nominal ride height and tangent yaw on both
the intact layout and the in-memory copy without ring-1. Each turn
reports the histogram from zero to four grounded wheels, the first loss
and the first zero-contact pose, with zero-based sample indices.

The outbound commands exit 1 on any loss. The default command keeps
the earlier ring-0 closure and its separate regression limits. There
is no steering, braking, weather simulation or network session here.

Node 24.22.3 passed all 32 road tests and 48 paired recovery tests.
The 17 Rust authored-layout tests passed. The matched offline server
checks completed for the BRZ and Sierra. Both controls retained all
four contacts at every pose. Review the outbound diagnostics before
using these turns with a closed panel. Next, use the recorded index
and yaw to trace individual wheel support by collider and compare with
moving braking passes. Keep those results separate from the static screen.
