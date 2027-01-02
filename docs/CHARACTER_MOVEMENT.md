# Character movement and animation intake

This guide owns the on-foot movement and vehicle-transition contract. Use it
with [the staging world guide](STAGING_OPEN_WORLD.md),
[character creation](CHARACTER_CREATION_PLAN.md), and
[asset clearance](ASSET_CLEARANCE.md). Keep the equipped hero, stable career,
server movement authority, and shared-world interactions together.

## Required player experience

- The camera follows behind the character. Looking around temporarily changes
  the view without silently changing what forward means.
- Forward follows the character's facing. Releasing a turn while continuing
  forward keeps the new direction; holding backward cannot flip facing every
  frame.
- Walking and running have a discoverable control on keyboard, controller,
  and touch. Analog input can vary pace. An animation's speed follows resolved
  movement, so pushing against a wall does not keep playing a full-speed stride.
- Getting out visibly opens the supported car's real door, turns from the
  seat, places the feet, stands clear of the sill, and closes the door before
  ordinary walking begins. Getting back in uses the same measured anchors.
- Nearby players see the same accepted transition. Rejection, disconnect,
  world change, or an obstructed vehicle must leave a recoverable actor and
  vehicle state.

## Movement and camera ownership

Keep character heading separate from camera orbit. The server owns the final
position, grounded state, speed and facing. Character-relative steering and
forward/backward motion need a bounded facing intent; a freely orbiting camera
must not become that intent. Preserve the legacy movement packet behavior for
peers that omit any new optional field.

The camera follows confirmed facing with smooth, bounded recovery after a look
gesture. Retract its eye at nearby solid scenery instead of moving through a
wall. The actor and the camera must not chase each other's yaw in a feedback
loop. Do not rebuild a character or React tree on each movement packet.

During an accepted local vehicle handoff, exclude only that player's active
transition car from camera obstruction: the camera's target starts inside its
cabin. Other players' cars, walls and ordinary parked cars still block the
camera. Publish that exclusion before the camera's frame update.

Pause, overlays, hidden tabs, device release and world transitions all have one
foreground input owner. A walk/run toggle must not leave a parked car receiving
movement or a hidden character continuing to run. Existing driving brake,
e-brake, camera and interaction bindings belong to
[Driving Controls](DRIVING_CONTROLS.md).

## A walking structure to evaluate

Treat the gait as contacts and weight transfer, rather than two independent
leg swings:

1. **Contact:** the leading foot reaches the floor while the rear leg finishes
   supporting the body.
2. **Weight acceptance:** the pelvis settles slightly and the leading knee
   accepts weight.
3. **Support and passing:** the stance foot stays planted in the world as the
   body passes over it; the free foot clears the floor.
4. **Push-off and recovery:** the rear foot rolls through its forefoot, leaves
   the floor, and recovers for the next contact.

Use opposite arm and leg timing, a small pelvis/torso counterrotation, and
relaxed elbow bend. Hands need clearance from the moving thigh and the actual
clothing envelope throughout the cycle, including blended and backward poses.
Do not obtain clearance by swinging the arms into an exaggerated wide stance.
These are art and engineering acceptance targets, not a biomechanics simulation.

Calibrate stride distance and cadence together. A loop with a short step cannot
represent a fast actor merely by increasing its blend weight. The current
normal and running server limits are 2.45 and 5.15 metres per second; the upper
normal pace should therefore read as a brisk walk. Slower analog input needs a
slower gait. Running needs a different support/swing structure and a clear
flight interval, not only a faster walking clip.

Keep horizontal travel in the authoritative actor transform. Bone animation
can move the pelvis and feet locally, but must not add a second simulation of
world travel. A future captured clip may retain its original root trajectory
as calibration metadata while runtime locomotion uses an in-place version.

### Current native gait validation

