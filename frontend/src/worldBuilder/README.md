# Universal world editor

document/ is pure schema/geometry; state/ owns drafts/history/preferences; panels/ owns authoring UI; scene/ owns preview rendering. roads/, models/, vehicles/ supply asset-specific geometry/catalogs.

## Inspect items and test in staging

In private staging, open **Garage → World Editor → World updates → Inspect items** and click an item card to open its 3D preview directly. Search by name or collection and filter by category. **My world → Inspect shopping mall** opens the streamed mall prefab and its registered collision surfaces. The inspector also includes approved Gray House furniture, loft pieces, commercial buildings, piers, trees and evaluation craft. It uses the existing private release catalog and only requests the selected model; browsing cards does not download all models. Inspection requires no draft or placement.

Previews open in **Materials** view. Drag to orbit and scroll or pinch to zoom. Prefabs offer **Collision surfaces**, **Reset view**, and **Roof cutaway** when supported; the mall also offers **Include plaza**. Animated models retain detail selection and **Pause motion**. Dimensions appear beside the item name. Loading or failure states provide a retry or allow choosing another item. **My world** or Back closes inspection and restores menu focus. Inspection evaluates appearance and collision geometry while preserving the active draft and saved-world identity.

Final walking and driving tests run on staging through **Garage → Enter World**, using the existing shared San Diego–Baja world. Model inspection and an isolated editor test do not establish shared-world gameplay acceptance. Record the deployed world, asset and collision revisions for those final checks.

## Prepare world updates

Open **Garage → World Editor → World updates**. **My world** lists San Diego–Baja **Update drafts** with their name, local or saved-world-copy status, and last update. Click **Open update** to open that exact copy; **Manage** contains rename and individual deletion. **Continue update** opens the active regional draft, or the newest regional draft when none is active. **Create update draft** starts a named working copy for proposed changes to the same world. Harbor Loop is a road circuit within that region. Use **Districts** for proposed places, streets, connections and expandable survey references.

Older local maps are under **Archive**. **Delete old drafts** first lists the records to be deleted; **Delete archived drafts** then removes only those browser records. San Diego–Baja drafts and server-owned worlds are kept. Each captured project ID is rechecked before removal, and deletion markers prevent migrated legacy drafts from automatically returning. **Archive → Map templates** keeps older source maps and test layouts available for separate local experiments. Existing drafts are never automatically deleted or rewritten merely by opening this screen.

Inside an update, the shared top header has World / Generate / Connect / Build / Shop / Items / Test on the left and mirrored Undo / Redo / Save on the right. Shop is the free placement catalog, including All Pieces. The right work panel becomes a bottom sheet in narrow portrait. The app's gameplay rotation guard permits this editor in both orientations, including its admitted-session overlay. Hide preserves the current tool and route preview while clearing the panel from the world.

Overview follows persisted World → District → Block → Building groups. Area cards use the current authored geometry, breadcrumbs return one scope at a time, and Back restores focus to the area card just exited. Selecting a building opens its component objects. Add Object uses picture tiles, then a focused placement toolbar with height, rotation and optional snapping settings. Place Here or a scene tap commits a piece and opens Edit Object; Cancel removes the unplaced preview. Edit Object offers Move / Rotate / Size one at a time, with undoable nudges and access to Details. The existing precise inspector, collision, coastal generation and other advanced controls remain under Test → Detailed Tools.

**Test → Test & Save → Set up test drive** saves the device draft and opens admission to an editor session. Once admitted, **Apply & Test Drive** rebuilds that isolated session with the current edits. Choosing a save destination exposes **Save World & Test Drive** for an existing editable world; the shared main world must first be loaded through **Load shared town**. These controls retain the saved world's identity. Final user testing follows the staging entry path above.

Private staging also includes the same scenery in the placement catalog. In an editable world, use **Shop → Props** for street props, **Generate → Planting** for trees, or **Build → Structure** for the refinery. Search for “Staging” to find the new collections. Use the normal Add Object, place, rotate, resize, and save controls. The models use simplified collision shapes. Trees collide at the trunks, and the refinery uses separate obstacles around major machinery and buildings.

