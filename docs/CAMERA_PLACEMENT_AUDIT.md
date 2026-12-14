# Driver camera placement, wiper contact and impact audit

This focused follow-up starts from `dfa17b6c982cb3768ed3fb64320932d00e73f097`,
after the world-entry repair and approved Rook artwork merge. It adds a live
camera placement tool and corrects a measured BRZ wiper defect. It also audits
the reported full-speed collision/death crash. That crash has **not been
reproduced** by the native wall test or controlled browser replay; there is no
speculative death-runtime fix in this change.

Publication preserves the subsequent district-road/guardrail merge
`05573a2aeb764aff287bd9626fc8105f4b05ec27` (PR #329). Its seven changed files do
not overlap this follow-up. The reviewed camera/wiper runtime is unchanged by
that integration; the combined branch still requires the repository CI gates.

## Camera adjustment

Open **Controls → Camera**, or **Dashboard → Adjust camera**, while seated in a
road vehicle. The live view stays visible beside a compact dock. The same
`CameraPlacementControls` component is used by **World Builder → Vehicle →
Camera**, retaining that editor's existing immediate per-vehicle preview.

| Section | Controls | Meaning |
| --- | --- | --- |
| Aim | Left/right, up/down, level/tilt, field of view | Change the viewing direction, roll and lens. |
| Position | Left/right, height, forward/back | Move the eye in the vehicle's rigid-body coordinate frame, in metres. |
| Framing | Horizontal and vertical percentage | Shift the projection without moving the eye, model, seat or controls. |
| Seat view | Bare-canvas drag | Adjust the draft aim; release retains the trial direction. |
| Orbit view | Orbit, zoom and pan | Inspect the vehicle and eye marker externally. The saved view remains the seat draft. |
| Preview | Collapse controls | Leave the scene visible with Save, Reset and Cancel still reachable. |

Outside this tool, ordinary driving retains the existing look-and-return
behavior. The menu owns driving input while adjustment is open. Save closes it
so the player can test the actual wheel and pedals. Hover never opens this tool.

### Explicit persistence boundary

The driving tool keeps its draft in memory. **Save view** writes only the active
vehicle's entry in the existing `avenlab-vehicle-editor-v1` store. **Cancel**
restores the previous camera selection and leaves all saved profiles untouched.
**Reset** previews the current vehicle's factory eye; Save then removes the old
override so later hero-eye calibration can remain automatic.

Changing vehicle, player, room, account, career, menu, walking state, connection
or defeat state invalidates the trial. An invalidated draft cannot save into a
new vehicle/session, and cancellation does not close another overlay. Unmount
also releases the draft. Orbit switches the actual camera owner, so first-person
head masking and cockpit hit targets cannot remain attached to an exterior view.

Existing profiles keep their body-local coordinates and storage key. Optional
roll and framing fields default to zero. Runtime numeric bounds reject nonfinite
values; the camera never follows a NaN position or uses a nonfinite lens value.
For starter cars, the initial draft converts the currently measured seated eye
from the source-model frame to the body frame exactly once. Eye sliders are not
subsequently replaced by the source-eye resolver.

### Landscape touch preset

For the BRZ/FR-S, **Touch layout · landscape** offers this explicit starting point:

| Setting | Value |
| --- | ---: |
| Yaw | −6° |
| Pitch | −8° |
| Roll | 0° |
| Vertical field of view | 88° |
| Horizontal framing | +23.5% |
| Vertical framing | +7.8% |

The preset preserves the current draft eye coordinates, including any manual
seat calibration. Positive framing moves the visible cockpit left/up in the
viewport. It makes the view less downward and positions the physical wheel
toward the lower-left area without sliding the eye sideways out of the head.
The existing default and the user's saved profiles are not silently replaced.

Projection of the actual BRZ wheel, articulated rear display, vents and gauge
faces, using the Vesper eye `[.3600, .9881, -.1054]` in source coordinates, places
the wheel center near 24% of screen width and 75% of height at both 844 × 390
and 1024 × 576. The full projected rim has about 2.3% bottom clearance. These
are geometric measurements, separate from browser hit testing and device
performance evidence.

A portrait phone cannot show the full lower-left wheel, rear display and center
console from the same eye without an extreme field of view. The tool supports
portrait adjustments and leaves most of the scene visible, but does not impose
a distorted portrait-wide cabin preset. The actual gauge faces are only about
32–34 pixels across at 844 × 390; a new model alone cannot make detailed tick
labels readable at that size. The existing tap-to-expand controls remain useful.
See [racing gauge candidates](RACING_GAUGE_CANDIDATES.md) before buying or importing
a replacement. No purchased model is included here.

## Wiper defect measured on the actual model

The two blades previously used one approximate spindle axis. At maximum sweep,
their rubber reference paths lifted approximately 16.9 cm and 10.2 cm away from
the glass. A larger rotation around that axis would worsen contact.

The correction uses separate spindle inclinations fitted to each region of the
actual curved windshield. The fixed pivots and authored parked pose remain.
The driver blade now sweeps 80°, toward and approximately parallel with the
A-pillar. The passenger retains its approximately 49.3° reach with corrected
inclination. An 80° driver sweep stays inside the measured usable glass, while
90° crosses the side trim. Increasing the longer passenger blade to 58° would
overshoot the nearest glass by about 6.5 cm at the roof border.

The driver reference path now has a peak nearest-glass separation of about
1.7 cm and a mean of 6 mm. The passenger mean is about 7.1 mm; its 4.3 cm maximum
occurs at the authored upper-center glass cutout. The meshes remain rigid:
there is no new flexible rubber deformation or claim of perfect contact.

Physical animation and rain-clearing history consume the same per-blade axes.
OFF completion, intermittent dwell, LO/HI speed, MIST and washer cycles retain
the existing controller. The actual-model test samples 41 phases and 11
positions per blade, checks real glass triangles and native rubber ownership,
and verifies fixed pivots, safe endpoints, wet-history coupling and cleanup.

## Full-speed impact and recovery audit

### Native physics

The new regression drives a stock BRZ at **62 m/s** into a real Rapier wall.
It does not directly manufacture health loss. The collision records exactly one
lethal impact and defeat. The existing body remains enabled as a disabled wreck;
translation, velocities, quaternion, wheel snapshots and health serialization
remain finite through the twelve-second recovery window. Recovery restores the
same rigid-body handle at a supported home/central spawn.

A fresh compilation of the current source passed this case, and all **26
`vehicle_life_tests` passed**. Existing compiler warnings were unchanged. The
focused frontend health, recovery, snapshot-delivery and compact-wire suites
also passed all **16 tests**.

### Browser baseline

Before the new camera and wiper code, a build-source receipt matched production
main `dfa17b6` exactly. The actual `GameUI`, world, BRZ, Vesper, integrated
instruments, windshield and camera survived **three consecutive defeat/recovery
cycles**. All **13 captured scenarios** passed, including initial entry,
turning, rain, chase, phone driver view, fatal impact, zero-timer waiting,
confirmed recovery, reconnect and world remount.

There were no uncaught browser errors, page crashes or WebGL context losses.
Camera distance stayed about 1.07 m from the body; one windshield and zero
legacy wheels remained. Renderer allocations through the first death cycle
were stable at 254 geometries, 52 textures and 60 programs.

This audit uses controlled JSON transport and physics state, SwiftShader, DPR
0.5 and a phone-sized viewport. Fourteen other private scenery assets are
intentionally absent and their errors remain in local asset boundaries. The
native physics test is separate from the browser replay. These results do not
establish a live staging collision, full private-asset world, physical-phone
GPU behavior or unlocked production-audio behavior. The reported crash remains
an open reproduction task, not a closed defect.

### Updated camera and wiper browser verification

The camera/wiper candidate's production bundle passed **18 captured scenarios**, including
all three defeat/recovery cycles again. Its source receipt matches the changed
runtime files. There were zero uncaught browser errors, page crashes or context
losses. The same explicit scenery and software-renderer limits apply.

The additional camera cases exercised actual panel buttons, bare-canvas aiming,
Seat/Orbit handoff, preview collapse, cancellation without saving, Save, portrait
keyboard adjustment and cancellation, and desktop resize. Browser CSS hit
testing reached the physical wheel; dragging changed the actual steering input
and release returned it to zero. At 844 × 390 the measured steering target was
`x=123.31, y=210.38, width=163.28, height=163.28` CSS pixels. The portrait dock
remained within the screen and its 42%-height allocation. Chase and Orbit both
cleared the seat's shifted projection.

The source-safe camera utility/component and transaction tests passed **29
cases**. The actual R3F/Drei camera-owner suite passed **20 cases**, retaining all
previous entry, bridge, wreck, editor and scope checks. These distinguish real
camera-controller behavior from the browser's controlled physics replay.

## Reproduce and verify

Use Node 24, the installed private assets and a local Chromium executable.
Private models, captures and generated bundles stay outside the checkout.
The audit records input source hashes, asset bytes/digests, renderer state and
separate expected scenery failures. Reusing a bundle after changing its source
fails rather than presenting stale evidence.

```sh
cd frontend
node scripts/audit-world-entry.mjs \
  --brz "$BRZ_GLB" --hero "$VESPER_GLB" --chromium "$CHROMIUM_BIN" \
  --output /tmp/camera-placement-world-audit \
  --camera-adjustment --sync-gpu --dpr .5 --asset-delay 1800

node --test --test-concurrency=1 \
  tests/camera-placement.test.mjs tests/camera-adjustment.test.mjs \
  tests/driving-camera-runtime.test.mjs tests/starter-driver-camera.test.mjs \
  tests/vehicle-editor.test.mjs tests/world-cockpit-controls.test.mjs

AVENSKY_BRZ_GLB="$BRZ_GLB" node --test --test-concurrency=1 \
  tests/brz-wiper-contact.test.mjs tests/weather-windshield-surface.test.mjs \
  tests/weather-wipers.test.mjs tests/wiper-controls.test.mjs
```

The public synthetic wiper test runs without the private GLB. Its actual-model
case reports an explicit skip when `AVENSKY_BRZ_GLB` is missing. The local
actual-model command passed **24 tests with zero skips**. CI includes the new
camera and wiper regression files explicitly; physical-device acceptance
remains separate.

Final local gates also passed:

- `npm --prefix frontend run build -- --mode staging --outDir /tmp/camera-placement-staging-build`
  with Node 24, two build workers and a bounded Node heap. This includes the
  TypeScript project check. The existing large-chunk advisory remains; the
  resulting staging bundle contains zero raw GLBs.
- ESLint over all 16 changed TypeScript source/preview files.
- The required game-boundary, menu-routing and pose-pack tests together with
  vehicle-editor, native cockpit, starter-camera and camera-drag tests:
  **44 passed, zero skipped**. The older vehicle-editor fixture now supplies
  the installed map manifest required by the current World Builder; it makes
  no external network request.
- `git diff --check`.

The focused PR must pass its repository checks before merge. Staging publication
must be confirmed by the workflow's `staging-published` receipt for the merged
commit; a successful but superseded workflow is not a deployment receipt.
