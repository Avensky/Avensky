# Underwater highway approach study

Use this authoring step to compare straight alignments in the San Diego–Baja
world. The command writes a new review fragment and leaves the world, saved
characters and release selection alone. All dimensions are game estimates.

## Try a layout

Supply a working copy of the regional world document or its non-repeating
authored layout with explicit ground. Use local Y-up metres. The two endpoint
positions are paved median sockets. Each end has 24 m of level road followed
by a smooth descent or ascent of at most 5%. Allow at least 32 m of level
road between ramps. The first covered span starts at least 8 m below the
corresponding socket.

For a synthetic test in a clear area, save this as `alignment.json`.

```json
{
  "id": "alignment-a",
  "from": [-1000, 2, 0],
  "to": [1000, 3, 0],
  "floorY": -18,
  "reservations": [
    {"id":"channel", "kind":"water", "position":[0,-0.1,0], "size":[400,0.1,60]},
    {"id":"bridge", "kind":"reserved", "position":[0,2,0], "size":[18,1,50]}
  ]
}
```

```sh
node frontend/scripts/plan-underwater-highway.mjs world.json alignment.json fragment.json
cd frontend
node --test tests/weather-underwater-highway.test.mjs tests/weather-submerged-road.test.mjs tests/driving-lanes.test.mjs tests/world-crossings.test.mjs
```

The planner checks authored boxes and optional reservations. Position is the
bottom centre of the box. Size is its full extent and optional yaw is in
degrees. Mark water with its mean surface at the top of its box. Mark piers,
planned roads and protected open spaces under bridges as reserved volumes.
Supply these where regional data lives outside the layout. These boxes guide
the checks only and never become scenery or collision. Conservative extents
can reject a close fit. Review and subdivide coarse inputs in that case.

## Inspect the candidate

* Follow the road at each ramp. There are two 3.6 m lanes each way, a 1 m
  median, 1 m inner shoulders and 3 m outer shoulders. A concrete barrier
  protects a 4 m two-way cycle path. The full outside width is 29.2 m.
* Check both portal coordinates from the command. The roof must be at least
  2 m below the water surface at a crossing. Both mouths stay at least 24 m
  inland. The 6 m ceiling follows the pavement and the floor stays continuous
  below the cycle path. Existing water and shelter queries use these solids.
* The graph uses the four motor lanes and keeps the cycle path out of car
  directions. Its end nodes still need connections to the surface network.
* Before installing any candidate, fit the approaches, cut the regional ground,
  check the actual bed, bridge openings and native collision pages, and rebuild
  the shared map, water, navigation and surface package together. Test both
  directions in the BRZ and verify boating above the roof, cycling, recovery,
  user housing access and the original loop in the same admitted room.

## Entrance choices for the Imperial Beach to downtown road

These are design options for the public highway in the same world. Keep the
surface loop drivable throughout construction. Protect the Imperial Beach
house and its driveway, the Strand bike trail and each open bridge span.
Keep the existing Palm Avenue climb from Saturn and the elevated I-5 north
ramp intact. No option requires changing those grades.

| Portal | Approach and landmark | Driving test | Work still needed |
| --- | --- | --- | --- |
| A · Imperial Beach | Branch onto a separate approach on the coastal side of Saturn. Frame a straight descent with palms and a cluster of beach-colored tubes. Grade small planted slopes into the ends of a low concrete cap. Carry the surface path across the top. | The BRZ should settle before the first strip lights. Give a driver who misses the turn a continuous route on Palm. | Find enough dry land for a long cut clear of the bungalow and wetlands. Test both directions and the separate cycle path. |
| B · Crown Reef | Sweep in from a downtown waterfront boulevard, straighten before the descent and let white shell ribs frame a blue glass entrance. A promenade crosses above the dry portal. | Keep the downtown skyline visible until the approach straightens. Check glare, camera clearance and the transition from sunlight. | Fit the curved feeder, promenade supports and shell to a vacant parcel. Keep pedestrians and bikes clear of the turn. |
| C · Tidal Helix | Descend around an open, planted lightwell in a port district. Use amber chevrons, stacked decks and a wall between cars and bikes. Place the final decision before the spiral. | Brake on the straight. Test the inside lane for sight distance and the outside lane for camera clipping, including a stalled car. | Requires a curved multi-level road and a separate bike descent. Validate stacked routing, recovery and overhead clearance before opening. |

Start with A for the IB approach. B can serve the opposite end after a
waterfront fit check. Keep C as a technical alternative for a future port
connection. The straight generator only builds the core road and ramps.
All curved approaches, street tie-ins and entrance scenery remain proposals.

For the example above, the first 20 m drop needs 608 m of graded approach.
The first roof starts 296 m from the street connection, including the 24 m
level landing. Reserve the full ramp length even when the roof appears early.
An open approach must never meet the water. A spiral that drops 10 m over
one 50 m radius turn averages about 3.2% on the centerline. Check the steeper
inside lane and transitions separately before adopting that shape.
