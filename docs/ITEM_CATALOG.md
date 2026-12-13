# Shared items, collision and finishes

The registered environment inventory covers every World Builder piece, garage
shop item, garage station and supported room/garage finish. It preserves their
existing saved identities. It is metadata: looking up an entry never requests a
model or texture, grants ownership, installs a collider or edits a shared world.

```sh
node scripts/app-item-catalog.mjs --check
node scripts/app-item-catalog.mjs cabinet
node scripts/app-item-catalog.mjs --kind finish --context world-layout --target floor
node scripts/app-item-catalog.mjs --id prefab-garage-workshop-1101
```

`frontend/src/assets/appItemCatalog.ts` exposes the same inventory and checks to
authoring tools. Each entry identifies the actual saved binding for its supported
contexts, required and optional resources, and collision policy. Unsupported
contexts are explicit. A source file or inventory row is insufficient to claim
that a model has been delivered, tested or activated.

Existing exact source/node/dimension matches share a world record and retain
their `garage-shop:<code>` lookup aliases. Composite display lifts keep distinct
identities. External glTF buffers and images are listed alongside their model;
unknown dependency sets remain unverified. A scenery alternative group accepts
any installed level that its renderer supports. Local packs require installation
evidence, and the mall retains its activation and verified private-collision gates.

## Workshop props in both editors

All 19 high-quality workshop props use shared metadata in
`packages/world-catalog/garage-workshop-items.json`. Their old garage codes and
`shop-<code>-<copy>` instances remain unchanged. The world entry is
`prefab-garage-workshop-<code>`; the shared inventory records both bindings once.
They appear in the World Builder prop catalog and item inspector, and use the
existing private three-bundle release. Only the selected named root is drawn.

`python scripts/assets/build_garage_workshop_catalog.py --check` checks generated
dimensions, bundle revisions and the collider catalog. The frontend and server
read the same generated collision definitions. Each prop currently has one
conservative outer cuboid, labeled `authored-proxy`. This is suitable for coarse
static obstruction; shelves and the space underneath a workbench are filled.
It is not a measured mesh or an approved interaction/damage shape. Garage editing
continues to use its existing 2D parking/placement footprints, a different policy
from world simulation. Moving or scaling a world placement transforms art and
collision together, and those transforms survive serialization.

Missing private art keeps the existing structural fallback and release gate.
The inventory's delivery predicate does not establish real-device frame time,
walking clearance, animation, vehicle-impact behavior or material appearance.

## Surface finishes

The [finish catalog](SURFACE_FINISH_CATALOG.md) contains the seven existing room
finishes and two existing garage floor treatments. It declares wall/floor/ceiling
compatibility and renderer context. Finishes inherit host collision; painting a
wall or floor must not add a second body or change its dimensions. These visual
choices do not automatically change traction or wet-weather friction.

Imported GLB material slots and arbitrary donor textures are not automatically
paintable. They need explicit surface bindings, repeat/UV scale, color-space and
material review, private resource delivery, save validation and renderer support.
The personal garage's concrete/metal save values are preserved. They are not
accepted as room `Finish.material` IDs until an explicit adapter is implemented.

## Received interior sources

`scripts/assets/interior_catalog.py` consumes an explicitly supplied private
census, creates versioned scene/part/material/donor records, serializes collision
candidates, and reports missing promotion evidence. Keep its inputs and outputs
outside this public checkout. The source census and generated derivatives remain
private. The script's tests use synthetic data.

A whole room, a renderable mesh node and a semantic item are different units.
Joined seats, walls with openings and collections of props require separation
review. Non-rendering nodes remain traceable but are not counted as placeable
objects. Shared material fingerprints retain all source aliases; a repeated name
or similar color does not prove material identity or wall/floor suitability.

Generated candidates must retain their source revision, units, transforms,
collision policy, shape review, cooking, delivery and context evidence. A numeric
box is not approved merely because it serializes. Tunnel or cage enclosing boxes
must not pass promotion with the traversable space blocked. Source changes
invalidate associated evidence. New source intake does not activate game assets.

The separate cooking checker verifies every sealed payload's size and SHA256,
decodes the actual candidate GLBs and transforms, validates closed outward
triangle topology, then cooks and probes each cuboid in Rapier WASM. Its receipt
is written outside Git and bound to the original manifest; it never rewrites the
catalog's generation-stage evidence.

```sh
node scripts/assets/check_interior_colliders.mjs \
  --catalogdir /private/prepared-interiors \
  --manifest-sha256 <independently-pinned-manifest-sha256> \
  --receipt /private/interior-cooking-receipt.json
```

Passing these mathematical checks does not approve the source model's real-world
scale, a shelf's openings, native-server contacts or runtime activation. Those
remain separate promotion requirements. The synthetic regression suite runs with
`node --test scripts/assets/test_interior_colliders.mjs` after frontend dependencies
are installed.

## Validation and limits

CI checks current catalog coverage, source pinning, context compatibility, saved
round trips, finish fallbacks, named-root isolation, proxy cooking and transformed
contacts. The native `garage_workshop` tests exercise the server's actual cooking
path. The inspector explains the solid-box limitation for these workshop props.

Catalog availability, verified storage delivery, actual visual review, shared
runtime tests and physical-device performance are separate evidence. The larger
interior collection remains under preparation until those per-item requirements
are met; this change does not place all received scenes in San Diego–Baja.
