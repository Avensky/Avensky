# Fitted hairstyles on staging

Rook offers Natural and the 15 active male cuts. Vesper offers her 18 existing styles and all 15 active male cuts. Both pickers use the same availability rules. Missing private exports stay out of the picker.

| Source | Rook | Vesper |
| --- | --- | --- |
| Male collection | 01–06, 08, 10, 13–15, 17–20 | 01–06, 08, 10, 13–15, 17–20 |
| Female collection | Deferred until after alpha | All 18 existing styles |

Fourteen cuts have separate Rook and Vesper exports. Tied Locs uses the same private file and saved ID (`RCut_08`) on both actors. Its Vesper fit translates the bundle between head centers, refits the front roots and binds to Vesper's own skeleton. Only the reviewed mesh, joint slots and weight channels qualify. Keep 07, 09, 11, 12 and 16 out of both pickers pending their separate fit reviews.

Sleek Side-Part Bob, Face-Framing Low Buns, Braided Ponytail and Flipped Collarbone Bob are deferred on Rook. The catalog retains the private revisions and pair information. Opening an older Rook save displays Natural with the original dye and leaves the stored choice untouched. Switching from these styles on Vesper to Rook selects Natural. See the [two post-alpha fitting goals](CHARACTER_CREATION_PLAN.md#post-alpha-fitting-goals).

Vesper’s picker omits Natural, and new Vesper creation starts with Classic Braid. Existing Natural saves still render their original look; entering the picker does not silently replace them. Rook’s starter hair is unchanged. Loose Curl Mane, Curly High Ponytail and Side-Swept Curls are retired. Espresso cards 01–12 are retired. On load, legacy Long Waves uses Flora with its braid and bangs off. Other retired fits use the starter hair and retain their dye.

## Scalp contact on the shared collection

Short and tied sides follow the skull between the cheek and the groove behind the ear. The fit estimates the skull beneath the ear from two nearby skin samples. It guides the ends rearward and measures horizontal slices along the nape. Loose Shoulder Waves and Feathered Mullet keep their long sections outside the ear. Tied Locs keeps its hanging lengths and adds a dye-aware fade to the actor’s own skin material.

Swept Layers seats the upper cards closer to their backing and extends the existing under-strands above both ears. Broken Side Part, Split Fringe, Swept Back Ponytail and Messy Fringe extend their under-strands behind the ears. Swept Back Ponytail also has a small correction at the front hairline.

Geometry is cached per head, hair, style and material. The fit preserves UVs, skin weights and source geometry. It adds no draw call or per-frame geometry traversal. The shared cuts and Natural use the `shared-cut-dye-v1` portrait revision. All private file digests remain unchanged.

Run `cd frontend && node --test --test-concurrency=1 tests/settled-hair.test.mjs tests/tied-locs-fade.test.mjs tests/catalog-hair-image.test.mjs tests/wardrobe-preview.test.mjs tests/hub-characters.test.mjs`. For visual checks, inspect both sides and the crown of Swept Layers, turn Broken Side Part away from the camera and follow the nape. Check Tied Locs with a dark and light dye, compare both actors, and verify the scalp treatment disappears under a hood. Repeat in the creator, Wardrobe and equipped garage view on a physical phone.

## Dye and sample checks

On both actors, use Swept Layers to compare Original, Black, Soft black, Copper
and Ash. Check the hair itself above the part, the backing and the temples.
Change Roots and Tips independently, then change Base and verify those edits
survive. Original restores the chestnut atlas. Tied Locs also dyes its cropped
fade. Rook’s Natural cut uses Base alone. Inspect the same selections again
after equipping, leaving Wardrobe and reopening the character.

The shared cuts use their vertical texture coordinates for root and tip color.
Their shader reads lightness from the filtered color sample and keeps the
original alpha mask. The opaque backing samples one small texture patch and
follows the roots. Vesper’s original curve hairstyles keep their own shader.

## Bow and loose-length fit pass

This pass changes the runtime fit of four existing cuts without replacing their
private GLBs, catalog hashes, saved style IDs or dye choices:

- **Bow-Tied Ribbon Curls (`Jasmine_01`):** the separate head-weighted bow moves
  4 mm upward and 12 mm rearward, clearing the tied locks while staying seated
  against the hair. Its folds, knot, normals and weights are retained; the hair
  itself is unchanged.
- **Feathered Curtain Layers (`Elara_01`):** unsupported lower strand ends bend
  toward gravity. The rooted upper sections, part, fringe, scalp underlayer and
  already hanging locks stay authored, preserving the stepped feather layers.
- **Braided Ponytail (`Mia_01`):** the rear contact relief is reduced by up to
  5.7 mm so the long tail rests closer to its supporting body or garment. Contact
  weights follow that support during motion. The crown, tie, existing shortening
  and front braid fit are retained.
- **Ribbon-Tied Crown Braids (`Sophie_01`):** the front lengths receive local
  clearance against the visible bodice and corset. The correction follows the
  supporting garment, leaving the crown, ribbon and rear lengths authored.

Mia and Sophie refit from their original geometry when the existing actor's
bra visibility/style or corset waist/ease changes. Dye edits and animation do
not rerun the fitter; switching back restores the earlier shape without
compounding Mia's tail shortening.

Creation and Wardrobe use the same current-runtime portrait path for these four
cuts: Warm Chestnut, actual white Pack 7 Top 05 and the shared angled framing.
Cards request their images when visible and use the serial portrait queue. A fit
revision invalidates their old cached images even when the private asset release
has not changed. Other cuts keep their existing static cards. No new private
model or preview image is uploaded by this pass.

Local visual review inspected 49 final views: nine each for Jasmine, Elara and
Mia on Top 05; nine each for Sophie on the original bodice and Top 05; and four
Sophie views on Top 03. The nine-view groups include front, back, both sides,
opposing 35-degree head turns, +18/-15-degree head pitch and a 12-degree torso
lean. The existing rear intersections with the original gown's shoulder
ruffles remain outside this front-clearance correction.

The focused suites cover source and per-actor ownership, garment motion,
live support changes, retained heroes, Classic Braid, creation and Wardrobe
selection, plus same-release portrait invalidation and the visible-only serial
queue. Run from `frontend`:

```sh
node --test --test-concurrency=1 tests/wardrobe-preview.test.mjs tests/wardrobe.test.mjs tests/player-onboarding.test.mjs tests/settled-hair.test.mjs tests/mia-ponytail.test.mjs tests/crown-braid-fit.test.mjs tests/hair-fit-refresh.test.mjs tests/catalog-hair-image.test.mjs tests/character-portrait-cadence.test.mjs tests/village-braid.test.mjs tests/retained-hero-hair.test.mjs
```

Code checks and local renderer review are separate from publication and device
acceptance. Verify the actual staging deployment receipt before calling this
pass live, then review the bow from both sides, the loose ends in profile and
the braids against the selected outfit on a physical phone. Physical-device
appearance and frame timing remain open.

## Classic Braid

Classic Braid (`Village_Braid_01`) uses Vesper’s original bundled braid
(`HAIR_HAIR20`) with its matching bonnet. The user did not accept the exposed,
bonnet-free fit, and the repaired crown penetrated the bonnet in render review.
The original braid is therefore used beneath the bonnet; the crown and ear/nape
geometry repairs are retained only as historical rollback assets.

While Classic Braid is active, saved bonnet removals and alternative hat
selections are overridden in the displayed outfit. Bonnet removal and
replacement controls are unavailable, while the chin-bow toggle remains
independent. The saved headwear choices are retained and resume when the player
switches to another hairstyle. Existing `natural` and legacy `stock` saves
keep their existing behavior, although Natural is no longer offered in Vesper’s
picker. New Vesper creation uses Classic Braid.

The full integrated Hooded gown retains its existing tucked-hair treatment and
conceals the bonnet beneath the hood so the two head coverings do not overlap.
This covered-head behavior does not change the saved hairstyle or headwear choice.

The historical repaired GLB remains unchanged in the catalog/private revision:
SHA-256
`7a4fe831bde0c20de0e59390dd55f44b67baf64ab1730b575a2fed62b03ad6c1`,
1,519,728 bytes. This asset is not displayed for the bonnet-required style.
The saved style ID, shared dyes and original braid’s Top 03 nape bend are
retained. This runtime/UI change requires no new private asset upload.
Earlier geometry and motion checks do not establish acceptance of the exposed
fit; validation of the bonnet-required configuration is recorded separately.

The bonnet configuration was checked in the actual headless WebGL runtime in
16 views across Top 03 and Top 05: both profiles, back, top, opposing 35-degree
head turns and +18/-15-degree tilts. Those views use the production visibility
rules, with `Village_Braid_01` selected, `HAIR_HAIR20` visible and no fitted-hair
binding or repaired-GLB request. The bonnet covers the open scalp, and the added
crown no longer penetrates its side panels. Creation and Wardrobe reuse the
existing published 320-pixel original braid-and-bonnet profile card, with Warm
Chestnut and white Top 05. No new private-derived preview image is published.
The portrait cache recipe also changes for existing generated Classic images.
Physical-phone appearance and frame timing remain to be reviewed.

## Space Buns & Loose Waves

The seven strand materials share a color-contrast pass and a lighting pass. The fringe sweep keeps its roots seated. The added roots and wisps blend into the crown, while the two buns each follow their own lighting direction. The garage retains shoulder clearance and sway on the free lengths.

For review, use Vesper in Top 05. Compare the front and profile in the original color, then turn the head in a pale dye and inspect the fringe join, temples and silhouette. Check the moving ends and fine hairs on a physical phone.

## Braided Ponytail

The wardrobe exposes Braided Ponytail under the existing `Mia_01` save ID. Its
private staging asset adds a root-to-tip coordinate, variation per strand, and
a section index to the fitted strand mesh. The wardrobe uses these to give
the crown, fringe, sides, face braids, nape, bun, and loose ponytail independent
base, root, highlight, and tip colors. Original colors preserve the baked
material. Mia's Blender color ramps are available as reusable themes.

On this fit, crown volume adds up to 3.5 mm of lift and crown strand width
varies by up to 22% on supported sections. The roots and contact areas carry
zero shape displacement. The character renderer fits the rear lengths and both
front braids once against the selected body and visible torso garments. At the
nape, the body guides the fall past raised collars. The loose rear lengths
are 28% shorter below the tie. The two face braids keep their authored length
so their tips can reach below the neckline. The section below the jaw hangs
freely until it meets the chest or the worn top. The ends follow the upper
torso through head turns. Motion from the head adds a small
spring displacement, with reduced motion and a parked viewport supported.

For a fit review, check the back and both profiles in a stock dress and a
different top. Check the gap between each tip and the cloth in profile,
including when the source braid starts too far forward. Turn the head in
both directions and check the contact as it returns to neutral. Compare crown, tie and
the relative lengths of the separate locks with the original Blender groom.

Compatible fitted exports can supply `_AVENSKY_GROOM` as a vertex vector
`[rootToTip, variation, sectionIndex]`. See `hairGroom.ts` for the section order.
Optional `_AVENSKY_GROOM_LIFT` and `_AVENSKY_GROOM_WIDTH` vectors store the maximum
displacement in glTF rest space. Meshes without those channels retain the
shared palette behavior. The GLB travels through the authenticated staging
asset catalog.

Keep the fitted hair registry in `packages/wardrobe-catalog/fitted-hair.json`.
The build exposes installed styles by saved ID and GLB node name. Wardrobe,
roster, garage and portraits bind the selected character's saved style,
palette and groom through the same renderer. Fitted exports may contain
several skinned primitives beneath their named node.

## Fit review, 2026-11-28

We rebuilt a private test mesh from the original Mia Blender groom and
bound its approximately 90,000 vertices to the stock Vesper portrait rig.
We checked 3,311 lower front-braid vertices and 792 lower rear vertices
against the posed body and corset in each of three stances. The stances
were rest and opposing head turns of about 25° with a 5° spine bend.
All sampled points cleared the garment. A later side-view review found the
front braids still floated forward. Future checks must measure the distance
from each tip to the nearest visible fabric as well as checking for penetration.

For the corrected fit we compared matching profile views of the stock
Dockwear outfit and linen nightgown on the source-derived rig. At rest, the
closest surface of each braid tip sat 2.4–3.0 mm from the garment across both
outfits. On linen, median tip distances across the braid thickness fell from
20.6 and 17.8 mm to 8.4 and 7.6 mm. None of the 4,560 sampled lower front-braid
vertices crossed visible skin or cloth on either outfit at rest or on the two
opposing 25° head turns with a 4.25° torso bend. The unsupported length hung
from the jaw without bowing back into the throat.

The fitter samples the narrow front braids on a 3.5 mm grid and the rear
locks on an 8 mm grid once per fitted rig. Dye changes reuse that fit.
Animated frames update a spring and shader offset. The free span of each
front braid can sway sideways while the ends move with the fabric underneath.
Over twenty warm preparations per version on one QA host, the median went
from 37.8 to 40.2 ms and the 90th percentile from 58.2 to 55.0 ms. Checking
the exact private staging GLB and measuring frame timing on a physical phone
remain open.

For a high-collar review, inspect the short side locks, nape and short back
sections separately from the long ponytail. Apply a contrasting pigment and
switch back to Original. The fitted material must support atlas colors,
vertex colors and plain material colors. Check a head turn and let it settle.
The free tips should sway slightly while the tied roots and braid contact
points stay anchored. In the source-derived review, the Gothic-05 high collar,
Top 03 ruffle and stock outfit cleared the nape and short back sections. The
observed color and motion defects were reproduced in the material and sway
paths. The review did not identify a lock that needed further trimming.

## Staging release

The staging workflow packages the verified asset manifest with the frontend and
records its release ID in the bundle. Keep the Blender source and fitted GLBs
in the private asset pipeline. A change to thumbnail framing or runtime fitting
can reuse the released models. For a replacement GLB, follow the asset release
and staging procedures. [Private assets](CLOUD_ASSETS.md) · [Staging deployment](STAGING_AUTODEPLOY.md)

## Mia's rear tip and portrait

The original Mia Blender file assigns the same hair shader to all nine rear ponytail sections. Its active Mocha Black Tea length ramp brightens toward its end. The runtime fit shortened the rear lengths and clamped their depth at 28 mm, allowing several outer locks to lie on one plane. Their lighting normals still described the earlier shape. The revised fit keeps a small separation between the outer locks and rotates their authored normals and tangents with the fitted surface. It preserves the color channels and the original shortening. Compare the marked region just below shoulder height with bare shoulders and on a collarless shirt in the staging garage.

Braided Ponytail uses a front three-quarter catalog portrait wearing white Pack 7 Top 05. Both hairstyle menus share the cached image generated by the current runtime fitter. Earlier comparisons used a rebuilt model from the supplied original; the bow and loose-length pass uses the exact existing private export. Physical-device appearance still needs review.

## Flora and Jasmine

Flora replaces Long Waves in the hairstyle grid. Existing Long Waves saves load Flora with the fringe and crown braid switched off and keep their dye. Bangs and Crown braid can be changed independently in creation and Wardrobe. The sections under Hair color use the groom’s authored strand groups. In Wardrobe, **Twirl a lock** reaches for a side wave with the right hand. The same gesture is in the Elegant emotes. Inspect the approach, release and return to rest with a bare shoulder and with a collar.

Bow-Tied Ribbon Curls is the Jasmine fit. Its separate bow follows the head; the current runtime placement is described in the [bow and loose-length pass](#bow-and-loose-length-fit-pass). The phone fit aligns 1,231 measured strand roots to the target scalp. The angled catalog image, side and rear checks use the phone GLB on Vesper. Review motion, garment clearance and frame time on a physical phone before approving either groom.

Flora retains its baked WebP cards, including four combinations of its fringe and braid. Jasmine uses the shared cached portrait of its current runtime fit. If a shared model request fails, choose **Preview from Files** on the hairstyle card and open that style’s private fitted export. The browser verifies the release digest before loading the model. The cache belongs to that device and origin. Global availability requires a verified upload through the [staging asset publisher](../scripts/assets/README.md#publish-from-the-connected-staging-server).

The remaining thirteen Pomiya styles have individual fits, three detail levels and live-rig catalog photos. See the [style names and recipes](../scripts/hair/README.md#fitting-the-remaining-pomiya-collection) and [private pack publishing instructions](../scripts/assets/README.md#wardrobe-pack-for-phone-and-staging). Vesper wears Top 05 in both hairstyle menus. Physical-device fit and frame time remain open.

On Braided High Ponytail (Iris), inspect the tied bundle over Vesper’s left shoulder. The previous depth projection switched sides inside the upper torso and bunched the lock across the clavicle. The revised phone fit preserves the route from the high tie to the chest through a continuous offset. Against the neutral bare-body mesh, all 21,386 checked ponytail vertices in the shoulder and upper-torso band cleared the skin, with 1.7 mm minimum normal separation. The studio capture also exercised opposing 25° head turns with Top 05. Other collars and physical-phone performance remain to be checked.
