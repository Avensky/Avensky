# Dorian and Vesper movement review

## Review record · December 10, 2026

| Motion | Rig and outfit | Decision |
| --- | --- | --- |
| Forward walk, 1.05 m/s | Dorian in Race Crew and Vesper in Shop Crew | Keep the fitted walk. Check the last step into idle whenever the upper body changes. |
| Layered skirt during the walk | Vesper in Shop Crew at `f8d0809` | **Provisional pass.** Keep the standing flare, separate overlapping panels and visible blue-grey ruffle. Recheck the high-speed silhouette in profile. |
| Forward walk in trousers | Vesper in Ribbon flares, pants-04 | Keep the raised-foot clearance adjustment. Check the inside cuffs from behind. |
| Brisk jog, 2.45 m/s, and sprint, 5.15 m/s | Dorian in Race Crew, Vesper in Shop Crew and Ribbon flares | Visually approved at `88673a4`. Use these as the baseline for parkour. |
| Running turns, braking, two-hand rail vault and recovery | Dorian in Race Crew, Vesper in Shop Crew and Ribbon flares | Candidate on PR #541. Check the brace, trailing leg, first step after landing and the last step into idle. |
| Slow and fast backpedal | Dorian and Vesper | Existing reverse clips retained. Check the change of direction separately from forward motion. |

Dorian and Rook share a saved career. Select the rig by its animation rig name.
Rook remains the procedural comparison and fallback. Keep the server in control
of travel, heading, collisions and traversal. The mixer follows displayed distance.

## Fixes to carry forward

| What showed up | What fixed it | What to inspect next time |
| --- | --- | --- |
| Hunched walk and a posture change at idle | Correct the average chest and gaze tilt while keeping nods and turns. | Watch the head from the side through acceleration and the last two steps. |
| Vesper's stance and arm swing felt too broad | Shorten her walk cycle distance, narrow the stance and soften the arms. Keep hip drop tied to the free leg. | Check the supporting foot from the front. Keep Dorian's fit independent. |
| Trouser cuffs touched in passing | Move only the raised foot out on the Ribbon flares. | Check both garment resolutions. Never widen the planted track to solve a passing-foot issue. |
| Long steps split the dress or showed only the lining | Move the skirt and lining together in pelvis space with knee and heel clearance. Keep the whole waistband on its authored row of weights. | Check both heel strikes, toe-off and fast reverse steps. The ruffle should stay below the outer hem. |
| Bright streaks looked like tears | Correct the lighting on inward pleat faces and retain the weave direction. | Orbit under a rim light. Check actual triangle intersections separately. |
| The fix flattened the overlapping flaps | Preserve fold depth and shade tucked faces. Reduce horizontal travel on wider folds only. | Compare resting and moving profiles. Pulling the lining in equally brought back heel clipping. |
| Raw jog and sprint leaned and twisted too far | Use the source rhythm with a smaller chest pitch and a steadier gaze. Time arm drive to the opposite knee. | Compare shoulders and wrists at the same travel speed and camera angle. |
| Sprint hand and heel caught the skirt | Open the low arm arc to clear the waist. Keep the tested skirt hip rotation and ankle path and soften the extra shoe pitch. | Inspect the moving skirt as well as the isolated clip. Check both hands and the trailing heel through pace changes. |

## Repeating the comparison

Use the [motion source and local preview instructions](../../frontend/previews/README.md).
The two new loops use Quaternius `Jog_Fwd_Loop` and `Sprint_Loop`. The bake
samples arm and forearm swing, chest pitch and twist, pelvic roll and shoe
pitch. The game retains its own stance, toe-off, stride length and flight
timing. The brisk pace retains continuous support. Only the sprint has flight.

Compare with `f8d0809` at the same speed. Start at 1.05 m/s, move through
2.45 and 5.15 m/s, then return to a walk and idle. Check both profiles and
a front three-quarter view. Look for a reaching leading foot, a delayed arm,
a wrist snap or a sudden head tilt at either change of pace.