### Auto Trolley

Open **Connect → Auto Trolley**. Set start and end pins 48–384 m apart on supported terrain. Green dots mark open track ends. Snap connects to an end within 6 m. Choose **Preview trolley track** to compare the colored spans and peak grade with the 3D preview. **Add trolley track** commits one undoable edit and starts the next section at the exit. Keep using **Trolley** for manual work.

The planner compares direct and curved alignments, limits grades to 6%, and chooses surface track, lined tunnels, viaducts or clear water spans. Give road crossings long approaches. A flat 360 m run across a street at its midpoint gives room for a 7 m rise and descent. Inspect imported assets in 3D before saving. The lane map checks both directions. This tool authors track geometry only. Stations, schedules and moving trains on custom routes require separate work.

### Archived Times Square reference

Times Square is an archived source map; retained drafts remain available under **World updates → Archive**. It contains two boulevards, connecting cross streets, measured asphalt and sidewalks, two vehicle starts, and 19 named building or façade groups. Seventeen visible barriers mark street ends at the edge of the original artwork. In the editor, open a building group and select its survey object to inspect its footprint and world elevation. Collision view draws the fitted surfaces. The normal view draws the textured source once. At low detail, the street and building geometry stays visible as a simplified mesh.

In **World Editor → World updates → Inspect items → City backdrops**, click Times Square and tap a wall or select its building by name. The highlight follows that building’s surveyed surfaces, including sections assembled from several source meshes. The readout gives its width, depth, height, and base and top elevations relative to the street. Ads and lights are excluded from the building list.

The source vertices use different units from the map. Both the visual and the collision survey subtract the same X/Z center and vertical origin and apply a uniform scale of 8.5. The result covers about 322 × 478 m and reaches 99 m. The installed map uses the surveyed asphalt as its zero elevation and keeps each curb and façade at its measured offset. The art, pavement and fitted structures are locked to preserve their alignment. Placing **Times Square city backdrop** from **Build → Structure** adds only the visual to a custom project.

For the current fit, 968 reference rays from 1.2 m and 3 m above the street hit the same façades in the source and the simplified model. The largest distance difference among those rays was 3.6 cm. At 18–94 m, six of 1,814 reference hits on narrow upper details were lost. Some façades have open backs or incomplete roofs in the source.

