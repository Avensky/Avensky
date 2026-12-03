# Harbor Loop: coastal city foundation and driving course

Harbor Loop is the empty coastal foundation used by **World Editor → World Projects → Create World**. It provides editable land, open water, a tidal lake and river, a mountain tunnel and a complete two-way road course. The accepted concept image remains the visual direction for a future city; the new template deliberately starts without buildings.

The template and installed map are generated from [`harborLoop.ts`](../frontend/src/worldBuilder/generation/harborLoop.ts), with stable map ID `harbor_loop`. Creating a project copies this source. Opening an existing device or server-saved project keeps that project's saved document; this change does not migrate or replace its edits. Harbor Loop remains separate from Harbor Gate, First Delivery, AVENSKY TECH Yard, Harbor Exchange and the Harbor Canal team maps. Their quest, shop and arrival IDs are not changed.

## Supported scale and geography

| Feature | Current authored geometry |
| --- | --- |
| Water envelope | **4,096 × 4,096 m** around the origin, made from 64 non-solid 512 m water tiles |
| Nonrepeating map cell | **4,128 × 4,128 m**, including a 16 m border; below the existing live-editor 5 km cell limit |
| City land | Approximately **5.0 km²** of empty land inside a roughly 2.45 × 3 km coastal outline, divided into 38 editable terrain patches |
| Shoreline | A broad western mainland with a recessed bay and north/south coastal arms; terrain edges use conservative 20 m surveyed bands |
| Sea and lake level | Y = **−8 m**; the lake and river are tidal and share the sea datum |
| Seafloor | Top at **−60.04 m**, with explicit physical seabed tiles; no hidden support floor spans the water |
| Lake | Center **(−900, 1,000)** in X/Z, approximately **700 × 460 m**, with a genuinely open water footprint |
| River | Bending **86 m minimum authored channel** connecting the lake to the bay; land is removed to the seafloor |
| Full driving course | Approximately **6.209 km** along its three-dimensional centerline; 18 m road width, two directions, sparse center markings |
| High bridge | **2.042 km** circular plan, radius **650 m**; crown at Y = **52 m**, maximum grade **8%** |
| Shipping channel | Central **500 m pier-free width**; crown underside **59.6 m above sea level** |
| River viaduct | 700 m smooth approach/return profile with a 16 m crown and less than 7.2% grade |
| Headland | An approximately 112 m ridge, physical rock shoulders and an excavated through-route |
| Tunnel | **320 m long**, 18 m road corridor, **8 m clearance**, visible lining and open portals at both ends |
| Carrier | Existing native-sized Big E deck, approximately 84 × 315 m, positioned at X = **1,430 m** with an explicit static keel proxy |
| Helipad | 42 × 42 m empty test apron at X/Z **(−600, −1,050)** |

The water envelope provides a larger future helicopter test space without scaling up cars, buildings, road width or the carrier. It does not add a flight controller. The outer coast and hill are authored terrain blockouts, not a finished erosion, beach-material or vegetation pass.

### Course arrangement

The continuous route runs east along the south coast, crosses the large bridge, returns over the river viaduct and north shore, then turns south through the headland tunnel before rejoining the south avenue.

| Course section | Key centerline coordinates, X/Y/Z metres |
| --- | --- |
| South coast avenue | (−1,140, 0, −650) → (200, 0, −650) |
| High bridge | (200, 0, −650) → (850, 52, 0) → (200, 0, 650) |
| River viaduct | (200, 0, 650) → (−150, 16, 650) → (−500, 0, 650) |
| North shore avenue | (−500, 0, 650) → (−1,140, 0, 650) |
| North bend | Radius 160 m into the western headland approach |
| Headland tunnel | (−1,300, 0, 160) → (−1,300, 0, −160) |
| South bend | Radius 160 m back onto the south coast avenue |

The source exports `harborLoopCourseSections`, `harborLoopCoursePath(step)` and `harborLoopBridgePath(step)` for reproducible route inspection and driving tests. Both red and blue spawn groups start on the south straight near X = −1,030 m, heading east; stable `spawn-red-*` and `spawn-blue-*` IDs remain in use.

## One road surface for rendering and collision

