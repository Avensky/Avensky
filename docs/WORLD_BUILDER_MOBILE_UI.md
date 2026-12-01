# Mobile-first layered World Builder

## Implemented UI slice (December 1, 2026)
- **Plan** opens a two-step picker for editing scope and landscape. Scopes: region, city, district, block, house/lot, garage and lake/shore. Landscapes: flat, hills, mountains and water.
- On phones (up to 760px) the viewport takes the available area. A bottom **World / Build / Edit** strip reveals only one editing panel at a time, reusing the current prefab library, inspector, world scene, history and save controls.
- The picker steers the existing library toward an appropriate prefab category and announces the active focus. It does **not** rewrite map identity, resize a map, generate hills, or install collision data. Terrain selection is currently an editing intention, not a procedural generator.
- The full editor, export pipeline, world IDs and existing layouts remain unchanged; existing users can open the planner at any time.

## Design: region > city > district > block > lot > garage
These are **editing scopes**, not independent copies of the server map. The lake is a geographic feature that may exist inside any scope, not another mandatory child level. Likewise flat/hills/mountains/water are **landform types**, not map sizes. This distinction allows mountain cities, lakeside districts and hilly garage lots.

Future scopes need an authoring extent in metres and a clear parent/child relationship, plus stable entity and parcel IDs. Do not implement large maps by multiplying an entire city prefab into one fixed-grid collider file: streamed regions, budgets and server-installed revisions must remain coherent. Existing schema-2 map cells and standalone layout boundaries constrain current size support.

## Next increments
1. Add explicit actual footprint presets *separately from scope*. Begin with existing supported 100 m block, ~200 m chunk and ~600 m district coastal generator. Validate limits before converting broader region/city choices to real map resizing.
2. Support compatible heightfield terrain tiles with authored brushes: flatten, raise, lower, smooth, road grading, shorelines and holes. Geometry, collision, road graph and navigation must derive from the same versioned source.
3. Separate the landscape palette into Ground, Relief, Water and Infrastructure. Use nested cards and one context-specific detail drawer rather than dozens of permanently visible tabs.
4. Introduce scene graph layers: Terrain > Water > Roads/Transit > Parcels > Buildings > Props > NPC/Quest anchors. Visibility is an editor preference; collision and published authoritative world state must never silently disappear when a layer is hidden.
5. Build selection breadcrumbs and zoom-to-scope. Never replace the unique authored private garage with a generated second garage. Housing lots reference that canonical garage where appropriate.
6. Ensure river carving, viaduct and tunnel entrances recalculate valid multi-elevation lanes, walking routes, flood/water extents and collision; mark disconnected segments explicitly before publishing.

## Acceptance checks
- Phone portrait at 320/375/390 px and landscape: camera remains usable with panels closed; bottom controls are reachable with safe areas; selecting Build or Edit reveals one panel without a permanent sidebar. Tap to scroll a palette must not accidentally place a piece.
- Controller and keyboard can reach Plan, World, Build and Edit; Back closes a planner before exiting editor; controls have labels and visible focus.
- Select each scope and landscape: picks remain a non-destructive UI choice, with existing map ID and layout objects unchanged.
- Existing objects retain edit, undo/redo, save/export, multi-level placement, map selection and test-drive paths.
- Check frontend typecheck and build, targeted editor tests, and real iPhone browser/PWA portrait and landscape before claiming device verification.

## Status and scope
This UI slice is a working implementation proposal requiring CI and device verification. No dynamic region sizing, physical heightfield sculpting, auto-housing, imported lake generation or multiplayer world-publication authority is claimed here. Use [World roadmap](WORLD_ROADMAP.md), [world design](WORLD_DESIGN.md), [staging guide](STAGING_OPEN_WORLD.md), and [World Builder](../frontend/src/worldBuilder/README.md) for the authoritative map pipeline.
