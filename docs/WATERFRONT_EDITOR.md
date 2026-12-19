# Marinas and beaches in the World Editor

## Guided yacht-club creation

On a **San Diego–Baja Regional Practice** or **Mini San Diego** draft, open **World → San Diego places → Yacht clubs**. Select a named club, choose **Locate in this draft** to view its mapped reference, or **Design a similar yacht club** to open the waterfront generator with **Yacht guest arrivals → Yacht club restaurant** selected. The named venue is a **design reference**; it does not silently replace existing waterfront geometry or paste a full-scale club over the map pin. The regional San Diego Yacht Club is already modeled; the other club locations are reference points until a district is explicitly authored there.

For ordinary new projects, open **Generate → Marinas & Beaches → Build new waterfront**:

1. **Choose waterfront use**: Yacht guest arrivals, Marinas & berths, Beaches & launches, or Working harbor.
2. **Choose layout**: a compatible editable waterfront recipe, optional visitor parking where supported, and a reproducible seed.
3. **Preview and place**: **Add to this map** previews a chunk alongside the active district; inspect the road connection, berth counts and clearance before committing. **Create separate project** keeps it independent. Preview/cancel does not change the current saved draft.

**Furnish existing shore** and **Moor at a pier** are separate tasks with their own preview-and-apply steps. Once a restaurant landing is present in the current draft, **Preview yacht arrivals**, **Watch guests unload** and **Stop arrivals** remain available as a transient rehearsal. A rehearsal never adds animated actors to saved layout files.

The panel warns when fewer than 80 layout-object slots remain. Regional maps near the object limit may need a separate project or capacity-aware placement rather than another large generated club. The 1:8 regional model and full-scale generated district are **different scales**; the reference workflow deliberately avoids automatic overlay or duplication.

### Geography-aware club placement (regional drafts)

In **World → San Diego places → Yacht clubs**, select a club and use **Preview club at map pin**. This is a separate, map-scale workflow from **Design a similar yacht club** (the latter builds a full-sized project beside the current area).

- The geographic reference is projected into the regional or Mini San Diego world at 1:8 horizontal scale. Pick a seaward heading (**South/East/North/West**) and optionally **Shift toward land / Shift toward water** in four-game-metre increments. The orientation and shift are manual because a reference pin is **not** a surveyed pier alignment.
- The compact prototype includes an existing café GLB, a restaurant terrace and gangway, a visiting superyacht, a waiting yacht, two member docks with moored boats, and a small entrance sign. It uses existing fitted vessel hulls and asset IDs.
- The preview checks authored shore elevation, continuous water at the guest approach, gangway grade, existing solid objects (including GLB envelopes), object limits and the 2 MiB live payload before **Place club at map pin** is enabled.
- **Place** adds one editable district with grouped pieces; **Cancel preview** leaves the draft untouched, and **Undo** removes an applied district. If no modeled water or a solid obstruction exists, adjust the orientation or use the full-size separate-project generator until the shoreline is authored.
- A modeled San Diego Yacht Club already exists on the regional map. It cannot be duplicated with this tool; select the existing clubhouse and docks instead. The tool never replaces survey terrain, existing docks, or world identifiers.

**Important**: This is a scale-correct initial *placement* tool, not a claim of precisely surveyed San Diego docks. Boat placement is initially static at each geographic site. The full-sized restaurant landing keeps its established passenger-arrival rehearsal; regional-scale guest animations, navigation lanes and measured shore cuts require a later milestone.

### Regional yacht-club guest arrivals

After placing a compact geographic yacht-club district, reopen its entry in **World → San Diego places → Yacht clubs**. The **Restaurant guest arrivals** controls now offer **Preview yacht arrivals**, **Watch guests unload**, and **Stop arrivals** for that selected club.

The editor rehearses two arrivals in sequence: the visiting superyacht approaches and unloads four scaled guests across its high-deck boarding ramp, clears the shared berth, and the second yacht proceeds from its holding position to unload three guests via the lower-deck ramp. Visitors cross the existing gangway to the restaurant. Both small ramps use actual deck heights from registered yacht collision geometry, rather than drawing a floating path.

