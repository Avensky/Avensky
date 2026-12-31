# Main mall coordinated authoring plans

This is the complete, dimensioned **required main-mall design program**, issued in response to the owner's request to finish the retail-floor, parking and multi-building plans. It is an update to the existing San Diego–Baja world. It does not install the expansion or grant native gameplay acceptance.

The program contains **five buildings and nine required public floors**, with **52 retail units**: the original 46 IDs plus six fixed leases. Preserve the 16 furnished source shops and four equipped food units. Fit all 26 remaining shells. GW07 remains the sole rotating operating makers shop, GW10 is ground-floor bicycle service, and UW04 is upper-floor alterations.

| Building | Required public floors | Frozen program |
| --- | --- | --- |
| Existing main mall | `ground` / `upper`, drawing aliases G / U | Original 46 units, existing public WC blocks and all common public entrances/cores |
| Parking | `PK-B1` / `PK-G` / `PK-U1` | 78 bays per floor, 234 total, including 12 wider accessible spaces; two stairs, two lifts; ground and upper mall access |
| Entertainment hall | `sd-plaza-bonita/ENT-G` / `sd-plaza-bonita/ENT-U` | Eight bowling lanes, 20 arcade stations, six karaoke rooms, four cinemas, public foyer/cafe/WCs and two independent stair/lift cores |
| Garden Row | `sd-plaza-bonita/GR-G` | NC01 Mesa Verde Kitchen; NC02 Everyday Market; NC03 Paper & Play |
| Park Row | `sd-plaza-bonita/PR-G` | SC01 Patio Taqueria; SC02 Coastal Outfitters; SC03 Parcel & Print |

Each cinema has 136 fixed seats and two mobility places. Its flat perimeter routes connect both exits at the upper-floor datum; internal stepped seating is separately modeled. The entertainment cafe is an amenity rather than an additional retail lease. **B2 and the main-site tower remain optional**, with no capacity or acceptance credit.

## Canonical records

`program.json` enumerates the frozen required units, public floors, doors/openings, connections and activity targets. Its file digests bind the coordinated issue to its component records.

- `source-audit.json` / `source-audit.md`: current map/asset/collision bindings, origin transform, source furniture/door/core observations, reusable registered resources, street elevations, budget refresh and exact source interventions.
- `retail-baseline.json`: 46 retained identities and source-measured or explicitly proposed customer entries. The six proposed wide-bay entries were moved off retained structural columns without renaming them.
- `retail-layouts.json`: the 26 proposed fit-outs, measured reusable fixture envelopes, authored fixture targets, customer circulation and the preserve instructions for all 20 equipped units.
- `gallery-routes.json`: source-aware gallery paths, retained storefront thresholds, exact common-prop moves and conditional source geometry checks. A conditional route requires its declared opening/relocation work before native acceptance.
- `parking.json` / `parking-notes.md`: every numbered bay, two-way ramps, slab openings, columns, lift/stair routes, vehicle-admission target and sampled offline sweeps.
- `site-drive.json`: explicit arrival, garage rejection bypass, oversize surface-parking and drop-off maneuvers, with paved envelopes and crossings.
- `buildings.json` / `buildings-notes.md`: three added buildings, all public/support rooms, doors, fixtures, stairs/lifts and functioning-activity contracts.
- `site.json`: the coordinated footprint, planting/plazas, public site connections, shared-world road ties and B1 excavation volume.

The generated PDF and portable HTML inspector use these same records. The viewer keeps one Canvas2D surface, coalesces drawing on input, omits tiny labels at distant zoom and requests no external tiles, fonts or meshes. Its navy palette comes from the existing project theme; its angled header follows the application presentation. It is a review artifact, not a replacement website or a second game world.

## Source geometry decisions

The existing object remains `south-bay-plaza-bonita-mall`, asset `shopping-mall-galleria`, on `binational_practice`. At the pinned yaw of zero:

```text
world = [1138 + x*(280.004/280.003998), 6.81596 + y, 828 + z]
```

There is no bounds-centering offset or base-to-zero offset. G is source Y0; U is Y5.5; B1 is Y−3.2. Native f32 arithmetic rounds the tiny X scale difference to exactly one. Source +Z is regional south; keep the legacy names and saved IDs instead of rotating the world to match an old conceptual “north” label.

The east center contains toilets on both floors. The upper connection therefore travels from the garage west lobby to the source +Z **end gallery**, using an outer X42 leg and Z70 cross leg. Its 3 m deck narrows to a 2.4 m opening at X6. Cut only the declared end-glazing/mullion opening and the small decorative threshold lip; retain the floor, gallery edge and WC block. The apparent center at X0/Z64 is void. The existing clear upper cross-bridges are at Z−20 and Z+20, not Z+52.

