# San Diego–Baja shared world

## Development build

**Drive** and the shared lobby use the same listed, unlocked regional room on servers with the installed `binational_practice` map. The server reuses a designated regional main world or provisions a persistent system room. Its numeric ID is assigned per installation. The original garage and main world IDs remain available to older clients. Old checkpoints stay tied to their original rooms. The starting area is still in Tijuana. The new shared cover is concept art.

Open **World Projects → Districts** to inspect the 27-district plan. Survey markers, future road connections and build checks are planning aids. **Templates → Show archive** reveals legacy templates that were previously selectable. **Show archived rooms** reveals older non-match rooms. The three retired canal variants remain excluded from new drafts. Existing project data stays intact.

The 19 original legacy map files remain in git. The inventory in `frontend/src/worldBuilder/generation/unifiedWorldMigration.json` records their paths, sizes and SHA-256 digests, plus those of the pre-expansion regional source. Use `git show fd2db8c85723e493688b2f8cd91d4d291beef5f2:<path>` to read the archived version. Keep the corresponding navigation and catalog revision together when testing rollback in a separate checkout. Server databases and private meshes require their own backups.

### Roads in the installed map

- [South Bay corridors](south-bay-corridors.md) adds the Plaza Bonita district candidate to this same map: I-5, SR-54, I-805, SR-125 and H / East H, with the mall and Southwestern College arrival roads. Its divided I-5 and I-805 have four lanes per direction; SR-54 and SR-125 have three. Explicit three-lane transitions connect to the retained I-5 outside the district. See the corridor guide for current native acceptance and the nearly full shape budget.
- The 5.22 km game-scale Harbor Loop connects Horton Plaza, Barrio Logan, Coronado Bridge, Coronado Village, Silver Strand, Imperial Beach, Palm Avenue and I-5. The island block has a second route via the park and shops. The bridge has collision parapets and piers. Marine clearance and a complete driven lap still need review.
- The fictional 1.03 km Tecate foothill dirt trail leaves and rejoins MEX-3. The 0.88 km North County sand wash returns before the end of I-5. GPS destinations include both trails, Coronado Village and Silver Strand. Three barrier lines mark the outer I-5, SR-905 west and Ensenada port terminals.
- Horton Plaza and the East Village feeder have four-way lights. North Park has a T on University Avenue. The Barrio Logan approach bends about 22° away from a straight continuation, so each of its three directions gets a separate phase. The other three junctions share green across opposing lanes. Three additional Horton T intersections have nine stop signs in total. Ordinary bends have no stops.
- All 23 controlled approaches have level landings with an inbound stop bar and striped crosswalk perpendicular to traffic. The grade changes between landings. The double yellow lines, white edges and Horton bike strips end before the bar. The corner setback depends on the widths and angles of the intersecting streets.
- At Broadway and 5th Avenue, follow the sidewalk along the closed side of the T. There are two curved corners, one straight back sidewalk and no fourth crosswalk. The bike lane beside the back sidewalk stays solid through the junction. The lane across the side street breaks into dashes. The approaching cyclist on 5th sees a left/right arrow. Check the same pattern rotated at 4th and F and at 5th and Market. At F and 5th, both bike routes cross and all eight walk displays share the corner masts.
- The renderer builds smooth corners, curb trim, tactile panels, bike symbols and crossing dashes from the visible layout. The collision view shows ten narrow solid bands per curve over a pavement layer. The editor keeps each crossing route as one paint strip. The stripes, symbols and tactile panels have no separate colliders.
- The regional road profiles set both paint and navigation. I-5 carries three lanes each way. SR-905 and the Internacional and Aeropuerto viaducts carry two each way. These game-scale roads have 3.65 m lanes, a 1.6 m painted median and 3.35 m paved emergency shoulders on both edges. A parapet projects 17 cm into the shoulder where installed. Narrow connectors retain their existing verges. GPS through routes exclude the shoulders. Dashed lane lines follow the pavement across streamed sections.
- The 28 straight sidewalk runs across Horton Plaza and the two parking blocks rise 15 cm. On the three stop-controlled Horton T junctions and the signalized F Street and 5th Avenue crossing, 2.2 m radius corners meet 2 m wide striped crossings. Each ramp drops to a 12 mm lip with a level tactile landing. Elsewhere the original stepped setbacks remain. North Park and Palm Avenue in Imperial Beach each have five 2.3 × 6.5 m parallel spaces per side. Reservations and towing use the whole marked bay. The parking lanes end before intersections and stay out of the Horton bike lanes.
- The server checks the inbound lane up to 21 m behind each signal stop bar at 10 Hz. Vehicles facing away or on a different deck do not count. A queued car can request a green even while stationary. Each junction runs independently with 8–22 seconds of green, 4 seconds of amber and 2 seconds of all red. Live lenses turn red after 3.5 seconds without an update. Offline previews use a timed cycle. Traffic controls do not brake vehicles or enforce player behavior.
- Automatic skyline range increases from 5.6 to 8.8 km on desktop and 2 to 3.2 km on touch devices. The camera switches to aerial detail at 320 m and returns below 240 m. Streamed views cap the skyline at 4.3 km. Check fog, missing ground and frame times on real devices before extending the range.

### Downtown street hardware

The 14 signal poles and nine STOP posts carry the name of the crossing road. North Park uses University Ave and 30th St. The Downtown grid names are provisional game labels. To change a label in a local draft, keep the “Signal · ” or “Stop · ” prefix on the pole and edit the name after it. The server still identifies the signal by its original object ID.

- The Downtown Objects scene repeats many fixtures at different angles. Four rounded street plates share the same shape. The renderer reads only the adjacent TrafficLights_016 plate and TrafficLights_017 post from the existing DowntownObj_Props.glb (6,064 bytes via HTTP range). The loader checks the range and the payload digest when Web Crypto is available. A readable local sign stays visible if that request fails. We could not confirm an octagonal STOP mesh, so the short post carries the existing red octagon and white lettering.
- Fitted signals use the Downtown_Roadworks.glb mounting points. Standalone legacy fixtures keep their original meshes. The lamp follows the same weather, night and nearby-light budget as the other outdoor lamps. Signal colors remain independent of the lamp.
- In World Builder, place a signalized T or four-way junction and rotate it. Inspect one, two or three heads per inbound approach on two-, four- and six-lane streets respectively. The four-lane version uses a 7.65 m base profile with 1.6 m of extra lamp reach. The six-lane version uses 8 m and 2.7 m. Both place the bottom of the head 5.1 m above pavement. The extra heads share their approach phase and belong to the junction. They add no saved objects or detectors. The installed pilot intersections retain their original lane counts and sensor zones.

### California signal mast

A tapered silver arm curves left from the right curb. The upper lamp has its own sweep. Black heads have individual visors and a green street blade hangs from two rods between the shaft and the nearest lane head. The six-lane dedicated-turn piece also carries a left-turn and NO U TURN plaque. The standard four-lane piece keeps round indications for shared lanes.

Each of the 14 regional poles carries a lower round signal that mirrors the overhead through indication. Twelve also carry a separately aimed head using the adjacent approach’s state. A missing approach at a T has no corresponding side head. The hardware adds no network IDs, detectors, stop bars or collision shapes.

In World Builder, name a signalized junction `F St & 5th Ave` to label its two roads. The first road runs along the piece’s local X axis, the second along Z. Each driver sees the name of the street they are crossing, including after rotation. Generic junction names leave the arm bare. Existing regional poles continue to use their own labels.

On the current regional layout 23 walk displays attach to a nearby mast at the same junction. The other five retain their own supports. Check both sides of the road from the sidewalk and watch the adjacent signal change independently.

### Turn arrows and pedestrian signals

Choose **Street junctions → Four-way junction · left, straight and right arrows · 6 lanes** to place the dedicated-turn variant. Rotate the junction and snap one six-lane street to each open end. From the driver’s seat the inside lane turns left, the center lane goes straight and the curb lane turns right. The routing graph and approach query use the same three lane positions. The original six-lane piece still allows through traffic in all three lanes.

The short return bracket on a shared pole carries a fourth housing toward the adjacent road. That housing repeats the adjacent approach, including its own red and amber. The four installed regional sites have 12 such repeaters across 14 original masts. A three-way junction leaves the missing approach dark. The repeaters and crossing displays are generated at render time and select their parent piece. The displays have visual supports only. They add no separate saved objects, collision posts or vehicle detectors.

- **Regional multiplayer.** Both ends of all 14 signalized crosswalks use the single housing PedestrianTrafficLights.001 from Downtown Objects. The renderer reads its 9,008-byte compressed range once and keeps working faces on a basic housing if unavailable. After two vehicle phases (three at Barrio Logan), all directions remain red for a 7-second WALK, 12-second flashing hand countdown and 2-second steady hand. The countdown advances with server simulation time. Each site keeps its own requests, and a queued car can request service during the crossing. Legacy packets without crossing data and expired updates show the steady hand. Ordinary all-red clearance never grants WALK by itself.
- **World Builder.** The new six-lane example uses a timed cycle. Each axis gets straight and right, followed later by its own protected left. The pedestrian countdown allows one second per game metre of road width rounded up, plus two seconds. The installed streets keep their existing widths. No six-lane conversion, pedestrian AI, push buttons or player braking is included.
- **Checks.** Run `node --test frontend/tests/unified-signal-mast.test.mjs frontend/tests/unified-turn-signals.test.mjs frontend/tests/unified-downtown-fixtures.test.mjs frontend/tests/unified-junctions.test.mjs` and `cargo test --locked --manifest-path avenlab-server/Cargo.toml horton_signal`. Set `AVENSKY_TEST_GAME_BIN` to the freshly built server for `node --test deploy/staging-access/regional-land.test.mjs`. Review the repeaters from both streets, the countdown at pedestrian height and the sidewalk approaches on a phone before release.

### Next district work