This playback is **editor-only**: it creates no persisted actors, changes no authored boat moorings, and can be stopped or scrubbed without changing the saved draft. Compact passengers use regional character scale to match the 1:8 yachts. Damaged or moved ramps, missing required club parts, or a new obstruction along the route disable the affected rehearsal until the author clears the route.

Regional passenger movement is an **authoring preview**, not a new NPC transport contract or a claim that the site's original real-world dock alignment was surveyed. Live passenger AI, road-connected ride-share unloading and full coastal-channel clearance remain separate tasks.

### Regional yacht-club Ride Share (server-authorized NPC fares)

A published **San Diego–Baja Regional Practice** or **Mini San Diego** free-drive room can offer Ride Share jobs once it contains **two distinct yacht-club visitor-access districts** with usable ground-level visitor roads. The phone's **Ride Share** app then offers NPC group pickups between registered club curbs. Merely placing a geographic pin, a decorative curb or an isolated parking lot does not qualify.

The server discovers stops from the **admitted room's authored layout**. Each stop must have a parent yacht-club district, the visitor-access group, a fitted pickup curb, the pedestrian link, a road approach and at least eight standard parking bays. Two locations must be at least 45 game metres apart. Trip IDs, destinations, party sizes and fares are generated on the server, not supplied by the player.

The existing Ride Share workflow is reused: choose a compatible car, start a shift, accept an NPC group of a size that fits the passenger seats, arrive within six metres of the curb, stop with the wheels grounded, board the group, drive the physically metered distance, and safely stop at the second club to collect the fare. Back seats fill first. An airborne shortcut, a large teleport, a moving car, or a car lacking enough passenger seats does not complete a paid transfer.

**Scope boundary:** This milestone extends **NPC Ride Share fares**, not regional Harbor Taxi or player-to-player bookings. Harbor Loop's existing taxi fallback, live player boarding, towing and freight remain unchanged and are not enabled by copying a regional map ID. Regional pickup and drop-off are server-validated; pedestrian boarding animations and an NPC taxi fallback for regional worlds remain later milestones. If a map has fewer than two valid clubs, the phone cannot start a regional shift.

### Club roads, visitor parking and passenger pickup

After the compact regional yacht club has been placed, open **World → San Diego places → Yacht clubs** and choose **Preview visitor access**. This is a separate, optional and undoable addition: a street-connected visitor approach, eight marked parking bays, a side pickup/drop-off curb, an entrance apron and a pedestrian path back to the clubhouse.

The planner searches for **open ground-level two-way road ends**, not a visual street that merely passes nearby. It refuses high-speed viaducts, tunnels, elevated bridges and dead-end pavement without actual traffic lanes. The generated road is checked for **two-way lane-graph connections** to the existing network before placement can be confirmed; if no valid road end faces the clubhouse, add or extend a suitable street first.

The ordinary World Builder parking kit supplies independently editable parking-bay return positions. The passenger pickup curb is reserved as an authored location for future taxi/ride-share jobs; this release does **not** add a live ride-share NPC driver or active passenger pickup task.

The preview samples dry terrain, grade changes and level visitor-lot ground. It rejects overlapping buildings, shore water, unsafe street paths, blocked walking routes and full live maps. **Add visitor access** commits a new child group under the yacht-club district. **Cancel** never changes the draft, and the single **Undo** action removes the entire access addition. Older yacht-club layouts remain compatible.

Open **Generate → Marinas & Beaches**. Select a style and seed. **Add to this map** previews the new district and any road link. Confirm the preview to place it, or choose **Create separate project** to start a new layout. One undo removes an addition. Docks, boats, terrain and furnishings remain editable.

