# Rook — Dorian playable base and starter wardrobe

Rook uses the Dorian playable body (`jules-okafor`). New male characters start
in **Shirt and tie** (`dorian-original-06`), the artist’s original
collared shirt, tie, jeans and shoes with their matching cut body. The
harness is available separately under Accessories.
Everyday keeps the authored colors. Other creator personalities retain their
shirt and tie palettes. The older purchased fitted shirt remains in the saved
Night run and Race crew outfits and in the base actor used during loading.
This visual revision does not create a character slot, restart a career, grant
another starter vehicle, or change Uri's separate NPC identity.

## Animation rig names

Use **Dorian** for the playable 209-joint model, **Rook** for the older
village fallback, and **Vesper** for the female rig in motion captures.
The two male models represent the same saved career ID, `jules-okafor`.
Uri is a separate NPC. Read `model.root.userData.animationRigName` on the
prepared actor to identify which skeleton actually loaded.

Run these commands from `frontend/` with the private Dorian export installed
at the path below. The browser audit needs Playwright and Chromium. It
defaults to Dorian and verifies the private asset digest before capture.
Use `--rig Rook`, `--rig Vesper` or `--rig all` to explicitly select other rigs.
Keep captured images and private GLBs outside version control.

```sh
AVENSKY_REQUIRE_DORIAN=1 node --test --test-concurrency=1 tests/hub-detailed-joints.test.mjs tests/hub-gait.test.mjs
node scripts/audit-hub-locomotion.mjs --rig Dorian --capture traversal --screenshots /tmp/dorian-motion
```

The browser audit samples animation clips. The tests also run the final
contact solve with interpolated feet and check the posed trousers. Without
the private export, public runs mark the Dorian checks as skipped. Setting
`AVENSKY_REQUIRE_DORIAN=1` makes a missing export a test failure.

## Activation and fallback

The preferred logical path is
`/models/characters/male/rook/rook-dorian.v1.glb`. The game and portrait use
the same download. `rookActorUrls()` in
[`character-model-paths.mts`](../../frontend/scripts/character-model-paths.mts)
selects it only when the current asset source contains that URL. Staging
builds use the sealed release manifest; local previews use installed files.