With the private source installed, run `node scripts/build-times-square-colliders.mjs --check` to reproduce the survey. Run `node scripts/build-times-square.mjs --check` to check the installed map against that survey. The original scene is *City [time square ]* by abhayexe. [Original model](https://sketchfab.com/3d-models/city-time-square-a684cd575bf1495ebb4175ba564a655f) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

The legacy files `city.glb` and `city_rtx.glb` contain the same *City RTX* model by Gin Kern Creative Cloud. Its embedded license is CC BY-NC 4.0. This asset has no active editor or gameplay entry. [Original model](https://sketchfab.com/3d-models/city-rtx-8a91b84bd6874ea6a713a34e5383c5b5) · [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).

To try the evaluation vehicles, use **Test → Set up test drive** and enter the editor session. Reopen World Editor, select a **Test vehicle** in **Test**, and choose **Apply & Test Drive**. Keep a team spawn clear for the longer trucks. The prototypes use the game's four-contact chassis solver and chase camera. The tractor and trailer move together as one body. The traffic pack's separate wheels rotate and steer. The patrol car and white-trailer model use rigid visuals for this pass.


The compact upper-right Map control expands the current area's plan outside the scrolling inspector. Camera expands orbit, zoom and pan only when needed. The construction grid appears while selecting or placing an object instead of covering the open-water overview. Choose **Connect → Tunnels & Cuts** to preview a cut, inspect it with the panel hidden, then apply or cancel. Applying adds its geometry to the current scope in one undo transaction; a cut that completely removes a mountain also removes only its stale object membership.

The camera fits the measured visible stage above or beside the inspector, preserving the user's orbit pose across panel and orientation changes. Saved geographic camera bookmarks retain the same framing. Save status stays in the inspector heading; other updates open a dismissible detail dialog without covering header tabs.

The Harbor Loop Projects cover is the accepted generated concept, not a runtime screenshot. The installed starting world is the editable physical blockout described in [Harbor Loop](../../../docs/HARBOR_LOOP.md). The [physics plan](../../../docs/HARBOR_PHYSICS_PLAN.md) records existing watercraft support and the separate buoyancy/flight milestones. See [navigation status](../../../docs/WORLD_BUILDER_NAVIGATION.md) for the remaining terrain, water and building-interior tools.

The installed world selector chooses the source `map_id`; a named local project's ID owns its browser save slot. Multiple projects can use the same installed map without sharing edits. The project name labels that local draft and does not rename a server world. Coastal District has its own registered source map. Its generator switches to that installed map and preserves the previous project or legacy map draft.

## Find a world prop

The 19 high-quality **Garage Workshop** props are also available as individual
World Builder pieces and inspection entries. Their garage IDs are preserved.
Their current world colliders follow the object's outer box, so the space under
benches and inside shelves stays solid. Select a prop and use **Collision View**
to check its placement. See [shared item coverage](../../../docs/ITEM_CATALOG.md)
for the complete environment catalog, compatible finishes and preparation gates.

Open **Build → All Pieces** or **Connect → Bridges / Tunnel Pieces**. Search by placement ID, source name, role or use, such as `viaduct`, `pond footbridge`, `tunnel opening` or `evacuation opening`. Select a result to see the collision evidence and any measured road widths. **Compare versions** switches the placement preview, so you can try another model before placing it.

From the repository root, Node 24 can return the same catalog as JSON for an authoring tool.

```sh
node scripts/world-prop-catalog.mjs "tunnel opening"
node scripts/world-prop-catalog.mjs --family bridge-span
node scripts/world-prop-catalog.mjs --id prefab-wb-highway-entrancec
node scripts/world-prop-catalog.mjs > world-props.json
```

Each record has its saved placement `id`, readable label, source collection, role, family, dimensions in metres and delivery method. Measured transport decks also include centerline length, width, elevation range and straight or curved alignment before placement scaling. `sameArtIds` identifies the same detailed source by its LOD0 SHA-256 or its asset path and mesh node. Shared art can serve different gameplay roles, such as a fuel station and a repair shop. `alternativeIds` lists other art in the same prop family. Source names, similar dimensions and matching proxy boxes alone never establish shared art.

Search ranks matches using authored examples in playable layouts, a registered model, measured collision, road paths or sockets, and available LOD definitions. The editor also considers locally installed detailed transport models and the active staging release. A local-pack entry can be placed with its structural preview. The `usedIn` field identifies an example of placement or scaling, such as the stone module fitted to the pond. These are engineering and authoring signals. Visual approval is a separate human choice.

## Lakeside circuit

**Generate → Lake Aster** previews a seeded route and creates a separate editable project with a lake, graded two-way circuit, vaulted tunnel, hills, pines and outcrops. See the [landscape pipeline](../../../docs/LAKE_ASTER.md) for the current limits and the route to river tools, city districts and full-map generation.

## Editable river and ridges

**Generate → River Valley** lets you drag or nudge nine bends, set bank width and ridge height, pin handles and move a raised crossing. Review changes in an existing valley and apply them with one undo. [River Valley](../../../docs/RIVER_VALLEY.md) covers independent drafts, hand edit protection and limits.

## Projects and persistence

`state/worldProjectStorage.ts` validates one complete record per project under `avenlab-world-project-v1:<project_id>`. `state/worldProjectDatabase.ts` stores those records in the native `avenlab-world-projects-v1` IndexedDB database. Large project documents no longer compete with profiles and preferences for the small synchronous `localStorage` allocation. Each record contains its metadata and the complete map source with the current `authored_layout`. One transaction keeps source, layout, scope groups, spawns, source revision/signature and quest metadata together; save success waits for transaction completion. A failed write leaves the previous committed record intact. Summaries are discovered from the same records, without a separate metadata index.

Existing project records in `localStorage` are copied without removing or rewriting their original bytes. The IndexedDB version takes precedence after migration. Deletion records prevent an old copy from reappearing when the project list refreshes. Browsers without IndexedDB retain the legacy storage path and its explicit quota errors; an available but blocked or failed database must not be reported as a successful save.

`state/worldProjectStore.ts` exposes `useWorldProjectStore`, async `listWorldProjects()` and async `readWorldProject(id)`. Persistence and project-navigation actions must be awaited. The active context records the project ID, source map ID and optional authoritative saved-world ID. Its `view` distinguishes the project picker from editing without leaving an admitted editor session. Preview storage uses a separate namespace.

The UI calls these actions from `state/builderActions.ts`:

- `createWorldProject({ name, source, layout?, template? })` validates, persists and opens a unique browser project. It does not create a server world or register a new installed map.
- `openWorldProject(id)` restores that project's source and layout; in-session collider/layout undo histories stay with its project ID, even when multiple projects share a map.
- `saveActiveWorldProject()` saves both active authoring stores together and resolves with success only after the write commits. Saved markers refer to the exact committed snapshots; edits made while a write is pending remain dirty. Existing source/layout store save methods also respect the active project slot.
- `returnToWorldProjects()` saves before showing the picker and retains the source, scene and underlying editor session. A failed save keeps the current project open.
- `renameWorldProject(id, name)` changes the browser draft; `removeWorldProject(id)` removes only that browser record and cached session. Neither sends a shared-world mutation.
- `importLegacyWorldProject(mapId, name?)` and `migrateLegacyWorldProjects()` copy old map-keyed drafts into unique projects. Original `avenlab-world-builder-v1:<map_id>` and `avenlab-layout-v1:<map_id>` records remain untouched. Repeating migration does not overwrite a newer migrated project. Deleting a migrated project retains a compact dismissal marker so automatic migration cannot re-create it. Explicit import can still recover its untouched original.

Opening a project resets transient navigation focus. Persistent district/block/building membership stays in `WorldLayout.groups`. Placing an object inside the current scope adds its membership in the same undo step as the geometry.

## Saved worlds and testing

`map_id` identifies an installed environment; numeric `world_id` identifies an existing server-owned saved world. `loadSavedWorldDraft(worldId, mapId)` uses the existing permission-checked `editor_document_get` operation, then opens a browser draft that references that same `world_id`. It creates no additional server authority. The explicit test action defaults to that saved-world destination. Opening a separate local project resets the destination to **Test session only**, including when its `map_id` is identical.

The server still requires a joined editor slot for document loading and live application. Saving a world requires edit permission and an empty target world. `editor_apply` validates and builds before replacing the isolated editor runtime; local autosave never invokes it. Its current live-test limits are 1 MiB per incoming message, 2 MiB per resolved document, 2048 submitted authored pieces, 512 raw road/building colliders and at most a 3×3 fixed grid. Large edits to the installed San Diego–Baja map use a digest-bound patch: changed/new objects and removed IDs are reconstructed against the server's exact compiled base. That verified path can resolve to more than 2048 objects while retaining the native object and collision limits; ordinary full submissions cannot. A stale base is rejected, and saved worlds keep the complete resolved document. These limits remain narrower than browser authoring limits, so some drafts still need changes before a successful live test. Project deletion does not delete the saved server world.

Browser storage is device-local and subject to quota/clearing. Export a portable map/layout copy for backup. The local project's complete layout is included when exporting its map source. Undo histories survive switching projects during one application session, but are not serialized across browser reloads.

If a new draft cannot be stored, creation keeps its name/form and leaves earlier projects intact. Quota and blocked-site-storage errors have separate actionable messages. Retry after storage is available; the editor never silently clears another draft or labels an unsaved project as saved. The reported Create Harbor Loop failure was confirmed by its `localStorage.setItem` quota error; the IndexedDB migration addresses that storage bottleneck rather than changing world generation.

`frontend/tests/world-projects.test.mjs` exercises independent same-map projects, source/layout history, metadata retention, fresh-session reopen, non-destructive migration, quota failure, saved-world destination scoping, stale/rejected document responses and scope placement undo. `world-project-storage.test.mjs` checks transaction completion/failure, full legacy storage, migration precedence and deletion markers. `world-project-async-ui.test.mjs` checks pending rename/delete/save, leaving only after a committed save, and stale template fetches. Those tests are persistence/navigation evidence, not multiplayer deployment or physical-device performance evidence.

`world-project-overview.test.mjs` checks regional/archive classification, ordering and identity retention. `world-project-inspection-flow.test.mjs` renders the project panel against real draft storage/actions and checks direct opening, read-only inspection, Back focus and archived-only deletion. `world-item-inspection-catalog.test.mjs` and `world-item-inspection-ui.test.mjs` check the metadata-only catalog and one-click selection controls with the WebGL boundary isolated. These tests do not prove live GPU rendering, collider physics or a placement in a shared saved world.

## Installed map catalog

Harbor Canal Fleet replaces the retired Harbor Fleet Classic template. Existing hosted rooms keep their world ID, permissions and saved edits. Browser projects retain their project IDs, authored objects and source metadata. Layout-only Classic drafts use the current Fleet source beneath their own saved layout.

World catalogs are generated from installed Rust assets by scripts/sync-world-builder-map.mjs. Do not hand-edit the generated maps.json. Add a matching schema-2 <map_id>_colliders.json, then dev auto-refreshes or build/redeploy production. metadata.name and metadata.description label the entry. Rust validates/discovers installed files on demand. A browser project does not add an installed source map. It can be tested or saved to an authorized world based on an installed environment through the existing editor workflow; publishing a new installed environment remains a separate source/build/deployment operation.

## City Parcels

`generation/cityParcels.ts` extends Downtown with a seven-block Exchange district. The preview and map use the same parcel footprints and shop recipe. Each block owns its pavement and each child building owns one transform. An open strip on Civic straight admits the road to the garage. The timed course retains its original road IDs.

`generation/exchangeAlignment.ts` drives the Grid and Diagonal options. The cross streets and the 17° boulevard intersect on their actual axes. Fitted terrain triangles serve as both pavement and collision for the four angled walks. Keep infill outside the measured landmark extents. Run the [local survey](../../../docs/WORLD_DESIGN.md#city-parcels) after changing any pivot or width. The renderer adds a shared grain tile, roof trim, weathered sills and distance-based street tree geometry. The low setting skips the texture tile.

`scene/parcelPack.ts` verifies each stored GLB range of Exchange-Streets.zip or the original Exchange-Parcels.zip. Sites 0–4 retain their original identity. Sites 5–8 represent the two Crown and two Flatiron units. Model order, pivots, measurements, ranges and hashes must change together for a new pack. Leave the private source and ZIP outside Git. The renderer replaces nearby proxies individually and releases retired scenes. No active model is needed for map export, collisions, parking, or GPS.

`generation/exchangeStreet.ts` places furniture inside each block and adds storefront trim to the building transform. `scene/ShopFronts.tsx` draws all shop names and merchandise with one shared atlas per layout. The canvas is generated locally and discarded on unmount. `scene/ParcelWindows.tsx` shares one repeating window tile across simplified façades at normal detail. Keep the largest B2 export below the 1 MiB editor message limit.

Run `node --test tests/world-parcels.test.mjs tests/world-workspace.test.mjs` from frontend. The ignored Rust `parking_spiral_exchange_parcels` fixture uses Node 24 to sweep 44 lanes per layout, both diagonal wheel tracks, B2 approach and return, then checks every bay.

## Marinas and beaches

**Generate → Marinas & Beaches** builds yacht and fishing harbors, cruise and container terminals, marina coves and dune beaches. **Moor at a pier** fits a registered ship to an existing pier and checks its departure. Use **Furnish existing shore** to plant and furnish an existing sand or grass patch. The [waterfront guide](../../../docs/WATERFRONT_EDITOR.md) covers placement, previews, reproducible seeds and the San Diego references.

## Regional Drive

See [Regional Drive and older worlds](../../../docs/REGIONAL_TRAILS.md) for the trail GPS, rail rebuild and driving checks.

**Generate → Regional Drive** joins the Downtown, Airfield and Alpine road networks in one new project. Pick any of the three starts. Follow the gold links for the 7.14 km tour or take the dotted coastal loop. Each district has 64 return bays across two garage levels. **Load local GLB** optionally selects a measured Exchange Avenue block for this tab. Review **Inset walls** at street level and switch back with **Remove model**. A project save contains only the shared layout and approximate building volumes. See [Regional Drive](../../../docs/WORLD_DESIGN.md#regional-drive) for the route, detail distances and acceptance checks.

## Downtown Circuit

Open **Generate → Downtown Circuit**. Select **Basement** or **Starting grid**, then choose one or two basements below the street deck. Use **Previous mix** and **Next mix** to vary 87 buildings around the same roads. **Create separate project** keeps the original draft intact.

Follow the up arrows and turn right out of the Civic Center. The dashed section on the preview passes below two streets. A closed tunnel disables the lap and leaves surface routes available for GPS. See [Downtown Circuit](../../../docs/WORLD_DESIGN.md#downtown-circuit) for distances and checks.

## Airfield Circuit

Open **Generate → Airfield Circuit** and choose a rooftop or grid start. Change the airport garage between three and five floors. The orange marker follows the selected start and the blue section crosses the tidal inlet. **Create separate project** preserves the original map. Use **Lanes → Run test lap** to check the route after editing. See [Airfield Circuit](../../../docs/WORLD_DESIGN.md#airfield-circuit) for measurements, GPS behavior and the native clearance check.

## Alpine Circuit and scenic roads

Choose **Generate → Alpine Circuit**. Start with seed 41, **Forested peaks** and **64 · Two decks**. The small plan shows the viaduct in blue, the tunnel in gold and the parking entrance at P. Try **Next seed** to change the ridge bends and crest, or type the same seed to reproduce a route. **Create separate project** leaves the current draft intact.

Turn on **Switchback pass** to route the timed lap up the west slope through two hairpins. The plan updates the distance, crest and maximum grade before creation. Seed 41 shows 2.82 km, a 44 m crest and a 9.6% maximum grade. The switchback route uses Open forest on wooded maps to leave room for rails and embankments. Turn it off to restore your previous forest choice. The original road stays available with the switch off, and saved projects keep their existing layout.

Two other controls affect the scenery.

- **Outer ridges · +180 m** adds eight editable terrain patches around the valley. Open the **Outer ridges** district to edit them.
- **Open forest** keeps 560 of the 880 trees and rocks at their original locations. Choose it before creating the project if you plan to carve extra roads. With both scenery options enabled on the original road, the two-deck project starts at 1,618 pieces out of the 2,048 allowed for a live test.

During a drive, nearby pines retain their grass and branch layers. Distant pines use simpler crowns. The editor keeps full tree geometry for selection. Existing projects get the rendering change automatically.

Create a new project to try the longer tunnel approaches and fitted bend markings. Existing projects keep their saved road geometry. With Switchback pass off, seed 41 shows a 2.20 km loop. From the start stripe, cross the viaduct, drive through the mountain, climb the winding ridge and descend to the junction. Stay on the main road for another lap or turn into the garage. Under **Test → Detailed Tools → Lanes**, choose **Run test lap** to check the directed route after edits. Use **Apply & Test Drive** for a vehicle check. The structural preview works without local art. Install your private structures ZIP on each device for detailed close views.

For a faster check, choose **Test pace → Fast lap** and **Run test lap**. The mint line follows the circuit. Red marks expected braking zones before bends, dips and crests. Watch speed and distance below the map, then compare lap time and peak speed after an edit. Changing the pace or the layout stops the driver. A broken circuit disables the lap until its connections are repaired.

The preview uses a dry bicycle model. It does not apply brakes to your car or change the exported lanes. For a BRZ suspension check, run the [server driving tests](../../../docs/WORLD_DESIGN.md#alpine-circuit-and-scenic-roads).

Use **Connect → Scenic Roads** to add a **Sweep**, **Hillside S** or **Hairpin**. Turn the bend negative to reverse direction or use a negative average grade for a descent. The sketch runs from white to gold. Both ends level out. **Preview** reports terrain changes and clearance warnings. Inspect the cut, then select **Apply route**. The exit position and heading become the entry for the next segment. **Undo** restores the previous terrain, plants and road in one edit.

The same presets are available for roads, tunnels and underpasses in the excavation tools. Open cuts lower unlocked terrain triangles, remove trees and rocks in the corridor and move nearby plants onto the reshaped slope. A covered route needs enough headroom below the surface. Cut an open approach first if the bore would break through a hillside. Imported model clearances still need a vehicle test. If the project hits its object limit, try a shorter cut or start with Rolling hills.

## Summit Crossing and modular transport

Open an editable project and choose **Generate → Summit Crossing**. Pick a seed, forested peaks, rolling hills or desert ridges, **32 spaces** or **64 · Two decks**, and steady lights or gentle flicker. **Create separate project** leaves the original draft intact. The generator connects a garage, river viaduct, graded tunnel and city underpass. The cross street runs independently overhead. Use **Lake Aster** for a lake circuit or **River Valley** for an editable river alignment.

**Ridge loop** is selected by default. Seed 41 with **Forested peaks** makes a 1.67 km circuit. Drive under the city street, follow the dirt track through Pine Bend to Summit Overlook, then take River Descent back to the lower garage aisle. **Desert ridges** changes the return to sand through Mesa Bend, Sandstone Ridge and Dune Run. The three circles in the preview mark the stops available on GPS. The distance above the seed field measures just the return trail. Use **Test → Detailed Tools → Lanes → Run test lap** to check the full circuit. Choose **Point to point** to leave the underpass open for another extension.

For an untouched original Summit Crossing, choose **Rebuild this crossing** to add the return and replant both banks in the current project. The rebuild keeps the original seed, terrain type, lighting, parking levels, bay identifiers and return poses. **Undo** restores the full previous layout. If you have customized the crossing, use **Create separate project** to keep those edits intact. Save before leaving the editor.

### Detailed transport scenery

In **Connect → Transport Kits**, choose the original private `Avensky-Transit.zip` under **Detailed streets and transport**. Use Auto or High detail. The same picker is in **Build → Parking**. Installation and removal apply to the current browser and origin. The original layout remains editable, including the reserved bays, spiral ramps, road slabs, rail colliders and tunnel ceiling. Low detail, distant views and uninstalled browsers retain simplified scenery. Collision and wireframe views use the authored parts.

| Project | Detail to check |
| --- | --- |
| Airfield Circuit | Three parked passenger jets, twelve moored yachts, fitted piers and twin steel arches over the inlet. The gate apron has a concrete finish. |
| Spiral Plaza and the Airfield garage | Floor and wall finishes, modelled columns, ducts and soffits on covered levels. The roof stays open. |
| City Parcels and Downtown | The same garage treatment in the podium. Six 16 m tiled sections in the Exchange tunnel. |
| Summit Crossing and Alpine Circuit | Measured viaduct and tunnel models from the structures catalog, plus fitted parking surfaces. |
| Regional Drive | The transformed inlet bridge, marina, terminal, downtown and alpine pieces use their existing map anchors. |

The scene verifies each stored GLB range before import. The close-up meshes share geometry by family and release their textures outside the viewing range. The bridge follows ten contiguous road spans and drops the arches if a span moves out of alignment. Scanned asphalt uses world coordinates and shares the existing rain shader. The separate parcel ZIP supplies the buildings.

The public city renderer includes a 512 × 512 derivative of Rob Tuytel’s Asphalt 02 scan. The photographed patch repeats every three metres on detailed street slabs. One texture supplies luminance, surface normals and roughness. The renderer can also use the higher-resolution maps from the private Transit pack. [Asphalt 02](https://polyhaven.com/a/asphalt_02) · [CC0 license](https://polyhaven.com/license)

The private pack includes parts from the supplied garage, BridgeSet and Highway Tunnels, with [Asphalt 02](https://polyhaven.com/a/asphalt_02), [passenger airliner](https://mint.gg/free-3d-models/commercial-passenger-airliner) and [motor yacht](https://mint.gg/free-3d-models/luxury-motor-yacht). Aircraft and boats are static scenery. Preserve the original files privately. Keep the ZIP and its contents out of public commits and map exports.

### Other structural pieces

**Connect → Transport Kits** lists the combined catalog. **Connect → Tunnel Pieces**, **Connect → Bridges** and **Build → Parking** narrow it down. Install the private Avensky-Structures.zip through the file picker on each authoring device for close-up geometry. The installer checks the archive and models by SHA-256, persists them locally and supports removal. Maps hold identifiers and transforms. The shared structural preview and physics work without the archive. The close views use neutral finishes. Keep the commercial meshes, original textures and ZIP private.

Select a drivable model and choose its level, end, next piece and orientation. **Snap to road** aligns the deck edges, including elevation and yaw, and inherits the parent group. Widths must match within 25 mm. Check the grade, surrounding terrain and clearance after placement. This is a one-time fit. Moving a piece later requires checking its joins again.

- Across BridgeSet, Highway, Tunnel System, Modular Tunnel Segments and Parking, 57 of 145 parts supply 61 measured road paths. Four have independent upper and lower decks. The other 88 supply structures and details. Collision uses simplified deck, wall, roof and prop shapes. The separate map kit contributes 28 highway and four stone bridge entries. Its two supports carry no traffic. The narrow road, wide road and intersection also generate lanes.
- Keep the surface solid and the model floor visible with collision enabled. Paths follow the transformed deck through grades, bends and nonuniform scaling. Keep the driving surface at least 2.2 m wide and adjacent endpoints within 14 cm horizontally and 25 cm vertically. A tunnel shell alone supplies no roadway. Fit the H27 bend inside the curved mountain bore or use **Connect → Tunnels & Cuts** for an excavated route.
- Bridge spans, coastal crossings, ramp landings and the lowered canal lift use the actual deck height. The broken coastal bridge ends at the gap. Use **Test → Collision View** to inspect joins, then drive both levels independently.
- The terrain grid drives both visible slopes and native ground triangles. The tunnel gets a separate cap and the water a submerged bed. Distant pines and rocks are visual scatter. No purchased landscape is required.
- Parking rails, viaduct rails and measured roadside panels detach individually. The fitted highway lamps move with their road and break independently of those panels.
- Generate a new **Summit Crossing** with two parking decks to try all 16 guide posts. Each powers one or two nearby ceiling strips. A damaged post dims its strips and a broken post cuts their power. Reduced motion keeps brightness steady at each damage level and suppresses the fall. Older projects keep their original strips without adding posts. Use **Create separate project** to try the new layout.
- The [parking plan on page 189](https://www.utah.gov/pmn/files/1214761.pdf#page=189) supplies a 60 ft double-loaded bay with 9 × 18 ft stalls and a 24 ft aisle. The [Walnut Street garage study](https://repository.upenn.edu/server/api/core/bitstreams/311ee318-c822-46dc-9464-2c198f5111d9/content#page=84) informed the end turns. A generated 4 m rise and two 10 m landings extend the single-level source.
- Keep each non-solid `parking-bay` marker centered 3 mm above its floor, 2–4 m wide and 4–8 m deep, with a stable ID and local +Z pointing away from the aisle. Use **Test → Test & Save** to save to an eligible Free Drive world, then join that world for [reserved parking](../../../docs/WORLD_DESIGN.md#driving-routes-and-reserved-parking). A local draft alone cannot accept reservations.

Run `cd frontend && node --test tests/world-transport.test.mjs tests/transport-lane-coverage.test.mjs tests/driving-lanes.test.mjs` and `cargo test --locked --manifest-path avenlab-server/Cargo.toml measured_transport` from the repository root in separate shells. For a driving check, take the upper ramp down to the viaduct, check wheel contact at both portals, then drive the lower and upper crossing independently. Check rail damage, reload the draft, test without local geometry and profile both phone and desktop.