The current [gait controller](../frontend/src/game/hub/hubCharacterMotion.ts)
and [contact curves](../frontend/src/game/hub/hubGait.ts) use the existing Rook
and Vesper rigs, with no imported motion-capture files. Validation covers these
two 88-joint rigs in their stock clothing on level ground. The
[surface/contact tests](../frontend/tests/hub-gait.test.mjs) load the actual
existing GLBs; the [motion tests](../frontend/tests/hub-character-motion.test.mjs)
exercise both exported skeletons, forward/backward resolved speeds, gestures
and the immediate standing reset used by vehicle handoffs.

Executed from `frontend/` in the feature worktree:

```sh
node --test --test-concurrency=1 tests/hub-gait.test.mjs tests/hub-character-motion.test.mjs
npx eslint src/game/hub/hubCharacterMotion.ts src/game/hub/hubGait.ts src/game/characters/garageEmotes.ts
```

The tests passed **9/9, with no skips**, with both real GLBs materialized; focused
lint and repository `git diff --check` also passed. The surface checks sample
48 poses per gait. Hand clearance uses a 35 mm capsule around the wrist/finger
segment, leg capsules, and closest points on the posed stock-skirt triangles.

| Measured check | Recorded result and bound |
| --- | --- |
| Minimum hand–leg capsule gap per rig/pose cycle | 22.7–169.2 mm across standing, slow/brisk walk, run and reverse run; required minimum 10 mm |
| Vesper minimum hand–stock-skirt gap per pose cycle | 7.3–63.6 mm; required minimum 5 mm |
| Central-stance ankle drift at calibrated travel speed | Approximately 0.1 mm or less in the recorded samples; regression gate below 15 mm |
| Forward/backward brisk and run playback | 95th-percentile detected flat-contact slip below 0.18 m/s at 2.45 and 5.15 m/s |

The checks also prove opposing arm/leg timing, recovery knee flexion,
forefoot roll, bounded arm span, no added horizontal root travel, and unchanged
legacy retargeter track sets when the optional pelvis/toe fields are absent.
These measurements do not certify all fitted outfits, skirts or high heels,
terrain contacts, live multiplayer presentation, or physical-phone performance.
Next priorities are per-foot terrain adaptation and licensed captured natural
stop/turn clips, retargeted and checked on the same rigs before broader rollout.

## Vehicle transitions

The implemented articulated world handoff covers the BRZ and Camaro. At the
world's 60 Hz simulation rate, exit and door close take 5.8 seconds; approach,
entry and door close take 5.7 seconds. These are authoritative simulation
durations; a debug server missing its real-time tick budget runs more slowly.
Other supported walking vehicles retain their existing safe handoff. Local
preparation waits for the current dressed hero and real door rig, with a
cancellable 15-second bound; a retained older hero is not proof that its
replacement is ready.

Use real seat, steering, sill, door hinge and final standing measurements for
each supported vehicle. A low coupe and a tall SUV cannot share an unmodified
entry animation. Mirror or retarget a clip only after checking both door sides
on the actual rig and mesh.

The server must approve the stationary vehicle and clear exit/entry side before
presentation begins. It owns the transition identity, duration and completion;
clients cannot grant walking, move a car through a locked transition, or finish
early by skipping an animation. A late observer samples the current phase
instead of replaying the beginning. Disconnect/reconnect cancels choreography
and restores a coherent outside standing actor; it does not replay a stale
vehicle interaction.

The animation and the moving door sample the same phase. During the handoff,
one renderer owns the actor and one owns the vehicle: avoid duplicate seated
drivers, duplicated body panels or a full hero appearing twice. Release mixers
and temporary articulated vehicle clones without disposing cached source assets.

Animation support is narrower than walking support until each vehicle is
checked. Keep an honest fallback for an unprepared door model instead of
animating an unrelated panel or claiming that every vehicle is fitted.

### Left-hand driver entry

For a normal left-side wheel station (positive vehicle X, without a passenger
seat override), the exterior opening uses the left hand even when the approach
ends ahead of the handle. The shared cockpit owns this choice for garage
boarding and world entry. Both use absolute-phase playback. If the driver
door is blocked and the server selects the BRZ passenger door, the right
hand reaches the latch before returning to the passenger rest pose. The
existing cross-cabin motion handles the final move into the driver's seat.

