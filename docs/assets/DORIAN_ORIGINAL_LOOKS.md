# Dorian / SpyMan original looks

Updated 2026-12-03. The seven numbered source FBXs are complete native outfit
assemblies. This record preserves their provenance and private archive status.
The [compact manifest](dorian-original-looks.json) records their exact source
filenames, SHA-256 values, byte lengths, geometry counts and rig variants. It is
documentation metadata, not an installable game catalog.

**The first fitted Uri version remains the runtime default.** Its identity is
still `uri`, its authored anchor is `quest-uri`, and its visual revision is
`dorian-v1`. These original looks do not change that model, its quest and voice
contract, the key handoff, or any saved player career. The existing
[Uri replacement record](URI_DORIAN_CHARACTER.md) covers that separate export.

## Evidence and status

| Stage | Status |
| --- | --- |
| Native source inventory | All seven complete FBXs independently inspected; source hashes match the prior audit |
| Reconstructed materials | Supplied maps and explicit fallback choices documented; original-engine appearance is unverified |
| Private editable native master | Reopened seven scenes; source fingerprints unchanged and all 27 used images packed |
| Private all-influence archive GLBs | All seven final native files passed the local structural and bone-support audit; exact hashes and byte lengths are in the compact manifest |
| Rook wardrobe derivatives | Seven complete native outfit derivatives use the existing wardrobe catalog and player rig; see the separate runtime record below |
| Private upload | All seven Rook derivatives have matching full GET/size/SHA-256 receipts for both digest and named copies; this does not establish delivery of the all-influence archive files |
| Physical-device and full-world review | Not performed for these original looks |

The private evidence records are `native_variants_manifest.json`,
`native_assembly_verification.json`, `reports/texture_manifest.json`,
`top4_coat_risk.json` and `archive_glb_verification.json`. They are retained with
the private asset work. Public Git
contains this summary and metadata only; source FBXs, editable masters, GLBs,
textures and rendered previews remain private.

## The seven native assemblies

Each source already contains its matching cut body, jeans, shoes, head, face
meshes and one hairstyle. Counts below describe the imported source, before
export splitting or optimization. They are not mobile LOD or memory budgets.

| Look | Native input | Outfit | Hair object suffix | Meshes | Vertices | Triangles | Joints |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: |
| 01 | `SKM_SPYMAN_01.fbx` | Long coat, open shirt and cuffs | `HAIR_COAT` | 14 | 56,654 | 96,216 | 209 |
| 02 | `SKM_SPYMAN_02.fbx` | Turtleneck and harness | `HAIR` | 13 | 56,715 | 96,214 | 199 |
| 03 | `SKM_SPYMAN_03.fbx` | Long coat, shirt, tie and cuffs | `HAIR_COAT` | 15 | 56,891 | 96,623 | 209 |
| 04 | `SKM_SPYMAN_04.fbx` | Short coat, shirt, tie and cuffs | `HAIR_COAT` | 15 | 56,891 | 96,623 | 209 |
| 05 | `SKM_SPYMAN_05.fbx` | Long coat, cut turtleneck and cuffs | `HAIR_COAT` | 14 | 56,865 | 96,651 | 209 |
| 06 | `SKM_SPYMAN_06.fbx` | Shirt, tie and harness | `HAIR_Tshirt` | 14 | 56,221 | 95,150 | 199 |
| 07 | `SKM_SPYMAN_07.fbx` | Open shirt and harness | `HAIR_Tshirt` | 13 | 55,984 | 94,745 | 199 |

All seven have 84 facial shape keys excluding Basis and **zero supplied
Actions**. No native animation takes, coat physics or hair simulation were
found. Existing custom Uri gestures are separate authored test poses, not
animations recovered from these sources. The native hair contributes 43,560
triangles and the teeth 11,442 per assembly. Both coat lengths contain 7,428
triangles; the short coat raises the source hem by about 9.66 cm without reducing
its polygon count. None of these seven outfits includes the separate weapon
accessories.

### Preserve the matching components and bind pose

Use each numbered assembly's own armature, `BODYCUT` and hair. All common joint
parents and world rest matrices match look 01 within `1e-6`; the 199-joint
variants omit the same ten distal coat bones listed in the manifest. This does
not establish compatibility with every animation or player rig. The source
armature retains its approximately `0.01` conversion scale. Meter-scale shoe
soles start at world Z = `-0.0401593`; a shared assembly lift can ground the
model while preserving the relative mesh and armature bind transforms.

