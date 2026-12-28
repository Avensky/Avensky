# Garage as a place in the one persistent world

## Family workshop and moving day

The starting room is the shared family business in Act I. The service office, parts counter and three bay signs suggest who else works here. Each player still has a private menu, car selection and layout. The rear window and bay signs change together on the existing Garage canvas. Enter World retains its current shutter and world admission.

In the normal Free Drive world, open **Pause → Parking**, choose a home this character owns, then **Move in here**. On the next visit to the Garage, Logan opens onto a courtyard and the Imperial Beach bungalow has a cedar porch. Choose **Move out to family garage** to return. Changing a parking reservation never changes where a character lives. Moving keeps existing titles, car location, garage equipment and bay leases.

The server requires a registered character and an explicit title from the registered game master at a matching physical marker. The two current sites each support one title at a time. Installation does not award either property. The account may preview its saved characters but only the active character may move. Private housing reads omit world positions. Sign-in, creation, missing saves, failed reads and revoked titles use the family workshop. Saved residences are optional in older databases. An existing lease at a newly designated bay must be released before granting its first title.

To verify, give a test career both titles in a fixture with matching markers. Move into each in turn, reserve a bay, leave and reopen the client, and preview a second character while the first read is in flight. Check the rear view and the three signs during roster selection and on return to the Garage. Release a bay separately, move out and verify the family office. Check the shutter with both a successful and a failed world admission. Physical entry to houses, automatic home spawning and purchase progression remain separate work.

## Owner direction — 2026-12-13 Pacific

Follow the [single-world staging direction](single-world-staging.md). Continue updating the existing San Diego–Baja world that contains the Logan-area work, preserving its saved room, map, account and career identities. Final item review takes place on staging through the existing **Inspect items** view. Native driving, walking, doors and save/reconnect acceptance must also be verified in that same deployed world. Working copies are updates to the selected world; do not create another world for final testing.

Complete the connected freeway routes and their elevations first, then railroad work. The preferred future home is the **Logan Home and Garage** candidate, `logan_home`, in the existing atlas district `barrio_logan`. Its source reference is `sd-barrio-logan`, whose approach is **Logan Avenue beside Chicano Park**. This reference identifies the area; it does not establish a house parcel or prove that Chicano Park has been modelled.

Plan a pedestrian door connecting the garage to the proposed house, with vehicle doors and a driveway toward the Logan Avenue / Chicano Park approach. Reuse the existing `garage_special.glb` interior art as a candidate, subject to fitting and native acceptance. The exact parcel, position and yaw remain unset until the connected road, elevations and vehicle/pedestrian clearance are verified. This preference does not change ownership, a home assignment, a spawn or any saved coordinates. Preserve all seven earlier planned garages, including `downtown_home` and its existing starter role; that planning role does not override the owner's Logan preference or an existing character save.

## Intended gameplay goal

- Connect the existing reusable 3D garage interior to a physical property in the San Diego–Baja world. Players can own or rent multiple garages, each with its own door/road exit and persisted vehicle bays.
- Once authoritative resume is implemented, **Enter World** must resume the authenticated character at their last server-confirmed safe location (on-foot street, garage interior, parked car, or recovery point) within the same authoritative world.
- On first entry with no safe checkpoint, use the server-confirmed owned starter garage after ownership and safe spawning are implemented. Explicit change of home garage must be persisted on the server, not guessed by UI.
- Cab lets a player leave the car at home and visit another district; separate flatbed request can deliver their car later. Transport cannot silently move the player or vehicle.
- Developer/tester must physically visit a game site, repair shop, garage, terrain editor marker, course start or construction site in the shared world to test nearby work. Selected district is not a stand-alone world and no unrelated world picker is required.

## Implemented foundations

