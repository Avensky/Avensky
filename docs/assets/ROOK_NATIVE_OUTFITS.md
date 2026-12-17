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

Rook starts in Dorian 06 with the original collared shirt, tie, jeans
and shoes. A previously equipped outfit remains a complete preset until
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
presets use the matched cuts. The original harness meshes stay in the donor
assets for individual selection. Complete outfits 02, 06 and 07 leave them off.

### Everyday and Archive

Rook's default Everyday collection contains the seven Dorian presets and
the fitted leather jacket set. The separate pieces include one long coat,
one short coat, the leather jacket, three full-sleeve shirt styles, jeans,
shoes and a tie. The two medieval choices are the folded-hood jacket
(`jacket-01`) and Split coat (`gambeson-02`). Find both under **Coats & vests**.
They still occupy the top slot in saves. **No coat or vest** removes
either one. **No shirt or tunic** leaves them in place. **Shirts & tunics**
and **Coats & vests** open their galleries directly. **Bottoms & shoes**
groups trousers, kilts, waist pieces and shoes. **Outfits** contains complete
and saved outfits. Existing custom lists stay intact.
If Split coat is missing, open Archive and choose **Keep in Everyday**.
Its first individual trial starts with black cloth (#101015). Trim and metal
keep their authored colors. An empty saved palette records a deliberate
return to Original. Existing equipped looks and Outfit 07 (Split-front coat)
keep their colors.

Archive holds the other 53 medieval pieces, all seven medieval sets,
harnesses, extra donor copies and earlier fitted basics. For each new
import, check the silhouette against the existing pieces and verify coverage
in motion before adding its ID to the default list in `rookArchive.ts`.
The collection records style preferences. Physical fit still needs separate
review, especially for seated coat hems and underarms.

Open a category and select Archive to try an item. **Keep in Everyday**
and **Move to Archive** affect only this device, profile and character
slot. Each card has its own preference. Keeping an outfit does not promote
all its components. The currently worn or previewed piece stays accessible
with an Archived label until removed or replaced. Equip and Discard still
control the look independently. The full catalog resolves old saves, dyes,
required supports and individual removal. Storage errors leave the catalog
usable and temporary changes last until the tab closes.

### Matching shirts and long coats

Pick a Dorian long coat (01, 03 or 05) and any Dorian shirt in either
order. The shirt style determines which original outfit supplies both the
coat and the cut shirt with cuffs. The three coats share the same geometry
and skin weights. Removing the coat brings back the full sleeves. Keep
the picked IDs and dye keys in saves, even when a different outfit supplies
the visible meshes. The portrait and garage use the same mapping.

| Shirt style | Shirt IDs | Matched outfit | Full sleeves |
| --- | --- | --- | --- |
| Open | 01, 07 | 01 | 07 |
| Collared, with optional tie | 03, 04, 06 | 03 | 06 |
| Turtleneck | 02, 05 | 05 | 02 |

For other individual torso choices, the last pick replaces the previous
piece. This includes the fitted base shirt, short coat, leather jacket,
medieval garments and harnesses. A missing matched outfit also falls back
to one piece. A tie needs a compatible shirt. Choosing a tie can preview
its matching shirt. Replacing a support releases dependent items such as
pouches on displaced belts. Review changes before Equip. Discard restores
the prior look.

Full outfits retain their matched coat and shirt or vest and tunic. Open the
individual garment and choose **Wear without shirt** or **Wear without
outerwear** to separate them. For Vests 04 and 05, `presetTop` identifies the
only shirt allowed with that vest. Both vest-only and paired saves are valid.
Older mixed saves have no selection order. The preview keeps outerwear ahead
of an unrelated shirt and either garment ahead of a harness. Viewing a save
leaves the stored choices and dye channels intact.

On an open native coat, the shirt region hides arm skin beneath the sleeves
using the arm joint weights. The chest and hands stay exposed. Body cuts
compare the two skins in the rest pose so an export with its ground lift
baked into the vertices can match one with the lift in its bind transforms.

Private previews on Rook used the original meshes with reduced textures.
All three shirt styles showed the expected cuffs and full sleeves after coat
removal. Trousers still crossed the hem during a stride and in the seated
steering pose. The source hem depends on dedicated coat bones. A trial
that moved the front panels with the legs reduced walking intersections
but increased seated intersections. Keep it out of the runtime.

For future imports, check both the full sleeve and the coat cut, then test
the hem independently of the torso. The local geometry check sampled idle,
walk, run, a seated pose, steering and both BRZ transitions. Crouching was
a synthetic stress test. Triangle contacts can include hidden seams. Review
the exact released meshes and textures through complete animations with
the vehicle visible before approving a refit.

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
