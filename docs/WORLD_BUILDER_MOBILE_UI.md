# Mobile-first layered World Builder

## Current implemented slice

The editor now has a project workflow and persisted geographic editing scopes. The earlier two-step Plan picker and World / Build / Edit bottom strip describe the previous UI experiment, not the current primary navigation. Its temporary scope choices were not real hierarchy or generation; the new World → District → Block → Building groups are saved with the editable document.

**Implemented in source; deployment and device evidence are recorded separately.** This guide does not claim a staging rollout, multiplayer verification or physical iPhone testing. See the [navigation implementation map](WORLD_BUILDER_NAVIGATION.md) for the original 13-screen vision and each screen's remaining work.

### Entry, projects and saved work

World Editor still offers Edit Garage and World Projects. Projects lists local drafts with Open, rename and delete actions. Library supplies installed templates. Create World names an independent copy of a real template; the template determines the initial footprint. [Harbor Loop](HARBOR_LOOP.md) owns the selected coastal example's dimensions, geometry and physical limitations.

Each local project has a unique browser identity even when it uses the same installed `map_id` as another project. Its complete source, layout, groups and spawns save together. Legacy map drafts are copied without removing their originals. Switching projects preserves separate histories during the application session; reopening after a browser reload restores the saved document. Browser quota failure must keep the user in the editor with unsaved changes still present.

The header Save action is local. Tools → Test & Save retains the existing installed-map selector, isolated editor apply and authorized saved-world controls. A numeric server `world_id` remains a reference to existing server authority; it is not replaced by the local project ID. Creating or removing a local draft does not publish or delete a shared world. Opening the editor from an admitted live session remains supported, and viewing Projects does not release that session.

### Header and one-panel layout

| Surface | Current composition |
| --- | --- |
| Left header | Shared Avensky Back tab plus shorter **Overview / Landscape / Routes / Build / Tools** tabs on one row; horizontal scrolling handles constrained width |
| Right header | **Undo / Redo / Save** in mirrored, reverse-angle tabs; compact faces/labels at narrow sizes retain labeled controls and touch targets |
| Project header | The same composition with **Projects / Library** and **New / Open/Create** actions |
| Landscape and desktop | One right-hand contextual work panel beside the active canvas |
| Narrow portrait | One bottom work sheet; Hide/Show clears or restores it without opening a second permanent panel |
| Map and location | Geographic breadcrumb, plan/3D camera controls and a small context map within the work panel |

The single-row header is intentional: do not move the inner tabs into a second row or separate Back from its left tab strip. Use the shared header components and theme, safe-area padding, visible focus and at least 44 px controls. Portrait sheet dragging and multiple snap heights are not implemented merely because the layout resembles a bottom sheet.

### Geographic selection and item editing

World Overview shows child district cards; districts show blocks; blocks show buildings. Entering a card changes the breadcrumb, camera fit and selection scope within the same world. Empty groups have authoring bounds, while populated groups also derive bounds from their actual contents. Existing flat layouts remain editable without forced regrouping.

Overview also lists the current area's objects. Add Object opens the relevant picture catalog; selecting a picture starts placement, and placing creates real editable geometry. New objects join the active scope in the same undo step. Edit Object opens placement/rotation/size controls; Detailed Tools supplies the existing precise inspector. Group names and membership persist with the draft. Area removal can keep its contents or remove them, with affected-object feedback and locked-object protection.

The current geographic kinds are **district, block and building**, with the world as root. They do not create separate multiplayer rooms. Region, city, lot, floor and room nodes remain future work. Construction levels are still real placement heights, but do not constitute a completed multi-floor building or elevator system.

### Sections and retained advanced tools

