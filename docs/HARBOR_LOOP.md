# Harbor Loop starter world

Harbor Loop is an editable, installed greybox world for the layered World Builder. It adds a sparse open-water envelope around one harbor district. It does not replace Harbor Gate, its First Delivery anchors, or the Harbor Canal team maps.

The template and installed source come from [`harborLoop.ts`](../frontend/src/worldBuilder/generation/harborLoop.ts). Its stable map ID is `harbor_loop`. A local project may copy this source while retaining that installed map ID for the existing isolated editor test-world flow.

## Physical layout

| Area | Authored dimensions and behavior |
| --- | --- |
| Water envelope | 3,072 × 3,072 metres, centered at the origin; 36 non-solid 512 m water tiles |
| Map cell | One non-repeating 3,104 × 3,104 m cell, including the normal 16 m border on each side |
| Water datum and seabed | Water at approximately Y = −8 m; explicit seabed at Y = −60.04 m; no hidden support floor |
| Detailed shore | An approximately 840 × 700 m U-shaped district, with buildings at ordinary dimensions |
| Return loop | Approximately 2.57 km of connected road centerline, including both directions through the bridge and western headland tunnel |
| Off-road strip | On the water side of South Shoreline Avenue just east of the workshop, 90 m of loose sand meets 90 m of wet mud. The 20 m wide strip meets the paved lane at the same height. Compare the Sierra AT4X, Fortuner or Land Cruiser with the FR-S. Both surfaces are also available in the World Creator terrain library. |
| Curved high bridge | 48 physical slab segments, approximately 717 m along the deck; highest road surface +32 m; maximum sampled grade below 15% |
| Navigation opening | Central water passage has no bridge piers within 125 m of its centerline; central underside clearance is approximately 39.5 m above water |
| Headland tunnel | 160 m long, with an 18 m authored road corridor and 8 m clearance; the hill collision is actually cut away |
| Workshop | A 48 × 30 m building shell with open bays, a connected forecourt, and separate editable walls, roof and markings |
| Carrier | Native-sized Big E prefab, approximately 84 × 315 m in plan; static flight-deck collision plus a separate underwater hull proxy |
| Helicopter test pad | 42 × 42 m land pad with a service-road connection; open offshore approach space remains available |

The water envelope supplies room for future helicopter takeoff, hover, turns, bridge-clearance and carrier-approach tests without making every building larger. There is no implemented helicopter flight controller or pilotable helicopter configuration in this change. The pad and airspace are authored test geometry.

## West Headland overlook

Follow South Shoreline Avenue west from the workshop. Take the coast-side branch before the headland tunnel, near X −540, Z −202. Turn north up the ramp and park on the ocean side of the level turnout. Look west from X −631, Z −8. The platform is 21 m above the road and 29 m above mean water. Both approaches ease into a 15% grade. The original tunnel remains open.

The liner is anchored at X −855, Z −24. Its procedural model and solid hull use the same World Builder transform. The deck and superstructure have stepped collision proxies. It is a stationary landmark. Passenger boarding, interiors, propulsion and cruise routes remain future work.

