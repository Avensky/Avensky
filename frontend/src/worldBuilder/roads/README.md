# Measured road pieces

roadCatalog.ts owns approved source revisions/role masks. roadGeometry.ts transforms measured triangles. layoutSnapping.ts prioritizes corners then edges with snap locks. roadPair.ts creates carriageway pairs. RoadInspector.tsx exposes sidewalk/physics options; RoadMeshes.tsx chooses visual LOD.

## How to edit

Change sidewalk variants via visible/collision roles, then verify both GLB faces and exact collision triangles. Paint/drains are decorative. Never replace measured road geometry with its bounds. Rebuild with scripts/build-road-colliders.mjs after source changes; geometry and Rust catalogs must agree.

## Build a connected street

1. Open the Roads palette and place a two-, four- or six-lane street. Enable the magnet. Move the end of the next piece to an open approach of the same width, heading and pavement height.
2. Use a two-approach bend for a continuing street, a T for a branch, or a four-way crossing for two streets that intersect. A side-street stop leaves both major-road directions open. The all-way stop and traffic signal variants control each incoming approach. The stop bars face approaching traffic. A signalized terminal has separate heads and phases for the boulevard and ramp.
3. Open **Kits → Street junctions** for a three-arm roundabout or a cul-de-sac. The roundabout has three right-side yield signs and a one-way circulating lane. A bulb returns the driver to the opposite lane of the same street.
4. Choose a freeway or viaduct with two to eight **total** travel lanes. The extra lane on an odd-width layout belongs to one direction. Aligned ends must agree on which direction gets it. Overlapping plan views at different heights do not create a junction. Connect freeway traffic to a cross street using an exit or entrance ramp.

### Four-arm roundabouts

Under **Kits → Street junctions**, choose the residential circle for two-lane streets, the district roundabout for four-lane streets, or the Tijuana glorieta for six-lane boulevards. These layouts have one, two and three circulating lanes respectively. Snap an outside approach to a matching street. Place each kit in a district draft with room for all four approaches. The existing three-arm roundabout remains available.

Each approach joins its corresponding counterclockwise lane and can reach all four exits. The largest preset meters incoming traffic using the live clock. Opposite arms share green, amber and clearance phases. Drivers still yield at the teeth. The lane graph models priority at merges and does not resolve simultaneous cross-lane conflicts. Review a busy junction with multiple drivers before using it in the regional world.

Run `node --test frontend/tests/geo-roundabouts.test.mjs` to check rotated placement, socket counts, routing, wheel contact, signal timing and saved layouts.

### U1 approach detector checkpoint

Stop bars, yield lines and roundabout meters now detect the width of the
incoming lanes. A single inbound lane covers 3.35 m, two cover 6.70 m and
three cover 10.05 m. Each scaled T or cross arm follows its own painted
stop bar. Standalone signs without a road profile keep the previous range.
Only dedicated arrow signals select a phase by lane.

Run `node --test frontend/tests/geo-street-detectors.test.mjs` from the
repository root. Three of the five cases reproduced incorrect boundaries
at `efb8b1b`. All five passed after the fix. These are headless tests of
road profiles, signs and meters. The next check is to drive two adjacent
approaches at a rotated junction, including a curbside exit, and confirm
the right sign after save and reopen. Mobile and multiplayer checks remain
open.

### San Diego

The freeway atlas in the Transport inspector follows simplified Caltrans State Highway Network postmile alignments. Pick a corridor, a stretch, lane count and structure to download a standalone Mini San Diego editor layout. The survey supplies horizontal shape. The exported 280-game-metre study has a level elevation profile and two directional vehicle spawns. Source and geographic bounds are in `scripts/bake-freeway-survey.py`. Regenerate using Python 3 with `python scripts/bake-freeway-survey.py`.

The installed Mission Valley–inspired interchange is a separate authored route. Open the geographic camera, select **Planted parkway under the viaduct**, enable **Live clock**, and choose **Drive this road** to follow its signals. Use the orbit views to inspect concrete dividers, four ramp connections, shoulders and the lower roadway. Single-vehicle approach tests cover stopping and resuming. Simultaneous traffic negotiation and exact real interchange geometry remain outside this pilot.
