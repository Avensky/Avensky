# Animated Rook fitting review

**Hold all three revisions.** This offline experiment follows #538, #533 and #529 for #512. The independent flap bag in #532 is outside the fitting change. The game imports none of this code. No catalog entry, garment URL, gameplay animation or active GLB changes.

## Results

The original, #538 trial and experimental preview each used the same 119 sampled poses per piece. The table sums intersecting triangle pairs across poses. A touch counts, a pair can recur and the checks include transparent cards and intended seams. These values do not measure depth, defect count or the fraction of frames that look correct.

| Outer layer and surface | Original | #538 | Preview |
| --- | ---: | ---: | ---: |
| Vest 04 and trousers | 57,201 | 56,776 | 5,282 |
| Vest 04 and exposed skin | 361 | 318 | 106 |
| Vest 04 and shirt | 395,705 | 396,528 | 194,389 |
| Vest 05 and trousers | 77,242 | 77,859 | 12,091 |
| Vest 05 and exposed skin | 3,873 | 3,156 | 110 |
| Vest 05 and shirt | 440,209 | 441,136 | 205,207 |
| Chevron and hair cards | 39,483 | 39,483 | 14,800 |
| Chevron and shirt | 156,063 | 156,554 | 156,554 |

- **Vest 04.** The preview clears the trousers in the sampled walk, run, crouch probe, sitting and steering. Entry still contributes 4,371 pairs and exit 911. The front hem lifts abruptly and a white sleeve breaks through at the shoulder during the reach. The upper back looks continuous in the chosen rear views.
- **Vest 05.** The longer side and rear panels fold over the thigh and buttocks. Trouser contacts remain in running (202), sitting (117), steering (1,985), entry (6,782) and exit (3,005). Check the slits, the white shirt at the armhole and the seated rear silhouette. Both vest previews still touch exposed skin during entry. At 1 second the hand appears through the front of the torso. Review the reach path before compensating with more fabric movement.
- **Chevron.** No measured outer contact with the head, exposed skin, Outfit 01 belt or pouch. Hair still touches the upper rim in every motion group. Recheck the neckline, strap edges and shoulder during steering and door reach. The collar and shirt retain substantial authored overlap.
- **Layer combinations.** The optional Dorian 06 harness intersects all three previews (169,107, 109,820 and 41,990 pairs respectively). It is a separate stress probe bound by bone name, excluded from the regular preset. The optional base belt is clear of Vest 04 and still touches Vest 05 in entry (57 pairs, down from 2,407 across the trial). Covered body regions are counted separately. We did not measure garment self-intersections or all possible layer-to-layer pairs.

## Reproduce privately

Use the frontend lockfile and a supported Node version (CI uses 24). Install NumPy and Playwright in a local Python 3.12 environment. Install Chromium via Playwright or pass an existing executable with `--chromium`. Run from the repository root with an unused output directory outside the checkout.

```sh
(cd frontend && npm ci --no-audit --no-fund)
python -m pip install numpy playwright
python -m playwright install chromium
python scripts/characters/rook/animated_review.py \
  --private /private/actors --objects /private/approved/objects \
  --trials /private/extracted-538 --output /private/animated-review
```

The actor directory needs `rook-dorian.v1.glb`, `brz.glb` and `dorian-original-06-native.glb`. The approved object directory uses SHA-256 filenames. The extracted trials directory needs both conservative smoothed vests and the fitted smoothed gorget with their matching JSON reports. All inputs are verified even when selecting a subset with `--pieces 4 5`. The runner pins the revised collar digest, uses local Playwright interception for the bundle, Draco and GLBs, and rejects other requests. The build mode selects the same calibrated art path used for the BRZ. There is no network asset server or publishing step.

Keep the output private. It contains input hashes, a new collar GLB, contact JSON and, unless `--no-images` is set, selected front, rear and side JPEGs. Each JSON row records the motion, sample coordinate and counts by variant, outer mesh and comparison mesh. The sample coordinate is normalized clip phase, signed steering input, or elapsed transition seconds. CI uses synthetic geometry fixtures and builds the offline entry point without private files.

## Measurement and limits

The runner uses the prepared Rook actor, the matching medieval presets, measured hub gait clips, driver seat, steering and BRZ door rig. It samples idle once, walk and run 16 times each, a 36 cm planted-foot crouch probe eight times, sitting once, steering 17 times from −1 to +1, and each transition 30 times. Door motion advances at 60 Hz with contact samples every 0.2 seconds plus the endpoint. This branch lacks a standalone crouch clip. The probe uses the game pose compiler and does not establish gameplay crouch clearance.

For each sample, the runner skins the vertices into world coordinates, refits triangle trees and measures surface intersections. It compares the approved source on the same skeleton with the trial. In a separate pass the preview deforms copies of the vest and matching shirt around the upper arms, lap and hands. These corrections depend on pose and cannot be baked into a single static vest. Preview display copies use recomputed normals. Authored models, textures, weights and animations stay intact.

The new private gorget only shortens the raised portion above 1.55 m by 30% of the excess height (maximum movement about 18.2 mm). The reimported GLB preserved all non-position binary ranges and had no newly flipped or degenerate faces across 4,789 triangles. Position bounds are updated. Its original normals still need material review.

Selected directional-light views hide the car to expose the clothing. Before release, correct the remaining breaks, test the actual crouch when available, inspect continuous motion and intermediate steering, check the visible BRZ seat, wheel and door, and repeat under garage lighting on physical devices. Recheck alternate hair and layer combinations. No release or staging activation is authorized by these results.
