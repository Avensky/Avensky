# World Builder — Layered navigation and implementation map

**Status: the first project and geographic editing slice is implemented in source. The complete 13-screen vision remains partly planned.** The current slice includes Projects/Templates/Create, independent browser drafts and real World → District → Block → Building editing groups. It does not implement the complete terrain, water, city, interior or publishing systems described below. This document does not establish a staging deployment or physical-device verification.

Use this with the [mobile UI guide](WORLD_BUILDER_MOBILE_UI.md), [world roadmap](WORLD_ROADMAP.md), [world design](WORLD_DESIGN.md), [menu design](MENU_DESIGN.md) and [staging world guide](STAGING_OPEN_WORLD.md). [Harbor Loop](HARBOR_LOOP.md) owns that template's dimensions, geometry and current physical capabilities. Keep one authored private garage, the existing source-to-derived-artifact pipeline and stable saved object identities.

## Implemented navigation

```mermaid
flowchart TD
 A[World Editor hub] --> B[Edit Garage]
 A --> C[Projects and Templates]
 C --> D[Create draft]
 C --> E[Open draft]
 D --> F[World Overview]
 E --> F
 F --> G[District]
 G --> H[Block]
 H --> I[Building]
 I --> H
 H --> G
 G --> F
 F --> C
 B --> A
```

Projects shows local drafts and their details. Templates lists installed starting maps, with San Diego and Baja first. In **Create local draft**, choose the starting map and name the copy. **Show test maps** includes the road and workshop test environments. Harbor Canal uses the fleet template for new drafts. Earlier red and blue drafts still reopen by project ID. Each new draft uses the footprint of its starting map and is saved on the device. An admitted sandbox/editor session can still open the editor directly; visiting World Projects does not release its underlying session.

In **Generate**, **Shorelines and parks** groups Marinas & Beaches, planting, ponds and water tools. **Districts and buildings** includes geographic districts and parking structures. **Roads and terrain** contains the driving circuits, crossings and landforms.

Open a **San Diego–Baja Regional Practice** or **Mini San Diego** draft and choose **World Overview → San Diego places**.
Choose **Yacht clubs** or **Golf courses**, select a venue and choose **Locate in this draft** to frame its map location. Mini San Diego lists the places inside its smaller map.
**Open place in regional atlas** shows the full venue entry. The directory identifies the modeled San Diego Yacht Club basin and labels other venue pins as geographic references.

The geographic hierarchy is persisted in optional `WorldLayout.groups`. A district belongs to the world, a block to a district, and a building to a block. Groups have stable IDs, parent IDs, direct object membership and optional bounds for empty areas. Ancestor views include descendants. Old layouts without groups remain editable at world level.

Entering an area changes the breadcrumb, camera fit and editing scope within the same authored world. The user can add and rename areas, place objects inside the active group, edit existing objects, or remove an area while keeping its objects. Adding a piece and its group membership is one undo step. Removing an area and its contents reports the affected objects; locked contents remain protected. Plan view and the 3D camera use the same scope data. These are real saved relationships, rather than the former scope picker's temporary labels.

### Current editing sections

| Section | Available work |
| --- | --- |
| Overview | Browse child areas and their geometry pictures; enter a district, block or building; select existing contents; add or manage an area |
| Landscape | Place supported landform, water and planting pieces; open the existing canal/carving tools |
| Routes | Place road and bridge pieces; open existing tunnel, cutting and trolley route tools |
| Build | Browse building, structure, prop and boat/carrier catalogs; choose a picture, then place the object |
| Tools | Test & Save, Detailed Tools, import/export and collision view |

Detailed Tools retains precise measurements, selection/transform modes, pan, grid/rotation snapping, construction levels, object locking, spawns, lanes, scene and file tools. The coastal generator remains under Detailed Tools → Files. Test & Save retains the installed-world selector and existing isolated test-drive/saved-world controls. Construction levels are placement planes; they are not semantic building-floor or room nodes.

## Shared in-game UI grammar

- **Left header:** the shared branded Avensky Back tab and the smaller Overview / Landscape / Routes / Build / Tools tabs occupy one row. The inner strip scrolls horizontally when needed. Projects uses Projects / Templates in the same composition.
- **Right header:** mirrored, reverse-angle Undo / Redo / Save actions stay at the right edge. Project selection uses New and Open/Create. Narrow layouts compact the painted faces and action labels while retaining the touch targets; no second row of inner tabs is introduced.
- **Contextual panel:** one right-hand work panel in landscape and desktop, or one bottom sheet in narrow portrait. The same panel changes from category pictures to placement, selection or detailed tools. Hide/Show returns space to the canvas; draggable collapsed/half/full sheet states are not part of this slice.
- **Cards and controls:** use the accepted themed chrome, large picture tiles, short labels, selected/focused states and at least 44 px controls. Scrolling a tile rail must not select, open or place its item.
- **Input:** A activates the focused control; B unwinds the active layer; LB/RB changes sections. Object/placement rotation uses the existing option/trigger actions. Focused select controls and precise numeric fields remain usable through the shared controller routing. Do not advertise unimplemented X/Y shortcuts.
- **Persistent work:** geographic navigation uses the same source and object identities. Project switching keeps separate in-session histories; reopening a stored project restores its source, layout, groups and spawns. The application does not serialize undo history across browser reloads.

Back closes a preview or dialog first, cancels an active manipulation/placement, returns from a detail panel, and then returns from a non-Overview section. It next moves up the geographic breadcrumb. At world level, standalone editing returns to Projects; closing the outer live-world editor returns to its existing overlay flow. The project picker then returns to the World Editor hub and the same authored garage.

## Drafts, installed maps and saved worlds

The identities have distinct jobs:

