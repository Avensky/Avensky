# Existing main mall: source, floor and connection audit

**Status: coordinated source-bound planning evidence; current native and staging acceptance remain open.** This audit fixes the coordinates and retained program for the existing Plaza Bonita mall in the single San Diego–Baja world. It publishes metadata only. No private mesh, texture, source triangle payload, world placement, road object or native code was changed.

The associated machine-readable records are `source-audit.json` and `retail-baseline.json`. Their binding identifies exact map, asset, collision, preparation and relevant source-code revisions. The parent plan adds the reviewed parking, connected buildings, fit-outs and route graph. An edge in that graph is a design requirement until the matching implementation passes native tests.

## Exact source and placement

| Identity | Current binding |
|---|---|
| Repository revision audited | `f786ff72879b2acc134aae3755ae703cfd0e4f34` |
| World / object | `binational_practice` / `south-bay-plaza-bonita-mall` |
| Map SHA-256 | `afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9` |
| Current descriptor SHA-256 | `6f674774b4e7e7eb230542002f39196af1b551af44506dc06db4f98efc9728e8` |
| Source shell SHA-256 | `257e486746d10a72880b3a0d4a4609a52279161eb7c18b2bb3f0f25f9c8f7a4b` |
| Private collision SHA-256 | `508ceaed04251bd3718e7205018cfcd63c0924073d3bbb13b91a791b5c195202` |
| Authored placement | Position `[1138,6.81596,828]`, size `[280.004,21.45,360]`, yaw `0°` |
| Catalog size / source origin | `[280.003998,21.45,360]` / `[0,0,0]` |
| Source bounds | `[-140.001999,-1.15,-170]` to `[140.001999,20.3,190]` |
| Current authored world bounds | `[997.998,5.66596,658]` to `[1278.002,27.11596,1018]` |

The current descriptor differs from the recovered older prepared descriptor **only in `ready:true` replacing `ready:false`**. All 58 chunk digests and all 278 texture digests were checked against the private prepared files; the registered geometry and texture identities are unchanged. The three source collision role meshes total 439,553 triangles. These are offline file counts, not observed live engine counts.

The browser source transform is:

```text
worldX = 1138 + sourceX × (280.004 / 280.003998)
worldY = 6.81596 + sourceY
worldZ = 828 + sourceZ
```

There is **no centering offset, no extra +1.15 floor offset, and no Z shift**. `ModelInstances` applies placement size/rotation/position, `ShoppingMallMesh` divides by catalog size once, and native `prepared_shapes` applies the same size ratio before the fixed body's translation/rotation. Native f32 serialization rounds both X sizes to the same value, so its scale is exactly 1; the tiny browser ratio is documented separately. This floating-point distinction is not an alternate origin.

| Level | Source walking Y | Authored world Y | Scope |
|---|---:|---:|---|
| Existing retail G | 0 | 6.81596 | Required |
| Existing retail U | 5.5 | 12.31596 | Required |
| Proposed parking B1 | −3.2 | 3.61596 | Required |
| Optional parking B2 | −6.4 | 0.41596 | Outside required program |

**Orientation:** regional +Z points south. The historical concept/chunk names call positive Z “north,” whereas the original source entrance is named `Entrance_South` at +Z. Plans must label signed source axes and use Garden Row (+Z, NC IDs) and Park Row (−Z, SC IDs). Existing names remain provenance aliases; the mall is not rotated and save IDs are not migrated.

## Frozen existing retail baseline

The required inventory remains 46 units: **16 furnished shops, four equipped food units and 26 shells to complete**. Ground has 21 units and upper has 25. Missing source numbers do not imply extra empty bays: several units span two nominal bays. GW07 is the sole rotating **operating** makers shop. GW10 stays ground-floor bicycle service and commuter accessories; UW04 stays upper-floor alterations and clothing repair.

For each unit, `retail-baseline.json` separates the measured visible asset bound, the historical inferred bay rectangle and a proposed interior planning envelope. Visible bounds include signs/fixtures. The inset planning envelope does not claim surveyed usable floor or authorize deleting retained furnishings. Every original unit ID, occupied tenant and source chunk hash is preserved.