Both cars hold the handle throughout 0.47–0.78 seconds after the approach.
The Camaro releases by 1.14 seconds and steps in at 1.25. The BRZ holds
through 0.80 seconds, releases by 1.43 and steps in at 1.48. Door anchors,
opening angles and authoritative durations are unchanged.

The source-safe world regression uses the shipped stripped skeletons and
simplified named vehicle panels. At the 0.74-second opening sample, the
unchanged `543382d` baseline has these reach limits:

| Fixture | Arm span | Shoulder to wrist target | Knuckle to handle gap |
| --- | ---: | ---: | ---: |
| BRZ / Vesper | 0.466435 m | 0.416847 m | below 0.000001 m |
| BRZ / Rook | 0.566325 m | 0.575704 m | 0.009479 m |
| Camaro / Vesper | 0.466435 m | 0.506550 m | 0.040216 m |
| Camaro / Rook | 0.566325 m | 0.655879 m | 0.089654 m |

The Camaro now fits the body turn to the distance between the standing
driver and the closed handle. The hips move back and down while the torso
leans toward the latch, then rises with the opening panel. The left arm
blends from rest to the solved pose and back. The other hand, arm length,
planted ankle targets and timed support step keep their existing roles.
The fit applies only to closed-door driver entry at the Camaro station.

At the server's 1.60 m lateral stance, the world regression samples the
Camaro every 10 ms from 0 to 1.25 seconds. Both stripped rigs must stay
within 1 mm of the moving handle at all 32 full-grip samples. The sweep
also checks both feet, arm length, opposite hand separation and continuity
of the upper arm, elbow and wrist. Late samples at 0.31, 0.74 and 0.98
seconds must still agree with sequential playback.

The BRZ world stance is 1.44 m from the centerline on either side. The
hips lower and move back as the gap to the closed latch increases. The
garage approach already ends farther behind the door and closer to its
side, so the additional shift fades out there. The world test samples
both doors at 30, 60 and 120 Hz, including the exact grip endpoints. It
checks 1 mm contact and foot placement, bounds wrist, head and shoulder
speeds, and compares a fresh 0.635-second observation before cancellation.
Keep the separate garage approach and interior pull tests.

Review torso and sleeve clearance, the speed of the reach and release,
and the complete boarding motion on dressed models and physical devices.
Contact and per-sample motion bounds alone cannot establish visual quality.

## Resources worth evaluating

Checked against the publishers' pages on December 1, 2026. A library appearing
here does not mean its files have been imported, fitted, purchased or published.