- Run `AVENSKY_REQUIRE_DORIAN=1 node --test tests/hub-gait.test.mjs tests/humanoid-motion.test.mjs` from `frontend/` with the real rigs installed.
- In the 672-frame local transition check at 60 Hz, Vesper's two skirt layers, exposed legs and shoes stayed clear. The ruffle reveal ranged from 5.4 to 8.1 cm. The smallest sampled hand clearance against the moving skirt was 4.8 cm using a 35 mm hand capsule.
- The Ribbon flares showed no cuff contacts on either the garage or mobile mesh during the same speed changes. The smaller measured gap was about 2.6 mm on the mobile mesh. Recheck it before changing lateral foot travel.
- These checks cover the named rigs, outfits and sampled poses. Physical phone playback, slopes, live multiplayer and other garments remain separate checks.

## First parkour pass

Compare against `88673a4`. Run two bends in opposite directions, slow from
5.15 to 2.45 m/s, then replay a rail 89 cm high with its front 59 cm ahead.
Follow the server's 22 ticks up, 25 across and 23 down at 60 Hz, covering
1.62 m. Resume running, then stop. This is a local animation replay. It
does not test entry into a live world.

- **Bends and braking.** The two rigs lean into a running turn and look ahead.
  Compare a short and a longer speed average to keep packet timing from
  triggering a crouch. Lower the hips against the current ankle targets.
- **Rail release.** The previous pose held both arms straight ahead. Keep
  both palms on the brace, then counter the lead knee with the opposite
  arm. The trailing shoe passes underneath before the feet open for landing.
  Use the displayed rise for the brace, knees and cloth between snapshots.
- **Landing.** A successful vault skips free fall. Start the recovery only
  on confirmed ground after descent. Interruptions discard the pending
  recovery. A subsequent fall uses its own vertical speed.
- **Shop Crew.** Switching to the original skin on takeoff folded the
  lining through the outer skirt. Keep both layers fitted, gather the
  front during the brace and lift both hems through the tuck. Temporarily
  carry the waistband with the pelvis during the deep bend. Restore its
  authored weights on release.
- **Final stop.** The lead knee touched the lining on four frames of the
  run out. Narrow the knee bend inside the skirt and retain the sampled
  ankle position. The 396-frame local replay at 60 Hz then showed no
  intersections between the two layers, lower legs or shoes. The ruffle
  extended 6.2 to 7.9 cm below the dress. Both trouser resolutions cleared
  the cuff check. These measurements cover the 89 cm rail sequence above.
- **Limit.** A low rail 48 cm high and 34 cm ahead can already be inside
  the flared skirt on approach. Pulling the fabric inward that far caused
  knee and shoe intersections. Keep this case open for obstacle-aware
  clothing work. Keep the walking silhouette and server limits intact.

Repeat the real mesh checks from `frontend/` with
`AVENSKY_REQUIRE_DORIAN=1 node --test tests/hub-gait.test.mjs tests/hub-detailed-joints.test.mjs tests/hub-motion-presentation.test.mjs`.
The suite checks rail and garment contact, hand placement between snapshots,
interrupted landings and braking at 30, 60 and 120 Hz. The local clip
viewer can also scrub the fitted vault layers. Use the live mixer to
review the final hand solve and the landing transition.

## Running jump and ledge catch

Compare against `82d6b89`. Replay the same feet and contact samples at
60 Hz, delivering one snapshot every four ticks. Sprint at 5.15 m/s.
Jump at tick 52, catch at 80, then hold to tick 144. The example lip is
70 cm ahead and 1.35 m above the hanging feet. The confirmed landing
is 1.60 m forward and 25 mm above the roof. Repeat with a released grip
at 144 and with the lip 1.08 m away and no catch. These are controlled
replays on an isolated prop. Live multiplayer still needs review.

- **Takeoff.** Drive Dorian and Vesper's leading knee and opposite arm
  from forward gait and the reported vertical speed. Keep the standing
  jump, backward jump and already falling poses separate.
- **Catch.** The smoothed avatar may still be moving toward the wall.
  A full hip dip at long reach pulled the fingertips below the lip.
  Limit the drop until the shoulders are close enough, shift the load
  between sides and solve the fingers against the measured top last.
