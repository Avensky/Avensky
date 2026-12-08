# Original character eyes and lighter complexions

## Selection and compatibility

Character Creation and Wardrobe share the iris catalog. Under **Eyes**, choose **Iris type** in Creation or **Eye type** in Wardrobe. The picker offers Character original, Rook’s eyes, Vesper’s eyes, and the 18 complete
Dorian eyeball maps in `packages/wardrobe-catalog/eye-textures.json`. Crystal,
star, sigil, mechanical and slit pupils have descriptive labels. **Iris color**
in Creation and **Eye color** in Wardrobe apply an independent tint. **Original color** restores its authored
pigment. Changing either choice retains the other. All 19 pigments, the original-color setting,
and older saves with a texture ID in `eye_color` are supported without
rewriting a save when the editor opens. The texture catalog records original
filenames, dimensions, SHA-256, byte count and versioned logical URL. Original
image bytes remain private, outside Git.

Rook's actual default is the **embedded `Uri_Eyes_Brown` 1024×1024 PNG** in
`rook-dorian.v1.glb` (641,203 bytes; SHA-256
`59fdd4d8f839ecba5164e7f98c4a479e6983e1825d5bf6062bda090ab5b015f5`).
Choosing **Rook’s eyes** on Vesper samples the iris disc from that exact PNG.
The asset gateway supplies bytes 10,145,772–10,786,974 of the registered
18,382,468-byte v1 GLB. The loader checks the response range and image length.
A host returning the complete v1 model also works. On HTTPS and localhost the
loader verifies the PNG digest before decoding. If the model revision changes,
resolve the iris material’s actual image buffer view and update the range, size
and digest together. The transport test accepts a private file via
`AVENLAB_ROOK_ASSET`. The embedded image is separate from the 18 selectable WebP maps. Natural colors recolor this
original map with a monotonic pigment transfer: black pupil and rim remain
dark, white catchlights remain white, and the fiber contrast is retained.
Character default bypasses recoloring and restores the exact original map.

The separate `T_EYES_1_1` through `T_EYES_1_14` family contains iris-only images;
those are not interchangeable full eyeball maps. Masks and normal maps are also
excluded from this color selection.

Rook uses the original full maps on his native UVs, retaining authored pupil,
limbal ring, veins and sclera. Vesper's eye material shares its atlas with other
face details. Her adapter samples only the original iris disc in bind space and
retains her own sclera, mouth and atlas. Named eye types use the eye geometry's
normal inside that disc instead of the unrelated native iris normal pattern;
the original normal map remains attached and shades all other face details.
Selecting Original restores its existing normal response. The shared stock adapter
uses uniform eye centers, radii and front cutoffs so different rigs cannot reuse
a shader program with another rig's embedded coordinates. Additional rigs need
their own verified UV or bind-space adapter before adopting this library.

Vesper's native eye draws a dark pupil, radial fibers and an outer ring in the
live material. Both rigs use the same pigment function for **Vesper’s eyes**.
Each wearer supplies its own eye position, eyelids, cornea and surrounding
face. The same named donor on both characters can look different under light.

| Eye type | Rook | Vesper | Changing bodies |
| --- | --- | --- | --- |
| Character original (`original`) | Embedded brown iris | Native hazel iris | Follows the new wearer |
| Rook’s eyes (`rook-native`) | Embedded brown iris | Rook’s original iris disc | Keeps Rook’s pattern and selected tint |
| Vesper’s eyes (`vesper-native`) | Vesper’s radial iris | Native hazel iris | Keeps Vesper’s pattern and selected tint |

Both currently selectable bodies, Rook and Vesper, expose the same choices.
Uri's separately authored NPC appearance remains unchanged. “Character default”
retains each model's existing eye behavior. All 13 previous eye IDs remain
selectable and valid for saved characters. Opening the picker does not migrate,
reset or save an appearance.

## Fitting iris pigment and effects

For Dorian v1, the 1024-pixel native eye map centers the pupil at UV (0.5, 0.5). One iris radius is 0.203 in UV space. Use that normalization for the native tint, a borrowed pattern and the pigment preview crop. The tint fades between normalized radii 0.86 and 0.96 to preserve the source’s dark outer ring. When inspecting an import, compare the original and recolored views at the same camera angle, including a bright color that reveals spill. Check both eyes, an oblique view and a fully closed lid.

**Soft glow** adds light to iris detail between the pupil and limbal ring. The mist changes slowly over nine seconds when live motion is enabled. The portrait and reduced-motion views use a fixed phase. Use the existing actor render loop and keep the effect behind the eyelids. For new assets, identify the iris and pupil center from the actual texture and fitted eye surface, and record any atlas transform before adding the asset to the shared picker.

