# Harbor physics: buoyancy and first flight

Prepared December 1, 2026 (America/Los_Angeles). Inspected Avensky base: `0dc34c50f83c2a37122abc43f3622d03ef6d2fc1`, with the candidate `feat/harbor-world-editor` changes described in [Harbor Loop](HARBOR_LOOP.md).

**Keep the existing `avenlab-physics` boundary and one server Rapier simulation.** Use Harbor Loop to replay the two displacement boats. Validate controller docking, shared-client deck motion and streamed coastal contacts before adding an assisted helicopter. Use JSBSim as an independent reference runner first. A runtime JSBSim adapter is a later engineering choice that must demonstrate force ownership, contact behavior and a suitable distribution arrangement.

The original plan was prepared on December 1. The December 2 update records the implemented boat dynamics and the remaining large-world and flight work. It follows the [world roadmap](WORLD_ROADMAP.md), [shared-world design](WORLD_DESIGN.md) and repository [public/private boundary](../AGENTS.md).

## Private World Builder flight and marina test

Open **Social → Worlds → Harbor Flight & Marina → Enter Marina** on private staging to start at the marina berth. This server-saved world uses the same layout as the editor draft. Use **Pause → Fleet** to switch to the aircraft or any of the nine boats and ships. The server moves the active craft to its launch point and keeps the player in the same session.

Follow the south shoreline to the marina gangway west of the quay crane. It leads to three finger piers with two motor yachts, two sailboats and two fishing boats. The shore-facing side of the same pontoon has eight moored display boats: a 60 m stepped-glass yacht, flybridge cruiser, classic wooden runabout, cruising catamaran, red T-top center-console, blue-sail dinghy, and separate solo and tandem wooden kayaks. The gangway divides the three western motorboat berths from the five eastern berths. The collection loads close-up, dock and distance models according to the camera’s distance from each hull. Low detail uses the dock mesh up close. Open **Pause → Fleet → Boats and ships** to launch the red center-console, classic wooden runabout, flybridge cruiser or stepped-glass superyacht at the open-water berth. First-person view uses the steering station on the first three boats and the exterior bridge deck on the superyacht. The boats use displacement handling with prototype mass, power and fuel settings at their installed dimensions. The collection’s sailing and paddle craft remain moored displays pending sail and paddle controls.

Before releasing the curated berths to staging, verify all 24 private GLBs against the committed immutable manifest from the staging asset operator session. The command below accepts the extracted private package directory as `PRIVATE_BOAT_DIR`. A successful upload reports 24 checked assets, including remote SHA-256 and byte verification for each object. Then release the matching placement revision through the normal staging deployment.

```sh
python3 scripts/assets/staging_upload.py --source "$PRIVATE_BOAT_DIR" \
  --manifest frontend/scripts/staging-marina-fleet.json --server-identity --upload --verify-remote
```

Create **Harbor Flight & Marina** from **World Projects → Library**. It starts with the editable Harbor Loop, a runway, the helipad, and two marine berths. In an editor test session, open **Test → Test & Save**, choose a craft, and apply the draft. The server chooses a clear launch point on the map for the selected craft.

Three planes share assisted runway takeoff and landing. The two helicopters share vertical lift and hover assist. The nine boats and ships use the existing displacement solver, with model-specific launch sizes and hull dimensions. The Iolla sailboat uses the same assisted helm controls. The Harbor RIB uses its measured 2.99 m beam and 8.05 m length. Its mass, draft, fuel and speed settings are gameplay estimates. All selected craft use the editor room's authoritative Rapier bodies and controls packet.

With default bindings, **W** applies throttle, **A/D** steer, **B** applies aircraft lift, and **Space** slows and descends. On a controller, the right trigger applies throttle, the left stick steers, **B/Circle** lifts, and the left trigger slows and descends. Touch aircraft use the steering control and the **Throttle**, **Lift**, and **Descend** buttons. The staging setup runs without combat. Phone performance and shared-client flight verification remain open.

## 1. Repository access and the existing boundary

The actual physics repository is **[Avensky/avenlab-physics][physics-repo]**. Its identity comes from the published crate's `repository` field, independently confirmed through the GitHub connector.

| Check | Observed result |
| --- | --- |
| Repository metadata | Public repository, ID `1452118700`, default branch `main`, not archived. Connector metadata reports pull, push, maintain and admin permissions. |
| Read access | Successful reads of `README.md`, `Cargo.toml`, `LICENSE` and `src/lib.rs`. The inspected revision is [`0d18b243a86811e0975b6c367130d315e5656f67`][physics-revision]. |
| Reproducible content identity | At that revision, `Cargo.toml` blob is `b0b84b54ba129eb58b6b19d100caf67890acdd10`; `LICENSE` blob is `df0b61e047379a3f2843171a9232dbd47ea14c34`. |
| Dependency at the December 1 audit | [`avenlab-server/Cargo.toml`](../avenlab-server/Cargo.toml) requests `avenlab-physics = "0.1.0"`; the [lockfile](../avenlab-server/Cargo.lock) resolves the published crates.io package, alongside Rapier `0.22.0`. This is not a private Git checkout or a local path dependency. |
| Permissions not exercised | No push, branch creation, publication or credential change was attempted in the physics repository. Connector metadata does not establish GitHub Actions cross-repository permissions or crates.io publishing access. |

The December 2 handling audit reproduced loss of front tire load on Harbor's installed 45-degree rising viaduct. That release pinned public physics revision `c5051c07057127942853d34c94911b07da2c42b4` (0.1.1) for road-normal suspension damping and slope-aligned tire impulses. The subsequent loose-surface integration pinned revision `3ba8b41f9d149aaeaac28dadd539555aa6bf1ae6` (0.1.2) to read the supporting collider from that same suspension ray. Powered cornering also uses the remaining driven-axle grip to limit throttle. The two server regressions are `frs_steers_up_the_installed_curved_viaduct` and `powered_corner_exit_keeps_rear_grip_with_traction_control`. Wheel spin is still kinematic. A mechanical limited-slip differential would require independent wheel speeds and axle torque coupling.

The current game build already consumes the public package. It does not need a new private-repository token to read that dependency. A future physics release still needs its normal maintainer review and verified publishing path. Make the library change and tests there, publish a version, then update Avensky's manifest and lockfile in a focused integration change. Preserve the old version's behavior until the new model is explicitly selected.

The [game README](../README.md) places reusable dynamics in the versioned crate and server gameplay in Avensky. Continue that division: public force models and their tests belong in `avenlab-physics`; admission, craft ownership, damage, environment queries and network snapshots belong in `avenlab-server`; presentation and input affordances belong in the browser. Private soft-body, CAN-bus and research implementations remain outside this project.

## 2. What works now, and what the world only prepares for

| Area | Inspected implementation | Next gap |
| --- | --- | --- |
| Rigid bodies and contacts | [`physics.rs`](../avenlab-server/src/physics.rs) runs one Rapier pipeline. The server tick is 60 Hz; physics steps are divided into substeps no larger than 1/120 s. | Preserve this authority and contact world for vessels, road vehicles and aircraft. |
| Reusable dynamics | The published [module list][physics-modules] includes chassis, drivetrain, suspension, tire, tracked drive and watercraft. | There is no exported flight model in the inspected release. |
| Buoyancy | [The six-point hull solver][physics-watercraft] samples immersion and water-relative velocity along both sides. It returns lift, drag, stern thrust and rudder moments. | Coastal water now drives heave, pitch and roll. Tidal currents and calibration against observed vessel motion remain open. |
| Naval integration | [The server](../avenlab-server/src/naval.rs) applies hull impulses once per substep. Both berths require full hull clearance. Wheels on a moving deck use velocity at their point of contact. | Record controller and touch docking, onboard camera motion and a two-client run on staging. |
| Harbor Loop | [The authored map](HARBOR_LOOP.md) provides a 3,072 m square water envelope, deep seabed, two vessel berths, a 42 m square land helipad and offshore approach space. | The geometry provides a test location; it does not implement flight. |
| Carrier | Big E is a static map object with deck collision and an underwater hull proxy. | No carrier propulsion, pitching deck or aircraft attachment system exists in this increment. |
| Aircraft naming | [`state.rs`](../avenlab-server/src/state.rs) has a `Helicopter` entity variant. | A named variant is not a pilotable configuration, input protocol or flight controller. |

