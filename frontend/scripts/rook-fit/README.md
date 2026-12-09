# Animated Rook fitting review

**Hold all three revisions.** This offline experiment follows #538, #533 and #529 for #512. The independent flap bag in #532 is outside the fitting change. The game uses the revised BRZ transition. The offline cloth field stays in the reviewer. All catalog entries, garment URLs, active GLBs and server movement rules are unchanged.

## Exterior handle and wrist

The native Rook hub driver uses a moving fingertip target on the left BRZ door. The original `reach[].gripGapM` is still the middle **knuckle** distance, now about 69.18 mm. The private replay measures the actual skin separately from this joint. During ticks 68–85 each door frame includes `grip.handleGapM`, `grip.paintGapM` and `grip.nearestBone`. Gaps are unsigned triangle distances in world metres. The bone is the strongest summed influence on the closest skin face. Treat this as an attribution aid when several fingers are close together.

Inspect `fullGrip` in the door summary for extrema, bone counts and the number of frames with skin contacts on the handle and paint. Zero distance can indicate a crossing. Check `pairs` and the images together. On the three private trials the finger stayed about 0.42 mm from the handle and at least 18.64 mm from the paint. All tested door pairs were clear at 60 Hz in the two windows. The reference at 1a1fa57 had 32 opening frames with paint contact on Chevron and 31 on each vest. The release and wrist opening still need visual review.

### Short cuff on Shirt 05

The original cut left a visible break at the wrist. The Shirt 05 fit retains 505 wrist triangles under the two cuffs. It shifts the cloth, ties and studs on actor-owned copies, with a 6% radial expansion at the opening and a smooth fade before the elbow. The maximum bind displacement was 27.41 mm. Body coverage for other shirts is unchanged.

The door and vest checks include all visible body sections recorded in `doorCoverage`. For Outfit 05, inspect `skin[].shirtSkin` separately. This counts intersections of the shirt with exposed skin, including the newly visible wrists. The current trial has 42 affected entry ticks (86–95, 232–244, 250–268) and no affected exit ticks. Check the release at tick 87 and the longer reach inside the vehicle. The offline drape preview brings the vest into contact with the wrist at steering inputs −0.75 and −0.625. The conservative trial clears those poses.

## Sleeve and cuff follow-up at 1a1fa57

See the [wardrobe import log](../../../docs/assets/WARDROBE_FIT_LESSONS.md) for the measured results and a template for incoming assets. The hub BRZ driver adjusts forearm roll and the release path for the bound flared vest and loose shirt combinations. Full grip stays fixed. The shirt tie and sleeve clear the tested door windows. At that revision the hand still intersected the panel near the handle.

Each private run writes a `*.door.json` summary alongside the detailed pose JSON. For each layer, `contactFrames` counts a frame once even if several meshes touch multiple panels. The inclusive 60 Hz `ranges` locate each burst. `peakTick` is the first frame with the highest combined triangle count. A measured clear layer has zero contact frames and a null peak tick. The idle row stores the measured mesh-to-layer map and panel names in `doorCoverage`. Original surface pairs remain in the detailed trace for diagnosis.

## Hand clearance on the conservative vests at 757b65e

Rook now holds his wrists about 49 mm farther out at rest when Vest 04 or Vest 05 is bound and visible. The hub BRZ driver also angles his wrist away from the closed panel, then relaxes it during the pull. The change leaves finger curls, gait clips, other outfits, source geometry and textures intact. The normal and conservative vests both use this animation. No offline cloth adjustment is needed for the following skin result.

The private replay used the Rook and BRZ meshes at 60 Hz. Each cell counts frames with at least one exposed-body intersection. The previous pose uses the arm directions from 12a0752 on the same #538 garments.

| Conservative vest | Motion | Samples | Previous pose | Revised pose |
| --- | --- | ---: | ---: | ---: |
| 04 | Entry | 343 | 15 | 0 |
| 04 | Exit | 349 | 11 | 0 |
| 05 | Entry | 343 | 74 | 0 |
| 05 | Exit | 349 | 151 | 0 |

The approved source vests also cleared these frames with the revised pose. Each trial transition row contains a `skin` array covering the ticks since the previous row, including the current tick. Its `source` and `trial` fields count intersecting triangle pairs with all exposed skin sections, including `Rook_BODY_Visible`. The validator checks consecutive ticks, endpoints, integer counts and agreement with the wider garment scan. A valid trace can still contain clipping. Inspect nonzero counts before approving any candidate.