The complete assemblies have no hidden mesh shells, unweighted vertices or
vertex groups that refer to absent bones. Repeated same-named meshes match in
world positions, topology, UVs and bone-name weights at the audit's recorded
precision. Avoid these component traps during any later adaptation:

- `BODYCUT`, `BODY(1)`, `Body` and `BODYCUTNUD` are alternative body selections;
  stacking them creates overlapping shells. The standalone `Body.fbx` also
  differs in nine hair-back rest bones from look 01.
- `HAIR_Bang.fbx` includes the full `HAIR_COAT` plus a small bang. It is not a
  bang-only overlay and would duplicate hair already in a complete outfit.
- The case-sensitive `TshirtCUTCOAT` is a cut shirt torso. `TshirtCutCoat` is
  the separate 355-triangle cuff pair; keep those native cuffs in the coat
  looks, including look 05.

## Material reconstruction and provenance

Native material slots identify the atlas families, but imported texture
connections are incomplete. Materials are reconstructed from the supplied
maps at the native UVs. The decoded source color is preserved without new tint,
resizing or generated surface detail. Converting the supplied WebP/TGA images
to PNG preserves their decoded pixels; it does not recover detail already
absent from the supplied files.

| Source material / feature | Supplied mapping and reconstruction choice |
| --- | --- |
| `M_SPYMAN_CLOTHES1` | `T_SPYMAN_Clothes1_*` color, normal, roughness and metallic maps for jeans, shoes, tie and turtlenecks |
| `M_SPYMAN_CLOTHES2` | `T_SPYMAN_Clothes2_Fabric_*` plain fabric maps for coat, shirt, cuffs and harness; explicitly labeled baseline |
| Patterned fabric option | `T_SPYMAN_Clothes2_Fabric_Patt_*` supplied alternate atlas; separate look 07 preview/material option |
| Head, body and teeth | Matching supplied `T_Head_*`, `T_Body_*` and `T_Teeth_*` families |
| Eyes | Supplied `T_EYES_10_BASECOLOR` gold-iris map, matching the native FBX reference, plus supplied eye normal/roughness/metallic maps |
| Hair and brows | Supplied monochrome black base colors packed with their supplied opacity maps; no chestnut recolor |
| Eyelashes | Supplied intrinsic lash opacity; missing lash color reconstructed as RGB `(43, 43, 43)`, the median opaque color of the supplied black-brow map |
| Caruncle | Native reference `T_SPYGIRL_Head_BaseColor.png` is unavailable; supplied Dorian `T_Head_BaseColor` substitutes at the native UVs |
| Cornea | Native zero-opacity shell and its morphs retained; visible eye catchlights are in the supplied eye map |

No verified source mapping assigns plain or patterned fabric to a particular
numbered FBX. A second atlas therefore does not establish seven more authored
outfits, and some meshes may not sample the changed patterned islands.

The original engine's material definitions are unavailable. Hair/teeth/lash
roughness values, alpha cutoffs and face normal strengths are reconstruction
settings. Normal RGB channels remain unchanged; the original tangent convention
is undocumented. These previews establish a reproducible use of the supplied
maps, **not proof of the original engine's appearance**.

## Full-weight archives and four-influence runtime risk

The private editable master preserves imported topology, UVs, transforms,
morphs, skeleton and every native weight. The verified archive files are
`dorian-original-01-native.glb` through `dorian-original-07-native.glb`. Their
export retains positive influences across additional `JOINTS_n` / `WEIGHTS_n`
sets, including tiny authored weights that the default exporter would drop.
The master retains the imported weights; GLB weights are normalized relative
weights and are not byte-identical to the imported values.

All seven archives passed checks of source triangle counts, bone and morph
names, positive bone-support sets, maximum influence counts, normalized skin
sums and embedded images. Each contains 84 morph targets and zero animations.
Look 01 additionally passed an independent comparison of full normalized
weight vectors in both directions, with no missing or extra positive bone
support and maximum component error `1.1921e-7`. Looks 02–07 have the structural
and support-set checks; that additional full-vector comparison was not repeated
for them. These are archive checks, not a movement or runtime-compatibility
sign-off.

**An all-influence archive is not certified game-compatible.** The current Uri
runtime export uses at most four normalized influences. Native sources exceed
that limit: long coat reaches 27, short coat 29 and hair 11. A loader using only
the first influence set may not reproduce an archive's native deformation.