- PR #520 introduced seven **planned** physical garages in `unifiedGarageLocations.json`. The 2026-12-13 owner direction adds `logan_home` as an eighth planned candidate. The registry remains `planned_not_installed`, with no world-space positions and no active garage geometry.
- `worldGarageResume.ts`: typed checkpoint validation and same-session guard, plus a small local proximity predicate for **future** in-world test-site UI. This code does not grant editing permission or set spawn.
- `SocialView.world_resume`: backward-compatible optional server field; garage UI shows it only when it matches the authenticated main world. Older servers remain unchanged.
- `world-garage-resume.test.mjs`: location data and refusal tests for wrong rooms, untrusted coordinates and unvisited test sites.

## Not yet implemented

- **Partially implemented:** Rust now stores optional per-career checkpoints in player profiles, validates them on load, exposes only a checkpoint matching the configured main world's map, and writes a new checkpoint after an authoritative four-wheel, stationary parking-bay reservation. This does not yet restore a spawn or capture free-roaming/walking logout positions.
- **Pending:** garage inside/outside instance transition, server-validated resume spawn and saved vehicle custody.
- **Pending:** walking through the Logan house door and driving from a physical home driveway. The regional release provides separate home markers. The planning registry alone installs no property.
- Locally authored district IDs are not yet authoritative server map coordinates. Never turn planned labels into teleport XYZ.
- Server-side editor test-site admission, proximity+permission checks, banked-road stream loading, and persistence/rollback of the map edits.
- NPC cab / multi-yard tow dispatch across the unified world.

## Server checkpoint API requirements

Request `world_resume` in social view only after server has validated one connected world/map, owner+career, road and terrain topology, pedestrian/collision clearance, no pending tow impound, legal garage access and saved position revision. The checkpoint's world_id/map_id must match the authenticated main world. On a stale or unreachable coordinate, recover to the last known safe garage; **not** to (0,0,0) or a random spot. Save checkpoint atomically when a vehicle is safely parked or player has stopped, and on orderly logout; don't accept arbitrary client-supplied location.

Do not immediately spawn the vehicle at the player's checkpoint when the player arrived by taxi. Preserve vehicle ownership/location separately and show where it is on the phone. On disconnect during a tow, retain the tow driver's custody until confirmed unload or recovery.

## Test-site admission

**Inspect items** is the existing staging model-review path and leaves the world unchanged. Its previews and collision overlays do not establish native movement or installed-world acceptance.

For the intended in-world test-site workflow, the server must confirm the current world, character permissions, current safe position inside the installed test-site radius, no conflicting vehicle movement, and the current layout revision. Those proximity/admission gates are still pending. Existing editor safeguards remain in force: preserve the selected saved-world identity, apply only authorized updates, and validate before replacing runtime state. An isolated internal editor runtime is not a second accepted gameplay world; final acceptance remains in the existing deployed San Diego–Baja world.

## Validation for launch

1. On staging, review the selected house/garage assets through **Inspect items**. After the Logan property, ownership and transitions are installed and accepted, the player leaves its vehicle doors, travels across two districts, parks, logs out and resumes at the server-confirmed location in the same world. Separately walk through the pedestrian door into the house. Bind results to the actual room, map, asset, collision and deployed revisions.
2. Player takes a taxi to Highland while their car stays at the server-confirmed home garage; requests flatbed delivery to Highland. The garage list and phone show one owned car at the correct location throughout. Do not assume Downtown or Logan ownership from a planning record.
3. Player drives to the installed Highland track marker; editor lets authorized tester apply local changes and run tests. Unvisited sites, missing assets and invalid server permissions do not grant editing.
4. Passenger/vehicle disconnect, city impound, tow-yard overflow, full garage, broken road and outdated checkpoint all recover safely with no vehicle duplication.
5. All maps other than the consolidated single world remain archived for rollback and hidden from players **only after** runtime tests.

The checkpoint/resume foundations are present in the repository; the physical garages and complete resume lifecycle remain open. A provisional UI string or planning registry is not evidence of an installed garage, a functioning door or a completed world migration.