A source collision survey recovered the actual public-frontage gap of every retained shop. It intersects wall triangles at 0.25, 1 and 1.8 m above the floor through the frontage strip. The 16 shops have approximately 2.40 m openings; several large shops enter near one end of their bay, so a bay-center symbol would be inaccurate. Four food units have larger open frontages. These observations do not certify capsule/head clearance, counter access, native motion or all interior routes. Remaining infill entrance coordinates are explicitly proposed and require matched art/collision work.

GE02 retains `sd-plaza-bonita/GE02/entry-01`. The exact existing temporary-door aperture is 0.899943 m wide and 2.100042 m high, with Z 46.259999–47.159942 and source hinge `[8.0900001526,0,47.1570014954]`. Its source-derived manifest is `69b3b15167e5f97b249ec2d8fd949a4716ee71ec7675eb3f672b71d2017d6a29`. This is the real frame opening, not the handle-node translation. PR625 remains a separately bound native pilot; it does not complete the fixed retail fit-out or widen the frontage. The next pilot sequence remains GE02, GW03, UW03.

## Common entrances and vertical routes

The audit records all 166 original door leaves and groups 66 common source doorways: eight sliding thresholds, two revolving entrances, four side exits, four external stair exits, eight internal stair landing doors, four lift landing doors, two lift car doors and 34 public WC doors/compartments. Forty-six explicitly named rear service-corridor doors remain in the source inventory. Any public circulation or egress route that uses them must include their usable behavior; no required public area is reclassified as private.

Only the 16 main sliding leaves were prepared statically open. Original source bounds and ±1.464 m opening translations remain recorded. Other closed doors and lift landing/car doors do not become functional by being named in this plan. Four measured escalator paths are static walking ramps, each with a 0.98 m tread width; no escalator motor or moving lift is inferred. Four stair cores and two lift cores connect G/U and remain required usable routes.

Exact closed-leaf envelopes are recorded separately from proposed threshold points. They are not presented as measured clear apertures. Source review route anchors remain available as named connection references, with their historical provenance and current native status left open.

### Upper connection without removing shops or toilets

The east central interruption is occupied by public toilets: source node `Toilets` spans X7.955–20.172, Z−7.9–7.9, Y0–10.6. A bridge into `[24,5.5,0]` would not reach the atrium. The existing east side exits at approximately X23.174/Z30.1 and −9.9 are ground-level rear-corridor exits.

At the Garden Row (+Z) end, exact source floor intersections show upper support at X4–6, Z56–64, top Y5.5/underside Y5.05. X0–2 is an atrium void; there is no upper support beyond Z64. The proposed end-gallery connection therefore uses the east gallery, adds a supported landing outside Z64 and creates an explicit doorway in source `Entrance_South`, node 326. Source end glazing remains solid until this intervention is implemented.

The selected port is **`[6,5.5,64.06]`**, with inside `[6,5.5,62.5]` and outside `[6,5.5,70]`. Its 2.4 m clear opening occupies X4.8–7.2 and Y5.5–7.9. A 3 m approach centered at X6 preserves the inner gallery rail and shop edge; a flared landing narrows at the doorway. Source `Entrance_South`, node326, needs a local glazing/mullion opening. The source cornice (`Facade_Ornament`, node499) reaches Y5.55 across Z64.398–64.580 and needs a local threshold lip trim, preserving the rest of that assembly.

The selected bridge route is `[64,5.5,0] → [42,5.5,0] → [42,5.5,70] → [6,5.5,70] → [6,5.5,62.5]`. Exact source triangle/box tests at 3.0 m and 3.2 m envelopes, Y5.15–8, found no structural collision on the first three segments. The last segment touches only the declared entrance/cornice components and the existing upper floor that it must join. All other shop, toilet, stair, gallery-rail and roof collision remains clear. The new deck butts to the retained floor at Z64; it does not replace the existing upper floor.

The outer X42 leg avoids six source tree canopies found at X44. The Z70 crossing requires retaining and relocating `Lamp_Post_06` and `Tree_Lawn_08`. Broad visual candidates such as `Facade_Detail` and unit plates still require exact matched-art review at the declared opening; their broad bounds are not permission to remove an entire assembly. Native movement, dynamic doors, supports, device performance and deployed acceptance remain open.

### Source-aware public circulation

