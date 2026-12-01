# World Builder — Layered navigation and 13-screen plan

**Status: approved-style design proposal, not implemented runtime UI.** This extends [mobile UI plan](WORLD_BUILDER_MOBILE_UI.md), [world roadmap](WORLD_ROADMAP.md), [world design](WORLD_DESIGN.md), [menu design](MENU_DESIGN.md) and [staging world guide](STAGING_OPEN_WORLD.md). Keep one authored private garage, the same world source/derived-artifact pipeline, and saved object identities.

## Navigation tree

```mermaid
flowchart TD
 A[Garage Main Menu] --> B[01 World Editor Hub]
 B --> C[02 Edit Garage]
 B --> D[03 World Projects]
 D --> E[04 World Selection]
 E --> F[05 Create World]
 E --> G[06 World Overview]
 F --> G
 G --> H[07 Terrain Editor]
 G --> I[08 Water Editor]
 G --> J[09 Region and Section]
 H --> G
 I --> G
 J --> K[10 City and District]
 K --> L[11 Block Editor]
 L --> M[12 Building Selection]
 M --> N[13 Building Editor]
 N --> O[Floors Rooms Roof Elevators]
 O --> N
```

## Screen contracts

| # | Screen | Primary interaction | Next layer / preserve |
| --- | --- | --- | --- |
| 01 | World Editor Hub | Choose **Edit Garage** or **World Projects** | Both return here; keep current actor and garage asset |
| 02 | Edit Garage | Select existing props/stations; add, edit, move, delete, undo | Reuse current canonical garage editor and real 3D scene |
| 03 | World Projects | Show authored expansion projects, community candidates, drafts, recents | New Project, Open, Duplicate Draft, details |
| 04 | World Selection | Choose installed world for project or choose Create World | Distinguish playable installed world from uninstalled local drafts |
| 05 | Create World | Name, template, baseline extents, flat starter or existing compatible template, world ownership | No world is actually installed until validated and published |
| 06 | World Overview | Orbit/plan camera, select region, open Terrain, Water, or Sections | Overview is persistent canvas; editing layers return without reload |
| 07 | Terrain Editor | Flat base, raise/lower, smooth, hills, mountains, valleys, grade brush | Undoable source data; preview derived collision before apply |
| 08 | Water Editor | Man-made lake, natural lake, freeform shape, river, canal, shore | Separate water surface/volume, shore contour, navigation & flood validation |
| 09 | Region / Section | Select geographic region, create named sections, zoom/focus and scope | Zoom to city or district; breadcrumb return |
| 10 | City / District | District parcels, zoning, streets, AI lanes, public transit, landmarks | Enter block; grouped templates stay editable |
| 11 | Block Editor | Select empty block or populated lot; add/resize lots, edit street edges | Enter lot or building selection; preserve pedestrian/driving access |
| 12 | Building Selection | Place new building, select old building, replace model, duplicate, remove | Confirm deletion; focus the building editor |
| 13 | Building Editor | Edit shell, structural levels, floor plan, rooms, facade, roof, entrances, elevators | Floor/room nested editing; vertical access and collision validated |

Lake and river are geographical feature types available at any world scale, not strictly sub-worlds. Scope is World > Region > City > District > Block > Lot > Building > Floor > Room. Landscape is a parallel choice: flat, rolling hills, mountains, valley, shore, etc.

## Shared in-game UI grammar

