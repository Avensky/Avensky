# World design: a shared, living city

## Direction and status

**Ordinary play happens in a shared world.** Players remain visible while driving, working, questing, meeting NPCs, and developing NPC romances. Other players can arrive first, claim an available objective, occupy an interaction, or change a shared event. Waiting for an actual respawn or another opening is normal gameplay. Do not automatically create private objectives or move a player into an empty copy to avoid this competition.

This direction supersedes earlier proposal language that placed every quest, outage, race closure, or crime encounter in a personal scene. Use a limited instance when its authored requirements genuinely cannot coexist with the public world, including an earlier story version of a place. The private Garage remains the established personal entry room.

These are implementation instructions for future work, not a claim that the described systems are live. The inspected repository baseline is `f69272f79491e07dbc1e5a1006819ee79676b474` on December 1, 2026. Follow [AGENTS.md](../AGENTS.md), [the menu guide](MENU_DESIGN.md), [story progression](STORY_PROGRESSION.md), [quest authority and rewards](QUEST_PIPELINE.md), [character creation](CHARACTER_CREATION_PLAN.md), and [the world roadmap](WORLD_ROADMAP.md).

## Continuous geographic world

The [December 13 owner checkpoint](world-builder/single-world-staging.md) binds
current production-directed work to the existing San Diego–Baja world with
Barrio Logan. Local authoring copies are proposed updates. Final acceptance
must identify the actual staging room and effective saved document as well as
the deployed source; a compiled map or model inspector alone cannot establish
what an existing saved room is running. Freeway connectivity and elevation
continuity precede new railroad expansion. The proposed Logan house/garage is
part of this same geography, not a new world or an assigned spawn.

The [Infinite City streaming contract](world-builder/infinite-world-streaming.md),
reaffirmed by the owner on December 13, governs the single San Diego–Baja world.
Total authored content is separate from per-sector admission and the active
physics/render/network working set. Reuse the U4 ownership, revision and
readiness contracts; native collision residency and partitioned authoritative
storage remain implementation milestones. Streamed sectors and reusable asset
instances are internal organization within the same shared world. They do not
change the public-room and justified-story-instance rules above.

## Verified foundations