`gallery-routes.json` contains 112 route groups. After the declared storefront preparations and two small common-prop moves, **108 are source-SAT clear**; the four lift boarding gates remain explicitly blocked by current closed doors and ground sill/body geometry. Those gates require working native lifts. Clear lift-call approaches are recorded separately and are not counted as lift gameplay.

The four ground/upper side galleries are continuous 1.8 m routes around real source furniture. Ground routes bend around the information desk, fountain and kiosks. Two upper directory totems are retained, rotated 90° and shifted to X−7.25/Z30 and X7.25/Z−46.6, still at Y5.5. Nine target support samples and collision checks passed for each proposed prop pose. No furnished shop or food-unit interior is moved.

All 46 unit approaches and thresholds have explicit source checks and widths. Existing fixtures narrow GE12/GW13 thresholds to 1.4 m and GW01 to 1.6 m. UW14/UW15 have 0.7 m final counter-side thresholds with 1.8 m customer approaches; these remain native validation points. GE02's distinct pilot has a 0.7 m tested approach envelope through its 0.899943 m temporary frame. New storefronts use a 1.8 m design opening and a 1.6 m checked inner threshold envelope. These source measurements do not certify the entire future interior.

The required upper cross-bridges are at Z±20, each supported across X−6 to6 with a clear 1.8 m corridor. Z+52 is a void, and Z−52 crosses retained food-court tables/chairs. Ground and vestibule connections use the actual source route, including all four 2.4 m sliding-door throats. Six proposed long-unit entries avoid original columns: GE05 Z20, GE14 Z−52, GW14 Z−52, UE00 Z60, UW05 Z20 and UW11 Z−28. Their stable IDs remain unchanged.

## Roads, terrain and parking excavation

Both 8 m ingress reserves stay in the current world and inside the map cell. The west reserve is source X−175 to −132, Z±4; the east reserve is X132 to185, Z±4. The exact terrain-grid triangle topology was used to sample support. The lower pavement join object is not the highest drive surface.

| Tie-in | Exact world point | Highest supporting road | Straight grade to source Y0 loop |
|---|---|---|---:|
| West | `[963,5.9903143567,828]` | `south-bay-street-30-0-39` (overlaps −29) | 1.9201% over43 m |
| East | `[1323,7.7880366681,828]` | `south-bay-street-37-0-39` (overlaps −38/−40) | 1.8341% over53 m |

The west corridor intersects only the existing mall, underlying `binational-land-16-32`, two perimeter street pieces and the join apron. The east corridor additionally overlaps `south-bay-street-40-0-14`, the existing diagonal arrival road, which must be retained and blended. Exact point-support samples and stable object IDs are in the JSON audit.

The entire original site sits on `Plaza_South`, source bounds X±140.002, Z−170–190, Y−0.6–0.1. Sampled loop corners/approaches have top support Y−0.045 and underside Y−0.6. A new loop at Y0 therefore needs a smooth 4.5 cm art/collision transition. Existing `Parking_East` occupies X23.400002–65.400002, Z−80.001999–94, Y−0.04–0.165. Neither slab can be silently left across a required basement opening.

B1 also intersects underlying regional terrain. Matched terrain, pavement, ramp and slab excavation is a required implementation step within reviewed footprints. This audit does not switch off the mall's entire floor collision or the shared terrain tile. Global ground is already disabled, but that alone does not remove these actual source sheets.

## Refreshed limits and resource reuse

The fresh production source-budget audit reports **2,468 objects and 20,468/20,480 authored complexity units**, leaving only 12 units for unreviewed additions. Terrain contributes 17,866 units, explicit parts 2,472 and catalog/intrinsic entries 130. Whole-layout limits remain 3,584 objects and 8 MiB. The source map is 1,367,744 bytes; serialized authored layout is 1,366,840 bytes.

The existing offline 512 m partition has 880 owner sectors and 920 covered cells. The mall viewer's source union is 167 authored objects/2,395 units and 124,768 serialized object bytes. This is the useful distinction behind chunk-at-a-time growth: these are measured **source packages**, not an accepted live native residency implementation. Render chunk culling at 40/60/85 m does not unload whole-mall collision. All live rigid-body/collider/resident-memory/tick values remain unmeasured.

