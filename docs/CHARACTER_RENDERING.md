# Character rendering and shared work

Vesper (`mara-vega`) and Rook (`jules-okafor`) are the two starter bases. A
player's career, clothing, hair, colors, face choice, voice and animation state
remain independent of the reusable model data. Keep the existing save IDs and
the [creator contract](CHARACTER_CREATION_PLAN.md).

## People in previews and vehicles

Use the approved Vesper and Dorian rigs for every person, including background
guests. Use [heroVariant](../frontend/src/game/characters/heroVariants.ts) for
authored guests and keep player appearances tied to their saved choices.
Give each guest a stable slot and an independent pose. Only the local player
can take the prepared player model. Mount guests with `HubCharacter heroOnly`
and leave places empty while any required asset is unavailable. Reduce the
number of visible guests under load. Never substitute a simplified person.

## Ownership boundaries

| Resource | Share where | Owner and invalidation |
| --- | --- | --- |
| Downloaded GLTF geometry, textures and source rig | Actors using the same installed asset | Existing asset cache; actor disposal never disposes these sources |
| Derived face geometry and procedural morph offsets | Live actors using the exact same source geometry, rig, animation and material-role variant | [Face geometry leases](../frontend/src/game/characters/sharedFaceGeometry.ts); last live owner releases the derived geometry; source attribute revisions invalidate reuse |
| Bone objects and skeleton palette | Compatible meshes **within one actor** | [Skeleton consolidation](../frontend/src/game/characters/characterSkeletons.ts); exact ordered Bone references and inverse bind matrices must match |
| Mixer, actions, pose, morph influences, animation phase | One actor only | Character controller; stop and dispose before transferring the local prepared actor |
| Dyed materials, makeup and hair shader uniforms | One actor only | Prepared model; changing one player's appearance cannot recolor another |
| Mutable clothing masks, body fit and live garment deformation | Their existing prepared owner | Never put these in the immutable face cache or share them by model name alone |
| Selected local prepared actor | One active garage/driving/walking presenter at a time | [Prepared hero lease](../frontend/src/game/characters/preparedHeroLease.ts); preserve the existing exclusive handoff |

The base geometry and textures were already shared by `SkeletonUtils.clone`.
That function also creates a separate `Skeleton` object for every skinned mesh,
even where the meshes refer to the same cloned bones. The final preparation
step now consolidates compatible palettes after wardrobe and hair assembly.
Three can then calculate and upload that actor's compatible bone palette once
per frame. Each mesh retains its own bind matrices, skin indices and material.
An incompatible hair bind or joint order retains its separate palette.

The helper is only for prepared, owned actors. Prefer the body skeleton used by
fit controllers. Keep removed pieces in the ownership set until redundant
palettes are released, and collect appended garments and hair before the final
disposer is established. Never pass a cached source GLTF or independently
owned players to a helper that takes ownership of its skeletons.

Face expressions do not change geometry attributes: each mesh has independent
morph influences over shared immutable offsets. The cache does not retain
every look indefinitely. When its last actor leaves, the derived variant is
disposed. An intentional edit of cached source attributes must replace the
attribute or mark `needsUpdate`; this follows the same revision contract used
for Three's GPU uploads. No vertex hashing runs on a cache hit or each frame.

## Animation work

The [hub motion controller](../frontend/src/game/hub/hubCharacterMotion.ts)
owns reusable target-weight state and computes the three rig-dependent stride
distances once. Standalone callers of `hubMotionWeights` still receive their
own result. Character updates never share mutable weight records with peers.

Completed fades explicitly reach zero when a decaying weight falls below
`1e-6` and its target is zero. Three otherwise keeps evaluating every track for
an arbitrarily small positive weight. Nonzero target blends and growing
weights keep their existing calculation; a later movement or gesture can
activate the action again. The audit compares all bones through transitions,
settled idle, interruption, restart and reset against the prior controller.

Vehicle transitions retain a prepared reference to the head instead of
searching the model hierarchy every frame. Existing gait sampling, pony sway,
shoulder fitting and local actor transfer retain their current owners.

## Draw calls and body coverage

Sharing data reduces duplicate CPU work and resource storage. It does not
combine independently animated players into one draw call. Ordinary
`InstancedMesh` is not a drop-in replacement for distinct skinned poses and
outfits. Any future animated instancing path needs an explicit bone-palette,
appearance, culling and shader design with measured parity.

Vesper's stock body is already cut, and the wardrobe masks indices and hides
replaced stock parts. Do not blanket-hide additional body surfaces without
checking the actual coverage through walking, running, sitting and outfit
changes. Preserve exposed skin and authored garment boundaries.

The [Dorian Rook revision](assets/ROOK_DORIAN_CHARACTER.md) retains a complete
body split into visibility groups beneath its fitted starter outfit. Its
metadata adapter must not run stock Rook/Vesper body sculpting or stock hair
fitting on that geometry. Preserve the full body and authored normals in the
private master, hide only the groups covered by the approved starter pieces,
and retain independent mutable poses and materials for every actor.

Skinned meshes currently disable frustum culling because their imported bounds
describe a rest pose. This remains a measured cost for offscreen characters;
the resource refactor does not claim to solve it. Simply turning those bounds
back on can clip limbs, hair or garments during animation.

## Next bounded audits

| Candidate | Cost to measure | Required proof before activation |
| --- | --- | --- |
| Conservative animated bounds and offscreen scheduling | Offscreen draws, skinning and animation work | Fast gait, gesture and vehicle poses stay enclosed; shadows remain correct for their own cameras; return to view and quest interactions stay current |
| Reusable compiled hub motion templates | Arrival and on-foot setup time | Rebind UUID tracks to each actor; account for rest transforms, garment fit, hand clearance and face targets; retain separate mixers/actions |
| Shared fixed shoe and stock underarm preparation | Repeated derived geometry and bounds work | Distinguish immutable stock variants from live clothing masks; compare every output attribute and disposal behavior |
| Same-material parts within one dressed actor | Actual submitted draws | Preserve visibility, picking, named animation targets, bind matrices, dyes and layer changes; begin with a narrowly selected accessory group |
| Dry tearline visibility | A transparent draw at zero opacity | Preserve wet-eye animation, blending, held poses and reset; do not hide unrelated transparent facial surfaces |

Use the existing renderer and asset caches for each pilot. Do not add a second
character database, appearance cache or menu canvas. Keep source-safe metrics
in the repository and licensed model renders outside public Git.

## Reproducible checks

The [December 2 shared-character audit](performance/audits/2026-12-02-shared-characters/README.md)
records the baseline, exact source/asset hashes, resource counts, animation
work, parity checks and executed validation. The browser harness is
[`audit-shared-characters.mjs`](../frontend/scripts/audit-shared-characters.mjs),
and the independent motion comparison is
[`audit-hub-motion-work.mjs`](../frontend/scripts/audit-hub-motion-work.mjs).

Keep count-based savings, elapsed setup timings, visual evidence and physical
device frame times separate. A passing software-renderer fixture is not a
multiplayer or phone performance measurement.
