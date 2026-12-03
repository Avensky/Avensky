# Medieval kaftan fit

## Owner acceptance

After reviewing the staging refinement, the owner accepted the five kaftans
for NPC and side-character use. This is a non-hero appearance pass; it does
not establish hero-quality approval or physical-phone performance. Existing
saved choices remain available. The remaining sleeve contact and mobile
contour limits below still apply.

## Fit scope

The December 3, 2026 pass targets `medieval-kaftan-01` through
`medieval-kaftan-05` on Vesper. The original fit pulled the waist inward more
strongly than the hips and treated the belt as a separate raised object. This
left an abrupt hip shelf, cloth crossing the belt, and separated shading at
some UV seams. Kaftan 04 also had overlapping cuff surfaces and an abrupt
change in the weights that make its loose sleeves hang downward.

## Shape and detail

`kaftanContour.ts` samples the wearer and the original cloth to derive one
continuous waist and hip displacement. Fabric, front trim, belt, closures and
laces share that displacement. The foundation retains room for cloth; local
pleat relief is carried with it. The skirt below the fitting region and the
upper collar retain their authored cut.

Long triangles receive a bounded number of additional bend vertices. Original
vertex indices remain a prefix of each fitted buffer, and matching edges at UV
seams share their subdivision decisions. UVs and skin weights are interpolated
for new vertices. Shading is rebuilt with the original smooth-seam groups so
that fitting does not turn a UV boundary into a lighting crack.

The belt is fitted over the finished cloth as a layer. Long belt edges are
refined before checking their vertices, edge midpoints and face centers. Its
thickness and raised hardware are moved together. Kaftan 01's front placket
also receives a local outward-only correction capped at 3 mm. Low sleeve
corners are excluded from the skirt radius used to position the hands.

The five kaftans use the existing fine linen weave in worn garments and raw
garment cards. Their authored normal atlases and UVs remain in use; leather,
cord, metal, saved dyes and the original material colors keep their existing
paths. This is added procedural cloth detail, not a replacement or upscaled
commercial texture.

## Refinement after owner review

The next review identified four specific remaining problems: an abrupt hip
transition on 01, a close-fitting hanging belt tail on 02, exposed center-front
seams on 03 and 05, and stretched zigzags in 04's sleeves when the hands rise.
This pass starts from `38a4407a59bf5d9a872309789a1983e67a028ba4` and retains
the common contour and cloth detail from the first pass.

Kaftan 01 receives an additional smooth correction to the broad side and rear
hip profile. It carries the original fold relief with that profile, fades out
before the waist and lower skirt, and excludes the center-front panel. Fabric
and trim share the same correction. Additional bend vertices let coarse hip
triangles follow the smoother profile; original vertex indices remain intact.

Kaftan 02's free belt tail moves gradually away from the front/right hip below
its attachment. The release reaches 8 mm sideways and 6 mm forward near the
free end. The tied waist and buckle remain in place.

Kaftans 03 and 05 receive a narrow fabric backing beneath their center-front
openings. The existing pointed pleat, placket, trim and lower folds remain in
place. The backing overlaps each lip by 1.8 mm and sits 0.6 mm behind it; its
last vertices meet the original hem endpoints with the same skin weights.
This keeps the hem attached during opposing leg motion. The new vertices
reuse the source attributes and fabric material, including saved dyes.
Two additional narrow underlaps close 03's outer trim-to-fabric joins around
the pointed flap. Those original joins have gaps up to 1.31 mm in garage and
2.96 mm in mobile. Their backing extends the adjacent fabric's UV chart while
retaining the separate skin weights on each side; the exterior folds do not move.

The full preparation path widens the fabric's joint indices from Uint8 to
Uint16 while a separate trim donor can remain Uint8. The backing accepts this
lossless widening for non-normalized joint indices; other attribute formats
must match. Both a focused mixed-width fixture and the integration fixture's
shoulder region exercise this case. Each derived geometry receives independent
metadata, so it cannot mark a cached source as already fitted.

Kaftan 04's cuff band now receives the sleeve fabric's final skin weights after
the hanging-motion blend. Applying that blend independently to the offset
band caused a different drop on the two parts of the same sewn edge. Only the
band's sewn boundary is attached to the corresponding fabric arc; that skinning
field is carried across the band along its authored UV direction. The previous
nearest-edge lookup could attach the free band edge to an unrelated folded
segment nearly 5 cm away. Source-position twins receive the same final weights
without welding their separate normals or UVs.

The loose bell uses 65% of the previous gravity influence, with the remaining
support returned to its forearm. A small group of lower inner corners also
loses stray pelvis/spine influence by adopting nearby arm-bound cloth's local
upper-arm/forearm blend. This correction fades out before the shoulder. Both
changes affect skin weights, preserving the cuff geometry and full bell shape.
They reuse the existing two helper joints and add no per-frame fitting work.

## Seams and Kaftan 04 sleeves

For Kaftan 01–04, the sleeve repair joins the separate sleeve rim to the fitted
bodice, including its skin weights. Kaftan 05 retains its closed shoulder cap.
Kaftan 04 retains its full bell silhouette. Its free lower
folds use a smooth transition to the existing actor-local gravity support,
instead of switching sharply at a fixed horizontal coordinate. The outer cuff
band follows the sleeve opening.

Only proven redundant inward components are removed: the collar/hem trim on
Kaftan 01, 03 and 04, and the inner cuff copies on Kaftan 04. Complete exterior
components remain, including folds whose normals locally turn inward. This
does not authorize deleting individual overlapping triangles from the body
fabric.

## Ownership and private inputs

