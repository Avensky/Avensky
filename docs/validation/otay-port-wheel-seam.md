# Airport Road to Otay port · BRZ wheel paths

**Offline acceptance failed** on World Core `160cff9bd59b09d1f431bb28122f1b9929976952`,
installed map blob `6a1fb1df60a31d0362bb5683525f90302a0285dd`.
Road Integration identified GPS lanes 3448 → 3518 at
`5e031b66a9fb65d95a0fc3cf0038c9d59920180d`. This fixture rebuilds those
lanes from the pinned World Core source and checks their directed connection.

For each stock BRZ wheel track, the fine pass casts 110,818 vertical Rapier
rays across the GPS chords at up to 1 mm intervals of chassis travel. It
samples both headings at chord boundaries. The near-surface check spans
3 m above and below the GPS height and includes all 205 solid firm terrain
ribbons. A second cast against all solid terrain grids identifies the first
surface below each track's first miss.

| Wheel | Rays missing all firm ribbons | Largest sampled surface drop at a change of road | Terrain below GPS at first miss |
| --- | ---: | ---: | ---: |
| Front left | 282 | 55.6 mm | 6.666 m |
| Front right | 137 | 25.3 mm | 6.636 m |
| Rear left | 274 | 56.6 mm | 6.694 m |
| Rear right | 197 | 24.5 mm | 6.662 m |

All four largest drops occur when support switches from `bi-airport-otay-2`
to `bi-otay-industrial-0`. All exceed the existing 5 mm seam tolerance at
both 25 mm and 1 mm sample spacing. The rear-left fine witness straddles
chassis stations 79.250495–79.251494 m from lane 3448's start. Farther on,
the first miss for that wheel is at game XYZ (2625.638, 43.069, 2355.226).
The next terrain surface there is `binational-land-22-38`.
These probes measure mesh geometry. The counts include sampled chord endpoints
and do not measure driving time or the length of a continuous gap.

From the validation branch with Node 24 and locked frontend dependencies in
both checkouts, set CORE to the clean World Core revision above:

```sh
node frontend/tests/fixtures/otay-port-wheel-support.mjs "$CORE"
node --test frontend/tests/{905-opening-sweep,ysidro-port-wheel-step,ysidro-side-budget}.test.mjs
```

The first command prints the report and exits 1 on the seam assertion.
Seven geometric controls passed. The previous fitted Aeropuerto deck replay
still produces its byte-identical passing report. Validation parent was
`6efe2677c90a7f820bc9a433b5d1a20304843721`. Changed files are this checkpoint,
the new Otay fixture, the shared BRZ wheel-track fixture and its existing
Aeropuerto caller.

**Next owner — Road Integration.** Inspect the industrial-road tie at the
rear-left step and the uncovered wheel tracks just beyond it. Check other
solid collider families before attributing native vehicle contact, then
replay the same four tracks on the candidate and test actual suspension
contact. The fixture covers the Otay detour only.
