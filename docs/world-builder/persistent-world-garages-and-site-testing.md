# Garage as a place in the one persistent world

## User-facing goal
- The existing 3D garage scene is the **interior of a physical property**, not a separate open-world map. Player can own or rent multiple garages around the San Diego–Baja world. Garages share one reusable interior art scene with unique door/road exits and persisted vehicle bays.
- **Enter World** resumes the authenticated character at their last server-confirmed safe location (on-foot street, garage interior, parked car, or recovery point) within the same authoritative world.
- On first entry with no safe checkpoint, place the player at their owned starter garage. Explicit change of home garage must be persisted on the server, not guessed by UI.
- Cab lets a player leave the car at home and visit another district; separate flatbed request can deliver their car later. Transport cannot silently move the player or vehicle.
- Developer/tester must physically visit a game site, repair shop, garage, terrain editor marker, course start or construction site in the shared world to test nearby work. Selected district is not a stand-alone world and no unrelated world picker is required.

## Implemented on PR #520
- `unifiedGarageLocations.json`: seven **planned** physical garages; no false world-space positions. No active garage geometry created by this inventory.
- `worldGarageResume.ts`: typed checkpoint validation and same-session guard, plus a small local proximity predicate for **future** in-world test-site UI. This code does not grant editing permission or set spawn.
- `SocialView.world_resume`: backward-compatible optional server field; garage UI shows it only when it matches the authenticated main world. Older servers remain unchanged.
- `world-garage-resume.test.mjs`: location data and refusal tests for wrong rooms, untrusted coordinates and unvisited test sites.

## Not yet implemented
- **Partially implemented:** Rust now stores optional per-career checkpoints in player profiles, validates them on load, exposes only a checkpoint matching the configured main world's map, and writes a new checkpoint after an authoritative four-wheel, stationary parking-bay reservation. This does not yet restore a spawn or capture free-roaming/walking logout positions.
- **Pending:** garage inside/outside instance transition, server-validated resume spawn, character-specific garage ownership and saved vehicle custody.
- Locally authored district IDs are not yet authoritative server map coordinates. Never turn planned labels into teleport XYZ.
- Server-side editor test-site admission, proximity+permission checks, banked-road stream loading, and persistence/rollback of the map edits.
- NPC cab / multi-yard tow dispatch across the unified world.

## Server checkpoint API requirements
Request `world_resume` in social view only after server has validated one connected world/map, owner+career, road and terrain topology, pedestrian/collision clearance, no pending tow impound, legal garage access and saved position revision. The checkpoint's world_id/map_id must match the authenticated main world. On a stale or unreachable coordinate, recover to the last known safe garage; **not** to (0,0,0) or a random spot. Save checkpoint atomically when a vehicle is safely parked or player has stopped, and on orderly logout; don't accept arbitrary client-supplied location.

Do not immediately spawn the vehicle at the player's checkpoint when the player arrived by taxi. Preserve vehicle ownership/location separately and show where it is on the phone. On disconnect during a tow, retain the tow driver's custody until confirmed unload or recovery.

## Test-site admission
World editor provides a selected *location*, but a test session may only start if the server confirms current world, character permissions, current safe position inside the installed test-site radius, no conflicting vehicle movement, and valid current layout revision. The editor can stage private changes but never overwrite the shared town without permission. Preview sessions should still retain shared world context/streaming where possible, and keep an isolated physics sandbox where safety requires it.

## Validation for launch
1. Player signs in at Downtown garage, drives out, travels across two districts, parks at a garage, logs out, resumes at confirmed location.
2. Player takes a taxi to Highland while FR-S stays parked Downtown; requests flatbed vehicle delivery to Highland, garage list and phone show one owned car at correct location throughout.
3. Player drives to the installed Highland track marker; editor lets authorized tester apply local changes and run tests. Unvisited sites, missing assets and invalid server permissions do not grant editing.
4. Passenger/vehicle disconnect, city impound, tow-yard overflow, full garage, broken road and outdated checkpoint all recover safely with no vehicle duplication.
5. All maps other than the consolidated single world remain archived for rollback and hidden from players **only after** runtime tests.

All current changes remain on a draft branch. A provisional UI string and a planning registry are not evidence of an installed garage or a completed world migration.
