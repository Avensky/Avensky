# Rook original outfits and fitted leather jacket

These complete outfits retain the stable Rook career ID `jules-okafor` and the
`rook-dorian-v1` native skeleton. They extend the existing fitted starter. The
current actor continues to supply its head, native eye selections, face targets,
hairstyle, skin tone and compatible props.

## Source and fit boundaries

The seven `dorian-original-01` through `dorian-original-07` exports come from the
supplied `SKM_SPYMAN_01.fbx` through `SKM_SPYMAN_07.fbx` assemblies. They retain
their native clothing, associated visible skin, jeans, shoes, UVs, normals and
bind transforms. Their head and hair are omitted so they cannot replace the
player's current appearance. Runtime weights use four normalized influences;
the untouched original FBX files remain the source for all original influences.

The separate `rook-leather-jacket` comes from the uploaded `MaleCloth01.FBX`
(SHA-256 `24715c40ff9cff9273b21fbadf085abc2ad7ac7413aeadd1ab4893aa30f2a53a`).
It contains three unrigged jacket meshes: fabric, buttons and zipper, together
10,282 vertices and 19,454 triangles. Its imported dimensions and wide arm pose
do not match Rook. `fit_leather_jacket.py` normalizes those dimensions, fits torso,
shoulder, elbow and cuff landmarks to the unchanged native body, adds body
clearance, carries hardware with the fabric, and transfers native body skin
weights. Finger influences on the cuff are reassigned to the corresponding
hand before the four-influence normalization.

The collar lining follows the outer leather's displacement while preserving
the source layer separation. Independently projecting both layers onto the same
clearance surface caused lining spikes; the final recipe explicitly avoids
that collapse. Source topology and UVs remain unchanged. The supplied DirectX
normal maps are converted to the glTF positive-Y convention by inverting green.
Original 4K material maps stay private and unchanged.

Both exporters produce a complete outfit with matching cut skin. The complete
preset uses that authored assembly. The per-piece catalog below handles
individual garment removal by restoring the corresponding body coverage and
substituting full shirt sleeves when the coat comes off.

## Reproduce the private exports

Use Blender 4.3.2 and the project's Node 24 environment. Keep inputs, editable
Blender files, GLBs, textures and image reviews outside the public Git tree.
Use fresh private output directories.

```bash
blender -b --python scripts/characters/rook/export_original_outfits.py -- \
  --source "$ROOK_SOURCE_DIR" \
  --textures "$ROOK_NATIVE_TEXTURES" \
  --output "$ROOK_ORIGINAL_OUTFITS"

node scripts/characters/rook/budget_jacket_textures.mjs \
  "$ROOK_JACKET_PBR" "$ROOK_NATIVE_TEXTURES" \
  "$ROOK_JACKET_TEXTURE_BUILD" frontend/package.json

blender -b --python scripts/characters/rook/fit_leather_jacket.py -- \
  --source "$ROOK_SOURCE_DIR" \
  --jacket "$ROOK_JACKET_FBX" \
  --textures "$ROOK_JACKET_TEXTURE_BUILD/jacket" \
  --native-textures "$ROOK_JACKET_TEXTURE_BUILD/native" \
  --output "$ROOK_JACKET_BUILD"

node scripts/characters/rook/optimize_outfit.mjs \
  "$ROOK_JACKET_BUILD/rook-leather-jacket.v1.glb" \
  "$ROOK_JACKET_BUILD/rook-leather-jacket.mobile.v1.glb" \
  frontend/package.json 512
```

`ROOK_SOURCE_DIR` contains the numbered native outfits and
`SKM_SPYMAN_BODY(1).fbx`. The native texture directory contains the clothing
maps consumed by `export_original_outfits.py`; the jacket PBR directory contains
the extracted `MaleJacket01`, `button01` and `Zipper` PNG maps. The texture
preparation step records every original and budgeted image digest. The GLB
optimizer asserts that all non-image buffer views and the rig, material,
hierarchy and attachment metadata remain identical.

## Current runtime assets