**Eyebrows** offers Natural, Soft arch and Straight. The brow shape follows the existing rig through facial animation. Rook has a dedicated brow material. Vesper’s visible brows are painted into the face color map. Their position and pigment follow her brow cards, which occupy the U > 0.8 island of her combined lash/brow atlas. **Eyebrow color** includes Match hair and 18 pigments. Silver Fox, Black Cherry, Midnight Teal, Icy Blue, Violet Dusk and Rose Quartz share their hair preset’s base pigment with the iris and brow pickers.

## Loading and ownership

Static picker thumbnails crop the actual iris image and require no additional
WebGL canvas. Rook's natural-color cards use a cached 128-pixel crop of the eye
map from the actor already loaded in memory, with the same pigment transfer as
the live shader. On Vesper, a visible Rook’s eyes tile obtains the same verified PNG range as
the live material, even in a standalone picker. The tile shows Rook’s reference
photograph until its own crop is ready. Actors and visible cards share the
decoder, and the cached thumbnail is only 128 pixels square.
All 18 texture choices remain visible; a missing active-release entry disables
its card with an Unavailable label. A saved selection remains selected even
when unavailable. Loading and preview failures are explicit rather than
replaced with a flat color approximation.

The live and portrait paths decode with `createImageBitmap`, no image flip,
no premultiplication and no browser color conversion. Textures use sRGB GPU
decoding and the same image orientation as the authored glTF maps. A reference
counted cache shares a decoded texture only while actors or pending selections
use it; each actor retains its own material clones and selection state.

Switches retain the last valid eyes while the replacement decodes. If an authored
Rook texture fails, his untouched embedded eye map is restored, his saved choice
stays selected, and its card announces **Eye texture unavailable**. Select another
eye option, then return to retry. A late failure cannot overwrite a newer natural
choice. Vesper retains her existing last-valid-eye fallback. Releasing the last lease
disposes the GPU texture and closes its owned bitmap; source glTF textures are
never disposed by this cache. Model disposal must call `disposeAuthoredEyes`.
Portraits await `waitForAuthoredEyes` before rendering. Demand-rendered scenes
must invalidate again after the same wait, guarded against unmount or a changed
choice.

## Lighter skin options

Alabaster, Pearl, Ivory, Light rose and Light peach add five lighter choices.
They apply modest linear-channel gains to cloned skin materials, preserving
baked pores and facial shading. Multiplying by an ordinary pale sRGB swatch
alone would darken these baked maps. Existing skin IDs and their saved behavior
are unchanged, and the gain helper is never applied to clothing, hair or eyes.

## Creator parity and native-eye detail correction, December 3, 2026

The follow-up creator correction adds the same nine creation steps to both
starter bodies, including **Eyebrow color** and **Makeup**. Native Rook supports
separate brow pigment, lipstick, eyeshadow and three liner shapes. The face
pigment masks use native bind coordinates and move with blink and expression
morphs. They preserve the original skin and brow maps, chain the existing
material hooks, and modify only each actor's cloned materials. Legacy Rook
`makeup: "rose"` stays bare; the explicit new `soft-rose` selection supplies Rose
lip pigment. Switching bodies retains an active saved makeup choice in the UI.

A renderer-free Chromium DOM fixture verified 32 actual-source layout cases:
skin, brows, eyes and makeup in both creation and Wardrobe at 1440×900,
390×844, 360×640 and 844×390. With the production components and CSS, every
appearance card exceeded 44×44 pixels, labels fit, selected captions stayed
anchored, and option grids scrolled without horizontal overflow or page errors.
Keyboard checks preserved eyebrow selections across arrow navigation, Q/E
step changes and Escape; Wardrobe Enter/Back preserved selections and restored
the originating category's focus. This fixture omitted the character renderer
and private images, so it verifies UI layout and navigation, separately from
the native-model render checks below.

The actual private Rook GLB was rendered again with the production appearance
code in Chromium software WebGL. The eye review covered 13 comparison states,
including Original, natural recolors and authored variants 02, 16, 17 and 18.
The old color shader flattened fibers and colored white highlights; the new
transfer preserves those details. Original, Original after variant restoration,
and the fallback after a forced HTTP 503 produced byte-identical PNGs (SHA-256
`0021fcef03e363deec70e5286a0cc5953a546bfb7b708706deaefd7687924916`).
The five-state failure/retry review retained the selected failed ID, restored
the native 1024-square map, then successfully decoded the full 1254-square
variant 17 on retry. Every completed eye capture returned WebGL error 0.

