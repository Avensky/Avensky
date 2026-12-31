# Human Ground Locomotion and Low-Obstacle Vault System

This milestone improves the **existing human movement and animation system** on the same separate branch as PR #541 (assisted ledge catches). It does **not** modify the San Diego–Baja map, place fences, change roads, or alter any authored geometry. The independent map-building chat owns the actual fences, canals, railings, props and collision meshes.

## Walking, running, and slow backward stepping

- Walking and brisk walking retain the accurate foot-contact model, but use slightly more natural shoulder/hip counter-rotation, improved arm reach, leg recovery and heel/toe transitions. Running retains its real short flight phase and uses fitted forward weight transfer, tighter elbows and smoother head stabilization.
- A dedicated **backWalk** gait is introduced for **slow backward movement**. It uses shorter strides, smaller arm counter-swing, a cautious backward weight shift, bent knees, visible foot lift and a forward-facing head. Slow backward walking no longer blends ordinary forward walk clips while simply reversing the playback clock.
- Forward and reverse clips use the same displayed avatar displacement to drive cadence. Backward detection is based on the actual signed movement projected onto the character's facing, **not** camera orientation or a guessed input key. Turning in place does not become a backpedal; reversing direction never rewrites world feet or server yaw.
- The human server also uses a deliberately slower **1.35 m/s backward walk** (versus 2.45 m/s forward) and **2.8 m/s backward run** (versus 5.15 m/s forward). This keeps the visible short backpedal consistent with the distance actually traveled. Fast reverse motion transitions to the pre-existing backRun gait around the slower backing run speed. Idle, gait changes, wall climbing, swimming, corner swinging, car-entry motion and fatal-fall clips keep their own ownership and priorities.
- All movements are fitted to the existing hero rig. The animation system remains paused/weight-driven and uses no expensive new avatar models or new network pose channels for backing.

## Vaulting existing low fences and rails

Press normal **Jump** while grounded and moving toward an actual, solid low rail or fence. If the barrier and landing are validated, a short physical vault is performed; otherwise the original jump/climb behavior continues.

The server requires:
- A fixed, physically colliding barrier with a near-vertical front face **34–83 cm** ahead. Shin-to-chest-height collision probes also recognize thin horizontal railings without a solid lower panel. Painted or uncollidable fences never count.
- The barrier's *same collider* must have a walkable horizontal top **48–118 cm** above the avatar's feet. A tall wall still uses the separate hand-climbing system; a small curb is not forcibly vaulted.
- Real clear headroom, no overhead roof or second obstacle, and an actual fixed, dry walkable landing at roughly the starting elevation, around **1.62 m** beyond the start. Several nearby ground support probes must agree on the height; water/voids are not valid guaranteed landings.
- A full **70-step** preflight of the entire lift-over-cross-descend Rapier capsule path, before the character begins. Each live server tick uses the same collision-swept motion and cannot exceed a small physical displacement.
- If something blocks the path or the far-side ground disappears mid-vault, the action is interrupted and ordinary gravity resumes. It cannot teleport a player through concrete or override ground/water injury and death systems.

Vaulting takes roughly **1.17 seconds**, and uses the same control across keyboard, controller and touch. The Jump button is temporarily unavailable during the handoff and the client sends neutral walking/climbing intent; a second click cannot start an extra jump. Vehicle entry and other on-foot interactions are disabled until the character reaches the verified landing.

### Animation and efficiency

The dedicated **vault** sequence times crouch, hand placement, leg tuck and foot recovery against the server's normalized progress rather than extrapolating player position. Its animation tracks **never translate the actor**. It reuses existing human skinning and plays only when an actual vault is active. The new backWalk gait similarly reuses the existing measured hero skeleton without adding characters, scenes, or model assets.

## Rail geometry-aware hand contact and leg tuck

The server now replicates read-only `vault_height` (0.48–1.18 meters above
takeoff feet) and `vault_front` (0.34–0.83 meters from the player's forward
collision probe) from the same fixed Rapier collider that approves the vault.
Both measurements are zero outside the vault. The frontend bounds-checks the
pair, rejects malformed/stale snapshots, and supplies safe fallback pose values
only if an older active-vault packet lacks both fields.

Four small precompiled near/far × low/high clips are retargeted to each
character's measured shoulder and arm length, then blended smoothly according
to the server-measured geometry. An unreachable wrist target is kept within the
skeletal reach instead of stretching the arm. Keyframes line up with the
server's 22-tick ascent, 25-tick crossing and 23-tick descent: brace on the
bar, lift the leading knee, clear the trailing leg, release the bar, and
extend the feet for landing. Animation never owns actor translation,
trajectory authority, collision overrides, or player-selected obstacle data.