| Identity | Owner and effect |
| --- | --- |
| Local project ID | A unique browser draft, including its full source and authored layout; multiple projects can share a map |
| `map_id` | An installed source environment and its catalog/export identity |
| Numeric `world_id` | An existing server-owned saved world, with server-checked editing permission |

The header Save action saves locally. Test & Save exposes the existing explicit server operations; loading a saved world retains its `world_id` reference. Opening a separate local project resets the destination to Test session only. Server document loading and live application still require the editor session, and saving to an existing world remains permission checked. Browsing, renaming or deleting a local draft does not publish or delete a server world.

Project documents use IndexedDB, avoiding the `localStorage` quota that blocked new Harbor Loop drafts. Existing project and map-keyed browser drafts are copied without removing their originals; deletion markers prevent automatic resurrection. Save and navigation wait for the write transaction, and failed writes keep the prior complete record and retain unsaved work in the editor. See the [World Builder implementation guide](../frontend/src/worldBuilder/README.md) for asynchronous persistence APIs, migration behavior and current server limits.

## Original 13-screen vision: implemented and remaining

The numbered plan remains useful for the complete product, but its rows are not thirteen independent completed runtime screens. Several are combined in the current contextual panel.

| # | Planned screen | Current implementation | Remaining work |
| --- | --- | --- | --- |
| 01 | World Editor Hub | Edit Garage / World Projects entry and return | Keep the canonical garage and actor handoff as other layers expand |
| 02 | Edit Garage | Existing layered picture menus and object editing in the real garage | Separate garage-specific improvements; do not generate a replacement private garage |
| 03 | World Projects | List, open, rename and delete independent local drafts | Expansion associations, community candidates and broader project management |
| 04 | World Selection | Combined into Projects and Templates; installed templates remain discoverable | Any dedicated expansion/community selection flow |
| 05 | Create World | Name plus a real template-backed local copy | Additional creation choices, arbitrary extent controls and broader ownership flows |
| 06 | World Overview | Persistent canvas, plan/3D view, geographic cards, breadcrumbs and camera focus | Additional world-scale presentation as new source systems arrive |
| 07 | Terrain Editor | Landscape catalog and existing supported landform/excavation pieces | Freeform flatten/raise/lower/smooth brushes, continuous hills/mountains/valleys and road grading |
| 08 | Water Editor | Water pieces and existing canal/route excavation | Natural/man-made lake outlines, editable river/shore curves, water volume/flow policy and coordinated shoreline validation |
| 09 | Region / Section | Saved district/block/building groups, scoped editing and bounds | Region nodes, streamed-region authoring and region-specific budgets |
| 10 | City / District | District groups plus existing road, lane and infrastructure tools | City nodes, zoning/parcels and passenger transit systems |
| 11 | Block Editor | Block groups; enter buildings and place/edit their contents | Lot nodes, parcel subdivision and semantic street-edge editing |
| 12 | Building Selection | Existing objects and building-group cards; Build catalog; add/edit/duplicate/delete | Broader building-library and replacement workflows |
| 13 | Building Editor | Building groups, editable structure pieces, construction planes and plan view | Floor/room nodes, authored structural levels, doors/stairs/roof systems, elevators and vertical navigation |

The longer-term hierarchy is **World → Region → City → District → Block → Lot → Building → Floor → Room**. Only World → District → Block → Building is currently modeled as geographic editing scope. Lakes and rivers are feature types that may cross or sit within scopes. Flat land, hills, mountains and shorelines are landscape choices, independent of map size.

## Remaining source and publication work

1. **World extent and region authoring:** extend actual supported templates/footprints and add region/tile data with explicit budgets. Do not turn a label into an implied resize or multiply a whole city prefab to simulate unlimited geography.
2. **Terrain and water sources:** implement versioned sculpt data, editable shore/river profiles and their derived geometry/collision/navigation. The current prefab and excavation tools remain available during this work.
3. **City and building structure:** extend the implemented district/block/building relationships to city/lot and floor/room data only when their behavior, access and validation are defined. Construction height alone is not a completed interior system.
4. **Coherent publication:** derive transport lanes, walking access, collision, catalogs, world revisions and quest anchors together. Validate server installation, recovery, multiplayer parity and device budgets before promoting a new world revision.

One flagship world per expansion pack remains an intended content-packaging default, not a runtime restriction. Expansion metadata, community submission/review and UGC publishing are not supplied by this slice. Their proposed workflow still needs provenance/license checks, technical and gameplay validation, moderation and editorial selection. A newer world revision must preserve existing career progression. These are future contracts, not existing publishing APIs.

## Acceptance and evidence boundaries

- Exercise the implemented path: hub → Projects/Templates → create/open → World → District → Block → Building, then Back through each active layer. Test city, lot, floor and room paths only when those nodes exist.
- Create two drafts from the same installed map; edit, rename, save, switch and reopen them independently. Include storage failure, legacy migration and a saved-world destination change.
- Retain placement, locking, exact transforms, duplication, undo/redo, export, spawns, existing route/coastal tools and explicit test-drive paths. Geographic membership must round-trip with geometry.
- Check narrow portrait and short landscape layouts, both header groups, safe areas, text scaling, controller focus and scrolling without activation. At most one normal editing panel should cover the canvas; confirmation dialogs are temporary layers.
- Keep local draft success, isolated test success, installed/shared-world publication and device verification separate. Relevant headless suites include `world-projects.test.mjs`, `layout-scopes.test.mjs`, `world-workspace.test.mjs`, `world-layout.test.mjs` and `coastal-district.test.mjs`.
- Record build/CI, in-browser visual checks, multiplayer evidence and physical iPhone testing separately. Their completion is not implied by this implementation map.
