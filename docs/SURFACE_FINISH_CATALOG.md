# Shared surface finish catalog

`frontend/src/assets/surfaceFinishCatalog.ts` records the finishes already
supported by the app. World room panels and the personal garage consume this
same identity catalog, while each retains its existing application and save
format.

| Catalog entries | Current targets | Saved identity |
| --- | --- | --- |
| Paint, plaster, wood, marble, tile, planks, brick | World-layout wall, floor and ceiling panels | Existing seven lowercase `Finish.material` values |
| Sealed concrete, brushed steel | Personal-garage floor | Existing `concrete` / `metal` preference |

Every record has `collision: "inherit-host"`. Applying a finish changes material
appearance and reuses the existing wall or slab collider. It does not create a
second solid surface, change vehicle friction, remove collision, or make a
decorative model walkable. Visual roughness is not a physical friction value.

## Consumers and persistence

`roomFinishes.ts` exposes the seven room identities from the catalog. Its
five-field `Finish` schema, face keys, validation and application remain intact.
`RoomPaint` continues to commit edits through layout history; the saved palette
remains device-local. The current world renderer supports flat, single-box
wall/floor/ceiling panels, with separate front/back or top/underside choices.
The Rust layout validator accepts those same seven serialized IDs.

`PaintedPanel` resolves optional Gray House wood, marble and plaster images
through the catalog and existing installed-asset gate. Paint has a tint fallback;
other finishes have procedural fallbacks. Missing private images do not block
painting or world admission. No source textures are bundled in this change.

The garage menu and `mechanicsFloor.ts` use the catalog's labels and existing
concrete/metal material parameters. The garage retains its current preferences,
floor shader, reflection controls and one authored scene. Garage-only catalog
IDs are not valid room `Finish.material` values.

## App-wide queries and limits

- `SURFACE_FINISH_CATALOG` and `surfaceFinish(id)` provide identity and source
  metadata to inventory and inspection consumers.
- `compatibleSurfaceFinishes(context, target)` lists only supported applications.
- `resolveFinishTexture` returns a private enhancement only when enabled and
  present in the installed asset manifest.
- Garage adapters retain their existing preference values and renderer response.

Imported GLB material slots, prop paints and private tunnel tiles remain separate
application paths. They are not made universally paintable by catalog discovery.
An imported material must first have an explicit reusable source, reviewed UV or
tiling behavior, physical repeat and stable target slots. An atlas for hardware
or signage must not be guessed to be a wall/floor finish. Keep such source
materials as review candidates until those facts and private delivery are known.

General model-slot painting also needs per-instance material ownership, cleanup,
persisted bindings, server-compatible validation and an actual renderer review.
Geometry changes such as floor thickness or wall openings belong to the host
building workflow and require regenerated collision. Their material choice alone
cannot provide that geometry.

## Focused verification

Run `node --test tests/surface-finish-catalog.test.mjs
tests/world-fixture-room-paint.test.mjs` from `frontend`. These tests cover stable
IDs, context/target compatibility, private-texture fallback, actual layout
round-trips, preserved host geometry and garage material parity. They do not
establish private-source appearance, multiplayer placement or physical-device
performance.