- **Landscape:** existing terrain/landform, water and planting pieces, plus the supported canal/carving path. Freeform sculpt and lake-outline brushes remain planned.
- **Routes:** existing roads, bridges, tunnels/cuts and trolley route authoring. Route geometry does not imply passenger transit gameplay.
- **Build:** building, structure, prop and boat/carrier catalogs, with one placement or editing panel at a time.
- **Tools:** Test & Save, Detailed Tools, import/export and collision view. Detailed Tools retains pan, Select/Move/Rotate/Scale, grid and rotation snap, construction levels, precise fields, object locking, spawns, lanes, scene and file controls. The coastal generator is reachable through Detailed Tools → Files.

The new navigation composes the existing prefab, route, scene, inspector, history and export systems. It does not require the user to leave this workspace for the earlier permanently visible library/inspector arrangement.

## Touch, controller and Back behavior

Picture rails use the shared press/scroll ownership so a scrolling gesture cannot open or place a tile. A activates the focused action; LB/RB switches the current top section. Existing option/trigger rotation remains available for an active object or placement. Directional focus, select options and precise numeric controls remain reachable through controller routing; keyboard shortcuts and labeled controls use the same work state.

Back unwinds the active layer: preview/dialog, active manipulation or placement, detail panel, non-Overview section, then geographic parent. At the world root, standalone editing returns to Projects before the garage hub. The live-session entry retains its existing outer overlay return. Draft deletion is a separate confirmed action, and failed saving must not be treated as permission to leave and discard work.

## Remaining design work

1. **Extent and region authoring:** add actual supported footprint choices and region/tile metadata separately from scope selection. Current creation uses template extents; the existing coastal generator retains its own validated presets. Keep generated catalogs, map cells and server limits coherent.
2. **Terrain and water sources:** implement versioned flatten/raise/lower/smooth brushes, hills/mountains/valleys, editable lake/river/shore profiles and their derived collision/navigation. Do not label a prefab palette as freeform terrain generation.
3. **Additional hierarchy:** extend the saved district/block/building foundation with city/lot and floor/room nodes when their semantics are implemented. Add structural levels, stairs/elevators and vertical access without changing existing building or career IDs.
4. **Visibility and dependent systems:** add semantic Terrain / Water / Roads-Transit / Parcels / Buildings / Props / NPC-Quest layers where useful. Hiding an editor layer must not remove authoritative collision. Route and shoreline changes need coherent walking/driving access and elevation checks.
5. **Publication and community worlds:** add the coordinated source-to-runtime and review workflow separately. Current local projects and explicit editor testing are not UGC publishing or an expansion-pack distribution system.

Lakes/rivers are geographical features and flat/hills/mountains are landscape choices, not mandatory hierarchy levels or map-size definitions. Keep the canonical private garage; future housing authoring must not quietly generate a second replacement garage. The [world roadmap](WORLD_ROADMAP.md), [world design](WORLD_DESIGN.md), [staging guide](STAGING_OPEN_WORLD.md) and [World Builder implementation guide](../frontend/src/worldBuilder/README.md) remain the linked sources for broader authority and pipeline work.

## Acceptance and verification

- Check portrait widths 320/375/390/430 px and short phone landscape layouts, including safe areas and text scaling. Both header groups must stay reachable, the panel must scroll, and the camera must remain usable with the panel hidden.
- Exercise Projects → Create/Open → World → District → Block → Building and the full Back path. Ensure navigation changes scope without cloning the world or changing object IDs.
- Create two drafts from the same map, edit and reopen both, and verify independent names, memberships and source data. Test unavailable/full browser storage and legacy recovery.
- Preserve placement height, exact transforms, lock/unlock, duplicate, undo/redo, snapping, import/export, spawns and explicit server testing. Area membership must be saved and undone with the corresponding object edits.
- Test scrolling without activation, focus movement, section switching, select/number controls, modal cancellation and return to the prior geographic layer using touch, keyboard and controller.
- Use `world-projects`, `layout-scopes`, `world-workspace`, `world-layout` and `coastal-district` regression suites for their respective persistence, hierarchy and interaction coverage. Keep those headless results distinct from build/CI, in-browser visuals, multiplayer and physical-device evidence.