**Classify motion explicitly before adding an aircraft.** Existing spawn routing, watercraft forces and deck assist identify ships through `config.wheels == 0` in [`physics.rs`](../avenlab-server/src/physics.rs), [`vehicle_setup.rs`](../avenlab-server/src/vehicle_setup.rs) and [`naval.rs`](../avenlab-server/src/naval.rs). A helicopter with no wheels would otherwise enter naval handling. Introduce a small, tested motion-class field covering the supported road/tracked/vessel/rotorcraft cases; extend it when fixed-wing support actually arrives. Keep existing craft IDs and saved ownership intact.

## 3. Reuse choices

| Software | Useful existing capability | Recommended role |
| --- | --- | --- |
| `avenlab-physics` + Rapier | The game already shares Rapier bodies with reusable vehicle and watercraft models. Rapier supplies contacts, constraints and rigid-body integration. | Runtime foundation. Add bounded model improvements through this existing crate rather than another game physics world. |
| [JSBSim][jsbsim-repo] | Its official source includes a [rotor model][jsbsim-rotor] with collective/cyclic controls, rotor state and force/moment calculations. It can run flight models independently of the game. | Reference runs and calibration experiments first. Consider a runtime adapter only after a small test proves the exact integration contract. |
| [Salva][salva-repo] | Particle-based fluid simulation with optional two-way Rapier coupling. | Optional later experiment in a bounded tank or small local region when particle-fluid behavior is required. Compatibility with our Rapier version and performance have not been measured. |

The first boat and helicopter milestones do not require a simulated particle ocean. That is an engineering scope decision: establish the craft's force response, contacts and controls on known water before adding another costly system to the entire bay. Likewise, an existing JSBSim aircraft definition is a starting model to evaluate; it is not evidence that Avensky reproduces a particular real aircraft.

### One integrator owns each craft