The separate coat comparison reduced only temporary in-memory copies to their
four largest positive weights, then normalized them. The untouched native
coats and those copies were evaluated under 12 bind, idle, talk and key-toss
samples using the custom Uri pose function.

| Measured loss | Long coat | Short coat |
| --- | ---: | ---: |
| Vertices discarding some weight | 2,589 / 3,737 | 2,602 / 3,737 |
| Discarded normalized weight, p95 across all vertices | 29.595% | 31.603% |
| Maximum discarded normalized weight | 47.881% | 47.994% |
| Worst sampled vertex displacement | 5.459 mm | 5.459 mm |
| p95 displacement in that worst pose | 0.589 mm | 0.589 mm |

The worst sample is `UriKeyToss` at 0.43 seconds. These fixed-leg gestures did
not animate coat chains independently, simulate cloth or test body
intersections. Their limited deformation result does not erase the substantial
discarded weight mass. Any four-influence derivative needs its own movement
and collision review. The separate look 01 experiment is named
`dorian-original-01-top4-experimental.glb`; it is excluded from the seven native
archives and is not registered for runtime use.

## Rook wardrobe derivatives

The playable Rook (`jules-okafor`, `rook-dorian-v1`) can use all seven original
outfit assemblies as complete wardrobe choices. The metadata catalog is
[`rook-original-outfits.json`](../../packages/wardrobe-catalog/rook-original-outfits.json).
The reproducible exporter is
[`export_original_outfits.py`](../../scripts/characters/rook/export_original_outfits.py).
The source FBXs, full-weight archives, private textures and initial Uri export
remain separate. These derivatives retain each assembly's native garments,
matching cut body, jeans and shoes; they omit donor heads/hair and bind to the
current Rook's independently owned skeleton. The selected head, hair, face
appearance and compatible props therefore survive an outfit change.

The adapter validates the complete-outfit marker, native rig, expected garment
pieces and exactly one cut body before hiding any starter mesh. An invalid or
failed candidate leaves the current actor visible. Binding uses actor-relative
transforms and the donor inverse bind matrices, with a new skeleton palette for
each actor. Source geometries remain immutable. Outfit materials retain their
authored maps and receive independent per-piece dyes; the cut body uses that
actor's skin material. Selecting a complete native outfit does not advertise
arbitrary combinations with the fitted starter shirt or female garments.

The seven runtime objects were published using the same private pack and
conditional sender as the female wardrobe. [PR #313](https://github.com/Avensky/Avensky/pull/313)
prepared their exact catalog and scoped issuer, and
[run 47119936205](https://github.com/Avensky/Avensky/actions/runs/47119936205)
issued the encrypted ticket at main commit
`0f2e85075c86ef891c724afa470564f7127d4549`. The subsequent sender completed full
GET/byte-length/SHA-256 checks of all fourteen destinations: seven immutable
`staging/objects/<sha256>` keys and their readable
`staging/objects/outfits/rook-originals/<label>--<digest-prefix>.glb` copies.
Exact bytes and digests live in the catalog. The source directory and sender
receipt remain private. Ticket issuance alone is not that upload receipt.

Local production-code validation covered all seven outfits in three-quarter
views, plus long-coat side, back and raised-arm views. The maximum measured
rest-pose bind discrepancy was below `2.8e-7` meters. All twenty production
emote pose samples produced finite transforms. The inspected views showed no
rest-pose body clipping, detached hands or neck gaps and returned no WebGL
errors. These checks cover the new runtime derivatives, not the old
`dorian-original-01-top4-experimental.glb` experiment.

Physical-phone frame times, full-world collisions, coat simulation and a
two-player network session were not measured. Staging deployment and a local
production-code fixture are separate evidence. The source contains no coat
physics or animations; it uses the player's existing motion system.

## Uri selection and archive admission

The all-influence native archives remain private preservation files. Their
upload has not been established by the Rook derivative receipts. A local
archive, catalog or successful frontend deployment cannot establish delivery
of a different byte stream.

Before selecting any original look for Uri, verify the final private files and
their exact hashes, choose a target-runtime skinning policy, author and check
the required gestures, inspect garment/body contacts in the actual loader,
and verify private delivery and the installed staging revision. Full-world,
mobile LOD and physical-device checks remain separate gates. Preserve `uri`,
`quest-uri`, shared conversation ownership, voice, loan authority and confirmed
key-transfer state through any later visual selection.