- **Pull-up.** The server goes directly from measured hang to supported
  feet on the roof. A straight line between those positions cut through
  the edge. Lift first, then step over and settle. Shorten the settle
  during a run-out. Cancel on release, lost support, gaps or relocation.
- **Clothing.** Keep both skirt layers fitted in the air. Support the
  waistband through the press, then ease the folds out as the lead knee
  rises. Too much gathering exposed the lining and caught a shoe. Moving
  forward before halfway let the hem touch the wall for one frame.
  Recheck Ribbon Flares on garage and mobile meshes as well as Shop Crew.

Run `node --test tests/hub-ledge-hang.test.mjs` for the display path
at 30, 60 and 120 Hz. The detailed joint suite above checks the palms,
fingers, loaded hips and ankle clearance in a rotated coordinate frame.
The private dress replay sampled 216 frames per outcome with no detected
outer skirt crossings, lower skirt/lining intersections or ledge hits.
The previous close, low rail limitation remains open.

## Sideways ledge travel and corner transfers

The shimmy follows distance along the displayed wall. Each hand advances
28 cm while the other supports the body. Reversing retraces the exchange.
At a stop the lifted palm settles without restarting the cycle. During a
corner the server supplies a direction and facing but no measured palm
target. The character reaches through the turn and plants again once a
new top is measured. A stationary inside pivot uses the same reach.

From `frontend`, run `node --test tests/hub-corner-transfer.test.mjs
tests/hub-ledge-hang.test.mjs tests/hub-detailed-joints.test.mjs`.
The Vesper and Rook skeletons traverse a 70 cm reach in both directions
at 30, 60 and 120 Hz. The replay checks that the supporting palm moves
less than 6 mm, the free hand lifts at least 4 cm, both hands return to
the new lip and the next confirmed roof starts a pull-up. Separate
samples cover a stop, reversal, yaw wrap, release and relocation. Also
replay 15 Hz packets at 120 Hz with 63, 70 and 85 cm reaches. At the
widest grip the supporting elbow needs some bend to avoid a brief slip
when the rotation limit engages during a hand exchange.

## Airborne parkour

The server owns all movement. The existing Jump, Run and movement
controls work on keyboard, controller and touch.

| Action | How to try it | What stops it |
| --- | --- | --- |
| Wall run | Sprint forward beside a solid wall, then jump parallel to it. Keep running. | The run lasts at most half a second. Losing the wall, running into an obstacle or releasing Run ends it. |
| Kick away | Press Jump again during the run. | Only one kick can follow a wall run. The next jump needs ground support. |
| Sideways leap | Hold Jump at a ledge, add Run and move sideways toward another supported section. Keep holding Jump to catch. | This first version checks a 1.75 m sideways arc between nearby ledges. Missing support or an obstruction prevents launch. Release in flight to miss the catch. |
| Wall rest and descent | Hold Jump against the wall, then stop or move down. | Limb cadence follows visible height change. |
| Drop and hard landing | Release a grip above a dry platform. | Water, a renewed grip and death each take priority. Impact speed determines how deeply the body braces. |

The six left/right airborne clips plus wall hold, downclimb, grip release
and heavy landing are contextual motions. Saved wardrobe choices and emote
IDs stay unchanged. An ankle target follows the server's measured wall
distance. A missed catch never adds a second automatic rescue.

Run `cargo test --locked --manifest-path avenlab-server/Cargo.toml hub::parkour`.
From `frontend`, run `node --test tests/hub-wall-climbing.test.mjs
tests/hub-detailed-joints.test.mjs tests/hub-movement-controls.test.mjs
tests/animation-catalog.test.mjs`. The ankle check samples both sides at
30, 60 and 120 Hz on the public rigs. Shoe mesh clearance and dressed
motion still need separate inspection.

## Next review

Check Dorian in Race Crew and Vesper in both outfits through the entire
route, including a blocked corner and a release on each side. Inspect
the hem and knee during the pivot, the first new grip and the second
pull-up. Corner clearance, the low rail, live multiplayer and physical
device performance still need visual review.
