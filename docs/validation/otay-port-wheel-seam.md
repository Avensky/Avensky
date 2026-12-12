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

### Alternate authored support at the missing samples

On the same #520 SHA and map blob above, each of the 890 fine-pass
misses was recast against the fixture's full set of 1,616 solid authored
objects (1,169 terrain objects including linings, 405 objects with box
parts and 42 models). Every ray first hit `binational-land-22-38`,
6.635568–6.700800 m below the interpolated GPS elevation. Zero rays hit
a surface within the ±3 m near-road window. This accounts for alternate
authored geometry at the sampled tire centers. Moving tire contact,
chassis clearance and the native world's other collision sources remain open.

From validation parent `a3532c8f86195bfb76edf7caa1d48b0387bf9854` the
changes are this document, `brz-wheel-tracks.mjs`, `otay-port-wheel-support.mjs`
and `otay-alternate-support.test.mjs`. Reproduce from the validation root:

```sh
node --test frontend/tests/{otay-alternate-support,905-opening-sweep,ysidro-port-wheel-step,ysidro-side-budget}.test.mjs
node frontend/tests/fixtures/otay-port-wheel-support.mjs "$CORE" > otay-report.json
```

All eight controls passed. The synthetic alternate box caught every left
tire ray and cleared every right tire ray. Two offline target runs exited
1 on the seam assertion and produced identical JSON, SHA-256
`3c571f9377864ceb78677519d2d8791ed05bc75288ba62a1642a5d3b81fd5b54`.
Road Integration's next test is a short native stock-BRZ crossing of
3448 → 3518, logging wheel contact IDs and minimum chassis clearance
through the rear-left witness and the subsequent ribbon gap.

### Which wheel tracks miss at the same chassis pose?

For World Core `160cff9bd59b09d1f431bb28122f1b9929976952`, all 890
near-road misses occurred at distinct sampled chassis poses. Exactly one
tire-center ray missed near-road authored support at each. The other three
hit firm pavement. None of the 110,818 poses had two simultaneous misses.
The first miss was front-right at 78.342929 m along the path, followed by
front-left at 78.984602 m, rear-right at 81.077539 m and rear-left at
81.417315 m. This ordering gives Road Integration an earlier starting
point for logging the native suspension and minimum chassis clearance.
The static probes cannot determine whether a moving tire loses contact.

From validation parent `fef5efefd1adce49d45da3527d09b4d0dcda9893`,
the wheel-track fixture supplies a common sample index for all four wheels.
The Otay fixture groups near-road misses by that index. The alternate
support test checks that the two headings at a chord boundary stay distinct
even at equal station distance. Changes are those three test files and
this checkpoint. Run the two commands in the preceding section. Nine
controls passed. Two target runs exited 1 on the seam assertion with
identical JSON, SHA-256
`d03eaca50d9e1fc7c96f94c2c74d3572d179fcc83bac14ebe9cc5e44542ead07`.

### Does a quarter-metre lateral offset clear the Otay seam?

At World Core `160cff9bd59b09d1f431bb28122f1b9929976952` (lanes
3448 → 3518), the same four tire-center rays were shifted together by
0.25 m to either side of each GPS chord. Each fine pass sampled 110,818
poses. Offset is relative to travel direction. At a change of heading,
each incident chord is sampled independently. These are static probes.

| Offset | Poses with one near-road authored support miss | Largest adjacent road-change drop |
| --- | ---: | ---: |
| 0.25 m left | 994 | 61.4 mm |
| Center | 890 | 56.6 mm |
| 0.25 m right | 740 | 51.7 mm |

The rear-left track had the largest drop in all three passes. Each
offset still failed the 5 mm geometric gate and had misses on all four
tracks at different poses. The center report reproduced the previous
SHA-256 byte for byte. No intermediate offsets were tested.

From validation parent `6f1e81e8b644ab082241cff80754cbb1e66af983`,
changes are this checkpoint, the shared wheel-track fixture, its Otay
caller and the alternate-support test. With CORE at the exact SHA above:

```sh
node --test frontend/tests/{otay-alternate-support,905-opening-sweep,ysidro-port-wheel-step,ysidro-side-budget}.test.mjs
for offset in -0.25 0 0.25; do
  node frontend/tests/fixtures/otay-port-wheel-support.mjs "$CORE" "$offset" > "otay-$offset.json"
done
```

Ten offline controls passed, including a synthetic turn that checks offset
direction for all four wheels. Each fixture command exits 1 on the seam
assertion after emitting its report. Road Integration owns the next short
native crossing with moving wheel contact and minimum chassis clearance.
