# Avensky: hair realism material batch

This is the **source-safe authoring pipeline**, not an in-game hairstyle install. It upgrades the material treatment of the **12 previously fitted Vesper hairstyles** while leaving the accepted meshes, rig, shape keys, authored source UVs and weights unchanged.

## Current result and validation

- 12 hairstyles mapped individually to strand donors from the user-supplied Curly Hair Set.
- Four planned colorways each: Espresso, Dark Auburn, Ash Brown, Caramel Balayage.
- Existing straight hair silhouettes are not changed. Natural waves use straight/wavy donor strips; only the naturally curled Hair_11 uses the Curls donor atlas.
- The **private** material-generation run produced 48 256×1024 RGBA/alpha color maps plus 12 normal and 12 AO/roughness/metallic maps.
- Material-map QA passed for all 12. Four source-safe Python unit tests passed.
- Blender 5.2.1 exported all twelve fitted Espresso GLBs with their embedded strand textures. The Avensky renderer bound each export to both the fitted reference and the shipped Vesper portrait. The head-turn and hair-color checks passed on all twelve styles. The [private staging installation](../../docs/CLOUD_ASSETS.md#fitted-vesper-hairstyles) enables the models in Vesper’s Body editor. In-game lighting and physical-mobile review remain open.

## Requirements

- Blender 5.2+ for mesh/GLB authoring.
- Python 3 with Pillow and NumPy for private material generation; these are not game runtime dependencies.
- The previously authored fitted 12-style Blender scene and the user-owned **CURLY HAIR SET.zip** source material.
- Never commit these commercial input files or the generated maps/GLBs to the **public** repository until redistribution permission is verified.

## Generate texture maps privately

```sh
python -m pip install pillow numpy
python scripts/hair/prepare_hair_materials.py \
  --curly-zip "/private/CURLY HAIR SET.zip" \
  --output "/private/Avensky_Hair_Realism_Batch_v1/materials"
```

To process only selected styles, use `--style-id Hair_12` (repeatable). Valid IDs are `Hair_01` through `Hair_12`. The authoring data lives in [hair_realism_catalog.json](hair_realism_catalog.json); it is **not** a production runtime manifest.

## Apply to fitted Vesper scene and export

```sh
blender -b "/private/AvenLab_Fitted_Hair_Pack.blend" \
  --python scripts/hair/blender_apply_batch.py -- \
  --materials "/private/Avensky_Hair_Realism_Batch_v1/materials" \
  --catalog scripts/hair/hair_realism_catalog.json \
  --output-blend "/private/Hair_Realism_12_Fitted.blend" \
  --glb-dir "/private/exports" \
  --preset espresso
```

Expected outputs **after successful Blender execution**: one revised fitted editable `.blend` and 12 standalone skinned hairstyle `.glb` assets, with a JSON receipt. The script checks the original triangle counts, verifies old UV and geometry hashes before and after, adds `HairRealismUV`, binds a PBR material with cutout opacity, tangent normal and roughness texture, and explicitly enforces glTF `MASK` alpha mode on exports.

The source scene and any commercially derived outputs stay in private storage.

## Checks

```sh
python -m unittest discover scripts/hair -p 'test_*.py' -v
python scripts/hair/validate_hair_batch.py \
  --catalog scripts/hair/hair_realism_catalog.json \
  --materials "/private/Avensky_Hair_Realism_Batch_v1/materials"
```

The unit tests need Pillow/NumPy but no installed Blender. The material validator requires locally generated images. Passing them does **not** prove runtime color accuracy or phone performance.

## In-game acceptance sequence

1. Export and reopen the 12 fitted styles; verify the 88-joint Vesper rig, weights, morphs, UV2 and hair-card alpha.
2. Visually compare `Hair_12`, `Hair_07` and `Hair_11` against their accepted shapes in garage, daylight and shade. Pay particular attention to thick ribbons, card direction and darker roots.
3. Wire color presets to Avensky's Identity/Appearance catalog without breaking existing `natural` and `cropped` save IDs. Keep any new selections hidden until an installed asset is available.
4. Check hoods/collars, driving head turns, transparency sort and physical phone GPU cost.
5. Update `docs/assets/` readiness when the documentation PR is merged, and retain **provisional** approval until the in-game review.

### Repository boundary

Do not copy automotive research, CAN-bus tooling, soft-body solvers or experimental datasets from AvenLab into Avensky. Do not publish paid assets merely because their authoring settings were updated.

## Native curve fitting on Vesper

Crown Braid & Cascading Waves is the first private pilot for the Flora recipe. Run the following in Blender 4.5 LTS with the original Face4 FBX, its Face BaseColor and the actual neutral Vesper portrait GLB. The receipt and artist's web-app permission belong with the private source. The original Blender file stays editable. The fitter checks the source hash and writes derived models into a separate output directory.

```sh
blender --background --factory-startup --disable-autoexec --python scripts/hair/curves/fit.py -- \
  --source "$private/Flora.blend" --face "$private/SK_Village_Lady_Face4.fbx" \
  --base-color "$private/T_Villager_Lady_Face_BaseColor.tga" --rig "$private/Vesper.glb" \
  --body "$private/vesper-body.glb" --top "$private/pack7-top-05.glb" \
  --recipe scripts/hair/curves/flora.json --out "$private/flora-fitted"
```

The fitter evaluates all ten Geometry Nodes sections. It takes the first spline point as the root and preserves its offset from the donor scalp. A uniform transform aligns the donor with Face4. Local corrections have an 8 mm limit and taper out over 45 mm. Loose waves settle against the neutral outfit. A fixed sample per section becomes tapered three-sided strands with the source shader color, a root-to-tip coordinate and head-to-upper-spine weights. The export contains one hair primitive. The original head, donor scalp, clothing and textures stay in the authoring scene.

The fifteen native curve recipes use the shared Vesper shoulder and hairline profile. They require the full `BODY_WARDROBE` donor and the real Pack 7 Top 05 as collision inputs. Supply Blender-readable GLBs. For Meshopt-compressed collision donors, decode the buffers before importing into Blender. The lower locks follow continuous contact around the shoulder and keep their original front/back sweep. Each style includes a tinted Face4 underlayer beneath their individual strands. Flora’s braid and bangs keep separate groom IDs, so the base coverage remains visible with either piece hidden.

Compress the fitted phone GLB with the frontend dependencies installed, then record the compressed file’s byte size and SHA-256 in the shared catalog. The meshopt encoding preserves the original attribute values. Run the shared card capture on that final file. For Flora, also render with `--no-bangs`, `--no-braid`, and both flags together. Use `--view profile --size 640` for side-by-side shoulder review. Verify both head turns and review performance on a physical phone.

```sh
node frontend/scripts/compress-fitted-hair.mjs "$private/flora-fitted/Flora_01-phone.glb" "$private/exports/crown-braid-cascading-waves.glb"
```

Compare the previously released mesh and proposed export with the same decoded body. The drape check counts mesh edges longer than 65 mm that rise or fall less than 18% of their length in the shoulder/chest band. It also measures signed skin distance at rest and at each 25-degree head turn. Inspect the profile render alongside these numbers. Deliberately flipped ends and loops may contain short horizontal segments.

```sh
blender --background --factory-startup --python scripts/hair/curves/check_drape.py -- \
  --body "$private/vesper-body.glb" --hair "$private/flora-fitted/Flora_01-phone.glb" --recipe scripts/hair/curves/flora.json
```

For Flora, choose the chest or back from the authored lower curl once per lock. Project the lock in depth against the body and Top 05 while preserving its vertical path. The side-profile check counts strands spanning 35 mm front to back within 13 mm of vertical travel in the shoulder band, including runs made of multiple short edges. Compare the phone export in profile with a bright dye and antialiasing disabled, as in the live garage. Its loose fibers use blended lock normals and a wider phone radius. The crown braid retains more strand-level relief.

### Bow-Tied Ribbon Curls

Use the native Blender version recorded in `curves/jasmine.json` (5.2) and the same private rig and Face4 inputs as Flora. The recipe samples 14 evaluated curve sections. It uses the source's blonde EEVEE color and exports the pink bow as a separate head-weighted mesh inside the named cut. Each LOD checks its exported accessory color against the source material’s surface node. The phone export is selected in the release catalog. The remaining LODs are comparison candidates. Keep both the source archive and fitted binaries in private storage. When preparing a delivery, include the phone export under its immutable object name for phone-based publication and keep the alternate LODs separate.

### Fitting the remaining Pomiya collection

Each named recipe in `curves/` pins one Blender source digest. A second copy of Mia matched the existing source byte for byte. Reuse that cut and its saved ID. For a new source, inspect the visible curve sections, their attachment surfaces, accessory meshes, active shader output and the scalp crown in world coordinates. Compare the author's reference image before naming the cut.

| Collection | Private source and game name |
| --- | --- |
| Summer Sweetheart | Amber — High Ponytail with Full Fringe · Hazel — Center-Part Twin Plaits · Ruby — Braided Topknot with Bangs · Yuki — Flipped Collarbone Bob |
| Urban Mystique | Bridget — Sleek Side-Part Bob · Camille — Face-Framing Low Buns · Elara — Feathered Curtain Layers · Isabelle — Waist-Length Center-Part Waves · Scarlett — Side-Swept Long Waves |
| Fairy Tale | Luna — Curtain-Fringe Low Ponytail · Pixie — Bow Bun with Wispy Bangs · Sophie — Ribbon-Tied Crown Braids |
| Floral | Iris — Braided High Ponytail |

Run the Flora command above with the matching source, recipe and private output directory. The default is Blender 4.5. Use Blender 5.2 for Jasmine. For the Summer grooms the exporter follows the selected EEVEE group output and samples the authored color ramp along the strand and across strand variation. Ruby’s unattached topknot and Iris’s tie keep their authored positions. Iris uses the original Braidify node group with its strand amount and resolution set before evaluation. Its long front section follows a continuous shoulder offset that fades back into the free ends. The small accessories on Amber and Sophie use the source fabric's base swatch and ribbon pigment respectively. These staged materials simplify the source fabric seams and view-dependent sheen.

Each successful run writes hero, phone and distant GLBs and a fit report. Inspect root distance after fitting, strand counts and the full silhouette, and bind the named phone export to Vesper. Confirm the head turns in both directions and check loose ends against collars. Review phone frame time before promoting a candidate. Register the **phone** SHA-256, size, mesh name and URL in `packages/wardrobe-catalog/fitted-hair.json`. Keep the comparison LODs and reports with the private sources.

All hairstyle comparison cards use the Warm Chestnut palette from the shared portrait renderer. Apply it only to the card, keep the player’s optional styling switches, and clear per-piece dye overrides for the photograph. Vesper’s shared hairstyle cards use the actual Pack 7 **Top 05**, in neutral white, on the fitted body. Use `prepareHairPortrait` with the fitted garment, `frameHairThumbnail` for the angled camera and `renderPortraitImage` at 320 px. Check the garment and named hair are bound before capturing. Character creation and Wardrobe share the same images. Jasmine, Elara, Mia and Sophie generate their cards lazily through the serial runtime portrait queue so current fitting corrections appear; the other cuts retain their static WebPs. Rook’s stock cut uses his own rig and outfit. The five Pack 7 top cards show the individual garments. [Build, publish and verify the private wardrobe pack](../assets/README.md#wardrobe-pack-for-phone-and-staging)

For a repeatable catalog capture, start the frontend from a pointer checkout with `cd frontend && npm exec -- vite --mode staging --host 127.0.0.1`. Install Python Playwright and its Chromium browser in the private authoring environment. The capture command below sends only the named local inputs to the local browser. Supply a full fitted actor or add `--body /private/vesper-body.glb`. Repeat with `--yaw -25` and `--yaw 25` into private review files before selecting the neutral angled card.

```sh
python scripts/hair/curves/capture.py --actor /private/vesper-full.glb --top /private/pack7-top-05.glb \
  --hair /private/amber/Amber_01-phone.glb --recipe scripts/hair/curves/amber.json \
  --output /private/amber/hairstyle-amber.webp
```

## Runtime bow and loose-length corrections

The current four-style pass reuses the released private exports and their
catalog hashes. `settledHair.ts` seats Jasmine's separate bow 4 mm up and 12 mm
back, and bends Elara's unsupported terminal fibers downward without changing
its crown, fringe or scalp underlayer. Mia's existing runtime fit reduces rear
contact relief by up to 5.7 mm and uses the supporting surface's skin weights.
Sophie's front lengths clear the selected bodice and corset while its crown,
ribbon and rear lengths remain authored.

Keep these runtime corrections distinct from the Blender recipes. A new export
must be checked against the fitter before updating its catalog entry so a baked
correction is not applied again. Jasmine and Elara guard the known source
geometry; unsupported revisions retain their authored geometry for review.
Invalidate the affected `catalogHairImage.ts` fit revision when changing a
runtime fit. Current cards use the shared renderer and private asset requests;
this pass uploads no new GLB or derived preview image. Local geometry and motion
checks do not establish physical-phone appearance, frame time or deployment.

## Classic Braid bonnet requirement and historical repair

**Classic Braid** (`Village_Braid_01`) now uses Vesper’s original bundled
`HAIR_HAIR20` braid with its matching bonnet. The exposed, bonnet-free geometry
repair was not accepted, and its crown strands penetrated the bonnet. The
repaired GLB and digest remain in the catalog/private revision only for historical
rollback; the runtime does not show that mesh with the bonnet. The saved style
ID and shared dyes remain unchanged, with no new private upload. Natural is
removed from Vesper's picker, and new Vesper creation selects Classic Braid.
Existing `natural` saves retain their stock behavior, and Rook's starter hair
is unchanged.

While Classic Braid is selected, the runtime overrides saved bonnet removals
and alternative hat choices without discarding them. Bonnet removal/replacement
controls are unavailable; the chin bow remains independently toggleable.
Switching styles resumes the saved headwear choice. The full integrated Hooded
gown retains its existing tucked-hair behavior and conceals the bonnet under
the hood.

`village_braid.py` remains the historical authoring recipe for the retained
geometry. It starts from the pinned private Vesper actor containing Hair20,
Face4 and their original materials, reproduces the crown repair, then adds ten
local ear/nape tresses. Both stages use the actual Face4 scalp and original hair
atlas. Reproduction requires Python 3, NumPy and SciPy; none is a runtime
dependency, and running the recipe does not approve a bonnet-free fit.

```sh
python3 scripts/hair/village_braid.py \
  --source /private/vesper-source-actor.glb \
  --output /private/classic-braid/village-braid.glb
python3 -m unittest discover -s scripts/hair -p 'test_village_braid.py' -v
```

The input and output digests are pinned in the recipe. The resulting GLB is
1,519,728 bytes, with one hair primitive, 9,141 triangles and the original
88-joint bind. The ear/nape pass appends 330 vertices and 400 triangles while
preserving all 16,729 vertices and 8,741 triangles of the published crown repair,
including every vertex attribute. It adds no material or texture.

Keep the input, derived GLB and receipt outside this public checkout. The fitter
rejects a different source, a changed result, public-repository output paths and
overwriting different output bytes. A receipt records the exact changed original
indices and geometry checks. Those records describe the historical geometry
experiment, not acceptance of an exposed hairstyle. The
[staging review](../../docs/STAGING_HAIR_PREVIEW.md#classic-braid) records the
current bonnet requirement and its validation separately.

### Historical geometry checks

The crown stage adds 1,287 vertices and 1,584 triangles, and its feathered
correction settles 339 original vertices at the rear bonnet cut with a maximum
displacement of 10.667 mm. The visible front, face locks and long braid remain
exact. Original UVs, topology, skin weights and the three atlas images are
preserved. Two tiny crown cards are protected to avoid folding their tips.

The local ear/nape stage uses the authored back-scalp islands rather than the
exposed ear surface. Roots interpolate the scalp's normals and skin weights;
the tapered ends follow a monotonic path into actual braid-root triangles.
Each tip shares one attachment weight across its width, preventing small tip
triangles from shearing during head motion. The first root row is buried
slightly and uses feathered atlas pixels to soften the leading edge.

Rebuilding the private source reproduced the pinned output digest. The
independent audit verified exact preservation of the published crown repair,
skeleton and textures, plus zero new degenerate or reversed triangles at rest,
opposing 35-degree head turns, and +18/-15-degree head tilts. A small scalloped
strand edge and some exposed lower-hairline samples remained behind the ears.
These structural and motion checks passed, but did not establish an accepted
appearance; the bonnet-free fit was subsequently rejected.
