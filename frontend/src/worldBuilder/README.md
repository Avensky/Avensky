# Universal world editor

document/ is pure schema/geometry; state/ owns drafts/history/preferences; panels/ owns authoring UI; scene/ owns preview rendering. roads/, models/, vehicles/ supply asset-specific geometry/catalogs.

## How to edit

Open **Garage → World Editor → World Projects**. Create a Harbor Loop draft or choose an installed template from Library. The shared top header has Overview / Landscape / Routes / Build / Tools on the left and mirrored Undo / Redo / Save on the right. The right work panel becomes a bottom sheet in narrow portrait; Hide keeps the world available for camera movement.

Overview follows persisted World → District → Block → Building groups. Area cards use the current authored geometry, breadcrumbs return one scope at a time, and Back restores focus to the area card just exited. Selecting a building opens its component objects; precise transforms, snapping, collision, coastal generation and the existing inspector remain under Tools → Detailed Tools. The upper-right map opens the plan view. The construction grid appears while selecting or placing an object instead of covering the open-water overview.

The Harbor Loop Projects cover is the accepted generated concept, not a runtime screenshot. The installed starting world is the editable physical blockout described in [Harbor Loop](../../../docs/HARBOR_LOOP.md). The [physics plan](../../../docs/HARBOR_PHYSICS_PLAN.md) records existing watercraft support and the separate buoyancy/flight milestones. See [navigation status](../../../docs/WORLD_BUILDER_NAVIGATION.md) for the remaining terrain, water and building-interior tools.

The installed world selector chooses the source `map_id`; a named local project's ID owns its browser save slot. Multiple projects can use the same installed map without sharing edits. The project name labels that local draft and does not rename a server world. Coastal District has its own registered source map. Its generator switches to that installed map and preserves the previous project or legacy map draft.

## Projects and persistence

`state/worldProjectStorage.ts` validates and stores one complete record per project under `avenlab-world-project-v1:<project_id>`. Each record contains its metadata and the complete map source with the current `authored_layout`. A single storage write keeps the source, layout, scope groups, spawn points, source revision/signature and quest metadata together. A failed quota write leaves the previous record intact. Project summaries are discovered from those records; there is no separate index whose loss can hide valid projects.

`state/worldProjectStore.ts` exposes `useWorldProjectStore`, `listWorldProjects()` and `readWorldProject(id)`. The active context records the project ID, source map ID and optional authoritative saved-world ID. Its `view` distinguishes the project picker from editing without leaving an admitted editor session. Preview storage uses a separate namespace.

The UI calls these actions from `state/builderActions.ts`:

- `createWorldProject({ name, source, layout?, template? })` validates, persists and opens a unique browser project. It does not create a server world or register a new installed map.
- `openWorldProject(id)` restores that project's source and layout; in-session collider/layout undo histories stay with its project ID, even when multiple projects share a map.
- `saveActiveWorldProject()` saves both active authoring stores together and returns success. Existing source/layout store save methods also respect the active project slot.
- `returnToWorldProjects()` saves before showing the picker and retains the source, scene and underlying editor session. A failed save keeps the current project open.
- `renameWorldProject(id, name)` changes the browser draft; `removeWorldProject(id)` removes only that browser record and cached session. Neither sends a shared-world mutation.
- `importLegacyWorldProject(mapId, name?)` and `migrateLegacyWorldProjects()` copy old map-keyed drafts into unique projects. Original `avenlab-world-builder-v1:<map_id>` and `avenlab-layout-v1:<map_id>` records remain untouched. Repeating migration does not overwrite a newer migrated project. Deleting a migrated project replaces its large record with a compact dismissal marker so automatic migration cannot re-create it and deletion can free storage quota. Explicit import can still recover its untouched original.

Opening a project resets transient navigation focus. Persistent district/block/building membership stays in `WorldLayout.groups`. Placing an object inside the current scope adds its membership in the same undo step as the geometry.

## Saved worlds and testing

`map_id` identifies an installed environment; numeric `world_id` identifies an existing server-owned saved world. `loadSavedWorldDraft(worldId, mapId)` uses the existing permission-checked `editor_document_get` operation, then opens a browser draft that references that same `world_id`. It creates no additional server authority. The explicit test action defaults to that saved-world destination. Opening a separate local project resets the destination to **Test session only**, including when its `map_id` is identical.

The server still requires a joined editor slot for document loading and live application. Saving a world requires edit permission and an empty target world. `editor_apply` validates and builds before replacing the isolated editor runtime; local autosave never invokes it. Its current live-test limits (2 MiB, 2048 authored pieces, 512 raw road/building colliders, at most a 3×3 fixed grid) are narrower than browser authoring limits. A browser draft can therefore be editable while still needing changes before a successful live test. Project deletion does not delete the saved server world.

Browser storage is device-local and subject to quota/clearing. Export a portable map/layout copy for backup. The local project's complete layout is included when exporting its map source. Undo histories survive switching projects during one application session, but are not serialized across browser reloads.

`frontend/tests/world-projects.test.mjs` exercises independent same-map projects, source/layout history, metadata retention, fresh-session reopen, non-destructive migration, quota failure, saved-world destination scoping, stale/rejected document responses and scope placement undo. Those tests are persistence/navigation evidence, not multiplayer deployment or physical-device performance evidence.

## Installed map catalog

World catalogs are generated from installed Rust assets by scripts/sync-world-builder-map.mjs. Do not hand-edit the generated maps.json. Add a matching schema-2 <map_id>_colliders.json, then dev auto-refreshes or build/redeploy production. metadata.name and metadata.description label the entry. Rust validates/discovers installed files on demand. A browser project does not add an installed source map. It can be tested or saved to an authorized world based on an installed environment through the existing editor workflow; publishing a new installed environment remains a separate source/build/deployment operation.
