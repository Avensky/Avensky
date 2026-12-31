# Coastal approach collision checkpoint · December 10

Run from the repository root with Node 24.

```sh
node scripts/validation/coastal-approaches.mjs
node --test --test-isolation=none frontend/tests/coastal-{approach,shoulder}-regression.test.mjs
```

Validation parent `5ac187f4fdc238d0cf42a2bbae7ebf59c2e2b6fc` adds the
[ribbon and rail checks](coastal-shoulders.md) to main
`38420b5ee913751ba6e0c01e8728171cc805195a`. The report includes SHA-256
for both the saved fixture and the collision catalog. No layout was rebuilt.

Reviewed changes since the previous checkpoint in [#520](https://github.com/Avensky/Avensky/pull/520)
at `5b123eb1` (regional session and package checks), [#542](https://github.com/Avensky/Avensky/pull/542)
at `87b42294` (ramp mouths, level-aware seam checks and road clearance)
and [#547](https://github.com/Avensky/Avensky/pull/547) at `37923579`
(urban access and pavement conflicts). None changes this fixture or its
road catalog. These are comparison revisions only.

## Reproduce the right curb offset

Inspect `curbGaps[0]` on each right edge. The measured right curb begins
50.024 mm after the asphalt starts on both 96 m approaches. The first
station is about 125 mm in, so sampling alone would miss this. Inspect
the first 5 cm of the right curb on `road_narrow` at the harbor and
hillside joins before assuming the barrier reaches the socket. The largest
full-width interruption in the projected asphalt is 0.189 mm.

The check projects the actual scaled triangles onto local Z and reports
uncovered intervals in descending length order. This catches absent strips
but cannot identify every hole within a strip. A second check intersects
each side with 385 midpoint planes, 1,540 samples in all. The largest lateral
asphalt-to-curb separation is 17.396 mm. At those stations the adjoining
terrain sits 200 mm below the asphalt at both approaches. The check also
requires terrain under positive gap midpoints. A measured separation does
not establish a tire impact. Baseline ceilings allow improvements.

Node 24.22.3 passed 12 tests with zero skips. Two CLI reports matched byte
for byte. The combined test run used a local cache of Node's stripped
TypeScript for memory limits. No server replay, browser, multiplayer,
device or live-world check was performed. Next compare GPS samples with
the two deck triangles per viaduct cell. Wheel contact, wet/dry handling
and two-player recovery still need independent replay evidence.

### Bay Loop · Coronado Bridge center seam

Validation parent `61ddf5ec9752fb6da10e4b1f266729b2accde07a`.
The standalone fixture reads the installed collider and navigation exports
directly from the target commit. Run from the validation checkout on Node 24:

```sh
git fetch origin 4b7cf7bac11f03ffd4491ba2f5bedce85e1bb162 77f8f89a5df43b07ea42fe73d018461e326ac0ce
node --test scripts/validation/coronado-bridge-seam.test.mjs
BAY_LOOP_TARGET=77f8f89a5df43b07ea42fe73d018461e326ac0ce node --test scripts/validation/coronado-bridge-seam.test.mjs
```

On #520 at `4b7cf7bac11f03ffd4491ba2f5bedce85e1bb162`, the greatest
3D endpoint separation was 0.0115 mm or less across the deck and two parapet
joins. At that section the inner parapet tops span 12.653 m horizontally.
The GPS chord from lane 4560 to 4562 crosses 3.984 m from its nearer rail.
The reverse movement, 4563 to 4561, crosses 3.674 m from its nearer rail.
Both tests passed, including independent controls for a 50 mm rail shift
and removal of the reverse link.

On the pinned main revision the installed test failed at missing solid
`bay-bridge-1`; the synthetic control passed. The two installed exports
had zero `bay-bridge` objects and zero lanes with that road prefix.
This measures availability of the draft crossing on main and static
horizontal clearance at one section on #520. Native moving-wheel contact,
chassis clearance and two-player crossing remain open. After the short
native departure gates, World Core owns the two-player crossing on #520.

### Bay Loop · Coronado parapet coverage along both decks

On validation parent `383169d3f2f86d0e583e0ef527c97c4b4aa86c1c`,
`scripts/validation/coronado-bridge-seam.test.mjs` now measures each authored
cross-section on #520 at `d1525b60c48dc22453a3a63f5ecfc501d51445f4`.
The two sections contain 43 and 21 rows respectively, counting the shared
join in each. At all 128 rail edges the lower vertex sits at or below the
pavement edge. Its largest horizontal offset from that edge was 0.024 mm.
The smallest rail-top rise above its deck edge was 1.040 m and the smallest
horizontal distance between opposite rail tops at a row was 12.640 m.

From the validation checkout on Node 24, reproduce the two added tests with

```sh
git fetch origin d1525b60c48dc22453a3a63f5ecfc501d51445f4
BAY_LOOP_TARGET=d1525b60c48dc22453a3a63f5ecfc501d51445f4 node --test --test-name-pattern='Coronado parapet profile' scripts/validation/coronado-bridge-seam.test.mjs
```

Both passed, including controls that move one interior rail toe by 50 mm
or lower one interior top by 100 mm with unchanged section ends. These
offline measurements cover authored collider vertices. After the short
native departure gates, World Core owns the driven bridge crossing with
two players. Validation can then compare the reported chassis and wheel
positions with the corresponding bridge section.

### Bay Loop · Downtown to Imperial Beach and back on I-5

Validation parent `16125960edf833814ee423b98167e244ca60a013`.
On #520 at `d1525b60c48dc22453a3a63f5ecfc501d51445f4` (installed navigation
blob `f53aeb0a6d69303c53ae5c62d43f8597975728af`), the new standalone
`scripts/validation/bay-loop-gps.test.mjs` follows explicit road exits with
matching junction IDs. From Downtown Barrio approach lane 5048, it found
164 transitions through Coronado Bridge, the village and Silver Strand to
Palm lane 5111. Another 38 led via I-5, the Downtown feeder and Horton Avenue
back to the original lane in the original direction. The Strand-to-Palm
transition is 4780 → 5123. Removing that exit or changing its destination's
junction identity broke the outbound route in independent negative controls.

Reproduce from the validation checkout with Node 24.24.0. All three tests passed.

```sh
git fetch origin d1525b60c48dc22453a3a63f5ecfc501d51445f4
node --test scripts/validation/bay-loop-gps.test.mjs
```

This covers installed graph connectivity between Downtown and Palm, including
the I-5 return. Garage departure, physical turn support, parking and
two-player recovery still need driven evidence. Road Integration owns the
short native departure gates. Validation's next local check is surface
coverage through the Coronado Bridge exit into the village, lanes 4600 → 4602.

### Bay Loop · Coronado Bridge exit pavement coverage

Validation parent `3050effbf70f202b02a4d72a72e19dbbd2079d17`.
Fixture `scripts/validation/coronado-village-turn.test.mjs` reads both
installed exports from #520 at `d1525b60c48dc22453a3a63f5ecfc501d51445f4`.
It uses the shared GPS turn interpolation and terrain-triangle height query,
sampling the exported lane turn in plan at intervals of at most 20 mm.

- Toward the village (4600 → 4602), 102 of 488 centerline samples lie outside
  both named road ribbons. The adjacent firm `bay-park-0` ribbon covers 80
  of those. The remaining 22 miss all three. At the first miss, game XYZ
  (-129.53775, 2.95356, 353.23859), terrain `binational-land-12-30` is at
  Y 0.50335 m, 2.45021 m below the GPS point.
- Toward Downtown (4603 → 4601), the bridge and village ribbons cover all 219
  samples. The largest difference from GPS height among covered samples was
  9.75 mm outbound and 3.25 mm on return.

On Node 24.24.0, the two measurement/control tests passed. Requiring continuous
pavement reproduced the 22-sample outbound failure. From the validation checkout:

```sh
git fetch origin d1525b60c48dc22453a3a63f5ecfc501d51445f4
node --test scripts/validation/coronado-village-turn.test.mjs
REQUIRE_FULL_PAVEMENT=1 node --test scripts/validation/coronado-village-turn.test.mjs
```

These are offline centerline samples. The measurement does not establish a
vehicle fall, missing support on all solids or a two-player result. After its
existing short departure gates, Road Integration owns the next smallest test:
trace the stock BRZ's four moving wheels and chassis through 4600 → 4602
with surrounding colliders enabled, identifying support at the reported point.

### Coronado village exit · first solid below the outbound turn

Validation parent `834285e8871fffbe3ff844856f1a694c8df5da9e`. The new
`scripts/validation/coronado-village-support.test.mjs` tests main
`049693aadd0088fc8f367fa82ab0d535b3114602`. It loads that revision's
installed collider export, navigation, model catalog and Rapier fixture.
Each vertical ray starts 50 mm above the GPS elevation and extends 10 m
downward. Both lane ends serve as controls.

| Station on lanes 4600 → 4602 | First collider hit | Height relative to GPS |
| --- | --- | ---: |
| End of bridge lane 4600 | bay-bridge-1 | within 0.001 mm |
| First previously uncovered sample, XYZ (−129.53775, 2.95356, 353.23859) | binational-land-12-30 | 2.45021 m below |
| Start of village lane 4602 | bay-park-0 | 21.85 mm above |

From the validation checkout, use Node 24 and set `BAY_LOOP_CHECKOUT` to a
clean checkout of the target SHA with its locked frontend dependencies installed.

```sh
export BAY_LOOP_TARGET=049693aadd0088fc8f367fa82ab0d535b3114602
git fetch origin "$BAY_LOOP_TARGET"
node --test scripts/validation/{bay-loop-gps,coronado-bridge-seam,coronado-village-support}.test.mjs
REQUIRE_FULL_PAVEMENT=1 node --test scripts/validation/coronado-village-support.test.mjs
```

All eight offline checks passed with Node 24.24.0. Strict mode reproduced
the missing support within 20 mm at the sampled point. The GPS route took
164 transitions outbound and 38 back to its original Downtown lane.
Road Integration owns the short stock-BRZ replay through this outbound
turn with wheel positions, contact identities and chassis clearance.
A centerline ray cannot determine whether a moving vehicle spans the gap.

The existing two-reader sector test also passed in the target checkout on
the same main SHA. Each reader retained the road owners and world identity
over seven outbound cells and five return cells. Run from that checkout:

```sh
node --test --test-name-pattern='two readers retain the full Bay Loop' frontend/tests/regional-garage-trip-route.test.mjs
```

This exercises offline sector readers. Live two-player crossing and recovery
at the Coronado exit remain open.

### Coronado village exit after #608

Independent offline check on the deployed merge `e6d1551542d539bbd05ad2a8afd8a86578916ca0`.
The validation branch parent was `1f2737b19bc7f009e34fd9b718a365162f025f38`.
The revised `scripts/validation/coronado-village-support.test.mjs` accepts both pinned
checkouts. On the repaired map it checks the identity and height of the first solid.
A second ray excludes only the apron, keeping every other installed collider in the query.

| Probe at lanes 4600 → 4602 | First collider | Height relative to GPS |
| --- | --- | ---: |
| Bridge lane end | bay-bridge-1 | within 0.001 mm |
| Original witness (−129.53775, 2.95356, 353.23859) | coronado-village-apron | 4.46 mm below |
| Same witness, apron excluded | binational-land-12-30 | 2.45021 m below |
| Village lane start | bay-park-0 | 21.85 mm above |

Run from the validation branch, with the deployed SHA in a separate clean checkout
and its frontend dependencies available. Node 24.24.0 and the lockfile's Rapier
0.12.0 passed the test with both endpoint controls and the apron exclusion.

```sh
BAY_LOOP_CHECKOUT=/path/to/e6d1551 node --test scripts/validation/coronado-village-support.test.mjs
```

Independent Validation still owns the short native stock-BRZ drive. The merged tree
contains the static landing test. The owner's native driver and instrumentation
(`coronado_local.rs`) were local to Windows Work. This runner had neither that
fixture nor access to that Windows runtime. Resume there with a separate checkout
of the deployed SHA and the same driver inputs. Retain the command, four wheel
contact IDs per step, minimum chassis clearance, forward waypoint progression and
reset count before proceeding to the continuous loop.