| Resource | Why it is useful here | Intake decision |
| --- | --- | --- |
| [Quaternius Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html) / [downloads](https://quaternius.itch.io/universal-animation-library) | Humanoid locomotion with directional movement, jog and sprint; FBX/GLB exports and both root-motion and in-place variants. The pack page lists CC0. | First donor to evaluate for a reusable public-project pipeline. The Standard download is free; the complete Pro and Source editions are paid. Inspect the included license and exact clips. It is an authored animation library, not a claim of human motion capture. |
| [Adobe Mixamo](https://www.mixamo.com/) / [official FAQ](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html) | A convenient source for comparing humanoid locomotion. Adobe's FAQ allows royalty-free personal and commercial game use and says an Adobe ID is required. | Evaluate a small matching idle/walk/jog/run set. Retarget to the existing rigs; do not replace their skeletons or upload licensed character source files without the appropriate rights. Keep source downloads in the established asset intake path. |
| [Reallusion: Motions for Vehicle Interactions](https://marketplace.reallusion.com/studio-mocap-vehicle-interactions) | Authored vehicle scenarios include SUV and pickup entry/exit, with FBX/BVH export described by the publisher. | Useful visual and fitting candidate, especially for vehicle-specific contacts. Confirm browser delivery and customization rights before buying/importing: the [current EULA](https://www.reallusion.com/Content/EULA/EULA.htm) requires protected application packaging and restricts character-generation/creation-tool use. A royalty-free label alone does not resolve those conditions. |
| [CMU Graphics Lab Motion Capture Database](https://mocap.cs.cmu.edu/) / [FAQ](https://mocap.cs.cmu.edu/faqs.php) | Recorded human locomotion and a useful reference for contact timing and weight transfer. The site permits inclusion in commercial products while prohibiting direct resale of the data. | Reference or a small cleaned retargeting pilot. The original ASF/AMC data and externally converted BVH versions require format/quality checks; the university does not certify the external conversions. |

Quaternius' download page currently lists Pro at US$9.99 and Source at US$14.99.
Prices and terms can change; verify the chosen edition at purchase. No purchase
is required to evaluate its free Standard edition.

## Small donor-clip pilot

Start with one compatible set, on both Rook and Vesper:

- Idle, forward walk and backward walk.
- Brisk walk or jog, run, and a stop from movement.
- Left/right turns or pivots, with a clean return to idle.
- A separate low-car exit and close-door sequence with known contact markers;
  add entry, the other door side, and taller cars after the first fit passes.

Prefer clips from the same performer/set where possible so proportions, energy
and contact timing blend consistently. Review the character in the actual game
lighting and clothes before expanding the catalog.

## Import pipeline

1. **Record provenance.** Save source URL, edition, license/permission, download
   revision, hashes and clip names. Follow the existing public/private asset
   boundary; a converted file has not acquired a new license.
2. **Preserve the shipped rigs.** Map the donor's rest pose and bone axes to the
   existing 88-joint skeletons. Check units, forward axis, left/right, hip height
   and scale without changing saved character or wardrobe IDs.
3. **Retarget offline.** Bake the motion onto the actual skeleton. Inspect
   hands, knees, toes, shoulder twist, skinning, hair and clothing on both rigs.
4. **Mark contacts and distance.** Record left/right foot plants, source cycle
   duration, travelled distance, turns, and vehicle hand/foot contact events.
   Produce an in-place locomotion clip without discarding that calibration.
5. **Export named clips.** Use bounded baked bone tracks, remove redundant keys,
   and retain the supported face/wardrobe rig. Blender's
   [glTF animation export](https://docs.blender.org/manual/en/latest/addons/import_export/scene_gltf2.html)
   supports named actions; check the exporter mode for the installed version.
6. **Blend by confirmed movement.** Reuse one prepared actor and mixer. Match
   cadence to resolved speed, phase-align compatible loops, and recover cleanly
   to idle on stopping, collision or loss of input.
7. **Adapt contacts sparingly.** Use bounded foot/hand corrections for floor or
   handle contacts. A runtime solver should refine a good donor, rather than
   reconstructing every frame from scratch on a phone.
8. **Prove the increment.** Record actual code tests, rendered inspection, live
   observer behavior and physical-device performance separately. Promote only
   the clips/vehicle combinations that were checked.

## Required regression scenarios

- Hold forward+turn, release turn, and keep forward: preserve the new heading.
- Hold backward; rotate the camera; switch input devices; stop against a wall.
- Walk/run/stop on both rigs; inspect stance foot drift, knee direction, arm
  clearance and loop/blend continuity from front, side and rear.
- Exit and enter each fitted side of a supported car at several world yaws.
- Reject a moving, tilted, obstructed, unowned or unreachable vehicle safely.
- Interrupt during each transition phase through disconnect/world change;
  restore one actor, closed/restored doors, and a coherent movement mode.
- Observe from another client, including joining after a transition started.
- Exercise phone portrait/landscape and controller controls. Measure real
  physical-phone frame time separately from headless browser tests.

New purchased/captured clips and all-outfit clearance remain separate approval
and validation work. A passing stock-rig preview does not certify every fitted
skirt, heel, sleeve, hair style or future character model.

### Recorded integration checks

The initial frontend and WebGL results below were recorded on the movement
branch before integrating the quest-presentation changes from `6129784`. The
merged server result is recorded separately below. Exact current integration
checks and release status are attached to
[PR #214](https://github.com/Avensky/Avensky/pull/214).

- Full server suite: `cargo test --locked --manifest-path avenlab-server/Cargo.toml`
  passed after that integration with 412 tests passed and one ignored. The authority tests cover
  transition admission, timing, rejection, observer state and recovery; this
  is code evidence, not a connected two-player play session.
- `node --test deploy/staging-access/tech-yard.test.mjs`, with
  `AVENSKY_TEST_GAME_BIN` pointing to the built debug server, passed its real
  two-driver protocol test (one passed, none skipped). Both actors must finish
  their transition and be grounded before walking to the shared Uri turn and
  loan handoff. Only this simulation-completion wait has a 30-second wall-clock
  budget: the measured local debug process advanced about 14 ticks per second,
  below its 60 Hz target. Generic 8-second protocol waits, 12-second route legs
  and the 100-second test limit remain. This is connected server evidence, not
  two rendered clients or a physical-device performance measurement.
- The initial combined frontend gate covered the required game-boundary, menu-routing
  and pose-import suites plus gait, hero identity/rendering, movement,
  vehicle/garage handoffs, targeting, driving input, quests and contextual
  Actions: 122 passed, with no failures or skips. The local-cabin obstruction
  regression also mounts the actual R3F
  transition component and verifies that remote cars and walls still block.
- The then-current command in `.github/workflows/driving-controls.yml`, using
  `node --test --test-concurrency=1` and that workflow's test list, passed 128
  tests with no failures or skips. The shared HUD test explicitly exercises
  preparation, cancellation, late/partial readiness, a single accepted request,
  rejection recovery and the controller interaction button.
- `npm --prefix frontend run typecheck` passed. The production build command
  `VITE_DEPLOY_ENV=staging VITE_RUST_WS_URL=wss://api-staging.avensky.com/ws/ npm --prefix frontend run build -- --mode staging`
  passed; the existing large-bundle warnings remain.
- A broad changed-file ESLint sweep identified existing mixed-export rules in
  `garageInteractions.tsx` and a `useMemo` factory rule in `VehicleRoster.tsx`.
  Both findings were reproduced on `origin/main`; they are not reported as a
  passing whole-file lint gate. The new transition playback state is private
  to its committed resource, with no hook-returned object mutation.
- WebGL inspection used the installed Rook/Vesper and BRZ/Camaro GLBs. It
  checked walk/run from multiple views, exit/entry stages, both door sides,
  exterior close and the mounted production follow camera. The close pose uses
  the upper door/window surface and a bounded lean instead of a deep crouch.
- Browser interaction checks passed at 844×390, 390×844 and 320×568: touch
  controls fit, Run toggles, and Actions → Comms → Back returns correctly.
  Keyboard heading, reverse, Shift, free look and wall retraction passed;
  simulated controller L3, pause release and neutral rearming passed.

These local fixtures use a presentation timeline or movement simulator. They
do not prove live network latency, two connected players, physical controller
hardware, physical-phone frame time, every outfit, or per-foot slope contact.

## Local visual fixtures

With the existing hero and supported vehicle GLBs installed locally, run from
`frontend/`:

```sh
AVENSKY_LOCAL_HUB_PREVIEW=1 npm exec vite -- --mode staging
```

The serve-only option uses the staging gameplay feature gates with local asset
paths; it does not change a staging or production build. The fixture pages
mount no world socket and do not grant saved progress. Open:

- `/previews/hub-characters.html`: actual hero rigs, gait, gestures and appearance.
- `/previews/hub-movement.html`: actual camera, keyboard/controller/touch HUD,
  and a clearly labeled local movement simulator with wall obstructions.
- `/previews/hub-vehicle-transitions.html`: actual hero and articulated car
  components with timeline, side, model, observer and completion controls.

The BRZ uses Draco compression. If the test environment cannot reach the
decoder CDN, use its installed Three.js Draco decoder in the browser test
harness; keep the vehicle source bytes unchanged.
