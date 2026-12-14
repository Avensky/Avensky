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