Separate face renders covered blond brows, all five lighter complexions, Rose
and red lips, shadow and liner, front and quarter views, blink and smile. Default,
face-reset, skin-reset and legacy-Rose renders were byte-identical (SHA-256
`4423457cbaf736f95faa3f7b9e4986e3853c55e050e49b728f5937b00e77a139`).
The isolated face scene stayed at 14 draws, 92,488 triangles and 27 textures,
with WebGL error 0. These checks establish local appearance and restoration;
they do not establish physical-phone GPU performance.

Final local validation was run on the focused change rebased onto
`e46e3655f988faaf65982480438fa0c1e1d8e5a6`:

- `npm --prefix frontend run typecheck` and `npm --prefix frontend run lint`
  passed before the conflict-free rebase. The staging build below also compiled
  the rebased TypeScript.
- From `frontend`, the following focused suite passed 52 tests with no failures.
  Its one skipped private-model test was then run against the verified Rook GLB
  with `AVENLAB_ROOK_ASSET` set to that file and
  `AVENLAB_ROOK_REQUIRE_ASSETS=1`; it passed. All 53 distinct focused checks
  therefore passed across the two invocations.

```sh
node --test --test-concurrency=1 \
  tests/game-boundary.test.mjs tests/menu-routing.test.mjs tests/pose-pack-import.test.mjs \
  tests/player-onboarding.test.mjs tests/creator-appearance-parity.test.mjs \
  tests/rook-dorian.test.mjs tests/rook-face-colors.test.mjs tests/authored-eyes.test.mjs \
  tests/native-iris-pigment.test.mjs tests/eye-preview.test.mjs tests/native-eye-failure.test.mjs \
  tests/rook-shirt-fit.test.mjs tests/rook-props-wardrobe.test.mjs tests/rook-native-props.test.mjs

# With the private-model environment described above:
node --test --test-name-pattern='licensed Rook source' tests/rook-shirt-fit.test.mjs
```

- `VITE_PLAYER_ONBOARDING=1 VITE_DEPLOY_ENV=staging
  VITE_RUST_WS_URL=wss://api-staging.avensky.com/ws/
  npm --prefix frontend run build -- --mode staging` passed on the rebased
  change. Vite reported its existing large-chunk warning, without build errors.
- The expanded Rust cosmetics save/public round-trip check is wired into
  `environment-isolation.yml`; it was not run in the local fitting workspace.

## Earlier texture-library visual evidence, December 3, 2026

The actual Rook GLB and all three Vesper representations were loaded into
headless Chromium software WebGL using the production appearance code and
original private eye images. One renderer and one actor were active at a time.
The Vesper fixtures used these exact revisions, matching the declared asset
metadata:

| Model | Bytes | SHA-256 |
| --- | ---: | --- |
| Vesper garage | 4,192,432 | `d9d139faaef9b34a0b0b92fe1eb9b7c2d15dceae54f3e19776fdee65dc69c686` |
| Vesper full | 21,097,900 | `f155a394e2a0d40d081c32f62adedb0930f8da82b65477aab6633098d0e72bdd` |
| Vesper portrait | 5,499,572 | `488bb531fcd3529e15dfabdf5e44beb1c7d327da18c5b7932a807fb291dbf592` |

Rook was inspected with natural gray and amber, sapphire crystal, both slit
pupils, all five lighter complexions, a retained legacy blue, blink, and default
restoration. Vesper's portrait was inspected with gray, amber, both slit pupils,
Alabaster, Ivory, legacy blue, blink and default restoration. Garage and full
Vesper models also showed centered vertical slit pupils with their existing
face details intact. Returning Rook and Vesper portrait to their defaults
produced PNGs byte-identical to the initial default captures.

| Representation | Draw calls | Triangles | Textures, default → authored → default |
| --- | ---: | ---: | --- |
| Rook | 14 | 92,488 | 27 → 28 → 27 |
| Vesper portrait | 16 | 40,332 | 25 → 26 → 25 |
| Vesper garage | 16 | 34,910 | 25 → 26; final default not recaptured |
| Vesper full | 16 | 40,332 | 25 → 26; final default not recaptured |

Every completed capture returned WebGL error 0. The focused eye/native suite
passed 17 tests, including selection persistence, actual image thumbnails,
cross-actor ownership, out-of-order loads, failure recovery, disposal, texture
color space and orientation, shared shader identity, and skin-only gains.

These are local appearance and resource-lifecycle checks. Image decoding was
capped at 1024 pixels to fit the review machine; the source files were unchanged.
Rook captures were 768 square; the completed Vesper sequence used 512 square
after a larger sequence exceeded local memory. These results do not establish
physical-phone performance, authenticated staging delivery or deployment;
storage publication and staging verification have separate receipts.

## Verified private publication