The seven native originals are listed in
`packages/wardrobe-catalog/rook-original-outfits.json`, together with the jacket.
The jacket's mobile derivative is a storage row in
`rook-original-outfit-lods.json`, not a separate player outfit.

| Jacket budget | Maximum image size | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| Garage | 1024 px | 11,045,868 | `13ca5801815fd9170ff32203d8f0fb2a8623bcde69f8670f34f6389b1871e1e1` |
| Mobile | 512 px | 4,743,468 | `f4d5319d0b58cc8542b143e56e2ffdbe7da1bedc082064f9dfb2e5c071be24e2` |

The mobile derivative changes image payloads only. All 39 non-image buffer
views are byte-identical, including vertices, UVs, skin weights and inverse
binds. Both complete outfits have six meshes and 22,106 vertices after glTF's
attribute splits. No new compressed-image or geometry decoder is required.

## Runtime validation and evidence

`rookOriginalOutfits.ts` verifies the exact native rig contract, a complete
assembly, every declared clothing piece, one matching cut-skin mesh, four-value
skin attributes, bone names and rest transforms before hiding the starter.
An unavailable or incompatible outfit keeps the previously visible coherent
outfit. New skeleton palettes use only the prepared actor's own bones.
Immutable geometry and textures are shared; actor poses, face targets, dyed
materials and disposable palettes remain independent.

The actual private GLBs were loaded through the production Three.js preparation
and appearance functions. All seven originals and both jacket texture budgets
passed exact rest-pose binding (maximum vertex mapping error below
`2.8e-7` metres), 20 samples from four production emotes per export, bounded
finite animated vertices, actor-owned dye materials and retention of the
existing bag prop. Source-safe CI fixtures separately exercise rejection and
resource ownership without redistributing any commercial geometry.

Visual review used the production preparation and emote code in headless
Chromium/SwiftShader. The original coat collection was inspected from front,
side, back and with bent arms. The final leather jacket was inspected close up
at rest and with bent arms after fixing the lining overlap; torso, shoulder,
elbow, cuff, waist and collar coverage were retained. That final jacket review
used a texture-downscaled copy of the unchanged Rook body to limit workstation
memory while retaining the jacket's 1024px maps. It did not alter body geometry,
skin weights, bind matrices or the production preparation path.

These are structural and browser fit checks. They are not physical-phone
performance evidence or a full player walk, steering/pedal, boarding and exit
visual approval. Those player interactions remain separate release evidence.

## Verified staging publication

On 2026-12-03, the seven original outfit exports were sent through the existing
female-wardrobe delivery transport after PR #313. Its main-branch OIDC run
`47119936205` issued the encrypted ticket, and the private sender then verified
the byte length and full SHA-256 of both the immutable digest object and the
named browse object for every outfit: 14 complete object readbacks.

PR #314 added both final jacket budgets to that same transport. Run
`47124799099`, for main commit `1dca24f2d7a15d6ead7530b7753da32bbc7b1cf6`,
issued the replacement ticket. The sender subsequently completed all four
jacket readbacks with the exact sizes and digests in the table above. The
named objects are:

- `staging/objects/outfits/rook-originals/fitted-leather-jacket--13ca5801815f.glb`
- `staging/objects/outfits/rook-originals/mobile/fitted-leather-jacket-mobile--f4d5319d0b58.glb`

Each also has its immutable object at `staging/objects/<full-sha256>` in
`caring-vegan`, `us-west-2`. The private runtime registry admits both catalogs
only after those successful readbacks. The two upload PRs supply assets; the
subsequent runtime PR activates their player-facing outfits and catalog URLs.
Future changes must repeat the full readback procedure in
`scripts/assets/README.md`; a catalog row or ticket alone is not a receipt.

## Per-piece wardrobe and alpha fit review

The layered catalog contains 93 entries in 12 slots. Four entries use the
fitted clothes already embedded in Rook, 34 address individual components in
the seven Dorian outfits and the leather-jacket outfit, and 55 come from Edition
03 of the private medieval collection. A component keeps its source outfit ID
as part of its identity, including jeans and shoes shared in appearance across
several looks. Glasses and the shop bag use their existing accessory controls.

