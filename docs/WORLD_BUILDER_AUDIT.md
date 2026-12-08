# World Builder audit — grow one connected district at a time

## Installed driving worlds

Choose a world in Free Drive to start at its authored spawn points. The same names appear under **World Builder → Projects → Library**, where each template opens as an editable project.

| World | Starting layout |
| --- | --- |
| West Ridge Waterfront | West Broadway in Depot Quarter, with GPS routes to the Big E, Waterfront Gardens and West Ridge Library Square. |
| Summit Crossing | A forested ridge loop with a two-level garage and breakaway rails. |
| Alpine Circuit | Two mountain switchbacks join the Outer Ridges circuit. |
| Regional Drive | Start downtown and follow the regional road network out of the city. |

## Geographic District

Open **Generate → Geographic District**. **San Diego** starts with an original four-block sketch of the western edge of downtown. **Create separate project** saves the street network, sidewalks, terrain and individual block districts for editing. The old project stays intact. Team starts face opposite directions along West Broadway.

The [Kettner and Broadway transit stops](https://www.san.org/before-you-go-travel-tips/public-transportation/), the [depot’s twin tiled towers](https://www.greatamericanstations.org/stations/san-diego-ca-san/) and the [former downtown gallery](https://mcasd.org/about/viewpoints/letter-to-the-community-11-22) informed the layout. Twin Dome Depot, Pacific Crown, Harbor Art Museum and Mariner’s Square are original game landmarks. The bay is closer to Pacific Highway, West C continues across the rail yard and all streets carry two-way traffic. Coordinates and relief are illustrative. No imagery or GIS download is bundled.

- **Street spacing** shortens centerline distances to 65%, 80% or 95% before building roads. The clear width stays 9 m. Hills climb east and Valley drops toward the middle where spacing permits. Both use level junctions and a 4.5% grade ceiling. Closely spaced junctions can leave a flat section.
- **Fill blocks** finds enclosed street polygons, reserves access around all roads and places landmarks before shops, other buildings, trees and lights. A short or narrow block may stay empty. Switch mixes to vary the ordinary frontage. **Streets only** leaves room for hand placement. Rebuilding generates a new project and never replays changes over manual edits.
- **Average km/h including stops** changes the planning estimate only. The preview reports total road length separately from shortest street distance between opposite extremes on the longer axis. At 30 km/h including stops a 40-minute city journey takes 20 km of connected route. This is a target for linking future districts. It does not add traffic, simulate delays or stretch these four blocks.

### Depot Quarter to the waterfront

Choose **Waterfront drive → Fill blocks → Create separate project**. The six-block preset joins Depot Quarter to Harbor Drive at Harbor Gardens Way, Pier C Street and Broadway Pier Approach. Both drivers start on West Broadway. In Free Drive, open the full GPS map, choose **Places → Big E · docked carrier**, then select **Twin Dome Depot** for the return. The carrier stop is on Harbor Drive beside the quay viewer. The cockpit and full map use the same streets and curbside arrival points.

| District use | Places to find |
| --- | --- |
| Public services | Central Library, Harbor Police Station, Harbor Fire Station |
| Health care | Bayfront Hospital, Bayview Doctors’ Office |
| Business | Quay Gas Station with two pump islands |
| Transit | Twin Dome Depot |
| Waterfront and skyline | Waterfront Gardens, the docked Big E and Harbor Exchange Tower, with Pacific Crown across downtown |

The default 80% Hills preset generates 1.92 km of streets. A two-client release-server replay saved the project, reopened it in the editor and drove both cars from their original West Broadway spawns to Big E and back to the depot. Each client checked both cars for wheel contact, chassis height and arrival. Run `AVENSKY_TEST_GAME_BIN="$PWD/avenlab-server/target/release/avenlab-server" node --test deploy/staging-access/waterfront-drive.test.mjs` from the repository root.

The buildings supply editable exterior landmarks and GPS destinations. Fuel sales, appointments and emergency response remain future interactions. **Streets only** preserves the district roads for hand building. Imported GeoJSON uses its own streets and parcels.

### West Ridge Library Square

Choose **West Ridge Waterfront** in the Free Drive map list to start on West Broadway in the rebuilt district. In **World Builder → Projects → Library**, the same installed template creates an independent, editable project. Its 825 pieces include Depot Quarter, the Big E waterfront, and Library Square. The installed world uses the stable map ID `west_ridge_waterfront`. [Installed map source](../avenlab-server/src/assets/blocks/west_ridge_waterfront_colliders.json)

Open the saved Depot Quarter–waterfront project. In **Generate → West Ridge Library Square**, review the two northern approaches and choose **Add West Ridge Library Square**. The editor opens the new West Ridge district. One **Undo** restores the draft from before the addition. **Save** keeps the square in the same project. A previously exported layout opens through **Test → Import Layout**.

Harbor Ridge Drive and Pacific Ridge Approach meet at Library Square. Reading Room Lane, West Ridge Service Lane and Market Lane complete the block. From **GPS → Places**, select **West Ridge Library** to arrive beside the central walk. **Central Library** still serves downtown. The square includes a bookshop, laundromat, two smaller commercial frontages and a reading courtyard with tables and chairs.

The preview checks the saved junctions, terrain and existing placements. If a hand-placed building or spawn occupies the square, the preview identifies the conflict and leaves the draft intact. A district already containing West Ridge keeps its existing square.

Two BRZs starting on West Broadway completed a local release-server replay on the 825-piece waterfront save. From the Big E curb, each covered 588 m to West Ridge Library. The return covered 421 m on Harbor Ridge Drive or 882 m on Pacific Ridge Approach with Harbor barricaded. Both clients observed all four tires on the pavement across elevations from 0 to 32.06 m, with a 20 km/h target in West Ridge.

The local two-client replay also checks the last stretch on foot. With test cars parked at the library curb, one driver exits and walks along the 17.84 m approach. The observer must see them grounded at the doorstep. The geometry regression checks ground support, step height and headroom across the full player width. To exercise an existing saved waterfront in the driving and walking replays, set `AVENSKY_TEST_WATERFRONT_LAYOUT` to its layout JSON and run the waterfront command above.

### Import a neighborhood

In **Import GeoJSON**, choose a local file or paste a FeatureCollection and choose **Preview streets**. Use connected LineString or MultiLineString features with 2D WGS84 longitude and latitude. Include a street name in the name or ROADNAME property. Crop, simplify and remove private, unbuilt or non-driving segments before importing. The [San Diego roads catalog](https://data.sandiego.gov/datasets/gis-roads-all/) includes those classes. Check the source license before sharing a derived project.

The browser projects points into local metres, snaps nodes within a source metre, splits at crossings and deduplicates segments. The first importer assumes surface streets throughout. It rejects marked bridges, tunnels and nonzero layers. Omitted levels would produce intersections. One-way restrictions, source heights, imagery, traffic signals and building footprints are outside this importer. No remote URLs are fetched. The project stores generated pieces and an origin and profile summary. Keep the original GeoJSON for another import.

Inputs are bounded at 256 KiB, 512 positions, 96 resulting street segments and 1 km per axis after compression. Keep 12 m between junctions. The editor validates the resulting piece and live message budgets before creation. The same checks now cover Water Crossings. When necessary, the largest Wooded preset omits distant generated ridge pines.

## Water Crossings

Open **Generate → Water Crossings** and choose a starting road. The generator saves a separate Coastal District project with a 64 m channel and three linked roads. The diagram exaggerates elevation. Rebuild after changing the design dimensions. Moving individual pieces by hand does not recalculate the crossing.

Choose a shoreline before creating the project.

- **Marina** adds a paved harbor walk, keeper houses, coastal ridges and 12 moored yachts. On the west bank, continue past the tunnel junction and turn toward the water on Marina Drive. The return loop meets a quay. A sloped gangway leads to the floating pontoon and nine finger docks. The optional Transit archive adds detailed yacht models. The yachts are scenery and leave both shipping berths free.
- **Wooded** keeps the keeper houses and replaces the long walks with rocky slopes, meadows and pine groves.
- **Open** keeps the original flat banks. For an earlier Water Crossings project with intact banks, choose **Marina** or **Wooded** and select **Preview shoreline**. Inspect the result in 3D, then cancel or apply. Applying keeps the original road profile and start points. One Undo restores the old banks. Check any custom placements before applying. If the original banks were edited, use **Create separate project**.

All three shorelines share the same crossings.

- **Lift** has two 32 m leaves. A simulated vessel on a collision course requests a lift when it lacks 0.5 m of clearance. The signals turn red and lane routing closes before the leaves rise. The mechanism waits for cars on the deck. After the stern clears, the automatic lift holds for six seconds before lowering. A manually raised bridge stays up. All leaves in a map share the same motion. A static docked model cannot request an opening.
- **Overpass** provides 45 or 64 m under the lowest girder at mean water level for the 41 or 60 m vessel setting. Both options include a 4 m allowance. The approaches lengthen to stay within the selected 6%, 8% or 10% grade. The piers stand on land.
- **Tunnel** descends through inland portals beneath 54 or 72 m of water. The central roof sits 3 m below the bottom of the solid bed. A continuous road and roof keep the camera and vehicle dry beneath the navigable water. Deleting the roof exposes the road to the water hazard.

For a vessel test, enter in a car, apply the project in **Test**, then use **Change vehicle → Sea**. Each team needs a free berth. Switch back to a road vehicle to return to an available road spawn. Follow a bank road to either alternate crossing if the lift is operating.

**Connect → Tunnel Pieces** lists BridgeSet, Highway, Tunnel System and Modular Segments. **Drivable only** filters the 73 models to 47 with measured road paths. Segments needs a separate approach. Use **Tunnel model packs** to install the private Structures archive for all four families. The optional Transit archive supplies detailed arch, pier, bore and asphalt art for Water Crossings. The layout retains its roads and collision geometry without either archive.

## Editor walkthrough

The old header sorted tools by content. A creator could generate a lake and still have to work out which project changed, where its roads ended and whether traffic could leave. Use this sequence for both hand-authored and generated additions.

| Tab | Decision | Result to verify |
| --- | --- | --- |
| **World** | Open the intended local draft. Select a district, or stay at world level for placement beyond the whole footprint. | Check the breadcrumb, road diagram and saved state. **Grow world** starts generation. **Add district** reserves an empty area for hand building. |
| **Generate** | Choose City grid, Lake Aster, River Valley or Import chunk plan. Select **Add to this map**, choose a side and inspect the proposed link. | No change until confirmation. A blocked road requires another side or an explicit **Separate** choice. The new district opens with its own blocks. One Undo removes the entire addition including its link. |
| **Connect** | Pick two existing districts with roads, preview and confirm a link, or extend roads manually with bridges, rails and cuts. | A separate link is one undo step. It belongs to the destination as a block. Review grade, shoulders and approaches in 3D. |
| **Build** | Enter a block and place or revise individual pieces. | Confirm ownership, position, scale and collision view. A repeated generator seed gets a distinct district name. |
| **Test** | Inspect the roads, lane count and districts with no direct exit. Save and reopen before a drive test. | Check both directions in a vehicle and look for obstructed junctions. A local draft can exceed live test limits. |

## Reusable plans for AI and manual editing

For seeded waterfront districts or furnishing an existing park or sand beach, see [Marinas and beaches in the World Editor](WATERFRONT_EDITOR.md).

Copy the JSON from **Reusable chunk plan** during preview. Paste one plan at a time into **Generate → Import chunk plan → Load plan**. The editor checks the recipe and uses the same preview and confirmation as the controls. No network model call, script execution or unattended writes are involved.

```json
{"version":1,"recipe":{"kind":"city","seed":17,"blocks":2},"anchor":null,"side":"North","connect":true}
```

Use 2 or 3 blocks per side. For lake and river settings, copy a preview from the corresponding generator. Sides are North, South, East and West. A null anchor uses the whole footprint and requests a road from the first district if one exists. Set anchor to a saved district ID to grow from it. Plans depend on the current map and available clearance. Imported plans do not include the source world.

## Audit findings and remaining risks

- **Placement.** Water tiles were excluded but the underlying Harbor seabed still pushed additions far offshore. The footprint now excludes both. A selected anchor is checked against neighboring objects, planned bounds and spawns. Preview overlays carefully because reference geometry outside the authored layout is not included.
- **Connectivity.** Proximity alone cannot prove a route. The planner tries a bounded set of straight and curved approaches between existing junctions, checks obstructions, slope and water, then requires directed lane transitions across every new road segment in both directions. An incoming lake can have its hillside lowered at the approach. Only eligible unlocked mountain segments can be excavated on an existing landscape. Separate lakes may still need a manual approach.
- **Diagnostics.** The diagram shows lane geometry and highlights proposed links. Exit warnings cover road-owning districts only. Two disconnected pairs can each have exits. A full network reachability check, explicit boundary connection points and multi-ridge tunnel design are the next priorities.
- **Scale.** A chunk is an editable district in one project. All geometry still lives in the same layout. Profile several connected districts on phones before adding runtime streaming or unattended expansion. The city grid uses simple building volumes pending finished commercial assets.
- **Validation.** Regression coverage includes a four-district expansion, blocked approaches, two-way shoreline links, independent road undo/redo, controller Back, storage and layout round trips. A lane check cannot measure vehicle handling or clearance for every vehicle.


## Curved district connections

Use **Generate → River Valley → Add to this map → East** on Harbor Loop to review the highlighted curved bridge. **Connect → Connect districts** uses the same search on existing roads. The preview reports route length, alignment and water contact. The source project stays unchanged until confirmation.

- The search samples road ends and junctions across the map. It tries cubic approaches with offsets on both sides and ranks them by length, a penalty for water exposure and a small turn penalty. A shorter bridge can win over a long detour. A route through a blocked ridge or low water crossing is rejected.
- The deck follows distance along the curve. Each join shares a guardrail endpoint. The planner checks a 10% maximum grade and at least 2 m between the road surface and still water across the expanded water footprints. This is a road clearance check. It does not guarantee navigable headroom for boats or account for waves.
- A proposed route must pass the driving graph in both directions. Mid-road crossings without junctions are rejected. The planner leaves existing districts intact and may thin incoming decorative trees and rocks to keep a new district under the live piece limit. Existing districts are never thinned to fit a manual link.
- The default Harbor, Lake Aster and River Valley fixtures cover all eight side choices. Other seeds and hand-built districts may need a manually extended road, a different side or **Separate**. The search caps links at 1,600 m and allows one continuous mountain crossing per link.
- Check the bridge from road level in both directions before racing. The regression fixtures cover a hill bypass, a pond detour, a narrow canal, a blocked ridge, a rotated water overlap, rail seams and undo. Physical steering, waves and mobile frame times need separate playtesting.

## What was blocking the edit

| Finding | Change | Check |
| --- | --- | --- |
| Lake Aster always created another project. River Valley could only revise its own recipe. | Both generators offer **Add to this map** with a directional preview and explicit confirmation. Keep the standalone project options. | Open Harbor Loop, review on each side, cancel, add, undo, redo, save and reopen the same project. |
| A district could be hard to find among hundreds of pieces. | Enter the inserted district and retain separate blocks for the road, terrain, planting and structures. | Use the breadcrumbs to move between the new area and the existing workshop. |
| A layout exported by the editor could exceed the picker's 2 MiB cutoff. | Match the layout reader's 8 MiB file limit. Report live test constraints separately. | Round-trip the combined layout through the JSON reader. |
| The road rail category was absent from Routes. | **Connect → Road Rails** offers nine placements, a local installer and removal. | Check a straight, bend and terminal on level and sloped ground. Compare collision view before and after installation. |
| Small diagrams and outer frames competed with the names. | Themed headings and names, illustrated scenery, a larger leading sample on desktop and mesh-based installed rail portraits. | Check both phone orientations, keyboard focus and controller Back. |

## Using the private kit

Select the original road-fence-kit.zip in **Install Road Fence Kit** once per browser and site. The importer reads the ZIP directory to locate the OBJ and nested PBR archive, uses the eleven base colors and fits nine assemblies with eighteen supports. The two corner caps share the available rounded attachment color. It caches the OBJ and one 1536 × 1536 atlas locally. No commercial files belong in this repository, exported maps or multiplayer messages. The low detail option and devices without the pack use portable shapes. Collision view always uses the authored shapes. The installed render groups matching pieces into instanced batches and keeps existing panel IDs for selection.

## Limits and follow-up

- Placement uses the bounds of authored objects, planned areas and spawns. Ambient Harbor ocean tiles are excluded. Preview the site carefully on overlay maps, where underlying reference geometry is outside the authored selection.
- The added district starts alongside existing land with 12 m clearance. Auto link can add a road or bridge without moving existing spawns.
- Added river blocks are ordinary editable objects. The native river project's bend controls still belong to that original river. A repeating replacement layout becomes finite on confirmation.
- The preview reports omitted incoming trees and rocks when capacity is tight. It never removes existing scenery. Local draft limits and live server limits differ. Live estimates use compact JSON and 2,048 objects. Admission still depends on server checks.
- Installed straight assemblies have 1,760 triangles per panel. Instancing reduces draw submissions but leaves the triangle cost. Measure frame time and memory on physical phones before making this an automatic download. The installer does not distribute the kit to other players.

## Reproducible checks

From the frontend directory run `node --test --test-concurrency=1 tests/world-fence-placement.test.mjs tests/world-workspace.test.mjs tests/lake-aster.test.mjs tests/river-valley.test.mjs` and `npm run typecheck`. Public tests use generated triangles and synthetic ZIPs. Private archive import, visual fit, browser persistence and real-device performance require a separate check with the owner's archive.

## Mountain crossings and modular highways

District connections compare detours with a straight, dry pass through unlocked, solid mountain segments made of level boxes. The crossing needs clear approaches on both ends and can span up to 384 m. Low ridges get an open cut and taller ridges get walls and a roof. Check the proposed excavation in the link summary before applying. Undo restores the terrain with the road edit. Locked terrain stays protected.

In **Connect → Tunnels & Cuts**, select **Highway** for a 72 m section with a 9 m roadway, shoulders and two-way paint. Choose a road cut, set turn and grade, preview the collision cut and apply. Switch to Tunnel for the next section. It starts at the previous endpoint with the exit heading and grade. Set a new turn for each section.

Use **Install Tunnel System** with Tunnelsystem.obj, choose style A, B or C and optionally add a brick or concrete base-color tile. The finish wraps around the lining using generated coordinates. The selection applies across the editor on this browser. The original assets stay local and are excluded from world exports. Low detail and collision views use the portable structure. Fitting requires intact matching walls and roof, widths of 7–24 m and heights of 4–14 m. The road surface still supplies the driving geometry.

Separate FBX modules and bridge imports remain future work. Four-lane road artwork needs matching lane geometry and junction transitions before use.