The original `Plaza_South` slab spans the site. B1 needs a matched visible/collision cut and terrain excavation. A basement placed under the original uncut slab is incomplete. The stacked ramps occupy a continuous slab opening, use 12 m eased ends and a 40 m central segment, and retain a measured 2.60 m minimum vertical clearance target after slab/service reserves. Offline geometry is not suspension or driving acceptance.

West and east road ties use current surface samples rather than lower apron patches. Preserve the existing road identities and blend the overlapping east diagonal connection through the shared road pipeline. Freeway connections and elevations retain their existing priority. This plan introduces no railroad expansion, Logan parcel assignment or alternate map.

## Resource and residency handoff

The pinned source has **2,468 authored objects and 20,468 of 20,480 authored complexity units**. The latter are complexity accounting, not a live Rapier collider count. Only 12 legacy units remain. Current catalog-only sector accounting does not measure hydrated private collider or GPU memory.

Build shared immutable fixture/model/material families, then independent placements and interactive state. Keep stationary shell/floor resources separate from doors, lifts, furniture interactions and entertainment sessions. Route/floor support must be ready before residency changes; camera LOD must not remove physical support. Keep the union of players' and active entities' interests in the same room, and retain stable door, bay, tenant and activity IDs across unload/reload and save/reconnect.

This plan **does not authorize appending all fixtures to one monolithic request, raising caps, or partitioning players into separate mall worlds**. Follow the current Infinite City admission/residency contract. The old parking helper's hard-coded floor heights do not implement this +5.5 m upper connection. New ramp/floor geometry must use this measured program.

Registered resources retain their original sizes and hashes. Original fixture envelopes require production; embedded source donors require extraction, pivot/material/collision review and private registration. A building named bowling or cinema is only a facade/donor candidate until its measured interior fits the program. All commercial mesh/texture bytes and their derivatives remain in the private asset route; this directory carries permitted code, authoring schedules and provenance metadata.

## Reproduce the targeted checks and drawings

From the repository root, with Python 3 and ReportLab installed:

```bash
python scripts/planning/build_mall_plans.py
python scripts/planning/check_mall_parking.py --self-test --output /tmp/mall-parking-check.json
python scripts/planning/check_mall_site_drive.py --self-test --output /tmp/mall-site-drive-check.json
python scripts/planning/check_mall_buildings.py --self-test --output /tmp/mall-building-check.json
python scripts/planning/check_mall_retail.py --self-test --output /tmp/mall-retail-check.json
python scripts/planning/check_mall_program.py --output /tmp/mall-program-check.json
python scripts/planning/render_mall_plans.py --output-dir /tmp/avensky-mall-plans
node scripts/planning/check_mall_viewer.cjs /tmp/avensky-mall-plans/Avensky-Mall-Plan-Inspector.html /tmp/avensky-mall-viewer-check
```

The optional offline viewer check uses the frontend's JSDOM and `@napi-rs/canvas`. Set `AVENSKY_FRONTEND_PACKAGE` to an installed frontend package.json when using a separate dependency cache. It executes the actual DOM controls and Canvas2D commands; it does not emulate browser CSS layout or a physical phone. The source gallery measurements additionally require the pinned private source GLBs and collision buffers; use their recorded hashes and retain private files outside the public repository.

Negative controls deliberately introduce geometry defects to prove that the checks detect overlaps, void coverage or insufficient clearances. Do not count assertion totals as gameplay routes. The PDF is an authored vector plan render; the Canvas images are offline illustrations. Neither is a native runtime capture.

## Release and next implementation

The independent GE02 native pilot remains on PR625 with stable door `sd-plaza-bonita/GE02/entry-01`. Preserve its exact 0.899943 m temporary aperture. A wider finished storefront is a separate matched art/collision/door revision; this plan does not silently redefine the pilot.

The original whole mall was registered in the reviewed source snapshot. The separate 8 m derivative's earlier JavaScript walking result remains five of eight routes, with three rotated routes stalled and native derivative approval open. That derivative result neither blocks the original mall's registration nor grants this plan native modular acceptance.

Continue native GE02 fit-out/door admission, then GW03/UW03 and all public entrances. Implement the shared kit and occupied stores, coordinate the public site and roads, then add the supported garage/B1/lifts and functional entertainment. Native collision/movement, shared state, save/reconnect, measured phone/server performance, engine captures and exact staging delivery remain mandatory.

At the source checkpoint, staging publication is held by the existing **No space left on device** failure in run49206090819. Keep the current host-capacity release hold. The plan PR can be reviewed while the operator's maintenance lane resolves storage; do not retry publication or delete unrelated releases blindly.

The 23-center release register is unchanged. This freezes one main-mall design program, not 23 playable malls. No center gains gameplay acceptance from this issue. Keep the separate fresh same-world integrated audit open and the existing mall automation enabled until its exact completion condition is met.
