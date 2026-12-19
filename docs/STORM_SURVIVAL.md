# Storm survival and city recovery

**First playable target** — Two drivers in the same San Diego–Baja room get a hurricane warning near Barrio Logan. They see rain sweep across the road, feel opposing winds on either side of the eye and reach a marked refuge. When the storm passes, they see the same damage. One can tow a stranded coupe while the other recovers mail. A city crew finishes work even if both drivers leave.

**Try the [standalone driving prototype](prototypes/storm-survival.html).** Download the raw HTML and open it in a browser. Choose Tornado or Hurricane, select Drive and steer with arrows, WASD or a finger on the road. Cross the green beacon before the 36-second timer ends. Stop in the marked circles for each pickup and delivery, or end the shift. No server, account, private assets or game saves are required.

The prototype compresses time and exaggerates lift for readability. Its truck health, scoring and controls are local. The shared world retains its normal clock, handling and ownership rules. The plan below uses the single [San Diego–Baja world](world-builder/single-world-staging.md) and keeps existing road release holds.

## What is ready

| Area | Evidence in source | Still to prove |
| --- | --- | --- |
| Hurricane | The [moving cyclone](../frontend/src/world/weather.ts) already has two wet walls and a calm eye. | The shared warning and two-bay trial still need a staging drive, independent exit and mobile review. |
| Tornado | [Server lift](../avenlab-server/src/vehicle_forces.rs) depends on exposure, mass, vertical speed and distance from a validated path. | Approval on the installed region, a staged drive and physical street debris. |
| Logan Court damage | [Service strip replay](world-builder/logan-court-motion.gif) from the Barrio hurricane. Twelve replaceable props can fly, settle and be restored. | In-game camera review, streamed rendering and physical phone performance. |
| 3D presentation candidate | [The column](../frontend/src/world/LandTornado.tsx) uses one 36-instance batch for two rail sections, two mailboxes, two bins and 12 scraps. | Phone and cockpit review. These are visual pieces with no persistent identity, collision or damage. |
| Work zone | [Existing crews](ROAD_FEEDBACK_AND_STORM_RECOVERY.md#temporary-storm-closures) wait for traffic, clear, patch, inspect and reopen on a timer. | Persistent orders, crews that travel, detours, real repairs and player handoffs. |
| Side missions | The prototype includes a tow and a mail run. [Dispatch](HARBOR_DISPATCH.md) has separate Harbor jobs. | Regional admission, live destinations, shared claims, cargo custody, NPC fallback and server receipts. |

## Delivery order

Weather and road work can proceed in parallel. Ship the hurricane trial first. A missing tornado route must leave the hurricane and ordinary driving available. Each milestone closes on evidence from its stated environment.

| ID | Work | Depends on | Completion evidence |
| --- | --- | --- | --- |
| S0 | Reference game and 3D debris | Existing weather | Both prototype missions finish. Instanced shapes stay inside the route. Capture cockpit, curb and distant views. |
| S1 | Shared event state and regional anchors | Installed room and road revision | Two clients agree on episode, clock, route level and closures through late join and restart. |
| S2 | Survive the Hurricane | S1 | Both walls, eye, rain history, refuge and one result per entrant work on the Barrio approach. |
| S3 | Survive the Tornado | S1 and a validated route | Funnel, warning and counter-route agree. Light, heavy and covered vehicle replays pass. |
| S4 | Physical debris and damage | S1, S3 for the vortex | A real bin, mailbox and replaceable panel each leave one source and land once. No duplicate collision across streaming. |
| S5 | City crews and traffic | S4 and a verified bypass | Crews travel, clear, repair and reopen the right lane with no lane or collider disagreement. |
| S6 | Player recovery work | S5 and installed pickup and delivery sites | Tow and mail jobs can be completed, contested, declined and resumed without vehicle loss. |
| S7 | Paid municipal contracts | S6 and transaction tests | One eligible career gets each promised AvenBits payment exactly once across retries and failures. |
| S8 | Regional release | S2–S7 for the complete event | Staging, phone, multiplayer, load, reconnect and rollback checks below have receipts. |
| S9 | Broader disasters | Stable S8 | Add one district or hazard at a time with an independently tested recovery route. |

## S0 and S1 · Rehearse and establish authority

### S1 implementation in this branch

In San Diego–Baja free drive, look for **Barrio Logan hurricane** in the driving HUD near the approach. Open **Mission Log → Join hurricane event** before the first wall. Leaving the entry alone keeps the driver out of the trial. A registered driver can withdraw in the same menu. The bulletin remains visible to observers. When the installed map passes the S2 checks, the Mission Log also offers the MTS refuge trial. The trial has no payout, physical damage or lane closure.

- [Room admission](../avenlab-server/src/server/storms.rs) checks the designated regional world, admitted map hash and named fixed collider within 2 cm of the expected road level at `[87.8852, 2.9051, 134.74215]`. The road is a reference point near an active crossing. Keep it clear. If the check or the first save fails, the room keeps ordinary free drive.
- [Timing](../avenlab-server/src/weather/episode.rs) uses the same cyclone path and radii as physics. A 20-second warning precedes the first wall. The second wall gives way to receding wind, then an eight-second all-clear when local cyclone influence has ended. The HUD uses the buffered time within 320 m and 4 m of the reference elevation.
- The server saves a regional clock origin, unique epoch and the current registration set. While the room runs, physics and snapshots use fixed simulation steps. A reload reconstructs elapsed time from the saved origin and server time, including downtime. Clock drift or long pauses can move the phase forward on reload. Each full cycle gets its own ID. An older registration has no effect in a later cycle and is replaced on the next signup.
- Full and compact snapshots share episode metadata. Only a private server reply confirms the current career's enrollment. Match, garage and editor sessions cannot sign up. A changed world or map revision invalidates the bulletin.
- [Server replay](../avenlab-server/src/server/tests/storms.rs) and [browser decoder tests](../frontend/tests/weather-storm-episode.test.mjs) exercise separate drivers, failed saves, late entry, restart, lost baselines, expiry and stale revisions. Still required for acceptance are two signed-in clients on the installed staging layout, the actual navigation and collision revisions, and a restart check there. The later closure, shelter and recovery records below depend on their respective gameplay milestones.

### Acceptance checklist

- [ ] Compare the [prototype](prototypes/storm-survival.html) with the actual [3D debris](../frontend/src/world/tornadoDebris.ts). Keep recognizable silhouettes, a heavy low arc for metal, a lighter climb for litter and a clear road edge. Replace approximations with approved model instances where available. Keep purchased source assets private.
- [ ] Record the deployed commit, authenticated regional, main and current room IDs, selected map, effective saved document revision, lane graph and collision revision. Check the actual room against the [compiled source](../avenlab-server/src/assets/blocks/binational_practice_colliders.json). A code deployment alone cannot establish the saved layout.
- [ ] Define each server episode by world, effective map revision, hazard type, route and a durable occurrence ID. Persist start, phase, refuge, affected road levels, deadlines, claim holders, active cargo and pending repairs. A process restart must not reuse an old occurrence ID when the simulation clock starts again.
- [ ] Replicate phase and start time in full and compact snapshots. Use the existing buffered presentation clock for effects. Send a new baseline after reconnect, reject stale revisions and remove expired warnings. Players outside the district still see coherent closures when navigating toward it.
- [ ] Allow players to join or ignore the challenge in shared free drive. Everyone gets identical weather. Only enrolled careers can earn a result. Register until the first wall or touchdown. Later arrivals can observe and take open recovery work. Do not enroll garage, editor or competitive sessions.

**State transitions.** The server announces the event, activates the hazard, verifies the all-clear, dispatches recovery and finally reopens the area. A disconnected driver can rejoin the same episode before expiry. The clock continues. A driver who misses the refuge, becomes disabled or quits loses the attempt and retains vehicle ownership. Never make completion depend on collecting a dangerous object during the crossing.

## S2 · Survive the Hurricane

### Playing the trial

1. In free drive, press **L** or open **Phone → Mission Log** when the Barrio Logan warning appears. Choose **Join hurricane event** within 20 seconds. Registration closes when the first wall hits the crossing.
2. Choose **Track MTS park-and-ride** to set the GPS turn. The approach runs about 202 m along the road from the crossing. The turn is also accessible from the bridge side. Follow the amber arrows through the driveway to either mint ring. Leave the middle aisle, railway and road clear.
3. Come to a complete stop for **two continuous seconds** in one ring before the second wall reaches the crossing. At 25 mph the 234 m trip would take about 21 seconds before slowing for the turn. The arrival window is about 45 seconds from the warning. A driver who joins late has less time.
4. Remain parked until **All clear**. The park-and-ride is downstream. The crossing can be in the eye while the parking lot is still windy. See the confirmed outcome in Mission Log and radio history. This is a game objective on an open deck with no modeled roof.

### What is verified by the game

- [Admission](../avenlab-server/src/server/storms.rs) checks fixed support at the named road turn, both halves of the driveway, the middle aisle and the two stop areas. It also checks fixed obstructions above the deck. A changed or obstructed layout falls back to the S1 bulletin without an active survival trial.
- GPS targets `bin-barrio-approach-5` at `[249.44323, 4.83529, 245.50030]`. The final leg across `mts-drive` to `mts-parking` uses separate 3D markers. The two four-meter rings are at `[227.18012, 4.83574, 252.20350]` and `[247.31498, 4.83574, 268.65304]`. A personal destination only changes when the player selects the GPS action. Ending the event leaves a later personal route intact.
- [Server scoring](../avenlab-server/src/world_sessions/storm_trial.rs) requires an active upright road vehicle with at least four wheels, all grounded. The center must be in one bay and 0.05–1.8 m above the deck. Speeds above 0.5 m/s or rotation above 0.3 rad/s reset the hold. Moving bays, leaving the road vehicle or losing contact invalidates the continuous hold. After the second wall starts, an interrupted hold loses the attempt.
- A reconnect restores the enrollment. When the last driver disconnects, the server adds the idle interval to the storm clock on return and skips idle driving inputs. A disconnected or restarted session gets no parked time for the gap. The driver must secure a bay again before the deadline. Final results are private to the career and saved once for that occurrence. A failed write stays pending while the room retries, including when the last driver exits. No wallet or ownership change occurs.
- [Vehicle comparison](../avenlab-server/src/weather/hurricane_drive.rs) uses level tagged pavement at the crossing coordinates, with a separate roof for the covered run. The FR-S, Land Cruiser and Sierra with 600 kg cargo each start at 0, 25 and 45 mph in five conditions. After one second of coasting, record heading, lateral displacement, four wheel loads and distance under braking to 0.5 m/s. The comparison isolates wind and road effects. It does not include traffic or steering through the actual driveway.

### Controlled comparison

The [first server replay](https://github.com/Avensky/Avensky/actions/runs/49484052626/job/152334351983) ran all 45 combinations. At 45 mph, the first and second wall produced opposite lateral displacement during one second of coasting. Cover removed measurable drift at the reported precision. The braking column starts after that second of coasting and excludes reaction distance. These are game measurements on the controlled pad.

| Vehicle at 45 mph | First wall drift | Second wall drift | Dry braking | First wall braking |
| --- | ---: | ---: | ---: | ---: |
| FR-S | +3.28 cm | −3.28 cm | 101.7 ft | 104.9 ft |
| Land Cruiser | +3.91 cm | −3.92 cm | 115.2 ft | 115.9 ft |
| Sierra with 600 kg load | +4.04 cm | −4.05 cm | 139.2 ft | 139.3 ft |

All three vehicles stayed in place from rest. The directional change is measurable but small. Keep the road controller unchanged during the trial and judge rain, spray, palm motion and the steering response together in the cockpit before tuning wind force.

### Remaining release checks

The committed lot has one 6.6 m two-way driveway, approached from either road direction. **An independent second exit is still missing.** Keep this as a trial until a separate connection and the two-player detour are approved and driven on the saved layout. Check the actual HUD and radio with muted audio, reduced motion and a narrow phone. Drive the entrance in rain and at night. Verify real parked vehicles can pass each other and the turn stays clear. Repeat with a reconnect before the second wall and one disabled vehicle.

### Crossing reference

Use the existing [cycle profile](../avenlab-server/src/assets/weather-cycle.json). The times below are world-clock samples from the committed approach `bin-barrio-approach-0` at X 87.8852, Z 134.74215. They repeat every 20 minutes. They describe the local air field before shelter, terrain and vehicle response. They are not steering forces or a live staging measurement.

| World time | Expected field | Driver experience |
| --- | --- | --- |
| 10:41 | Full rain, about 45 mph wind toward positive Z | Spray crosses lane lines. Palms, surface streaks, tire mist and wind noise agree. |
| 10:56 | Dry eye, about 1.8 mph, road wetness around 0.595 | Ambient sound softens and a bright opening appears. Puddles and reduced grip remain. |
| 11:11 | Full rain, about 45 mph toward negative Z | Rain slant and steering correction reverse. The all-clear waits until the second wall passes. |

- [ ] Survey an accessible refuge with an approach and independent exit on the correct deck. Mark the turn in GPS and use the existing mission radio for the warning. Test daylight, night, reduced motion, mute, tunnel mouths, wipers and phone orientations.
- [ ] Start with a proposed 20-second warning and a two-second stationary check inside the refuge. Require a grounded, active vehicle, correct elevation and an unobstructed entrance. A player below a bridge must not score on the bridge. A traffic jam must leave an alternative approach.
- [ ] Score the first trial without currency. Compare FR-S, Land Cruiser and loaded Sierra runs at rest, 25 mph and 45 mph. Log heading, lateral displacement, tire loads and braking distance on dry pavement, in the first wall, in the eye and under cover.
- [ ] Preserve the world clock. Author a separate event cadence and district cooldown after playtesting. A repeating weather sample need not issue a new paid mission every cycle.

## S3 · Survive the Tornado

**University Avenue rehearsal** · In the regional editor open Connect → Storm Route → Preview University Avenue trial. Scrub the clock or reverse the arrow to review the route. The preview draws a [temporary sand strip and three graded shoulders](../avenlab-server/src/assets/university-tornado-trial.json) alongside the existing pavement. It does not change the draft, install a map or authorize a road release.

The server requires the same candidate on the effective regional layout, the normal tornado exclusion test, support under each bank and a clear road on `bin-mid-city-4` and `bin-mid-city-5`. A blocked gate disables the optional trial. Generic weather on an independently admitted strip has no exit objective. Barrio remains available independently.

| World clock | Driver objective |
| --- | --- |
| 16:22–16:34 | Join from a grounded road car near the center, with no trailer attached. Select an exit in Mission Log if GPS guidance is wanted. |
| Before 17:14 | Take the center seam onto University Avenue. Drive outward through either mint gate. The server checks wheel contact, level, upright attitude and outward speed of at least 1 m/s (2.2 mph). Continue along the road. |
| 17:14–17:22 | The funnel retracts. Re-entering the sweep cancels the pass. Dropping connection clears the transient pass. |
| 17:22–17:30 | The server confirms each result privately. No payments or vehicle transfers occur. |

The orange map band covers the 70 m sweep and 10 m wind radius. The light-car lift core is 3.4 m. A hitched truck receives ordinary horizontal wind without independent updraft. The [regional replay](../avenlab-server/src/weather/tornado_drive.rs) builds a copy in memory. It tests the center transition at 11 mph and the two paved exits at 25 mph using initial speeds with free wheel contact. It also challenges a narrow obstruction between the sand and the road. Run `cargo test tornado` in the server and `node --test tests/weather-storm-episode.test.mjs` in the frontend with the repository toolchains.

Still required for activation are road-owner review of the current saved layout, a staged two-client drive across the seam and both detours, and cockpit, phone and streaming review. No new district is needed.

- [ ] Confirm a route with the road owner after checking the saved regional layout. The source reviewed at `f786ff72879b2acc134aae3755ae703cfd0e4f34` contains no regional tornado route. The [current validator](../avenlab-server/src/weather/route.rs) requires a single non-repeating authored tile, flat permanent sand or mud at least 60 × 20 m, a 10 m margin and starts at least 30 m from the path. Preserve all current rejection tests.
- [ ] First prove a clear strip beside a paved escape route. Validate grade, shoulders, rail and trolley clearance, exits, stacked roads, world streaming and a detour in both directions. If the installed layout cannot pass admission, keep the route disabled. Never infer approval from the map name.
- [ ] Rehearse the existing schedule. The warning begins at 16:22, contact runs from 16:34 to 17:14 and the funnel retracts by 17:22. Match cloud lowering, debris, wind, dust turning into mist and sound at the same server position. A late driver sees the remaining warning time.
- [ ] Keep the existing 3.4 m lift core inside the 10 m wind radius. In the reference server replay the exposed FR-S must rise 0.45–3.5 m, the roofed FR-S under 0.1 m and the Land Cruiser under 0.25 m. All must regain four grounded wheels. Cover a parked car, a moving car, a tow load and a second road level. Track existing vehicles by their real IDs.
- [ ] For the urban version, separately validate designated detachable fixtures, a safe landing area and a bounded sweep. Today's empty-strip rule excludes street furniture. Extend admission narrowly, keeping non-replaceable structures, bridge supports, trolley tracks, active garages and spawn lanes protected.

## S4 and S5 · From impact to an open street

### Logan Court · S4 rehearsal

[Open the measured site plan](world-builder/logan-court.svg) · [Earlier architectural concept](world-builder/logan-court-concept.png)

The [generator](../scripts/barrio-logan.mjs) adds a 72 × 48 m residential parcel to the current San Diego–Baja template. In the regional editor, use **Central San Diego → Logan Court · shared foundation** in the San Diego place directory. The driveway now connects to the west half of the new Logan Heights collector. The six buildings moved inland together so that the new harbor fairway stays open. [The district guide](world-builder/central-san-diego.md) shows the inland site, alternate route and proposed households. Las Palmas and Jacaranda face four smaller homes across the shared lane. The buildings use catalog exteriors. Amenities are placed scenery. The image illustrates a possible finish. Ownership, furnished interiors, pool and gym activities and a personal garage remain separate work. Existing saved districts do not receive an automatic overwrite.

The [fixture manifest](../avenlab-server/src/assets/barrio-fixtures.json) names three of each eligible object. The server admits them only in the shared regional room with the correct pad, mounts and overhead clearance. In a full hurricane pass, inspect the first wall at 650 s and the second at 681 s. The first can lift bins and refuse. The second can rip out mailboxes and parking rails. Wind, stage, support and occupancy determine release. The street, retaining walls, apartment shells, player homes, transit lines and spawns remain protected.

![One bin and a bag take flight, then a mailbox and parking rail tumble in the second eyewall](world-builder/logan-court-motion.gif)

**Earlier waterfront replay.** This illustration follows one of the three service bays using positions and rotations from the [native hurricane test](https://github.com/Avensky/Avensky/actions/runs/49516284515/job/152443838099). The street and models are simplified. It samples at 15 Hz, shortens the pause between eyewalls and holds the final pose. The labels show the greatest rise of each center above its original mounted height. All twelve objects came to rest. The fastest recorded motion was 10.11 m/s (22.6 mph). To inspect the same four local tracks, run `CI=1 cargo test --locked --manifest-path avenlab-server/Cargo.toml court_damage_is_bounded` and look for `LOGAN_MOTION`. Each sample gives local X, Y and Z in millimetres followed by quaternion X, Y, Z and W scaled by 10,000.

### Inland hurricane replay

The [server](../avenlab-server/src/storm_debris.rs) disables each source, simulates one tumbling body and freezes it on supported ground. The first flight samples wind at the object's current position on every physics step. [Horizontal drag](../avenlab-server/src/weather/debris.rs) uses the air speed relative to the object, its mass and the area facing the wind as it turns. The service strip uses 9% of free-stream pressure and caps acceleration from wind at 4 m/s². Both are gameplay settings for these landing cells. The existing vertical launches, spin, 13 m/s speed limit and vehicle handling stay unchanged. Wind stops driving a piece when its lowest corner comes within 4 cm of the deck after launch.

In the local 60 Hz server replay, the first service bay gave the following results. Positive Z points across the strip in the first wall's direction. The second wall pushes the other way.

| Fixture | Mass | Z travel after 0.5 s | Peak rise above mount |
| --- | ---: | ---: | ---: |
| Bag | 2.4 kg | +44.2 cm | 3.91 m |
| Bin | 14 kg | +18.7 cm | 2.79 m |
| Mailbox | 18 kg | −9.5 cm | 2.12 m |
| Parking rail | 52 kg | −13.6 cm | 1.31 m |

All 12 pieces settled in their own cells within the eight seconds sampled after each release. Peak speed was 9.94 m/s (22.2 mph). The wider rail catches more wind than the mailbox. The earlier waterfront animation above predates this tuning.

Each mailbox keeps one cargo ID. The server saves debris separately from the map and careers. A restart during flight drops the original object under gravity from its checkpoint. A later hurricane suspends outstanding repairs from warning through all-clear, including the eye. The same piece remains in place. After the repair deadline, maintenance requires three continuous seconds of observed clearance. A clock gap, a person in the cell, an approaching vehicle or missing ground resets the timer.

Unloading Logan Court cancels maintenance immediately, even when the tile returns before the next physics tick. The server keeps the damage records and mail IDs while the tile is absent. Reloading disables each damaged mount before restoring one loose collider per piece. An airborne piece drops from its last position under gravity. Repairs need 180 fresh clear ticks at 60 Hz. The native tests exercise an immediate reload, 181 absent ticks and a reload in flight. Run `cargo test --locked --manifest-path avenlab-server/Cargo.toml court_tile_reload` to repeat them.

No travelling worker, payout, player claim or lane closure is active here. University Avenue keeps its separate empty-strip policy.

To reproduce the local checks, set `CI=1` for the server run to print the tracks and half-second displacements. The 19 server tests and 30 frontend tests passed against the draft based on `dffbd35`. The saved staging layout and physical devices still need a separate drive.

```sh
cargo test --locked --manifest-path avenlab-server/Cargo.toml --bin avenlab-server -- court weather::debris weather::tests server::tests::storms storm_works
node --test --test-concurrency=1 frontend/tests/weather-storm-episode.test.mjs frontend/tests/weather-cyclone.test.mjs frontend/tests/storm-works.test.mjs frontend/tests/weather-tornado.test.mjs frontend/tests/weather-road-water.test.mjs frontend/tests/weather-shelter.test.mjs
```

Rebuild with `node scripts/build-binational-practice.mjs`. The four runway slabs retain their original identities and collision. The shared regional draft keeps all 196 original runway details. The regional tests measure the Columbia Street opening and check the rest of the original district against its baseline. The 219 repeated visual ribs on river girders now render from their fitted plates. Run `node --test frontend/tests/binational-logan.test.mjs frontend/tests/weather-storm-episode.test.mjs frontend/tests/south-bay-corridors.test.mjs` and `cargo test --locked --manifest-path avenlab-server/Cargo.toml court` before review.


| Object | Server behavior to implement | Crew handoff |
| --- | --- | --- |
| Paper and small litter | Deterministic local particles with no collision or rewards | Fade with the gust. Never create thousands of work orders. |
| Trash bins and bags | Tip, roll and lift from a real placement. Cap speed and sleep on a supported surface. | Collect loose trash and return a bin to its source. |
| Mailboxes | Release the designated mailbox at its mount. Give its mailbag one cargo ID. | Replace the post and offer the bag for collection. |
| Guardrails | Detach eligible road panels through [rail damage](../avenlab-server/src/world/rails.rs). Preserve adjacent panels and other decks. | Reserve a lane, replace the panel after a clearance check and restore its collider. |
| Cars | Use server bodies for lift, rotation, landing and condition. Exclude secured cargo from independent lift. | Start with a municipal wreck. Preserve the identity, keys and location of every owned car. |

- [ ] Assign one authoritative state per affected object, from anchored through detached, airborne, resting, claimed and restored. Disable its original collider at detachment. Replicate consequential bodies nearby, keep lightweight records outside the active region and restore the same IDs on stream-in. Stop the decorative version wherever the real prop is active.
- [ ] Merge repeated damage by room, map revision, road level, lane and panel. Keep damage separate from the saved authored layout. A new map revision invalidates obsolete work sites and reconciles outstanding vehicle and cargo custody.
- [ ] Confirm a bypass before admitting a closure. Update the [live lane graph](../frontend/src/navigation/lanes/liveDrivingMap.ts), GPS, minimap, traffic AI, race eligibility and collision together. With no detour, defer the destructive event. Do not isolate homes, garages, spawns or a street beneath an overpass.
- [ ] Extend [storm works](../avenlab-server/src/storm_works.rs) from a scheduled site to a truck and two workers who travel from a depot, place cones, collect, repair and inspect. Retain the existing seven-second warning, 1.5-second approach sweep and three clear seconds. If blocked for a minute, defer the crew and retry the unresolved order without spawning around a car.
- [ ] Use the current 32-second clearance, 45-second patch and 13-second inspection phases as the first pacing trial. Let verified player work remove completed tasks. Recheck occupancy before restoration. Reopen only after the panel, collider, graph and crew agree. Test an obstructing truck, disconnected carrier, second storm, empty room and server restart.

## S6 and S7 · Side missions and rewards

[Server dispatch](../avenlab-server/src/server/dispatch.rs) and the [client dispatch store](../frontend/src/store/missions/dispatchStore.ts) currently require Harbor Loop and its tornado flag. Add an explicit regional storm-work capability bound to the installed revision. Preserve the existing Harbor and First Delivery rules. Put optional calls in **Mission Log → Dispatch** with a short dismissible radio update and one selected GPS target.

| Call | Who can help | Server completion and fallback |
| --- | --- | --- |
| Tow the stranded coupe | A driver with a compatible recovery vehicle and clear approach | Reserve one wreck and one open bay. Verify attachment, legal travel, unloading and custody transfer. A full yard offers a connected alternative or leaves the job pending. |
| Return the mail | A nearby driver or pedestrian with cargo capacity | Claim a single bag, collect it at the verified street level and hand it to the authorized postal worker. A second claimant gets a busy response. The crew retrieves abandoned cargo. |
| Supply the repair crew | A compatible truck after the first two calls are stable | Take panels or drainage pumps from a depot to a safe delivery bay outside the work volume. Confirm unloading before advancing the repair. |
| Recover a friend's car | A consented tow operator after owned-car recovery passes | Bind the owner's consent, vehicle ID and destination. Test both reconnects, consent cancellation before loading, a full yard and release to the same owner. |

- [ ] Survey **Downtown Port Recovery** in Barrio Logan first. The [seven regional yards](../frontend/src/worldBuilder/generation/regionalTowYards.json) are plans. Prove road access, gate, intake, turning radius, available bays and fallback before offering a tow. Replace the Harbor-specific [destination lookup](../frontend/src/navigation/dispatchDestination.ts) for these jobs. Route by reachable road distance.
- [ ] One atomic first-valid claim per job. Validate presence, eligibility, elevation and current revision on the server. Expire an unused reservation on a bounded timer. Persist loaded cargo before releasing a carrier. Reconnect to that custody record, never spawn another copy. AI takes over an unclaimed or released job. Declining work has no penalty.
- [ ] Reuse [career transaction patterns](../avenlab-server/src/server/quests.rs). Keep a unique completion key per occurrence, job and eligible career, with attempt IDs for retries. Commit completion, custody, payment and receipt together. Replay lost acknowledgements without a second grant. A write failure rolls everything back. Keep existing balances, First Delivery's 500 AVB and competitive Credits separate.
- [ ] Tune proposed AvenBits rewards against time, distance, equipment and existing dispatch work. Set values only after playtests. Do not reward self-created damage, repeated passes or spectator presence. No storm permanently deletes or transfers a player's car.

## S8 · Release checks and rollback

1. **Reproduce.** Record the branch and release commit, world IDs, map and graph revisions, occurrence, vehicle, inputs and device. Run two drivers near each other and then in different streaming sectors. Let one join in the eye or mid-repair.
2. **Challenge the shared state.** Race for one mailbag, drop the connection after hitching, retry a paid handoff, force a failed save, restart during a closure and replace the map revision. Require zero duplicate payouts, duplicate objects, lost cars, blocked reopenings or wrong-deck completions.
3. **Measure.** Replay the same route without the event and with it. Compare median and p95 frame and server tick time, draw calls, memory, active bodies and snapshot bytes. Proposed first limits are one debris draw, 36 visual instances within 180 m, at most 12 additional active physical props per site and no more than 10% p95 frame-time regression. Tune with physical phone and desktop results. Never drop an authoritative collision to meet a visual budget.
4. **Stage.** Independently control the warnings, route activation, physical props, closures, job offers and payments. Start with a single district and no payouts. Enter through the garage, drive to the site, complete both jobs, park, quit and reconnect. Check portrait and landscape, keyboard, controller, touch, mute and reduced motion. Require a staging receipt and an actual shared drive before broadening access.
5. **Recover.** Stop new episodes and claims. Restore or safely transfer active cargo, finish committed receipts, let crews clear occupied sites and remove temporary navigation restrictions with their colliders. Revert to ordinary weather while retaining owned vehicles and the saved layout. Rehearse rollback with two drivers before enabling payments.

### Repeatable checks

Run from the repository root with Node 24, frontend dependencies, stable Rust and Chrome. The prototype test drives simulated inputs. Device captures, Rust replays, multiplayer and the installed staging room each require separate evidence.

```sh
node --test frontend/tests/weather-storm-*.test.mjs frontend/tests/weather-tornado.test.mjs frontend/tests/weather-cyclone.test.mjs frontend/tests/storm-works.test.mjs
node --test frontend/tests/harbor-dispatch.test.mjs frontend/tests/regional-tow-yards.test.mjs frontend/tests/harbor-quest.test.mjs
npm --prefix frontend run lint
npm --prefix frontend run typecheck
npm --prefix frontend run build
cargo test --locked --manifest-path avenlab-server/Cargo.toml -- tornado cyclone storm_works rail_gap regional_storm barrio_tracks
cargo test --locked --manifest-path avenlab-server/Cargo.toml -- barrio_refuge two_unbroken_seconds
cargo test --locked --manifest-path avenlab-server/Cargo.toml barrio_hurricane_vehicle_matrix -- --nocapture
cargo test --locked --manifest-path avenlab-server/Cargo.toml -- shared_job_arbitrates sqlite_failure_rolls_back consent_haul parking_tow_full_yard
cargo test --locked --manifest-path avenlab-server/Cargo.toml harbor_flatbed_full_trip -- --ignored
```

## S9 · After the first district

- [ ] **Flooded low points.** Track drainage between connected surfaces. Close an impassable underpass while preserving the bridge above. Offer pump deliveries and stranded-car recovery.
- [ ] **Power outages.** Tie affected lights, signals and businesses to one outage record. Dispatch cable and generator deliveries. Restore each block visibly after inspection.
- [ ] **Emergency supply runs.** Give shelters limited requests, real loading points and shared stock. Route around floodwater, closed lanes and trolley crossings.
- [ ] **More districts.** Expand to Chula Vista, the coast and Baja only after each has a verified alternate route, depot, refuge, legal landing area and a crew that can finish without a player.
