# DR-01 stock BRZ road replay inputs

The named I-5/SR-905 control uses road source `734b08ea2425db616b4d0e41e6132f7e1406d1a0`.
Its two directed connector lanes are 4290 and 4291. The [Road/GPS fixture](https://github.com/Avensky/Avensky/blob/2cdb09d18e4574f0aa9a34d3c7664c9f0415db1f/frontend/tests/fixtures/i5-sr905-road-release.json)
records their endpoints and support owners.

Before building a vehicle replay, run the following from the driving tools checkout.
Supply the checkout containing the two actual server input files.

```sh
node scripts/physics/check-brz-road-inputs.mjs "$REPLAY_SOURCE"
```

Node 24.24.0 returned 0 on files extracted from the road source above.
It returned 1 on the bundled inputs from driving parent
`fc02cfb56d0b8fa8fb82edf9f08c7f6eadf63f59`. Both SHA-256 digests differed.
That navigation export has 2,764 lanes and indexes its connector at 2648 and 2649.
The script prints both measured hashes for inclusion alongside the server build revision.

This check covers source identity. The physical-control tester owns the keyboard
turn and overlapping e-brake capture described in [the DR-01 checkpoint](ROAD_FEEDBACK_AND_STORM_RECOVERY.md).
The vehicle replay owner then needs the capture, matching controls code, and a native
runner with the pinned route inputs to measure wheel contact, clearance and recovery.
The effective room override still requires a separate staging check.

### Stock BRZ stationary support at the eastern receiving seam

Vehicle checkpoint against driving parent `55393f75c3414ad0e9e441d1ef3fe229a2f8452d`.
`scripts/physics/brz-receiver-support.mjs` uses the collision fixture and
asset definitions from main `f786ff72879b2acc134aae3755ae703cfd0e4f34`.
It compares the control with the two in-memory replacements from Road
Integration commit `9753ebfdd6f88821f88f8941001a13e50097f0e0`. It verifies
both installed input digests and the replacement digest before comparing.
The fixture created 2,037 fixed bodies and 2,790 colliders in each case.

The synthetic path joins the end of connector lane 4290 to the start of its
eastbound successor 4158. Along that 13.344 m chord the tool sampled 135
upright poses per facing. At each position it queried the fixed surface below
the center and each stock BRZ wheel using the axle and track dimensions in
`vehicle_setup.rs`. It applies the height and normal checks from
`vehicle_recovery_support_at` to the four wheel rays. The output includes the
hit owner histogram at each wheel. Reverse-facing is a pose sensitivity test.

| Facing | Four supported wheel rays, control / candidate | Largest left/right height difference on either axle, control / candidate |
| --- | --- | --- |
| Toward 4158 | 135 / 135 of 135 poses each | 18.642 / 6.267 mm |
| Toward 4290 | 135 / 135 of 135 poses each | 19.072 / 6.267 mm |

Reproduce with Node 24, a clean source checkout at the pinned main SHA with
its frontend dependencies installed (Rapier JS/WASM 0.12.0), and the Road
Integration checkout at the named commit with the pinned main SHA fetched.

```sh
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-receiver-fit.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34) > receiver-fit.json
node --test scripts/physics/brz-receiver-support.test.mjs
node scripts/physics/brz-receiver-support.mjs "$REPLAY_SOURCE" receiver-fit.json
```

Both focused tests and the matched fixture comparison passed. These are offline
support-ray measurements. Chassis clearance, dynamic wheel loads, control
response and recovery during movement remain open. The vehicle tester's next
step is the original human steering/tap capture, then a matched authoritative
replay on a native runner. Two-player towing remains behind that gate.

### Stock BRZ chassis clearance at stationary recovery poses

Driving parent `5dddb7cfa9cb9567028ca59d48579dd2e25fd112`. The support tool
now sweeps the stock chassis cuboid straight down at each supported pose.
It uses BRZ half extents (0.89, 0.35, 2.12) m, the heading of the synthetic
chord, and nominal sag with the body origin 0.895 m above the center-ray hit.
The first fixed collider touched determines the vertical clearance.

| Facing | Poses per variant | Control minimum | Receiver-fit minimum |
| --- | ---: | ---: | ---: |
| Toward 4158 | 135 | 451.4 mm | 460.7 mm |
| Toward 4290 | 135 | 451.0 mm | 460.7 mm |

All four minima hit `bi-sr905-0`. The report includes the witness coordinates.
Run the two Node commands above with the same inputs and Rapier installed in
both frontends. Three focused tests passed, including known flat clearance,
an empty sweep and an obstruction at the chassis edge. The fixture covers
fixed geometry and upright poses. Dynamic pitch, roll, suspension loads,
occupied vehicles and physical control response require a native replay.
The physical-control tester owns the next keyboard steering/tap capture.

### Occupied recovery pose on the pinned control

Against driving parent `0ff352553a8ed57406cd56fd0c2510ecd99bfca7`,
the support tool checks one upright recovery pose midway between lane 4290's
end and lane 4158's start on main `f786ff72879b2acc134aae3755ae703cfd0e4f34`.
The four fixed wheel rays use the server recovery origin (body Y + 2 m).
A separate cuboid intersection uses the stock chassis collision groups and
excludes the recovering body. A second synthetic chassis moves into the pose
and back out with the query index refreshed each time.

At game XYZ (1112.371, 7.147, 2059.687), the query admitted the clear pose,
rejected it while the peer overlapped, and admitted it after the peer moved.
Both front rays hit `bi-sr905-0` and both rear rays hit `bi-sr905-west-0`
in all three cases. The two Node commands above reproduce the comparison
and four focused tests. The changed files are the support script, its test,
and this checkpoint. Evidence covers stationary Rapier JS/WASM queries.
The fitted-road native replay awaits Road Integration's GPS height repair.
Physical Controls owns the outstanding human keyboard turn and tap capture.

### BRZ wheel reach on the profiled 3600 → 4290 handoff

Driving parent `03ff0d23a2ffd6d271bb1e3f63e7d4bd72926a16`.
Road tools `e470fbbe46118f5bbfc899558c74e8a1a222f736`; main map and vehicle
source `f786ff72879b2acc134aae3755ae703cfd0e4f34`. The optional profiled
input checks the overlay digest and uses its lane 4290 start. The original
two-argument receiver comparison remains available. The synthetic upright
chassis follows the straight 2.876 m chord between the GPS endpoints with
its height set from the center pavement hit. At each wheel, the remaining
vertical reach before full extension is the stock 0.065 m sag plus wheel
surface height minus center surface height. This is a stationary geometry
measurement in Rapier JS/WASM 0.12.0.

| Facing along chord | Four recovery rays / sampled poses | Minimum remaining reach | Minimum chassis clearance |
| --- | ---: | ---: | ---: |
| Control, forward | 30 / 30 | 34.38 mm | 497.12 mm |
| Candidate, forward | 30 / 30 | 33.91 mm | 499.00 mm |
| Control, reverse-facing | 30 / 30 | 34.07 mm | 496.19 mm |
| Candidate, reverse-facing | 30 / 30 | 33.58 mm | 498.38 mm |

On the candidate the limiting wheel hit the ramp in both orientations;
the chassis sweep hit the west SR-905 receiver. No sampled upright pose
exhausted wheel extension. Dynamic pitch, spring loads and steering through
the junction still require authoritative replay. Road Integration owns
the GPS elevation hold; the physical-controls operator owns the next human
turn-and-tap trace.

With ROAD_TOOLS at the pinned road revision, main fetched there and REPLAY_SOURCE
at the clean pinned main with locked frontend dependencies, run:

```sh
world=f786ff72879b2acc134aae3755ae703cfd0e4f34
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-receiver-fit.mjs "$world") > receiver-fit.json
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-profiled-navigation.mjs "$world") > profiled-navigation.json
node --test scripts/physics/brz-receiver-support.test.mjs
node scripts/physics/brz-receiver-support.mjs "$REPLAY_SOURCE" receiver-fit.json profiled-navigation.json
```

Six focused Node tests passed. Changed files are the BRZ support probe, its
focused test and this checkpoint. No tuning or towing behavior changed.

### Stock BRZ approaching the west receiver on lane 3600

Driving parent `86f8a06bb18a1a6a55289b3683bcf48a6ff78731`. Road
Integration's exit-grade fixture at `fe37e968a01e4c5c00332b9d6a662388882fcf66`
locates the first overlapping pavement 6.282 m before the feeder lane ends.
The new optional input starts the wheel query one stock chassis length
(4.24 m) farther upstream and follows lane 3600 to its end. Each variant
uses the same 107 stations in each orientation, with the upright chassis
height determined by the center pavement ray and the stock suspension sag.

| Result over the 10.522 m approach | Forward | Reverse-facing |
| --- | ---: | ---: |
| Poses with four recovery-ray hits | 107/107 | 107/107 |
| Poses exceeding full wheel extension | 17 | 19 |
| Largest wheel-reach deficit | 256.83 mm | 256.58 mm |
| Minimum chassis clearance | 187.76 mm | 190.25 mm |

These measurements matched between current-main source and the fitted
candidate. At X 1066.058, Z 2091.786, the center ray selected
`bi-sr905-west-0` at Y 4.914 m. The forward-facing rear minus-X wheel
selected `bi-i5-0-1` at Y 4.592 m. Road Integration owns the approach
transition; repeat on its revised geometry. A dynamic chassis may pitch
and roll. Native wheel contact, human controls and recovery remain open.

From the Driving checkout with Node 24, Rapier 0.12.0 and the pinned main
source checkout described above, set ROAD_TOOLS to the exact road revision
above with the world commit fetched:

```sh
world=f786ff72879b2acc134aae3755ae703cfd0e4f34
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-receiver-fit.mjs "$world") > receiver-fit.json
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-profiled-navigation.mjs "$world") > profiled-navigation.json
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-exit-grade.mjs "$world") > exit-grade.json
node --test scripts/physics/brz-receiver-support.test.mjs
node scripts/physics/brz-receiver-support.mjs "$REPLAY_SOURCE" receiver-fit.json profiled-navigation.json exit-grade.json
```

Seven focused tests passed. The final command printed the full receipt and
exited 1 on the wheel-reach gate. The support probe, its focused test and
this checkpoint are the changed files.

### DR-01 stock BRZ on the disposable I-5 apron

Driving parent `872926ff488787d94a65c81415fd94ddc800a9d8`. Road generator
`504f65bcb0922b7cafa017c567211f01bffcc0a5` on main input
`f786ff72879b2acc134aae3755ae703cfd0e4f34`. The optional fourth receipt adds
one hash-verified firm apron to the fitted-receiver world in memory. Rapier
0.12.0 counted 2,037 bodies / 2,790 colliders before and 2,038 / 2,791 after.
All other placements and all sampled chassis poses match within each pair.

On the old 107-station lane 3600 segment, poses beyond full wheel extension fell
from 17 to zero facing forward and 19 to zero facing backward. The new run
starts one chassis length before each lane meets the actual upstream apron edge.
Both full approaches had four ray hits at all 225 stations in each orientation.

| Lane and orientation | Poses beyond reach, before → after | Worst deficit after | Minimum chassis clearance after |
| --- | ---: | ---: | ---: |
| 3600 forward | 17 → 33 | 79.51 mm | 288.09 mm |
| 3600 reverse-facing | 18 → 34 | 98.46 mm | 286.18 mm |
| 3602 forward | 17 → 46 | 79.51 mm | 291.27 mm |
| 3602 reverse-facing | 18 → 47 | 98.46 mm | 291.61 mm |

On lane 3600 at X 1074.586, Z 2097.986, the forward-facing center and rear
plus-X wheel both selected the apron. Their height difference was 144.51 mm.
This screen holds the chassis upright, including on grades. It measures
geometric reach and clearance. Actual suspension travel under pitch, roll
and load requires a server replay.

With ROAD_TOOLS on the generator revision above, the world commit available
there, and REPLAY_SOURCE on clean pinned main with its locked frontend dependencies:

```sh
world=f786ff72879b2acc134aae3755ae703cfd0e4f34
for item in receiver-fit profiled-navigation exit-grade transition-apron; do
  (cd "$ROAD_TOOLS" && node "frontend/scripts/i5-sr905-$item.mjs" "$world") > "$item.json" || exit 1
done
node --test scripts/physics/brz-receiver-support.test.mjs
node scripts/physics/brz-receiver-support.mjs "$REPLAY_SOURCE" receiver-fit.json profiled-navigation.json exit-grade.json transition-apron.json
```

Node 24 passed nine focused tests. The comparison printed its receipt and exited
1 on the extended candidate reach screen. Changed files are the BRZ support
probe, focused test and this checkpoint. Road Integration owns the separate
exit footprint. Repeat the two full approaches on its next eligible geometry.
Physical DR-01 input capture and authoritative driving/recovery remain pending.

### Stock BRZ on the outer shoulder

Vehicle parent `77f21214d3e1f6303568116c32f02c9abf04d6d1`, road generator
`d875f4120e3ff4b09f2ec7bcdcb266a190087437`, world
`f786ff72879b2acc134aae3755ae703cfd0e4f34`. The additional argument
selects only the digest-bound outer shoulder as an overlay on the fitted
receiver. The full-width apron supplies the original sampling stations.
Both variants use the same 6.254 m chord joining the shoulder end midpoints.

| Upright Rapier query | Fitted receiver | With shoulder |
| --- | ---: | ---: |
| Midline poses beyond droop, forward | 0 / 64 | 57 / 64 |
| Midline poses beyond droop, reverse-facing | 0 / 64 | 57 / 64 |
| Worst droop margin, forward / reverse-facing | +62.72 / +62.97 mm | −88.29 / −98.54 mm |
| Minimum reported chassis cast distance, either orientation | 0 m (west receiver) | 0 m (shoulder) |

All four wheels returned support rays at all 64 stations in both configurations
and orientations. On the two previously recorded 225-station approaches,
lane 3600 and lane 3602 each retained 17 forward and 18 reverse-facing
poses beyond reach. Their worst deficits also matched the fitted baseline.
The reach calculation fixes the body upright at nominal sag. A zero-distance
chassis query does not measure penetration depth or establish a driven strike.

Using the source and dependency setup above, regenerate the four prior inputs
with ROAD_TOOLS at the generator revision in this section, then run:

```sh
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-transition-apron.mjs \
  f786ff72879b2acc134aae3755ae703cfd0e4f34 --outer-shoulder) > shoulder.json
node --test scripts/physics/brz-receiver-support.test.mjs
node scripts/physics/brz-receiver-support.mjs "$REPLAY_SOURCE" receiver-fit.json \
  profiled-navigation.json exit-grade.json transition-apron.json shoulder.json
```

Ten focused tests passed. The comparison printed its receipt and exited 1 on
the candidate support screen. Changed files are the probe, its focused test,
and this checkpoint. Road Integration owns the connected taper and clearance
review. Repeat these matched stock-BRZ queries on that geometry before an
authoritative controlled drive. Physical DR-01 capture remains open.

### Stock BRZ on the full-width lane 3602 taper

Vehicle parent `07015009f169efdda40afb563f490afa2db39515`; Road Integration
`3bb2fb4789452eb46d45928f660e6d719c80bcc5`; main world
`f786ff72879b2acc134aae3755ae703cfd0e4f34`. The support probe now follows
all 13 segments between serialized taper row centers. It uses identical
positions and orientations on the fitted receiver with and without the pinned
taper. Each segment includes both endpoints with its own heading.

| Upright Rapier query | Fitted receiver | With taper |
| --- | ---: | ---: |
| Four recovery ray hits, each orientation | 1,060 / 1,060 | 1,060 / 1,060 |
| Beyond nominal full droop, forward / reverse-facing | 0 / 0 | 89 / 89 |
| Minimum wheel margin, forward / reverse-facing | +62.66 / +62.90 mm | −43.50 / −48.92 mm |
| Minimum chassis cast distance, either orientation | 0 m | 0 m |

All 89 misses occurred among the 100 poses on the final climb to the receiver.
Both worst cases were at game X/Z (1080.018457, 2088.396982). The taper
supported the center and both limiting wheel rays (rear +X facing forward,
front −X facing backward). On each retained 225-station freeway approach,
the counts remained 17 forward and 18 reverse-facing with either placement set.

Use the source, dependencies, and prior four input receipts described above.
With ROAD_TOOLS at the Road Integration SHA, including the pinned main commit
in its Git history, reproduce from a clean vehicle checkout:

```sh
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-exit-taper.mjs \
  f786ff72879b2acc134aae3755ae703cfd0e4f34) > taper.json
node --test scripts/physics/brz-receiver-support.test.mjs
node scripts/physics/brz-receiver-support.mjs "$REPLAY_SOURCE" receiver-fit.json \
  profiled-navigation.json exit-grade.json transition-apron.json taper.json
```

Twelve focused tests passed. The geometry comparison printed its receipt and
exited 1 as expected on the candidate. Changes are the support probe, its
tests and this checkpoint. The upright reach result isolates the final climb
for the road owner. A settled, pitched, moving chassis requires a native
replay on eligible geometry. Physical-control and two-player tow gates remain open.

### Lane 3602 to 4290 on the earlier receiver arc

Vehicle parent `0348a6e5a756dbba81784bbdc5a4836dd498e463`. Road fixture
`south-bay-i5-sr905-early-truck-arc-v1` at `fd26bd6dccb8b77a9d4be8bab6e96edddf403da4`
uses main `f786ff72879b2acc134aae3755ae703cfd0e4f34` and the
`binational_practice` collision SHA-256
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`.
The arc defines plan coordinates only. The vehicle fixture samples its
32 chords facing forward in the full installed source and again with the
two fitted receiver replacements. Each chord includes its own endpoints.
Fixed rays start at game Y 7.657663 m with 6 m reach.

| Stationary stock-BRZ query | Installed | Fitted |
| --- | ---: | ---: |
| Poses passing the center and four-wheel recovery screen | 241 / 352 | 241 / 352 |
| Minimum full-droop margin among passing poses | +28.86 mm | +18.88 mm |
| Minimum upright chassis cast distance among passing poses | 0.480 m | 0.481 m |

First fitted failure, zero-based chord 3, sample 7: center X/Z
(1086.783005, 2092.794316) on `bi-i5-0-1` at Y 4.618116 m. The
front −X wheel ray hits `binational-land-16-38` at Y 2.336552 m. The
other three rays hit the freeway. The JSON retains all four wheel witnesses
at the first failure on each affected chord. The surface fit leaves 111
poses outside the recovery screen. This measures synthetic upright poses.
Native suspension, control and recovery during driving remain open.

With the road generator at the SHA above, main available in its Git history,
and REPLAY_SOURCE the clean pinned main checkout with locked frontend dependencies:

```sh
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-receiver-turn.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34 --early-truck-arc) > early-arc.json
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-receiver-fit.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34) > receiver-fit.json
node --test scripts/physics/brz-receiver-support.test.mjs
node scripts/physics/brz-receiver-support.mjs --early-arc "$REPLAY_SOURCE" receiver-fit.json early-arc.json
```

Thirteen focused tests passed. The measurement printed its receipt and exited
1 on candidate support. Changes cover this checkpoint, the probe and its
focused test. Road Integration owns the continuous taper pavement. The next
vehicle check is a matched rerun at the failing chord on that replacement.

### Stock BRZ on the continuous early taper

Vehicle parent `083e821b76616cad0738ed496e8af6aca8324aa0`, road generator
`ec72060eeee2ffdf351d00ebe5df44f198293acd`, installed source
`f786ff72879b2acc134aae3755ae703cfd0e4f34`. The comparator adds the
pinned early taper to the original installed collision set in memory.
It uses the same arc stations, headings, ray heights and stock BRZ
dimensions as the preceding witness. No fitted receiver replacements
are part of this road candidate.

On chord 3, the four-wheel reach and upright chassis screen improved from
7/11 installed poses to 11/11 candidate poses. At the previous failure
(sample 7), the front −X droop margin went from −2.217 m on terrain to
+0.113 m on the taper. The chassis cast there went from 0.540 m to 0.472 m.

**Full arc result: held.** All 352 sampled poses had nearby surfaces and
positive chassis clearance, but 20 exceeded full droop: five on chord 14,
eleven on 15 and four on 16. Adjacent chords include their endpoints.
At chord 14 sample 6, X/Z (1083.194070, 2083.251222), the center and
front wheels hit `bi-sr905-west-0`; both rear wheels hit the taper.
The rear −X wheel surface was 0.327 m below the center, 0.262 m beyond
the available extension at nominal upright sag. Across the arc the
smallest chassis cast was 0.154 m. This is a stationary Rapier WASM
fixture. Dynamic suspension, driver input, staged recovery and physical
controls remain unverified.

Reproduce with ROAD_TOOLS at the road generator revision, REPLAY_SOURCE at
the installed source with its locked Rapier dependency, and both revisions
available to the generator. Run from the vehicle checkout:

```sh
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-receiver-turn.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34 --early-truck-arc) > early-arc.json
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-early-taper.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34) > early-taper.json
node --test scripts/physics/brz-receiver-support.test.mjs
node scripts/physics/brz-receiver-support.mjs --early-taper-witness "$REPLAY_SOURCE" early-arc.json early-taper.json
```

Node 24.24.0 passed all 14 focused tests; the measurement emitted all four
wheel hits and exited 1 for the candidate. Changed files are this checkpoint,
the probe and its focused test. Road Integration owns the taper/receiver
elevation fit. Repeat chords 14–16 on the corrected revision before
advancing the vehicle replay.

### Stock BRZ on the fitted I-5 exit taper

Road candidate `5d16dc5b6b251cbad8e35439a4df7492c3cea270`, vehicle
parent `c0b9e83554ff90abd3b4b0267d9314413718330c`, source world
`f786ff72879b2acc134aae3755ae703cfd0e4f34`. The disposable
`south-bay-i5-sr905-support-fit-v1` overlay is bound to patch digest
`c5d1a917660018819e2b830676f16b90130a6dc4b33b64553d83aa580fcf5fc9`.
The new witness uses the same stationary stock vehicle, collision set and
32 chords as the linear-taper comparison above.

| Full arc, 11 poses per chord including endpoints | Linear taper | Fitted taper |
| --- | ---: | ---: |
| Poses with a wheel beyond available extension | 20 / 352 | 166 / 352 |
| Minimum upright chassis clearance | 0.154 m | 0.247 m |

All 11 poses on each of chords 0–14 exceeded wheel reach on the fit, as
did one on chord 15. The largest shortfall was 0.217 m on chord 11.
At chord 14 sample 6, the center hit `bi-sr905-west-0` and all four
wheel rays hit the fitted taper. Front −X/+X margins were +0.094/+0.055 m,
rear −X/+X margins +0.001/−0.071 m. The earlier rear −X shortfall improved
at this pose, but the opposite rear wheel exceeded extension.

Use ROAD_TOOLS at the candidate above and REPLAY_SOURCE at the pinned world
with its locked frontend dependencies. From the vehicle checkout run:

```sh
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-receiver-turn.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34 --early-truck-arc) > early-arc.json
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-early-taper.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34 --fit-support) > support-fit.json
node --test scripts/physics/brz-receiver-support.test.mjs
node scripts/physics/brz-receiver-support.mjs --support-fit-witness "$REPLAY_SOURCE" early-arc.json support-fit.json
```

Node 24.24.0 passed 15 focused tests. The measurement emitted the wheel
hits and exited 1. Changes cover this checkpoint, the comparator and its
focused test. Road Integration owns the next pavement revision. On that
revision, repeat chord 11 and the chord 14 sample 6 witness, then the
same complete arc before advancing to a driven replay. Authoritative
suspension/contact, physical controls and staged recovery remain open.

### Stock BRZ on the I-5 pavement boundary split

Vehicle parent `ffc5e304b785da974fd9d5e8040674c496d1ca0e`, Road Integration
`c7890be3f878b7b593d1cf66ab79629dbcbff1c8`, installed source
`f786ff72879b2acc134aae3755ae703cfd0e4f34`. The vehicle probe adds the
88 exterior triangles as one fixed Rapier mesh to the installed-source
fixture and retains its surrounding collision. It uses the same 352 stationary
upright poses and stock wheel offsets as the preceding support-fit screen.

| Offline measurement | Prior support fit | Edge split |
| --- | ---: | ---: |
| Poses exceeding available suspension extension | 166 | 82 |
| Largest extension shortfall | 0.217 m | 0.267 m |
| Minimum chassis clearance | 0.247 m | 0.119 m |

The edge-split result fails the recovery screen. At chord 10, sample 0
(X 1083.880957, Z 2087.572568), the center hit the exterior at Y 4.942307 m;
the rear +X wheel hit bi-i5-0-1 at Y 4.610346 m. All 11 poses on chord 11
still exceeded available extension. At chord 14, sample 6, both front rays
hit bi-sr905-west-0, both rear rays hit the exterior, and the rear +X
extension shortfall was 0.071 m. All four rays found surfaces at all 352 poses.

Use ROAD_TOOLS at the road commit above and REPLAY_SOURCE at the installed
source with its locked frontend dependencies. From the vehicle checkout:

```sh
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-receiver-turn.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34 --early-truck-arc) > early-arc.json
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-edge-split.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34) > edge-split.json
node --test scripts/physics/brz-receiver-support.test.mjs
node scripts/physics/brz-receiver-support.mjs --edge-split-witness "$REPLAY_SOURCE" early-arc.json edge-split.json
```

The probe, its focused test and this checkpoint changed. Node 24.24.0 passed
16 tests. The measurement command emitted the receipt and exited 1 for the
candidate. Road Integration owns the cross-slope and receiver transition.
Repeat the chord 10 and chord 14 witnesses on its replacement. Actual moving
suspension, control-device replay and staged recovery remain open.

### Stock BRZ on the graded I-5 widening

Vehicle parent `4e55abf08887b8993fea78a9749876f605a1dd2c`.
Road input `bc45fdcad223d51dab8917206653a512dbb99d5e`,
`south-bay-i5-sr905-graded-edge-v1`, exterior SHA-256
`5e9082f6d8277e9558a68c5892934f3da1e7d36d37427f56a81e4cf3b798146b`.
Installed source `f786ff72879b2acc134aae3755ae703cfd0e4f34`;
map and directed lane graph digests are checked by the probe.

| Upright recovery measurement over the same 352 poses | Edge split | Graded edge |
| --- | ---: | ---: |
| Poses beyond suspension extension | 82 | 26 |
| Largest extension shortfall (m) | 0.267 | 0.623 |
| Minimum clearance in downward chassis cast (m) | 0.119 | 0 |

All four wheel rays found surfaces at every pose. At chord 10 sample 0 the
rear +X margin improved from −0.267 to +0.037 m. At chord 14 sample 6 the
front rays hit `bi-sr905-west-0` and both rear rays hit the graded exterior.
Rear −X/+X extension shortfalls were 0.573/0.623 m. The chassis cast had
zero clearance against the west receiver on chords 12–14, including X/Z
(1083.409608, 2085.625344) on chord 12.

Use the road and installed revisions above for ROAD_TOOLS and REPLAY_SOURCE.
With the locked frontend dependencies, run from the vehicle checkout:

```sh
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-receiver-turn.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34 --early-truck-arc) > early-arc.json
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-edge-split.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34 --grade-transition) > graded-edge.json
node --test scripts/physics/brz-receiver-support.test.mjs
node scripts/physics/brz-receiver-support.mjs --edge-split-witness "$REPLAY_SOURCE" early-arc.json graded-edge.json
```

All 17 focused tests passed on Node 24.24.0. The measurement emitted its
receipt and exited 1. Road Integration owns the west-receiver handoff.
Repeat the chassis cast on chord 12 and the rear wheel checks on chord 14
after the fit changes. This evidence comes from offline stationary Rapier
queries. Authoritative moving contact, controls, and staged recovery remain open.

### Stock BRZ on the disposable terminal partition

Vehicle parent `5c0e4f55627fe3c3e8beefa3f920212aa14d2d24`.
Road candidate `5bdd97614b92e7cd05e0be4a6d80a62f4b17dcc8`, shared-world
source `f786ff72879b2acc134aae3755ae703cfd0e4f34`, directed lanes 3602 → 4290.
The stationary Rapier 0.12.0 comparison uses two isolated worlds with the
same footprint. One contains only the graded exterior. The other contains
only the partition triangles, grouped by their proposed pavement owners.
Installing either over the original receiver colliders would produce a
different measurement. The tool pins the arc, both surfaces, the collision
source digest and the assignment of faces to owners.

| Matched upright pose | Graded exterior only | Terminal partition only |
| --- | ---: | ---: |
| Chord 12, sample 1, chassis clearance | 0.445 m | 0 m against widening |
| Chord 14, sample 6, rear −X extension margin | +0.042 m | −0.573 m |
| Chord 14, sample 6, rear +X extension margin | −0.009 m | −0.471 m |

At chord 12 all four wheel rays still hit within extension. The chassis cast
independently returned zero. At chord 14 both front rays hit the west receiver
and both rear rays hit the widening. Negative margins indicate how far beyond
stock suspension reach the queried surface lies in this upright pose.

With the pinned road checkout in ROAD_TOOLS and its shared-world source
commit available, reproduce from the vehicle checkout:

```sh
inputs=$(mktemp -d)
world=f786ff72879b2acc134aae3755ae703cfd0e4f34
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-receiver-turn.mjs "$world" --early-truck-arc) > "$inputs/early-arc.json"
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-edge-split.mjs "$world" --grade-transition) > "$inputs/graded-edge.json"
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-terminal-partition.mjs "$world") > "$inputs/terminal-partition.json"
AVENSKY_TERMINAL_INPUTS="$inputs" node --test scripts/physics/brz-receiver-support.test.mjs
node scripts/physics/brz-receiver-support.mjs --partition-witness "$inputs/early-arc.json" "$inputs/graded-edge.json" "$inputs/terminal-partition.json"
```

All 18 focused tests passed with the inputs supplied on Node 24.24.0.
The probe, focused test and this checkpoint changed. Road Integration owns
the longer approach fit. Repeat both poses when the fitted boundary changes.
Moving server contact, effective-room driving, physical inputs and two-player
recovery remain open.

### Stock BRZ on the fitted terminal approach

Vehicle parent `6d79efd7e01cf21dfe90b80c1cc675a460e76fa6`. Use road revision
`c2c6df5ac373722b85111b522109bfd6c09b43a3` and the same installed source
`f786ff72879b2acc134aae3755ae703cfd0e4f34`. Supplying the optional fourth
fixture compares the partition and fitted approach at identical X/Z positions
and headings. Each pose uses the upright, surface-relative height of its own
world. The script binds the fitted triangle coordinates and pavement owners
to SHA-256 `90bda09dbb4799094fa0ac6b94a65a7a5bb877caf39bfa0af50f072d58731c3f`.

| Chord, sample | Chassis clearance, partition → fit | Rear +X extension margin, partition → fit |
| --- | ---: | ---: |
| 12, 1 | 0 → 0.396 m | +0.022 → −0.030 m |
| 14, 6 | 0.510 → 0.386 m | −0.471 → −0.038 m |

All eight fitted wheel rays hit geometry. Three wheels per pose fell within
stock extension. At chord 12 all four rays hit the widening. At chord 14 the
front pair hit `bi-sr905-west-0` and the rear pair hit the widening.
Road Integration owns the west tie-in. Repeat these two stationary Rapier
queries on its replacement before moving-server or physical-control acceptance.

Generate the three terminal inputs with the preceding commands and run:

```sh
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-terminal-partition.mjs "$world" --fit-approach) > "$inputs/approach.json"
AVENSKY_TERMINAL_INPUTS="$inputs" AVENSKY_APPROACH_INPUTS="$inputs" node --test scripts/physics/brz-receiver-support.test.mjs
node scripts/physics/brz-receiver-support.mjs --partition-witness "$inputs"/{early-arc,graded-edge,terminal-partition,approach}.json
```

All 19 focused tests passed with both input directories supplied, including
the altered-face rejection and the two stock suspension witnesses.

### Stock BRZ across the relocated west tie

Road generator `9605fa81cab2ca7af567cf6d1e80abd79659839b` and authored world
`f786ff72879b2acc134aae3755ae703cfd0e4f34`. The stationary Rapier 0.12.0
probe loads the replacement strip and the clipped west receiver. It faces
along the strip at station 1.950028 m, where the road generator located its
largest side step. Both poses use the stock upright dimensions and nominal
sag, with height set from the surface under the vehicle center.

| Measurement | Centered on the strip | Center 0.35 m inside the measured edge |
| --- | ---: | ---: |
| Chassis clearance | 0.366 m above strip | 0 m against `bi-sr905-west-0` |
| Front −X / +X wheel ray owners | strip / strip | strip / west receiver |
| Rear −X / +X wheel ray owners | strip / strip | strip / no hit in fixture |
| Rear −X / +X extension margin | −0.022 / −0.026 m | −0.021 m / unavailable |

Run from the vehicle checkout with frontend dependencies installed and the
specified generator checkout in ROAD_TOOLS:

```sh
input=$(mktemp)
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-relocated-west-tie.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34) > "$input"
AVENSKY_WEST_TIE_INPUT="$input" node --test scripts/physics/brz-west-tie.test.mjs
node scripts/physics/brz-west-tie.mjs "$input"
```

Both focused tests passed on Node 24.24.0 using the generated fixture.
The edge pose fails the stationary chassis clearance check. Road Integration
owns the side join. Vehicle Physics should repeat these poses on its next
revision with surrounding colliders before advancing a moving server replay.
Physical controls, dynamic suspension, the effective room and recovery remain open.

### Protected west entry with surrounding collision

Vehicle parent `cb02b5667727567263074fa3449221e3ea1921b2`. The two pinned
road generators are the relocated tie at `9605fa81cab2ca7af567cf6d1e80abd79659839b`
and protected strip at `7d852298aa31a602306d8678bca4a293001820ce`.
Both use `binational_practice` at `f786ff72879b2acc134aae3755ae703cfd0e4f34`.
Road Integration's subsequent entry-ownership study at `c3d22305` retains
the protected-strip geometry. Its proposed ownership cuts remain inactive.

The vehicle probe now also accepts the clean pinned source checkout. It loads the
installed collision fixture, replaces only the west receiver with the retained
west faces and the trial strip, then queries the same stock upright poses. A
separate unmodified fixture supplies the installed baseline. Reported clearance
and extension margins are stationary Rapier 0.12 measurements in game metres.

| Pose and quantity | Relocated tie | Protected strip |
| --- | ---: | ---: |
| Centered chassis clearance | 0.366 | 0.381 |
| Chassis clearance 0.35 m inside edge | 0 | 0.301 |
| Rear +X extension margin there | −2.359 | −2.428 |

At the inset pose the rear +X ray reaches terrain `binational-land-16-38`
in both assemblies. The tire cannot reach that hit at nominal sag. At X/Z
(1078.666908, 2085.529245) the center ray also hits terrain. Moving the pose
0.05 m forward along the strip puts the center ray on `bi-sr905-west-0`.
Moving it 0.05 m backward puts it on `bi-i5-0-1` and produces zero chassis
clearance against `bi-sr905-west-0`. A ray landing on an authored triangle
does not establish loaded wheel contact.

Use the previous section's command to generate the relocated input in
AVENSKY_WEST_TIE_INPUT. Set ROAD_TOOLS to the protected generator checkout
and AVENSKY_WEST_SOURCE to the clean pinned world checkout with frontend
dependencies installed. Run from the vehicle checkout:

```sh
export AVENSKY_PROTECTED_WEST_INPUT=$(mktemp)
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-west-side-transition.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34 --protect-ramp) > "$AVENSKY_PROTECTED_WEST_INPUT"
node --test scripts/physics/brz-west-tie.test.mjs
node scripts/physics/brz-west-tie.mjs "$AVENSKY_PROTECTED_WEST_INPUT" "$AVENSKY_WEST_SOURCE"
```

All three focused tests passed with zero skips on Node 24.24.0. Changed files
are the west-tie probe and test, the shared receiver-support fixture loader
and this checkpoint. Road Integration owns the next lane-preserving fit.
Vehicle Physics can repeat these matched poses when its collision mesh changes.
Moving server contact, physical inputs, recovery and the effective room remain open.

### SR-905 upstream return and downstream inboard strip

Vehicle branch parent `df31a8bd04044fac6d5963da59c792cd55e4699e`.
Road generator `a38fbf32674fb18137478be1d11e0496706411d9`; installed-source
world `f786ff72879b2acc134aae3755ae703cfd0e4f34`. The probe binds both
generated inputs by digest and uses the existing stock upright BRZ dimensions
and Rapier 0.12.0 suspension and chassis queries.

| Upstream shared edge, 4 m chord | Four rays passing the support screen | Beyond nominal droop among those poses |
| --- | ---: | ---: |
| Installed collision | 42/42 | 0 |
| Parent mesh alone | 0/42 | — |
| Parent plus upstream return | 42/42 | 42 |

The last case has 0.411086 m minimum sampled chassis clearance but a worst
extension deficit of 0.071628 m (rear −X). At the downstream strip, 29 of 105
installed-source poses pass the four-ray screen, nine of them beyond droop.
On the isolated 1.6 m strip all four rays miss in all 105 centered poses.
The fixture's front and rear wheel-center spans are 1.68 and 1.78 m. This
isolated surface depends on adjacent pavement. Its 6.042604 m² overlap
with the parent still needs a single collision owner before a combined replay.

From the vehicle branch, set ROAD_TOOLS to the road generator checkout above
with the pinned world commit fetched. Set BRZ_SOURCE to the clean world checkout
with its frontend dependencies installed. Run with Node 24:

```sh
world=f786ff72879b2acc134aae3755ae703cfd0e4f34
export BRZ_PARENT=$(mktemp) BRZ_EXTENSION=$(mktemp)
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-protected-cut-blend.mjs "$world") > "$BRZ_PARENT"
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-upstream-return.mjs "$world") > "$BRZ_EXTENSION"
export BRZ_SOURCE
node --test scripts/physics/brz-upstream-return.test.mjs
node scripts/physics/brz-upstream-return.mjs "$BRZ_PARENT" "$BRZ_EXTENSION" "$BRZ_SOURCE"
```

The probe, its focused test and this checkpoint are the vehicle changes.
Both focused tests passed with zero skips. These are stationary source-fixture
measurements. Vehicle Physics next repeats the poses on a road-owner combined
collision fixture, then checks moving suspension loads. Physical controls,
server recovery, effective shared room and two-player towing remain open.

### Stock BRZ on the trimmed parent/strip seam

Vehicle parent `81d9d93766d056376735710fef3823d9a7c6b722`. Road Integration
fixture `south-bay-i5-sr905-trimmed-parent-v1` at
`bad30b752ee072382b24732858bad52857d22eb7` removes the duplicate surface
inside the study. World and stock vehicle source are pinned to
`f786ff72879b2acc134aae3755ae703cfd0e4f34`, map `binational_practice`.
The probe checks the full input digest before reading geometry and uses the
existing Rapier 0.12.0 suspension-ray and chassis queries. For each heading
it places the upright BRZ at the same 39 positions along the 3.776629 m
shared side, shifted 10 cm along the start edge toward the strip interior.

| Collision input | Heading | Four-wheel ray screen | Beyond nominal extension among passing poses | Lowest droop margin |
| --- | --- | ---: | ---: | ---: |
| Installed source | Toward I-5 | 39/39 | 18/39 | −0.538680 m |
| Installed source | Toward westbound SR-905 | 39/39 | 16/39 | −0.538939 m |
| Isolated trimmed parent and strip | Toward I-5 | 3/39 | 3/3 | −0.377994 m, front −X |
| Isolated trimmed parent and strip | Toward westbound SR-905 | 3/39 | 3/3 | −0.378182 m, rear +X |

The trimmed parent owned both lowest wheel hits. In each orientation the
three poses with all four ray hits had positive sampled chassis clearance
(minima 0.421493 m toward I-5 and 0.411478 m on return). None passed the
upright suspension screen. The two-mesh case omits adjacent roads, so a
missing ray there establishes only the boundary of the fixture. These static
samples do not establish moving wheel loads or loss of control.

From the vehicle branch with Node 24, use a road tools checkout at the
generator commit above and a clean BRZ_SOURCE checkout at the pinned world
revision with its frontend dependencies installed:

```sh
world=f786ff72879b2acc134aae3755ae703cfd0e4f34
export BRZ_TRIMMED=$(mktemp)
export BRZ_SOURCE
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-downstream-ownership.mjs "$world") > "$BRZ_TRIMMED"
node --test scripts/physics/brz-trimmed-seam.test.mjs
node scripts/physics/brz-trimmed-seam.mjs "$BRZ_TRIMMED" "$BRZ_SOURCE"
```

Both focused tests passed without skips. Changed files are the two
`brz-trimmed-seam` scripts and this checkpoint. Road Integration owns the
continuous freeway tie and its surrounding collision fixture. Vehicle Physics
can repeat the matched poses on that revision before a moving server replay.
Effective-room, physical-control and two-player towing verification remain open.

### Stock BRZ steering room and wheel support at the shared ramp exits

Vehicle parent `0a6ba456e903de1eb6662c09d9e65be353bd7ec8`.
The source-only fixture consumes Road Integration's GPS receipt from
`b09cc6c9fd1d6d14491c04e36c38163a1670cc55` for the shared road draft at
`426743255bf5d92aee11a289e466a6f7de2d6c39`. It verifies the complete receipt
digest, collision file, five support records and stock server vehicle setup.
The world is `binational_practice`. These cases use junction 1163, from ramp
4291 to two different lanes on `bi-i5-1-0`.

The probe fixes the upright chassis center at the sharpest interior vertex
of each exit. It rotates the heading from the incoming to outgoing GPS segment
in increments of at most 5°. At each heading it samples the four stock wheel
centers and the chassis center against the upper surface of the five named
pavement ribbons. The receipt records the wheel coordinates, support IDs and
height above full extension when the chassis sits at nominal sag. It does
not resolve chassis roll, tire forces or collisions with surrounding props.

A separate low-speed bicycle model treats the GPS polyline as a rear-axle
guide. The 2.60 m stock wheelbase and 0.60 rad nominal steering lock give
a 3.800 m full-lock radius. For a circular turn tangent to both adjacent
segments, each segment must supply the radius times the tangent of half the
heading change. The shorter segment sets the available length. A driver who
turns earlier or takes a wider line can follow a different trajectory.

| Directed exit | Heading change | Upright poses with four wheel heights within droop | Smallest extension margin | Needed / available length on each tangent |
| --- | ---: | ---: | ---: | ---: |
| 4291 → 3608 | 91.171° | 20/20 | 22.53 mm | 3.879 / 0.876 m |
| 4291 → 3606 | 16.917° | 5/5 | 23.36 mm | 0.565 / 1.192 m |

The first turn cannot fit this stock full-lock circle between its adjacent
GPS vertices. The comparison turn has room under the same model. All 100
sampled wheel positions found pavement within nominal extension. These are
stationary geometry queries and a steering calculation. Native tire contact
and the driver's response at speed still need a moving replay.

From this branch, set ROAD_TOOLS to a clean checkout of the road tool commit above
and BRZ_SOURCE to a clean checkout of the road candidate. The road tool checkout
must have the candidate commit available to Git. Run with Node 24:

```sh
candidate=426743255bf5d92aee11a289e466a6f7de2d6c39
export BRZ_SOURCE
export BRZ_EXITS=$(mktemp)
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-route-exits.mjs "$candidate" "$BRZ_SOURCE") > "$BRZ_EXITS"
node --test scripts/physics/brz-shared-exit.test.mjs
node scripts/physics/brz-shared-exit.mjs "$BRZ_EXITS" "$BRZ_SOURCE"
```

The two focused tests passed on Node 24.24.0. Changed files are the shared-exit
probe, its regression and this checkpoint. Vehicle Physics owns the matched
moving stock-BRZ replay using the receipt's 50% start, comparing destinations
3608 and 3606 with the same entry speed. Record actual steering, four wheel
loads and owners, chassis clearance, forward progress and resets. The current
runner lacked Cargo and rustc. Human input, staging and two-player tow checks
remain open. This batch changes no vehicle calibration.

### Paired exit controls at the 50% start (local driving checkpoint)

Vehicle parent `3c86854d3f7bb7b5433f5aa22b06641f531ccf5e`; road candidate
`426743255bf5d92aee11a289e466a6f7de2d6c39`. Using the BRZ_SOURCE and
BRZ_EXITS from the preceding recipe, run:

```sh
node --test scripts/physics/brz-{shared-exit,exit-controls}.test.mjs
node scripts/physics/brz-exit-controls.mjs "$BRZ_EXITS" "$BRZ_SOURCE"
```

The same start pose, synthetic 5 m/s entry and 30 Hz control cadence feed
the candidate's lane pilot and planar bicycle preview. The fixture applies
the stock steering sign/lock conversion and speed/stop controls from the
candidate's South Bay native-driver harness. Both previews stopped on the
intended receiver. On 3608 the command reached full lock on 68 of 401 sends
and the maximum guide error was 3.060 m. On 3606 the command peaked at 0.829
of lock across 366 sends and the maximum error was 0.294 m. The first case
exceeds the existing 2.25 m South Bay guide tolerance in the planar model.
The first peak occurred at station 31.191 m, 5.833 s after entry.

Changed files are the exit-control fixture and test, the shared source
verification in brz-shared-exit.mjs and this checkpoint. Four focused
tests passed on Node 24.24.0. Vehicle Physics owns the native comparison
of actual wheel loads, contact IDs, steering and forward progression.

### Wheel footprints at peak guide error on the updated shared road

Vehicle parent `65d93ffd9c1d7823c1b04d85a980e4915f203446`. The road
candidate is `dffbd35fe394638361ffb160074cf1df092068d4` on #638. Its navigation
export contains 11,705 lanes, down from 11,749 at the earlier pin. Both tested
exits still use junction 1163. The comparator accepts the digest of each
revision's independently regenerated receipt and verifies the clean road
checkout, collision payload, support records and stock vehicle setup.

At the actual peak-error pose of each planar preview, all four nominal wheel
centres project onto the named SR-905 west pavement. On exit 4291→3608, peak
guide error is 3.060 m at 5.833 s and the smallest nominal droop margin is
28.3 mm at rear +X. On 4291→3606 the corresponding values are 0.294 m at
4.200 s and 22.7 mm at front +X. These are static vertical queries against
the receipt's pavement at simulated poses. Native wheel loads, steering,
chassis attitude and collider contacts still require a server replay.

Use clean road and tool checkouts as in the preceding recipe. Pin ROAD_TOOLS
to `b09cc6c9fd1d6d14491c04e36c38163a1670cc55` with the candidate commit
available in its Git object store. From the vehicle checkout:

```sh
candidate=dffbd35fe394638361ffb160074cf1df092068d4
export BRZ_SOURCE BRZ_EXITS
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-route-exits.mjs "$candidate" "$BRZ_SOURCE") > "$BRZ_EXITS"
node --test scripts/physics/brz-{shared-exit,exit-controls}.test.mjs
node scripts/physics/brz-exit-controls.mjs "$BRZ_EXITS" "$BRZ_SOURCE"
```

Changed files are the shared-exit sampler, exit-control probe, exit-control
regression and this checkpoint. Vehicle Physics owns the matched native run
at the same two starts and the measurement of the limiting wheel on each exit.

Node 24.24.0 passed four focused tests on each of the two pinned candidates,
with zero skips. This runner had neither Cargo nor rustc available on PATH.

### Preserve the I-5 replay witness across unrelated shared-world updates

Vehicle parent `792ddd826d5fbc768e8ecb96d5ca0d8eebf6ac5c`. The current shared-road
draft is `8936913b77ce71f693213561c2d261402719a2d1` on #638. Its complete route
receipt changed to
`ebed3f45234a9c6c9b14fb3643a67520e3f7597028847a390ce341bc4172ee3b`
after Silver Strand and Cays work changed the installed collision and
navigation payloads.

The vehicle probe now hashes a narrower native-replay witness independently
of that whole-map receipt. It includes both selected directed exits, the five
support-record digests, all three pinned approach fractions, target poses and
paths. The witness is
`64d4971e632c5ad3470da5efa0cf68cfddac0d36deb179594381ae15955018d1`
on both the preceding `dffbd35f` candidate and current `8936913b` draft.
Changing a selected exit point changes the digest in the focused regression.
This establishes that the exact I-5 fixture did not move; it does not extend
the earlier static evidence to Silver Strand or claim a native drive.

Regenerate the current receipt using the existing clean road-tool and source
checkouts, then run:

```sh
candidate=8936913b77ce71f693213561c2d261402719a2d1
export BRZ_SOURCE BRZ_EXITS
(cd "$ROAD_TOOLS" && node frontend/scripts/i5-sr905-route-exits.mjs "$candidate" "$BRZ_SOURCE") > "$BRZ_EXITS"
node --test scripts/physics/brz-{shared-exit,exit-controls}.test.mjs
node scripts/physics/brz-exit-controls.mjs "$BRZ_EXITS" "$BRZ_SOURCE"
```

Four focused Node tests pass on Node 24.24.0. The sharp and comparison exits
retain their prior planar error and nominal support results, so do not repeat
the unchanged static proof. The next owner is an authorized Rust runner for
the first matched moving replay: actual steering, four wheel loads and owners,
chassis clearance, forward progress and reset count on 4291→3608 versus
4291→3606. Cargo and rustc were unavailable in this workspace. Human input,
staging and two-player towing remain separate gates.

### Require a complete native receipt before accepting the matched I-5 replay

Vehicle parent `f4d5d7f8c57d41f49fe99d96eeded11088db283a`. The focused
report verifier binds the pending moving stock-BRZ comparison to road draft
`8936913b77ce71f693213561c2d261402719a2d1`, world
`binational_practice`, vehicle setup blob
`2f5dd30f382c3fd632f22eb3d8f191a484161bfa` and the unchanged narrow
exit witness
`64d4971e632c5ad3470da5efa0cf68cfddac0d36deb179594381ae15955018d1`.

One JSON receipt must contain both 4291→3608 and 4291→3606 from the same
5 m/s start. For each exit it requires the intended receiver, positive forward
progress and chassis clearance, bounded steering, zero resets, and all four
stock wheels with nonnegative minimum and positive peak loads, uninterrupted support and named
contact owners. Stale geometry, a partial or duplicate comparison and missing
measurements fail before the evidence can be summarized.

Run the verifier's focused offline regression with Node 24:

```sh
node --test scripts/physics/verify-brz-exit-native-report.test.mjs
node scripts/physics/verify-brz-exit-native-report.mjs "$NATIVE_REPORT"
```

This batch verifies the evidence contract only. No native report was produced
in this workspace because Cargo and rustc are unavailable. It does not claim
a server drive, installed-room result, human control, staging, physical-device
or two-player towing acceptance. The next owner remains an authorized Rust
runner that can execute the two matched exits and supply the source-bound JSON.

The initial local verifier accepted an unrelated entry pose and a case with
only one contact sample for one wheel versus 180 for its peers. The completed
verifier checks the shared entry and each case's observed entry at float32
precision against the lane 4291 midpoint and heading. Each case reports
`sampledTicks`, independent of input packet count. Each wheel must account
for every sampled tick. The summary records the supplied server commit.
These checks validate consistency of a supplied summary; the native run and
raw tick trace remain necessary to establish that the measurements occurred.

Changed files are this checkpoint and
`scripts/physics/verify-brz-exit-native-report{,.test}.mjs`. Six offline
regressions passed with Node 24.24.0. The midpoint and heading were also
checked against both directed exits in the pinned #638 navigation and the
matching narrow witness. A full road-generator regeneration exited 137 in
this workspace. The existing verified witness was used for the comparison.
Next owner is the vehicle replay operator for both stock-BRZ runs.

### Verify where the stock BRZ actually stopped on each receiving lane

Vehicle parent `01ec52cb9653dd4cff7da862d19cd58a4daedafa`, branch
`pipeline/driving-and-towing`. The matched source control remains #638
`8936913b77ce71f693213561c2d261402719a2d1`. Navigation blob
`0c0c2e11dd95a2061ebd4368e470376632358dc3` places the two target
midpoints 7.30 m apart, with lane 3607 between them. Both carry the
pavement ID `bi-i5-1-0`. A synthetic report for 3608 could previously
record the final coordinates of 3606 and still pass.

Version 2 of the report requires a per-case `stop: {x,z,speedMps}` from
the final server observation in world metres and metres per second.
Supply measured vehicle coordinates, including lateral tracking error.
The verifier checks that the centre is inside the requested lane (1.825 m
half-width), within 4 m along the lane of its midpoint, and below 0.6 m/s
in speed magnitude. Version 1 lacks the required stop evidence. The
endpoint check is horizontal; retain native wheel owners, loads, attitude
and clearance in the replay trace for deck attribution.

Changed the exit report verifier, its focused regression and this checkpoint.
The wrong-lane regression failed before the fix and passed afterward.
Seven offline verifier tests passed with Node 24.24.0. Reproduce with:

```sh
node --test scripts/physics/verify-brz-exit-native-report.test.mjs
node scripts/physics/verify-brz-exit-native-report.mjs "$NATIVE_REPORT"
```

Next owner is the native vehicle replay operator for 4291→3608 and
4291→3606. Record each final observed stop alongside the raw wheel trace.
This workspace had no Rust runner or physical control capture. The inactive
#542 mesh has a separate SR-905 clearance hold. Installed-world driving,
human control feel and two-player recovery remain open.

### Identify the pavement under each wheel at the I-5 stop

On vehicle parent `55cd54281110ca0689b85c319638bf4c65884a99`, a synthetic
receipt passed with the vehicle centered on 3608 and its left rear wheel
reporting SR-905 support at the stop. A set of owners for the whole drive
cannot distinguish earlier receiver contact from the last physics tick.

On road source `8936913b77ce71f693213561c2d261402719a2d1`, both receiver
lanes name `bi-i5-1-0` and authored object 193 is its solid, firm pavement.
Version 3 requires each wheel's `stopOwner` to identify that pavement at
the same final server observation as the stopped pose. Resolve the actual
contact to its saved object ID. The owner must also occur in that wheel's
sampled owner set. A different support requires review of the trace.
Version 2 receipts lack terminal wheel attribution and require the original
trace to supply it.

Changed the native-report verifier, its focused test and this checkpoint.
The wrong-deck regression failed before the change. All eight offline tests
passed on Node 24 with the command below.

```sh
node --test scripts/physics/verify-brz-exit-native-report.test.mjs
```

Next owner is the native vehicle replay operator for the two matched stock
BRZ exits. Capture the stop pose and all four wheel contact IDs together.
Human control feel, the moving replay and towing remain open.

### Bind the BRZ setup to the server commit used for the replay

Vehicle parent `cd408629a8fd91c10a816396d6ded11d87faccfb`. The paired
4291→3608 / 4291→3606 control on #638 at `8936913b77ce71f693213561c2d261402719a2d1`
and the later #638 head `9559a36d79563e4d7dfd33b12ee5a98a2fd0ecac`
have identical navigation and collision blobs. However, the later server
selects `RoadHull::Brz` for the stock BRZ/FR-S. Its vehicle setup blob is
`344a1f2a25bf9dbf522553f4a1fa7fa98e5e8436`. The paired control is pinned
to `2f5dd30f382c3fd632f22eb3d8f191a484161bfa`.

The old verifier accepted synthetic reports for both commits when both
declared the control setup. The CLI now resolves the setup from the reported
server commit. Nine focused tests passed. Running the CLI against the real
Git objects accepted the synthetic control and rejected the mismatched pair.
These are offline verifier results. Neither synthetic report records a drive.

Changed files are the verifier, its test and this checkpoint. From the
vehicle tools checkout, use a Git repository containing the server commit
and its tree (the working directory is the default):

```sh
node --test scripts/physics/verify-brz-exit-native-report.test.mjs
node scripts/physics/verify-brz-exit-native-report.mjs "$NATIVE_REPORT" "$SERVER_CHECKOUT"
```

Vehicle Physics retains the two measured 5 m/s exit runs on the pinned
control. Capture wheel owners and loads, stop pose, steering, clearance
and recovery on the same server build. A comparison using the newer BRZ
hull needs a separately identified vehicle baseline. Physical control
capture and the two-player tow gate remain open.

### Current-main stock BRZ station comparison

Vehicle branch parent `0d4d84f77bb0db3efe5046fc2d562130c40c4b6d`.
Main `7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd` and historical control
`8936913b77ce71f693213561c2d261402719a2d1` both identify
`binational_practice`. The entry and both stops retain their horizontal wheel
stations within 1 µm. All five local support records in the road release
changed. The stock main BRZ uses RoadHull::Brz and setup blob
`fbe6c1571be0c335754c82bbf87f5abab309a982`.

The new vehicle probe samples the named terrain triangles under the four
nominal wheel centers, with the car upright and aligned to the directed
lane at its midpoint. Both revisions use the same stock axle and track
dimensions. Signed differences below are main minus historical control.

| Station | GPS midpoint height change | Named pavement height change at the four wheel locations |
| --- | ---: | ---: |
| Entry 4291 | −12.4 mm | −16.6 to −8.2 mm |
| Stop 3608 | −564.6 mm | −593.2 to −535.5 mm |
| Stop 3606 | −372.8 mm | −401.3 to −343.7 mm |

Changes: this checkpoint, `scripts/physics/brz-exit-station-heights.mjs`
and its adjacent test. From the vehicle branch with Node 24 and the two
Git commits available:

```sh
git fetch origin 7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd 8936913b77ce71f693213561c2d261402719a2d1
node --test scripts/physics/brz-exit-station-heights.test.mjs
node scripts/physics/brz-exit-station-heights.mjs
```

Both focused tests passed and the source probe resolved all twelve wheel
stations per revision. The result is a comparison of pavement elevations;
it does not measure contact, suspension compression or chassis clearance.
Vehicle Physics owns the next matched 5 m/s run on the current-main BRZ and
map, starting with 4291 → 3606 as the comparison before 4291 → 3608.
Record the actual four contact owners, loads, chassis clearance, progress
and stop. The old #638 receipt cannot establish these results. A native
runner and physical control capture remain outstanding.

### Verify the current-main BRZ comparison independently of the historical replay

At vehicle parent `37d8e6c346d0a2706f58c06d673552f28c3bea3d`, the
paired-exit verifier rejected a synthetic main receipt at its schema check.
The new explicit `--current-main` mode accepts schema 4 for the pinned
`binational_practice` source at `7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd`.
Both serverRevision and roadRevision must equal this commit. Supply the
SHA-256 of the loaded source files in collisionSha256 and navigationSha256
in place of the historical roadWitnessSha256. The verifier checks both
digests and the BRZ setup against the reported server commit. The receiver
midpoints and entry heading were verified directly on this navigation file.
The shared stop, four-wheel support, load, clearance and reset checks apply
to both versions. Existing historical CLI behavior is preserved.

Changed files are this checkpoint and
`scripts/physics/verify-brz-exit-native-report{,.test}.mjs`. Reproduce with:

~~~sh
node --test scripts/physics/verify-brz-exit-native-report.test.mjs
node scripts/physics/verify-brz-exit-native-report.mjs --current-main "$NATIVE_REPORT" "$SERVER_CHECKOUT"
~~~

Ten offline regressions passed on Node 24.24.0. A separate synthetic CLI
check used the actual Git setup and hashes of both main files. This run
produced no moving vehicle observations. Vehicle Physics still needs a
native runner for the 5 m/s stock BRZ comparison, 4291 → 3606 followed by
4291 → 3608, with raw input and per-wheel traces. Physical control feel and
the two-player tow gate remain open.