The fitting pass creates per-actor geometry and leaves cached source buffers
immutable. Dye changes reuse the fitted geometry. Removing sleeves omits their
geometry and helper joints; restoring sleeves builds the same fit from the
source. The actor releases its fitted geometries and the two Kaftan 04 helper
joints. Raw portrait material clones restore the source material references
and retain shared textures.

The ten original garage/mobile GLBs are unchanged. They retain the byte counts
and SHA-256 hashes recorded for the first fitted candidate, and their IDs in the
[garment catalog](../../packages/wardrobe-catalog/character-garments.json).
The first pass's baseline source revision was
`3d3eac4bc1d23063f5c4d52475512cdf708799a7`.
Commercial models, textures, and local review exports remain private; this
change publishes fitting code, tests and documentation.

## Verification

The focused suites exercise a continuous fit across separate parts, bounded
subdivision, original vertex/UV/skin preservation, layer spacing, source
immutability, normal/tangent validity, moving seams, cuff motion, dye reuse,
sleeve removal/restoration, and resource disposal:

```sh
cd frontend
node --test --test-concurrency=1 tests/kaftan-contour.test.mjs tests/kaftan-surfaces.test.mjs tests/kaftan-sleeves.test.mjs tests/kaftan-front-panels.test.mjs tests/kaftan-materials.test.mjs tests/kaftan-integration.test.mjs
```

These synthetic fixtures are available to CI without private assets. The
actual model review uses the production `prepareVillager` and
`applyVillagerLook` path with the existing Vesper actor and full body donor.
Both model tiers are compared from front, side and back, with waist and sleeve
close-ups. Kaftan 04 additionally receives low-arm, raised-arm, bent-elbow,
stride and forward-reach checks.

### First pass evidence

The first pass's local regression run passed 50 tests: 13 focused kaftan checks and
37 existing gown, material, paused-pose, navigation, pose-import and wardrobe
flow checks. The latter include opening and returning from the garage's
stations, equipping an outfit and retaining it in the garage, and the dressing
room's sleeve and outfit controls. Full TypeScript and staging-build checks
remain enforced by the pull-request workflow.

Its source checks cover all ten GLBs. All 789 matched source seam edges,
including subdivided UV twins, remain closed. The smallest sampled cloth/body
clearance is 1.012 mm on Kaftan 04 mobile. Its final sampled belt clearance is
0.200 mm mobile and 3.226 mm garage, with no penetration in the checked belt
vertices, edge midpoints and face centers. These are bind-space measurements,
not a guarantee for every animation.

The sleeve audit checks 99,884 triangle/pose combinations across all ten
assets and four poses, with no nonfinite or collapsed triangles. Kaftan 04's
redundant cuff intersections fall from 80 to zero on garage and 62 to zero on
mobile. Its full exterior sleeve fabric remains present.

The first pass adds 294 vertices / 569 triangles to Kaftan 04 garage and 716 /
1,365 to mobile. Kaftan 01 has the largest increase because of its front
placket and belt: 1,386 / 2,652 garage and 1,334 / 2,503 mobile. This adds
preparation work and geometry; it is not a measured device-performance gain.

Some original tight fold intersections remain in Kaftan 04 and overlapping
front-panel detail remains on Kaftan 01 at close range. A trial that displaced
crossing folds reduced their count but created broader ridges and reduced
mobile body clearance. It is excluded from this change, as is an alternate
shading trial that made the deep creases harsher.

### Owner-review refinement evidence

The follow-up passes 24 focused checks across the six suites above and the full
local TypeScript check. Its production-path browser review completes 170
views across all ten assets with no render errors. These include both model
tiers, front/side/back and seam close-ups, two dyes, opposing-leg motion, and
front-following samples of the actual casual-walk clip. Kaftan 04 additionally
uses three samples each from weight shift, hands behind back, shoulder stretch,
straighten outfit, friendly wave and casual walk. Every final actor checks
unchanged cached geometry, dye reuse, one-time owned-geometry disposal and
helper-joint removal. The original ten GLB byte counts and SHA-256 hashes match.

The additional 01 hip correction moves sampled points by at most 4.47 mm in
garage and 4.14 mm in mobile. All 179 checked matching hip seam edges remain
closed, including their subdivisions. The 02 tail's sampled minimum skirt
clearance rises from 2.15 to 4.01 mm in garage and 2.09 to 3.51 mm in mobile;
the waistband, buckle and skirt retain their prior positions.

The 03/05 front audit checks 8,748 center sightlines through rest and both stride
directions, plus 8,748 sightlines across 03's two outer joins. Front and
25-degree views have no missing cloth or skin-first hits after repair. The
smallest sampled new-backing body clearance is 3.79 mm. Original fitted
attribute/index prefixes remain unchanged. The added geometry is bounded:

| Asset | Additional vertices | Additional triangles |
| --- | ---: | ---: |
| 03 garage | 73 | 67 |
| 03 mobile | 52 | 46 |
| 05 garage | 31 | 29 |
| 05 mobile | 25 | 23 |

The 04 audit removes the eight garage and two mobile lower-bell vertices with
more than 10% residual torso influence. In the checked raised-arm pose, the
worst garage fabric edge stretch falls from 20.68 times its bind length to
2.13 times. The regression also sweeps a synthetic cuff through both forearm
directions and checks its sewn attachment, band width and UV-wrap twins on a
rotated, scaled actor. The actual wave and shoulder-stretch views retain the
bell without the previous long downward spikes. A small cuff/skirt overlap
remains in some arms-down views, and the mobile outer opening retains its
coarser angular contour. This fitting pass does not implement cloth collision.

The pass is a fitted candidate for owner review. Browser rendering and numerical
geometry checks are separate from physical-phone appearance, full animation
coverage and device frame-time evidence. Those device checks remain open.