| Style | Waterfront layout |
| --- | --- |
| Yacht basin | Three parallel docks each hold ten boats on each side. Cruisers, sailing catamarans, dinghies, runabouts and center-consoles fill 60 slips. A 60 m superyacht lies alongside the shore-facing walkway. The fairways lead to an opening in the breakwater. |
| Marina cove | Two double-sided docks hold 40 boats, including one solo and one tandem kayak. The public launch ramp reaches the water separately from the pedestrian gangway. |
| Yacht club restaurant | A coastal members clubhouse adds changing rooms, four showers, a salon, an excavated pool, a tennis court and sailing facilities beside the waterfront restaurant. Landing Stage Pier timber decks replace the 93 m guest landing and both 20-boat member docks. A 60 m superyacht and a 40 m motor yacht share the guest landing in turn. |
| Dune beach | A gently rolling backdune, marked shore access, coastal grass and scattered windswept pines lead to open water. The sand at the waterline stays clear. |
| Cruise terminal | The 290 m Celebrity liner and the 204 m Harbor passenger liner occupy opposite sides of the pier. Both have midships landings, with baggage handling and a pickup shelter ashore. |
| Container terminal | A 160 m container ship lies beside a cargo pier with container stacks, forklift access and a shore-side freight office. |
| Fishing harbor | The green fishing boat, wooden fishing boat and BOA trawler share two service piers. The spacing includes the trawler’s outboard gear. |
| Superyacht quay | The 60 m stepped-glass superyacht, 40 m motor yacht, 38 m Frickies yacht and 15 m flybridge cruiser share two piers. |

**Moor at a pier** fits one vessel into an existing district. Select a pier or quay wall and a vessel, then choose **Preview berth**. The editor tries both sides of the pier and both headings. It checks the full model width, water coverage, draft, overhead clearance and a straight departure of one vessel length beyond the bow. **Moor vessel** adds the ship to the pier's group. Undo removes that placement. This mode places the ship. The four complete harbor styles also supply boarding ramps and shore facilities.

On the **San Diego–Baja Regional Practice** map, open **B Street Pier & Cruise Ship Terminal → Visit the modeled waterfront** to see the Celebrity liner on the north side of the pier. The ship and pier use the regional map's 1:8 scale. Broadway Pier remains open beside it.

The preview counts occupied slips separately from alongside berths. In the layout tree, open **Docks and slips → Dock A** to select that row's main walkway, finger piers and boats. Each boat has a slip label. The marginal walkway connects the rows to the shore gangway. Rows of docked sailboats show standing masts with their sails down.

The installed **San Diego–Baja Regional Practice** map has two populated docks at **San Diego Yacht Club** and two at **Marriott Marquis Marina**. Each dock holds 20 boats. In this larger map, a row of matching boats is selectable as a group to fit within the live editor's map limit. Each hull keeps its own collision shapes.

San Diego Yacht Club's two regional member docks now use the Landing Stage Pier
materials and fitted geometry. Each dock is one editable assembly with a main
walk and ten separate finger surfaces; the spaces between them remain open water.
The full clubhouse and amenity grounds are in the **Yacht club restaurant**
generator. Existing saved projects retain their authored placements.

To furnish a beach or park that already exists, use **Furnish existing shore** and choose a style. **Preview furnishings** covers the selected sand or grass patch. **Preview all shores in this area** finds shoreline patches across the active area and its nested blocks. The preview shows how many patches actually receive new pieces. Apply the preview once or cancel it. One undo restores the whole area.

The tool fits the existing park props and trees to the terrain's collision triangles and checks nearby water, paths, roads, structures and player starts. A small or steep patch may have room for only a few props. Repeating a pass with the same seed preserves occupied slots. Each new piece stays with its patch's group so it can be moved or removed individually afterward.

In a nearly full project, the preview shares the remaining piece and collision-shape capacity across the shores. It admits whole groups (such as a bench and its bin) and reports how many proposed pieces fit before you apply them.

## Yacht club restaurant arrivals

In **Generate → Marinas & Beaches**, select **Yacht club restaurant** and add it to the current map or create a separate project. Choose **Preview yacht arrivals** to watch the 60 m yacht come alongside the restaurant. The 40 m yacht waits astern while the first party crosses from the stern deck to the dining terrace. After the berth clears, the second yacht advances to its lower, midships boarding ramp.

**Watch guests unload** moves the camera to the first boarding ramp and skips to the guests crossing it. **Stop arrivals** restores both yachts to their authored positions. The rehearsal runs in the editor and adds no actors or keyframes to the saved layout. The boats, docks, terrace and furnishings are individually editable. Moving the district as a whole carries the rehearsal with it. If a route is obstructed, clear it to resume rehearsal. If a required boarding surface is moved independently, restore its authored placement to use the original sequence.