- Across 18 full-grip samples the middle knuckle stayed within 0.1 mm of the moving handle. The left wrist stayed at least 326 mm from the spine axis over the 76 reach samples. These measurements do not establish fingertip clearance from the paint.
- The matching shirts still met the door in 20 of 52 opening frames for Vest 04 and 3 for Vest 05. The 53 closing frames were clear. The cuffs and long ties require visual review.
- Neither vest intersected exposed skin during the sampled walk, run, sitting or steering. Vest 05 still touched skin in four of eight crouch probes. The rear panels, thigh slits, shoulder edges, harness, belt and Chevron hair overlap remain open. Keep all three revisions private.

Run `node --test tests/hub-character-motion.test.mjs tests/hub-vehicle-transition.test.mjs` from the frontend directory for the public movement checks. The fixture layers test pose selection, planted feet, grip, cancellation and parked transforms. The private replay below is necessary to measure actual clothing.

## BRZ driver animation follow-up

The world entry used to turn through the forward driving direction while reaching to the side. In the original 60 Hz Rook trace the wrist passed within 16 mm of the vertical axis through the lower spine. The knuckle missed the moving handle by up to 226 mm during full grip.

The hub BRZ driver now turns directly toward the exterior handle, bends about the reaching shoulder and follows the panel with planted feet through the pull. The wrist moves on an outward arc. The handoff to and from the wheel uses two actor-local targets before the rim comes within reach. Shared cockpit placement now converts a copy of the car-local hip point into parent coordinates so later tuck calculations retain their original frame.

The private runner records 76 exterior reach samples at 60 Hz in the entry rows. Each sample includes the knuckle-to-handle distance, horizontal distance to the spine axis, and world-space foot positions. Check ticks 68–85 for full grip and 68–114 for foot movement. A joint distance is only a guard against gross crossings. Review the actual cloth separately, including the back of the collar and the slits over the thighs. The car is visible in additional entry views at 1.2, 1.4 and 2.4 seconds.

During the opening pull the driver raises his head as the window passes and angles his wrist away from the panel. On exit he releases the glass after the first push and shifts his weight back over the planted feet while the trailing edge of the door passes his hips. Only the hub BRZ driver uses these adjustments. The public regression checks the release, maximum foot movement of 1 mm during the close and the return to the standing stance.

The private reviewer also samples the actual indexed meshes under the driver door pivot at 60 Hz during opening (ticks 59–110) and closing (256–308). Each transition row stores the intervening frames under `door`. Each frame lists only nonzero triangle counts by worn surface and moving panel. An empty `pairs` object means the tested surfaces were clear at that tick. Intentional hand contact with the handle still counts. The test excludes the hidden body, optional harness and spare base belt. Check the raw trial and the offline preview separately. Neither window covers the full opening or closing sequence.

The public regression replays both fixture rigs with the car at the origin and again translated and rotated. It checks at least 18 cm of horizontal arm clearance from the spine axis, less than 1 cm of grip error, less than 1 mm of supporting foot movement, hand laterality during seating, and cancellation. Run it from the frontend directory with `node --test tests/hub-vehicle-transition.test.mjs tests/garage-entry.test.mjs`.

## Earlier fit baseline at daa8b28

The following figures and visual observations precede the driver animation correction. They remain here for comparison.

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

The runner uses the prepared Rook actor, the matching medieval presets, measured hub gait clips, driver seat, steering and BRZ door rig. It samples idle once, walk and run 16 times each, a 36 cm planted-foot crouch probe eight times, sitting once, steering 17 times from −1 to +1, and each transition 30 times. The full garment comparison samples every 0.2 seconds plus the endpoint. The two vest skin traces cover every 60 Hz transition tick. Panel and reach traces use the shorter windows described above. This branch lacks a standalone crouch clip. The probe uses the game pose compiler and does not establish gameplay crouch clearance.

For each sample, the runner skins the vertices into world coordinates, refits triangle trees and measures surface intersections. It compares the approved source on the same skeleton with the trial. In a separate pass the preview deforms copies of the vest and matching shirt around the upper arms, lap and hands. These corrections depend on pose and cannot be baked into a single static vest. Preview display copies use recomputed normals. Authored models, textures, weights and animations stay intact.

The new private gorget only shortens the raised portion above 1.55 m by 30% of the excess height (maximum movement about 18.2 mm). The reimported GLB preserved all non-position binary ranges and had no newly flipped or degenerate faces across 4,789 triangles. Position bounds are updated. Its original normals still need material review.

The original directional-light views hide the car to expose the clothing. Before release, correct the remaining breaks, test the actual crouch when available, inspect continuous motion and intermediate steering, check the visible BRZ seat, wheel and door, and repeat under garage lighting on physical devices. Recheck alternate hair and layer combinations. No release or staging activation is authorized by these results.