Open roads, both bridges and the tunnel floor use the shared [`parametricRoad.ts`](../frontend/src/worldBuilder/roads/parametricRoad.ts) authoring path. Each generated chunk saves paired left/right edge stations in `roadSurface`. The frontend draws the same surface that the server turns into its triangle collider. The course no longer uses overlapping cuboid tops for its curved or elevated driving surface.

The main bridge's circular horizontal path is exact at the source. Its height follows a sine-squared profile; both ends meet their avenues with a level tangent. The return bends are circular arcs and the river viaduct has a smooth vertical profile. Every course boundary matches position, heading and grade, so changing from one authoring chunk to another introduces no intentional step or kink.

The ribbon builder adaptively samples the center and edges, with a 1 cm chord-error target, no more than 2 m between stations and a 1° tangent guard. This is a finite triangle surface approximating a mathematical curve, not an assertion of infinitely smooth collision. Chunk boundaries reuse the same edge stations. The tunnel retains its independently excavated rock, roof and sidewalls; only the old floor slabs are replaced by the same road surface used elsewhere.

The bridge edge protection remains independent 3.6 m-or-shorter breakable guardrail modules. Destroying a rail does not remove the road deck or a long stretch of containment. The central shipping passage has no piers. River viaduct supports stay outside the navigable mouth.

## Layered city planning

The world starts with three geographic areas: **Harbor district**, **Headland ridge**, and **Lake and river district**. Land and roads belong to their respective districts; water, the high bridge and offshore carrier remain at world scope.

The earlier geographic IDs remain available:

- `harbor-district` is the main city/coastal area.
- `workshop-block` is an empty planned block inside that district.
- `harbor-workshop` is an empty building parcel inside the workshop block.
- `harbor-empty-block` remains an empty editable city plot.

New empty scope cards reserve **Downtown waterfront**, **South coast blocks**, **Lake west shore**, and **Lake north shore**. Every empty parcel has explicit geographic bounds, so entering it can focus the correct area even before a building exists. The building selection layer can add the first structure there. Saved older Harbor Loop projects retain their original workshop shell and other saved objects.

These scope cards are planning areas, not new quest content, population systems or completed transport services. They leave room for the requested future city blocks, per-building interiors, trolley corridor and skyline.

## Watercraft integration

Two authored `naval-berth` markers preserve the existing launch discovery path:

| Berth | Position, X/Y/Z metres | Heading |
| --- | --- | --- |
| Red | (1,120, −8, −520) | 0° |
| Blue | (1,120, −8, 520) | 180° |

The existing Hawaii/Louisiana watercraft solver is reused. Launch validation still checks the vessel's yawed beam/length footprint, water height, occupied water and solid hull-volume obstructions. Map-specific tests derive launch positions from the authored berth objects instead of assuming the original smaller map's coordinates.

The docked Big E remains fixed geometry. It has no propulsion, buoyancy, pitching deck or moving-parent attachment system. The current Hawaii/Louisiana solver uses a simplified hull rather than a complete wave simulation. A usable carrier test area is a prerequisite for those later features, not evidence that they already work.

The prior force-ownership fix remains at the existing naval integration boundary: Rapier's persistent force and torque totals are cleared before the unchanged hull solver supplies the current substep. The Harbor Canal fallback/occupied-berth rules and earlier buoyancy regression coverage are retained.

## Installation and budgets

Regenerate the authored map, then refresh the installed catalogs:

```bash
node scripts/build-harbor-loop.mjs
node scripts/sync-world-builder-map.mjs --preserve-extras
```

Check the generated source without rewriting it:

```bash
node scripts/build-harbor-loop.mjs --check
```

The new foundation contains **1,766 objects**, **6,553 explicit parts**, **18 continuous road chunks**, and **4,306 road edge stations**. Compact map JSON is **1,482,602 bytes**. It remains below the existing stricter live editor's **2 MiB**, **2,048 objects**, **512 raw map boxes**, and **5 km cell** limits. The map contains no raw road/building boxes and no extra base visual assets. The general authored-parts limit remains 16,384; continuous roads have a separate **16,384-station** global budget, including decorative roads, because a road is a mesh rather than a list of box parts. The generated runtime JSON is compact; the typed generator remains its reviewable source.

Most object cost comes from independently destructible bridge rails, not city population. The source retains about 282 objects and 600 KiB of live-editor headroom for continued editing. This is a test foundation for incremental building work; a densely populated 5 km² city will require streaming/sector budgets instead of filling this single live-editor document without limits.

