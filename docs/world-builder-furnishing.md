# Furnishing and street placement in the shared world

## Try the first six groups

Open World Builder, choose Build and then Scene Kits. In **Furnish a room** pick a group. Set Y to the finished floor, pick the anchor on the plan, rotate and preview. Use **Find nearby space** to try a small translation at the same elevation and angle. Verify the preview, including floor support and the path to the door, before choosing **Place scene**. The editor checks the current layout. Other players and the world clock keep moving.

| Group | Anchor and source | Access to keep open |
| --- | --- | --- |
| Dining for 2 | Loft 13 table, one chair facing inward on each long side | Standing space behind both chairs |
| Dining for 4 | Same table, two original chair positions per long side | Both long sides and the aisle from the door |
| Dining for 6 | Adds the original end chairs | Space at each end as well |
| Island and stools | Loft 13 island and the original stool assembly | Separate cooking and seating sides |
| Island, stools and fridge | Same group with the measured appliance offset | Fridge approach, work side and stool row |
| Garage studio | Centre of a separate 7.4 × 5.8 m room with an entrance on the local negative Z side | Bedside, foot of bed, fridge, coffee machine, both chairs and entrance |

The garage studio uses the Gray House bed and coffee machine and Loft 13 dining and refrigeration pieces. Place it in a room beside the vehicle bay. Keep the parking stall, garage door sweep, vehicle approach and character spawn clear. It does not modify the login garage, account save format or spawning rules. The bed supplies a sleeping place in the floor plan. Actual sleep interactions are future work.

## How the placement works

- Read the installed catalog and existing Loft 13 placements. Keep a source reference for every member. Preserve inward chair orientation and spacing along each side. Pull the chairs clear of the tabletop footprint with 35 mm between envelopes. Ground each member at the lowest point of its model bounds. Keep the original loft unchanged.
- The anchor controls translation and yaw. Object IDs, meshes, collision roles and subsequent edits stay independent. The stool row is one existing asset. In an existing building, new pieces join that building's membership. At shallower scope the editor creates its usual child group.
- Check each oriented furniture footprint and each 0.64 m square standing area. Check static layout parts, boxes and enabled model triangles at the requested elevation. Do not block an entire interior with the building's enclosing rectangle. Allow surface contact at the floor. An exact placement fails as a unit if a checked space is occupied.
- Nearby search tries the requested point first, then eight compass directions at each of 0.25, 0.50, 0.75 and 1 m. The player reviews the result. This is a bounded search. It can miss an available spot or suggest a spot outside the intended room.
- Checks run when stamping these six groups. Saved copies, moving a piece afterwards and future placements still need review. The checks cover standing areas in the new group. They do not reserve those points in persistent world state. Terrain, road surfaces, dynamic door motion, prior interaction paths, moving vehicles, whole-room reachability and sitting poses are outside the live check. Sloped and irregular geometry can produce conservative rejections.
- A group depends on its existing delivery records. Maintain the editor's asset gates. Never copy purchased mesh or texture bytes into this repository.

Run from frontend with Node 24 or newer.

    node --test tests/world-furnishing.test.mjs tests/world-scene-kits.test.mjs

The room test checks connectivity on a 10 cm grid from the entrance to 24 task points across six independent examples. It treats each footprint as solid with 32 cm padding. Dining and island fixtures are tested in 7.6 m square rooms. These are test rooms, not minimum room sizes. Runtime navigation and animation require their own tests.

## Placement rules to develop next

Each example should teach an explicit relationship. Start with a hand-authored reference. Identify a stable anchor and a local forward direction. Store member offsets, source IDs, floor or surface attachment, desired approach points, clearance rules and a fallback if the room is too small. Test multiple headings and elevations before adding variations. Reject the layout when every combination fails. Never silently shrink the furniture.

| Setting | Reference relationships | Acceptance test for a future group |
| --- | --- | --- |
| Apartment and home garage | Bed and nightstands, storage, shower, sink, toilet, cooking, laundry, power and light | Reach sleep, wash, cook, work and exit points without entering the car bay. Check plumbing walls and appliance doors. |
| Café and restaurant | Repeat a dining group along a window, add host and service counters and a kitchen pass | Simulate occupied chairs, tray service, a queue, an accessible table and an uninterrupted exit aisle. |
| Shop and office | Window displays face the street. Checkout faces the queue. Desk seats face the work surface. | Keep entry, checkout, restocking and staff routes separate. Verify sightlines, desk knees and drawer travel. |
| R25 mixed use | Reuse lobby, office, lounge and fitness groups by room role | Survey the shell and landings. Test every door, stair, elevator, parking entrance and service route on every floor. |
| Street and block | Attach lamps, planters, benches, bins and signs to a curb frame | Protect sidewalks, corners, doors, driveways and tree crowns. Share one object identity across streaming chunks. |
| Four-way intersection | Derive stop lines, crossings, signals and curb ramps from incoming lanes | Validate each approach, traffic direction, sight distance, pedestrian continuity, turning paths and elevation. |
| Bus and trolley stops | Align shelter, sign, bench, light and bin to the boarding edge | Leave the boarding strip and ramp clear. Link the correct stop to the sidewalk and route at the correct height. |

For tabletop decoration sample the actual support plane, corners and overhang. Under a desk, test the swept volume of legs and of the chair instead of filling the empty cavity with a solid box. Track texture digest, material role, UV channel, scale, color space and sampler. Reuse immutable mesh and image data. Keep per-instance poses and collision state separate. Profile frame time, visible draws, resident texture bytes, LOD changes and contact stability on the same mobile route.

## Live disruptions and GPS

This is a design proposal. Use one authoritative incident record per event in the shared world. The record needs an ID and revision, scenario, affected directed lane segments and levels, start and expiry times, permitted traffic, pedestrian restrictions, a prop group and restoration state.

1. Prepare a temporary work zone, emergency response, natural disaster or optional fictional alien event. Check space for the closure, responders, transit and remaining accessible paths.
2. Activate the same revision for the physical props and collision, NPC traffic, bus service, navigation costs, map overlay and player notification. Keep an overpass open when the closure is on the street below. Reroute affected travelers and keep unaffected routes stable.
3. Advance with world time. Handle late joins, restarts, overlapping incidents and streamed-out blocks. A closure must survive a player leaving the area. A delayed message must never revive an older revision.
4. Clear the incident's temporary objects and restrictions together. Restore lanes only after all active closures release them. Verify that GPS, traffic and the physical street agree after reopening.

The same rules support sleep without fast-forwarding the world. Keep the occupied bed and wake point authoritative, validate that the wake point is still reachable, and provide a safe fallback after reconnecting. Model fatigue and resting as player state. Never advance everyone else's clock.