## Jump takeoff, apex, falling and impact recovery

Ordinary Jump now has an independent visual sequence instead of freezing in
one airborne pose. The server replicates `vertical_speed` only as a signed,
bounded presentation value: positive during ascent, near zero at the apex,
negative while falling and zero on supported dry ground. The client validates
this field, maintains the original fallback when an older server omits it,
and blends takeoff, rise, tucked apex, braced falling and grounded recovery
using only existing skeletal joints.

The first airborne edge triggers a **0.15-second takeoff** (knee load and
arm swing). After the apex the character extends their legs toward the floor.
A genuine free-air-to-ground impact triggers a **0.36-second landing**
cushion/recovery scaled by recent downward velocity, blended with regular
walking/running without disabling any movement buttons. Starting a vault,
swimming, entering a vehicle, gripping a wall or dying bypasses these
ordinary-jump overlays. No clip writes the world actor transform; the
existing Rapier capsule, gravity, stamina, collisions and fall-damage/death
pipeline remain authoritative.

The requested MP4 preview is an **illustrative procedural animation study**,
not actual game capture or evidence of staging deployment; it uses the
authored pose choreography as guidance and clearly labels that limitation.

## Full hand and foot joint articulation

Both existing 88-skin-joint hero fixtures (male and female) expose `foot_l/r`
as ankle/foot orientation bones, `ball_l/r` as toe/forefoot bend bones,
`hand_l/r` for wrist rotation, and five three-segment finger chains per hand.
There are no separate `ankle_l/r` or `wrist_l/r` bone names in these fixtures,
so animation targets the joints actually shipped, not imaginary bones.

The shared emote retargeter now supports optional 3-axis `wrists` and
independent `fingerCurls` (thumb, index, middle, ring, pinky). Existing
one-axis `wristLeft`/`wrist` and hand-shape presets remain backward
compatible. All 30 finger joints per pair of hands continue using the real
local bend axes; values are bounded to normal curl strength. These controls
are rig-local animation keyframes, never network movement authority.

Jumping uses staged ankle rotation, separate forefoot flex, individually
opening fingers and wrist bracing during takeoff, apex, fall and impact.
Fence vaulting adds a measured handrail palm orientation, curled individual
rail grips, wrist push-off, midair ankle/toe tuck and a supported two-foot
landing. Walking, running and careful backward walking gain relaxed finger
curls and opposing wrist rolls without changing the established planted-foot
cadence and ground physics.

The dedicated real-rig fixture tests compile these authored clips against
both male and female skeletons and verify wrist, foot, toe and all-digit
quaternion tracks. Real dressed-character collision/cloth clearance still
requires a staging review with the GLB meshes, not just rig fixtures.

## Rig-specific landing and fitted-pose quality

The follow-up replaces default-size foot arcs with real two-leg measurements
from each character's existing rig, retaining separate shoulder/arm reach for
the handrail contact. Foot lift and forward reach scale with leg length while
ankle/wrist angle limits remain unchanged. Both feet start and finish ordinary
jumps and low-rail vaults level, so the visual animation does not leave shoes
permanently pitched or rolled after landing.

The male/female fixture tests now compile *fitted* clips, sample their actual
quaternions over the duration of each movement and check for non-finite bones,
large frame-to-frame snaps and unintended actor root movement. Additional
tests compare differently scaled characters and check level foot/toe contact.
Actual dressed GLB collision visuals remain separate from the rig-fixture
checks: the fixture skeletons do not contain the complete clothing surfaces.

## Verification

Rust tests cover solid and thin-bar low rail vaulting, refusing tall walls/curbs/water/unsupported landings, collision-safe trajectory, mid-vault obstruction, safe landing, no repeat Jump, and preservation of normal backward motion. Frontend tests check walk/run stance slip, reverse backWalk contact, animation ownership/weight blending, the vault's arm/leg clips, invalid server progress rejection, mounted Jump/interaction gating and safe landings.

The World Builder workflow explicitly runs the human vault unit and integration tests in addition to the inherited server traversal suite; Driving Controls runs the new motion and input tests. Existing hero surface-clearance tests also fit the backWalk rig when real GLB donor files are available. Rail-geometry tests validate measured wire fields, reset after landing, distance/height corner blending, arm reach limits, staggered foot clearance, and preservation of the displayed progress. Jump tests additionally check rise/apex/fall weighting, safe takeoff/landing timings, server velocity rejection, impact-scaled recovery and absence of animation root motion.

**Release dependency:** PR #541 is stacked after #537 → #534 → #531 → #528 → #527. This change is on the **same PR #541 branch**, with no separate pull request. Do not claim staging/live verification before its latest CI succeeds and the stacked branches have actually merged/deployed.