| Foundation | Evidence and present boundary |
| --- | --- |
| Garage to Harbor | [Staging Open World](STAGING_OPEN_WORLD.md) documents the shared Harbor Gate room, arrival pads, admission confirmation, parked BRZ, and visible walkers. [The menu guide](MENU_DESIGN.md#moving-through-the-garage) requires one authored garage and a confirmed destination before revealing gameplay. |
| Common simulation | The staging guide describes vehicles and walkers using the same room simulation and static colliders. The [world module](../avenlab-server/src/world/README.md) owns validated map/collider loading and setup snapshots. This is a foundation for shared encounters, not evidence of a complete quest simulation. |
| Editable transport | [Driving lanes](../frontend/src/navigation/lanes/drivingLanes.ts) distinguish road and trolley transport, direction, elevation, and blocked connections. The documented test driver and clearance checks do not establish live multiplayer traffic. |
| Contacts | [Social menus](../frontend/src/game/social/README.md) document four contacts and a local relationship book. In-world interaction points and server-owned relationship records remain next steps. Preserve existing contact IDs. |
| Persistence | [The database writer](../avenlab-server/src/social/database.rs) commits profile and social state together. Extend this boundary through explicit migrations; do not introduce another login or parallel progression database. |
| Remaining scope | The staging guide explicitly lists timed races, multiplayer traffic, passenger trolley service, and home ownership as future work. Public NPC schedules, objective claims, respawns, and historical story instances are also proposed here. |

## Make one block feel inhabited

Begin with the garage approach, Inez's workshop, the race gantry, and one social stopping place. Give each NPC a stable identity, a server-owned location and activity, reachable travel segments, opening hours, and a small schedule with exceptions. A shopkeeper can open the shutters, serve visitors, inspect a car, take a break, and close. Display a useful destination or return window when an interaction is unavailable.

Schedules must respect travel time, road closures, occupancy, and the actor's current interaction. An NPC should not teleport to a distant appointment while someone is speaking to them. Resolve a blocked route through a known alternative, a delayed arrival, or a visible cancellation. Use authored fallback behavior before introducing autonomous planning. Evaluate distant schedules at coarse intervals; detailed local animation is a presentation of that shared state.

Use an authoritative world clock for day/night, shop hours, shifts, and night meets. Players in the same room see the same time and weather state. Define how schedules recover after restart and missed windows; a personal quest must not change the public sky or advance everyone else's day. An earlier-night story scene can use the limited historical-instance rule when its timing truly cannot coexist.

Make change visible through a repaired customer's car, deliveries arriving, shelves filling, workshop shifts, recurring race participants, and a shop reopening after a community event. Personal trust can unlock a conversation or job offer without privately rebuilding the shop. Durable public business changes require an explicit shared event outcome. Do not let one player's local dialogue response silently relocate a shop for everyone.

Keep people recognizable across sessions. Record which changes belong to the public city, current room, or individual career, and expose only the relevant state to each client. Larger business growth and neighborhood automation can build on this first functioning block.

## Choose the smallest necessary scope

| Scope | Appropriate uses | Required behavior |
| --- | --- | --- |
| Public room | Ordinary NPC activity, available jobs and items, shared patrols, public encounters, scheduled meets, temporary closures | Everyone in that room observes the same relevant actor positions, collision, availability, and event outcome. Joining a quest does not hide nearby players. |
| Persistent city | A completed community project, changed business operation, published road revision | Define the owner, persistence, and propagation across compatible rooms. A transient room event must not accidentally rewrite every city's state. |
| Career | Quest stage, relationship history, dialogue eligibility, choices, money and ownership | These records determine credit and permitted actions; they do not create contradictory physical worlds inside one room. |
| Limited presentation override | A personal objective marker, remembered dialogue variant, nonblocking keepsake | Keep other players visible and preserve common geometry and actor state. Never hide an occupied NPC or claimed item to make it appear available. |
| Explicit story instance | An earlier era of a location, incompatible destruction, a tightly staged scene requiring a different physical state | Declare the reason, version, participants, entrance, exit, and reward policy. Return to public play afterward. Run current server code with versioned content. |

A public race may temporarily close a road for everyone in its room when its event rules announce the closure and provide supported access. A shared encounter may change patrols or interrupt a workshop. Classify the event before authoring it; do not use a client quest flag to install different barriers for adjacent players.

Historical instances reproduce earlier *story content*, not obsolete executable builds or old security rules. Select compatible map and narrative data under the current runtime. Party members join only when the scene supports their story state and participation; describe assistance and reward eligibility before transferring them. Replay must not restore already-spent money or duplicate first-time rewards.

## Public NPCs and personal relationships

Maintain one authoritative public NPC actor per defined location or schedule assignment. Persist each relationship against the career and contact IDs, following the existing [character ownership model](../avenlab-server/src/social/model.rs) and [onboarding identity rules](PLAYER_ONBOARDING.md). The same Inez can recognize two different players differently while remaining one visible person in the workshop. Do not duplicate her beside herself, erase other visitors, or move every conversation into a private room.

Reserve a conversation **turn**, not permanent ownership of the NPC. Acquire a bounded server reservation when a valid nearby player activates the interaction. Opening a menu elsewhere grants no reservation. Publish a simple busy state and expected availability; use a visible waiting policy for a service counter where appropriate. Release the turn on completion, cancellation, leaving range, or lease expiry. Repeated input cannot renew a lease indefinitely. Keep ordinary dialogue brief enough for public use.

Declare interruption boundaries in the interaction definition. A player arriving earlier can take the available turn; an announced public event can interrupt an interruptible exchange. A short committed response or animation can finish before yielding. A passerby pressing Talk does not rewrite another career's relationship outcome. If an exchange ends early, save only acknowledged choices and resume from a valid boundary when the NPC is available again. The city continues while an inspector is open.

Romantic outings and affectionate interactions can occur publicly. Nearby players see the participants and appropriate world gestures; relationship history, private text choices, and unbroadcast conversation content remain scoped to their audience. Public visibility does not require publishing someone's complete relationship record. NPC romance is per career by default, rather than a permanent exclusive claim over an NPC for the entire server. Apply the contact's authored preferences within that relationship history. Player-to-player romance continues to require acceptance by the people involved.

Reuse the same contact IDs for Contacts and world visits. The existing device-local book is not sufficient authority for campaign gates. Migrate it deliberately before enabling durable relationship rewards or story prerequisites; do not treat an edited local value as proof of a completed public interaction.

## Contested objectives and real respawns

Author every objective's availability policy. Examples include a single public part to collect, a limited courier opening, a repeatable workshop task, or a cooperative public event. State whether credit goes to the first valid claimant, participating contributors, a registered party, or everyone satisfying an explicit event rule. Shared participation does not automatically entitle every observer to a reward.

For a claimable objective, the server checks eligibility, location, current availability, and objective generation, then atomically records the winner. Server-accepted claim order decides close requests; do not promise identical latency. A client button press or an accepted quest is not a reservation unless the authored contract explicitly says it is. Publish the claim promptly so other players stop seeing an available target.

Another player may deliberately reach the target first and interrupt someone's intended run. The losing claimant receives the actual result: already taken, next availability, or event ended. They can wait, pursue another activity, or return later. **Do not grant a consolation copy, instant respawn, automatic shared credit, private target, or automatic room transfer.** A necessary campaign step can remain pending until the next public opportunity without losing previously earned progress.

Persist each repeatable object's generation and authoritative next-available state. Define whether respawn follows elapsed server time, a schedule, or completion of a shared event. Reconnecting, changing devices, reloading the page, or moving between rooms must not reset a personal claim cooldown or repeat a reward. Restart recovery must restore availability coherently; the UI reads the server's state rather than manufacturing its own timer.

Fairness means explicit rules and reliable arbitration. Validate range, occupancy, generation, and stale requests; record claim and award identifiers together. Any per-career repeat limit or reservation expiry belongs to the published objective rule. Do not silently grant priority because a player lost the previous race to an item. Measure actual contention and waits, then adjust supply or schedules if needed while preserving public competition.

Competition over availability does not add unsolicited PvP, permit removal of another player's earned possessions, or activate duel damage. Keep combat permissions separate from objective claims. Public quest actors can affect a room through authored event rules; passive bystanders are not automatically enrolled in a combat mission.

## Room compatibility and travel

All participants in one room must agree on its simulation-relevant map revision, collision, dynamic closures, and actor state. A visual quality setting may simplify rendering; it cannot open a solid wall or remove another player's vehicle from authoritative collision. A per-career story version that requires incompatible geometry belongs in an explicitly different room.

Define admission compatibility using city/map identity, content revision, runtime protocol, and any narrative variant. Before a transfer, reserve destination capacity, confirm the permitted character and vehicle, and retain a recovery path. Commit the handoff once, release only reservations created by that attempt, and reveal the destination after its accepted state has drawn. Follow the existing garage handoff rather than inventing a second garage.

Reconnection first attempts to restore the same valid room, participant identity, and acknowledged quest checkpoint. Expired conversation leases and lost public claims remain expired or lost. If a revision was retired, use an explicit migration or safe arrival in a compatible public room; do not silently replay a first-time grant. Do not strand a player because an expansion asset is temporarily unavailable.

Record a return destination for historical scenes, competitions, and city travel. If the original room is full or gone, offer a compatible public destination and explain the change. Keep the career, owned vehicle, and meaningful location context. Queue cancellation, declined invitations, and failed admission must leave the current public presence intact. Concurrent hub matchmaking remains proposed in the staging guide and needs its own tested lifecycle.

## Home-region geography and authoring

The complete vanilla region includes Harbor Gate, Quayside Circuit, Harbor Exchange, Aster Ridge, and Lake Aster. Preserve the recognizable gantry, workshops, quays, and garage approach as the city grows. Ridge deliveries, the AE86 story, the FR-S lake circuit, and the GT-R/Charger rivalry belong to vanilla; their vehicle assets and handling need separate verification. Later cities expand that complete game as described in the roadmap.

Build transport as connected surfaces: ground streets, curved viaducts, ramps, mountain bores, underground passages, and trolley corridors. A bridge above a road is not a junction. Specify transport mode, elevation, direction, clearance, and entry point for each mission destination. Trolley geometry and lane support do not establish passenger service; stops, boarding, schedules, capacity, and recovery need implementation.

At tunnel portals, verify visible openings, road support, lining, collision, light transitions, and the route through both ends. Lake routes need supported barriers and readable shore edges. A closed span may legitimately disconnect the circuit: choose a validated alternative or suspend the event until it reopens. Do not force GPS through an absent crossing.

Neighborhood generation must respect road access, sidewalks, entrances, reserved plots, transport clearance, and supported ground. Keep placed buildings editable with stable identities. Public housing exteriors and parking can remain in the shared neighborhood; access-controlled interiors are a justified separate scope. Ownership, decoration, and visitor permissions need server records. Scarce-plot or upkeep rules must preserve possessions and a usable fallback residence; playing in another city counts as activity.

Use the existing [world editor ownership boundaries](../frontend/src/worldBuilder/README.md). The proposed complete publication contract is:

1. Edit the source layout with stable placement and route IDs.
2. Derive visible geometry references, collision, driving/trolley lanes, spawn and arrival points, map display data, and quest anchors from that revision.
3. Validate direction, elevation, clearances, closures, NPC routes, objective reachability, and supported arrivals against the same artifact set.
4. Test the candidate in an explicit editor/test room; publish compatible artifacts together, then admit live rooms to that revision.

Existing entry points include [build-harbor-gate](../scripts/build-harbor-gate.mjs), [build-driving-map](../scripts/build-driving-map.mjs), [build-highway-lanes](../scripts/build-highway-lanes.mjs), and [sync-world-builder-map](../scripts/sync-world-builder-map.mjs). Regenerate measured road or placement collision when source assets change, following the world module guide. Do not hand-edit generated catalogs. Browser drafts are not installed worlds. Automatic quest-anchor validation and coordinated publication remain work to implement.

## Authority, budgets, and controls

Keep availability, schedules, claims, leases, collision, relationship milestones, and rewards server-owned. Use bounded event records and explicit migrations; save durable outcomes atomically with their deduplication identifiers. Shared world simulation must not depend on an observer keeping a browser tab open. See the quest pipeline for transaction and recovery contracts.

Use **AvenBits (AVB)** for the game's economy and Bitcoin-inspired currency identity. The existing serialized `cash` balance and receipt amounts retain their values at 1:1; match Credits remain unchanged. AVB follows the stable character career through room changes, historical scenes and later cities. A public job may grant separate eligible recipients their own recorded rewards without exposing their balances to bystanders. Follow [the economy plan](STORY_PROGRESSION.md#everyday-avenbits-and-existing-credits) and [quest transaction contract](QUEST_PIPELINE.md#5-commit-outcomes-and-rewards-atomically) when expanding this balance. Future store bundles use validated purchase grants through the same persistent authority; purchases and business services remain planned.

Budget active NPCs, path searches, traffic, conversation turns, snapshots, and local visual detail per room. Use distance and relevance to reduce update frequency without changing an objective's availability or hiding nearby competitors. Share schedule and route data; wake detailed behavior as needed. Follow the [separate simulation, asset, and browser budgets](SCALING_ARCHITECTURE.md). Measure server tick duration, network bytes, client frame time, memory, and join latency with two players before expanding the crowd. The documented 60 Hz simulation and 15 Hz walker updates are current architecture details, not a promise of unlimited population.

Reuse controller focus, Back behavior, shared buttons, safe areas, and 44 CSS-pixel touch targets from the menu guide. Show concise states such as Busy, Taken, Returning, and Join, with a clear current objective. Opening dialogue must release unintended driving inputs without pausing the room. Test keyboard, controller, phone portrait and landscape, reduced motion, and delayed network responses.

## First implementation gate

Prove one public block with two players before multiplying systems. Both players must see each other approach the same NPC, wait or converse, compete for one objective, observe its unavailable period, and claim its real respawn. Verify separate relationship progress, one reward per eligible claim, lease cleanup after disconnect, and unchanged public collisions across different quest stages.

Then prove one justified historical scene: compatible party admission, current runtime with earlier narrative data, interruption and reconnect recovery, and return to the shared Harbor without duplicate rewards. Exercise a blocked bridge, edited tunnel, full destination, retired content revision, and two devices. Record code checks separately from browser, controller, physical-phone, and performance evidence. A design document or successful build alone does not establish these behaviors.

## Driving routes and reserved parking

[World Builder](../frontend/src/worldBuilder/README.md#summit-crossing-and-modular-transport) derives lanes from the road surface inside a tunnel or on a bridge. At Harbor Exchange the ramps turn onto the supported side of the viaduct. The lower route stays separate. The [live GPS](../frontend/src/ui/Minimap/README.md#live-driving-routes) excludes destroyed decks and stops routing over both lift leaves as soon as a raise command arrives. Routing resumes when both leaves settle intact.

In a non-repeating Free Drive world with marked bays, park a supported road car facing in or out. Open **Game menu → Drive → Parking → My bay** and choose **Reserve this bay**. Each profile can hold one exclusive reservation per world. Another car can still physically block the space.

- **Route to my bay** sets a personal GPS destination at the saved level. Follow the aisle and park manually.
- **Return car to my bay** moves the current car after you stop with all four wheels grounded. The [server](../avenlab-server/src/server/parking.rs) checks the current world and revision, vehicle fit, floor support, hazards, vehicles and pedestrians. A blocked return leaves the car in place.
- Use **Move reservation here** from another free bay, or **Release my bay → Confirm release**. The server saves the bay ID across reconnects and restarts and resolves its pose from the current map. Preserve IDs when editing. Saving a world with a deleted bay removes its reservation.

Run `cargo test --locked --manifest-path avenlab-server/Cargo.toml parking -- --include-ignored` with Node 24 and frontend dependencies installed. The [server tests](../avenlab-server/src/server/tests/parking.rs) cover competing drivers, stale requests, blocked spaces and SQLite restart. The generated fixture checks BRZ placement and four grounded wheels at all 64 bays on two decks with forest seed 41. Live two-client and phone checks are still needed.

## Detachable roadside rails

World Builder and the room server fit independent panels along the same measured paths. The 22 BridgeSet and tunnel profiles in `avenlab-server/src/assets/models/rail-runs.json` pair deck coordinates with material and height filters for the matching private art revision. The 28 highway paths in `highway-rails.json` come from the asphalt outline and deck triangles. Regenerate them with `node scripts/build-highway-lanes.mjs` and verify with `--check`. Keep the original licensed files private.

- Place a supported road or bridge normally. Moving, rotating or scaling the parent also moves the panels. Picking a fitted panel selects its parent. Summit Crossing retains its individually editable bridge shoulders and parking rails.
- One straight span fits panels up to 3.6 m in plan. The server assigns each one a separate impact body. The editor stores the parent, so runtime pieces do not inflate the save or revision. Validation budgets up to 4,096 fitted panels within the existing shape limit.
- Bends, returns, caps, terminals, metal barriers and parking rails use the same vehicle impact rules. Structural walls, piers, decks and curbs stay in place. Explicitly disabled destruction remains disabled. A glancing touch should leave the rail standing.
- The room tracks damage by panel ID, with a tile prefix on repeated maps. Streaming the area back in restores the gap. Debris is a brief client animation. It does not add a second physics body or persist between rooms.

The dashboard and expanded map mark nearby broken guardrails with amber triangles. Both use the fitted panel coordinates, group adjacent gaps and suppress warnings more than 3 m above or below the driver. Fitted panels and lamps leave the lane graph intact. Authored obstacles and moving bridges still affect navigation.

Run `AVENSKY_TEST_GAME_BIN="$PWD/avenlab-server/target/release/avenlab-server" node --test deploy/staging-access/rail-drive.test.mjs` after a release build. Two temporary accounts drive BRZs in one local saved world. The first breaks the middle of three panels. The second reconnects while the first remains and drives through the opening. Check the visual transition and performance separately on staging devices.

For acceptance, run the placement workflow and `cargo test --locked --manifest-path avenlab-server/Cargo.toml rail`. Drive into a single panel on a bend, ramp, bridge and parking deck. Check both sides of the opening in art and collider views, approach from a second client, then leave the area and return. Check that adjacent rails still stop a car, the road supports its wheels, and a parallel pass does not detach an entire run. On a repeated map, inspect the same panel in a neighboring tile. Recheck all visual detail levels on desktop and phone when replacing the source meshes.

## City Parcels

Open **Generate → City Parcels** to create a new project beside your current one. Choose 8, 12 or 16 storefronts and a mix. Select **Exchange** for a street start or **Basement** for the lowest garage level. B1 gives 64 spaces including the street deck. Adding B2 gives 96. Follow the gold connector south to Civic Center. The original Downtown Circuit remains a separate timed lap.

For the photographed asphalt, covered parking decks, tunnel lining and airport scenery, install the private [transport pack](../frontend/src/worldBuilder/README.md#detailed-transport-scenery) on the reviewing browser. The fitted garage reuses sections of the broad single-storey model on the generated decks. The deck heights, ramp geometry, lane graph and saved return poses stay authoritative. For a clearance check, drive from the Airfield gate straight across the inlet, then follow the downtown road through the Exchange tunnel. Check the open-roof and covered levels separately. Aircraft and boats remain parked.

**Grid** keeps the original intersections. **Diagonal** runs Arcade Boulevard 17° west of the grid across two blocks. Four trapezoidal sidewalks follow the curb. The 15 additional apartment and office buildings use simple solid cores, varied roof finishes and shared windows. They consume no private model slots. The angled street uses the existing downtown and parking connections.

Run `node scripts/survey-exchange-frontages.mjs /path/to/Exchange-Streets.zip` to repeat the private survey. It measures the area of vertical surfaces on each local grid and projects every vertex onto the street normal. On the seven-unit pack the nearest exterior sits 7.01 m from the boulevard curb. Arcade itself has 8.65 m clear. These distances include protrusions and paving, before adding street furniture. The 17° alignment fits Arcade’s western frontage. Foundry and Mercantile have mixed wall angles. They keep their joined geometry.

The Exchange Avenue district has seven blocks. Expand a block in the hierarchy to move its sidewalk, individual fixtures, shop or building. **Furnished** plants 44–52 trees and places the Downtown streetlights with their poles on the sidewalk and their arms over the road. Cafés and bakeries get seating, bookshops get newspaper boxes, and each retail block with a record shop gets one food cart. The original Downtown placement study has 11 tables with two chairs and two with four. Exchange uses the measured median spacing, 0.96 table widths from seat center to table center, with four seats on selected wide frontages. Benches, stone beds and bins line the other blocks. **Clear** leaves the sidewalks open. Both layouts keep eight marked crosswalks and the same streets. Shops have striped awnings, cornices, door hardware, names and four kinds of window display. These are procedural exteriors. The earlier commercial shop assets are separate.

The default layout gives Crown West, Crown East, Flatiron North and Flatiron South their own pivots and collision shapes. Walk between the towers or through the new passage across Flatiron. The Crown split divides shared paving. Flatiron has masonry backing behind its exposed ends. Foundry, Mercantile and Arcade still contain adjoining buildings. Check their individual roof edges, shop entrances and walls before separating them further.

**Load parcel ZIP** verifies a private pack locally. Select the original file without extracting or recompressing it.

- Use `Exchange-Streets.zip` for the seven-unit layout.
- Use `Exchange-Parcels.zip` for the earlier five-unit layout with joined Crown and Flatiron. Loading it before creation also selects the older building arrangement.

The detailed meshes follow their units when moved, rotated or scaled. At most two nearby groups display full textures at once. Climbing above the roofs also releases them. Detail mode adds asphalt aggregate, wheel paths, concrete joints, curbs and broadleaf street trees. Low detail keeps simplified tree crowns and basic surfaces. Distant buildings, unmatched pieces, low detail and clients without the archive use simplified geometry. **Inset walls** toggles the earlier repairs. The new Flatiron end walls stay in place. **Remove pack** restores simplified buildings. Reopen the panel to reattach the matching ZIP to an existing project after a refresh. This leaves the saved layout intact. Every client uses the same collision shapes and lanes. The exported map and the server receive no model data.

### Survey and repair a private city source

The Downtown props export batches ten tanks into nine mesh nodes. A drain extends below each tank’s four feet. Use the original placement index and a building export sharing the same source axes, scale and origin. From the repository root, install the frontend dependencies and run:

```sh
node frontend/scripts/survey-downtown-rooftops.mjs --props DowntownObj_Props.runtime.glb --buildings city-2x2-step1-materials.glb --same-source-frame
```

The report checks the triangles at each pad and its centre. Signed gaps use original GLB world units. Positive values measure clearance above the surface. The four-block buildings cover two tanks. All four feet on both tanks intersect the named roof. The other eight require corresponding building exports. Treat an unrecognized material, partial coverage or absent surface as an item to inspect.

To seat these two individual tanks on their measured roofs, run:

```sh
node frontend/scripts/seat-downtown-tanks.mjs --props DowntownObj_Props.runtime.glb --buildings city-2x2-step1-materials.glb --same-source-frame --tank WaterTank_008 --tank WaterTank_012 --out-parent .
```

The command creates a new directory with the corrected GLB, matching placement index and before/after contact report. It requires a separately movable static mesh for each selected tank and verifies every foot against the corrected export. The original private assets stay in the artist’s workspace.

For a missing host in an assembled Blender scene, install [Avensky Rooftop Survey](../scripts/blender/avensky_rooftops.py) in Blender 4.3. Select individual tank meshes or their parents. Under **Avensky → Rooftop survey**, set **Block buildings** to the actual architecture for that block, set metres per scene unit, and choose **Check selected tanks**. Read multi-tank results in the Text Editor. For an empty site, mark its available footprint with a level cube Empty centred at street height. Keep the lot clear of streets, doorways and reserved routes. Set **Clear parcel** to the Empty and **Donor building** to a collection containing a complete building with a roof. **Fit linked building on parcel** centres the donor beneath the selected tank, limits vertical scaling, checks existing architecture bounds and requires roof contact at all measured points. The host stays editable as a collection instance and supports Undo. Use the existing **Inset walls** and **Party_Walls** for incomplete building sides. An artist’s proposed host in Blender needs separately reviewed collision geometry before it becomes a drivable-map object.

## Regional Drive

Choose **Generate → Regional Drive** and start at Downtown, Airfield or Alpine. Cross the checkered line on Civic straight to begin the 7.14 km tour. Drive through Exchange tunnel and the Market bends, then turn onto Ridge Parkway at Hotel row. Complete the Alpine circuit, follow Sound Viaduct around the bay and drive the Airfield circuit. Exchange Avenue brings you back to the line. A single connector closure suspends the timed tour while GPS can route through the third district. Earlier saves retain their out-and-back course.

Each district has a two-level garage with 64 return bays. Downtown includes its basement. Airfield and Alpine have upper decks. The 192 bays use separate IDs so a reserved return places the car on the correct floor. The optional trail loop east of Exchange Avenue links Bluff Dirt Trail, Shoreline Drive and Sand Dunes.

The generator reuses each district’s alignment and opens the approach junctions. It cuts a bench into the eastern ridge and splits the marina wall at the bridge landing. The new crossing follows a 420 m radius arc and rises 11 m. Both edges have independently detachable rail panels. The standalone projects stay independent.

Roads, terrain, intersections, buildings, ramps, storm closures and collisions remain part of the shared map. Facade trim, terminal details and forest scenery appear near each district. Detail loads 235 m out from its bounds and releases 100 m farther away. The 200 × 120 m Exchange Avenue site adds an optional model with a 200 m entry and 300 m exit distance. The low detail setting and collision view use the simple buildings. Local detail never changes GPS or server physics.

### Local block review

Use **Load local GLB** before creating the project or reopen the generator while working in it. Only the measured Drive and Studio exports pass the file size and digest check. The file stays in memory for this tab. No upload or shared save contains its contents. After a refresh, load it again. **Inset walls** toggles a separate backing layer for visual comparison. **Remove model** restores the simple buildings.

The detailed model is for exterior review. The collision volumes approximate clusters and leave the main avenue and crossing clear. Doorways, shop interiors and individual building separations need further work. Keep private model files and textures out of the public source tree.

### Regional checks

```sh
(cd frontend && node --test --test-concurrency=1 tests/world-regional.test.mjs tests/world-workspace.test.mjs)
cargo test --locked --manifest-path avenlab-server/Cargo.toml parking_spiral_regional -- --ignored
```

Verify both directions, all three starts, the tour and closure behavior. Check the local block at street level with walls off and on. Measure load latency, memory use and sustained frame time on target devices before enabling any detailed model by default.

## Downtown Circuit

**Generate → Downtown Circuit** previews an independent Free Drive project. **Basement** starts both cars on the lowest selected floor. Follow the up arrows around the open well, exit the Civic Center and turn right onto the straight. **Starting grid** places both cars before the checkered line. The street deck plus B1 gives 64 spaces. Adding B2 gives 96 and lowers the garage start to 8 m below the street.

**Previous mix** and **Next mix** vary the footprints, heights and facades of 87 buildings across 12 editable districts. The seed appears beside the space count and in the project name. Each lot has its own stable ID. Streets, garage, park, lighting, sidewalks and crossings keep their placement. Generation uses reserved strips in this plan. It leaves existing projects and Harbor untouched.

The preview measures 1.64 km along the centerline. The bound driving lane measures about 1.63 km. Follow Civic straight into the Exchange tunnel, then drive through the Market bends and along Hotel row. Two 120 m approaches descend and climb at less than 8% grade. The 96 m covered section runs 7.6 m below two surface streets. Twelve breakaway posts each power a pair of ceiling strips. Rain shelter follows the actual deck and tunnel ceiling.

GPS can use the cross streets or the upper promenade. The lap requires every numbered perimeter piece and the start junction in order. Closing the tunnel removes the lap while the surface detour stays available. This is a driving route with an editor preview. It has no competition timer or race rewards.

### Downtown checks

```sh
(cd frontend && node --test --test-concurrency=1 tests/world-downtown.test.mjs tests/world-workspace.test.mjs)
cargo test --locked --manifest-path avenlab-server/Cargo.toml parking_spiral_downtown -- --ignored
```

The server test requires Node 24. It imports the exported two-basement map into a room, sweeps the car in both directions, checks both garage departures, the B2 approach, the upper crossing loop, a surface detour and all 96 BRZ returns. Use a device drive to assess cockpit sight lines, steering feel, tire contact at speed and frame time.

## Airfield Circuit

**Generate → Airfield Circuit** creates a separate waterfront Free Drive project. Choose a three-level garage with 96 spaces or a five-level garage with 160. **Rooftop** starts both cars in the aisle facing the spiral. Follow the down arrows to the green street level, leave the garage and turn right at the T junction. **Starting grid** places both cars behind the terminal gantry, facing the checkered line.

The preview traces 1.52 km along the road center. The lane through the bends is about 1.50 km. Eleven radiused corners join the terminal straight to the marina, a 9 m viaduct above the inlet, and the hangar bends. The crest and shoulders follow the same alignment as the road. Red and cream edge markings identify the inside of each bend. The parking drive is a spur. A closed spur leaves the lap open, while a missing bend or blocked junction stops circuit guidance.

The terminal, static aircraft, tower, docks, moored boats, skyline and fifteen Grass Creator patches are editable. The garage keeps its individual floor groups. Water occupies the opening between terrain grids. There is no global floor above the channel. The aircraft and boats are scenery. This project adds no timed race, traffic service or change to Harbor.

### Airfield checks

Run the following commands with Node 24 and the frontend dependencies installed.

```sh
(cd frontend && node --test --test-concurrency=1 tests/world-airfield.test.mjs tests/world-workspace.test.mjs)
cargo test --locked --manifest-path avenlab-server/Cargo.toml parking_spiral_airfield -- --ignored
```

The browser tests cover both garage heights and both starts, the WebSocket message budget, grass and water support, route closures, bay access and both editor driving profiles. The native fixture applies the exported map to a room, sweeps the two travel directions and both rooftop departures, checks a return to the roof and tests all 160 BRZ returns. Check the cockpit view, traffic at the merge, frame time and tire contact over the crest in a physical-device drive before accepting handling.

## Alpine Circuit and scenic roads

[Generate a mountain loop](../frontend/src/worldBuilder/README.md#alpine-circuit-and-scenic-roads) in its own non-repeating Free Drive project. Seed 41 has about 2.20 km of road centerline and a 34 m crest above the bridge. The driving line is slightly shorter. A 240 m measured viaduct leads into 465 m of entrance, bore, evacuation section and exit. The skyline road closes the loop through a pit junction. A separate turn serves the garage, so the lap never requires a parking maneuver. The seed changes the return leg and planting while preserving the measured sockets and bay IDs.

New Alpine projects double the longitudinal scale of both 105 m entrance placements. The 6.18 m drop, width and level central pieces stay unchanged. The lane, art transform, collision ribbon and fitted rails use the same placements. This also stretches visual details along the tunnel. Check private close-up art separately. The cover follows the two 120 m approach slots. Each light row has 19 strips at 12 m spacing. The two halves of each valley bank share one row to fit the editor’s 512 m limit. Existing saves and Summit Crossing keep their original dimensions.

The pavement, lane edges and breakaway runs use the same alignment. Each stripe ends at the intersection of its two offset lines with 2 cm of overlap per end. The rectangular floor reaches the longer outside edge. Recover lane sockets from the original span and the fitted slab’s actual gradient. The slabs remain planar, so a small height difference can remain across a sloping bend. The terrain grid supplies visible ground and solid triangles, with open slots for the portals and a roof above the bore. Trees and rocks are decorative. The water is visual. The lane inspector, GPS and export bind the circuit to the authored start stripe and ordered road IDs. A broken itinerary should report a disconnection. Rebuilding it must never silently shorten the course.

Run the focused checks from the repository root with Node 24 and frontend dependencies installed.

```sh
(cd frontend && node --test --test-concurrency=1 tests/alpine-circuit.test.mjs tests/world-pine-lod.test.mjs tests/scenic-road.test.mjs tests/terrain-cuts.test.mjs tests/driving-lanes.test.mjs tests/live-driving-map.test.mjs)
ALPINE_TEST_SEED=41 cargo test --locked --manifest-path avenlab-server/Cargo.toml parking_generated_alpine_circuit -- --ignored
CARGO_PROFILE_TEST_OPT_LEVEL=2 ALPINE_TEST_SEED=41 cargo test --locked --manifest-path avenlab-server/Cargo.toml server::tests::alpine -- --ignored --nocapture
```

The parking fixture imports an editor export and checks the driving corridor, static tire support, both spawns, ramp access and all 64 BRZ returns. The final command runs four driving checks. The optimized test profile speeds up the full simulation.

- The full-throttle run requires four tire contacts at every tick from the red spawn through 10 m past the uphill socket. It must enter faster than 36 m/s and exit faster than 45 m/s.
- The paced run sends the BRZ’s pose to the same Fast lap controller used by the inspector. Only steering, throttle and braking control the car. All four tires must stay grounded at every 60 Hz sample through the viaduct and both portals. That four-contact requirement also covers the entire winding return. The test prints the first five misses with position and speed. After crossing the start stripe the car must stay within 1.2 m of the lane, reach the crest, finish the lap and leave the scenery intact.
- The reverse test uses the switchback layout, selects the other lane at the stripe and binds the road sequence in reverse. It starts the BRZ on the other side of the bridge.
- A separate BRZ hits the middle panel of a graded ridge rail at a launch speed of 10 m/s. The test checks the damage key, the gap and both adjacent colliders.

On the earlier layout at `f2544cb`, the BRZ entered at 37.91 m/s and spent 29 ticks fully airborne on the descent. On the longer layout, seeds 0, 41 and 4294967295 entered at 37.91 m/s and exited at 49.93 m/s. All four tires stayed grounded throughout that run. The driver, suspension and tire settings are unchanged. The three paced laps kept all four tires grounded, reached 39.47 m/s and stayed within 0.15 m of the lane. The ridge eases into and out of a steady grade over 120 m. Across seeds 0 through 255 and 4294967295, the maximum sampled grade fell from 11.21% to 7.31%. At a 3.5 m lateral offset the calculated height mismatch at the bend joint stayed below 25 mm. These checks cover dry conditions with a single BRZ.

The inspector samples the directed lane by distance, estimates corner and vertical curvature, then works backward around the closed lap to account for braking distance and grade. The red zones estimate sustained braking from a standing start. The browser preview and server BRZ have different acceleration and steering models. Neither result certifies a speed for a human driver, another car or wet conditions.

### Outer ridges and planting

**Outer ridges** adds a separate district of eight solid grids. Each grid starts at an existing edge and extends 180 m outward in three bands. The generator preserves the original terrain, planting sequence, driving lanes, portal slots and return poses. **Open forest** retains a deterministic subset of 560 trees and rocks with the same IDs, positions, colors and sizes. Both switches default to off and only affect new projects.

With seed 41 and two decks, the expanded forest has 1,938 objects. The 180 m hairpin with rails at (45, 3, 10) takes it to 2,070, above the live editor’s 2,048-object limit. Choose Open forest to start with 1,618 pieces. The same cut then fits at 1,753. The server fixture checks the edited map’s admission, original lap and garage. The extra hairpin is a separate road cut and does not become part of the timed lap.

```sh
ALPINE_OUTER_RIDGES=1 ALPINE_TEST_SEED=41 CARGO_PROFILE_TEST_OPT_LEVEL=2 cargo test --locked --manifest-path avenlab-server/Cargo.toml alpine -- --ignored --nocapture
ALPINE_OUTER_RIDGES=1 ALPINE_TEST_HAIRPIN=1 ALPINE_TEST_SEED=41 CARGO_PROFILE_TEST_OPT_LEVEL=2 cargo test --locked --manifest-path avenlab-server/Cargo.toml alpine -- --ignored --nocapture
```

The expanded dense layouts passed on seeds 0, 41 and 4294967295. The open layout with the hairpin passed on seed 41. The BRZ kept all four contacts through each full-throttle crossing and paced lap, with a maximum lane error of 0.15 m. The fixtures also check all 64 bays and one rail impact.

### Auto Road and Grass Creator

**Connect → Auto Road** surveys a pair of map pins. Tap white then gold, or choose the active endpoint and adjust X and Z with the controller. Nearby open two-way road ends snap within 6 m. Turn snapping off to survey free terrain. Each operation needs pins 48–384 m apart and a resulting road at most 384 m long. Preview shows the chosen line and peak grade. Apply starts the next section at the exit.

The planner tries a direct alignment, lateral curves and mirrored pairs of hairpins. It samples the current rotated collision triangles, penalizes unsupported spans, caps grade at 12% and keeps the first and last chords level. It checks water, road crossings and solid obstructions, cuts unlocked land, adds dirt shoulders where needed and checks lane continuity in both directions. The fixed section has 9 m of road and 1.5 m shoulders. Use **Hairpins only** to require a pair of turns. Long crossings, tunnels, arbitrary junctions and imported mesh clearances still require separate authoring or inspection. A route preview does not certify vehicle handling.

**Generate → Grass Creator** plants a circular patch of trimmed lawn, meadow or dry grass. Choose 12, 24 or 48 m across and light or dense coverage. Each patch saves one movable, non-solid record. Roots follow the current terrain or the support floor. New pavement, structures and water mask covered roots. Grip comes from the existing ground material. One shared geometry batch uses a maximum of 3,072 candidate tufts per patch and 24,576 across the layout. More patches share that budget. No texture download or per-blade physics is required.

For a repeatable check, create **Alpine Circuit** with seed 41, two decks, forest, Switchback pass, outer ridges and open forest. Survey from X 110, Z −20 to X 110, Z 70. Apply the contour road, then preview a dense 24 m meadow at X 128, Z −10. Check the shoulder from the ground before saving. Undo twice to restore the original circuit.

Both tools preview the proposed document, preserve the active geographic group and commit one undo step. See the [circuit and garage studies](TRACK_AND_PARKING_REFERENCES.md) for the real-world references. Test the tools with the following command.

```sh
(cd frontend && node --test --test-concurrency=1 tests/scenic-road.test.mjs tests/terrain-cuts.test.mjs tests/world-workspace.test.mjs)
```

### Spiral parking structures

Open **Generate → Parking Structure**. **Airport** has five above-ground floors. **Downtown** has three above ground and two underground. Both fit 160 cars. Choose two to five above-ground levels including street and roof, then add up to two basements. Each level adds 32 bays and a 4 m height interval. The section view shows the colors of each floor, total capacity, roof height and number of turns.

- **Create separate project** opens Spiral Plaza with its own street, two approach spawns, planted edges and a central light well. The project uses local ground patches so there is no global plane across the basement ramps.
- **Preview at road end** finds clear, level, two-way ends on a standalone non-repeating layout. Leave a clear strip 68 m wide and 151 m long with Support ground on. With Support ground off, allow 140 m by 186 m for the landscaped site. Basements require the latter. The tool rejects occupied sites, disconnected lanes and placements exceeding 2,048 objects.
- Cycle through available ends and inspect the driveway in 3D. **Add garage** retains the map's spawns and groups the new site by floor. Undo removes the entire addition. Cancel leaves the document alone.

At the back of each aisle a level landing splits the two directions of a single spiral. Follow the colored bands to the roof or descend to B1 and B2. Closing a turn cuts access to the levels beyond it. [Reservation and return](#driving-routes-and-reserved-parking) use the existing Free Drive rules on the installed map. Building a draft does not grant a reservation or change Harbor.

Run the following checks with Node 24. The server fixture sweeps a car in both directions between the approach and each other floor, checks tire support and tries all 224 BRZ returns. Also drive the turns manually, check the cockpit camera at the crest and test two drivers meeting on a ramp on physical devices.

```sh
(cd frontend && node --test --test-concurrency=1 tests/world-transport.test.mjs tests/live-driving-map.test.mjs tests/world-workspace.test.mjs)
cargo test --locked --manifest-path avenlab-server/Cargo.toml parking_spiral -- --ignored
```

### Switchback pass

**Generate → Alpine Circuit → Switchback pass** selects a new return route for a separate project. The solver compares 48 combinations of road position, bend radius, turn location and rise on the west bank. It samples the two triangles of each terrain cell using the same diagonal as the renderer, rejects unsupported stations and grades over 9.6%, then scores cut depth and fill per metre. Fill carries a higher penalty to favor roads set into the slope. The map preview and creation use the same selection. This first version plans the generated Alpine return between fixed endpoints. It cannot route between arbitrary points on an edited map.

Three graded runs join two level 180° turns. The two end bends use 55% of the original climb to ease the downhill joints. The bank is reshaped before planting, then the normal terrain cutter clears the road and shoulders. Solid dirt embankments support the pavement above low spots. Two inner terrain columns are omitted to pay for the new terrain triangles. Forested peaks uses the open planting budget. The road, paint and fitted rails all follow the selected centerline. The existing lane builder and timer bind the full road sequence after export. Closing a required road invalidates the lap.

Seed 41 with two decks, forest and outer ridges uses 1,824 of the live editor’s 2,048 objects. The plan shows 2.82 km of centerline, a 44 m crest and a 9.6% maximum grade. Directed driving lines have different lengths because they run on opposite sides of the road.

Run this check with seeds 0, 41 and 4294967295.

```sh
ALPINE_SWITCHBACKS=1 ALPINE_OUTER_RIDGES=1 ALPINE_TEST_SEED=41 CARGO_PROFILE_TEST_OPT_LEVEL=2 cargo test --locked --manifest-path avenlab-server/Cargo.toml alpine -- --ignored --nocapture
```

At the original bend grade, the reverse seed 0 lap lost one tire contact for one tick on the north descent. After the road gearing update, seed 4294967295 also exposed brief contact loss on the uphill approach and final descent. Reducing lateral drift and easing the end grades kept all four tires grounded through all six paced laps with the revised gearing. Maximum lane error was 0.25 m. The same runs checked full-throttle portal crossings, a rail impact, editor admission, garage access and all 64 return poses. These are server simulation results. Check the turn views and frame pacing separately on physical phones.

### Alpine forest rendering check

Live groves of at least 32 pines share two instanced meshes. Near pines keep their 213 triangles, including grass. Distant pines use 30 triangles with the same crown height and instance tint. The switch distance depends on tree size and camera zoom, with a 20% return band. A change of level transfers the current wind displacement and fills the vacated slot from the end of its batch. Both meshes retain conservative bounds and cast shadows. Interactive editor picks use the original batch and stable indices.

Run the frontend Vite server. At each viewport, reload [the forest preview](../frontend/previews/alpine-forest.html) at `/previews/alpine-forest.html`. Compare `?detail=full` to the default adaptive view, then try `?outer` and `?outer&open`. Each run repeats 24 seed 41 ridge views with scenery hidden, shown, shown and hidden. Each pass skips six warm-up frames. Terrain, wind and distance updates remain mounted. The preview uses DPR 1 with no shadows, antialiasing, vehicles or other gameplay. Read the overlay or `pre[data-report]` for the 48 samples per setting.

With these changes applied to `039671c`, adaptive detail reduced mean scenery triangles by 74% for the same 789 pines and 91 rocks. Open forest keeps 503 pines and 57 rocks. Chromium 158 with SwiftShader produced the following results. The draw and triangle counts exclude terrain. The frame intervals include the whole preview with scenery enabled.

| Seed 41 preview | Scenery draws | Mean scenery triangles | 390 × 844 median / p95 (ms) | 844 × 390 median / p95 (ms) |
| --- | ---: | ---: | ---: | ---: |
| Full detail | 2 | 175,337 | 46.7 / 82.6 | 20.8 / 189.1 |
| Adaptive | 3 | 45,704 | 17.6 / 51.3 | 24.3 / 73.3 |
| Adaptive with outer ridges | 3 | 45,704 | 22.7 / 44.3 | 37.6 / 84.8 |
| Adaptive with outer ridges and open forest | 3 | 28,861 | 16.7 / 44.4 | 24.0 / 94.5 |

The two detail levels cost an additional draw when both are visible and a second set of instance buffers. Timings varied across runs and the adaptive landscape median was slower in this comparison. Check transitions and frame pacing during play on physical phones before drawing conclusions about speed.

## Breakaway lights

Select **Generate → Summit Crossing**, choose two parking decks and use **Create separate project**. The tunnel has 22 ceiling strips and the garage has eight. A total of 16 roadside guide posts power them in groups of one or two. A post controls only its own row. Moving it keeps the link by ID. A missing post in an older save leaves the strips powered. A hand-placed Guide light works independently.

The editor and server derive 129 mast locations across 28 highway modules from `highway-lamps.json`. Each row holds the foot and lens coordinates in the road's inlet frame. Moving, turning or scaling the road transforms both points. Each `@<road-id>:lamp<index>` gets one solid pole shape at native dimensions of 0.24 × 9.6 × 0.24 m, subject to the layout shape budget. Damage hides the corresponding steel on every visual detail level. The shared source mesh stays unchanged. Run `node scripts/build-highway-lamps.mjs --check` with hydrated LFS models, or pass a private directory containing the matching `<id>-lod0.glb` files before `--check`. Omit the flag to regenerate the measurements after an art change. Review the road and rail masks at every detail level before shipping a new revision.

- Core, Harbor and fitted highway lamps default to 12 HP. Guide posts default to 6 HP. Explicitly disabled destruction stays disabled. Vehicle damage requires a contact impulse of at least 140 and horizontal closing speed of at least 3 m/s into the contact. Decorative lights baked into other models have no inferred impact body.
- The room tracks health by object and repeated tile. Partial damage dims the lens and can cause intermittent dips. The generator's flicker option adds gentle dips to intact strips too. Each populated tile uses one batch of bright lens faces without extra shadow maps or real-time light sources.
- At zero HP the server removes the post collider. A short cosmetic fall plays for witnesses. Late joiners see the outage directly. Reduced motion suppresses the fall and brightness oscillation. The ceiling, deck, adjacent rails and neighboring circuits retain their own state.

For acceptance, approach a guide post slowly, then try a moderate impact and a hard hit. Inspect the strip pair and the next pair from another client. Drive through the cleared space, leave the tile and return, then rejoin. Check a highway mast behind a detached panel on a graded road. Repeat with reduced motion on a phone. Confirm that the wheels stay supported and no collision gap appears at the neighboring rail.
