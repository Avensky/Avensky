# Measured road pieces

roadCatalog.ts owns approved source revisions/role masks. roadGeometry.ts transforms measured triangles. layoutSnapping.ts prioritizes corners then edges with snap locks. roadPair.ts creates carriageway pairs. RoadInspector.tsx exposes sidewalk/physics options; RoadMeshes.tsx chooses visual LOD.

## How to edit

Change sidewalk variants via visible/collision roles, then verify both GLB faces and exact collision triangles. Paint/drains are decorative. Never replace measured road geometry with its bounds. Rebuild with scripts/build-road-colliders.mjs after source changes; geometry and Rust catalogs must agree.

## Build a connected street

1. Open the Roads palette and place a two-, four- or six-lane street. Enable the magnet. Move the end of the next piece to an open approach of the same width, heading and pavement height.
2. Use a two-approach bend for a continuing street, a T for a branch, or a four-way crossing for two streets that intersect. A side-street stop leaves both major-road directions open. The all-way stop and traffic signal variants control each incoming approach. The stop bars face approaching traffic. A signalized terminal has separate heads and phases for the boulevard and ramp.
3. Open **Kits → Street junctions** for a turning bulb, a compact three-arm roundabout or one of seven landscaped roundabouts. Choose Residential, Canyon T or Coastal fork for two-lane streets, District, Market square or Civic glorieta for four-lane streets, and Tijuana glorieta for six-lane streets. The magnet joins a matching approach at pavement height. Check the placement preview for conflicts before placing the group. If collision capacity is insufficient, only the plan overlay is available. The editor shows the required and remaining shape counts and disables placement. Traffic circulates counterclockwise. A green entry meter on the Tijuana layout releases drivers to the yield line, where circulating traffic still has priority.
4. Choose a freeway or viaduct with two to eight **total** travel lanes. The extra lane on an odd-width layout belongs to one direction. Aligned ends must agree on which direction gets it. Overlapping plan views at different heights do not create a junction. Connect freeway traffic to a cross street using an exit or entrance ramp.

### San Diego

The freeway atlas in the Transport inspector follows simplified Caltrans State Highway Network postmile alignments. Pick a corridor, a stretch, lane count and structure to download a standalone Mini San Diego editor layout. The survey supplies horizontal shape. The exported 280-game-metre study has a level elevation profile and two directional vehicle spawns. Source and geographic bounds are in `scripts/bake-freeway-survey.py`. Regenerate using Python 3 with `python scripts/bake-freeway-survey.py`.

The installed Mission Valley–inspired interchange is a separate authored route. Open the geographic camera, select **Planted parkway under the viaduct**, enable **Live clock**, and choose **Drive this road** to follow its signals. Use the orbit views to inspect concrete dividers, four ramp connections, shoulders and the lower roadway. Single-vehicle approach tests cover stopping and resuming. Simultaneous traffic negotiation and exact real interchange geometry remain outside this pilot.
