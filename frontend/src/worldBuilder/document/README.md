# World document and geometry

layoutDocument.ts validates runtime-space authored pieces and spawns. mapDocument.ts validates legacy schema 2 and exports combined maps. spawnDocument.ts converts source spawn locations and degrees/radians. libraryCatalog.ts defines larger prefabs. layoutGeometry.ts builds explicit shapes.

## Saved geographic scopes

`WorldLayout.groups` optionally stores district → block → building containment. The world remains the layout document, addressed by `null` in `layoutScopes.ts`. Each group has a stable ID, display name, kind, parent ID and direct member object IDs. An object has at most one direct owner; ancestor queries include descendants explicitly. Old documents omit this field and retain their flat object ownership. Unassigned objects remain at world level.

The pure scope helpers create/rename groups, transfer/remove membership, resolve children/parents/breadcrumbs, and compute bounds from existing measured object extents. Optional authored bounds make empty planned blocks selectable. Group bounds include descendants and do not move or clip objects. Object duplication retains its direct group; object deletion removes its membership reference. Invalid parents, cycles, duplicate membership, missing objects and invalid bounds are rejected on import. Groups do not define runtime rooms, floor layers, collision or loading boundaries.

`deleteScope` removes the selected group's complete organization subtree and keeps its objects at world level by default. `{deleteObjects: true}` explicitly removes those members too, and rejects the whole operation when any member is locked. Both paths preserve unrelated objects and groups. The Rust authored-layout schema preserves and validates the same optional metadata through snapshots without changing physics.

## How to edit

Add a piece with real parts/known assets and update the shared Rust schema. Road/garage physics come from measured catalogs. Layout Y is a base/support elevation; legacy boxes are Blender XYZ and converted exactly once. Pure document modules use explicit .ts imports for Node validation tools.