For the [aurora](WEATHER.md#aurora-night), watch the water and sky at 8:00 on the 20-minute world clock. The [cyclone](WEATHER.md#cyclone-passage) crosses this same overlook around 10:15. See [storm review](WEATHER.md#harbor-storm-review) for the downhill drive.

For the [land tornado](WEATHER.md#land-tornado), follow South Shoreline Avenue east from the workshop instead. Watch the sand and mud trail at 16:22–17:22. Staying on the paved avenue avoids the funnel's local wind.

## Existing watercraft on this map

Hawaii and Louisiana use the six-point displacement model from the public physics crate. Each ship floats at its own draft. A stationary helm holds course. Build forward speed to turn, or coast with the engine off and steer while water is flowing past the rudder. Steering reverses when backing. Brake slows motion through the water. Both ships have their own fuel reserves for longer trips.

The live sea uses four traveling swells from the [shared wave profile](../avenlab-server/src/assets/harbor-waves.json). The [weather cycle](WEATHER.md) scales their combined displacement limit from 0.78 m above or below mean water in clear weather to 1.287 m during storms. Each physics substep samples the height and vertical water speed at six positions on each hull. Hawaii's origin moved through a 47 cm range over the last 12 seconds of a 15-second idle replay at the red berth. The large hull averages the waves along its length.

The browser displaces one instanced grid across the 36 tiles. It uses world coordinates and the buffered vehicle clock so the crests keep moving across tile boundaries. Fine ripples, highlights, crest foam and the wakes of the two nearest moving ships are visual effects. Wakes do not push other vessels. The camera and splash rings follow the swell. Excavated canals stay level. The editor, launch clearance and recovery checks use the authored mean level.

The server reads two editable non-solid `naval-berth` markers:

| ID | Position, metres | Heading |
| --- | --- | --- |
| `naval-berth-red` | `(420, −8, −420)` | 0° |
| `naval-berth-blue` | `(420, −8, 420)` | 180° |

The berth must remain at the water datum. Launch checks sample the yawed beam and length against level water, then check the actual hull volume against static scenery and live vessels. A missing berth, shore overlap, carrier overlap, insufficient water footprint, wrong height or occupied berth rejects launch before adding a vessel. Editing the marker position and heading therefore changes the tested launch location; the new map does not reuse the old Harbor Canal coordinates.

The same checks protect the existing Harbor Canal berths. A clear center berth is retained. If static fleet scenery obstructs it, the server checks one seaward alternative at X = −320 m for red or +320 m for blue, retaining the original Z and heading. Occupation by a live vessel still rejects another launch; it does not create an extra berth. Neither candidate may bypass the water or collision checks.

The server replay holds full helm at rest for four seconds, accelerates straight for ten seconds, then holds full port helm under power for another ten seconds. With the swell active, the ship origins finished at Y = −6.30 m and −6.32 m respectively.

| Harbor Loop vessel | Heading change at rest | Speed after straight launch | Heading change under power |
| --- | ---: | ---: | ---: |
| Hawaii rescue ship | 0.001° port | 6.70 m/s | 26.72° port |
| Louisiana | 0.000° | 6.25 m/s | 16.16° port |

A separate fifteen-minute drivetrain replay holds full throttle at 90% of rated speed. Hawaii finished with 2,576 of 4,000 L and Louisiana with 15,985 of 24,000 L. Final temperatures were 87.8 °C and 87.7 °C respectively. These are gameplay fuel and cooling presets.

Wheel contact on a moving deck uses the deck’s velocity at the wheel, including ship rotation. The server sets the deck auto brake indicator while a wheel carries load on the ship. Leaving the deck releases the assist and clears the indicator. A grounded keel and a docked hull use the same Rapier colliders as the rest of the Harbor.

The docked Big E remains a fixed map object. It has no carrier propulsion, buoyancy, pitching deck or moving-parent attachment system. The Hawaii and Louisiana models use simplified hulls. The wave field omits currents, breaking surf and wave reflection from the quay. Carrier navigation and helicopter landing behavior must not be inferred from an aerial concept image or this blockout.

## Layered editing

Stable geographic group IDs support the new navigation:

- `harbor-district` contains the shoreline roads, headland, overlook and helipad.
- `workshop-block` contains the forecourt, approach and nearby blockouts.
- `harbor-workshop` contains the building shell pieces.
- `harbor-empty-block` reserves an empty editable plot with explicit bounds.

Workshop membership is direct and exclusive; district queries include descendants when requested. Water, high bridge and offshore carrier infrastructure remain at world scope. No existing quest IDs are copied into this prototype.

## Installation and budgets

Regenerate the authored map, then refresh the installed catalogs:

```bash
node scripts/build-harbor-loop.mjs
node scripts/sync-world-builder-map.mjs --preserve-extras
```

Check the generated map without rewriting it:

```bash
node scripts/build-harbor-loop.mjs --check
```

The source with the overlook and passenger liner has 734 objects, 2,164 explicit parts and approximately 423 KB of compact map JSON. It stays below the live editor's stricter 2 MiB document, 2,048-object, 512 raw-box and 5 km cell limits. The map has no raw road/building boxes or additional base visual assets; its geometry is in the authored layout. The general authored-shape limit remains 16,384.

Most surrounding space uses only water and seabed tiles. The carrier uses the existing installed asset; no new model pack is required. These are source geometry and payload budgets, not physical-device frame-time measurements.

## Validation and remaining evidence

Run the map and naval tests:

```bash
node --test frontend/tests/harbor-loop.test.mjs
cargo test --locked --manifest-path avenlab-server/Cargo.toml naval::tests
```

The frontend tests exercise deterministic template/export identity, installed-map parity, live-editor budgets, physical deck support and clearance, a bidirectional closed driving route, deep open water, spawn support, open workshop bays, the carved tunnel and nested group membership. A surface regression checks that bare shoreline sits below pavement, the floor and forecourt share a clean threshold, and straight road slabs meet without overlapping top faces. The forecourt is a plain authored parking slab, so it does not depend on a stretched road model or its missing-asset fallback. The Rust tests exercise both existing vessels floating and propelling from Harbor Loop's authored berths, rotated berth placement, and rejection of unsafe or occupied berths. They also retain the earlier Harbor Canal naval regression tests.

Initial implementation checks passed: the five Harbor Loop tests plus five installed-world catalog tests (10/10), all five naval tests (5/5), and both generator/catalog consistency checks. The naval suite includes the original Canal buoyancy regression and confirms safe legacy fallback, clear-center preservation and rejection of an obstructed fallback. Those initial checks preceded the 0.1.3 displacement update.

### Integration verification, December 1, 2026

The candidate was rebased on `f5e227f` with the current shared Tech Yard arrival behavior retained. The required full server command, `cargo test --locked --manifest-path avenlab-server/Cargo.toml`, passed **401 tests, 0 failed, 1 ignored** (the existing optional snapshot-encoder benchmark). The broader frontend run passed **54 tests** across game/menu boundaries, pose import, project persistence, scopes, workspace interactions, legacy layout/coastal tooling, map/catalog consistency, portraits and garage-world preload. The final modal shortcut and scope-focus checks were re-run in the seven passing workspace tests. Type checking, scoped ESLint and the staging-mode frontend build passed.

The real `harbor-world-editor.html` WebGL preview was inspected in Chromium with the approved Projects cover and freshly generated map. Touch emulation exercised project creation, district/block/building entry, Back, and panel hide/reopen. The shared header was checked with every built CSS chunk present, the entry stylesheet loaded both first and last, Pit Wall and Navy themes, and menu text at 100% and 125%: 1280×720, 844×390, 667×375, 430×932, 390×844 and 320×568. All 24 combinations retained one header row, visible mirrored actions, minimum 44px action targets and no document horizontal overflow. Browser checks reported no uncaught page errors.

Two stale server fixtures surfaced in the full run and were repaired without weakening their behavior assertions: naval barrage cases now use an installed water map, and the boarding-rail test selects the current four authored rail segment IDs. Their obsolete assumptions were also present at the previous base revision. This record describes local code/browser evidence; staging publication and physical-device results must be reported separately.

This evidence does not establish a complete driven lap, multiplayer naval handling, real controller usability, or phone frame time. Visual inspection, an actual car lap, two-client vessel testing and physical-device performance should be recorded separately at the deployed revision. Timed-race rules, AI traffic and moving-carrier operations are not included.

## Next authored route: lakeside racing loop

Keep the lakeside circuit from the accepted Terrain concept on the world wishlist: sweeping bends around a lake, connected approach and return roads, elevation changes, and a readable route through the surrounding landscape. It should reuse the same editable road, terrain and collision pipeline at ordinary road and building scale.

The first Harbor Loop is the harbor and water-test starter. The lakeside route still needs an authored alignment, supported joins and grades, safe runoff and recovery, a complete driven lap, and separate race-event rules before it can be called race-ready.