| Area | What to rebuild and verify |
| --- | --- |
| Downtown and Barrio Logan | Reuse Three Cities blocks, Harbor Gate garage and Harbor Exchange yards. Check the parking ramp with a low coupe. Test a separate loading-dock climb, adjacent roofs and stairs back down on foot. |
| Coronado and the bay | Fit the coastal and waterfront assets to the new loop. Check berths, bridge clearance, vessel approaches and returning traffic. Keep all game modes on hold. |
| Otay Mesa and Tecate | Give the proposed dirt jump a closed landing yard, runoff and level truck bypass. Compare stock, Rally and truck handling over both trail surfaces before adjusting grip. |
| La Jolla and the mountain corridor | Rebuild the northern coastal blocks, Regional Drive links, Summit Crossing, Alpine, Lake Aster and Highland in the regional projection. Fit terrain, landmark views and animated vegetation to each corridor. |
| Test layouts | Keep the workshop, road labs, streaming city and Times Square as references. Reuse validated parts where they fit district roads. |

Build with `node scripts/build-binational-practice.mjs`, `node scripts/build-south-bay-vegetation.mjs`, `node scripts/build-driving-map.mjs binational_practice` and `node scripts/sync-world-builder-map.mjs` in order. Longitudinal road markings and vegetation instances are derived from the native surfaces. Installed-world limits remain 3,584 objects, 20,480 shapes and 8 MiB; temporary live-editor tests retain their smaller request limits and use bounded fixtures. Further district expansion needs more efficient packaging before adding large batches of props.

## Scenic libraries

- Animated trees: reuse staging tree catalogue and Torrey pine entries; verify their referenced GLB content and LODs are reachable in production. Avoid old bare-crown placeholders.
- Rails: `highway-guardrail` currently provides independent 3.6 m breakable proxy colliders. Keep proven impact physics while fitting Road Fence Kit visuals, continuous curved joins, anchored posts and safe end terminals.
- River: `riverValley` already generates banks, water surface, roads, crossings and trees procedurally. Add terrain-matching placement, tributaries, bridges and cut/fill rather than replacing working river logic.
- River Mountain Scene: `Scene 91.blend` and foliage textures are private purchased assets. Audit/export chosen meshes to private GLBs and test collision, wind, texture integrity, LOD and instancing first. Do not commit purchased source or models publicly.
- Highland and Lake Aster: both become reachable destinations connected to the common road graph. Highland Pass 7 remains a **local structural trial**; do not promote as the production circuit without dynamic wheel-contact and rain tests.

## San Diego-inspired lake tracks

Prioritize Lake Hodges, San Vicente, Lower Otay, El Capitan, and Lake Cuyamaca; Lake Aster remains fictional. Use a reservoir's geographical setting as inspiration, but build an **engineered game circuit** with smooth spline curvature, appropriate banking, vertical easements, retained drainage and safe guardrails. Race roads are invented; do not misrepresent real reservoir access roads or water facilities as actual raceways.

## Required acceptance checks

- Vehicles can complete the Bay Loop without map changes, teleports, invisible road lips, or session restart.
- Multiplayer users see the same world, weather, signal state, parked cars and boats.
- Vehicle spawn/respawn, fuel, tow, garages and recovery work across district boundaries.
- No vessel intersects a bridge, navigation lane or road.
- No road shoulder/rail collision mismatch and no tyre penetration at banked transitions.
- Public source contains **no** privately licensed asset binaries or storage credentials.
- Editor offers **one world**, **district selection** and **Test Drive**; legacy prototypes remain recoverable.

## Regional terrain delivery trial

Use a development client with `?regionalStream=1` and join an installed
`binational_practice` room. The client asks for regional land version 1 during
snapshot negotiation. A normal URL, older peer, edited map or unsupported
survey layout uses the complete setup. A room can host both kinds of client.

The server keeps all collision and gameplay objects. It sends each opted-in
driver the terrain overlapping a 19 × 19 window of 512 m cells, initially at the
team pad. At 10 Hz it checks the authoritative car position. A cell change sends
the ordered list of visible tile IDs and only the newly required land geometry
on the reliable queue. The client swaps the land slice atomically, preserving
the full road graph, airport data, water, object order and map revision. A
missing dependency triggers recovery. A stale room or map packet is ignored.
The offline sector manifest remains a separate migration tool. Its source-file
hash is not the server's normalized map revision.

The opt-in renderer uses regional land cover and ground triangles to place
nearby shrubs. Districts in World Builder now show matching surveyed locations,
sector coordinates, ground height and cover where available. These pins have
no spawn or routing authority.

### Repeatable checks

- Run `node scripts/prepare-unified-world-sectors.mjs --check` and
  `node --test frontend/tests/unified-*.test.mjs frontend/tests/geo-coastal-scrub.test.mjs`.
- Run `cargo test --locked --manifest-path avenlab-server/Cargo.toml -- regional_land regional_entry regional_rally_frs horton_signal world_resume parking_is_exclusive regional_curb_parking parking_rules` for controls, terrain delivery, persistence and isolation.
- Build the server and run `AVENSKY_TEST_GAME_BIN="$PWD/avenlab-server/target/debug/avenlab-server" node --test --test-concurrency=1 deploy/staging-access/regional-land.test.mjs deploy/staging-access/regional-crossing.test.mjs`.
- Check the six- and four-lane sections, lane centers, dash spacing, shoulder contact, sidewalk ramps and stalls with `node --test frontend/tests/unified-road-sections.test.mjs`. The Rust parking tests return a BRZ to each of the 20 bays, check all four wheels and distinguish a centered car from one blocking the adjacent lane.
- Run `node --test frontend/tests/unified-grid-corners.test.mjs` to probe both sides of each curve, the closed sidewalks, 26 ramp landings, rotation of the three-way pattern and direction symbols on streamed roads. Check the corners from the driver seat and from overhead on a physical device before release.
- The junction tests check all 14 signal faces and mounting arms, angle-specific stop bars and 828 paint corners against the installed road colliders. For a visual check, approach from Barrio Logan, wait behind the bar and watch for amber and all red on the other approaches before the next green. Recheck on University Avenue and at the two four-way sites.
- The route checks trace 8,500 wheel positions across the entire loop, the new streets and the two trails. At the sand junction they check each tire every 25 cm for a discontinuity where the asphalt ends. The earlier downhill profile dropped 32 cm at the pavement edge. Both mouths now follow the turnaround through its width before easing onto sand.
- The Rust trail test places the Rally FR-S 6 m into each trail, settles it, then starts a rolling approach at 8 m/s and drives at 55% throttle for at least 32 m. It checks lateral drift, survival and four-wheel contact on at least 95% of steps. This isolates the entrances. It does not measure a full trail lap or establish a fastest vehicle.
- Before the curved corner pass, two local WebSocket clients joined the same regional room with 1,436 streamed and 1,980 full objects, matching collider lists and identical phases at all four intersections. Both observed the Rally FR-S with a 20 mm lift and softer spring setting relative to the stock BRZ. Each car settled on four wheels.
- In the separate boundary test two BRZs drove 98.04 m from Matadero toward El Soler and 104.74 m on Internacional. Both kept four grounded wheels at every sample. The eastward crossing added 21 land tiles. These are headless simulations. A full driven bay circuit, trail handling, camera transitions, long-distance reconnect and physical phone performance remain unverified.

Keep terrain delivery opt-in pending those checks. Hold game modes until the world is playable.

### Barrio Logan trolley and Imperial Beach stops

