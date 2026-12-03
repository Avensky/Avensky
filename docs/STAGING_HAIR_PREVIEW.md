# Fitted hairstyles on staging

The staging wardrobe has 21 fitted cuts. The 15 native Pomiya styles, Braided Ponytail, Space Buns & Loose Waves and Classic Braid make up the intended alpha lineup. Loose Curl Mane, Curly High Ponytail and Side-Swept Curls are available for a final fit review. The starter rigs also provide their default hair. Espresso cards 01–12 are retired. On load, legacy Long Waves uses Flora with its braid and bangs off. Other retired fits use the starter hair and retain their dye.

## Classic Braid

Classic Braid (`Village_Braid_01`) restores the crown and rear of Vesper’s original
Village Lady hairstyle for use without its bonnet. The source Hair20 mesh is
open where the bonnet covered it; neither the source FBX nor the shipped model
contains a hidden complete cut. The fitted version adds matching strands over
the actual Face4 scalp and joins them into the original braid. Its original
front hairline, face locks, braid and matching texture atlas are retained.

The new selection binds to the existing 88-joint actor and uses the shared hair
palette. Top 03 applies the same bounded nape bend used by the bundled braid.
The `natural` choice and legacy `stock` saves keep Long braid and bonnet.
Creation and Wardrobe share the Classic Braid portrait in Warm Chestnut with
white Top 05. Headless WebGL inspection covers the front, sides, back, crown,
opposing 25-degree head turns, head tilt, Top 03 and Top 05, and original,
dark and pale dyes. Physical-phone appearance and frame timing remain open.

## Curly fit review

The current private exports contain the original ringlets followed by a dense layer of scalp cards. The renderer recognizes the three verified layouts and draws the original ringlets with their existing skin weights and strand atlas. Each cut has its own hairline on Vesper’s animated head. The base and root dyes fill between the curls, with a fine feather that ends inside the traced temples, forehead and nape.

| Fit | Ringlet triangles | Previous scalp triangles removed | Shape to inspect |
| --- | ---: | ---: | --- |
| Loose Curl Mane | 48,466 | 31,036 | Open forehead and shoulder-length curls on both sides |
| Curly High Ponytail | 30,776 | 148,960 | Brushed-back front, exposed ears and full tail behind the tie |
| Side-Swept Curls | 21,080 | 163,880 | Swept forelock above a close-cut asymmetric side |

The local Loose Curl Mane uses Vesper’s marked forehead edge as a reference. Across the forehead, the roots follow a nearly level line with a 4 mm dip at the centre. They blend back into the traced edge at the temples. Overlapping strands from the original atlas follow the Face4 mesh and move with the head joint. The face shader fades in higher on the scalp, behind the strands. This adjustment preserves the crown height and the spread of the loose curls. This fit still needs review in the wardrobe.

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

Braided Ponytail uses a front three-quarter catalog portrait wearing white Pack 7 Top 05. Both hairstyle menus use that photo. A rebuilt model from the supplied original was rendered against Vesper with both versions of the fitter. The exact private staging GLB and physical-device appearance still need comparison.

## Flora and Jasmine

Flora replaces Long Waves in the hairstyle grid. Existing Long Waves saves load Flora with the fringe and crown braid switched off and keep their dye. Bangs and Crown braid can be changed independently in creation and Wardrobe. The sections under Hair color use the groom’s authored strand groups. In Wardrobe, **Twirl a lock** reaches for a side wave with the right hand. The same gesture is in the Elegant emotes. Inspect the approach, release and return to rest with a bare shoulder and with a collar.

Bow-Tied Ribbon Curls is the Jasmine fit. Its separate bow follows the head. The phone fit aligns 1,231 measured strand roots to the target scalp. The angled catalog image, side and rear checks used the phone GLB on Vesper. Review motion, garment clearance and frame time on a physical phone before approving either groom.

Flora and Jasmine have baked WebP cards, including four combinations of Flora’s fringe and braid. If a shared model request fails, choose **Preview from Files** on the hairstyle card and open that style’s private fitted export. The browser verifies the release digest before loading the model. The cache belongs to that device and origin. Global availability requires a verified upload through the [staging asset publisher](../scripts/assets/README.md#publish-from-the-connected-staging-server).

The remaining thirteen Pomiya styles have individual fits, three detail levels and live-rig catalog photos. See the [style names and recipes](../scripts/hair/README.md#fitting-the-remaining-pomiya-collection) and [private pack publishing instructions](../scripts/assets/README.md#wardrobe-pack-for-phone-and-staging). Vesper wears Top 05 in both hairstyle menus. Physical-device fit and frame time remain open.

On Braided High Ponytail (Iris), inspect the tied bundle over Vesper’s left shoulder. The previous depth projection switched sides inside the upper torso and bunched the lock across the clavicle. The revised phone fit preserves the route from the high tie to the chest through a continuous offset. Against the neutral bare-body mesh, all 21,386 checked ponytail vertices in the shoulder and upper-torso band cleared the skin, with 1.7 mm minimum normal separation. The studio capture also exercised opposing 25° head turns with Top 05. Other collars and physical-phone performance remain to be checked.
