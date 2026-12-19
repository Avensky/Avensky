# Landing Stage Pier and the yacht club

The yacht club generator replaces all 23 old dock structures: one 93 m guest
quay, two 86 m member spines and twenty boarding fingers. The forty member boats,
two visiting yachts, distinct boarding heights and arrival/departure paths keep
their authored positions. Native art and measured collision use the same asset
revision, with the deck at local Y=0 and the float extending below it.

## Club grounds

The original restaurant and terrace connect to a new coastal members clubhouse,
changing rooms, four shower cubicles, a members salon, an outdoor pool, a tennis
court and a sailing preparation yard/boathouse. These additions comprise 79
editable placements. Doorways, shower entrances, gates, steps, benches, lockers,
net strands and pool walls have physical geometry. The pool cut removes the
original grass triangles above its basin. Pool depth is 1.35 m below the deck,
with 1.21 m of water over the floor and six broad steps.

These spaces use source-safe modular architecture and registered furnishings.
There is no registered purchased mansion interior in the current model catalog.
The update does not implement shower actions, tennis rules, restaurant staff,
swimming animation changes or sailing lessons.

## Source and export

The private source is the owner's Landing Stage Pier GLB, SHA-256
`7dc95fd82f38da950e62a0c01d07a5e2da17f245346ee8395a21025e10a80249`, with
authored LOD geometry recovered from the matching Blender source. The original
kit has thirty registered modules/paint variants and fifty-eight GLBs. The
marina adaptation adds eleven assets and thirty-three GLBs, including two
compact regional bank assemblies. Commercial meshes, textures and original
archives are installed separately in private storage.

`scripts/assets/prepare_landing_stage_marina.py` uses the prepared native pontoon
and the source-safe `gltfkit.py` reader to retain its plank, float and fender
materials. It repeats and crops geometry in metres instead of stretching a
single pontoon across a long quay. Rails and above-deck fittings are omitted
from these open boarding decks; the original complete pier modules remain in
the collection. LOD0, LOD1 and LOD2 share footprint and material membership.

`avenlab-server/src/assets/models/landing-stage-pier.json` is the shared measured
collision/visual catalog. The frontend and Rust server register the same file.
Changing a model digest requires the corresponding collision catalog revision.
Fixed trimeshes retain floor/wall/roof masks independently of camera distance.
Native rectangular mooring targets measure the floor vertices, including
rotation and resize. The compound regional banks are excluded from the
single-rectangle mooring helper.

## Rendering and saved content

Repeated pier modules use instanced material draws and authored distance LODs,
separate from the general building detail cap. The camera measures distance to
the actual bounds, including a long quay's far end. Loaded bytes must match the
registered SHA-256. Active instances share one source scene; the last owner
releases the source, normalized/merged draw buffers and embedded resources.
Visual detail does not change physics.

The `yacht-club-landing` recipe ID is unchanged. New generation uses the updated
club grounds. Existing saved layouts are preserved. Arrival recognition accepts
the frozen legacy layout as well as the pier-kit layout, and rejects altered
required masks or obstructed routes. It does not migrate user-edited districts
silently.

The installed San Diego–Baja template replaces the SDYC member docks with two
native compound banks. Their eleven floor surfaces retain open water between
fingers. Compact banks keep the full regional document within its existing
2,048-object and authenticated editor byte limits. The full members clubhouse
and amenity grounds are generated at full size through Marinas & Beaches.

## Delivery and review

The owner explicitly authorized the private staging transfer and release.
All 91 immutable model objects (258,598,648 bytes) passed complete remote
GET, SHA-256 and exact-byte-count verification using authorization run
[48933509654, attempt 2](https://github.com/Avensky/Avensky/actions/runs/48933509654).
The verified manifest is now included in the active private-asset registry.
Its canonical SHA-256 is
`495daa4f7605aed0e5474b88a84889fd21c25341353f2a4e41e8c537b56ebafe`.
The [publication receipt](assets/landing-stage-pier-publication.json) records the
verified URL, digest and size of every object. The first attempt was held for
destination authorization; the successful second attempt uses the same reviewed
manifest and existing storage route.

The source integration preserves the separately merged Shopping Mall and Loft
Interior 13 catalogs, rendering, collision and validation. The Rainy City
interior collection is a later source for detailed clubhouse furnishings;
those furnishing replacements and the optional Pool Garden and Restaurant
scenes are not included in this release.

The collection publisher and exact immutable object manifest are documented in
[asset publication](../scripts/assets/README.md#publish-the-landing-stage-pier-collection). It reuses
the existing staging role and encrypted conditional PUT/full GET ticket flow.
Activation follows complete remote byte-count and SHA-256 readback; issuing a
ticket alone is not publication evidence. Private model bytes and keys do not
belong in this repository.

Focused checks cover native model/schema registration, LOD selection, measured
mooring, all full-size T-junctions, fender/hull contact, open bank water gaps,
legacy arrival compatibility, shower/room paths, pool excavation and steps,
tennis/boathouse access, unchanged guest routes and installed regional boat
clearance. The shared collision probe uses the runtime catalog for new models.

`scripts/capture-yacht-club.mjs --output /private/review --assets /private/pier-kit
--assets /private/marina-kit` renders fixed views through the production world
components when Chromium is available. It verifies supplied private model
digests before serving them on localhost. A geometry rendering or a passing
code test is not a phone, controller, multiplayer or frame-time acceptance.

The current offline Blender review uses the actual 272-object generated layout
and hash-verified pier GLBs. Other unavailable registered models use their saved
native fallback shapes. These views establish geometry and circulation, not
browser rendering or the appearance of those external furnishings and palms.
