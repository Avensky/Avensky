# Avensky alpha — asset readiness register

Updated 2026-12-03. This is an approval/integration tracker, **not** a statement that every listed asset is released or even installed in the new repository. This tracker belongs to the Avensky game repo and does not imply that previously approved AvenLab assets have been validated here.

## Status definitions
- **Approved**: user accepted the asset's appearance for alpha; individual compatibility issues can still block a combination.
- **Provisional**: usable for the alpha direction; named visual or device verification remains.
- **Candidate**: source inspected but not yet integrated or approved.
- **Release gate**: gameplay/render integration, tests, licensing and target-device checks completed.

| Asset | Appearance approval | Current evidence | Release gate |
| --- | --- | --- | --- |
| Vesper Vega (hero) | Existing default hero | Desktop/portrait LODs and 88-joint rig exist | Verify shipped Vesper assets in Avensky, physical-phone behavior, and animations |
| Vesper Look 2 | Creator variant | Optional face contour on Vesper’s existing rig, with separate expression weights | Verify appearance and expressions on desktop and mobile |
| Rook Okafor (starter) | Existing second starter | Existing roster entry | Verify packaging and game appearance |
| Uri — Dorian v1 (Tech Yard NPC) | First replacement requested; provisional appearance | Private fitted shirt/trousers/belt and native hair/shoes; original 209-joint rig, 84 per-mesh facial targets and authored idle/talk/key-toss clips. Uri-only renderer and loading fallback preserve the existing quest/voice contract. [Build and delivery record](URI_DORIAN_CHARACTER.md) | Verify both private asset copies and the installed staging revision; owner appearance review and physical-phone/full-world performance remain open. No mobile LOD yet. |
| Pack 7 Tops 01–05 | Approved for alpha | Approved in wardrobe history; merged fixes in AvenLab | Validate installed asset files in Avensky, underarm poses |
| Armor 01–05 | Fitted candidate for roleplaying review | Shared torso contour and repaired arm-to-torso weights reuse the verified private exports. Riveted vest uses its intact source for both tiers because the old mobile mesh is damaged. [Fit, cost and validation record](ARMOR_FIT.md). | Owner appearance review, extreme underarm edges, outfit combinations and physical-phone performance remain open. |
| Corsets 01–05 | Approved for alpha | Approved as standalone clothing; Ruffled Corset 03 further accepted after smoothing | Verify installed files and skirt combinations; standalone Gothic Underbust remains distinct from retired full outfit |
| Regular Skirts 01–04 | Provisional / passable | Most recent fitting and shading revisions merged in AvenLab | 27 contact failures across nine skirt/corset combinations, worst 7.7 mm; final rendering |
| Gothic Skirts 01–05 | Provisional / nearly passing | PR #35 geometry tests report no Gothic pairing failures | Final fold/cloth/waist visual QA on device |
| Wave Wedge Sandals (`local-wave-wedges`) | Approved for alpha on 2026-12-02 | The owner accepted the staging fit. Both Vesper bodies cleared the heel and toe straps standing and at ±12° ankle flexion. [Fit check](https://github.com/Avensky/Avensky/actions/runs/46849694976) | A slightly tighter strap fit is optional polish after alpha review. |
| Socks 01–04 | Provisional pass | Alpha category graded Pass in wardrobe | In-game look and save/restore |
| Belted tunic (`medieval-06`) | Provisional pass | User accepted the fit. The leather utility belt and pouch have a saved color. | Verify belt color and reload on a physical phone. |
| Medieval Kaftans 01–05 | Accepted for NPC and side-character use | The owner accepted this quality level for non-hero props after the contour, front-seam and sleeve refinements. [Fit and validation record](MEDIEVAL_KAFTAN_FIT.md). | Hero-quality approval has not been granted. Physical-phone behavior and broader animation coverage remain open. |
| Linen nightgown (`linen-nightgown`) | Provisional pass for Sleepwear | User accepted the fit. Both model tiers passed the hem and thigh checks in sampled idle, walk, hop and sit poses. | Verify animation and outfit restore on a physical phone. |
| Tennis Dress (`local-tennis-dress`) | Provisional pass for private alpha | [Rebuilt front drape](../../scripts/wardrobe/README.md) restores the overlapping ruffles on a straighter foundation and reduces leg-driven distortion in the 73 supported walking samples. Sleeve improvements and piece/outfit dyes remain. Existing standing/seated corrections are retained. | Review the low-arm crease, seated coverage and moving fabric on a physical phone before broader release. Other standing-library emotes and unrelated skirts retain their existing deformation. |
| Underwear and bras | Integrated functionality, not independent final sign-off | V-cut/boxer briefs and classic/pushup bra controls merged in AvenLab | Verify skin clipping, colors, saves on phone |
| Espresso hair cards 01–12 | Retired from alpha | 11 active fits archived. The original Long Waves slot had already moved to Flora. | Revisit individual cuts in a future collection. |
| CC-character detailed hairstyle | Textured fit proof, not final alpha pass | Fitted to Vesper; 13 controls and six material groups; 64,984 triangles | Mobile LODs, hairline, clothing contact and animation |
| Loose Curl Mane, Curly High Ponytail, Side-Swept Curls | Retired from alpha | Existing saves restore starter hair and retain the dye. | Archived |
| Pose collection | Preview-capable draft, not merged alpha-ready | Draft PR #37 reports 117 community poses + four native poses | In-app render, fingers, props, skirt levels, clothing |
| Vehicles | Staging tests permitted. Alpha assessed per visible build | [Private intake and evidence gate](../VEHICLE_CUSTOMIZATION_INTAKE.md#vehicle-alpha-checklist) | Each applicable check needs current evidence, including interchangeable materials, cabin parts, working lights, vehicle identity, passenger interaction and real device tests. |
| World/maps | In development | City renderer audit draft PR #38 | At least one fully playable map + device performance and multiplayer QA |

## Known boundaries
- Hair cards can use a material inspired by the curly set's *mapping strategy*, but cannot drop the new Curls opacity atlas onto unrelated UVs without repacking/remapping.
- No purchased third-party source FBX or textures are to be committed to a public repository without verifying redistribution rights. Store private source inputs outside the public repo; commit transform scripts, manifests, generated assets only if the license allows their distribution.
- The earlier 12-style pack's exported FBX had invalid UVs on ten of twelve styles. Preserve source UVs and the corrected secondary UVs; never claim to have restored original UVs.
- An accepted standalone garment does not imply all corset/skirt pairings have passed.

## Current Avensky runtime integration gap

Natural is the base hairstyle on both rigs. Existing saves can still display Close crop. The Body editor lists the styles enabled in the asset release. The three fitted curly hairstyles use the existing authenticated asset gateway in staging. The [fitted hair catalog](../../packages/wardrobe-catalog/fitted-hair.json) records their paths, sizes, and hashes. [Curly pack provenance](CURLY_SET_AUDIT.md)

## Immediate acceptance matrix
1. Hair Style 12 on Vesper: dark brunette / ash / blonde / caramel balayage in garage lighting, sun and shade, and after reload.
2. Compare hair from front/side/back, with different collars, hood and headset/cap; scalp coverage, shadow fringes, card sorting.
3. Verify hair material under both desktop and mobile LODs, look for white alpha halos and transparent overdraw.
4. Validate the curly mane's espresso roots and warm highlights in the garage, then compare a lower-detail export with the fitted 79,502-triangle version on a physical phone.
5. Review remaining nine regular-skirt/corset collision cases rather than regrading approved individual items.

## References
- AvenLab PR #35: https://github.com/Avensky/AvenLab/pull/35
- AvenLab PR #36: https://github.com/Avensky/AvenLab/pull/36
- AvenLab PR #37: https://github.com/Avensky/AvenLab/pull/37
- AvenLab PR #38: https://github.com/Avensky/AvenLab/pull/38
