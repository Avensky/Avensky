# Measured road pieces

roadCatalog.ts owns approved source revisions/role masks. roadGeometry.ts transforms measured triangles. layoutSnapping.ts prioritizes corners then edges with snap locks. roadPair.ts creates carriageway pairs. RoadInspector.tsx exposes sidewalk/physics options; RoadMeshes.tsx chooses visual LOD.

## How to edit

Change sidewalk variants via visible/collision roles, then verify both GLB faces and exact collision triangles. Paint/drains are decorative. Never replace measured road geometry with its bounds. Rebuild with scripts/build-road-colliders.mjs after source changes; geometry and Rust catalogs must agree.

## Build a connected street

1. Open the Roads palette and place a two-, four- or six-lane street. Enable the magnet. Move the end of the next piece to an open approach of the same width, heading and pavement height.
2. Use a two-approach bend for a continuing street, a T for a branch, or a four-way crossing for two streets that intersect. A side-street stop leaves both major-road directions open. The all-way stop and traffic signal variants control each incoming approach. The stop bars face approaching traffic. A signalized terminal has separate heads and phases for the boulevard and ramp.
3. Open **Kits → Street junctions** for a three-arm roundabout or a cul-de-sac. The roundabout has three right-side yield signs and a one-way circulating lane. A bulb returns the driver to the opposite lane of the same street.
4. Choose a freeway or viaduct with two to eight **total** travel lanes. The extra lane on an odd-width layout belongs to one direction. Aligned ends must agree on which direction gets it. Overlapping plan views at different heights do not create a junction. Connect freeway traffic to a cross street using an exit or entrance ramp.

### San Diego

#### Freeway design rules

Count through lanes per direction. Reserve paved emergency shoulders on both the inside and outside of each carriageway. Keep shoulders out of lane counts, lane markings for through traffic, GPS paths and merge destinations. Count auxiliary lanes separately and specify the direction of every ramp. The generic editor's total lane selector counts both directions together.

For new San Diego freeway layouts, start with four through lanes per direction unless a corridor reference calls for a different count. Widen an approach only where its merge and exit movements need extra lanes. For a divided river corridor, lay out the water, banks and paths first. Check the full pavement width including shoulders against both banks. Give each flyover its own directed route and height profile. Crossing at different heights creates no turn.

The [Sweetwater plan](../../../../docs/world-builder/south-bay-corridors.md#sweetwater-freeway-design) uses [freewaySection](../generation/sweetwaterFreewayPlan.mjs) to keep the four through lanes, two additional I-5 approach lanes and emergency shoulders distinct. Use it as a reference when extending the corridor.

#### Existing tools

The freeway atlas in the Transport inspector follows simplified Caltrans State Highway Network postmile alignments. Pick a corridor, a stretch, lane count and structure to download a standalone Mini San Diego editor layout. The survey supplies horizontal shape. The exported 280-game-metre study has a level elevation profile and two directional vehicle spawns. Source and geographic bounds are in `scripts/bake-freeway-survey.py`. Regenerate using Python 3 with `python scripts/bake-freeway-survey.py`.

The installed Mission Valley–inspired interchange is a separate authored route. Open the geographic camera, select **Planted parkway under the viaduct**, enable **Live clock**, and choose **Drive this road** to follow its signals. Use the orbit views to inspect concrete dividers, four ramp connections, shoulders and the lower roadway. Single-vehicle approach tests cover stopping and resuming. Simultaneous traffic negotiation and exact real interchange geometry remain outside this pilot.