San Diego Metropolitan Transit System (MTS) supplied the [GTFS feed](https://www.sdmts.com/google_transit_files/google_transit.zip) generated November 10, 2026, covering September 6, 2026 through January 30, 2027. The committed extract contains four directional stops on Palm Avenue at 7th and 13th (routes 933 and 934), Barrio Logan Station and a short Blue Line shape (510). Run `python3 scripts/import-regional-transit.py /path/to/google_transit.zip --check` with this snapshot. For a new feed, omit `--check`, review the stop IDs, directions, shape vertices and road intersections, then regenerate the regional map. Play uses the checked-in data offline.

The generator snaps shelters and benches to the compressed street grid and fits track heights to the road. Barrio Logan has two 90 m platforms, each with six benches and a shelter. A transfer walk runs beyond the stopped trains. A bike rack, a 36-space lot parallel to the track and an angled driveway complete the station. Reserve these footprints before placing businesses. Each track carries one three-car set measuring 81.05 m end to end, with opposing departures and an eight-second dwell. Paired tracks generate their own overhead contact lines and centre masts. This is visual scenery and does not simulate electrical supply. Both approaches at the single at-grade crossing flash before the arms lower and remain closed through rear-car clearance. The moving train and arms are visual only. They do not stop players or AI. The track has its own navigation lanes. Neither cross-border freight nor the proposed Imperial Beach–Playas link runs on this segment.

Select the **Barrio Logan Station** platform in World Builder to set **Trolley paint** and **Trolley wrap**. The compact fallback uses the body color. The detailed model adds Twin stripe and Pacific wave. To reproduce the private fit with the installed frontend dependencies, run `node frontend/scripts/prepare-skoda39t.mjs /private/Skoda39T.glb /private/skoda39t.glb`. Verify the printed digest and byte count against the staging model catalog. Keep both files outside git. For local inspection set `VITE_LOCAL_TRANSIT=1` and serve the fitted file at `/models/staging-evaluation/vehicles/transit/skoda39t.glb`. Verify the private asset on staging before release.

### Street sections and planting

Use a two-lane T with side-street stops for a residential branch and a four-lane signal crossing for a collector. The T has a continuous sidewalk opposite the side street. For a new main street, pair **Scenic boulevard · 6 lanes + curb parking** with **Scenic boulevard · 6 lanes + left and right pockets**. The cross section is 41.9 m across the road and needs 3.3 m of sidewalk beyond each side. Reserve 75 m per approach. Three through lanes connect in each direction. At the junction, the median narrows to admit the left pocket and curb parking gives way to the right pocket. Green cycle tracks and zebra crossings have separate markings. Existing six-lane saves keep their original lane assignments. These pieces are available to place in the editor. They do not automatically widen built-up blocks.

Median shrubs, palms and street trees follow their owning piece through rotation, resizing and streaming. The camera-local meadow pass now considers dry WorldCover grassland throughout the region, including Baja. It checks grade and occupied ground and retains the device density cap. It needs the optional private plant models. Housing, civic gardens, utility corridors and other biomes still need separate placement rules.

### Mountain road studies

Run `node scripts/study-mountain-roads.mjs 1.18 0.12 /tmp/avensky-studies`. The final directory is optional. The script exports a review bundle per site with a partial layout, path, graph and report. Keep the bundles outside the installed map. They use the regional coordinate frame with the finer San Diego elevation grid. The roads are fictional. The multiplier lifts local relief above 25 m and fades out over a 205 m radius. The second argument caps the absolute grade in either direction.

Each site evaluates 81 translations at 12 rotations. The solver smooths the closed grade profile, penalizes cut and fill, joins the 88 road panels, blends the shoulders and carves the collision grid. Default measurements in game metres follow. The cut values are maxima sampled at the centreline vertices before excavation.

| Site | Distance | Vertical range | Maximum cut | Maximum fill | Study pieces |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mount Soledad | 913.8 | 32.8 | 16.5 | 1.4 | 96 |
| Mount Helix | 960.8 | 30.6 | 6.9 | 1.5 | 92 |

Both lane cycles close and Rapier probes compare the deck against the carved layout at roughly one-metre intervals. Prioritize Helix for the first integration. The current live-editor test budget has one free object out of 2,048. Replace overlapping terrain through streamed sector edits, reconcile heights at tile boundaries, audit cut faces for walls or tunnels, connect the local streets and test both directions with a vehicle. The automatic sector inventory alone does not load these studies into play.

### Sector archive readback checkpoint

Use a fresh output directory outside the checkout. Keep the original map,
catalog and migration sources pinned to the revision that produced the
archive. Run the read-only verification against that same source tree.

```sh
node scripts/prepare-unified-world-sectors.mjs --out /tmp/avensky-regional-export
node scripts/prepare-unified-world-sectors.mjs --verify /tmp/avensky-regional-export
node --test frontend/tests/unified-sector-packaging.test.mjs frontend/tests/unified-land-stream.test.mjs frontend/tests/world-garage-resume.test.mjs
```

The check rebuilds owner and overlap tables from authored footprints.
It reads the expected sector files using source-derived paths, checks
their world and sector identities, restores the original object ordering,
and compares the resulting document with the source map. Swapping intact
objects between sectors can preserve the full document yet lose a bridge
on selective loads. The readback checks each sector's contents as well.
A changed source inventory also fails the comparison. Use the original
checkout to distinguish revision drift from corruption.

All 12 focused Node tests passed locally. The 617515e regional source
exported and read back 2,047 authored objects in 880 sectors. The checkout included the
regional map and two legacy comparison maps, so this only verifies regional
data and the inventory available in that checkout. It does not certify a
full legacy backup, live terrain delivery, or player save restoration.

Next, repeat with the full catalog and compare a two-driver crossing and
return on the opt-in terrain stream with the existing main-branch regional
readiness tests. Keep the separate server streaming implementations apart
until integration review.

### Retained vehicle reconnect checkpoint

Tested from draft head `dcde7a7` against the installed `binational_practice`
map. Main `38420b5` has separate regional manifest, readiness and reconnect
epoch tests. This change keeps the draft's ordered terrain stream separate.

Before the fix, a reconnect at (-2000, -6000) received `spawn_ready` while
the new connection still had the team pad's terrain. The next periodic check
could take six simulation ticks. Resume now queues the retained car's terrain
on that connection before spawn confirmation. It uses the same ordered delta
builder as ordinary crossings. Unchanged cells and full-map clients need no delta.

The in-process server regression moved two vehicles between windows. It checked
body identity and pose through reassignment, compared the new connection's
first delta with the original crossing, and checked independent sequences
through both returns. The first car returned to its exact initial tile order.
The test sets authoritative positions directly. It does not exercise sockets,
rendering or a driven lap.

The full 20-map catalog exported and read back 2,047 regional objects in 880
sectors. All 19 legacy files matched their recorded sizes and SHA-256 digests.
The package contains the regional layout and a source inventory. Retain the
original legacy files for rollback. The selective-load test checked the eight
installed bridge, village and strand deck sections, including both owners at
each join. No migration or database changes were applied.

All 11 focused Rust tests and 16 Node tests passed locally, including SQLite
parking isolation, saved room recovery, and GPS return routes via either border
crossing. Run from the repository root alongside the export and readback above.

```sh
cargo test --locked --manifest-path avenlab-server/Cargo.toml -- --test-threads=2 regional_land hub_characters_follow_walkers parking_is_exclusive_per_world profile_credentials_and_saved_worlds only_world_owner_can_switch parking_saved_edit_prunes regional_curb_parking_returns world_resume
node --test frontend/tests/{unified-sector-packaging,unified-land-stream,world-garage-resume,binational-gps}.test.mjs
```

Next, capture a two-socket disconnect on the far side of a crossing, reconnect
and drive back. Compare the received window with the full setup and verify
saved ownership after a process restart. Keep the legacy fallback available.

### Late streaming negotiation on a restored socket

Parent `5b123eb1eb6babc7f04d7d0a3b45933cecf7a483`, compared with main
`38420b5`. Main's regional manifest and readiness work remains separate.

The portal restores a reservation before reading the replacement socket's
format request. Two local WebSocket clients reproduced a retained vehicle
that stayed on the full 2,047-object map and timed out after ten seconds
waiting for its requested window. On first opt-in, the restored client now
receives a sequence-zero window at the car's current cell. The initial
complete snapshot remains available until negotiation, so this fix does
not reduce initial reconnect bytes. An existing viewer keeps its sequence.
Full-map peers, editor rooms and legacy maps keep their previous behavior.

In the local portal test the same world ID and revision survived reconnect.
The restored window matched all 1,503 original objects and the other
client retained its full map. The Rust far-cell case also matched the
ordinary crossing order and returned to the initial window at sequence one.

Rebuilt the local server and ran the preceding checkpoint's commands.
All 12 focused Rust and 16 Node tests passed, plus
`AVENSKY_TEST_GAME_BIN=/path/to/avenlab-server node --test deploy/staging-access/regional-land.test.mjs`
against a disposable local account database. No browser or device check.
Next, combine the far-side reconnect with a driven return, then reopen
the saved regional world and verify owner and guest privileges.

### Saved regional ownership · parent `7e8d11bc715ea146111bc2ea9f1079d66286a96b`

Added a disposable SQLite restart regression for a configured, player-owned
`binational_practice` room alongside the original regional fallback. A fresh
server instance loads the database and admits the guest before the owner.
The guest sees no reserved bay and cannot return to the owner's spot. The
same owner, character checkpoint, room ID, map revision and bay survive.
The owner returns within 0.1 m horizontally with four grounded wheels.

Run `cargo test --locked --manifest-path avenlab-server/Cargo.toml regional_saved_owner`.
Passed locally. The fixture positions the initial car at an installed
marker before using the normal reserve and return actions. This is a
server-instance reload in one test process. No live database is involved.
Sector export and readback also passed with 2,047 objects in 880 sectors.
The 19 legacy maps still need verified alignment. Next, verify the
replacement socket on a driven boundary crossing and return.

### Driven reconnect and return · parent `94292927c421ea0d4be35f1987bd066bbf9cae02`

Run the regional-crossing WebSocket command above against the local server.
Both BRZs advanced under normal input, 104.74 m on Internacional and
98.04 m toward El Soler. Both clients saw four-wheel contact during the
outbound samples. The eastbound delta added 21 land tiles. After braking
at x = 1052.905 m, the streamed driver reconnected to the same room with
a new socket. Its fresh window matched the full-map-derived crossing
window exactly. Both peers observed the replacement car and the old
connection ID disappeared.

The car reversed under input until the server sent return sequence 1.
Applying it recovered the original object list and order. Both clients
observed four grounded wheels on the returning car during the sampled
reverse. The latest pose when the delta arrived still read x = 1024.096 m.
Reliable deltas and physics frames travel separately. This check proves
the server window transition, without inferring exact crossing time from
the last pose. The full-map peer received no terrain delta.

One local two-socket test passed in 164 s with the debug server. No
rendered client or physical device was exercised. Next, confirm the
subsequent position frame on both peers and exercise a second disconnect
with the other driver streaming. Keep the complete-map fallback.

### Saved bay terrain delivery · parent `74230f97c21da8f7426f5e22925e23a3ba97fa80`

After SQLite reload, a successful cross-cell parking return previously left
the owner's terrain queue empty until the periodic update. The return now
queues that driver's destination window immediately after relocation.
The existing stream handles unchanged cells and full-map clients. No save
schema, map, admission or fallback changes.

The extended `regional_saved_owner` test failed on the empty queue before
the fix. With both clients streaming, the owner now gets sequence 1 for
the saved room and revision before the handler returns. The guest gets
no terrain change and cannot use the reservation. The BRZ settles on
four wheels within 10 cm of the saved bay in the server fixture.

13 focused Rust tests passed (the command above plus `regional_saved_owner`)
and all 16 focused Node tests passed, including Harbor Loop neighbor loading
and archive restoration. Main at `38420b5` already has the coastal sector
pilot. This branch still uses regional land windows. Next, verify the
return pose and sequential socket replacements on the driven route.

### Two socket replacements · parent `f8fda83cc5dd5ed51c7d42614587eef8cea9d649`

The local debug server passed both regional WebSocket tests. With
`AVENSKY_TEST_GAME_BIN` pointing to that build, run
`node --test --test-concurrency=1 deploy/staging-access/regional-{land,crossing}.test.mjs`.

On the second driven run (171 s), the BRZ stopped at x = 1052.913 m,
reconnected, then reversed under input. After return delta 1 the full-map
owner observed x = 1023.443 m at tick 1040 and the guest observed
x = 1023.659 m at tick 1039. Both frames showed four wheels grounded.
The owner then enabled streaming in cell (2,4), disconnected and rejoined
the same room. The full-map fallback preceded a fresh sequence 0 matching
the retained position. Both clients saw both replacement IDs and neither
old ID. The guest's existing terrain sequence survived.

This exercises local protocol clients. Browser rendering and device
sessions remain open. Next, check the on-disk Harbor return route and
recovery from inconsistent client terrain windows.

### Harbor return and retained tiles · parent `e406f742b3412d42d66084666fa53a00ca25d629`

A shortened terrain range previously let a stale tile survive a replacement.
The client now checks that all streamed tiles occupy one contiguous range
with unique IDs. Broken ranges take the existing reconnect path before
the map changes. The damaged-window test failed before the fix.

The Harbor test now reads exported files for only the required owners,
evicts stale sectors and returns via the shops, Orange and park decks.
Six visited cells required four to seven owners each. The initial set was
restored. This is offline coverage of the bridge–strand section only.
The package check found 2,047 objects, 880 sectors and 19 sources still
awaiting alignment. The package remains marked runtime_ready=false.

All 17 focused Node tests and frontend TypeScript checks passed. An
offline replay of 14 synthetic deltas over installed objects restored
the original 378-tile window. The driven socket results above predate
this client guard. Next, repeat the socket drive with the guard, then
check reconnect after a dropped delta against a fresh server admission.
A driven Harbor lap and browser rendering remain unverified.

### Reject damaged terrain updates · parent `b4af6772dfaf3f5d0b4bb6149d7d88e11dfd5d2c`

Two new tests failed before the fix. An incoming empty terrain grid could
evict valid ground, and invalid sequence values could be mistaken for
old packets. The reducer now checks both counters before comparing them
and validates newly received unrotated tile bounds and grids using the
existing terrain validator. Failure requests fresh admission without
modifying the retained layout. Other rooms, old revisions and valid
duplicates still leave the current map alone.

Main at `38420b5` already includes the regional manifest and coastal
pilots. This draft retains its separate installed-land protocol. The
unchanged server tree `d27134e` passed the two local socket checks on
the parent, including both replacements and four grounded wheels on
return. The mixed full/streaming test passed again after the change.

All 19 Node tests in the four suites above passed. The offline package
check found 880 sectors and 19 unaligned sources. All 943 installed land
grids passed the validator. Focused TypeScript diagnostics passed. The
full compiler was killed during concurrent runs. Repeat in isolation,
along with the expanded crossing and missed-delta recovery check. No
browser, physical-device or live-world tests.

### Missed return update · parent `f27c31eae2d4f76ecdad559b4af1905141b455bc`

Main `38420b5` already carries the coastal and regional manifest pilots.
This test uses the draft's installed terrain windows. Repeat the local
two-driver commands above with the same server tree `d27134e`.

The two-BRZ fixture now drives back across x = 1024 m after the owner
reconnects. One reducer copy omits return sequence 1, while a control
receives it. The stale copy rejected outbound sequence 2 without mutation.
The fixture explicitly reconnected the guest. It received the full map
before opting back in at sequence 0. Its map matched the control's objects
and order. The room and revision stayed fixed, the old guest ID disappeared
and both peers saw four grounded wheels after recovery.

The isolated 226 s local socket run passed with x changing from 1033.3542
to 1033.3591 m across recovery. The same test file and server were reused
for a repeat that was killed under memory pressure. The mixed full/stream
test timed out once and passed alone in 10 s. All 19 focused Node tests
passed file by file. No live service, browser or device was tested.
Next, protect initial admission against truncated terrain before the
first update. A full driven Harbor Loop remains open.

### Validate the first regional window · parent `6b2f6fced7c89c70bee320a8450847beaf48ad03`

A simulated socket reproduced an invalid setup replacing a good full map
before any delta. A regional setup must now start at sequence zero, identify
the installed map, room and revision, and contain exactly its declared
contiguous range of unique terrain tiles. New grids use the same validator
as incoming deltas. Retained grids avoid repeated geometry validation.
Full maps without the streaming envelope keep their existing path.

The JSDOM socket regression failed before the fix and passed afterward.
A wrong-room setup was ignored, a truncated setup never reached the store,
one replacement connected and a late callback could not erase its window.
The four Node suites above plus `frontend/tests/socket-liveness.test.mjs`
passed all 21 tests individually, including all 943 installed tiles.
The local mixed BRZ and Rally FR-S socket test passed again in 10 s,
checking the actual 1,503-object setup, 2,047-object fallback and guest
readmission. Run `regional-land.test.mjs` with the server binary as above.

ESLint and TypeScript transpilation passed on both client modules. Memory
limits stopped semantic type checking. The socket simulation did not run
a rendered client or physical device. Next, test dropping a delta through
the socket handler after a valid setup and verify that the replacement
accepts its first real update. Keep the offline Harbor return and the
Matadero drive distinct.

### Socket recovery after a missing delta · parent `db25285c21217d28857002d23837a1b82a0b44d9`

Main `38420b5` includes the regional manifest, payload and coastal pilots.
This draft's installed land windows still need separate coverage.
The JSDOM test now sends two installed grids through the socket handler
in a small synthetic map. Omitting update 1 made update 2 trigger one
replacement. It admitted a full map and then a sequence-zero window.
The first outbound delta retained the original tile reference. A duplicate
did nothing and the return removed only the added tile in the same room.
A stale revision and an expired connection could not displace that map.

Run the five Node suites above individually. All 21 tests passed, plus
ESLint on socket-liveness. The local BRZ and Rally FR-S test passed again
in 10.5 s (1,503 streamed and 2,047 full objects). The isolated two-BRZ
repeat on this parent passed in 209 s. After the fixture forced a guest
reconnect at Matadero, both peers saw four grounded wheels and guest x
changed from 1033.6283 to 1033.6317 m. The automatic retry was exercised
only in the socket simulation. No live service or device testing.

Next, test a failed selective Harbor owner load without discarding the
last complete window or disturbing a second reader. Full rendered Harbor
travel remains open.

### Keep the last complete Harbor window · parent `0108c6ac9c1d2c56e73e4e5920d8f9798ad58cd4`

The old offline route test evicted owners before the next read finished.
`openSectorReader(directory)` now stages all required owners and checks
them against the same source snapshot as full archive verification.
Each reader commits independently, preserves authored order and returns
detached copies. The archive format and installed runtime are unchanged.

On the village–Strand transition (`s_-1_0` to `s_-1_1`), truncating the
last incoming owner left the village intact. After repairing it, changing
an earlier owner failed the retry too. The second reader returned from
the Strand unaffected. Repair, return and cold reopen restored the exact
windows. A cold failure left no partial snapshot. These are offline
readers, separate from the local two-driver server replay above.

Run `node --test frontend/tests/unified-sector-packaging.test.mjs`
(10 passed), then the export and verify commands above. Both reported
2,047 objects, 880 sectors and 19 legacy sources pending alignment.
ESLint passed on both changed test files. No workflow run was listed for
the parent. Next, verify the migration handoff rejects a stale saved
map revision or a different world before loading a resume window.
No live saves, rendered Harbor drive or device checks.

### Cold resume into verified sectors · parent `bb9b9eb9ca7a0efbc528f719d38d3db143939e9f`

For offline migration checks call `reader.resume(checkpoint, binding)`.
Pass the server-authorized character checkpoint, current `worldId` and
`mapId`, and an independently pinned export `sourceSha256`. The digest
identifies source bytes. It is separate from both the numeric checkpoint
revision and the historical rollback archive. This lookup reuses
`confirmedResume` and neither authorizes a spawn nor writes a save.

A synthetic saved position just west of x = 0 at z = 512 m recovered
the exact Strand sector window on a fresh reader. Wrong room, legacy
map, stale digest, invalid revision and uncovered position failed without
replacing an existing window. The other reader stayed in its own cell.

The four suites from the preceding checks passed 22 tests with zero skips
when run separately using Node 24 with `--max-old-space-size=184 --optimize-for-size --max-semi-space-size=1 --test --test-isolation=none`.
A combined run hit resource limits. ESLint passed. The previous archive
verified unchanged. Next, compare a disposable server save after restart
with the actual sector selection while retaining the owner and guest
checks. No rendered or physical-device verification.

### SQLite restart to sector replay · parent `82b6ccc67d83a55191a68d3561293b8f5582453f`

December 10, 2026. Main `38420b5ee913751ba6e0c01e8728171cc805195a`
already has regional presentation admission. This draft test covers the
installed region's parking and migration path without changing admission.

```sh
log=$(mktemp)
AVENSKY_SECTOR_RESUME_TRACE=1 cargo test --locked --manifest-path avenlab-server/Cargo.toml regional_saved_owner_and_guest -- --nocapture --test-threads=1 > "$log" &&
  node scripts/replay-unified-sector-resume.mjs < "$log"
rm -f "$log"
```

The disposable server fixture reopens SQLite and authenticates the guest
first. The guest gets an explicit null checkpoint and cannot claim the
owner's return. The owner's published checkpoint equals the persisted
career record. The opt-in trace contains only the fixture checkpoint,
bay, room and fallback IDs, map ID, source digest and ordered land IDs.
The reader rejects the fallback room before restoring cell `s_0_-1`
from six owner files. It finds the reserved Mid City bay and four local
terrain tiles. The server's nine-cell-radius return contains 357 tiles
in the expected order. Raw source SHA-256, runtime map revision and
career revision remain distinct.

Two runs produced identical traces. Reversing terrain order, changing
the room or digest, removing the bay ID or shifting the checkpoint by
2 m each failed replay. Eleven focused Rust tests passed offline with
16 test codegen units and debug symbols disabled. All 22 Node tests in
the four suites above passed. Export verification retained 2,047 objects,
880 sectors and 19 pending legacy alignments.

Next, exercise a second reservation in a different cell and verify only
the newer career checkpoint and bay survive another restart. This is a
local server and offline archive check. No live saves, browser, physical
device, deployment or automatic checkpoint spawning were exercised.

### Reservation replacement · parent `23b63f6d2c2823b626a232bc6964862da5ffdb75`

The same replay command now requires two ordered traces from one test.
After returning to Mid City, the owner reserves an Imperial Beach Palm
bay. The fixture relocates the BRZ to each marker for parking. It does
not drive the intervening route. Each SQLite restart preserved one bay
for the owner and the same shared room and fallback. Both guest-first
admissions returned no checkpoint to the guest and denied guest return.
The owner returned with four grounded wheels at both stops.

| Checkpoint | Cell | Owner files | Local land tiles | Server window |
| --- | --- | ---: | ---: | ---: |
| 1 · Mid City | s_0_-1 | 6 | 4 | 357 |
| 2 · Imperial Beach Palm | s_1_3 | 5 | 4 | 378 |

The 11 Rust and 22 Node tests passed again. The two-window replay rejected
a stale first order, checkpoint or bay at the second stop, changed room,
wrong digest, reversed records and a missing record. Next, test parking
release before restart for stale checkpoint exposure while preserving
independent career saves. No changes to runtime or live data.

### Released parking · parent `6c5f142310785d47e156050e099319a11293264a`

Main `38420b5` already handles regional presentation admission. On this
draft the previous two-stop fixture exposed a persistence error on a
third SQLite restart. Releasing Imperial Beach Palm denied parking
return but still published the owner's revision 2 parking position.

Release and saved marker removal now invalidate parking checkpoints for
that account and room in the reservation transaction. Loading an older
save also discards parking checkpoints without an account claim there.
A stale release and an unsaved marker preview keep the claim. The owner
gets explicit null after restart, a second career's garage record survives,
and another driver's retained bay keeps its checkpoint. The shared room
and regional fallback keep their IDs.

Repeat the SQLite replay above to include release. For the wider checks run

```sh
cargo test --locked --manifest-path avenlab-server/Cargo.toml -- regional_land hub_characters_follow_walkers parking_is_exclusive_per_world parking_old_runtime parking_rejects account_survives_a_restart_with_named_characters profile_credentials_and_saved_worlds only_world_owner_can_switch parking_saved_edit_prunes regional_curb_parking_returns world_resume regional_saved_owner --test-threads=1
node --test frontend/tests/{unified-sector-packaging,unified-land-stream,world-garage-resume,binational-gps}.test.mjs
node scripts/prepare-unified-world-sectors.mjs --check
```

16 focused Rust tests passed offline with 16 server codegen units and
debug symbols off. All 22 Node tests passed. Both pre-release traces
matched the parent byte for byte (357 and 378 ordered tiles). Export
still reports 880 sectors and 19 pending alignments. These are local
server and archive tests only. No live saves, browser or device run.

Next, exercise switching careers before replacing a bay. Ownership is
per account while positions are per career, and older parking records
have no stable bay ID to distinguish a replacement from a retained claim.

### Character switch and bay replacement · parent `0d7a7725e0cbba2366d51982ebcda60a0696207f`

The new `parking_replacement_after_character_switch` test uses the
server's normal character creation and parking commands in a synthetic
two-deck garage. After the second career took the lower bay, SQLite
still returned an upstairs checkpoint for the first career. The account
had only one claim, so checking for a claim on load could not detect it.

Reservation now computes the new revision first. A changed bay retires
the old parking positions for that account and world before inserting
the active career's validated position. The same transaction saves the
claim. Confirming the same bay keeps other careers' positions intact.

Add `parking_replacement_after` to the preceding Rust filters. All 17
passed offline with three test threads. The 22 Node tests and sector
replay passed with both terrain traces unchanged. No live accounts,
network sessions or rendered clients were used.

Next, test re-confirmation of the same bay across two careers and the
case where a different account blocks replacement. Historical records
with a surviving but different bay remain ambiguous without a bay ID.

### Shared bay across careers · parent `48ebbbd4ec8a711ab652cc638a1802cfcc2e93c1`

Main `38420b5` already covers regional readiness and residency. This
draft adds the account and career case on the local SQLite server.
Run the preceding Rust filters with `parking_replacement_after` and
`parking_shared_career` included. In a synthetic two-deck garage, the
second career confirmed the same upper bay twice. Its revision advanced
to 2 while the original stayed at 1. A second account reserved the lower
bay and was relocated clear of the marker by the fixture. The attempted
swap was denied. Both reservations and all three checkpoints survived
disconnect and SQLite reload. Reconnecting the other account first and
switching back to the original career exposed the correct private records.

18 focused Rust tests and 22 Node tests passed. The two ordered regional
terrain traces matched the parent byte for byte (357 and 378 tiles).
The offline export retained 880 sectors and 19 pending legacy alignments.
No live data, rendered client, network driving or device check. Next,
test a saved marker moved under the same ID against a cached room.
Historical parking positions still lack a stable bay identifier.

### Cached parking after saved movement · parent `341d95089787f6717b0da8ddcd318dce3b0823fb`

Reproduce with `cargo test --locked --manifest-path avenlab-server/Cargo.toml parking_old_runtime_refuses`
using the new regression against the parent server. In a disposable
two-deck fixture, a cached room confirmed x=12 after the saved lower bay
moved to x=22 under the same ID. The room revision alone remained valid.

Confirmation and return now compare the saved marker's anchored position,
yaw and dimensions with the active bay. A rename still works. A stale
room cannot write a new checkpoint or relocate the car. Release remains
available. Saving a moved bay over a previous authored document keeps
the account claim and retires parking positions for that account and room.
A preview leaves the positions intact. Removing the bay still ends the
claim, with other rooms unchanged.

The preceding filters passed 19 local Rust tests and 22 Node tests. The
SQLite replay matched the initial `48ebbbd` traces byte for byte. Export
verification retained 2,047 objects and 880 sectors with 19 alignments
pending. No live saves, network drive, rendered client or device tests.

Next, check the first custom save over an installed map with no previous
authored document. Older position records cannot prove bay identity on
their own. Keep automatic position spawning disabled pending validation.

### First room save over a shared legacy map · parent `41e218427a1bde482bddfe9719a12572f882140a`

The `parking_saved_edit_over_shared_map` regression failed on the parent.
Two test rooms inherited one shared map. A room-specific save moved
the lower bay from x=12 to x=22, yet SQLite retained the old position.
Both save reconciliation and cached parking commands now resolve the
effective document with `world_document`, as room admission does.
After restart, the edited room kept its claim without stale coordinates.
The other room kept its claim and the original shared document. A room
override takes precedence even when the legacy marker disagrees.

Add `parking_saved_edit_over_shared_map` and `retired_fleet_preserves` to
the preceding filters. 21 local Rust tests and 22 Node tests passed.
Both sector traces remained byte-identical to `48ebbbd`. The offline
export still has 880 sectors and 19 pending alignments. These tests
used disposable saves, with no network, visual or device verification.

Next, isolate a first edit over a stock installed map without either
saved document. That case needs evidence from the installed definition
to compare the original deck and pose. Preserve unrelated checkpoints.

### Check the account bay before loading a career window · parent `7a83f40e42791e89fd6e108967913b6f7a12d25b`

Current main `372cebd` already has regional readiness and residency.
This change is confined to the draft's offline archive reader and tests.
On the parent the new regression failed because a parking checkpoint
could load without a current reservation. Pass the server's independent
account claim as `binding.bayId`. The reader checks the stock zero-origin
grid, eligible marker, server float X/Z and wrapped bay heading before
loading. The selected owners must contain the bay before replacing the
window. Rejected claims leave both readers' previous windows intact.
This does not validate suspension height, identify historical decks or
authorize spawning. Street checkpoints retain their existing path.

Node 24.22.3 passed 23 tests with no skips using
`node --test --test-concurrency=1 frontend/tests/{unified-sector-packaging,unified-land-stream,world-garage-resume,binational-gps}.test.mjs`.
All 20 installed bays passed with synthetic checkpoints. The replay
script rejected exchanged Mid-City and Imperial Beach reservations and
accepted synthetic orders of 357 and 378 tiles. Both scripts passed
syntax checks. The export check retained 2,047 objects, 880 sectors
and 19 pending alignments.

Rust compilation was killed under memory pressure even with one job.
Repeat the SQLite restart trace above on a larger runner. No new server,
network, rendered or physical-device results. The first room-specific
edit over stock terrain still needs a server comparison with the
installed bay's original deck and pose before retiring stale coordinates.

### First room save over installed parking · parent `94c948ed3fe318293cf0e77e46e22af660f8e906`

December 10, 2026. Current main `372cebd` already handles regional
readiness and residency. This fix stays in draft #520's save path.
On the parent, `parking_saved_edit_over_stock` failed after SQLite
reload. A disposable edit raised one installed bay by 4 m without
changing its ID and the old coordinates survived.

When a room has claims but no saved or inherited document, the server
now loads the validated installed definition outside the account lock.
Reconciliation compares anchored XYZ, heading and dimensions in the save
transaction. The changed deck lost its stale checkpoint. Both accounts
kept their reservations and the second bay's rename preserved its
checkpoint. A missing baseline blocks the save instead of guessing.
No map or save format changes. This compares the installed definition
at edit time and cannot reconstruct an earlier installation.

Repeat the wider Rust command above with `parking_saved_edit` replacing
`parking_saved_edit_prunes` and add `parking_replacement_after`,
`parking_shared_career` and `retired_fleet_preserves`. Use
`AVENSKY_SECTOR_RESUME_TRACE=1`, `--nocapture` and the SQLite replay
above. With test debug symbols off and 16 codegen units, 22 Rust tests
passed. Both restart traces matched the parent byte for byte (357 and
378 returned tiles). All 23 Node tests passed. Export retained 2,047
objects, 880 sectors and 19 pending alignments. No live network,
rendered client or device checks.

Next, cover a first edit that changes the support under an unchanged
marker. Preserve the account claim and check the existing supported
parking return before accepting a new pose. Automatic XYZ spawning
remains disabled.

### Parking support on the first saved regional edit

Parent `4753632497f872f4a61b3d4483bb52ecdcd14900`, with main checked at
`372cebda`. The expanded `parking_saved_edit_over_stock` regression failed
on the parent after SQLite reload. Removing the road under an unchanged
stock bay left its private parking coordinates intact.

A saved edit now uses the live parking return's fixed-surface ray at the
marker center before retaining a parking checkpoint. Incomplete collider
loading fails the save. In a disposable regional edit, the driver with
missing pavement kept their reservation and lost the stale position. A
second driver kept the coordinates for a renamed bay on its original
pavement. A raised marker lost its old coordinates. Installed files and
save schema are unchanged. The center probe is necessary for every car.
Wheel, chassis and occupancy checks still belong to the actual return.

The preceding 22 Rust filters passed offline with no failures. The SQLite
restart replay returned 357 and 378 ordered tiles. All 23 Node checks
passed with zero skips. The sector export retained 2,047 objects, 880
sectors and 19 pending alignments. No live network or device run.

Next, exercise a disconnected driver whose retained runtime still has
the removed support. A stale lease must not recreate retired coordinates
or relocate the car using that deck. Automatic position spawning stays off.

### Reconnect after a saved deck removal

Parent `4fc82266c6104b3a75afad48908caa4bb37884b8`. Main fetched at
`372cebda` already includes regional delivery and client residency checks.
On the parent, a disconnected driver's retained physics room accepted a
new reservation upstairs after a saved edit removed the supporting slab.
The marker and room ID had stayed the same.

A saved edit now records the bays that lack level support at their center
on the retained room, after the save commits. Reconnecting to that room
can still show and release the original claim. Neither reserve nor return
can use the removed deck. The disposable server regression checks that
the car stays put, SQLite retains the claim without coordinates, and
reserving the still-supported lower bay records a new checkpoint.
There are no changes to installed maps or the save format.

Reproduce with `cargo test --locked --manifest-path avenlab-server/Cargo.toml parking_retained_driver_cannot_restore`.
All 23 focused Rust tests and 23 Node tests passed. The owner and guest
restart replay returned 357 and 378 ordered land tiles. The sector export
still contains 2,047 objects in 880 sectors with 19 pending alignments.
These are offline server, SQLite and archive checks. Live network and
physical-device crossings were not exercised.

Next, verify that merely previewing a repaired deck leaves the retained
room protected and that saving the repair allows a fresh checked return.
A center probe does not establish clearance or support at every wheel.

### Restoring a repaired deck after reconnect

Parent `8a522b5b4eaaadd3e9b57f33122798321ccc52c4`. The retained-room
regression now goes through an unsaved repair, a save denied while the
driver is present, a failed SQLite commit while the driver is away, and
a successful retry. The failure is injected by directing the disposable
server's write beneath a regular file. The real test database remains
readable at its original path.

After the failed save, the room document stayed unchanged, the upper
space still refused reservation, and SQLite retained the lower checkpoint.
After a successful repair the lower claim stayed intact until the driver
explicitly reserved upstairs. A checked return then placed the BRZ at the
upper marker within 5 cm of the newly saved height. Automatic XYZ spawning
remains disabled. No runtime or schema change was needed for the repair.

Use the preceding retained-driver command. All 23 focused Rust tests
passed with zero skips, and the SQLite-to-sector replay reproduced the
357- and 378-tile returns. This fixture uses local server calls and no
rendered client. Next, exercise a partially removed slab whose center
still supports the bay but whose edge no longer supports a wheel.

### Returning to a bay after a partial deck removal

Parent `9ff899a8b328fab4741bd720f5991a8673d38c72`. Main at
`372cebda7f0ee3f1dd29edd617692ce8efae2dd7` already carries regional
payload delivery and sector residency checks. This regression concerns
the saved support under a disconnected driver's retained parking bay.

In a disposable save, a 0.45 m beam supported the upstairs marker while
the BRZ wheels straddled it. The parent accepted a return using the old
slab. After a successful save, the retained room now keeps fixed collision
shapes around the edited bays and probes the saved surface under the center
and four vehicle-specific axle points. The private reservation survives.
Both return and reserve reject the unsupported destination, and a rejected
return leaves the BRZ at its previous position. Failed saves preserve the
previous support snapshot.

Run the preceding parking suite with `parking_retained_driver` to include
the beam case. The pre-fix regression failed at the attempted return. All
24 focused server tests subsequently passed. The SQLite restart replay
reproduced the ordered 357- and 378-tile returns. These are offline
server and persistence checks. Next test an edit that introduces a fixed
obstruction above a still-supported reserved bay.

### Retained parking bay obstructed by an empty-world edit

Parent `68911d327c89dfa2a5e8d4be3c47a2a6767d2796`. Main at
`372cebda7f0ee3f1dd29edd617692ce8efae2dd7` already ships regional
payload and residency coverage. This fix concerns the retained Free Drive
room when the editor saves new geometry above a reserved bay.

Reproduce with `cargo test --locked --manifest-path avenlab-server/Cargo.toml parking_retained_driver_checks_saved_overhead`.
The parent returned a BRZ to a 4 m deck after an editor saved a solid
beam at 5 m. All five deck probes still had support. The retained room
now also checks its actual padded chassis against fixed shapes from the
latest successful save. In the disposable fixture, both return and reserve
refused the blocked bay. The car stayed at its previous parking location
after the denied return, and SQLite preserved the driver's private claim
and checkpoint after both refusals. Raising the beam to 8 m restored
return access to the same reservation.

All 25 focused server tests passed, exercising local reconnects, private ownership,
saved edits and restart. The SQLite-to-sector replay reproduced the ordered
357- and 378-tile returns. All 23 focused Node cases passed. These checks
used an offline server and synthetic garage. Next exercise fixed geometry
which crosses the bay boundary from a neighbouring parcel after an edit.

### Obstruction extending into the bay from outside its boundary

Parent `54c454629c274edde2f1a4c1b73ceb9e0878b812`. The same retained-driver
regression now applies two more edits. A 6 m beam centred 3.8 m from the
bay centre reached the BRZ at 90° yaw. Return and reserve both refused it,
with the saved claim and checkpoint intact. Rotating it to 0° at the same
height and position cleared the chassis and the original reservation
accepted the return. All four save/reconnect cases passed in the focused
offline Rust test. Next cover competing drivers when a blocked reservation
is released and the edited space becomes clear again.

### Release and reassignment of a previously obstructed bay

Parent `cbdeb13ead5466bf1e2639e6d5b96927f8b47f67`. Main at
`372cebda7f0ee3f1dd29edd617692ce8efae2dd7` already covers
regional residency and payload delivery. This regression exercises
ownership across a saved garage edit and a local SQLite restart.

The original BRZ driver reconnected, was refused a return under the
beam, released the upstairs reservation and left the single-seat alpha
room. A second driver was refused a new claim while the beam remained.
SQLite contained neither a bay owner nor a parking checkpoint for either
driver. After the editor cleared the beam, the same saved world reopened
on the two-driver test server. The second account claimed and returned
to the bay. The former owner could neither return nor reclaim it, even
when parked on the marker. The sole persisted claim belonged to the new owner.

Run `cargo test --locked --manifest-path avenlab-server/Cargo.toml parking_retained_driver`.
All four retained-driver cases passed. The separate regional restart and
sector replay returned the ordered 357- and 378-tile windows. All 23
focused Node cases passed. Evidence covers offline server sessions and
SQLite. Next test competing claim requests against an initially free bay
and a failed transfer commit before reconnect.

### Failed release and overlapping claim requests

Parent `35881754f0b5ff4800cb34c4243e156a0944e804`. The server test now
forces a SQLite write failure while an owner tries to release the upper
bay. The owner was parked elsewhere and the guest was stopped on the bay.
The failed release preserved the original claim and career checkpoint
in memory and on disk. The guest's claim was denied.

The test then submits the release and guest claim together through the
normal request handler. Either lock order is valid. A guest arriving
first must retry after release. The final state in both stores contained
one owner, the guest's upper-deck checkpoint and no former-owner checkpoint.
Reproduce with `cargo test --locked --manifest-path avenlab-server/Cargo.toml parking_release_rollback`.
The offline two-session test passed, including the expected database error.

Next exercise the failed replacement of a regional curb reservation between
Mid City and Imperial Beach Palm, then verify which sector is restored.

### Cold restart after a failed curb reservation replacement

Parent `7c6dc5eb08b8c6ce97bd71ac2fa70bc7368bc1d7`. The two-session regression now drives the owner
from Mid City to Imperial Beach Palm before forcing the replacement
reservation's SQLite write to fail. After reopening the database and
admitting the guest first, the owner recovered the complete previous
career checkpoint and the same 357 land tiles in the same order. Retrying
the write, then reopening again, restored the Imperial Beach bay at
revision 2 with 378 tiles. The guest retained its own window throughout.

Reproduce with `cargo test --locked --manifest-path avenlab-server/Cargo.toml regional_saved_owner_and_guest_reopen -- --nocapture`. Use the sector
receipt command above to check the two committed returns. Both receipt
outputs matched the original successful-path replay. The restart case,
15 adjacent server regressions and 23 focused Node tests passed locally.
These tests exercise SQLite and in-process sessions. Live network and
physical-device crossings remain unverified. Next test a guest retaining
a connection across an owner's failed save and immediate disconnect,
before that owner rejoins the running room.

### First district trip · Mid City crossing and owner return

On `plan/san-diego-baja-world-consolidation`, parent
`8182e590a92dd20ba32c8e19c945654402b6d1e0`, the new server regression
joins the installed regional room through the garage departure handshake.
The BRZ initially spawns at the Internacional deck. To isolate the Mid City
leg the test positions it once on the installed road at X 516 m, aligned
with curb bay `curb-park-bin-mid-city-0-2-4`. From there steering, throttle
and brakes drive the car to the bay. The test uses disposable accounts and
SQLite storage.

The BRZ crossed west of X 512 m at tick 83. Its retained land window went
from 378 to 357 tiles with zero additions. The order matched the destination
window. At tick 987 it stopped in the bay with four grounded wheels. The
test verified the owner's reservation and career checkpoint in SQLite,
left the world, disconnected, and authenticated a new connection with the
same profile token. After spawning the same BRZ model and settling it for
24 physics ticks, the normal parking-return action restored it to
X 430.676 m, Z −453.457 m. The world ID, saved paint and grounded wheels
passed. An immediate return before the spawn had settled was refused by
the existing parking check.

Changed files are `avenlab-server/src/server/tests/parking.rs` and this
checkpoint. Reproduce the in-process server trip and the adjacent offline
client checks from the repository root:

```sh
cargo test --locked --manifest-path avenlab-server/Cargo.toml regional_mid_city_seam_drive_parks_and_restores_after_reconnect -- --nocapture
node --test frontend/tests/{unified-land-stream,unified-sector-packaging,world-garage-resume}.test.mjs
```

One server trip and 20 client checks passed. The integrated trip remains
open. World Core's next test starts at the real departure spawn and crosses
a seam without a test pose reset. The full garage-to-bay drive, automatic
vehicle selection on reconnect, browser staging and physical-device
verification remain outstanding. Restoration here used an explicit
parking return and the same requested model.

### First district trip · installed garage departure to the first sector seam

On `plan/san-diego-baja-world-consolidation`, parent
`85e40d030443f163c63306caf3df1fd7e3db97cd`, the native replay joins
the regional world through the garage departure handshake and spawns the
BRZ at `spawn-internacional-deck`. It follows the installed
`bi-internacional-deck-0` centerline using steering, throttle and brakes
without resetting the car's pose. At tick 1,157 the BRZ crossed X 1,536 m,
from (1308.561, 2437.774) to (1536.044, 2435.048) in game X/Z. All four
wheels were grounded at the crossing. The server emitted the first land
delta for the same world and map revision with 21 additions.

From that crossing the installed directed lane graph supplies 20 lanes
over 1,116.91 m to the curb lane beside `curb-park-bin-ib-palm-3-0-0`.
The route uses Internacional decks 0 and 1, Ysidro Port, I-5, then Palm
streets 0 through 3. The bay is 2.814 m from the lane projection. Only
the departure-to-seam leg was driven in this replay. The remaining
distance is a graph measurement.

Changed files are `avenlab-server/src/server/tests/parking.rs`,
`frontend/tests/regional-garage-trip-route.test.mjs` and this checkpoint.
Run from the repository root:

```sh
cargo test --locked --manifest-path avenlab-server/Cargo.toml regional_garage_departure_drives_from_installed_spawn_to_next_window -- --nocapture
node --test frontend/tests/{regional-garage-trip-route,unified-land-stream,unified-sector-packaging,world-garage-resume}.test.mjs
```

The native departure replay and all 21 offline client checks passed.
Next owner is World Core. Drive the end of the Internacional deck onto
Ysidro Port as part of the same trip, then continue toward the named bay.
Parking and reconnect from the real garage departure, staging and iPhone
verification remain open. The earlier Mid City restore used a positioned
start.

### First district trip · damaged terrain tile on reconnect

On parent `4583495551e1596d78456fc9cdc68ff9a582374e`, a reconnect
snapshot was accepted when it contained a copy of `binational-land-4-0`
outside the streamed window with its terrain payload missing. When the
next crossing added the intact tile, both objects survived under the same
ID. The regression uses installed tile records and deliberately damages
one copy.

The receiver in `frontend/src/net/regionalLand.ts` now identifies a
regional tile by its piece and ID before checking its geometry. The
damaged snapshot and the delta applied to that snapshot both request
readmission. A clean replacement accepts the crossing and retains one
copy. The regression is in `frontend/tests/unified-land-stream.test.mjs`.

All 22 offline tests passed. Reproduce from the checkout root in Bash:

```sh
node --test --test-concurrency=1 frontend/tests/{regional-garage-trip-route,unified-land-stream,unified-sector-packaging,world-garage-resume}.test.mjs
```

The integrated trip remains open at the Internacional deck exit to
Ysidro Port. Road integration owns the traversable connector. World Core
then repeats the garage departure, crosses the seam, parks the same BRZ
at `curb-park-bin-ib-palm-3-0-0` and reconnects. This batch verified
offline streaming recovery only.

### First district trip · reconnect to the parked Mid City BRZ

On `plan/san-diego-baja-world-consolidation`, the server regression in
`avenlab-server/src/server/tests/parking.rs` now drops the driver's connection
after the BRZ parks at `curb-park-bin-mid-city-0-2-4`. A replacement connection
opts into regional streaming and identifies with the same profile token.
Before reporting the BRZ ready, the server sends the same ordered 357 tiles
seen after the westbound crossing. The test checks the physics body handle
and exact parked pose, saved paint, bay reservation and account identity.
The replacement connection took over the existing car without a spawn request.

The replay starts its driving leg at the existing positioned Mid City start
(X 516 m). It crossed X 512 m at tick 83 and stopped at tick 987. After the
retained reconnect, the separate explicit-quit path also passed: the driver
requested the same model and returned it to the saved bay at X 430.676 m,
Z −453.457 m. This is an in-process server test using disposable SQLite data.

Parent `b80e6bf27430e9366e33fbb428b163e6cd29ba9b`. Main was
`372cebda7f0ee3f1dd29edd617692ce8efae2dd7` and did not include this Mid
City regression. The native replay and all 22 adjacent offline checks passed.
From the repository root in Bash:

```sh
cargo test --locked --manifest-path avenlab-server/Cargo.toml --bin avenlab-server regional_mid_city_seam_drive_parks_and_restores_after_reconnect -- --nocapture
node --test --test-concurrency=1 frontend/tests/{regional-garage-trip-route,unified-land-stream,unified-sector-packaging,world-garage-resume}.test.mjs
```

The continuous trip from the garage remains open. Road integration owns the
traversable exit from the Internacional deck to Ysidro Port. World Core's
next route test is to drive through that connector from the installed spawn
without repositioning, then continue to the Imperial Beach bay. Staging
and physical-device verification remain pending.

### First district trip · duplicate object ID after a reconnect crossing

Parent `49ad5d5aefdd7ed8c988de97fb1da0ac20c9ee3e` accepted a crossing
that gave an arriving terrain tile the same ID as a global object already
in the reconnect snapshot. The offline regression uses installed object
records and deliberately assigns the incoming tile's ID to a different
piece. The parent kept both objects after advancing the window sequence.

The receiver now rejects that delta before replacing the map. It also
rejects a reconnect snapshot that already contains the collision. A global
object with a similarly named but distinct ID remains valid. The test checks
that the rejected update leaves the old map intact and that readmission
with the original layout accepts the same crossing at sequence 1.

Changed files are `frontend/src/net/regionalLand.ts`,
`frontend/tests/unified-land-stream.test.mjs` and this checkpoint. On
main `372cebda7f0ee3f1dd29edd617692ce8efae2dd7` the draft's regional
stream receiver and trip regression had not landed. All 23 offline tests
passed, as did lint on both changed source files. Run from the root in Bash:

```sh
node --test --test-concurrency=1 frontend/tests/{regional-garage-trip-route,unified-land-stream,unified-sector-packaging,world-garage-resume}.test.mjs
```

The integrated route remains garage departure → Internacional deck seam →
Ysidro Port → Imperial Beach Palm curb bay → quit and restore the same
player and BRZ. Road integration owns the traversable deck exit. World
Core's next driven test is the connector from the installed spawn without
repositioning. This batch exercised the offline stream receiver only.

### First district trip · recover the installed-spawn route diagnostics

World Core reconstructed the route probe and optional native trace on
`plan/san-diego-baja-world-consolidation` from parent
`5f37deeefb270ef87936c33d2631cf844f3134b0`. The earlier temporary
patch and log were unavailable. The checked-in route test can now export
all 204 directed waypoints, the source revision and the installed map blob
(`6a1fb1df60a31d0362bb5683525f90302a0285dd` on that parent). It samples
the three named solid meshes through the shared terrain survey. On the
21–22 segment at fraction 0.615, X 1551.938 and Z 2425.605, the route is
at Y 15.438 m, the deck at 16.650 m, the port at 15.185 m and the parapet
at 17.450 m. These are game mesh heights. Native contact attribution is open.

From an isolated checkout of this revision with Node 24 and the locked
frontend dependencies, run in Bash:

```sh
run=$(mktemp -d)
export AVENSKY_GARAGE_TRIP_ROUTE="$run/route.json"
node --test --test-concurrency=1 frontend/tests/{regional-garage-trip-route,unified-land-stream,unified-sector-packaging,world-garage-resume}.test.mjs
git apply --check docs/world-builder/diagnostics/ysidro-port-drive.patch
```

For the optional native diagnostic, use a disposable checkout at the same
SHA. Its test starts at the installed garage spawn, crosses the seam and
continues the same BRZ toward waypoint 22 without changing its pose.
The patch prints target index, chassis position and horizontal error. A
miss exits the patched test with a failure. Reaching the horizontal target
alone would leave parking, player/car restoration and contact attribution
unverified.

```sh
git apply docs/world-builder/diagnostics/ysidro-port-drive.patch
cargo test --locked --manifest-path avenlab-server/Cargo.toml --bin avenlab-server regional_garage_departure_drives_from_installed_spawn_to_next_window -- --nocapture
```

Road Integration owns the traversable Internacional deck → Ysidro Port
connector. World Core's next trip after that handoff starts at the original
garage spawn, crosses the seam, parks at `curb-park-bin-ib-palm-3-0-0`, then
quits and reconnects to verify the same player, BRZ and bay. The positioned
Mid City reconnect remains a separate partial pass. Staging and iPhone
acceptance are open.

### Native readback of the first garage departure

On `c6c2e7f5da359af3bd1ba3e2f666be3898fd8498`, the retained diagnostic
compiled and ran from a second isolated checkout using the installed map
blob `6a1fb1df60a31d0362bb5683525f90302a0285dd`. All 23 offline route,
streaming, packaging and garage-resume tests passed. The route export
contained 204 waypoints. Current main `372cebda7f0ee3f1dd29edd617692ce8efae2dd7`
still lacks this trip regression.

The native BRZ left its installed garage spawn at X/Z (1308.561, 2437.774).
It crossed the first 512 m sector boundary at (1536.044, 2435.048) on
departure tick 1157. All four wheels were grounded. The same-world,
same-revision stream delta had sequence 1 and added 21 tiles.

**Exit acceptance failed in the diagnostic driver.** The BRZ came within
2 m of waypoint 0 on continuation tick 395. After 1,800 continuation ticks
it was still targeting waypoint 1, at (1545.603, 17.595, 2438.816), 16.897 m
horizontally from waypoint 22. This reproduction stopped before the 21–22
contact measurement. It supplies no native evidence about which object
blocks the exit. Parking, reconnect, staging and device acceptance remain open.

Changed files are this checkpoint and `diagnostics/ysidro-port-drive.patch`.
The optional patch records the first tick and peak positive pair impulse
for named authored objects in active BRZ body contacts while pursuing
waypoints 21–22. To reproduce, use the route export above and apply the
patch in a disposable checkout at the same revision. Keep the route export
outside the checkout:

```sh
run=$(mktemp -d)
export AVENSKY_GARAGE_TRIP_ROUTE="$run/route.json"
node --test --test-concurrency=1 frontend/tests/{regional-garage-trip-route,unified-land-stream,unified-sector-packaging,world-garage-resume}.test.mjs
git apply --check docs/world-builder/diagnostics/ysidro-port-drive.patch &&
git apply docs/world-builder/diagnostics/ysidro-port-drive.patch
CARGO_INCREMENTAL=0 CARGO_PROFILE_TEST_DEBUG=0 cargo test -j 2 --locked --manifest-path avenlab-server/Cargo.toml --bin avenlab-server regional_garage_departure_drives_from_installed_spawn_to_next_window -- --nocapture
```

World Core owns the diagnostic follower. The next check is whether it can
acquire the outgoing lane while decelerating at the seam without circling a
passed waypoint. Road Integration owns the traversable connector. The full
garage-to-Palm trip still depends on its handoff.

### Garage seam diagnostic · localize the stalled waypoint

The stopped BRZ in the native readback above was **4.027 m beyond waypoint
1's perpendicular plane** and **0.035 m from the extended incoming line**.
Its horizontal distance to the target was 4.027 m. At the recorded stop
the diagnostic driver still steered toward waypoint 1 because it required
a position within 2 m. These measurements describe the final chassis
position in plan view. They do not establish its path between samples,
contact with the parapet, or arrival at waypoint 22.

The new source-only command takes the route export, native source SHA,
current target index and measured chassis X/Z. It rejects a revision
mismatch. Reproduce the historical observation in Bash from the #520
checkout, with the same locked frontend dependencies available in the
isolated observation checkout:

```sh
native=c6c2e7f5da359af3bd1ba3e2f666be3898fd8498
run=$(mktemp -d)
git worktree add --detach "$run/source" "$native"
(cd "$run/source" && AVENSKY_GARAGE_TRIP_ROUTE="$run/route.json" node --test frontend/tests/regional-garage-trip-route.test.mjs)
node docs/world-builder/diagnostics/garage-trip-approach.mjs "$run/route.json" "$native" 1 1545.603 2438.816
node --test --test-concurrency=1 frontend/tests/{regional-garage-trip-route,unified-land-stream,unified-sector-packaging,world-garage-resume}.test.mjs
```

On parent `746b99e07df095840efd5a4aa58920160a372abc`, a second checkout
reopened the retained route test and diagnostic patch, passed
`git apply --check docs/world-builder/diagnostics/ysidro-port-drive.patch`
and regenerated a byte-identical route report. The historical and current
exports have the same installed map blob and all 204 waypoints match.
All 24 offline tests passed with the added approach measurement.
Changed files are the diagnostic command, native diagnostic patch, garage route test and this checkpoint.

The optional native patch now logs every tick while pursuing waypoint 1.
It passed the application check. This batch did not execute the native
driver. World Core's next native test uses the launch command above to
check consecutive positions as the BRZ approaches target 1's plane. Its steering target can then be evaluated against the observed
crossing. Road Integration still owns the 21–22 connector. The original
garage-to-Palm drive, parking and same-player/BRZ reconnect remain open.

### First district trip · forward-waypoint acquisition gate

World Core prepared the retained installed-spawn follower on parent
`160cff9bd59b09d1f431bb28122f1b9929976952`. The earlier native trace ended
4.027 m beyond waypoint 1 while only 0.035 m from its incoming centerline,
but the follower could advance only inside a 2 m target circle. The diagnostic
now also acquires a waypoint after crossing its perpendicular target plane
within the same 2 m route corridor. A lateral pass outside that corridor does
not advance the target. The optional Rust patch uses the same bounded rule and
logs whether radius or target-plane acquisition advanced each waypoint.

The historical observation now classifies as `target-plane`. A synthetic
3 m lateral pass remains rejected. The route export still contains 204
waypoints, names `curb-park-bin-ib-palm-3-0-0`, and pins installed map blob
`6a1fb1df60a31d0362bb5683525f90302a0285dd`. Current main
`2509ded90147511df4dc162f44a09d6034dee684` does not contain this route
regression or diagnostic.

Changed files are the approach command, retained native patch, garage route
test and this checkpoint. In an isolated checkout with Node 24 and the locked
frontend dependencies, run:

```sh
run=$(mktemp -d)
export AVENSKY_GARAGE_TRIP_ROUTE="$run/route.json"
node --test --test-concurrency=1 frontend/tests/regional-garage-trip-route.test.mjs
node docs/world-builder/diagnostics/garage-trip-approach.mjs "$run/route.json" 160cff9bd59b09d1f431bb28122f1b9929976952 1 1545.603 2438.816
git apply --check docs/world-builder/diagnostics/ysidro-port-drive.patch
node --test --test-concurrency=1 frontend/tests/{regional-garage-trip-route,unified-land-stream,unified-sector-packaging,world-garage-resume}.test.mjs
```

All 24 offline tests passed. The retained patch passed its application check.
This runner has no `cargo` or `rustc`, so it did not compile or execute the
native diagnostic. Road Integration `5e031b66a9fb65d95a0fc3cf0038c9d59920180d`
and Independent Validation through `157e921` still leave moving-wheel support
and chassis clearance open at lanes 3448 → 3518. The direct Ysidro movement
also remains blocked. Do not start the long garage-to-Palm replay yet.

Next, the native replay owner runs the short fitted 184 → 188 joint with this
follower and records all four wheel contacts plus chassis clearance. Then run
the distinct 3448 → 3518 Otay tie. Only after both pass should World Core drive
the same stock BRZ from the original garage spawn to the Imperial Beach bay,
park, quit and reconnect. Staging and physical-device acceptance remain open.

### First district trip · retained route sector-window rehearsal

On parent `4b7cf7bac11f03ffd4491ba2f5bedce85e1bb162`, the retained
departure-seam-to-Palm route crosses sector cells `s_3_4`, `s_2_4` and
`s_1_3` in that order. The new offline rehearsal opens one sector reader for
the outbound player and another for the returning player. At the midpoint of
each of the 20 directed route lanes, the current reader loads that cell and
requires exactly one copy of the lane's road owner. Both readers retain the
same `binational_practice` world identity and source archive digest while
their snapshots remain independent. The Palm window contains
`curb-park-bin-ib-palm-3-0-0`.

Current main `6766b9a136a20c8205248531531b6d0b7235416c` does not include
this route-specific rehearsal. From an isolated checkout, run:

```sh
node --test --test-concurrency=1 frontend/tests/regional-garage-trip-route.test.mjs
node --test --test-concurrency=1 frontend/tests/{regional-garage-trip-route,unified-land-stream,unified-sector-packaging,world-garage-resume}.test.mjs
```

This is an offline migration and streaming fixture. It does not establish
moving wheel contact, chassis clearance, a native two-player crossing,
parking, quit/reconnect, staging or physical-device acceptance. The native
replay owner still runs 184 → 188 first and the distinct 3448 → 3518 tie
second. After both gates and forward progression pass, World Core uses the
same stock BRZ from the original garage spawn for the driven trip and restore.

### First district trip · full Bay Loop sector-window rehearsal

On parent `d1525b60c48dc22453a3a63f5ecfc501d51445f4`, Independent
Validation supplied the directed Downtown → Coronado Bridge → village →
Silver Strand → Imperial Beach Palm path and the I-5 return. World Core now
rehearses those same installed navigation lanes through two independent
sector readers. The outbound reader follows 165 lanes across seven cells from
`s_0_0` to `s_1_3`. The return reader follows 39 lanes across five cells from
`s_1_3` to `s_0_0`. At every lane midpoint, the active window retains exactly
one copy of that lane's road owner, stable `binational_practice` identity and
the same source archive digest. Moving one reader does not change the other's
snapshot.

Current main `1875a7def1ab1ad7ddf7a71ff6cb90f778ef39d3` does not contain
the unified-sector preparation and resume tools used by this active draft.
From an isolated #520 checkout on Node 24, reproduce with:

```sh
node --test --test-concurrency=1 frontend/tests/regional-garage-trip-route.test.mjs
node --test --test-concurrency=1 frontend/tests/{regional-garage-trip-route,unified-land-stream,unified-sector-packaging,world-garage-resume}.test.mjs
```

This is offline streaming and ownership evidence. Independent Validation also
reports 22 centerline samples outside the three tested firm ribbons at the
Coronado Bridge exit, lanes 4600 → 4602. That is a Road Integration native
wheel/chassis gate and is not counted as World Core acceptance. The long
original-garage replay remains held on 184 → 188, 3448 → 3518 and native
forward progression. After those gates, World Core owns the same-player and
BRZ drive, parking, quit/reconnect restoration and two-player sector crossing.