The activation catalog is
[`staging-rook-character.json`](../../frontend/scripts/staging-rook-character.json),
registered in
[`staging-private-asset-catalogs.json`](../../frontend/scripts/staging-private-asset-catalogs.json).
**Storage verification passed.** [GitHub run 47073560801](https://github.com/Avensky/Avensky/actions/runs/47073560801)
at commit `eb4446722ac949f60399a6591ad6becfea0e32dd` fully verified the
owner-uploaded source and created and verified both private destinations.
Its separate read-only session also verified the canonical digest: all
18,382,468 bytes match the SHA-256 below. This activation uses those same bytes.
The original nested upload is preserved; the readable copy is
`staging/objects/characters/rook/rook-dorian--7d861d0898b6.glb`.

Verify future replacements before publishing their catalog changes and record
the successful readback run. Staging publication and signed-in appearance are
separate checks; a local preview or catalog edit does not establish either.

When the replacement is activated, the stock Rook remains its loading/error
fallback. The prepared Dorian branch requires `avenskyRig: rook-dorian-v1`
metadata and a compatible complete actor. A failed candidate must not replace
an already visible actor with an empty scene. The Vesper selection and its
existing portrait fallback are independent.

## Source and body coverage

The private master uses the original 209-joint Dorian reference rig, its
authored face and hair, the untouched `SKM_SPYMAN_BODY(1).fbx` body, and the
previously fitted shirt, trousers, belt and original shoes. The Uri runtime
export has body surfaces removed under its fixed outfit and is not a suitable
source for a complete playable body.

The Rook master retains the full original body. Its runtime copy partitions
all 9,995 original body polygons into disjoint groups: always visible, covered
by shirt, covered by trousers, and covered by shoes. Hiding a covered group
does not delete that geometry or discard it from the source. Preserve the
source normals across the partition boundaries.

The approved private export has these measured properties:

| Property | Value |
| --- | --- |
| Runtime filename | `rook-dorian.v1.glb` |
| Bytes | 18,382,468 |
| SHA-256 | `7d861d0898b603142fcb61c706d65895e1226aaff623f2e1bf9c658b414241ed` |
| Meshes / triangles | 16 / 104,004 |
| Skin / joints | 1 / 209 |
| Facial targets | 84 target entries across 6 meshes, 46 unique names |
| Embedded animations | 0; player runtime owns poses |
| Body coverage polygons | 4,089 visible; 2,512 shirt; 1,666 trousers; 1,728 shoes |

The source-safe reproducible exporter and input digests are in
[`scripts/characters/rook`](../../scripts/characters/rook/README.md).
The private build report confirms unchanged original full-body topology,
UVs and authoring weights, unchanged bind matrices, exhaustive disjoint
coverage, and preserved corner normals. Runtime weights use at most four
normalized influences. The optimizer reduces the source export by 76.2%
through image resizing while retaining geometry, skinning, morph data,
material bindings and protected face/hair images. These export checks do not
replace the player-pose validation below.

The base actor’s purchased shirt, trousers and belt were fitted together. The
original fit review used the belt to cover the shirt hem. Custom loadouts can
remove that belt. The exposed hem still needs visual review. The original
Dorian assemblies also have complete Rook wardrobe derivatives, including
both coat lengths. Their source provenance, delivery receipts and validation
limits are recorded in [Dorian original looks](DORIAN_ORIGINAL_LOOKS.md#rook-wardrobe-derivatives).

## Appearance and animation contract

The Dorian adapter uses explicit material and garment metadata instead of
assuming the stock Rook mesh layout. Per-actor materials, face influences,
bones and animation state retain their existing owners; cached source
geometry and textures remain immutable. See
[character rendering](../CHARACTER_RENDERING.md).

Existing saved appearance values remain stored. The legacy fitted outfit uses the
existing outfit/color choices, with controls for the actual shirt, trousers,
belt and shoes. Unsupported controls must not modify an unrelated surface or
silently discard a saved choice. The additional original outfits use their own
matching cut body, jeans and shoes. They replace the starter clothing as complete
outfits while retaining the player's head, hairstyle, face settings and props.
They do not make arbitrary male/female garment combinations compatible.

The creator and Wardrobe share skin, eyebrow, makeup, eye-type and eye-color
choices. Eye type selects the original eye map or an authored texture; eye color
colors that type's iris while retaining its texture detail. Original color
restores the selected type's authored pixels. Legacy texture-only eye saves
remain readable without rewriting them just by opening the editor. Rook's two
additional contour Looks preserve the source expression targets and are only
selectable when the accepted actor is the Dorian body. If the older fallback
loads, keep a saved contour choice and explain why it is unavailable.

The export contains no Uri idle/talk/key-toss clips. Rook uses the existing
player motion, vehicle boarding and driving systems against the actual new
rig. Matching bone names alone is insufficient: validate the generated player
poses and clothing coverage before activation. A second player must have a
separate mutable skeleton and independent appearance.

## Validation of the final export

The private evidence package pins every report to the SHA-256 above. The
production character preparation, appearance, locomotion, boarding and driving
functions were exercised against this exact GLB:

- 36 generated poses cover idle, walking, running, boarding, seated driving,
  steering and exit. Boarding completed and exiting restored the standing hip
  pose. The named steering pivot moved the wheel and both hands.
- Two prepared instances share the 16 immutable geometries while retaining
  independent skeletons, materials and facial influences.
- Eleven WebGL views cover the front, back, three-quarter view, authored face,
  blue eyes, glasses, blink, smile, garment/hair dyes, walking and running.
  All returned WebGL error zero with no browser console errors or warnings.
  The starter view renders 92,490 visible triangles in 15 draw calls; the full
  export also retains the hidden body coverage meshes.
- The neck coverage refinement restores 69 original body polygons at the open
  shirt collar. No replacement neck geometry was created.

These are local production-code fixtures, not a signed-in staging session or
a physical-device performance result. The cockpit fixture uses the measured
station and production IK, without the complete vehicle geometry or collision
system. Separate local instances establish mutable resource isolation, not a
two-player network test. The approximately 197 MiB RGBA8-plus-mip image budget
is a decoded-size estimate, not measured GPU memory. Complete the remote
readback, signed-in staging review and target-device performance check after
the private asset is installed.

## Per-piece saved outfits

An older save with only an outfit ID continues to select its complete outfit.
Editing individual gear records a complete `rookWardrobe.slots` selection.
An omitted slot is empty, including after closing the wardrobe, changing
characters, rejoining a hub or restoring a named outfit. Equipping another
complete preset returns the character to that preset.

Each slot accepts its own item IDs from the [Rook layer catalog](../../packages/wardrobe-catalog/rook-layer-pieces.json).
The same catalog defines required accompanying pieces and the RGB dye channels
for each item. Dyes may remain on an unequipped item so putting it back on
restores its colors. The public hub descriptor includes the equipped wardrobe.
The inexpensive seated driver uses the dominant material color of the selected
upper and lower garments. The full-body preview uses the individual materials.

## Private upload and promotion

User approval for private storage and GitHub publication is already recorded.
GitHub Actions has storage access through the existing staging publisher role.
First use [Verify private staging Rook](../../scripts/assets/README.md#verify-the-rook-object-from-github)
to check the exact cataloged digest with a full GET and hash, without needing
SSH or a local copy on the runner. A successful receipt establishes that the
bytes are already available. A missing result fails verification; an access
error leaves availability unknown.

If delivery is still needed, a GitHub-side sender needs a supported private
source transfer for the exact export. The verifier does not supply that
transfer or upload new bytes. The established operator connection and writer
identity remain an alternative described in the
[private publishing instructions](../../scripts/assets/README.md).
On an available operator server, with the exact export in a private directory:

```sh
python3 scripts/assets/staging_upload.py \
  --source /private/rook-exports \
  --manifest frontend/scripts/staging-rook-character.json \
  --server-identity --upload --verify-remote
```

This command validates the GLB and publishes its immutable
`staging/objects/<sha256>` key. It does not create a second named browsing copy.
Run the GitHub verifier for a complete readback even when the uploader accepted
S3's full-object checksum metadata. Record the catalog commit, actual byte
count and complete remote SHA-256 verification. A GitHub deployment receipt or
an authorization ticket is not an object readback receipt.

Successful full readback is a prerequisite to publishing the registered Rook
catalog above. The verifier follows the same active catalog, so subsequent
checks read the exact release selected by staging. Keep the successful run and
catalog source commit with the focused activation change. Verify the staging
request's returned bytes and the displayed Rook separately. Keep model bytes,
source textures, Blender masters and private transfer credentials outside
public Git and frontend bundles. Do not promote this asset to production.

### Manual upload inside the archive folder

The owner supplied the exact uploaded key inside
`staging/objects/Avensky_Rook_Storage_Upload_v1/objects/`. Use the
[Rook storage organizer](../../scripts/assets/README.md#organize-the-rook-manual-folder-upload)
to verify that source and conditionally create both the canonical digest and
`staging/objects/characters/rook/rook-dorian--7d861d0898b6.glb` browsing copy.
It preserves the nested upload and existing objects. Its second, read-only
session runs the canonical full-GET verifier before this release can be
activated. Organization and activation remain separately verified steps.
