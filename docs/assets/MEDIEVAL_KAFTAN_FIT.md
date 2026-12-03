# Medieval kaftan fit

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

The ten original garage/mobile GLBs are unchanged. Their complete byte counts
and SHA-256 hashes were checked against the current
[garment catalog](../../packages/wardrobe-catalog/character-garments.json).
The baseline source revision for the comparison was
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
node --test --test-concurrency=1 tests/kaftan-contour.test.mjs tests/kaftan-surfaces.test.mjs tests/kaftan-sleeves.test.mjs tests/kaftan-materials.test.mjs tests/kaftan-integration.test.mjs
```

These synthetic fixtures are available to CI without private assets. The
actual model review uses the production `prepareVillager` and
`applyVillagerLook` path with the existing Vesper actor and full body donor.
Both model tiers are compared from front, side and back, with waist and sleeve
close-ups. Kaftan 04 additionally receives low-arm, raised-arm, bent-elbow,
stride and forward-reach checks.

The final local regression run passes 50 tests: 13 focused kaftan checks and
37 existing gown, material, paused-pose, navigation, pose-import and wardrobe
flow checks. The latter include opening and returning from the garage's
stations, equipping an outfit and retaining it in the garage, and the dressing
room's sleeve and outfit controls. Full TypeScript and staging-build checks
remain enforced by the pull-request workflow.

The source checks cover all ten GLBs. All 789 matched source seam edges,
including subdivided UV twins, remain closed. The smallest sampled cloth/body
clearance is 1.012 mm on Kaftan 04 mobile. Its final sampled belt clearance is
0.200 mm mobile and 3.226 mm garage, with no penetration in the checked belt
vertices, edge midpoints and face centers. These are bind-space measurements,
not a guarantee for every animation.

The sleeve audit checks 99,884 triangle/pose combinations across all ten
assets and four poses, with no nonfinite or collapsed triangles. Kaftan 04's
redundant cuff intersections fall from 80 to zero on garage and 62 to zero on
mobile. Its full exterior sleeve fabric remains present.

Refinement adds 294 vertices / 569 triangles to Kaftan 04 garage and 716 /
1,365 to mobile. Kaftan 01 has the largest increase because of its front
placket and belt: 1,386 / 2,652 garage and 1,334 / 2,503 mobile. This adds
preparation work and geometry; it is not a measured device-performance gain.

Some original tight fold intersections remain in Kaftan 04 and overlapping
front-panel detail remains on Kaftan 01 at close range. A trial that displaced
crossing folds reduced their count but created broader ridges and reduced
mobile body clearance. It is excluded from this change, as is an alternate
shading trial that made the deep creases harsher.

The pass is a fitted candidate for owner review. Browser rendering and numerical
geometry checks are separate from physical-phone appearance, full animation
coverage and device frame-time evidence. Those device checks remain open.
