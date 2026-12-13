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

## Interior furniture shared placement

`packages/world-catalog/interior-furniture-items.json` records all **22 existing
Gray House and Loft Interior 13 furniture identities**. It pins each LOD0 URL and
SHA-256 to its measured model catalog, keeps its world piece ID and dimensions,
and records placement support and the actual collision policy. Generate or check
this compact menu metadata with:

```sh
python3 scripts/assets/build_interior_furniture_catalog.py --check
node scripts/app-item-catalog.mjs --id prefab-loft13-sofa --context personal-garage
node scripts/app-item-catalog.mjs --id prefab-gray-house-laptop --context personal-garage
```

Sixteen objects now have stable garage save codes and share the **same inventory
row** with their existing world placements. The garage's Add Object browser shows
them only when the current release provides their private model. It introduces
Gray House and Loft Interior 13 groups without requesting their models at login.
The compact metadata does not bring the loft's structural collision payload into
the menu.

| Collection | Garage save codes | Objects |
| --- | --- | --- |
| Gray House | 1301–1304 | Bed, office chair, kitchen chair, bathtub |
| Loft Interior 13 | 1311–1322 | Sofa, armchair, dining table, coffee table, bookshelf, TV console, low cabinet, kitchen island, stool set, refrigerator, robot floor lamp, dining chair |

These prepared GLBs already use metres. Garage rendering preserves their actual
geometry size and proportions, then centers the footprint and places its bottom
on the floor. It does not stretch them to a bounding box. Each copy owns its
transform and shares immutable source geometry, materials and textures. The world
renderer retains its existing source origin and placement transforms.

The remaining six objects retain world placement and inspection. The common
catalog and inspector explain why they do not yet support the garage's floor-only
editor:

| Object | Required support |
| --- | --- |
| Coffee machine | Reviewed counter or stand height |
| Laptop | Desk or table height |
| Shower | Attached wall and mounting height |
| Bath tap | Compatible bath or counter attachment |
| Television | Reviewed wall or stand mount |
| Lounge rug | Floor-layer overlaps, so other furniture can sit on it |

The garage retains `shop-<code>-<copy>` identities, X/Z/yaw poses and the 32-copy
limit. Its editor still checks doors, the departure route, room limits and other
furnishing footprints. New floor codes are explicitly accepted by the server;
unknown codes, extra height fields and arbitrary asset URLs remain unsupported.
Existing saved copies whose art is absent keep selectable/removable outlines.
Account garage saves remain private; adding a garage copy does not place that
object in the shared world. World Builder uses the existing world bindings to
author shared placements through its normal save and installation workflow.

### Collision limits

All **21 solid furniture models** use authored body proxies: a single box for
each Loft furniture item and single or compound boxes for Gray House. Their
metadata now says `authored-proxy`; these are not exact render-mesh collision.
This correction changes no vertices, model digests, dimensions or saved world
identities. Empty space beneath tables, between joined stools, inside a tub or
around decorative details is not guaranteed by these shapes. The Loft shell
retains its separate structural collision and walking-ramp treatment. The rug is
intentionally decorative and has no collider of its own.

Garage placement uses a separate two-dimensional footprint for the full item.
That parking/editor exclusion is not a native world physics shape, an interactive
attachment, vehicle damage or a breakable-door implementation. The inspector
reports these limits alongside mounting restrictions.

The source inventory contains **863 entries**, covering **840 world pieces**,
**128 garage shop codes**, six garage anchors and nine finishes without duplicate
art rows for the new furniture bindings. Nineteen workshop and sixteen interior
furniture items have explicit shared bindings, alongside 85 prior exact-source
aliases. Source registration and the new save codes do not publish missing Loft
bytes, activate a fitted host building, or furnish the city automatically.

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

The separate [13 Professional Scenes inventory](assets/13_PROFESSIONAL_SCENES_INVENTORY.json)
identifies all thirteen products from the Gray House source pack. Its
[CSV](assets/13_PROFESSIONAL_SCENES_INVENTORY.csv) records scene identity, import
format, receipt evidence and conversion/collision/finish/runtime status. It is
source intake metadata, not an active placement catalog. Acube Sauna/Steam is one
product containing two rooms; AR-22081 Gray House Bedroom and AR-24071 Gray
Bedroom remain separate products. Generic Bathroom, Bedroom and Cozy source
aliases still require archive identity checks.

Two distinct Maps payloads from the owner's PC inventory were not located in
the reviewed saved-file receipts: `Case_Study_Livingroom_Maps.rar` (967,727,975
bytes; `Livingroom_Maps.rar` is a hash-identical alias in that inventory) and
`Livingroom_Kitchen_Hallway_Maps.rar` (1,311,431,031 bytes, provisionally Cozy
Space). These are recovery leads, not proof that the files are absent from every
private transfer or the owner's machine. Source receipts do not promote a scene
or its materials into runtime placement.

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
