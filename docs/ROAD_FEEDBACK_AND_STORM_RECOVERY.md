# Road feedback and storm recovery

## Driving checks

Use an FR-S with its engine running. At rest select P in automatic or N
in either layout. Tap and release the accelerator twice. Park retains the
parking brake. Neutral can roll on slopes. Neither selection sends torque
to the wheels. A nearby driver hears shaft speed and a transient inferred
from rising RPM. No invitation or race is created by a pedal tap.

Accelerate, hold speed with light throttle, then release from above
4,000 RPM. A short lower-frequency exhaust tail should decay. It should
retrigger on another lift without retriggering from a repeated snapshot.
The local starter uses its recorded idle and synthesized bands. Other
road voices use per-model exhaust and intake settings. No new licensed
recordings ship with this change.

### Candidate recordings

Audition on-load and overrun from matching microphones before purchase.
Confirm the exact model, game distribution permission and protected asset
delivery. Keep WAVs and isolated loops outside public Git. Use aligned
intake, exhaust and interior tracks if available. Compare level-matched
idle, steady holds, pedal blips, shifts, engine braking and tunnel exits.

| Garage vehicle | Recording lead or outstanding need |
| --- | --- |
| FR-S, BRZ, GT86 | [Stock Toyota GT86 track recordings](https://sound-ideas.com/products/toyota-gt86-hakone-stock-race-track) for onboard layers. [BRZ revs](https://www.pond5.com/sound-effects/item/171820054-start-sound-and-engine-revving-20-boxer-engine-subaru-brz) for starts and blips. Check for steady holds. |
| Modified GT86 | [Sweet SFX turbo GT86](https://www.sweetsfx.com/product/toyota-gt86/) only for a turbo build. |
| AE86 | [Modified Corolla AE86](https://sonniss.com/sound-effects/toyota-corolla-modified-ae86-1986/) for a separate high-rev voice. |
| Camaro | [Camaro SS REV model](https://www.crankcaseaudio.com/conent). Confirm access to raw audio and browser support. |
| Mini | [Cooper S](https://www.asoundeffect.com/sound-library/mini-cooper-s/) |
| Land Cruiser, Fortuner | [3 L diesel Land Cruiser](https://sonniss.com/sound-effects/toyota-land-cruiser/) for diesel variants only. |
| Sierra | [GMC Sierra stop and idle](https://www.prosoundeffects.com/sound-effects/PSE_KCVV1/jobC6/gmc-sierra-truck-ob-stop-idle-02-m2). Still need pulls and coast. |
| Timecar | [DMC-12 V6 reference](https://freesound.org/people/SkyernAklea/sounds/623436/). Verify reuse terms. |
| Supra, Skyline, Charger, CX-30 | Source separate A90, R34, period V8 and Mazda recordings. Avoid extracting game mods. |
| Enforcer, Interceptor | Match the selected engine family and body resonance before sourcing donor recordings. |

## E-brake drift entry

Use the driving HUD lever, keyboard B (rebindable), or controller B.
A moving pull starts the momentary rear cable immediately. Let go within
200 ms on the lever or B while steering at least 14% in a forward gear at 7 m/s or faster
to request a pitch entry. The engine must be running, the wheels grounded
and the service brake released. The entry uses up to 400 ms of rear cable
with a brief front-biased service brake input. Large sideslip, loss of
support and normal braking end the assist early. Allow 750 ms between
entries. The driver still controls the steering and recovery.

Holding B progressively increases the cable to full over 600 ms and keeps
it there until release. At speeds above 5 km/h, holding the on-screen lever
longer than 200 ms retains the pressure reached on the same 600 ms ramp.
Tap again to release without triggering a drift. At 5 km/h or slower the
lever starts building pressure after a 180 ms tap window and supports dragging.
On cars, full cable pressure cuts drive torque and holds the rear tires against
the ground within available grip. Only transmission P locks driven front wheels.
Grip loss follows the loaded rear brake demand and tapers at high speed.
Normal traction and ABS settings are preserved.

Test with a stock FR-S in Drive at about 68 km/h with TCS on. Steer
one-third into a bend and tap B for 100 ms. Countersteer as the rear steps
out and ease back into throttle. Compare against the same turn without
a tap and a straight tap. The server test also covers full steering and
an opposite turn at about 104 km/h. This is pitch entry only. No automatic
clutch kick, direct yaw impulse or persistent change to a tire tune occurs.

## Rubber and traction

Run the dry straight and powered turn tests, then smoke the driven wheels
on a low-grip paved surface with TCS off. Service brakes with ABS and
partially pulled cable brakes must not report lock from input alone.
Loose surfaces can signal slip without depositing pavement rubber.
Current wheel contact and the current skid bit gate interpolated marks.
The renderer requires 50 ms of new receipt time above 0.34 intensity and
stops below 0.22. This keeps light scrub audible without a black trail.
Check the actual reported route by eye, including modified tires and wet roads.

## Tornado crossing

Use Harbor Loop at simulation time 1,013 s on the sand strip, x = -242 m,
z = -248.608 m. The short core impulse respects overhead cover, elevation,
mass and vertical speed. It affects road cars on admitted routes. A single
instanced mesh carries 36 visual fragments close to the funnel. Reduced
motion disables them. They have no colliders or independent damage.

## Temporary storm closures

On Harbor Loop drive along South Shoreline Avenue near X −244, Z −262.6.
Use the inland lanes to pass. The tornado lifts at 17:22 on the repeating
20-minute simulation clock. A warning and scattered debris appear at that
point. The server waits seven seconds, then requires three uninterrupted
seconds without a vehicle in or approaching the closure. A vehicle projected
to enter in the next 1.5 seconds delays dispatch. The crew skips the job if
traffic prevents placement within one minute. World Builder crossings use
one side of the admitted strip at its actual elevation. No new map data is
required. Reversing the crossing also reverses the work zone.

The physical closure is 26 by 6.4 metres. On a clear road the first crew
starts at 17:32. Two animated workers clear rubble for 32 seconds, repair
the surface for 45 seconds, then inspect for 13 seconds. The asphalt patch
only appears on pavement. Barriers, service truck and crew clear together
when the server retires the temporary collider. The other side stays open.
Nearby road drivers get an advance warning. Late arrivals use the current
snapshot and start time. Reduced motion keeps the lights steady and freezes
tool movement. Test both approaches and observe the reopening at 19:02
when the site was clear on arrival.

This first pass stages debris and surface damage on a schedule. It does
not overwrite saved layouts, reset unrelated rail damage, persist orders
across restarts, simulate crew travel, or redirect navigation and races.
The truck and workers share the work-zone collider. The crew uses simple
instanced figures. Detailed worker models and physical device review remain open.

## Next milestone for persistent infrastructure repairs

1. Record a damaged rail as a server work order keyed by world, map revision,
   road level, lane and panel ID. Merge repeated hits. Never mutate the
   authored layout. A replacement map invalidates obsolete orders.
2. Group adjacent damaged panels and reserve the affected lane. Publish a
   closure and alternate route to navigation, AI, race admission and the
   minimap together. Keep parallel decks, tunnels and at least one route
   to each active spawn open. Defer the closure if no detour exists.
3. Use simulation time to dispatch one crew per work zone after the funnel
   clears. Show cones, truck and workers only nearby. Reconnecting players
   reconstruct the same phase and remaining work from the server clock.
4. Wait for an empty repair volume before restoring the panel and collider.
   Reopen only after the collision and lane revisions agree. Clear props,
   route penalties and obsolete work orders together.
5. Verify two clients, late join, a parked car blocking restoration, a
   second storm, two road levels, map replacement and a server restart.
   Budget near-camera debris and crew instances independently of town size.

## DR-01 checkpoint — short taps on the input clock

Keyboard B and an already sampled controller B now use the same 60 ms
minimum as a moving touch pull. The HUD still releases immediately. The
sender retains only the e-brake edge, never steering, throttle or service
brake. The deadline starts on the rising edge and repeated polls cannot
extend it. Disconnect and menu resets cancel it. A service brake, parking
latch, non-car or speed at or below 5 km/h suppresses extension. The server
still determines drift eligibility. No tire, steering or assist tuning changed.

Run from the repository root using Node 24 and stable Rust.

```sh
node --test frontend/tests/driving-ebrake-tap.test.mjs
node scripts/physics/replay-ebrake-taps.mjs
```

The isolated replay drove the actual server brake state machine at 120 Hz
with an eligible turn, ideal delivery and 100 uniformly offset input phases
per source and send rate. All seven Node cases and both Rust tests passed.

| Already observed input | Sender | Raw misses | Misses with minimum |
| --- | ---: | ---: | ---: |
| Keyboard, 8 ms | 60 Hz | 52 | 0 |
| Controller, one 120 Hz poll | 60 Hz | 50 | 0 |
| Keyboard, 8 ms | 30 Hz | 76 | 0 |
| Controller, one 120 Hz poll | 30 Hz | 75 | 0 |

These are synthetic timing cases. A button press between controller polls
cannot be recovered. Delayed or dropped packets can still lose an input.
Next, run the full server `drift_brake_frs_turn_in` and mirrored powered
corner tests. Compare time to steer, yaw, rear slip and recovery on keyboard,
controller and touch before changing the steering ramp. Browser and device
checks, DR-02 tire marks and TW-01 towing are still open.

## DR-01 mirrored FR-S replay on parent `6e2784cd7f6262c1ce3fffd7c429ece2aaad2f88`

Repeat with `cargo test --locked --manifest-path avenlab-server/Cargo.toml drift_brake_frs_turn_in -- --nocapture`.
The server runs at 60 Hz. The preceding isolated 120 Hz timing experiment
does not describe vehicle dynamics. At 19 m/s with TCS on, both steering
directions reached half the requested angle after five steps (83 ms).
The flat pad uses normalized input and a 145-step observation window.
Rear scrub is lateral patch speed including rotation, not a wheel spin ratio.

| Absolute steer | Cable ticks | Peak sideslip | Peak absolute yaw rate | Peak rear scrub | Final sideslip |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 0.34 | 0 | 0.52° | 0.408 rad/s | 0.37 m/s | 0.06° |
| 0.34 | 3 | 11.31° | 0.755 rad/s | 3.76 m/s | 5.55° |
| 0.34 | 4 | 12.01° | 0.767 rad/s | 3.94 m/s | 6.58° |
| 1.00 | 3 | 5.39° | 0.643 rad/s | 2.14 m/s | 0.03° |
| 1.00 | 4 | 5.84° | 0.652 rad/s | 2.26 m/s | 0.04° |

The mirrored 3- and 4-step pulls differed by less than 0.001° in peak
sideslip. The partial-steer car was still recovering at the end. No
steering or tire tune changed. Both Harbor ascent passes gained 9.30 m
with zero unloaded-front-axle ticks.

Verification used a cached server test build with matching driving
sources and the expanded turn test. Of 17 selected cases, 16 passed,
including the turn, ascent, steady turns, skid and rescue checks. A
separate experimental powered-exit assertion counted 87 contact ticks
per side as rubber with TCS off. A contact can be below the render
threshold, so that assertion cannot establish mark counts and is not
included. Rerun the stock powered-exit suite with per-wheel intensity
and receipt timing for FR-S, Camaro and Supra. The standalone harness
also needs a 60 Hz rerun. Device and browser validation remain open.

## DR-02 fading grip · parent `7fe3b35f222d5285675d5a1c966033befd3a621a`

A delayed rear-wheel pose at 0.80 intensity still drew a 0.30 m segment
when the latest matching wheel was down to 0.18. The corrected path
retains the interpolated position and normal but caps rubber at the lower
of the two intensities. The same receipt now emits no segment and resets
the trail. A fresh slide must qualify again. Audio keeps its interpolated
sample. No change to TCS, friction, packet layout or the 0.34/0.22 gates.

The seven existing skid tests passed under Node 24 before editing.
The new case failed on the original logic. All eight passed in an isolated
V8 replay after stripping type annotations and using a local assertion
adapter. Repeat `node --test frontend/tests/skid-trail.test.mjs` and the
frontend typecheck in a full checkout. No rendered or device result.
Next, measure powered exits by qualifying wheel receipts, including
sustained real slip with TCS off. Check the rotating tow boom against
the moving target and detach pose alongside the passing server rescues.

## DR-01, DR-02 and TW-01 replay checkpoint · parent `90b0b02a37dcda03481e7515a45ecd7a97af2087`

The standalone brake replay had assumed 120 Hz. Reading the server's 60 Hz
constant exposed a two-tick pull at 30 Hz sends. Raw 8 ms keyboard and
one-poll controller misses per 100 phases were 76/75 at 30 Hz and 52/50 at
60 Hz. The modeled 60 ms touch lever missed zero. All 600 buffered cases
entered with steering retained. In the full FR-S replay at 19 m/s the
two-tick pull peaked at 4.925° slip at full steer and 10.503° at 0.34
(0.524° without pull at 0.34). Both directions reached half lock in five
ticks with opposite yaw and less than 0.001° peak slip difference.

Powered exits use the stock differential and 120 physics steps. Compare
positive wheel samples with segments emitted by the client trail filter.
The 30 Hz columns sample the two possible phases of that same trace.

| TCS off | 60 Hz contacts | 60 Hz segments | 30 Hz segments by phase | Minimum rim excess over hub travel speed |
| --- | ---: | ---: | ---: | ---: |
| FR-S | 87 | 11 | 4 / 5 | 5.19 m/s |
| Camaro | 103 | 85 | 40 / 41 | 5.13 m/s |
| Supra | 88 | 11 | 4 / 5 | 5.27 m/s |

Only the right rear reported slip. TCS intervened in all three enabled
runs with zero contacts or segments. These are ideal receipt replays
without interpolation, packet loss or rendering. No grip or steering
retune was warranted on this pad.

```sh
node scripts/physics/replay-ebrake-taps.mjs
node --test frontend/tests/{driving-ebrake-tap,skid-trail,recovery-fleet}.test.mjs
npm --prefix frontend run typecheck
AVENSKY_SKID_TRACE=1 cargo test --locked --manifest-path avenlab-server/Cargo.toml -- drift_brake low_grip_spin_is_driven_wheel_only_and_clears_on_lift frs_steers_up powered_corner_exit steady_road_turns skid_effect_tests rescue::tests trailer::tests --nocapture --test-threads=1 > /tmp/exit.log
node scripts/physics/replay-skid-receipts.mjs < /tmp/exit.log
```

Passed 24 focused Rust tests (offline), 2 standalone brake tests, 18 Node
tests, typecheck and 18 exit comparisons. The rotated patrol cable stayed
within 3 mm of its visual boom and moving target, then cleared all 12 spans
on release. The procedural patrol has amber paint. This does not identify
a red rig or verify a visible hook. Next, check the server attachment and
release packets against the client target and identify the red vehicle.
No browser, physical-device or live multiplayer verification.

## TW-01 server cable handoff · parent `57dca06fdae2cd99a92fd84e1700211578e1df92`

Replayed the Harbor test fixture's actual soft-ground outbox through
`receiveGround`, `groundAt` and the fleet instance matrices. Both the
patrol and driver-assisted Sierra placed the target endpoint on the BRZ
chassis boundary. The facing Sierra used its front recovery point.
Only the pulling sample accelerated the target. Cancelling from the
target (patrol) or helper (Sierra) cleared the next sampled line.

| Cable spans | 0 s | 3.5 s | 4.5 s | 5 s (cancelled) |
| --- | ---: | ---: | ---: | ---: |
| Patrol | 0 | 12 | 12 | 0 |
| Sierra | 12 | 12 | 12 | 0 |

Maximum visual endpoint error was 2.51 mm including intentional cylinder
overlap. The patrol uses its visual boom and a separate physical anchor.
The independent Sierra flatbed test reported 2,154.3 N tongue load and
0.0000 m ball error at print precision, then restored the original body,
collider and joint counts after double detach. All 16 server tests, both
packet replays and three fleet tests passed.

```sh
AVENSKY_TOW_TRACE=1 cargo test --locked --manifest-path avenlab-server/Cargo.toml -- rescue::tests trailer::tests --nocapture --test-threads=1 > /tmp/tow.log
node frontend/scripts/replay-recovery-cables.mjs < /tmp/tow.log
node --test frontend/tests/recovery-fleet.test.mjs
```

The Sierra has a red paint seed in `fleetSeeds.json` and configurable
appearance. Server team labels cannot prove paint. These timed service
samples do not verify a visible hook mesh, physical controls, live
multiplayer or off-patrol cancellation when no other scenery is sent.
Next, exercise rear-facing Sierra winching away from patrols and verify
that the last cable clears without waiting for the scenery timeout.

## TW-01 last cable release · parent `b4c750fe2d4d4be59ecd7ab1b12682bad26b05f7`

On clean pavement with patrols disabled, the rear-facing Sierra attached
within 1 mm of its rear chassis limit. Cancelling the only request used to
leave the target's outbox empty at tick 30. The last client sample could
stay visible for its full 1.6 s lifetime. Roadside now remembers viewers
of player lines for one update. In the server fixture both drivers got
one line at tick 0, an empty snapshot at tick 30 (0.5 s), and no idle
packet at tick 60. Optional updates can still drop under backpressure.

Run the combined DR replay above with both `AVENSKY_TOW_TRACE=1` and
`AVENSKY_SKID_TRACE=1`, then feed its log to both packet scripts. The
specific regression is `last_sierra_cable_clears_without_nearby_patrols_or_tracks`.
The 28 focused server tests, 24 Node tests (add driver-steering and
recovery-trailer to the three suites above), two standalone brake tests,
18 slip comparisons and two Harbor cable replays passed. Steering and
grip settings are unchanged.

Next, check release when a helper disconnects or a viewer leaves the
100 m cable radius while a second line is active. No live multiplayer,
vehicle paint, hook mesh, browser or physical input verification.

## TW-01 concurrent recovery · parent `d6149ef68bf72b59b77c181fb85b78a861758331`

Two Sierra helpers pulled separate BRZs in the Harbor server fixture. At
5 s one helper left. Its target immediately stopped receiving impulses
and returned to waiting. The other pull continued while a fifth observer
moved from 101 m to 99 m of that hitch. Outside the 100 m radius the
observer got one clear and no repeated empty packet. Re-entry restored
only the surviving cable. Helper cancellation cleared it without a reward.

| Service time (s) | 0 | 4.5 | 5 | 5.5 | 6.5 | 7 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Client cable spans | 24 | 24 | 12 | 0 | 12 | 0 |

Use the combined trace command above with both trace flags and add
`road_assists_hold_then_release starter_blips` to the filters. Run
`node frontend/scripts/replay-recovery-cables.mjs --viewer < /tmp/exit.log`.
The new flag rejects a log without observer packets. Maximum endpoint
error across the three traces was 2.51 mm. These are timed service calls,
outbox packets and client matrices with fixed chassis poses.

The parent passed 26 focused server tests. All 29 expanded checks passed
offline with one build job and a local 16-unit server codegen override
after the single-unit rebuild was killed. All 18 FR-S turn and nine steady
turn rows were identical before and after. The 24 Node tests, two brake
checks and 18 skid comparisons passed. No control or physics changes.
Next, compare the stock Sierra body geometry with the actual winch
endpoints. No visible hook, browser, live session or device verification.

## TW-01 Sierra body comparison · parent `a484e20b11abdb03be710298d10582fab6832450`

The existing cable replay measured packet-to-line error (at most 2.51 mm).
It could pass with the cable ending in air. The two server fixtures now
also trace the helper's local endpoint and chassis offset under
`AVENSKY_TOW_TRACE=1`. The review script verifies stock bytes against the
repository hash, applies the vehicle alignment and tests actual CHASSIS
triangles along each straight cable axis. It changes no forces or controls.

| Sierra end | Packets | Nearest triangle | Gap along cable |
| --- | ---: | ---: | ---: |
| Rear | 2 | 138.01 mm | 138.02 mm |
| Front | 3 | 48.70 mm | 51.41 mm |

Repeat the combined trace command above including the two additional
filters and both flags. With the matching LFS model available, run
`node frontend/scripts/review-sierra-hitches.mjs --strict < /tmp/exit.log`.
If the checkout has a pointer, supply the local stock GLB as a positional
argument. Strict mode exits 1 for the observed gaps. No hook, hitch,
winch or tow node was identified by name in that subtree. The body check
cannot establish paint, separate hardware or the visible attachment.

The 29 focused Rust tests passed again in 44.53 s using the existing
test binary for the same sources and asset tree. All five hitch samples
matched the original geometry run. A second full decode hit the memory
limit. All 26 Node tests passed (add sierra-hitch to the previous five
suites), as did the three cable traces and 18 skid comparisons. The two
standalone brake tests passed in the earlier build. No browser, live
multiplayer or physical controls tested.

Next, check separate draw attachments and the actual patrol truck against
the player Sierra before choosing a visual socket. Preserve the verified
server release and vehicle physics. No model bytes or traces committed.

## TW-01 patrol cable origin · parent `1e7f23af23c0663c6a6bea064a32f3c84530e87e`

The generated roadside patrol has yellow panels and a boom. It is a
different model from the customizable player Sierra. The patrol's client
cable starts at the pulley (local y 2.52, z −3.48 m). The server uses a
lower rear point (y 1.10, z −3.10 m) for the pull. Keep these separate.

The packet check previously compared two copies of the pulley coordinates.
It now also casts along the first displayed cylinder against the assigned
truck's triangles. An entry from outside fails even if the span crosses
the pulley. In the Harbor trace the line exited the shell 216.44 mm from
the start at 3.5 s with slack and 213.23 mm at 4.5 s under tension. The
5 s cancellation left zero spans. A rotated two-truck fixture rejected
the wrong vehicle, an outside crossing and stale matrices after release.

All 27 Node tests in the six suites above passed, plus
`node frontend/scripts/replay-recovery-cables.mjs --viewer < /tmp/exit.log`
on the 29-test server rerun. This is a geometric test of the displayed
line's origin only. No rendered hook, vehicle color in play or physical
device verification. Next, test the remaining spans for re-entry into the
patrol body during off-axis recovery. Sierra body gaps remain open.

## TW-01 off-axis body crossings · parent `56b2b6a447979dbd2e3df373bf80b22106781754`

The Harbor patrol replay also cleared all eleven spans after the first
under slack and tension. The geometry check follows each displayed
cylinder centerline, including sag. It excludes the cable radius.

To reproduce the separate stress case run
`node --test frontend/tests/recovery-fleet.test.mjs`. Place synthetic
targets 16 m horizontally from the boom at y = 0.88 m, every 5° either
side of straight behind. Through 90° all sampled paths cleared the body
after leaving the pulley. The first later body entry in this sweep was
at 160° with slack and 170° under tension on both sides. Those samples
point forward past the truck. They do not establish which positions
dispatch or a player can actually reach.

All 28 focused Node tests passed. All three cable traces and 18 skid
comparisons passed on the same server output. No runtime changes.
Next, reproduce a forward-side arrival through the server's actual
patrol selection and obstruction checks before changing placement.
The Sierra gaps and rendered hook verification remain separate.

## TW-01 forward patrol approach · parent `3fc6975780225cf7930835d867745ec88869ca16`

A synthetic stopped BRZ at (-321, 1, -264) on Harbor Loop passed the
server obstruction ray. Unit 0 faced east at x = -334. Both hail and
dispatch accepted that pose. On the dispatched packets the cable entered
the patrol mesh again on zero-based span 1 at 15.5 s and span 3 at 16.5 s.

The server now excludes leads within 45° of forward from the visual
pulley. This conservative design margin applies at selection, route
preview, hookup and during a pull. The Rapier ray remains required.
The same hail declined and the call selected unit 0 at x = -299.
At 12, 15.5, 16.5 and 17 s the replay drew 0, 12, 12 and 0 spans.
Both slack and loaded lines exited the pulley about 154 mm from the
first span start with no later body entry. Cancellation freed the unit.
An existing side pull still passed. Moving its caller ahead released
the line before another impulse.

Repeat the combined server command above with both trace flags and the
two additional driving filters. Run
`node frontend/scripts/replay-recovery-cables.mjs --viewer --approach < /tmp/exit.log`.
To reproduce the original failure apply only the new dispatch tests to
the parent and run the `forward_caller` filter with tow tracing enabled.
The immediate hail assertion fails after emitting the approach trace.

31 focused server tests, 28 Node tests, two standalone brake checks,
four cable traces and 18 skid comparisons passed offline. The 18 FR-S
turn and nine steady driving rows matched the parent exactly. No input
or vehicle force tuning. No browser, live session or device evidence.

Next, check the patrol's swept path past a stopped caller. The patrol
follows a fixed lane without a physics body. This test checks cable
clearance at the stop only. Also reproduce short low leads through
dispatch before tightening the margin. A separate synthetic probe at
y = 0.30 m and 135° from rearward crossed the mesh at 4 and 5 m
horizontal reach with slack. Sierra gaps and red hook identity remain open.

## TW-01 patrol approach clearance · parent `798e67aca3581c095990db29482108a4c829798e`

The Harbor replay's synthetic BRZ at (-321, 1, -264) had a clear cable
at the planned stop. Unit 0 nevertheless passed just 1.002 m from its
center on the way there. Apply only the new `patrol_cannot_drive` test
to the parent and run
`cargo test --locked --manifest-path avenlab-server/Cargo.toml patrol_cannot_drive -- --nocapture`
to reproduce the wrong assignment and see the PATROL_PASS row.

Dispatch now checks each half-second of travel before considering a
further stop. The 4.1 m patrol radius encloses its generated body in
plan. The caller radius uses chassis half-extents and the offset from
the body origin. The 14 m/s maximum lane speed bounds travel between
samples. These conservative circles may rule out close passes. Normal
patrol movement and packet previews also check active roadside callers
at patrol elevation. This is limited to active requests, without general
traffic avoidance or a new rigid body.

| Same stopped caller | Parent | With path check |
| --- | ---: | ---: |
| Assigned unit and ETA | 0 at 12 s | 3 at 19 s |
| Closest unit 0 center in first 3 s | 1.002 m | 6.659 m |
| Furthest unit 0 preview X in first 3 s | −299 m | −327.583 m |

Unit 0 held while unit 3 approached in the opposite lane and pulled
toward its rear anchor by 24 s. Cancellation released the hold. The separate forward
cable test now puts the BRZ beside the lane at Z = −256 m. Unit 0 still
rejects the forward hail, passes beside it and attaches from beyond.
The original Z = −264 m case remains in the new regression.

Repeat the previous combined command with both trace flags and
`--test-threads=4`. All 32 focused server tests, 28 Node tests, two
standalone brake checks and four cable traces passed. The 18 tap turns,
nine steady turns, two Harbor climbs, six powered exits and 18 skid
comparisons matched the parent. No steering, traction or input changes.
Timed server service with a fixed chassis and real impulses does not
verify rendered contact, a live network or physical controls.

Next, exercise the short low lead through actual dispatch. Sierra
attachment gaps and identification of the red hook remain open.

## TW-01 short patrol leads · parent `f51aee3d26208d51f9b8badae0b986b858b33707`

The synthetic Harbor BRZ and Sierra callers were 7.025 m from the
physics anchor, on opposite sides of patrol 0. Their centers passed
the original cone and obstruction checks. Both 0.30 m high hitches
produced a slack cable that re-entered the truck on zero-based span 3.
The parent accepted both immediate hails. Checking the actual packet
hitch as well as the center in dispatch, hookup and service reduced
that to zero. Both safer side pulls attached. Moving either caller to
the rejected position released the patrol without a pull impulse.

To reproduce the failure, apply only the new Rust test and JS replay
to the parent. Both checks fail with two accepted unsafe hails.

```sh
AVENSKY_TOW_TRACE=1 cargo test --locked --manifest-path avenlab-server/Cargo.toml short_low_patrol_lead -- --nocapture > /tmp/short-leads.log
node frontend/scripts/replay-low-patrol-leads.mjs < /tmp/short-leads.log
```

On the change, 33 focused server tests passed with both trace flags,
including the four existing cable replays. The 18 tap turns, nine steady
turns, two Harbor climbs, six powered exits and 18 skid receipt comparisons
matched the parent. Both climbs gained 9.30 m without unloading the front
axle. Both standalone brake tests and 47 frontend tests passed using
the local preview environment. No handling or player-assist retune.

The new check reconstructs candidate centerlines against patrol triangles
from fixed chassis poses. It does not demonstrate a rendered red hook,
cable radius clearance or live client behavior. Next, check the routed
stop when the initial short hail is denied. Sierra mesh gaps and hardware
identity still require independent evidence.

## TW-01 routed recovery after a rejected hail · parent `b16d9d1539bad94efa589cb4847795dea1984da0`

The parent checked the rejected lead and then moved each caller to a
safe spot. Keep both callers at their original low hitch positions and
request a tow instead. The initial probe and final regression agree on
the two outcomes. No dispatch rules, steering or tire forces changed.

| Harbor fixture | Dispatch | Outcome |
| --- | --- | --- |
| BRZ | Patrol 3, displayed ETA 20 s | Attached at 19.5 s, first pull at 23.5 s, cancelled and free at 24 s |
| Sierra | No route | No cable or pull before the 15 s spawn fallback. Rut depth cleared and no rescue reward issued. |

At 19.5, 23, 23.5 and 24 s the BRZ replay produced 0, 12, 12 and
0 cable spans. Slack and loaded centerlines exited the assigned truck
194 and 175 mm from the first span start, with no re-entry and at most
2.50 mm endpoint error. Use packet times because the phone rounds ETA up.

```sh
AVENSKY_TOW_TRACE=1 cargo test --locked --manifest-path avenlab-server/Cargo.toml rescue::tests -- --nocapture --test-threads=1 > /tmp/low-route.log
node frontend/scripts/replay-recovery-cables.mjs --viewer --approach --low-route < /tmp/low-route.log
node frontend/scripts/replay-low-patrol-leads.mjs < /tmp/low-route.log
```

This service replay holds chassis poses fixed and checks impulses, packets
and generated triangles. It cannot identify the red hook or establish
Sierra mesh fit, rendered appearance, live multiplayer or physical input.
Next, test cancellation while the opposite patrol is still approaching
and verify a subsequent call can reuse it without a stale cable.

Local checks passed with the combined filters above and both trace
flags. The 34 server tests, 47 frontend tests (local hub preview),
two standalone brake tests, five cable traces, both low leads and 18
skid comparisons passed. The FR-S turn rows, two 9.30 m climbs,
six powered exits and nine steady turns matched the initial probe.

## TW-01 · Cancel during approach and call again

Parent `fa904fba62e2b5ba377842431da444a687aae0ef`, December 10, 2026.
The same fixed Harbor BRZ now cancels at 10 s and calls again at
10.5 s. Patrol 3 becomes available during that half-second and returns
with a fresh ticket. The old ticket cannot claim the replacement.
The initial probe and regression agree. No dispatch or tuning change.

| Service time | Original call | Replacement call |
| --- | ---: | ---: |
| Displayed ETA at request | 20 s | 12 s |
| Attachment | 19.5 s | 22.5 s |
| First pull | 23.5 s | 26.5 s |
| Release | 24 s | 27.5 s |

No target appeared at the cancelled arrival time. The replacement
observed its own 12 s driver window. The cable had 12 spans at 26 and
26.5 s with maximum endpoint error 2.51 mm rounded up. Release left
zero spans at 27.5 and 28 s with no further impulse or reward. Replacing
the release patrols with the previous loaded frame correctly failed
the count assertion.

Repeat the low-route commands above with `--recall` added to the
cable replay. The combined server filter above passed 32 tests on
the parent and 33 after the change. All 35 steering, climb, steady
turn and powered exit rows and 18 skid comparisons matched. Both
standalone brake checks, 69 frontend tests with local hub preview,
six cable traces, both low leads and changed-script ESLint passed.

This checks service ticks and generated geometry with fixed chassis
poses. Red hook identity, Sierra mesh fit, physical inputs and live
clients remain unverified. Next cancel after arrival while the patrol
is stopped but before the driver window expires. Verify the truck
resumes and any new request waits for a fresh attachment.

## TW-01 · Cancel a stopped patrol before hookup

Parent `43d90cadd6e9755dd612055020ecb014257bd504`, December 10, 2026.
The Harbor BRZ replay now covers a patrol that has reached its stop while
the nearest driver's 12 s opportunity is still open. Patrol 3 was stopped
at 19.5 s with no target. At 21 s cancellation cleared its reservation
and it resumed its lane, covering 3.5 m in half a second. Calling at
21.5 s issued a new ticket with a fresh 12 s window. The previous
ticket could not claim it.

| Event | Server time | Generated cable spans |
| --- | ---: | ---: |
| Old window expires after cancellation | 22.5 s | 0 |
| Replacement attaches | 33.5 s | 0 |
| Slack line visible | 37 s | 12 |
| First pull | 37.5 s | 12 |
| Release and next packet | 39.5 and 40 s | 0 |

The initial probe and regression agreed. The stopped patrol advertised
no movement in its preview. Cancellation restored the moving preview.
The fixed chassis received no premature or post-release impulse and
earned no reward. Slack and loaded cable endpoints agreed with the
packets within 2.50 mm. Substituting the loaded patrol frame into the
release packet failed the span-count assertion.

Run the combined DR/TW server command above with both trace flags.
Add `--stop-recall` to the existing cable command with `--recall`,
`--low-route`, `--approach` and `--viewer`. The 34 focused Rust tests,
two standalone brake checks, 84 frontend tests with local preview,
seven cable traces, both low leads, 18 skid comparisons and changed-file
ESLint passed. The 35 steering, climb and corner rows matched the
initial probe. No tuning or dispatch change was needed.

Next exercise a second distressed caller claiming the freed patrol
during the cancellation window. This run verified service ticks and
generated geometry. Red hook identity, Sierra mesh fit, live clients
and physical controls remain unverified.

## TW-01 · Released patrol serves a second caller

Parent `b141a33610d7061000b81fa90063a9ae9b359b06`. The first Harbor
BRZ cancelled while patrol 3 was stopped. Half a second later a
distressed Sierra offset by +7 m in X and −2 m in Z received the unit
and a new 12 s driver window. A subsequent BRZ call received no unit.
Cancelling that call left the Sierra's ticket active.

The exploratory server trace and the regression agreed. The replacement
attached at 33.5 s and pulled at 37.5 s. The BRZ received no impulse at
any service tick. The two vehicle observers received matching patrol
records, and the advertised endpoint matched the Sierra hitch. Releasing
at 39.5 s cleared the line and stopped further impulses. No reward was
issued. No dispatch or input tuning was necessary.

Run the rescue and trailer command above with the tow trace enabled.
Add `--handoff` to the cable replay alongside `--stop-recall`, `--recall`,
`--low-route`, `--approach` and `--viewer`. The renderer produced 12
segments at slack and at first pull, then zero at release. Maximum
endpoint error was 2.50 mm rounded up, including the segment overlap.
The combined DR/TW replay exercised 35 Rust tests. All 20 focused
keyboard/gamepad/touch, tire-mark and recovery-fleet tests passed, as did
changed-script ESLint. This is offline server service and generated mesh
evidence with fixed chassis positions. No live sockets or physical devices.

Next, check a Sierra disconnect after the replacement patrol has attached.
The departed car must not leave an occupied unit or a stale cable in the
other viewer's next packet. The in-game identity of the reported red
hook and the Sierra's visible attachment fit remain unverified.

## TW-01 · Sierra disconnects immediately after first pull

Parent `158933f7b02d53d6b53dd4a6e59cf4950b793e63`. Patrol 3 attached
to the replacement Sierra caller at 33.5 s and started pulling at 37.5 s.
The test disconnects the caller one physics tick later while retaining
its car. The patrol became available immediately. The remaining BRZ
observer saw a moving patrol with a clear target at 38 and 38.5 s, and
the retained Sierra received no subsequent recovery impulse.

Add `--handoff-detach` to the cable replay alongside the preceding
handoff flags. The generated cable had 12 segments at slack and first
pull and zero at both post-disconnect samples. Its maximum endpoint
error was 2.50 mm rounded up. The combined server replay passed 36
tests, and the 23 steering, tap, skid and fleet frontend tests passed.
The separate Rust input-timing replay and changed-script ESLint passed.
Evidence covers service ticks, packets and generated geometry in the
offline fixture. Red hook identification and physical-device control
remain open. Next measure how long partial-steer drift takes to settle
after the previously observed 145-tick window.

## DR-01 · Sustained recovery after a short partial-steer tap

Parent `e73a0ec8d99b28054a813c7dff618a0d9bd34ab1`. The FR-S replay
continues the same 19 m/s flat-pad run beyond tick 145 with TCS on,
32% throttle and steering released after tick 44. For the two 60 Hz
tap lengths, recovery requires 30 consecutive ticks at or below 1°
absolute sideslip and 0.1 rad/s absolute yaw rate. All four wheels must
stay grounded throughout follow-up and forward speed must exceed 5 m/s.
These thresholds define the regression on this fixture.

| Cable duration at ±0.34 steer | Sideslip at tick 145 | First qualifying tick | Confirmed after 30 ticks | Forward speed at confirmation |
| --- | ---: | ---: | ---: | ---: |
| 3 ticks | 5.55° | 166 | 195 | 14.25 m/s |
| 4 ticks | 6.58° | 170 | 199 | 14.05 m/s |

Both directions produced the same confirmation tick. The longer tap took
four extra ticks (67 ms) to settle. The baseline and extended replays
matched on all 18 original steering rows. The regression allows two
ticks of left/right difference and requires confirmation by tick 215.

Reproduce with `cargo test --locked --manifest-path avenlab-server/Cargo.toml drift_brake_frs_turn_in -- --nocapture`.
The offline comparison exercised the actual server physics and FR-S test
body with an isolated entry point. The 23 steering, tap, skid and recovery
fleet frontend cases and both standalone Rust brake cases passed. There
was no handling retune. Physical controls, wet-road recovery and visible
red-hook identification still need evidence. Next check when individual
wheel skid receipts clear during the measured recovery.

## DR-02 · Wheel skid contacts during DR-01 recovery

Parent `8809cc2b68ae3f2df2bc099247206058ab54c18a`. The same 19 m/s
FR-S replay now observes all four protocol wheel IDs after every physics
tick through sustained recovery. The table gives the last tick carrying
a positive tire contact for +0.34 steer. The opposite steer exchanged
left and right exactly. Tick 1 is the first step after the speed reset.

| Cable duration | Front left | Front right | Rear left | Rear right | Sustained recovery confirmed |
| --- | ---: | ---: | ---: | ---: | ---: |
| 3 ticks | 107 | 112 | 139 | 140 | 195 |
| 4 ticks | 118 | 121 | 144 | 145 | 199 |

The final skid contact preceded the start of the 30-tick stable window
by 26 and 25 ticks respectively. Each row uses authoritative outgoing
wheel snapshots on the synthetic flat pad. Even a weak contact counts
here. The renderer applies separate strength, duration and distance gates.

Run the preceding Cargo command to reproduce. All 18 original turn rows
matched the parent exactly. The 36 combined Rust driving and towing tests, 23 focused frontend cases, two standalone
Rust brake tests and 18 powered-exit skid receipt comparisons passed.
Next pass these short-tap snapshots through the client rubber gate at
30 and 60 Hz and compare the final emitted segments with this table.
Physical controls and visible red-hook identification remain open.

## DR-02 · Rubber after a short tap with the displayed pose one packet behind

Parent `c6381f106ddf88f2289c57598d5c911cfa11d2b1`. The FR-S turn
replay optionally exports the four short-tap traces. Reproduce with:

```sh
AVENSKY_SKID_TRACE=1 cargo test --locked --manifest-path avenlab-server/Cargo.toml drift_brake_frs_turn_in -- --nocapture > /tmp/drift-recovery.log
node scripts/physics/replay-drift-recovery.mjs < /tmp/drift-recovery.log
```

The offline client replay supplies the previous packet's wheel poses to
the production skid filter and rubber sampler alongside the latest
authoritative wheels and cluster mask. It exercises 60 Hz and both 30 Hz
sampling phases with ideal packet timing. All 12 comparisons passed,
including eight observations per comparison where the displayed wheel
still carried a skid contact after its current wheel had cleared.

| Cable duration | Last front segment tick, either side | Last rear segment tick at 60 Hz | Last rear segment tick at 30 Hz | Last rear skid receipt |
| --- | ---: | ---: | ---: | ---: |
| 3 ticks | 45–46 | 130 | 129–130 | 140 |
| 4 ticks | 45–46 | 136 | 135–136 | 145 |

The table takes the later wheel on each axle. A front wheel can emit zero
segments at 30 Hz. The last rear mark precedes the last rear skid receipt
by 9–11 ticks in all tested cases. The fixture exercises positive rear
marks during the turn as well as release. It gives offline evidence of
when segment generation stops. Browser rendering, network jitter, wet-road
recovery and the red tow hook's visual fit remain open. Next compare this
short-tap release on independently configured wet and dry pavement.

## DR-02 · Short-tap recovery on wet pavement

Parent `ffc48103d8b14f7429e4e57d5b84d5fbed214b04`. The FR-S replay
now tags the synthetic pad as pavement and samples the server's road
wetness at the chassis each tick. The dry clock read 0 throughout. The
second clock read 0.58 throughout. Both used the same 19 m/s entry and
driver commands. Changing the weather clock also changes wind.

| Cable ticks and steer | Last rear rubber tick at 60 Hz, dry → wet | Last rear skid receipt, dry → wet | Sustained recovery tick, dry → wet |
| --- | ---: | ---: | ---: |
| 3, +0.34 | 130 → 134 | 140 → 145 | 195 → 201 |
| 3, −0.34 | 130 → 130 | 140 → 141 | 195 → 198 |
| 4, +0.34 | 136 → 141 | 145 → 151 | 199 → 206 |
| 4, −0.34 | 136 → 136 | 145 → 146 | 199 → 201 |

Run the previous Cargo trace command, then
`node scripts/physics/replay-drift-recovery.mjs --weather < /tmp/drift-recovery.log`.
All eight server runs reached the 30-tick recovery criterion. All 24
client receipt comparisons passed at 60 Hz and both 30 Hz phases. The
18 original dry turn summaries matched the parent. The 28 focused client
tests and 18 server rescue tests passed. These measurements cover offline
physics and client segment generation. Next isolate wet grip from wind
before attributing the left/right difference or changing steering.
Physical input feel and red-hook visual fit still need device evidence.

## DR-02 · Matched wet-clock pavement control

Parent `676c29100905905903cbede1fa039ade0ef27a6e`. The FR-S now repeats
each wet short-tap server replay on an otherwise identical untagged pad.
Both runs start at 90 s, enter at 19 m/s and receive the same steering,
throttle and cable inputs. Only the collider's pavement tag changes.
Run the Cargo trace command above, then
`node scripts/physics/compare-drift-pad.mjs < /tmp/drift-recovery.log`.

| Cable ticks | Steer | Recovery tick, untagged | Recovery tick, tagged | Change in last rear skid-contact tick |
| ---: | ---: | ---: | ---: | ---: |
| 3 | +0.34 | 200 | 201 | +2 |
| 3 | −0.34 | 200 | 198 | −2 |
| 4 | +0.34 | 204 | 206 | +3 |
| 4 | −0.34 | 204 | 201 | −3 |

Every wheel's peak water-lift fraction was zero. The directional difference
appeared on tagged pavement at the same weather clock. This experiment
does not isolate individual wheel grip, wind along the resulting paths or
device input feel. Steering and tire parameters were unchanged.

Five server road-assist tests passed. All 24 client skid comparisons matched
the parent receipts byte for byte. Removing the untagged runs caused the
comparison to fail. Next sample per-wheel wet grip and patch position around
the first divergent skid receipt to locate the source of the asymmetry.

## DR-01 · Replay a recorded control gesture on the server

Branch `pipeline/driving-and-towing`, parent
`9ffb49996b64a4a59967f4ee77fd08ebc8abe4c4`. The standalone controls
fixture can now record a three-second steering and e-brake gesture.
Its local JSON contains relative times, steer, throttle, brake, raw and
send-buffered cable, the selected device and the fixture build's Git revision.
It samples the production input controls on a local timer. The server
replays the two cable channels separately on the same 19 m/s FR-S entry,
with matched steering and pedals. The receipt reports first drift tick,
peak absolute yaw rate and the input evidence type.

| Offline input | Raw first drift tick | Buffered first drift tick | Peak yaw rate, raw / buffered (rad/s) |
| --- | --- | ---: | ---: |
| 90-sample synthetic control | No activation | 20 | 0.417 / 0.774 |
| 151-sample simulated keyboard DOM capture | No activation | 23 | 0.442 / 0.693 |

The simulated keyboard pressed and released B between timer samples. Three
buffered cable samples spanned 300–340 ms. Both isolated server replays
passed and ended with zero cable pressure. All 31 focused client tests
passed. The isolated browser fixture built successfully. These are offline
results with synthetic input. Physical input feel, browser scheduling on
hardware and the red tow truck's two-player attachment remain open.

Reproduce the keyboard DOM capture and server comparison from the repo root:

```sh
scratch=$(mktemp -d)
(cd frontend && AVENSKY_CONTROL_TEST_OUTPUT="$scratch/events.json" node --test tests/physical-controls.test.mjs tests/driving-ebrake-tap.test.mjs tests/driver-steering.test.mjs tests/ebrake-isolation.test.mjs tests/skid-trail.test.mjs)
cargo test --locked --manifest-path avenlab-server/Cargo.toml frs_control_sample_replay -- --nocapture
AVENSKY_CONTROL_CAPTURE="$scratch/events.json" cargo test --locked --manifest-path avenlab-server/Cargo.toml frs_control_sample_replay -- --nocapture
```

For the device handoff, build from a clean checkout of the tested revision:

```sh
fixture=$(mktemp -d)
node frontend/scripts/audit-towing-controls.mjs --build "$fixture"
python3 -m http.server 4178 --bind 127.0.0.1 --directory "$fixture"
```

Open `http://127.0.0.1:4178/tests/fixtures/towing-controls.html?driving-replay`
on the test host. Choose the input being used, start neutral, steer, tap the
cable, then release all inputs before recording ends. Save the JSON locally
and run the last Cargo command with its path. The device field records the
operator's selection. Report the actual device, gesture direction, capture
revision and replay commit with each result.

Changed files are the existing towing fixture build script and JSX entry,
the new `driving-control-capture.jsx` recorder, `physical-controls.test.mjs`,
`road_assists_test.rs` and this checkpoint. **Next owner:** physical-control
tester, capture one keyboard gesture on the isolated fixture. DR-01 replays
it on the same commit before comparing the opposite steering direction,
controller and touch. The physical acceptance gate remains open.

### DR-01 · Automated Chromium keyboard captures replayed on the FR-S server

On `pipeline/driving-and-towing` at `66d6c9c8007cbc70babdeded684c7f199a088f26`,
the standalone browser fixture recorded two separate neutral → steer → B tap
→ release gestures. Headless Chromium 143.0.7499.0 received Playwright
keyboard events. The native FR-S replay started at 19 m/s and applied each
captured sample stream twice with identical steering and pedals.

| Direction | Samples | Full cable samples, raw / buffered | First drift tick, raw / buffered | Peak absolute yaw rate, raw / buffered (rad/s) |
| --- | ---: | ---: | ---: | ---: |
| Left | 189 | 1 / 4 | 33 / 36 | 0.748 / 0.769 |
| Right | 188 | 1 / 3 | 33 / 35 | 0.755 / 0.769 |

Both cable paths activated drift and returned to zero in these runs. The
browser timer determines whether it samples the short raw tap. The runner
checks the selected direction, buffered pull, neutral release and build
revision. Timing and yaw measurements are observations for these recordings.

Changed files are `frontend/scripts/audit-towing-controls.mjs` and this
checkpoint. With the frontend dependencies and Playwright Chromium installed,
run from the repository root on the revision to be measured:

```sh
scratch=$(mktemp -d)
node frontend/scripts/audit-towing-controls.mjs --keyboard-replay "$scratch/keyboard"
for direction in left right; do
  AVENSKY_CONTROL_CAPTURE="$scratch/keyboard/$direction.json" cargo test --locked --manifest-path avenlab-server/Cargo.toml frs_control_sample_replay -- --nocapture || exit 1
done
```

The existing `CHROME_BIN` and `PLAYWRIGHT_MODULE` overrides select an
installed browser and driver. Keep raw captures local. All 31 focused client
tests passed. Verification covers automated browser events and offline native
server physics. The next owner is the physical-control tester: capture one
human keyboard tap on the same-build fixture, then hand its JSON to DR-01
for matched replay. Controller, touch and the later two-player tow gate remain
open.

### DR-01 · Catch an unusable control recording before download

On parent `9756f421a33c9f2238cdd07153c15026e6c3d82b`, the standalone
recorder offered a replay file for a cable pull with no steering. The FR-S
replay rejects that gesture. The recorder now checks the same four input
conditions locally. It asks the tester to retry a nonneutral start, a held
input at the end, missing steering, or a missing buffered cable pull. A short
keyboard tap can still qualify when it falls between raw samples.

Changed files are `frontend/tests/fixtures/driving-control-capture.jsx`,
`frontend/tests/physical-controls.test.mjs` and this checkpoint. All 32
focused client tests passed, including the four rejection cases and the
valid between-sample tap. To reproduce from the repository root:

```sh
scratch=$(mktemp -d)
(cd frontend && AVENSKY_CONTROL_TEST_OUTPUT="$scratch/events.json" node --test --test-concurrency=1 tests/physical-controls.test.mjs tests/driving-ebrake-tap.test.mjs tests/driver-steering.test.mjs tests/ebrake-isolation.test.mjs tests/skid-trail.test.mjs)
AVENSKY_CONTROL_CAPTURE="$scratch/events.json" cargo test --locked --manifest-path avenlab-server/Cargo.toml frs_control_sample_replay -- --nocapture
```

The test export is marked `simulated-dom`. The physical-control tester
owns the next input: one human keyboard steering and e-brake recording
from the clean revision, using the fixture launch command above. DR-01
then replays that file on the matching server revision. Opposite-direction
and other-device captures follow. The two-player tow gate remains open.

### DR-01 · Discard an interrupted physical-control recording

On parent `5f3bfc0b94887dea9b35fbe2413822eeaa067b30`, a window blur
followed by focus between two samples allowed a keyboard gesture to be saved.
The keyboard releases held inputs on blur, so the recorded release could be
mistaken for the driver's action. The recorder now cancels on window blur or
a transition to a hidden document, even if focus returns before the next sample.

The changed files are `frontend/tests/fixtures/driving-control-capture.jsx`,
`frontend/tests/physical-controls.test.mjs` and this checkpoint. The focused
regression rejected both interrupted gestures and accepted a fresh uninterrupted
attempt in the same fixture. All 33 client tests passed and the fixture built.
The native FR-S server replayed 151 simulated keyboard samples at a 19 m/s
entry. The raw cable missed the tap. The buffered cable activated drift on
tick 23 and ended at zero pressure.

From the repository root with Node 24 and the locked Rust dependencies:

```sh
run=$(mktemp -d)
(cd frontend && AVENSKY_CONTROL_TEST_OUTPUT="$run/events.json" node --test --test-concurrency=1 tests/physical-controls.test.mjs tests/driving-ebrake-tap.test.mjs tests/driver-steering.test.mjs tests/ebrake-isolation.test.mjs tests/skid-trail.test.mjs)
AVENSKY_CONTROL_CAPTURE="$run/events.json" cargo test --locked --manifest-path avenlab-server/Cargo.toml --bin avenlab-server frs_control_sample_replay -- --nocapture
node frontend/scripts/audit-towing-controls.mjs --build "$run/fixture"
python3 -m http.server 4178 --bind 127.0.0.1 --directory "$run/fixture"
```

**Next owner and smallest test.** The physical-control tester opens
`/tests/fixtures/towing-controls.html?driving-replay` on the local server
and records one human keyboard turn and e-brake tap on this revision.
DR-01 then replays that capture on the matching revision. This checkpoint
covers simulated DOM input and offline native server physics. The human
recording and the red tow truck's later two-player gate remain open.

### DR-01 · Reject a gamepad tap in a keyboard recording

Parent `2deab953456d57554ca374cbef8c6e20f70955ea` offered a keyboard
replay after keyboard steering and a gamepad cable tap. The gamepad button
was released before the next sample. Its 60 ms buffer still supplied the
pull that qualified the gesture. The recorder now checks the active analog
sources, including pending digital taps, at each send sample. A request
from another control family cancels the capture and identifies the source
for the tester. The existing control sources identify a software input path.
They cannot establish physical hardware or distinguish an emulated event.

Changed files are `deviceAnalog.ts`, `driving-control-capture.jsx`,
`physical-controls.test.mjs` and this checkpoint. All 34 focused client
tests passed. An uninterrupted simulated keyboard capture retained all 151
samples. The existing native FR-S test binary activated buffered drift at
tick 23 at the 19 m/s entry. The raw cable missed the tap.

From the repository root, use Node 24 and the locked Cargo dependencies:

```sh
run=$(mktemp -d)
(cd frontend && AVENSKY_CONTROL_TEST_OUTPUT="$run/events.json" node --test --test-concurrency=1 tests/{physical-controls,driving-ebrake-tap,driver-steering,ebrake-isolation,skid-trail}.test.mjs)
AVENSKY_CONTROL_CAPTURE="$run/events.json" cargo test --locked --manifest-path avenlab-server/Cargo.toml --bin avenlab-server frs_control_sample_replay -- --nocapture
node frontend/scripts/audit-towing-controls.mjs --build "$run/fixture"
```

**Next owner:** the physical-control tester records one uninterrupted keyboard
turn and tap with the standalone fixture on the tested revision. DR-01
then replays that file. Physical controller, touch and two-player tow
acceptance remain open.

### DR-01 · Mid-turn gamepad disconnect and retry

On parent `9ce9b39eba40aac3c5033806c73df3ab9e6eedda`, dropping the
gamepad after a cable pull allowed the recorder to export a completed turn.
The controller's reset to neutral could stand in for a driver's release.
The standalone recorder now discards the active gamepad recording on a
browser gamepad-disconnect event. The capture records a control family, so
a disconnect from any pad during a gamepad recording requires a retry.
An unrelated pad disconnect during keyboard capture still allows that
keyboard gesture to finish.

Changed files are the driving recorder fixture, its physical-controls test
and this checkpoint. All 35 focused client tests passed and the fixture
built. The rejected trace produced no download. The same simulated operator
could then save an uninterrupted 31-sample gamepad trace. The offline native
FR-S server replay at 19 m/s entered drift on tick 37 with both raw and
buffered cable input. For the 151-sample keyboard control it entered on
tick 23 with the buffer and missed the raw tap. Both finished with zero
cable pressure. These timings belong to the two different simulated gestures.

From the clean tested checkout with the locked dependencies:

```sh
run=$(mktemp -d)
(cd frontend && AVENSKY_GAMEPAD_TEST_OUTPUT="$run/gamepad.json" AVENSKY_CONTROL_TEST_OUTPUT="$run/keyboard.json" node --test --test-concurrency=1 tests/{physical-controls,driving-ebrake-tap,driver-steering,ebrake-isolation,skid-trail}.test.mjs)
for device in keyboard gamepad; do
  AVENSKY_CONTROL_CAPTURE="$run/$device.json" cargo test --locked --manifest-path avenlab-server/Cargo.toml --bin avenlab-server frs_control_sample_replay -- --nocapture || exit 1
done
node frontend/scripts/audit-towing-controls.mjs --build "$run/fixture"
```

The physical-control tester owns the next input: record one human keyboard
turn and tap in the standalone fixture on this revision. DR-01 replays that
file before comparing opposite turns and physical controller and touch.
The red tow truck's two-player attachment and release gate remains pending.

### DR-01 · Replay the same turn with opposite steering

The FR-S native replay now runs the buffered trace twice at its existing
19 m/s entry speed, negating only steering for the second run. It reports
the drift-entry tick in each direction and the largest absolute sum of the
two signed yaw rates at matching physics ticks, in rad/s. A zero sum means
equal yaw in opposite directions. Both buffered runs must enter drift.
The built-in synthetic reference also checks equal entry ticks and a peak
opposed-yaw error below 0.03 rad/s. A mirrored trace is derived in the
solver; it is not a second operator recording.

The DOM control adds an 80 ms moving e-brake pull using a second touch
pointer while the first holds the production steering wheel control. It saves
the sampled trace with the same simulated-input label as the keyboard and
gamepad controls. The server consumes its five control axes through the
existing input packet interface.

| Simulated source | Samples | Raw drift tick | Buffered tick | Mirrored buffered tick | Max opposed-yaw error (rad/s) |
|---|---:|---:|---:|---:|---:|
| Keyboard | 151 | No entry | 23 | 23 | 0.00000469 |
| Gamepad | 31 | 37 | 37 | 37 | 0.00000401 |
| Touch | 151 | 25 | 25 | 25 | 0.00000039 |

These results use distinct gestures. On parent
`a48681cbd43537017400d313c668a24cfe4fd681` the keyboard and gamepad
raw and buffered entry ticks and peak yaw rates were identical to the
original-direction rows in this run. The new touch control and the mirrored
comparison extend verification. Driving controls and tuning were unchanged.

Changed files are the native road-assists replay, the physical-controls
test, and this checkpoint. All 36 focused client tests, four native replay
cases (including the built-in reference), and the standalone fixture build
passed. From the repository root with Node 24 and the locked dependencies:

```sh
run=$(mktemp -d)
(cd frontend && AVENSKY_CONTROL_TEST_OUTPUT="$run/keyboard.json" AVENSKY_GAMEPAD_TEST_OUTPUT="$run/gamepad.json" AVENSKY_TOUCH_TEST_OUTPUT="$run/touch.json" node --test --test-concurrency=1 tests/{physical-controls,driving-ebrake-tap,driver-steering,ebrake-isolation,skid-trail}.test.mjs)
cargo test --locked --manifest-path avenlab-server/Cargo.toml --bin avenlab-server frs_control_sample_replay -- --nocapture
for device in keyboard gamepad touch; do
  AVENSKY_CONTROL_CAPTURE="$run/$device.json" cargo test --locked --manifest-path avenlab-server/Cargo.toml --bin avenlab-server frs_control_sample_replay -- --nocapture || exit 1
done
node frontend/scripts/audit-towing-controls.mjs --build "$run/fixture"
```

**Next owner and smallest test.** The physical-control tester records one
human keyboard turn and e-brake tap on this revision. Serve the built
fixture locally with `python3 -m http.server 4178 --bind 127.0.0.1 --directory "$run/fixture"`
and open `/tests/fixtures/towing-controls.html?driving-replay`. DR-01 replays
the saved file on that revision before comparing actual controller and touch
gestures. The red tow truck's two-player attachment gate remains pending.

### DR-01 · Interrupted touch release

On #578 parent `ce7768963381679a3aad9f041df5a8d59f485ab3`, a simulated
touch cancellation on the moving cable exported a recording. Its neutral
ending could be mistaken for the driver's release. The standalone driving
recorder now discards an active touch trace when the browser cancels a touch
pointer. A new recording can begin immediately.

The regression holds the steering pointer, pulls the cable with a second
pointer and cancels that pull at 400 ms. The cancelled attempt produced no
download. An uninterrupted retry produced 151 samples, four full cable
samples from 320 through 380 ms, and neutral axes at 3000 ms. All 36
focused client tests passed and the fixture built. Only the driving recorder
fixture, its physical-controls test and this checkpoint changed.

Reproduce from the #578 checkout on Node 24 with the locked frontend dependencies:

```sh
run=$(mktemp -d)
(cd frontend && AVENSKY_TOUCH_TEST_OUTPUT="$run/touch.json" node --test --test-concurrency=1 tests/{physical-controls,driving-ebrake-tap,driver-steering,ebrake-isolation,skid-trail}.test.mjs)
node frontend/scripts/audit-towing-controls.mjs --build "$run/fixture"
```

Verification used simulated DOM input. The next owner is the physical-control
tester. Record one human keyboard turn and cable tap in the fixture built
from this revision. The DR-01 owner then runs the authoritative FR-S replay
on that recording. Physical controller and touch recordings and the two-player
red tow-truck check remain open.

### DR-01 · Capture a sampled stick turn through the standard gamepad mapping

At #578 parent `3a29eb5303550614a8997dc2952e39fcea3d7dac`, the recorder's
gamepad trace started at the shared analog store. The new fixture supplies
a simulated standard pad in slot 1 through `navigator.getGamepads()` and
mounts the production controller and recorder. Two separate three-second
gestures hold the left stick at −0.65 or +0.65. Each depresses button 1
(B) for one 10 ms poll between the recorder's 20 ms samples.

Both traces contained 151 samples. Neither raw cable trace saw the tap.
The buffered cable reached 1 at 320, 340 and 360 ms with the matching signed
steering in all three samples. Each trace ended neutral. The test exports
the gestures as `simulated-dom` with their source SHA. All 37 focused client
tests passed. Changed files are `frontend/tests/physical-controls.test.mjs`
and this checkpoint. The standalone operator fixture also built.

From the repository root on Node 24 with the locked frontend dependencies:

```sh
run=$(mktemp -d)
(cd frontend && AVENSKY_PAD_LEFT_TEST_OUTPUT="$run/left.json" AVENSKY_PAD_RIGHT_TEST_OUTPUT="$run/right.json" node --test --test-concurrency=1 tests/{physical-controls,driving-ebrake-tap,driver-steering,ebrake-isolation,skid-trail}.test.mjs)
node frontend/scripts/audit-towing-controls.mjs --build "$run/fixture"
```

The DR-01 replay owner can run each exported trace through
`frs_control_sample_replay` by setting `AVENSKY_CONTROL_CAPTURE` to the
respective file in the Cargo command above. This batch verified DOM input
and the fixture build only. The local runner lacks the native Rust toolchain
and Chromium executable. The physical-control tester still owns the first
human keyboard recording. The two-player red tow-truck gate follows DR-01.

### DR-01 · Identify automated keyboard input in the saved replay

At parent `fa22604c938f90e67c2fe5284a4bf17dc58e320e`, the keyboard
audit identified Playwright input in its console log, but its saved JSON
had the same `browser-sample` basis as an operator recording. Each new
automated keyboard file carries the replay reader's `simulated-dom` basis
and `inputOrigin: "playwright-keyboard"`. The audit checks these fields
and the source revision before saving. Historical browser-sample files
need their collection history to establish who supplied the input.

Changed files are the towing-controls audit script, its two JSX fixtures,
the physical-controls test and this checkpoint. With Node 24:

```sh
(cd frontend && node --test --test-concurrency=1 tests/{physical-controls,driving-ebrake-tap,driver-steering,ebrake-isolation,skid-trail}.test.mjs)
run=$(mktemp -d)
node frontend/scripts/audit-towing-controls.mjs --build "$run/fixture"
```

All 38 offline tests passed, including identical simulated keyboard
gestures in the two recorder modes. Both produced 151 samples and the
same three buffered pull samples. The standalone fixture built. Chromium's
executable, the native Rust toolchain and human-device recordings were
unavailable on this runner.

Next owner is the physical-control tester. Serve the fixture locally
and record one human keyboard turn and tap using the plain
`?driving-replay` URL. DR-01 then replays that file on its recorded SHA
using the Cargo command above. Controller, touch and two-player towing
acceptance remain open.

### DR-01 · Reject duplicate sample times before replay export

At parent `09a35fe5bf1983b03ebc225ae692df42fd62deb2`, a simulated
keyboard turn with a full cable tap produced a download even when the
browser clock rounded to 100 ms and sampling ran every 20 ms. The native
FR-S reader requires strictly increasing timestamps. The recorder now
interrupts that capture at the first repeated time and explains the retry.
On a 1 ms clock, the retry saved all 151 samples from 0 to 3000 ms.

Changed files are `frontend/tests/fixtures/driving-control-capture.jsx`,
`frontend/tests/physical-controls.test.mjs` and this checkpoint. From the
repository root on Node 24, the following passed (39 offline tests and the
standalone fixture build):

```sh
(cd frontend && node --test --test-concurrency=1 tests/{physical-controls,driving-ebrake-tap,driver-steering,ebrake-isolation,skid-trail}.test.mjs)
fixture=$(mktemp -d)
node frontend/scripts/audit-towing-controls.mjs --build "$fixture"
python3 -m http.server 4178 --bind 127.0.0.1 --directory "$fixture"
```

Next owner is the physical-control tester. On a clean checkout of this
commit, open `/tests/fixtures/towing-controls.html?driving-replay` on the
local fixture, record a human keyboard turn with a cable tap and save the
JSON. The DR-01 owner runs the following on the matching SHA with the saved
file path in CAPTURE:

```sh
AVENSKY_CONTROL_CAPTURE="$CAPTURE" cargo test --locked --manifest-path avenlab-server/Cargo.toml --bin avenlab-server frs_control_sample_replay -- --nocapture
```

Verification here used simulated DOM input. A human recording and local
Rust toolchain were unavailable. Controller, touch and the subsequent
two-player red tow-truck attachment remain open.

### DR-01 · Capture the e-brake tap during the turn

On `pipeline/driving-and-towing` parent
`de5ca834ce0fc05e2040c37b6ae93e821bfbf78d`, the operator fixture
offered a replay when the full cable tap occurred at 500 ms and steering
started at 1000 ms. That file could replay a straight pull followed by a
turn. It supplied no sample of the gesture under review.

The recorder now requires at least one sample with both signed steering
magnitude above 0.05 and buffered cable at or above 0.95. A detected tap
between samples still qualifies through the production send buffer. In
the simulated keyboard test, delayed left and right turns both prompted
a retry. The existing between-sample keyboard and gamepad gestures and
the touch turn with release still exported. Changes are in
`frontend/tests/fixtures/driving-control-capture.jsx`,
`frontend/tests/physical-controls.test.mjs` and this checkpoint.

Node 24 passed all 39 offline tests and built the standalone operator
fixture. Reproduce from a clean checkout at the published commit:

```sh
(cd frontend && node --test --test-concurrency=1 tests/{physical-controls,driving-ebrake-tap,driver-steering,ebrake-isolation,skid-trail}.test.mjs)
fixture=$(mktemp -d)
node frontend/scripts/audit-towing-controls.mjs --build "$fixture"
python3 -m http.server 4178 --bind 127.0.0.1 --directory "$fixture"
```

Next owner is the physical-control tester. Open
`/tests/fixtures/towing-controls.html?driving-replay` on the local fixture,
record one human keyboard turn with the e-brake tap during steering, then
release and save the JSON. DR-01 needs that trace and a Rust runner at the
recorded SHA. With CAPTURE set to the saved file, run:

```sh
AVENSKY_CONTROL_CAPTURE="$CAPTURE" cargo test --locked --manifest-path avenlab-server/Cargo.toml --bin avenlab-server frs_control_sample_replay -- --nocapture
```

This batch measured recorder behavior offline. The physical-control replay
and subsequent two-player red tow-truck attachment gate remain open.

### DR-01 · Pedal cancellation and stock drift comparison

Parent `d7620315`. A 6 ms digital e-brake press followed by a service
brake stroke at 7–11 ms still sent full cable at 16.7 ms unless a send
sampled the pedal mid-stroke. Merging controls now cancels buffered
keyboard and controller edges as soon as the service brake is active.
A held button or touch lever still reports its own physical pressure.

In the isolated V8 input replay, five new cancellation cases failed on
the parent. All 13 cases passed after the change, including 3,600 timed
100 ms tap and 600 ms hold sequences at 30, 60 and 120 Hz. They assume
detected presses and ideal delivery. Repeat from the repository root:

```sh
node --test frontend/tests/driving-{ebrake-tap,essentials-brake}.test.mjs
cargo test --locked --release --manifest-path avenlab-server/Cargo.toml --bin avenlab-server -- drift_pad_ drift_brake_frs_turn_in frs_control_sample_replay powered_corner_exit_keeps_rear_grip_with_traction_control --nocapture --test-threads=1
```

The stock dry-pad test enters at 42.5 mph. It compares no tap, a four-tick
tap with centered steering after tick 44, the same tap with 10% opposite
steering and 85% requested throttle, and an earlier return to 32% throttle.
The fourth run also releases countersteer early. Both directions run with
traction control enabled and disabled. The longitudinal speed floor for a
slide is about 18 mph. A 120-tick hold requires two uninterrupted seconds
inside 10–20 degrees with forward progress after all cable pressure clears.
The powered subset additionally requires actual rack reversal, positive
drivetrain demand and positive mean excess speed at the driven axle.
The comparison prints measured streaks, it does not require a successful
hold. These are open-loop inputs on an isolated pad. They cannot establish
a marked-course pass, delivered tire power or human control.

Record the native `DRIFT_WINDOW` output before changing tuning. The human
keyboard capture above and physical controller and phone runs are still
separate. No road geometry, tire settings or assist defaults changed.

### DR-01 · Driver input sweep after the first dry-pad run

[First native result](https://github.com/Avensky/Avensky/actions/runs/49476116623/job/152307997412)
at `bf5d0e63`, 60 Hz, mirrored 42.5 mph entries. With traction control off,
the 85% throttle and 10% opposite-steering run peaked at 13.64° and held
10–20° for 91 ticks in each direction. The passive run peaked at 9.67°.
Releasing both inputs earlier brought stable recovery forward from tick
232 to 205. With traction control on, the passive and active angular
windows were 59 and 69 ticks. The rotor model clears excess spin under
traction control, so this signal alone cannot measure delivered power.

The follow-up compares 35 fixed input combinations with traction control
off in both directions. No steering assistance or tire adjustment is
applied. To reject tiny numerical differences, the powered interval now
requires more than 0.5 mph of positive mean driven-axle excess speed.
The pad uses three virtual gates at radii of 10, 25 and 40 m with lateral
offsets of ±2, 1–12 and 8–31 m into the turn. These are broad measurement
gates, not a real-world lane test. Exclude loss of support, a 30° peak,
a rebound beyond 3° or failure to settle. Rank by the shorter valid hold.
Repeat the best input with 3, 4 and 5 ticks of cable, then ease only the
throttle at tick 104 to isolate the pedal change. If no combination meets
the gate and recovery criteria the repeats use the original input.

Run the preceding Cargo command and inspect `DRIFT_PAIR`, `DRIFT_BEST`
and `DRIFT_REPEAT`. Check 120 consecutive powered ticks separately from
test execution and keep human controls, actual road contact and multiplayer
as distinct milestones.

### DR-01 · Longer single taps and repeatability

[Native comparison](https://github.com/Avensky/Avensky/actions/runs/49477504047/job/152312582926)
on `0bf90095`: 21 of 35 throttle and steering pairs cleared all gates and
settled on both sides. At full throttle the best four-tick pull held for
104 ticks (1.73 s). With the same commands and a five-tick tap, the hold
lasted 111 ticks (1.85 s) each way. Easing only the throttle reduced the
angular window to 88 ticks. Normal exits stayed below 0.63° on the FR-S,
Camaro and Supra with either traction setting.

Repeat the same cargo test group for the six- through eleven-tick inputs
(100–183 ms). `DRIFT_TAP` compares fixed countersteering requests.
`DRIFT_TARGET` ranks the shorter of the mirrored powered windows after
checking course and exit. Use all six `DRIFT_TRIAL` rows to assess the
two-second target against the matched passive run. `DRIFT_CONTROL` changes
only throttle timing in the eased trial. A green test alone does not count
as a completed drift. Three identical inputs in new worlds check deterministic
repeatability, not three human attempts or network timing.

### DR-01 · Two-second stock FR-S regression

[Native measurements at 0efcf45f](https://github.com/Avensky/Avensky/actions/runs/49478767315/job/152316769300)
identified a repeatable dry-pad maneuver. With traction control off, the
stock car entered at 42.5 mph with a 34% steering request. After an 11-tick
tap (183 ms), the test requested 13% opposite steering and full throttle
from tick index 44 to 209. The following measurements matched on both sides.

| Input after the tap | Time at 10–20° | Powered time in band | Stable by tick |
| --- | ---: | ---: | ---: |
| Center steering and hold 32% throttle | 0.97 s | 0.00 s | 240 |
| Same correction with throttle eased to 32% at tick index 104 | 1.73 s | 0.72 s | 251 |
| Hold the correction and full throttle | 2.23 s | 2.23 s | 260 |

Each of three fresh runs per direction recorded one entry, 134 continuous
powered ticks, 18.88° peak slip and 36.98 mph minimum forward speed in
the interval. All cleared the three gates without losing wheel support
or snapping back. A 100 ms tap produced 117 ticks with the same correction,
while a 117 ms tap reached 122. These numbers describe a fixed 60 Hz
simulation. They are not a recommendation to lengthen the client buffer.

The regression now requires at least 120 ticks in both directions on the
fixed 183 ms input even if a different input wins the sweep. It also requires
the earlier throttle release to shorten the angular window and settle sooner.
Rerun `drift_pad_one_tap_duration` with the Cargo command above.
Next compare a recorded human control trace against the scripted inputs.
No live-world or physical-device acceptance is implied.

## Loose hoods

A damaged latch lets the hood pivot at the cowl. Sustained forward airflow can lift the panel to the stop and tear the hinges free. A second destructive hit can force it open even at low speed. The server shares the angle, tied state and separation. Each nearby viewer animates the detached panel locally. Debris cannot damage another player or block the road.

Stop on the wheels, get out and walk up to the front of your own car. With intact hinges and a loose latch, **Tie down hood** fits straps and holds the panel closed. Another moderate impact can break the straps. **Toss hood** removes the loose panel until the vehicle is repaired or replaced. Neither action restores vehicle health. The BRZ, GR Supra, Camaro and AE86 support these on-foot actions. The staging A80 has the moving hood and breakaway effects but lacks on-foot access.
