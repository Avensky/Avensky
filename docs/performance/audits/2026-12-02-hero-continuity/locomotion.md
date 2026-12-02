# Hero locomotion continuity — December 2, 2026

Baseline: `1191f88dd01559204cb7ecf13b040d0e3394210c`.
This pass fixes three observed coordination errors on the existing rigs. It
does not replace their motion set with imported animation or alter model bytes.

## Findings and changes

**Garage walking moved the hand forward with the same-side foot.**
`garageWalk` drives Casual Walk, Walk to the Mark and Sideways Check. Its
counter-swing sign was reversed. The fix reverses that phase sign while
preserving the existing foot placements, travel, turn, timing and arm amplitude.
The shoulder/torso counter-rotation now follows the corrected swing.

**Running had a discontinuous pelvis target at each toe-off.**
The support branch ended at a negative height while the flight branch began
at zero. The leg-reach ceiling hid only part of the discontinuity. The fix
joins both branches at the same height and vertical velocity, deriving the
flight arc from the existing support arc and its shorter interval. Existing
leg reach, support timing, foot roll and arm clearance remain in place.

**World cadence used a different frame from the visible actor.**
`HubAvatar` smooths the displayed feet and yaw, but locomotion previously used
the latest server speed and heading. At the first 60 Hz walking frame in the
deterministic smoothing example, the body moves at about 0.57 m/s while that
snapshot already says 2.45 m/s. On the first stopped frame, the body still
moves at about 1.88 m/s while the snapshot says zero.

An optional presentation frame now supplies the displayed feet/yaw to the
motion sampler. It derives horizontal speed from real elapsed time, leaves
network state untouched and ignores vertical jumping. Initial samples,
discontinuous relocations and pauses of at least 0.5 seconds establish a new
origin. Scripted vehicle approach still uses its explicit animation input.
The existing in-place hero preview advances a fixture actor and recenters its
inspection stage, so it exercises the displayed-motion path too.

## Reproducible real-asset evidence

The before and after reports are [locomotion-before.json](locomotion-before.json)
and [locomotion-after.json](locomotion-after.json). Each records source hashes,
the exact unchanged GLB hashes, Node and browser versions. The browser used
Chromium 158.0.8127.0 with software WebGL, not phone GPU hardware.

| Existing hero | Toe-off height difference before | After |
| --- | ---: | ---: |
| Vesper / saved ID `mara-vega` | 19.105 mm | 0.000590 mm |
| Rook / saved ID `jules-okafor` | 45.045 mm | 0.000604 mm |

These differences sample the generated trajectory at phase 0.32 ± 0.000001.
The second toe-off at phase 0.82 gives the same result. This isolates the
source discontinuity; production evaluates the existing 64-key fitted clips,
which previously spread that discontinuity over a short interpolation span.

The integrated gate exposed an older assertion that required more than 80 mm
of vertical root range. It used the former toe-off snap as part of that range,
so it was not evidence of a valid flight interval. The replacement checks
bounded pelvis travel, absorption during support, and both ankle and ball
markers lifting above their own standing planes. A raised heel with a planted
ball does not count as flight.

An additional 120 Hz diagnostic sampled the settled live mixer on both the
shipped rig fixtures and actual GLBs. In 240 measured GLB samples, Vesper had
172 support samples and 59 samples with both feet more than 20 mm clear;
Rook had 171 and 61 respectively. Maximum simultaneous clearance was 90.2 mm
and 93.2 mm. These independent geometric measurements are in
[locomotion-support-flight.json](locomotion-support-flight.json); they measure
bone markers relative to standing, not full shoe-surface terrain contact.

Garage measurements sample the actual retargeted wrists and ankles during
the first two straight steps. The mean product of left-minus-right wrist
forward offset and left-minus-right ankle forward offset is shown in m².
Positive means same-side motion; negative means opposing motion.

| Hero | Emote | Before | After |
| --- | --- | ---: | ---: |
| Vesper | Casual Walk | +0.009406 | −0.009427 |
| Vesper | Walk to the Mark | +0.013110 | −0.013219 |
| Vesper | Sideways Check | +0.008946 | −0.008959 |
| Rook | Casual Walk | +0.012149 | −0.012176 |
| Rook | Walk to the Mark | +0.016944 | −0.017035 |
| Rook | Sideways Check | +0.011972 | −0.011987 |

The actual Vesper portrait GLB and Rook source GLB were rendered before and
after at matching camera angles and phases. Local inspection checked the
opposite arm/leg pose in garage walking, the two running samples on either
side of toe-off, and unchanged brisk-walk poses. The licensed-model images
remain outside the repository. No new binary assets or rendered character
images are published by this audit.

## Commands

From `frontend/`, with the two existing hero GLBs materialized and Playwright
plus a Chromium executable installed:

```sh
AVENSKY_LOCAL_HUB_PREVIEW=1 node scripts/audit-hub-locomotion.mjs --baseline 1191f88 --output ../docs/performance/audits/2026-12-02-hero-continuity/locomotion-before.json
AVENSKY_LOCAL_HUB_PREVIEW=1 node scripts/audit-hub-locomotion.mjs --output ../docs/performance/audits/2026-12-02-hero-continuity/locomotion-after.json
```

Use `PLAYWRIGHT_MODULE_PATH`, `CHROMIUM_EXECUTABLE_PATH` and
`CHROMIUM_ARGS_JSON` for a separately provisioned runner. An optional
`--screenshots /tmp/private-hero-review` writes deterministic inspection
images outside the repository. `--capture garage` limits those images to
garage walking; all numerical measurements still run. Both baseline and
candidate browser commands above completed successfully, without page errors.

Focused regressions:

```sh
node --test --test-concurrency=1 tests/hub-motion-presentation.test.mjs tests/garage-walk-motion.test.mjs tests/hub-gait.test.mjs tests/hub-character-motion.test.mjs
```

The four standalone presentation-sampler tests passed. The integration gate
records the real-rig, surface-clearance and motion suites separately; do not
infer their result from the standalone sampler pass or the rendered poses.

## Remaining visual work and limits

The existing motion is still a procedural fitted gait. These fixes address
specific coordination defects rather than approving every animation, outfit
or camera angle. The long stock skirt still shows strong leg-driven folds
during running; changing gait amplitude to conceal that would not establish
a correct garment fit. A future authored donor pass should follow the
compatible-rig and provenance process in `docs/CHARACTER_MOVEMENT.md`.

The captures are deterministic real-asset poses, not a live multiplayer
session, continuous video, physical-controller test, phone performance result
or full slope/step-contact audit. Displayed-motion integration is covered by
focused code checks; its live network and physical-device feel still needs
the normal staging playtest.