These figures describe source geometry and payload. They are not a measurement of frame time on a physical iPhone.

## Validation and honest limits

The map tests are:

```bash
node --test frontend/tests/harbor-loop.test.mjs
cargo test --locked --manifest-path avenlab-server/Cargo.toml naval::tests
```

The five frontend tests verify:

1. Deterministic generation, installed-map parity, JSON round trips and current cell/object/part/payload budgets.
2. Actual open lake/river/sea geometry, dry city land, deep seabed, native-size carrier and clear vessel launch footprints.
3. A complete approximately 6.2 km closed route, matching endpoint tangents, grades at most 8%, physical tire support across its width, vehicle clearance, and reachable directed driving lanes in both directions.
4. Clear water beneath the high bridge, absence of central piers and physical deck support.
5. Four-wheel spawn support, a genuinely excavated and roofed tunnel, and preserved nested empty district/block/building scopes.

The containment tests inspect authored solid parts and the actual road triangles; they do not approve a road solely because an analytic centerline looks continuous. Native Rapier driving, suspension/contact behavior and shared road-schema checks belong to the corresponding integration tests. A completed human-driven lap, real controller usability, two-client vessel handling and physical-device frame time still require separate evidence at the deployed revision.

### Full-course endurance regression

The native [`harbor_loop_driving_tests.rs`](../avenlab-server/src/harbor_loop_driving_tests.rs) regression drives one complete lap using the installed road stations and ordinary engine, throttle, brake and steering input packets. It targets 24 m/s on the main course, 20 m/s at the headland bends and 22 m/s on the tunnel approaches. It does not replace geometry, tune the vehicle, or write body motion after spawning.

This full-map test is explicitly ignored by the ordinary Rust suite because a complete lap simulates several minutes of driving over the entire authored map. Run it separately with:

```bash
CARGO_PROFILE_TEST_OPT_LEVEL=1 CARGO_PROFILE_TEST_DEBUG=0 cargo test --locked --manifest-path avenlab-server/Cargo.toml physics::harbor_loop_driving_tests::installed_harbor_loop_completes_a_supported_lap_with_normal_vehicle_inputs -- --ignored --exact --nocapture --test-threads=1
```

The test reports the current section, route progress and simulated time every 600 frames. Its final summary reports distance, lap time, average speed, lateral error, bridge height, contact interruptions, tire clearance and minimum suspension load. The same support, penetration, steering and completion assertions remain active in this explicit run. A passing result must be recorded at the tested revision; adding this regression does not itself establish that a lap passed. Short native slope/contact and road-mesh tests remain in the default suite.

On December 2, 2026, this command passed against source commit `b869a24114d79f27ed5d3174d3e3b08c65249839` and generated-map Git blob `77460d0fdcbf47393cc7c8ffd245a85302ef4966`. The BRZ completed **6,224.93 m in 267.66 simulated seconds** (23.26 m/s average), climbed to chassis Y = 52.900 m and drove through the tunnel. It recorded **zero unsupported frames**, no measurable tire penetration at four-decimal-metre reporting precision, and minimum total suspension support of **0.899 times vehicle weight**. Maximum lateral error was 1.500 m, including the spawn's initial lane offset. The optimized native run took 45.91 wall-clock seconds after compilation. This is automated server simulation evidence, not a human lap or a phone frame-rate measurement.

### Earlier integration record

The December 1, 2026 predecessor was a 3,072 m-water, 689-object district prototype with a workshop shell. Its recorded local verification included 401 server tests passing with one existing optional benchmark ignored, 54 frontend tests, type checking, staging build and WebGL/mobile-layout inspection. Those numbers describe that earlier revision and must not be presented as verification of this larger course. The original record did not establish a complete driven lap, real controller use or physical-phone performance.

## Next authored route: lakeside racing loop

The accepted Terrain concept's dedicated lakeside racing loop remains on the roadmap. This template now supplies its lake, shoreline and future district bounds. A second route around that lake still needs a separate authored alignment, connected approach and return, runoff/recovery, a complete driven lap and race-event rules. The main Harbor Loop is already a connected test course; it does not silently introduce timed-race rules or AI traffic.