New clubs use measured native dock decks, floats and rubber fenders, with open
boarding edges. Their fixed collision remains active at every visual detail
level. Older saved clubs keep their compatible arrival rehearsal. The members
wing has open doorways, four shower cubicles and changing lockers; the pool has
an excavated basin and broad steps, and the tennis court has an entrance and
colliding net strands. These are physical, editable spaces. Shower actions,
tennis scoring, service NPCs and sailing lessons are separate gameplay work.

The asset library's **Landing Stage Pier** collection also includes the original
straight sections, lookouts, heads, entrance, kiosk, booth, landing, supports and
prepared paint variants. Native rectangular marina modules support **Moor at a
pier** using the measured deck height. Compound regional banks require an
authored berth; their enclosing rectangle is not treated as a solid dock.

See [the pier integration record](LANDING_STAGE_YACHT_CLUB.md) for export,
collision and validation details.

On the **San Diego–Baja Regional Practice** atlas, choose **San Diego Yacht Club → Visit the modeled waterfront** for the scaled, static version. The restaurant faces the guest dock between the member slips. A visiting yacht is alongside, a second waits offshore, and the public boat launch keeps its own approach.

### Visitor parking

New **Yacht basin** and **Marina cove** districts start with **Include visitor parking** enabled. From the waterfront access road, turn into the visitor aisle. A footpath leads from the far end of the aisle to the promenade. The driveway, pavement, marked bays and footpath are in the **Visitor parking** group. Switch parking off before generating if you want more open lawn. **Dune beach** keeps its backdune and trail.

For an existing park, choose **Furnish existing shore**, select **Yacht basin** or **Marina cove**, and enable **Include visitor parking**. Preview the selected patch or every shore in the active area. The editor looks for clear, gently graded grass with a suitable street edge. It tries an eight-bay lot and can fit a narrower six-bay version. The area-wide pass looks near the shoreline for each lot. Trees and park furnishings fit around the accepted driveways and aisles.

The preview reports how many new lots and bays fit. Each complete lot must fit the remaining editor capacity. Parks with limited space can still receive smaller furnishings. Apply the preview to add the pieces to their park's group, or use **Undo** to restore the previous layout. Saved projects keep their authored boat and dock placements. Generating a waterfront or importing a chunk plan uses the current slip layout. Older plans omit visitor parking, and new plans record the parking choice.

The seed changes shoreline shape and placement within the selected style. To reproduce a new district, copy the **Reusable chunk plan** from the preview and load it with **Generate → Import chunk plan**. Each marina provides two recreational launch markers in open water for worlds that support vessels. When a map already has team berths, the editor preserves them.

On Harbor Loop, the new shore takes its elevation from the existing ocean. Placement replaces the ambient water and its bed inside the district, leaving sheltered water in the slips and open water beyond the entrance. Undo restores the original tiles.

## San Diego references

These are original, editable game layouts. The references informed waterfront use, planting and scale. The generator uses local game coordinates and generates the shoreline from the seed.

- Shelter Island combines a long bayside park with a public ramp, sand, paths and fishing access. Its waterside circulation informed the yacht basin. [Port of San Diego, Shelter Island Shoreline Park](https://www.portofsandiego.org/experiences/where-go/shelter-island/shelter-island-shoreline-park)
- Mission Bay's Bonita Cove combines water access with picnic and barbecue areas. That relation between a sheltered beach and its park informed the marina cove. [City of San Diego, Bonita Cove](https://www.sandiego.gov/park-and-recreation/parks/regional/missionbay/bonitacove)
- Sweetwater Park's dunes, native meadow and paths informed the quieter backdune treatment. [Port of San Diego, Sweetwater Park](https://www.portofsandiego.org/experiences/where-go/chula-vista-bayfront/sweetwater-park)
- Tuna Harbor's documented finger lengths provide a local scale reference for the yacht basin. [Port of San Diego, Commercial Fishing](https://www.portofsandiego.org/maritime/commercial-fishing)

For a site-specific recreation, trace the surveyed shore within its coverage, match terrain and water to the same vertical datum, and verify modern docks and ramp elevations separately. NOAA documents the acquisition date, coverage and estimated positional accuracy of its Port of San Diego shoreline survey. [NOAA coastal mapping survey metadata](https://www.fisheries.noaa.gov/inport/item/67610/full-list)
