# Saved viaduct GPS route support · December 10

Validation parent `891c5989ad88c8d2aab9ad16e0e327b23c317c97` adds only
validation to main `38420b5ee913751ba6e0c01e8728171cc805195a`.
Reviewed [#520](https://github.com/Avensky/Avensky/pull/520) at `74230f97`
(Matadero crossing and reconnect), [#542](https://github.com/Avensky/Avensky/pull/542)
at `78584167` (ramp stem closures) and [#547](https://github.com/Avensky/Avensky/pull/547)
at `37923579` (sloped street access). Their separate draft tests do not
establish route height accuracy on this saved layout.

Run at the repository root with Node 24 and frontend dependencies.

```sh
node scripts/validation/viaduct-route-support.mjs
node --test --test-isolation=none frontend/tests/{viaduct-deck-heights,viaduct-route-support,three-city-viaduct-lap,coastal-approach-regression,coastal-shoulder-regression}.test.mjs
```

The report hashes the Three Cities fixture. It follows the dashboard
polyline for one closed ring and two lanePath searches between the west
and east approaches. Each lane's four bound corners must match the inner
columns of one solid authored panel on its own road. Survey every segment
at both ends and at intervals of at most 25 cm, including at least one
interior sample. Shared endpoints count in both segments. Turns use the
higher supported face of the entering and exiting panels, consistent with
onDeck. Other legal exits are reported separately on misses.

| Path | Length (m) | Lane samples | Turn samples | Largest sampled turn error (mm) |
| --- | ---: | ---: | ---: | ---: |
| Ring | 4195.56 | 11702 | 6720 | 0.133 |
| Eastbound | 2191.26 | 5702 | 4118 | 27.453 |
| Westbound | 2194.37 | 5773 | 4146 | 23.805 |

Lane samples agreed within one micrometre. Inspect eastbound segment 5
on inner-viaduct-west-approach near (-944.618, 0.089, 133.726).
The GPS chord runs 27.45 mm above the face between turn vertices. Compare
laneTurn interpolation with the grade break before changing collision.
The test uses rounded regression ceilings, not driving acceptance limits.

Westbound segment 585 has two samples outside the incoming chord and west
approach panels. Both have support on the adjacent ring-4 exit within
1 mm. This is a dependency on the third panel, not evidence of a physical
hole. Next, close ring-4 and check whether the same turn remains legal
and supported. Compare with the existing Rapier navigation tests.

Two CLI reports matched byte for byte. Node 24.22.3 passed 21 tests with
zero skips, including synthetic stacked panels, raised side strips and
a displaced endpoint. No server wheel replay, wet/dry driving, two-client
recovery, browser or physical-device verification.

## Reproduced westbound closure gap

Parent `2d67679c0ea6f1607701748ecf432e99a3def4f0` has the same feature code
and saved fixture as main above. With Node 24.22.3 and the lockfile's Rapier
0.12.0, run these from the root. The strict command currently exits 1.

```sh
node --test --test-isolation=none frontend/tests/{viaduct-deck-heights,viaduct-route-support,three-city-viaduct-lap,coastal-approach-regression,coastal-shoulder-regression}.test.mjs frontend/tests/{three-city-viaduct-navigation,viaduct-closure-regression}.test.mjs
node frontend/tests/fixtures/viaductClosure.mjs --strict
```

Simulate removal of inner-viaduct-ring-4 from the in-memory collision
fixture and close that road in liveDrivingMap. All 48 ring-4 lanes
disappear. The westbound path still selects inner-viaduct-chord-0 to
inner-viaduct-west-approach. At 5 cm maximum spacing across the turn,
each of three traces has 292 static probes. The open case passes all 876.
The closed case misses 4 at −1.15 m, 8 on center and 12 at +1.15 m.
First center miss is near (−695.020, 44.999, −1.914). The check uses
the navigation suite's ray length, normal and height limits and 2 cm
edge retries. No retries hid a gap.

Inspect legal exit construction when a third panel supplies a junction.
Either withdraw that movement while unsupported or preserve a collision
surface independent of ring-4. The regression test reports the known
misses and rejects growth. Strict mode requires zero. The 26 focused
tests passed without skips, including 40,392 existing open-map tire probes.
Normal and strict JSON matched. No world edits or vehicle simulation.
Next, scan other junction closures for the same dependency, then compare
against authoritative wheel contacts when a replay fixture is available.

## Junction closure sweep

Parent `f3de06a7f051a08793f27915a33c2d77b125a4f8`. Run the same combined
test command above and the following from the root.

```sh
node frontend/tests/fixtures/viaductJunctions.mjs --strict
```

The probe finds cross-road deck turns with a third legal deck exit.
It removes one such exit road at a time in memory and rebuilds both the
GPS graph and Rapier world. It matches directed road pairs and measures
every remaining laneTurn, including changed polylines. The report gives
start, end, per-track miss counts (−1.15, center, +1.15 m) and first miss
for each affected turn. This covers neither all street turns nor all
possible combinations of simultaneous damage.

All 92,697 open probes passed. Across ten single-road removals, 208 turn
polylines stayed identical and eight changed. Of 166,347 closure probes,
1,323 missed across 29 of the 216 movements. Six removals had no misses.

| Removed section | Affected movements | Misses | Junction |
| --- | ---: | ---: | --- |
| ring-0 | 1 | 183 | Gardens |
| ring-1 | 4 | 555 | Gardens |
| ring-4 | 12 | 446 | West |
| ring-7 | 12 | 139 | East |

Prioritize Gardens. After removing ring-0, the changed ring-1 to Gardens
turn misses 52 center probes and 131 on the positive offset. Inspect near
(449.669, 41.879, 474.653). Removing ring-1 instead leaves four affected
turns in the opposite direction. Check exit eligibility against remaining
support after trimming, including turns whose geometry changed.

The strict command exits 1. Without the flag it prints identical JSON
for comparison. The regression test limits affected counts and misses
per closure. These are static ray results, not a vehicle fall or proof of
server behavior. Reopening after each removal restored the original set
of directed cross-road GPS polylines. Node 24.22.3 passed 27 focused tests
with no skips. Next, check the server collision path for the same closure
dependencies and compare authoritative wheel contacts where supported.

## Gardens BRZ contact comparison

Tested parent `fb20883f98349204f3083d6a65a333b2b1e20038`. The server
and client sources match main `38420b5ee913751ba6e0c01e8728171cc805195a`.
The saved Three Cities map, wheel solver and seam helper match #520
`b4af677`, #542 `c773260` and #547 `2217e48`. The lane builder and authored
layout code differ on #520 and #547. Their reconnect and street clearance
tests and #542's ramp seam checks cover separate cases. No draft was merged.

Run from the root on Linux with Node 24, frontend dependencies and stable Rust.
The Cargo cache must already contain the locked server dependencies. The
script uses a temporary manifest and directory links. It runs one test
against the existing server source without opening sockets or editing maps.

```sh
node scripts/validation/viaduct-wheel-contact.mjs
node scripts/validation/viaduct-wheel-contact.mjs --strict
```

The fixture removes ring-0 from the in-memory GPS graph. Four directed
ring-1 to Gardens turns remain. It places the BRZ at segment midpoints
subdivided to at most 25 cm spacing, at nominal chassis height and tangent
yaw. Both collision worlds use the same 270 poses. The closed copy omits
ring-0 and its group memberships. Both pass the server's editor validation.
The server refreshes the actual suspension contact snapshots at each pose.

| Ring-0 | Four grounded | Three grounded | Two grounded |
| --- | ---: | ---: | ---: |
| Present | 270 | 0 | 0 |
| Removed | 234 | 20 | 16 |

All losses occurred on turn index 3 (36 of 90 poses). First loss was the
front left wheel at (450.2442, 41.8787, 477.2645), yaw −3.12092 radians.
Review the exit's support after trimming or withdraw it when the adjacent
deck disappears. The strict command exits 1 for any loss. Default mode
bounds the known losses and rejects new affected turns. Results include
the checked-out SHA and saved fixture SHA-256.

The fixed collision index matched the slower full relocation and query
rebuild at every turn by grounded-count histogram and first loss. All 27
focused Node tests and 17 Rust authored-layout tests passed. These are
static pose checks. Next, compare a continuous approach under steering
and braking with the intact control before inferring a moving vehicle
failure. Wet handling and network recovery remain separate checks.

## Consecutive support misses on closed junctions

Tested parent `4b48ee5e202de1dcf123ad8d0b285a0afc936785`. Feature sources
match main `38420b5ee913751ba6e0c01e8728171cc805195a`. The saved map,
live graph wrapper and deck sampler match #520 `f27c31e`, #542 `4344cc8`
and #547 `ba27d44`. The lane builder differs on #520 and #547. Their
regional recovery and sidewalk tests and #542's ramp end step measurements
exercise different contracts. Only this validation branch was executed.

Run `node frontend/tests/fixtures/viaductJunctions.mjs --strict` from the
repository root. The report includes the checkout revision and saved map
SHA-256. Each gap records the first missed midpoint, sample count and
horizontal distances from the start of the GPS turn. Endpoints bound the
sample cells, each at most 5 cm long. The distance follows the centerline
even for offset rays. A valid or recovered sample splits runs. A polyline
vertex alone does not. The simultaneous intervals intersect runs on all
three tracks within one movement.

| Removed | Runs | Longest run (m) | All-track intervals | Longest all-track interval (m) |
| --- | ---: | ---: | ---: | ---: |
| ring-0 | 2 | 6.416 | 0 | 0 |
| ring-1 | 12 | 4.018 | 4 | 3.095 |
| ring-4 | 30 | 1.441 | 3 | 1.048 |
| ring-7 | 28 | 0.399 | 2 | 0.294 |

The 29 tests in the seven-file command above passed on Node 24 without
skips. Changed-file ESLint passed. Default and strict CLI output matched
byte for byte, with exit codes 0 and 1 respectively. The original 92,697
open probes remained supported. Existing miss limits now also constrain
the longest runs. These are static Rapier estimates. Next, use the longest
simultaneous Gardens interval to select a continuous steering and braking
replay in both surface conditions. No moving vehicle or network result
is inferred from these samples.