- **Left angled header:** existing shared Avensky Back tab, current screen, optionally collapsed breadcrumb; same accepted chrome as character creation.
- **Right angled header:** save/draft state, undo/redo, layers, settings; one or two visible actions on small phones, remainder in More.
- **Contextual work area:** actual 3D map remains mounted. Selecting a section changes camera target / filtered selection, not arbitrary world loading.
- **Bottom controller bar:** A select/open, B back/cancel, X edit, Y add, shoulder buttons change sub-tabs. A contextual trash action appears only when a selection supports deletion; require confirmation for irreversible operations.
- **Panel hierarchy:** choose scope > category > item > details. At most one details sheet open on phone. Never place, edit, or open detail merely from a scrolling gesture.
- **Add/edit/delete lifecycle:** list/selection view with Add; tap object to preview; Edit enters property/shape controls; Duplicate creates a new stable ID; Delete requires confirmation and shows impact count; Save remains draft until explicit validated publish.
- **Reusable cards:** large thumbnail, short name, optional size/compatibility badge, selection highlight and color chip. Reuse accepted angled/amber/brown styling, not an alternative blue editor theme.
- **Responsive layout:** 320–430 px portrait: full world viewport with a single bottom sheet (collapsed/half/full); landscape uses compact left drawer; desktop supports optional asset library and inspector side by side. Safe areas, minimum 44 px touch targets, readable text, gamepad focus ring.
- **Persistent canvas:** preserve camera/view, current selection, undo/history and source map across most drill-down transitions. Back unwinds one nested layer before exiting screen.

## World projects and community contributions

One flagship authored **world per expansion pack** is a reasonable content packaging default, not a technical restriction on zones, instances or persistent city content. Worlds have stable `world_id`, revision, provenance/license, minimum version, validated road/collision/nav bundle, and an expansion association. Player-created worlds are untrusted submissions, not automatically deployed or shared. Community submissions require creator rights confirmation, content/safety moderation, asset/license validation, mobile budget review, technical pipeline validation, gameplay anchor checks and opt-in editorial curation before being promoted as playable expansion content. Never overwrite existing player progression if a newer world revision is installed. This is a design proposal, not a claim of existing UGC publishing tools.

## Terrain and water generation phases

1. **Phase A UI:** screens and routing, persisted focus only; no false claim of procedural runtime geometry.
2. **Phase B world source:** real footprint presets backed by supported map constraints and safe world draft creation, plus tile/region source schema. Do not treat labels alone as resizes.
3. **Phase C terrain:** versioned heightfield/mesh sculpt source, flatten/raise/lower/smooth, hills/mountain/valley tools; reconcile ground, holes, static collision and route elevation, with preview and undo.
4. **Phase D hydrology:** polygon/curve water sources, irregular natural and engineered shorelines, lake/river/canal profiles, flow/elevation policy and validated shore/collision/walking effects.
5. **Phase E city detail:** editable district/block/parcel hierarchy, streets and lane-generation compatibility, stable anchor IDs and section-level budget measurements.
6. **Phase F building internals:** real floors, doors, stairs, elevators, accessible navigation and vertical collision; make changes as child data attached to the building identity.
7. **Phase G publication:** derive lane graph, walk nav, collision, object/catalog placement, world revisions and quest anchors together; validate server install, recovery, multiplayer parity, and iPhone performance.

The current editor already contains a garage editor, palette, layout/scene/inspector, coastal generation and route excavation. Reuse those capabilities. Do not mistake preview wireframes and UI selections for real generated worlds or completed backend authority.

## Screen acceptance

- From garage to the editor, Back returns to the same live garage without spawning a second garage or resetting selection.
- User can open an existing project, choose an installed world, enter a section, city, block, selected building and floor, then navigate back through exactly one level at a time.
- Phone 320/375/390/430 px portrait and landscape: content is usable and at most one editing sheet obscures the canvas; right/left angled tabs remain reachable around safe areas; scrolling the library does not select items.
- Controller focus traverses every card/action and tab; B closes modal, then inspector, then parent level; focus restores to the previous selected card.
- Add, Edit, Duplicate, Delete and Undo exercise stable IDs and save consistency; deletions show a dependent-object warning when appropriate.
- New world is not advertised as playable until the installed server bundle and runtime revision are validated.
- Real terrain changes update all dependent collider/lane/nav/map data (after these generators are implemented); multilevel roads and tunnels remain navigable and levels consistent.
- Record build/typecheck/unit tests, in-browser visual comparisons, two-client evidence where relevant, and physical iPhone test separately.