On December 3, 2026 at 10:15 UTC, the approved publisher sent all 18 original
WebP files (704,498 bytes total) using the encrypted ticket from
[GitHub run 47082584437](https://github.com/Avensky/Avensky/actions/runs/47082584437),
issued from catalog commit `4906fef7d34dc2125b501c889b10086599d57ec5`.
Every file passed a complete GET, byte count and SHA-256 check for both copies
in the private `caring-vegan` bucket: `staging/objects/<sha256>` and the named
`staging/objects/eyes/<label>--<sha12>.webp` object recorded by the catalog.
This activation adds that verified catalog to the shared staging asset release.
The publication receipt confirms storage contents; the subsequent staging
deployment and its published commit must still be checked separately.

## Named-eye detail on Vesper, December 3, 2026

The owner reported lower detail on Vesper's **named eye types**. A controlled
review of the SHA-verified garage model above reproduced the problem with the
production appearance code and `wetEyes: true`. Gray (02) decoded at 1024×1024
and Ember slit (17) at its full 1254×1254. Removing the front cutoff produced
identical pixels. Vesper's inherited native iris normal, however, added a strong
bowl pattern and mottled highlights over the replacement texture's pupil and
fibers. Rook's iris has no equivalent inherited normal map.

The correction uses the eye geometry's normal only inside the existing front
iris mask while a named texture is loaded. The female-only strength is an
actor-local uniform; the stock rigs keep identical GLSL under the updated
`villager-authored-iris-v3` program key. The zero-mask branch skips normalization
entirely. Atlas references, cornea, roughness, metalness, AO, native Original and
legacy color behavior remain unchanged. Independent eye color still recolors
the selected type. Creation and Wardrobe use this same prepared actor path.

In the fixed-camera gray-eye diagnostic, high-frequency luminance correlation
to the same view's unlit authored albedo increased from 0.559 to 0.9925 over
9,393 iris-annulus pixels, excluding the pupil and catchlights. RMS deviation
fell from 5.94 to 0.715 on the 0–255 scale. This checks fidelity to that texture
under controlled conditions; it is not a general image-quality score.

Production before/after renders covered gray and slit eyes at close and head
views. Vesper's Original, native blue and native smiling-face captures were
byte-identical across the change. Mouth and lower-face pixels also stayed
identical with named eyes. Rook's named gray close-up, gray head view, slit
close-up and native close-up were all byte-identical. Completed captures had
WebGL error 0, no browser errors and unchanged draw/triangle counts. These are
Chromium software-WebGL appearance checks, not physical-device performance.

The focused eye suite passed 23 tests:

```sh
cd frontend
node --max-old-space-size=512 --test --test-concurrency=1 \
  tests/authored-eyes.test.mjs tests/eye-type-color.test.mjs \
  tests/native-iris-pigment.test.mjs tests/native-eye-failure.test.mjs \
  tests/eye-preview.test.mjs
node --test --test-concurrency=1 \
  tests/game-boundary.test.mjs tests/menu-routing.test.mjs tests/pose-pack-import.test.mjs
```

The second command passed 10 tests. The focused change rebased without conflict
onto `ad5dfaafe4315da1c07afc9dfddf1cd3d857fbed`, and
`npm --prefix frontend run typecheck` passed on that integrated revision.
Private texture and model bytes were not modified; the published catalog and
verified storage objects remain the same.

### Iris alignment and Soft glow

Rook’s native PNG places the pupil at UV (0.5, 0.5) on each eyeball. Its dark rim
ends near UV radius 0.195. Use the texture coordinates for the pigment,
borrowed pattern and effect. On the registered mesh, a mask taken from the
socket midpoint missed the actual pupil vertically by about 1 mm and
horizontally by up to 1.4 mm. Tints now taper between normalized iris radii
0.86 and 0.96. The outer dark edge stays part of the original eye texture
across gaze, lid and face-shape changes. Vesper’s shared face atlas still uses
her measured surface projection, with that same projected center for the
original pigment, donor sample, rim and effect.

The optional `eye_effect` save field accepts `none` and `soft-glow`. An absent
field selects the original material response. Soft glow adds light to the iris
between its pupil and dark outer rim. It uses the original artwork’s luminance
to retain dark noncircular pupil markings and bright catchlights. The live
garage and world sample a nine-second change in haze on frames they already
draw. A still portrait, paused garage or reduced-motion setting uses the
stationary phase. The effect adds no geometry, texture download or render loop.

For new full-eye textures, request the full chart plus a neutral front
reference with the pupil center and limbal radius in pixels. Check both eyes
with a saturated dye and inspect a closed blink with Soft glow enabled. The
source iris, pupil, lashes, eyelids and effect should stay registered through
the complete motion.