[JSBSim's propagation class][jsbsim-propagate] integrates position, orientation and velocities. Running that propagation and Rapier's integration on the same craft would create two owners of the same state. Setting a Rapier body to JSBSim's pose each frame also needs a deliberate contact solution; it cannot be assumed to preserve deck landings or collisions.

The proposed runtime contract is:

1. The server accepts bounded controls for the craft the player currently owns or occupies, and samples authoritative body and environment state.
2. Each vessel model returns the current substep’s forces and torques. The server converts each to an impulse using that substep’s duration. Other gameplay impulses retain their effect.
3. A vessel or rotor model receives body state, environment, controls and `dt`. It returns forces/torques or applies them through a narrow Rapier adapter. Internal state such as rotor speed may evolve here; rigid-body pose does not.
4. Rapier integrates gravity, the accumulated loads and contacts once. The model must not add gravity a second time. A force is in newtons; an impulse is in newton-seconds. Apply `dt` only at the appropriate integration boundary.
5. Existing server snapshots publish the resulting craft state. The client interpolates presentation and sends intent; it does not grant authoritative lift, altitude, ownership or landing success.

Rapier documents persistent force accumulation and the distinction between forces and impulses in its [rigid-body guide][rapier-bodies]. The online guide currently targets a newer Rapier release than our `0.22.0`; confirm every chosen API against the locked version before implementation. The current naval integration applies impulses directly, leaving no persistent hull force to clear.

A future JSBSim adapter must prove it can obtain the needed forces/moments while Rapier retains pose and contact authority. Freezing a JSBSim integrator alone is insufficient evidence: environment state, model time, gravity, mass/inertia and feedback after a collision must remain consistent. Keep that experiment outside the live room until it passes isolated tests.

### Units, frames and data

Use metres, kilograms, seconds, newtons and radians at the proposed runtime boundary. Existing watercraft uses +Y up and +Z forward. JSBSim's documented [body frame][jsbsim-frames] uses a different axis convention; its [unit conventions][jsbsim-units] also require explicit conversions at an adapter boundary.

Write conversion tests for basis vectors, angular velocity, torque, offsets from the centre of mass and a known orientation. A valid rotation must preserve handedness; a convenient axis swap must not silently mirror yaw or cyclic control. Test positive collective, left/right turn and forward acceleration with visual markers in Harbor Loop. Keep model coefficients and their provenance versioned separately from vehicle art.

## 4. Buoyancy increment

The game pins `avenlab-physics` 0.1.6 at revision `003ce632185b0593fa8619eb0ec93a870338cf5a`. Both ships displace their configured mass at design draft. The server derives draft from the collider keel and existing two-metre origin offset. Hull dimensions determine inertia and the center of mass sits at the design waterline. Six wet columns produce restoring moments and water-relative drag. The two stern columns supply thrust and helm. Rapier resolves seabed and quay contact.

Replay the watercraft suite and the [Harbor Loop handling run](HARBOR_LOOP.md#existing-watercraft-on-this-map) when changing hull coefficients. Record heading, speed, equilibrium height, powered range and dock contact. Next, collect controller docking and phone frame time from a moving deck with a second connected player. Repeat partial immersion and grounding tests on the moving surface before expanding the cruise route.

### Coastal water and visual checks

The [wave profile](../avenlab-server/src/assets/harbor-waves.json) belongs to the map environment. It uses the existing 0.1.3 water sample interface. The server and browser sum the same sine terms with world X and Z in metres, wave vectors in radians per metre, phase in radians and integer cycles per 240 seconds. The server passes the time derivative as vertical water velocity. The browser evaluates the profile on mesh vertices and interpolates between them. Surface detail and wakes are visual only.

Run `node --test frontend/tests/naval-waves.test.mjs` and the Rust `harbor::tests` and `naval::tests` suites. Keep the phase fixture, shared-edge and clock-wrap checks together when changing the profile. In Harbor Loop, compare the same crest from shore and from the deck of a second client. Cross a tile edge, switch between reverse and ahead, stop at a berth and check day and night from above and below the waterline. Record phone frame times and any visible gaps or camera flicker.

## 5. First flight increment

Use one generic, clearly experimental helicopter configuration on the land helipad. Give it a measured collision footprint, mass, centre of mass, inertia and rotor location before tuning how it feels. Reuse Rapier for its skids, hull and contacts.

The first model needs bounded collective, pitch/roll cyclic and yaw response, rotor spin-up/down, thrust through the rotor location, drag and angular damping. An optional assisted mode may stabilize attitude or altitude by producing bounded control demands. It must still produce forces and respect contact; it should not lock the craft's transform in the air. Add more detailed inflow, torque coupling and ground effect only when a recorded comparison justifies the complexity.

An independent JSBSim runner is useful here: select a redistributable reference definition, pin the software/model revision and compare trends for hover trim, control sign, response and power changes. Do not require numerical equality between differently detailed models. Record which coefficients were measured, sourced or chosen for gameplay. A future force-only JSBSim integration can replace the internal force producer if its fidelity and maintenance cost warrant it.

Flight controls need a dedicated mapping rather than relabeling a ship's throttle. The touch surface should allow simultaneous cyclic, collective and yaw; camera movement must not steal those inputs. Controller bindings need dead zones, clear prompts and a deliberate assist toggle. On controller disconnect, focus loss or expired input, use an explicit server policy: discard stale cyclic/yaw commands and enter a bounded assisted descent/hold policy where available. Abruptly treating every lost packet as zero collective would itself create a handling defect.

The first landing target is the fixed land pad, followed by Big E's stationary deck. A moving carrier is a separate stage: deck contact velocity includes both linear motion and angular motion at the contact point, and any landing assist must remain server-owned. The current naval deck brake is not evidence that helicopter capture, rolling decks or reconnect while aboard already work.

Before enabling flight, audit the existing road-oriented camera, draw distance, map boundaries, recovery and respawn rules. Define a visible test-airspace boundary and a supported altitude range; verify that a valid airborne craft is not treated as an unsupported road car. Harbor Loop's horizontal envelope is a starting space for hover and short approaches. High-speed fixed-wing routes, long-range navigation and world streaming need their own measured scale decision.

## 6. Small implementation milestones

Each runtime increment should have a focused physics-library or Avensky change, recorded tests and a reviewable Harbor Loop scenario. Keep the shared-world authority and existing career identifiers throughout.

| Milestone | Concrete work | Exit evidence |
| --- | --- | --- |
| P0 — Repaired naval baseline | Land the scoped force reset, valid berths and Harbor Loop map through normal review. Freeze source/map revisions and record existing vessel traces. | Existing naval and map checks pass; a two-client session shows both ships floating and moving in the same room. Record controller and phone observations separately. |
| P1 — Motion and force ownership | Add explicit craft motion class; define the accumulation phase, model units and diagnostic capture. Preserve old vehicle behavior. | A zero-wheel rotorcraft test never enters naval spawn/buoyancy. Road and ship regression traces remain within declared tolerances. Tests prove two simultaneous force contributors survive the substep. |
| P2 — Distributed buoyancy | Add and release the small hull-sample model in `avenlab-physics`; integrate it behind explicit vessel configuration. | Equilibrium, draft, roll recovery, thrust, dry/partially wet hull and quay-contact fixtures pass. Both existing vessels complete the same Harbor Loop route without accumulated-force drift. |
| P3 — One assisted helicopter | Add one rotorcraft model/configuration, input mapping and server state; use the land helipad. Run a separate JSBSim comparison where useful. | Takeoff, bounded hover, yaw, forward transit, landing and input-loss recovery pass before making the craft selectable outside the test flow. |
| P4 — Shared stationary-deck landing | Use the existing static Big E deck with real craft collision, occupied-pad rules and two clients. | Both clients agree on touchdown, deck occupancy, ownership, damage and departure; reconnect does not duplicate or reposition the craft into another player. |
| P5 — Decide the next fidelity step | Evaluate moving-vessel deck contact, a JSBSim force adapter or fixed-wing flight as separate experiments with measured benefit. | Choose a next change from evidence. No moving-carrier, full-wave or fixed-wing claim follows automatically from P4. |

Use Harbor Loop's current isolated editor test-world flow for rapid development. Shared-client proof must additionally show that both participants were admitted to the same room and compatible map revision; two separate editor previews do not establish multiplayer behavior.

## 7. Acceptance tests

The thresholds below are **proposed initial acceptance targets**, not measured performance or promises about real-aircraft fidelity. Store the chosen craft data, environment, input trace and software/map revision with each result.

| Area | Required evidence |
| --- | --- |
| Force ownership | Repeated steady input does not increase accumulated load across substeps. A gravity-only drop, a known thrust impulse and two concurrent load contributors give the expected change in velocity. No NaN/Infinity or negative mass/inertia enters the model. |
| Buoyancy | At the configured design waterline, summed static lift balances weight within 2%. A ten-minute still-water run remains bounded; draft and roll/pitch tolerances are declared per vessel. Changing load changes draft in the expected direction. A dry hull receives no water lift. |
| Water boundaries | Rotated, partly dry, obstructed and occupied berths reject safely. Grounding, leaving water and entering a different water tile do not teleport, create a hidden support floor or leave a failed spawn alive. |
| Rotorcraft | With the stated assist mode, a 60-second hover stays within a proposed 2 m horizontal/1 m vertical envelope after settling. Positive control commands have the correct signs. Spool-down, engine-off descent, excessive commands and landing contacts remain finite and recoverable. Tune and record thresholds before accepting the model. |
| Contact | Land on the pad and static carrier deck; approach the edge, lift off and contact a wall. No pose overwrite cancels collision response. Reserve moving-deck tests for that later milestone, including angular contact-point velocity. |
| Replay and timing | Replay the same inputs on the same build, initial state and insertion order. Compare trajectories and model state. Client rendering at 30/60/120 fps must not change authoritative craft forces. Do not claim cross-platform lockstep from this test. |
| Controller | Complete takeoff/landing and vessel docking with controller alone. Verify dead zones, reconnect, unplug, menu/back behavior, focus and assist prompts. A menu action must not leave a held command active. |
| Mobile touch | On a physical landscape iPhone, use cyclic plus collective/yaw simultaneously, then open/close an overlay and rotate the phone. Check safe areas, reachable controls, readable status, pointer cancellation and camera separation. Follow shared menu touch sizing; record actual device/browser and frame time. |
| Multiplayer | Two clients operate different craft and a third observes the same roll, heading, rotor state and contact result. A second player cannot commandeer the craft through an ID in an input packet. Reject stale/reordered control ownership, test occupied launch/landing areas, disconnect and rejoin. |
| Persistence and recovery | Existing career/vehicle identities survive the new motion classification. Respawn and failed admission follow the established authority path. No duplicated craft or reward is granted by a client reset or reconnect. |
| Performance | Measure an empty Harbor Loop, two vessels, then two vessels plus one helicopter on the same server build and machine. Record p50/p95/p99 server tick/substep time, contact counts and bytes/sec; report client frame time separately. At the existing 60 Hz schedule, the total tick has a 16.67 ms interval. Choose room capacity from the measurements rather than from a passing unit test. |

Rapier's [determinism guidance][rapier-determinism] distinguishes repeatability on the same setup from cross-platform determinism. Keep server authority as the multiplayer contract; changing feature flags or compilers is not a substitute for replay and reconciliation tests.

## 8. License and release implications

| Component | Primary license evidence | Consequence for this plan |
| --- | --- | --- |
| `avenlab-physics` | Pinned [manifest][physics-manifest] and [MIT license][physics-license]. | Extend the public library with appropriately licensed work; retain its copyright and permission notices when distributing copies or substantial portions. |
| Rapier | Published `0.22.0` package metadata and the project's [Apache-2.0 license][rapier-license]. | Keep required license/notices and mark distributed modifications where applicable. Reusing its rigid-body engine does not require copying unrelated private research. |
| JSBSim | Repository [COPYING][jsbsim-license] contains LGPL-2.1; individual source headers, including the rotor/propagation files, have their own LGPL version wording. | Preserve the selected version's exact notices. Before distributing a linked runtime, document the applicable source and replacement/relinking obligations. Do not copy its implementation into an MIT module or assume an MIT integration plugin relicenses the core. A separate reference executable is the initial use, not a claim that process separation removes all license duties. |
| Salva | Project [Apache-2.0 license][salva-license]. | Keep notices if used, and separately prove version compatibility and cost before adding it. |
| Aircraft/hull data and art | Each selected asset or model definition's own terms. | A software license does not grant rights to every third-party aircraft dataset, brand or mesh. Record provenance for the exact reusable content. |

## 9. Evidence and next executable checks

The candidate [Harbor Loop validation record](HARBOR_LOOP.md#validation-and-remaining-evidence) reports five map tests plus five installed-catalog tests passing, and all five naval tests passing. The naval suite covers the existing Canal regression, safe legacy fallback, both current vessels settling/propelling on Harbor Loop, rotated berths and unsafe launch rejection. These are code-test results from this workstream, not deployed multiplayer or physical-device evidence. The existing settle/propel fixture runs short simulated intervals; it does not satisfy the proposed ten-minute endurance test.

For subsequent implementation, retain these focused gates from the repository root:

```bash
node --test frontend/tests/harbor-loop.test.mjs
node scripts/build-harbor-loop.mjs --check
cargo test --locked --manifest-path avenlab-server/Cargo.toml naval::tests
```

Add model tests in the physics repository and meaningful server integration tests alongside each new capability. Run the repository's broader required gates before integration and record any unrelated baseline failures separately. For this document-only research, source inspection, repository read access and external documentation were checked; no new physics runtime or device test was performed.

[physics-repo]: https://github.com/Avensky/avenlab-physics
[physics-revision]: https://github.com/Avensky/avenlab-physics/commit/0d18b243a86811e0975b6c367130d315e5656f67
[physics-manifest]: https://github.com/Avensky/avenlab-physics/blob/0d18b243a86811e0975b6c367130d315e5656f67/Cargo.toml
[physics-license]: https://github.com/Avensky/avenlab-physics/blob/0d18b243a86811e0975b6c367130d315e5656f67/LICENSE
[physics-modules]: https://github.com/Avensky/avenlab-physics/blob/0d18b243a86811e0975b6c367130d315e5656f67/src/lib.rs
[physics-watercraft]: https://github.com/Avensky/avenlab-physics/blob/8286f6f7b5052c592635c4125b5893f9cf8f9b8e/src/watercraft/displacement.rs
[rapier-bodies]: https://rapier.rs/docs/user_guides/rust/rigid_bodies/
[rapier-determinism]: https://rapier.rs/docs/user_guides/templates/determinism/
[rapier-license]: https://github.com/dimforge/rapier/blob/master/LICENSE
[jsbsim-repo]: https://github.com/JSBSim-Team/jsbsim
[jsbsim-rotor]: https://github.com/JSBSim-Team/jsbsim/blob/master/src/models/propulsion/FGRotor.cpp
[jsbsim-propagate]: https://github.com/JSBSim-Team/jsbsim/blob/master/src/models/FGPropagate.h
[jsbsim-frames]: https://jsbsim-team.github.io/jsbsim-reference-manual/user/concepts/frames-of-reference/
[jsbsim-units]: https://jsbsim-team.github.io/jsbsim-reference-manual/user/concepts/units/
[jsbsim-license]: https://github.com/JSBSim-Team/jsbsim/blob/master/COPYING
[salva-repo]: https://github.com/dimforge/salva
[salva-license]: https://github.com/dimforge/salva/blob/master/LICENSE

## Skid reporting and wet road contacts

The game server keeps traction intervention (cluster bit 10) independent of tire marks and the SLIP lamp (bit 13). A loaded wheel must sustain road-relative lateral scrub, braking lock or driven-wheel overspeed for 75 ms. Losing that evidence resets the wheel immediately. The dashboard and tire effects consume that same decision. Light marks keep their measured strength.

Recheck a full-throttle straight launch with TCS on and off, a sustained slide, a rear handbrake turn and recovery. Normal acceleration must leave the pavement clean even when the controller trims torque. The [0.1.4 tire solver](https://github.com/Avensky/avenlab-physics/pull/6) stores each driven wheel's excess angular velocity in the rolling frame. It passes stored impulse through the friction ellipse once. The server adds slip speed to rolling speed for the existing wheel animation and debug channels. The mark threshold rises with vehicle speed. TCS mode, braking, respawn and loss of contact clear the affected rotor. The axle now couples driven wheels. Gearbox RPM feedback and wheel-lock inertia remain open.

Before axle coupling, December 4 regression checks with the FR-S, Camaro and Supra kept straight dry launches clean with TCS on and off. A low-grip FR-S marked only its driven wheels and cleared the lamp on lift. Powered corner peak sideslip in degrees (off / on) was 38.02 / 0.47, 20.17 / 0.42 and 23.31 / 0.58 respectively. On the rising Harbor turn the FR-S gained 9.29 m clear and 9.28 m in weather with zero unloaded front-axle ticks. These are simulation results. Check downhill braking, handbrake release, reverse, crest exits and the runoff crossing on controller and phone before handling signoff.

See [weather and road water](WEATHER.md) for the Harbor Loop crossing. Water modifies each exposed contact before the traction and braking solvers run. Water spray can appear without a skid.

## Powered axle comparison (0.1.5)

The [shared axle solver](https://github.com/Avensky/avenlab-physics/pull/7) uses mean excess wheel speed to reduce drive as the axle spins. An open differential requests equal drive on both sides. Limited slip shifts unused drive toward the wheel with spare capacity after lateral load and TCS. The friction ellipse still limits the final impulse. Ordinary rolling speed differences do not bind the axle.

The FR-S/BRZ uses 28 Nm preload and 18% power locking, the Camaro 40 Nm and 22%, and the Supra 34 Nm and 20%. These are game settings. Other road configurations use open differentials on pavement. The tracked drive path is unchanged. Player tuning, coast lock and airborne torque transfer remain future work.

To reproduce, run `cargo test --locked --manifest-path avenlab-server/Cargo.toml -- frs_differential powered_corner_exit straight_launch frs_steers_up --nocapture`. The Harbor Loop FR-S starts with one side on sand, settles for two seconds, then applies 65% throttle for one second. Compare forward speed, peak excess tread speed and side displacement.

| TCS | Open speed | Limited-slip speed | Open / limited peak excess speed | Open / limited sideways travel |
| --- | ---: | ---: | ---: | ---: |
| Off | 2.37 m/s | 3.08 m/s | 6.97 / 1.65 m/s | 1.7 / 5.0 cm |
| On | 2.62 m/s | 2.81 m/s | 0 / 0 m/s | 3.8 / 4.7 cm |

The separate bend test starts at 18 m/s with 23% steer and full throttle. After two seconds the FR-S reached 21.02 m/s open and 21.59 m/s limited with TCS off. With TCS on it reached 20.01 and 19.80 m/s respectively. Check pull toward the shoulder, turn-in and throttle release on phone and controller. The measured split-surface gain does not predict a lap-time improvement.

Dry burnout smoke uses the existing tire spray buffer. Require a grounded, server-confirmed skid and more than 5 m/s of tread overspeed beyond chassis speed for another 180 ms. Wet contacts use spray. Loss of evidence, room changes and replay seeks break the sequence. This is a visual estimate using existing wheel telemetry. Dry loose surfaces do not yet supply separate dust or dirt particle tags.


## Automatic four-wheel drive (0.1.6)

The Fortuner, Land Cruiser and Sierra retain rear drive with an open differential while cruising on flat firm ground. When any loaded tire supports at least 100 N on authored sand, mud, grass or dirt, the server engages both axles. The existing tire response still applies separately at each contact. Removing the last loaded loose contact restores rear drive unless Sierra launch or hill assistance is active. Rain, wet pavement and tire fitment alone cannot engage the transfer case.

The [center differential](https://github.com/Avensky/avenlab-physics/pull/8) starts at 50/50. It redistributes drive when both wheels on one axle are saturated and both opposite wheels have grip. Each axle then applies limited slip. The transfer case uses an efficiency of 0.87 under drive to account for additional losses. These are gameplay settings. Engine ratings and maximum speed are unchanged.

| Vehicle | Axle preload | Power locking | Maximum share to either axle |
| --- | ---: | ---: | ---: |
| Fortuner | 65 Nm | 32% | 70% |
| Land Cruiser | 90 Nm | 40% | 75% |
| Sierra | 100 Nm | 42% | 75% |

Run `cargo test --locked --manifest-path avenlab-server/Cargo.toml -- trail_drive tire_fitment harbor_trail --nocapture`. Compare three seconds of full throttle with the same vehicle, tires and engine using rear drive. The Harbor test starts the Sierra straddling the sand boundary and drives across the mud seam. Check for steering or throttle jolts on repeated edge crossings with a controller and phone. Auto engages immediately. The driver can override it as described below.

These flat launch measurements predate the Sierra suspension update.

| Three-second distance | Firm, both | Sand, rear → auto | Mud, rear → auto | Grass, rear → auto | Dirt, rear → auto |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fortuner | 19.01 m | 12.83 → 17.95 m | 10.51 → 17.92 m | 12.18 → 17.92 m | 14.72 → 18.70 m |
| Land Cruiser | 19.85 m | 13.63 → 16.86 m | 11.16 → 17.18 m | 12.94 → 16.83 m | 15.58 → 17.60 m |
| Sierra | 19.29 m | 13.28 → 17.15 m | 10.95 → 17.39 m | 12.64 → 17.12 m | 15.13 → 17.92 m |

## Race surfaces and suspension

Grass and packed dirt reduce drive and lateral grip per loaded wheel. Rolling resistance opposes motion, fades at rest and costs more on grass. Rain further reduces grip. The three-second FR-S launch covered 18.88 m on firm ground, 11.52 m on dirt and 8.12 m on grass. These are flat simulation runs, not lap times.

Generate Alpine Circuit or Mountain Pass to get dirt in the desert biome and grass elsewhere. Lake Aster and River Valley have grassy hillsides. World Builder also offers Grass verge and Packed dirt under Terrain. Match the top to road height and place it beside the running surface. Terrain cuts and district joins preserve the optional grid surface. Older untagged grids remain firm until regenerated or edited. Paint colors have no effect on grip. Tunnel lining, road decks and storm route selection keep their original behavior.

The FR-S keeps 65 mm of static sag, 120 mm travel and 1.05 damping ratio. All three trail setups target 110 mm sag and 0.90 damping. The Fortuner and Land Cruiser have 165 mm travel. The Sierra has 205 mm with a 40 mm shorter rest length to preserve nominal ride height. The collision boxes move up by 65 mm on the Fortuner, 110 mm on the Land Cruiser and 105 mm on the Sierra. These clearance offsets leave the handling center of mass height unchanged. Nominal clearance refers to the collision box at rest. Check loaded clearance on crests and low garage entries in a live vehicle.

### Garage contract

The initial WebSocket welcome includes `garage_specs` from resolved road configurations. Room welcomes keep this catalog. Vehicle Studio displays the drive layout, axle estimate, differential, tires, sag, damping and clearance, and applies the shared mod catalog to base grip and damping. Dashed front drive indicates automatic engagement. Base grip is the tire coefficient before load, surface, water and steering effects. Missing road specs hide grip and show an unknown drive layout. Do not add a second drivetrain table. Transmission choices remain garage preview controls.

Run `cargo test --locked --manifest-path avenlab-server/Cargo.toml -- garage_matches trail_drive terrain_grid_matches loose_surface:: harbor_trail --nocapture` and, in frontend, `node --test tests/hero-hold-ui.test.mjs tests/alpine-circuit.test.mjs tests/terrain-cuts.test.mjs`. Follow up with mixed-surface braking, phone readability and controller laps. The garage adjustments below use the same wheel model. Individual suspension geometries remain future work.

## Hills and garage suspension

The server already applies gravity to the chassis. Keep forces tangent to the actual road and avoid extra uphill throttle cuts. The FR-S starts at 12 m/s on a planar ramp. At 45% throttle after two seconds, road-direction speeds were 18.829 m/s downhill at 10%, 17.248 m/s on level pavement, 15.963 m/s uphill at 10% and 14.756 m/s uphill at 20%. All four wheels remained grounded. Grade is rise divided by horizontal run. The separate installed Harbor bend checks steering and front contact in clear and storm conditions.

Under Garage → Upgrades → Chassis, choose Stock, Circuit or Rally, then adjust height in 10 mm steps and spring rate, compression, rebound and axle anti-roll stiffness in 10% steps. Each setting has two steps either side of stock. The device keeps one setup per vehicle. Stock clears it. These settings apply on a fresh practice or free-drive spawn. Existing cars keep their settings across reconnects. Matchmaking and editor sessions retain their own rules. The existing mod stage export is separate from this device setup.

The server applies the bounded offsets to its configured default. Spring rate changes use inverse sag and compensate the rest length to keep ride height independent. Height changes move the chassis and its mass center together. Downward strut travel uses compression damping and upward body motion uses rebound. The shared suspension solver supplies the signed road-normal velocity and bump stop. The garage displays nominal clearance and sag relative to factory values. Damping ratio is the base value before the two directional adjustments. Validate crests, repeated curbs, low garage ceilings and controller input on a device before widening the tuning range.

Run `cargo test --locked --manifest-path avenlab-server/Cargo.toml -- frs_grade_cost frs_steers_up garage_dampers garage_ride ride_adjustments --nocapture`. Run `node --test tests/hero-hold-ui.test.mjs tests/session-recovery.test.mjs` from frontend.

## Sierra pickup handling

The empty truck targets 54% front and 46% rear. The garage estimates this from the resolved center of mass and axle locations. The front and rear spring and damping coefficients scale with each axle's share so both ends settle evenly. The rear helper springs add quadratic support beyond 15% of the travel remaining after sag. Steering allows full lock through 4 m/s and tapers to 70% by 21 m/s. These are gameplay settings.

On firm climbs, three or more loaded contacts and a mean forward slope component of 0.08 (about 8% uphill) engage both axles. Engagement holds down to 0.05 to avoid toggling on uneven roads. With three loaded tires, a forward launch at 80% throttle or more below 8 m/s also engages both axles. Launch assistance releases below 60% throttle, at 10 m/s, or under braking. Loose surfaces still engage independently. The existing transfer loss applies and engine output and tire grip settings are unchanged.

Run `cargo test --locked --manifest-path avenlab-server/Cargo.toml -- pickup_ trail_drive garage_matches harbor_trail --nocapture`. The controlled course uses a 60 mm one-sided bump at 8 m/s and a 12% uphill launch followed by steering. Compare the Land Cruiser and FR-S and verify recovery on all four tires. The bed test uses the same 600 kg pallet as the Sierra delivery. Validate curb strikes, ramp transitions, countersteering and parking on a phone and controller.

### Inez delivery and diagonal obstacles

Take Uri’s Sierra loan in Harbor Gate. Collect the quay shipment on foot and check for 600 kg in the delivery objective. The parts pallet is a fixed gameplay load, not a real truck rating. The server applies it only after the pickup transaction commits, using the saved career, loan, world and route revision. Spawn restores the load. Switching away leaves other cars at their own mass. Returning to the pickup restores one load. Delivery removes it after successful handoff. The original save format and reward stay unchanged.

At a crawl, the Sierra's two rear wheels tilt together along the line between the two hubs. When a diagonal rut tilts the front and rear axles in opposite directions, the rear spring model moves support toward the lightly loaded tire. The model treats the spring seats as 70% of the distance from axle center to wheel. The effect increases through 60 mm of opposing wheel travel. Rear anti-roll transfer falls by up to 80% and returns to normal by 9 m/s. The axle keeps its total support, and an airborne tire gains no grip. This is a linked suspension approximation. The axle has no separate rigid body or unsprung inertia.

On fixed terrain, a rounded tread probe lets the tire roll over a small ledge before the wheel center crosses it. The probe uses the full wheel radius through 4 m/s and tapers to the ordinary center ray by 8 m/s. The suspension force, tire grip and wheel pose use the same surface measurement. A Sierra lift in **Garage → Upgrades → Chassis** adds 10 mm of compression travel per positive height step, up to 20 mm. Each step also raises the truck and its center of mass by the same amount.

Run `cargo test --locked --manifest-path avenlab-server/Cargo.toml -- pickup_test ride_adjustments server::tests::quests --nocapture` and `node --test tests/harbor-quest.test.mjs` from frontend for the objective. The pickup fixtures measure both approach directions on a 65 mm step, wheel load on a diagonal sand and mud seam, and tire contact on a 12° cross-slope empty and with a 600 kg pallet. Follow up on a physical phone and controller.

### Transfer case and axle locks

Open Cockpit → Drive in the Sierra, Land Cruiser or Fortuner. Auto retains the terrain logic above. 2H keeps only the rear wheels driven. 4H keeps both axles engaged on every surface. 4L adds the existing 1.8× reduction for crawling, including lower powered speed and stronger engine braking. The garage low-range build starts in 4L. A new vehicle starts from its own build and unlocked axles.

Lift off and slow below 28 km/h to switch high ranges. Stop to enter or exit 4L or to change a locker. Choose Off for normal differential behavior, Rear for one unloaded rear wheel, or Both for diagonal ruts. Selecting 2H or Auto clears locks. The server validates the current vehicle, speed and throttle and confirms the combination. There is no change to saved profiles or continuous input packets.

The locker approximation redistributes unused drive to the opposite tire on the same axle, including with one wheel airborne. It retains the existing grip ellipse, transfer loss, braking and traction control. Opposing forces resist unequal rolling speeds in turns. This models tire scrub and torque redistribution without a rigid mechanical shaft constraint. Use unlocked axles on tight paved corners.

Run `cargo test --locked --manifest-path avenlab-server/Cargo.toml -- selectable_trail_drive transfer_case_is_bound --nocapture` and the frontend cockpit controls test. Compare three-second mud launches and the diagonal traction fixture with TCS on and off. Check transitions and turning effort on a phone and controller.

### Driveline windup on pavement

In manual 4H and 4L the front tires follow a longer path through a bend than the rear tires. With all four tires gripping firm ground, the simulation accumulates that difference as signed rolling distance. Opposing forces at the tire contacts make the truck run wider. This works with the axle locks off as well as with Rear or Both selected. Auto and 2H retain their existing steering and drive behavior.

**4WD binding** appears in the driving notices when the stored difference reaches about 10 cm. Ease off, stop and select **Cockpit → Drive → Auto** for pavement. The warning clears below about 3.5 cm. The server leaves range and locker choices with the driver. A successful shift, relocation or chassis change clears the stored tension.

This is a bounded tire scrub model. It uses each wheel's remaining grip after cornering, acceleration and locker forces. The smallest remaining allowance limits all four reactions. Tension bleeds away as the tires roll straight and relaxes faster when one tire reaches grass, dirt, sand or mud, loses support or slips. Braking suspends the reaction. Reversing a bend first unwinds the old load without releasing a burst of speed. The model has no shaft damage, repair cost or controller force feedback.

The local 60 Hz driving test starts at 3.5 m/s, uses the same full steering input both ways and regulates speed with the throttle. It divides distance by heading change over two seconds after turn-in. Results below are radii in metres. Smaller values indicate tighter turns.

| Truck | Auto | 2H | 4H | 4L |
| --- | ---: | ---: | ---: | ---: |
| Sierra | 5.47 | 5.47 | 5.83 | 5.82 |
| Fortuner | 4.58 | 4.58 | 4.87 | 4.86 |
| Land Cruiser | 4.67 | 4.67 | 4.96 | 4.96 |

On a continuous 4H turn through a five-metre dirt strip, the Sierra gave a warning on the first paved section, cleared it on dirt and warned again on the far pavement. This fixture uses authored surface tags on a test course. Live controller and phone drives on Harbor Loop remain open.

With the same 0.82 steering command, the Sierra crossed both surface boundaries in all four ranges. The normalized binding level stayed at zero in 2H and Auto. In 4H and 4L it reached 1.00 on the first paved section, fell to zero on dirt and crossed the warning threshold again on the second paved section.

The Chromium audit replays those 4H warning transitions from the Rust motion capture through the game's driver notices. It exercises simultaneous steering and pedal touch at 390 × 844 and 844 × 390, and an emulated standard gamepad at 1280 × 720. Releasing either input method returns all four packed driving inputs to zero. The cockpit check also selects Park and latches the separate parking cable. A native select in the cockpit previously took the D-pad away from the panel. The regression traverses the interface-theme selector on its way to Park. A second capture takes its brake warning, position and speed from the mountain run during turn-in, at the parked stop and after cooling. The same browser controls exercise notice dismissal, persistent CAR status and rearming. With frontend dependencies, Playwright and Chromium installed, run these commands from the repository root.

```sh
cargo test --locked --release --manifest-path avenlab-server/Cargo.toml windup_motion_capture -- --ignored --nocapture > /tmp/sierra-windup.log
cargo test --locked --release --manifest-path avenlab-server/Cargo.toml loaded_mountain_drive_and_second_gear -- --ignored --nocapture > /tmp/sierra-mountain.log
node frontend/scripts/audit-towing-controls.mjs /tmp/sierra-windup.log /tmp/sierra-mountain.log
```

```sh
cargo test --locked --manifest-path avenlab-server/Cargo.toml -- windup selectable_trail_drive transfer_case_is_bound harbor_trail_reads_split --nocapture
cargo test --locked --manifest-path avenlab-server/Cargo.toml -- windup_motion_capture --ignored --nocapture
cd frontend
node --test --test-concurrency=1 tests/{notice-queue,cockpit-controls,combat-notices,compact-snapshot,cockpit-instruments}.test.mjs
```

### Sand, mud and recovery

In free roam open Cockpit → Drive → Tires & roadside assistance. Drive onto the loose strips north of South Avenue in Harbor Loop (x −334 to −154, z around −249). Compare a light throttle with wheelspin. Stop and release the throttle to switch between the 35 PSI road preset and the 20 PSI trail preset. These are simulated gameplay values. Low pressure reduces digging and resistance on partly churned ground and increases paved rolling resistance. At full depth both setups bog down.

The server records up to 4,096 half-meter cells per room keyed by position, elevation and surface. Wheel load, travel and powered slip cut the tracks. Full depth fades over four simulation minutes. The tire sinks up to 50 mm by reducing spring support. The visible marks are instanced surface shading. Terrain meshes and permanent map data stay unchanged. Nearby drivers get up to 96 marks twice per second. Congested connections can skip an update.

### Roadside rescue

In free roam, stop in a rut, near an active storm cleanup site or with less than 45% chassis health. Open Cockpit → Drive → Tires & roadside assistance.

- **Call tow** opens a request to other drivers. A passing patrol can answer after six seconds. **Yell for tow** immediately reserves a free patrol with a clear line 7–42 m away. This is a button action.
- **Assist driver** connects a stopped 4WD-capable vehicle 8–30 m from an open request. The helper should hold the brakes. Either driver can disconnect. If a helper releases the line the original request stays open.
- During the four-second hookup stay stopped. Release the brakes when the pull begins. A tension-only motor targets 2.25 m/s and caps force at 24 kN. Player rigs receive the opposite impulse. A blocked cable releases. If help fails, the existing checked-spawn service retries occupied destinations at two-second intervals. It preserves fuel, damage and bed cargo. A forced relocation returns a coupled recovery flatbed.
- An eligible rescue awards 50 AVB after the target has moved at least 2.5 m toward the anchor, cleared the rut for 0.6 s and received sustained pull. Both registered or staging-authenticated drivers must remain in the same free-roam world through settlement. Storm proximity alone earns nothing. Each helper account earns for up to five distinct rescued profiles per UTC day. Changing characters does not reset receipts.

Five independent, non-colliding patrols cover Harbor Loop’s north and south shores, the workshop approach and the West Headland tunnel. Trucks pause near wrecks and tornado roadworks. Crews deploy cones, amber lights and a directional board. These are visual diversions for drivers. No AI traffic routing or physical roadblocks are added by the patrols. The existing tornado closure retains its collider. Player-to-player rescues also work off the patrol routes.

Run `cargo test --locked --manifest-path avenlab-server/Cargo.toml -- rescue soft_ground --nocapture`. Under frontend, run `node --test tests/soft-ground.test.mjs tests/recovery-fleet.test.mjs tests/cockpit-controls.test.mjs`. Validate the approach, hookup and cancellation on two devices. Future work includes route dispatch through intersections and spoken calls.

### Articulated recovery flatbed

[Harbor Dispatch](HARBOR_DISPATCH.md) now offers two bed loads and a separate tandem-axle tow. A Rapier spherical joint connects the Sierra to the trailer. The deck and covered contract car share one rigid body with a combined mass of 1,770 kg. Their mass distribution loads the hitch. Four wheel contacts apply spring, damping, lateral grip, rolling resistance and brake forces. The coupler damps relative yaw at speed. Ordinary truck controls operate the rig.

Snapshots carry three relative angles for each hitched truck. The compact format keeps its existing tuple length and sends only visible row indices. The browser interpolates the hitch on the truck timeline and batches the deck, tires and receiver. Trailer tire spin follows distance. Visual trailer hubs currently stay at nominal ride height. The trailer reads loose-surface grip but does not cut additional ruts.

### Active sway braking on the recovery flatbed

The server samples the forward and sideways velocity of the loaded trailer tires relative to the road. When sideways slip and relative yaw indicate that the tail is swinging, it applies the electric brakes on the side of the deck that opposes the swing. It accounts for the hitch angle expected in the current turn and releases as the deck settles. The assist requires at least two loaded tires and contact on the side that must brake to oppose the swing. It ramps in between 9 and 12 m/s of forward travel. Driver braking, tire grip and brake fade limit the correction. Only service-brake work at tire contacts heats the trailer brakes. CAR shows **Trailer sway control · Braking** when the assist adds braking beyond the driver's command.

The [paired server replay](../avenlab-server/src/sway_tests.rs) coasts a coupled Sierra on level, dry pavement at an initial 19 m/s (68 km/h) and applies a 3,500 N·s sideways impulse at the tail. It repeats the same hit from the left and right with passive hitch damping alone and with the electric assist enabled. Rounded results for both hit directions agree.

| Load | First swing, passive → assisted | Swing back past center, passive → assisted | Sierra speed after 2.5 s, passive → assisted |
| --- | ---: | ---: | ---: |
| Covered contract car | 10.23° → 9.88° | 2.22° → 1.43° | 18.15 → 17.10 m/s |
| Player-owned FR-S on the deck | 9.77° → 9.35° | 2.15° → 1.32° | 18.07 → 17.07 m/s |

The assist reduced the rebound by 36% with the contract car and 39% with the player’s FR-S. At 15 m/s, a separate 2,450 N·s hit on the contract rig produced a rebound of 0.69° with passive damping and 0.44° with the assist. The deck brakes warmed from 25°C to about 35°C. The same server checks include an ordinary forward bend, reverse docking, airborne release and driver brake override. The physical-device check remains open.

### Sierra bank and crest measurements

Use the extended fixtures to reproduce the branch measurements based on `8f2a848`.

```sh
cargo test --locked --manifest-path avenlab-server/Cargo.toml -- pickup_free_bank_sweep pickup_crest_recovery --ignored --nocapture --test-threads=1
```

The bank test places a settled rig on paved slopes and holds the brakes for up to 2.5 seconds, allowing free lateral movement. It tracks the Sierra's four tires. A wheel counts as unloaded below 100 N or without contact. The run ends at 90° of body tilt relative to the pavement. The brake hold suppresses very slow horizontal drift. These are in-game measurements for this fixture, with slopes sampled at intervals.

| Setup | Cross-slope | Lateral travel | Ticks with an unloaded wheel | Peak tilt relative to pavement |
| --- | ---: | ---: | ---: | ---: |
| Empty | 40° | 0.22 m | 0 | 0.40° |
| 600 kg pallet | 40° | 0.22 m | 0 | 0.55° |
| 600 kg pallet and 20 mm lift | 40° | 0.22 m | 0 | 0.58° |
| Hitched flatbed | 32° | 0.16 m | 0 | 0.22° |
| Hitched flatbed | 34° | 0.36 m | 14 | 3.76° |
| Hitched flatbed | 40° | 3.01 m | 76 | 73.33° |
| Hitched flatbed | 42° | 3.73 m | 82 | 88.88° |
| Hitched flatbed | 44° | 3.96 m | 82 | 91.23° |

The crest test joins an 8% climb directly to an 8% descent. It sets speed once, 10 m before the summit. At 11 m/s the empty and pallet setups both kept at least one tire loaded. At 18 m/s all four unloaded for 19 ticks empty and 18 ticks with the pallet at 60 Hz. Both completed 18 consecutive ticks of four-wheel support with pitch rate below 0.1 rad/s within 18 m past the crest.

### Sierra and flatbed brake fade

The server tracks one effective service-brake temperature on the Sierra and one on the loaded flatbed. In the ordinary brake-only case, the truck uses the longitudinal impulse from the loaded contact patches. Where driveline torque and braking share a contact, the truck estimates the service-brake share within the remaining grip and actuator limits. The flatbed uses its own applied brake impulse. Both convert work into heat and cool toward 25 °C, with greater cooling in motion. These are game calibration values.

Either set reaching 200 °C triggers the driver's warning. Fade starts at 225 °C. At 465 °C the affected set provides 45% of its cold service-brake authority. Each set that triggers the warning clears it below 165 °C. CAR shows the warning while either set remains flagged. A short reconnect and ordinary relocation retain the Sierra's heat. Unhitching removes the flatbed's contribution. A rebuilt truck after a wreck starts cold.

The long-descent fixture hitches the 1,770 kg flatbed and sets the rig moving at 18 m/s on a straight 16% grade. A driver applies and releases the service pedal to control speed. After the descent, the fixture copies the measured brake states into identical, settled rigs so the level-road stops share the same starting speed, weather time, tire state and hitch alignment.

In sixth gear the rig traveled 2,700.3 m and lost 426.6 m of elevation. Truck and trailer maintained wheel contact over all 9,006 ticks. Brake temperature reached 395.3 °C at the truck and 440.8 °C at the flatbed. In second gear the same rig descended more slowly, covering 2,700.1 m in 176.6 seconds. Engine braking kept the rig below the replay driver's brake-application threshold, so both sets finished at 25 °C.

| Starting brake state | Distance to slow the truck and trailer from 18 m/s to below 0.3 m/s on level ground |
| --- | ---: |
| Cold | 29.56 m |
| After the sixth-gear descent | 51.20 m |
| After parking until both warnings cleared | 29.56 m |

Parking the hot rig for 337.6 simulated seconds cleared the last warning. The hot stop used 21.64 m more road than the cold stop.

A separate braking turn placed the 760 kg cable load 0.55 m off center and 1.25 m above the chassis origin. The driver applied 28% steering for one second from 18 m/s. With ABS off, the truck traveled 45.36 m, rolled up to 13.79° and lost at least one wheel contact for 48 cumulative ticks. With ABS on, those values were 45.54 m, 13.86° and 49 ticks. Both stopped upright and settled on four loaded tires. This fixture measures chassis stability under braking. Active yaw intervention remains a separate milestone.

Reproduce the extended replay with the command below. The normal server suite also tests service and cable input, independent fade, respawn behavior and the two snapshot formats.

```sh
cargo test --locked --manifest-path avenlab-server/Cargo.toml flatbed_descends_and_recovers_service_braking -- --ignored --nocapture
```

### Moving Sierra on banks and oblique crests

The server placed a settled Sierra and its 1,770 kg recovery flatbed on the entry pavement, gave both the same forward speed once, and released the service and parking brakes. Both bodies then moved freely. The lifted runs used the garage's +20 mm setting.

At 11 m/s on a 12° paved cross-slope in either direction, the coupled rig traveled 26.85 m forward and slid 0.13 m downhill in 2.5 s at both ride heights. All eight tires carried load. Even the lightest truck tire carried 4.83 kN stock and 4.76 kN lifted. At 20° both traveled 26.75 m and slid 0.17 m. The lightest truck tire carried 3.53 kN stock and 3.43 kN lifted.

| Bank at 11 m/s | Stock tow, downhill slide | Lifted tow, downhill slide | Outcome within 2.5 s |
| --- | ---: | ---: | --- |
| 32° | 0.66 m | 0.67 m | The flatbed shell touched the pavement in both runs. Both stayed upright. |
| 34° | 1.20 m | 1.29 m | Each deck shell touched for 42 of 150 ticks. Peak body lean relative to the road was 59.5° stock and 60.8° lifted. |
| 40° | 2.27 m | 2.18 m | Both decks rolled past 90° before their trucks. Distances end at rollover. |
| 44° | 3.58 m | 3.26 m | Both decks rolled first. |

The unhitched empty, 600 kg pallet and lifted-pallet Sierras all stayed upright at 40° and 44°. At 44°, the empty truck slid 3.62 m with four tires supporting throughout. The stock and lifted pallet trucks slid 3.95 m and 4.02 m, with at least one truck tire unloaded for 127 and 136 of the 150 ticks, respectively. These bank angles and approach speeds describe the sampled pavement.

The crest joined an 8% climb to an 8% descent. Each setup approached from both 25° left and 25° right of the direction straight up the grade. The table rounds the paired runs. A truck tire counted as unloaded below 100 N or with no contact. A deck tire counted as unloaded when it supplied zero suspension force.

| Sierra | Entry speed | Ticks with any truck tire unloaded | Ticks with all truck tires unloaded | Ticks with any deck tire unloaded | Vertical hitch load on truck, min to max | Mean hitch load during recovery |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Stock | 11 m/s | 30 | 0 | 15 | −0.54 to +3.02 kN | +2.25 kN |
| Lifted | 11 m/s | 30 | 0 | 15 | −0.52 to +3.03 kN | +2.27 kN |
| Stock | 18 m/s | 40 | 15 | 30 | −1.92 to +4.48 kN | +2.27 kN |
| Lifted | 18 m/s | 40 | 15 | 30 | −1.90 to +4.26 kN | +2.30 kN |

Positive hitch force pushes down on the truck. The fixture derives the force from the change in the flatbed's vertical momentum over each 60 Hz tick, subtracting gravity and the four tire impulses across both 120 Hz suspension substeps. A shell contact invalidates this calculation, so the steep-bank runs report contact and rollover separately. On level pavement the force was +2.155 kN stock and +2.174 kN lifted. The test independently checks it against the increase in total truck tire support after coupling.

Recovery required 18 consecutive ticks with all eight tires supporting and both angular speeds below 0.18 rad/s. At 11 m/s the deck completed that hold 6.63 m beyond the summit. At 18 m/s both trucks lost all four supporting tires for 0.25 s and their decks completed the hold 12.72–12.73 m beyond the summit.

```sh
cargo test --locked --manifest-path avenlab-server/Cargo.toml rough_tow_tests -- --include-ignored --nocapture --test-threads=1
```

### Loaded downhill turns

The server replay compares cold and severely faded brakes on the same 45 m radius bend, in both directions, with the loaded flatbed on a 16% downhill grade. At a 10 m/s approach, all truck tires remained loaded and all trailer tires retained contact. The largest centerline error was 0.44 m. After the driver applied full service braking, the coupled rig stopped in 12.79 m cold and 35.32 m hot. The hot rig was also moving faster when full braking began (11.58 versus 10.48 m/s). These results include the effect of the approach as well as brake fade.

At an 18 m/s approach the cold rig stopped in 24.84 m. The severely faded rig took about 66–69 m and left the intended curve by about 36–38 m across the runs. Both directions briefly unloaded all four truck tires. A second replay keeps one rig coupled through a 2.7 km descent, braking on the straight, a gentler 80 m radius bend and a parked stop. In automatic Drive the pickup finished the straight in fifth gear at 18.21 m/s with truck and trailer brakes at 379°C and 425°C. The driver needed 72.18 m of straight-line braking to enter the bend at 8.98 m/s. The rig turned about 37°, stopped within 0.42 m of the reference path and kept the hitch within 7.2°. In manual second the rig approached more slowly at 15.17 m/s. Both brake sets were at 25°C. It slowed to 8.95 m/s in 19.25 m on the straight, then stopped in 11.30 m after full pedal in the bend, compared with 32.41 m in Drive. At the stop the automatic run sends a Park selector command, releases the separate cable and service pedal, and tracks each body's largest displacement until the hot-brake warning clears. An earlier run rolled 74.25 m during 334.4 s of cooling. Park now holds locked tire contacts relative to the road, within the available grip. Selecting Neutral releases that hold when the separate cable is off. During about 337 s of cooling, the cab moved at most 2.7 cm and the deck 1.7 cm. A separate road platform moved 3.49 m sideways while the parked rig shifted 3.8 cm relative to its surface. On the first frame with the warning clear, the truck brakes were at 150.6°C and the flatbed brakes at 165.0°C rounded. The acceptance limit is 1 m for each body over the entire parked interval. The test also replays the hot bend, parked warning and cooled state through the browser controls. The [towing replays](../.github/workflows/towing-replay.yml) print the approach speeds, temperatures, path error, stopping distance and cooling time for each revision.

### Next truck milestones

1. Play the Harbor delivery on two physical devices. Have the observing driver watch the rig from within rendering range during the reconnect, docking maneuver and release. The automated delivery already checks the full route, replicated trailer pose and single 215 AVB payout.
2. Play the mixed-surface turns and the mountain descent on a phone and a physical controller. Review steering and pedal feel, touch reach while turning, and whether the notices are easy to read under braking. The browser audit covers input transmission and warning transitions with emulated devices.
3. Play the [player and municipal towing missions](HARBOR_DISPATCH.md#carry-another-drivers-car) on two devices. Check that the owner sees the correct car and driver, can decline or unload, and can find and reclaim a city-towed vehicle. Check the red curbs and fire hydrants along South and North Avenue, the warning while walking away, and the view of the actual car on the moving deck.
4. Check the recovery flatbed’s sway correction in a physical-device Harbor drive. Boat hauling remains the next separate trailer implementation.
