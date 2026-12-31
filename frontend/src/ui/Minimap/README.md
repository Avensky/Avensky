# Minimap and mission navigation

`Minimap.tsx` owns expansion, range, road layers, routes and markers. `store/world/navigationStore.ts` keeps the personal GPS destination separate from the mission objective. `store/telemetry/mapTelemetry.ts` supplies the 10 Hz pose.

## How to edit

Change map styling and layout here and in `drivingHud.css`. Only an open map mounts its telemetry owner.

## Live driving routes

The minimap and BRZ console share [liveDrivingMap](../../navigation/lanes/liveDrivingMap.ts). It rebuilds for map, closure or driver tile changes. Repeated layouts use only loaded tiles within ±1 tile on each axis, at most a 3 × 3 window. A route beyond that window may be unavailable. Fixed layouts use their authored origin.

GPS excludes both lift leaves before the first snapshot, on the raise command and while raised, broken or lowering. They reopen only when intact and fully down. A destroyed span closes in its own tile. The Harbor chart also hides closed crossings. A disconnected lane graph yields **NO ROUTE**, even if a collider box still spans the gap. Maps without authored streets can still use the legacy box router, including overlays with only stunt ramps.

GPS uses driver height and heading, target elevation when available, and legal lane exits. Both endpoints must be within 80 m of a lane. [Route to my bay](../../../../docs/WORLD_DESIGN.md#driving-routes-and-reserved-parking) sets the bay marker at its deck elevation. [Driving directions](../../navigation/lanes/drivingDirections.ts) check both directions on the aisle in front of the bay, rejecting other decks and the ramp behind the row. Without a legal approach GPS leaves the route blank. The separate return action asks the server to place the car.

## Team and detected enemy contacts

The self arrow remains separate. Teammates appear blue regardless of distance;
contacts outside the current zoom are pinned just inside the map rim. Defeated
teammates remain visible with lower opacity. Orange/red enemy dots appear when
a living vehicle on your team, including you, is within 150 metres horizontally.
The range is centralized as `MINIMAP_DETECTION_RANGE_M` in `minimapContacts.ts`.
Defeated enemies are hidden; defeated teammates do not detect enemies. Team
colours describe friend/enemy relationships even when you play on Red.

Contacts use the current world's authoritative snapshot positions and expire
from the view as soon as a fresh sample no longer places them in team range.
Unknown teams, invalid coordinates and other worlds cannot reveal contacts.
The isolated contact layer samples network changes at the map's 10 Hz display
rate, without a second timer or rerendering road/routes for every raw snapshot.
This is shared proximity detection for the minimap. Walls do not block this
initial detection radius; it does not cull 3D models or conceal snapshot data.

Carrier dots keep their relationship colour and add a gold ring/flag glyph.
The local arrow gets the same carrier ring. A hidden enemy carrier remains
hidden: authoritative flag state decorates detected contacts and never creates
an extra enemy marker outside shared detection range.

Mount `MinimapSessionLifecycle` once beside the game UI lifecycle owners. It
opens the normal map on deployment and real round start, without changing the
saved minimap size/visibility preferences. Later snapshots and menu close do
not reopen a map the player has minimized.

In Harbor Canal matches the Rust world samples living teammates' 100 m sectors at 4 Hz. A reliable world-scoped chart is sent to the appropriate team on a change or a new connection. The chart lasts for the world session. A land defender starts with both city banks charted. A carrier team discovers resources by scouting. The full Navigation map exposes known fuel and repair sites and distinguishes unexplored sectors. This controls the GPS display; static world geometry still goes to all players.

## La Jolla Summit time trial

On Mini San Diego, open the cockpit's Navigation tab and choose **Summit time trial**. GPS leads to the Mount Soledad staging area. Cross the green start downhill, pass the two amber checkpoint gates, and cross the finish at La Jolla Shores. The timer uses the vehicle's grounded position and the 60 Hz simulation clock. Leaving the roadway, reversing or teleporting ends the current attempt. Return to the summit for another run, or choose **Leave Summit trial**. Times and course markers are personal to this session.