Rook's new default is Dorian 06, the original collared shirt, tie, harness,
jeans and shoes. A previously equipped outfit remains a complete preset until
the player edits a layer. That first edit materializes its effective slots and
dyes. Each subsequent edit stages a new draft. Equip commits a full slot
snapshot, including deliberately empty slots. Discard restores the equipped
snapshot. Dye colors are keyed by item and authored material channel and
survive unequipping. Removing a support releases dependent pieces such as a
pouch attached to a belt. Selecting a fitted accessory can preview its matching
support. Choosing a complete original outfit restores that preset.

The runtime checks donor meshes and native binds before replacing the visible
look. Each actor keeps its own skeleton, garment materials and coverage. The
complete native body supplies skin when garments come off. When a coat is
removed, open shirts use the full shirt from 07, buttoned shirts use 06, and
turtlenecks use 02. Hood trials use the included tucked hairstyle. Old complete
presets retain their original, matched outfit rendering.

### Local asset setup

Install the existing Rook actor and original outfit donors using the paths in
the registered Rook catalogs. To add the medieval fits to a private local
checkout, run the following before starting the development server.

```sh
python3 scripts/characters/rook/install_medieval_layers.py /private/Rook-Medieval-Wardrobe-v3.zip
```

The installer verifies the size and SHA-256 of all 55 pieces and the tucked hair
before replacing local files. Its outputs are ignored by Git. The shared staging release reads these assets
from private storage through the registered medieval export manifest.

### Local evidence

- The exact native Rook actor, seven Dorian assemblies, leather jacket, and
  the jacket's mobile derivative match their registered binary digests.
- All 55 medieval pieces bound and accepted dyes on Rook. Six hoods selected
  tucked hair. Removing all clothing restored the native skin partitions.
- Outfit 06 and Outfit 07 displayed finite geometry over 31 sampled poses
  each. Both show trousers through the upper-thigh cloth when boarding and
  sitting in the BRZ. Keep these two in on-foot NPC review until corrected.
  The short buckle and toggle gambesons are additional side-character candidates.
- Account and named-outfit tests round-tripped all 12 slots, removal and dyes.
  A source-safe catalog test tried, recolored, removed and restored each of
  the 93 entries from the original starter. Broad movement approval, physical
  phone performance and signed-in visual review of the new layered catalog remain open.


### Medieval staging delivery