The exact compiled-base editor request path allows the current map to be resolved from bounded upserts: 1 MiB request,2 MiB resolved document and 2,048 submitted upserts. The older full-document path still has its2,048-object check. Per-sector offline export limits remain 1 MiB/2,048 objects. Regional manifest and private mall-collision limits are separately recorded in JSON; they are not interchangeable admission gates.

The parking helper now uses the shared 3,584-object constant, not an old 512-object cap. It still requires a clear level road end, rejects terrain/occupied footprints and passes the whole-layout complexity validator. Its old “separate project” error text is not a task instruction: expansion must be reconciled within the existing world. No cap was increased.

All 38 measured reusable asset candidates still match historical sizes and LOD0 hashes. These cover registered loft/workshop fixtures, parking components and commercial building references. Embedded mall prop donors remain explicitly unextracted candidates. A building named bowling, arcade or karaoke is not evidence of functioning gameplay. Preserve resource identity, private textures and collision provenance; original assets and derivatives stay private.

## Validation and remaining acceptance

Targeted checks cover all 46 IDs and level counts,16+4 retained occupancy,26 infills, soleGW07 rotation, GE02 ID/manifest,58 chunk and278 texture hashes,38 unchanged measured candidate families,  production terrain topology, finite ordered planning envelopes and unchanged current map bytes. The separate packed and per-component collision files agree at 439,553 source triangles.

The original registered whole mall and the separate 8 m derivative retain different acceptance records. The derivative's old JavaScript walking result 5/8 with three rotated stalls does not block or accept this original source. Offline source geometry, triangle intersections and plan illustrations do not establish native gameplay.

Before delivery, the exact changed map/asset/collision/native/deployed revisions must pass doors and occupied interiors, road-to-parking-to-shop routes, all public levels, working promised entertainment, multiplayer/save/reconnect, measured performance and actual engine captures in staging. Any shared-kit change invalidates affected passes until rechecked. This audit asserts none of those gates as passed.

## Declared exterior source preparation and current handoff

The final site-source register covers **61 proposed footprints/path zones**, including all 53 merged site paths. It records 136 source nodes with exact collision intersections and 187 additional visual-bounds candidates. It distinguishes exact source collision from visual-bounds candidates; it does not silently clear the old site. The X58 parking-to-mall path meets `Wheel_Stop_158`, `Wheel_Stop_159` and `Bench_Plaza_03`, with planted beds, `Tree_Lawn_07/08` and their pits also needing scoped visual/landscape review. The garage replaces parts of `Parking_East`/`Plaza_South` and `Wheel_Stop_141–175`. The entertainment and two low-rise row footprints otherwise meet only `Plaza_South` in current source collision. Every scoped source node retains its identity and an explicit proposed treatment. Whole architectural assemblies are retained unless the named local intervention requires a reviewed fragment change.

The west pedestrian tie has a separate measured support at world `[963,5.987787621922937,835]`, source local Y−0.8281723780770625. It must grade from that street surface to the new Y0 path. Its lower apron center is not the support datum. The active freshness binding is the canonical site geometry subset, SHA-256 `9187e503a4d06fa344fbf917b23f4ef117a86c260fab25f46379e2b4d7a7cc45`. It covers building rectangles, paths and throat widths, road tie points, landscaping, surface/dropoff rectangles and excavation levels. File/source-input/drive-reference hashes are excluded to prevent a digest cycle; the earlier whole-site hash is explicitly historical.

The current native GE02 handoff is PR625 head `61b44385066229ba4fd95999705b69648d5b1273`, implementation `b6453e4`, with the same private source manifest. The older motion-envelope fixture at `8f612d9b3c61034740b5bea01fc850d690579f7c` passed synthetic CI. The newer inactive walking-reach fixture CI was pending at the latest parent read. Production activation and native gameplay acceptance remain false. The historical source-pilot pointer is preserved separately so an evolving test branch is not mistaken for an accepted installed door.

### Reproduction and independent consistency review

The private source-script package must retain the ten geometry/provenance recipes listed with hashes in `sourceRecipeArchive`. They operate on private prepared assets and emit only metadata for public review. All 46 retail IDs, corrected entries, source hashes and floor datums agree with the coordinated fit-out file; retained 20 interiors are unchanged. All 73 registered resource instances, including composite children, match current measured dimensions, LOD0 hashes and catalog hashes. Generic authored fixtures remain preparation targets. These checks add no native or staging acceptance.
