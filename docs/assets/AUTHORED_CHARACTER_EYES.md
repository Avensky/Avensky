# Original character eyes and lighter complexions

## Selection and compatibility

The eye selector uses the 18 complete, original Dorian eyeball color maps in
`packages/wardrobe-catalog/eye-textures.json`. Natural options appear first;
crystal, star, sigil, mechanical and slit pupils have descriptive labels. The
catalog records the original filenames, dimensions, SHA-256, byte count and
versioned logical URL. Original image bytes remain private, outside Git.

The separate `T_EYES_1_1` through `T_EYES_1_14` family contains iris-only images;
those are not interchangeable full eyeball maps. Masks and normal maps are also
excluded from this color selection.

Rook uses the original full maps on his native UVs, retaining authored pupil,
limbal ring, veins and sclera. Vesper's eye material shares its atlas with other
face details. Her adapter samples only the original iris disc in bind space and
retains her own sclera, mouth, atlas and normal map. The shared stock adapter
uses uniform eye centers, radii and front cutoffs so different rigs cannot reuse
a shader program with another rig's embedded coordinates. Additional rigs need
their own verified UV or bind-space adapter before adopting this library.

Both currently selectable bodies, Rook and Vesper, expose the same choices.
Uri's separately authored NPC appearance remains unchanged. “Character default”
retains each model's existing eye behavior. All 13 previous eye IDs remain valid
for saved characters; a currently selected legacy choice remains visible and
selected. Other legacy dyes are omitted from the new picker. Opening the picker
does not migrate, reset or save an appearance.

## Loading and ownership

Static picker thumbnails crop the actual iris image and require no additional
WebGL canvas. Choices are offered when their logical image is present in the
active asset release, with an already saved choice retained even if its image
is temporarily unavailable.

The live and portrait paths decode with `createImageBitmap`, no image flip,
no premultiplication and no browser color conversion. Textures use sRGB GPU
decoding and the same image orientation as the authored glTF maps. A reference
counted cache shares a decoded texture only while actors or pending selections
use it; each actor retains its own material clones and selection state.

Switches retain the last valid eyes until the replacement decodes. Failed or
stale requests cannot overwrite the latest choice. Releasing the last lease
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

## Local visual evidence, December 3, 2026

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