The private sender used the ticket from [run 48027464785](https://github.com/Avensky/Avensky/actions/runs/48027464785)
at catalog commit `ccd3932b26cf04c7560161a25aabb09e0bafee99`. On 2026-12-08 it
downloaded and checked both storage copies of each of the 55 garments and
the tucked hairstyle. All 112 byte counts and SHA-256 digests matched.
The 56 distinct models total 75,758,668 bytes. The registered
`rook-medieval-exports.json` contains their exact game paths, sizes and digests.

The release request in `scripts/assets/rook-medieval-readback-request.json`
identifies this batch for independent remote verification. The two medieval
sets remain under review for driving because of the seated thigh clipping
documented above.

### Mixing Rook's wardrobe • 2026-12-09

The picker groups 93 layer IDs into 70 styles across 12 slots. Full looks,
saved slot IDs and dye keys stay intact. This removes 19 repeated choices
and hides four coat-specific shirt cuts behind the appropriate shirt.
The starter contributes four styles, Dorian and the leather jacket contribute
11, and the medieval sets contribute 55.

| Native garment | Saved entries | Picker styles | Reason |
| --- | ---: | ---: | --- |
| Jeans and shoes | 16 | 2 | Dorian 01–07 share the same jeans and shoes. The jacket exporter reuses the native pair. |
| Tie | 3 | 1 | Shared by 03, 04 and 06. |
| Harness | 3 | 2 | 06 and 07 share a shirt harness. Keep the turtleneck harness separate. |
| Outerwear | 5 | 3 | 01, 03 and 05 share a long coat. Keep the short coat and leather jacket separate. |
| Shirts | 7 | 3 | Open, collared and turtleneck styles have context-specific geometry. |

The worn ID takes priority when displaying a style. Otherwise prefer an
installed variant with saved dye, then an installed default. Use open 07,
collared 06 and turtleneck 02 outside a matching coat. With any native long
coat, request cuts 01, 03 and 05 respectively. Short coat 04 has its own
collared cut. The renderer resolves the geometry separately from the saved ID.

**Changes other layers** groups trials that add, replace or release something
in another slot. Read the inspector before Equip. For example, previewing a
Chevron flap bag from the buttoned vest changes the tunic, releases the vest
and supplies the hip belt. Discard restores the equipped snapshot. Unavailable
choices have their own group.

#### Repeatable checks for incoming packs

1. Keep originals, texture maps and diagnostic exports private and unchanged.
   Check byte counts and digests before comparing meshes. Compare topology,
   positions, normals, UVs, materials, texture contents, weights and the
   inverse binds of weighted bones by name. Joint palette indices can differ
   between otherwise identical Dorian parts. Verify donor provenance separately
   for re-exports. Do not collapse different materials, supports or silhouettes
   based on a label or a vertex count.
2. Validate every legacy ID and all ordered pairs with the full catalog
   installed. From an empty snapshot, 2,537 second picks left other slots
   intact and 2,363 changed at least one other slot. This includes replacing a
   piece in its own slot and trying the same piece twice. These are state
   checks only. Run the original-outfits and props-wardrobe tests again after
   changing any group or support.
3. Test each new layer over the exact shirt and trousers it will ship with.
   A private Vest 03 panel trial over three tops produced contact in all 119
   samples for each top. The matching outfit number did not predict fit.
   Check the collar, shoulder openings, back, sash, straps, seat and thighs
   in multiple views. Include a real crouch, full BRZ entry, steering and exit.
   A contact count can include touching surfaces. Inspect the renders as well.
4. Keep candidates outside the runtime catalog until the finished cloth,
   trim, materials, animated fit and device review pass. Retain legacy IDs
   and add aliases only after reviewing differences. The 55 medieval GLBs
   matched their registered sizes and digests and had 55 distinct complete
   indexed mesh payloads in this audit.

### Dynamic clearance on the two Dorian coats

The native coats have six strips per side with seven joints per strip. The
panels originally stayed with the torso during leg motion. The layered picker
and complete outfits now give each native coat its own skeleton palette.
The front opens with the nearer thigh. The side strips follow the knee and
ankle. The rear seam makes room for either heel when the feet cross. All
offsets use the pelvis bind frame, so the actor's world position, scale and
heading do not determine the fit. A partial rig keeps the stock palette.
The leather jacket, saved IDs, source weights, textures, jeans and actor bones
are unchanged.

Private diagnostic runs used Rook, Dorian 01 and 04 source geometry adapted
to the exporter's bind frame, the native jeans and shoes, and the BRZ rig.
Each entry below counts sampled poses with at least one intersecting triangle
pair, including contact. The two coats were measured separately.

| Per coat | Samples | Jeans before | Jeans after | Shoes before, long / short | Shoes after |
| --- | ---: | ---: | ---: | ---: | ---: |
| All sampled poses | 119 | 104 | 13 | 20 / 12 | 0 |
| BRZ entry | 30 | 26 | 10 | 9 / 3 | 0 |
| BRZ exit | 30 | 21 | 3 | 0 / 0 | 0 |

A separate denser sweep found no coat contact with jeans or shoes in 64
walk, 64 run and 32 crouch-probe samples per coat. The crouch is a synthetic
stress pose. Seated and 17 steering samples also cleared both garments.
The remaining transition contacts include sleeves and upper panels near the
raised knees. More hem flare cannot correct a sleeve. Review the arm and knee
paths at full frame rate, along with seat, door, belt, hand and self-contact,
before accepting either coat. Check the shipped exports and phone rendering
separately. The private Vest 03 experiment remains outside the picker.
