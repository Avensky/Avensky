# Physical cockpit repair

This change follows the character, hairstyle, weather and World Builder merges
through `99f1f0bb9d0cacec9f30568851367f21637a18eb`, including the regional-weather
and shared-hair updates that landed during validation. It repairs the BRZ first-person
cockpit on the existing vehicle and selected actor. The commercial source GLBs
remain installed separately.

The subsequent [world-entry audit](WORLD_ENTRY_AUDIT.md) exercises the actual
world/hero/recovery path at Harbor coordinates. It corrects fresh-login camera
selection, waits for a fully applied camera and seated eye before reveal, and
repairs a skinned-crown measurement that previously displaced the eye with world
elevation. The isolated origin-centered cockpit fixture did not establish those
entry behaviors.

The later [camera placement and impact audit](CAMERA_PLACEMENT_AUDIT.md) adds a
live per-vehicle camera tool, an optional landscape touch layout and measured
wiper-contact/reach corrections. It records the full-speed death investigation
separately from confirmed fixes.

## BRZ driver controls and forward rendering

The FR-S tachometer has two dedicated windows. Gear sits on the middle
right and digital speed sits at the bottom center. Both square-cornered
windows are 30 design units high and use the same amber digits. The fixed
face holds the longer ticks. Fuel and coolant warnings use the live layer
and change brightness twice per second while active. Reduced motion keeps
the warning arcs steady. The optional dual scale adds the selected unit
beside the digits. The clock stays to the left of the hazard switch.

[Manual mode](ROAD_GEARING.md) is optional. The BRZ and FR-S use the
same six-speed H pattern with automatic shift assistance or manual input.
The local driver follows the confirmed ratio. On a change the driver lifts
off the gas over 160 ms and moves the left shoe onto the clutch. The pedal
reaches full travel before the stick leaves its slot. A cross-column change
takes 110 ms to cross neutral and engages at 480 ms. A straight change
takes 370 ms. Gas returns progressively as the clutch rises over 260 ms,
following the current throttle input. The foot takes another 140 ms to
return to the rest. Hard braking and low speed in gear also depress the
clutch. A brief brake input survives the approach to the pedal.

The garage separates the knob and handbrake release mechanism so each can
be selected in the preview. The live cockpit leaves both groups of
triangles in `Mesh117_black1_0` for the driver animation. Splitting them
there used to leave the knob and button stationary even as the outer grip
moved. The lever test checks the indexed triangles after both preparation
paths. The release button travels with the grip and the console ledge
below it stays fixed.

In both modes the right hand starts on the knob as soon as the local
driver receives live controls. It stays on the knob through steering,
braking and looking down, including stopped and reverse positions.
The shoulder and elbow carry the reach across the H. The hand pitches
by up to 2.21° as the stick enters or leaves a slot. At cruising speed the
driver shifts the elbow and relaxes individual fingers. The thumb closes
against the driver's side of the shift knob.

The shifter and handbrake share the same relaxed wrist angle. The elbow
draws back to lift the hand over the knob. Before the lever rises, the
thumb pad settles on the flat face of the release button. The index finger
stays loosely curled under the handle with the other three fingers.
Each driver has five fitted poses that keep the thumb on the moving
button through the pull and release. The wrist stays steady all the way
back to the knob. Steering alone only updates the left arm when the
right hand holds a fixed lever.

With the driver window down at 15 km/h or faster, the right hand takes
the wheel before the left forearm rests on the sill. It stays there until
the left hand returns. Requesting the window up brings the arm inside
before raising the glass. These poses leave physics and gearing unchanged.
Stale input, changing car and leaving the driver view release the pose.
Reduced motion skips the interpolated stroke. Other vehicles retain their
existing cabin geometry. In the installed model check the top of the knob
moves over 19 mm into third. Both tested driver rigs keep grip error below
15 mm and left-hand rim error below 2 mm during the measured reach.

The GLB's empty `pedals_a1` socket sits apart from the actual hardware.
`Mesh124_black1_0` contains the accelerator, brake, clutch and fixed footrest.
The detailed local car and garage driving preview preserve this mesh during
batching. While seated they move the three native plates to the calibrated
hinges, leave the footrest fixed and restore the shared geometry on release.
The accelerator is fitted at 60% scale to clear the carpet. Silver backing
and dark rubber grips use a single generated 32 × 32 mask. Models without
the verified mesh retain the simple pedal rig. No new vehicle asset is needed.

Set `AVENSKY_BRZ_GLB` to the detailed car and `AVENSKY_HERO_GLB` to the
Vesper portrait GLB. Set `AVENSKY_ROOK_GLB` to the native Dorian starter
model for Rook's installed tests. From `frontend`, run
`node --test tests/brz-pedal-geometry.test.mjs tests/brz-lever-hardware.test.mjs tests/driver-shift.test.mjs`.
The tests check both skeletons, the installed shoe against the carpet and
treads, and the return to the fixed rest. They also cover interrupted
shifts, a change while leaning on the window, late model arrival,
replacement and camera exit. Both starter shoes clear the floor by
about 6 mm at rest. Rook's ball joints sit off center, so each side uses
its own measured toe offset. Other footwear needs separate fit checks.

The installed grip tests sample skinned vertices against the moving lever
triangles. In second, third and fifth gear the thumb, index, middle and ring
fingers must each come within 3 mm of the cap. In second gear the test
checks the transfer in both directions at 60 Hz. For both drivers it
samples nine positions on the pull and again on release. It measures
the thumb pad against the button's end face, checks that the other
fingers stay clear of the button and tracks the bend of the index finger.
The test checks all five fingers and the palm for penetration deeper
than 2 mm along the nearest triangle normal. These surface samples
do not guarantee collision-free motion in every pose or outfit.

The stock 301 mm wheel did not frame the whole cluster at any measured lift.
The BRZ driver view uses a 361 mm wheel, 30 mm nearer the seat, with a default
lift of 48–72 mm across the tested eye heights. The saved height trim allows
another ±25 mm. The center lands at 23% of screen width at 844 × 390. The
exterior wheel keeps its original dimensions. The installed wheel regression
checks the projected gauge hull against wheel triangles at four eye heights.
It tests straight steering and factory framing. A saved profile, hands or an
untested outfit can still affect what the driver sees.

The [driving controls](DRIVING_CONTROLS.md) list the physical controls.
Taps and drags on the left knob share the radio power and volume store with
the larger panel. A drag cannot end in a power press. The radio and instrument
canvases use a fractional mip bias with anisotropic filtering for oblique
angles. The two knobs and six keys share the existing legend texture with
the clock and climate controls. The keys travel 0.8 mm independently.
The left column controls volume and power. The right column controls songs
and navigation. The knob assignment and seek buttons follow the
[Subaru BRZ multimedia guide](https://techinfo.subaru.com/stis/doc/ownerManual/MSA5B2606A_STIS.pdf#page=46).
The game uses a power toggle, station changes on held seek keys and a held
navigation key for the music catalog. Tap the right knob for play or pause.

The passenger shortcut bank is unmounted for alpha. The original wiper
stalk, door handles and armrest switches retain their actions.

At the standard 844 × 390 framing the cluster spans roughly 114 CSS pixels.
The compact face prioritizes speed, RPM and gear. At 320 pixels it switches
to the detailed dual scales and returns below 290 pixels. The lamp uses
confirmed, powered, live Sport mode independently of traction control.
A cluster tap frames the actual glass with an off-axis crop after the normal
seat framing. The face follows the same displayed vehicle pose. Holding the
cluster opens instrument settings. The close-up never saves over a seat.

For a large close-up the printed gauge texture promotes to 2048 × 1024 at
800 projected physical pixels. The needle shader updates four vectors
without repainting the plate. A Chromium SwiftShader probe using the
cluster material at a fixed 106.56064 km/h in third gear advanced RPM from
1,200 by 100 per frame for 60 frames after warm-up. Counting texture
sub-image updates gave 60 uploads before the change (30 MiB compact,
120 MiB close) and zero afterwards. This isolates pointer movement.
Changed digital readings and lamps still update the live texture. The
measurement does not predict frame rate on a particular device.

When the scene renders below display resolution, the fitted glass can show
the original texture canvases directly at device resolution. Project the
four measured corners each frame and clip inside the physical bezels.
The pod pointers stay in the 3D scene. Outside the calibrated eye and wheel
fit, during turns, or when UI blocks the face, the cluster uses its ordinary
depth-tested material. The [control guide](DRIVING_CONTROLS.md) lists the
readouts. Run `node --test tests/cockpit-canvas-gauges.test.mjs` from
`frontend` to check the scale changes, lamp transitions and native projection.

### Instrument update audit

The digital speed cache now follows the displayed integer in the selected
units. The close-up needle still follows tenths. The warning cache follows
visible arrows, lamps and clock changes. RPM, fuel and temperature retain
their analog precision. Projection uses the camera's pose relative to the
car, the lens, CSS viewport and HUD blocker layout. Compare against the last
projected pose within 1e-10 per matrix element to absorb world-coordinate
roundoff without accumulating drift. The glass reads brightness after the
material update, including the first frame after an ignition change.

The browser replay below compares `4d17b23` with this change. Each row
covers 180 simulated frames at 60 Hz with 60 telemetry samples at 20 Hz,
in Chromium 158.0.8127.0 with SwiftShader at 844 × 390. Each cell gives the
baseline count followed by the updated count.

| Workload | Face projections | Placement style assignments | Cluster texture uploads |
| --- | ---: | ---: | ---: |
| Cruise at 90.0–90.9 km/h on a repeating ramp | 720 → 4 | 2,880 → 16 | 60 → 12 |
| Accelerate, steer and release | 720 → 4 | 2,521 → 18 | 60 → 60 |
| Turn the head during the speed ramp | 720 → 720 | 2,220 → 1,674 | 60 → 12 |
| Close-up analog view during the ramp | 720 → 4 | 720 → 4 | 60 → 60 |

Every upload triggered a mipmap regeneration. The four runs matched the
baseline hashes for the 240 × 120 cluster image sampled every frame and
all visible corner positions rounded to 0.01 CSS pixel. The largest corner
error against direct projection was below 0.018 CSS pixel in both builds.
Steering hid the sharp cluster layer for 90 frames while the pods stayed
visible. Turning the camera continued to project every face each frame.

To reproduce, use the same Node 24, Playwright and Chromium installations
in both checkouts. Copy `frontend/scripts/audit-instrument-updates.mjs` into
the baseline at the same path. Set `CHROME_BIN` to the browser executable
and `CODEX_PRIMARY_RUNTIME_NODE_MODULES` to the directory containing
Playwright. Run `node frontend/scripts/audit-instrument-updates.mjs` in
each checkout and compare the per-scenario hashes and counters.
The replay exercises real instrument canvases, CSS and Three.js texture
uploads on a synthetic instrument surface. Style assignments count setter
calls. The browser may combine them. This measures work in isolation and
does not establish phone frame time, graphics memory bandwidth or FPS.

### Gauge projection during head turns

Compare the same replay against `f76cf3f` with the script from this revision.
The added mirror sweep turns the camera through ±1.4 radians and returns
to center. Both runs used Chromium 158.0.8127.0 with SwiftShader at
844 × 390, low-end device mode and one raster thread. Each row covers
180 simulated frames. The counts cover only the instrument detail pass.

| Camera motion | Corners projected | Point transforms | Matrix products | Visible faces across frames |
| --- | ---: | ---: | ---: | ---: |
| Head turn | 2,880 → 2,541 | 8,640 → 2,541 | 180 → 360 | 554 → 554 |
| Mirror sweep | 2,880 → 2,040 | 8,640 → 2,040 | 180 → 360 | 309 → 309 |

All 720 face checks still run on each sweep. One extra matrix product per
changed pose combines the lens with the camera pose relative to the car.
Each corner then needs a single point transform. A pod can stop at the
first clipped corner and cache that hidden result. The cluster still
measures all four corners when clipped or covered by a HUD control so the
290/320 pixel thresholds select the same artwork on return. Touch targets
continue to use their full projections.

Across cruise, steering, head turns, mirror turns and close-up analog
view, the sampled cluster images, rounded corner hashes and visible
counts matched. Submitted corners stayed within 0.000001 CSS pixel of
independent projection. Reading the serialized CSS back from Chromium
gave the same worst errors in both runs, below 0.018 pixel for the
original four cases and 0.066 pixel for the wider sweep.

The head turn still assigned 1,674 placement styles and uploaded the
cluster texture 12 times. The mirror sweep assigned 947 styles and
uploaded it 44 times. These counts isolate the remaining work. They
do not measure browser layout, mirror draw calls or physical phone FPS.

### Offscreen cluster paints

The BRZ cluster keeps a model-space box around the entire measured face,
including depth and a 1 mm margin. When the detail layer is hidden, test
that box against the driver camera before painting. The first visible
frame uses current telemetry. Partial visibility, a covered HUD, steering
occlusion and missing bounds all keep the physical face updating.
The compact scale still follows the projected width during a turn.

Use the replay command above with `mirrors` or `mirrors-render` as its
last argument. Copy the same script into the `c486b0e` baseline. Each
comparison below uses 180 frames at 844 × 390 in Chromium 158 with
SwiftShader. The first probe forces texture initialization each frame.
The second renders the synthetic cluster mesh through Three.js so its
normal culling and upload behavior apply.

| Mirror sweep | Canvas paints | Paints fully outside | Texture uploads | Mesh draws |
| --- | ---: | ---: | ---: | ---: |
| Forced initialization | 44 → 27 | 18 → 0 | 44 → 27 | No mesh render |
| Normal mesh rendering | 44 → 27 | 18 → 0 | 28 → 27 | 130 → 130 |

All 144 vertices were beyond a common clip plane for 51 frames. That
independent check excludes only those frames from the artwork comparison.
One refresh on return explains the net saving of 17 paints. Three.js
already deferred most hidden uploads. Both probes preserved all 309
visible placements, including the same rounded geometry and sampled
artwork through re-entry. Cruise, steering, the smaller head turn and the
close-up also matched their baseline images and placements. Use matching
canvas acceleration settings within each comparison. Browser operation
counts do not establish a frame-rate change on a physical phone.

### Upper dashboard gauges and camera turns

Compare the eight instrument replays above with `8ca2a47` using the same
script in both trees. The two extra cases render only the real gauge
assembly through Three.js. `pods-road` holds steady readings with two
needles. `pods-turn` changes three readings at 20 Hz including the boost
badge, rotates through both mirrors and returns. Each run used 180 frames
at 844 × 390 in Chromium 158.0.8127.0, SwiftShader, low-end mode, one
raster thread and software Canvas 2D.

| Upper gauges only | Draws | Triangles | Canvas paints | Texture uploads |
| --- | ---: | ---: | ---: | ---: |
| Straight road | 3,060 → 1,260 | 704,520 → 704,520 | 3 → 3 | 3 → 3 |
| Wide turn | 1,780 → 844 | 401,358 → 401,514 | 180 → 105 | 104 → 104 |

The fixed housings and feet share one material batch and the rims share
another. Trim the index ranges at both ends as the camera turns. An earlier
three-batch experiment submitted 493,018 triangles during the turn. Retaining
interior parts between visible ends now adds 156 triangles over baseline.
The faces and needles remain independent. A padded box conservatively
keeps partial faces active. Fully hidden paints fell from 80 to 2 and
the latest reading appeared on return. Three.js already defers uploads.
XR bypasses single-camera trimming and paint suppression.

| Four instrument layers | Size writes | Placement + clip writes | Chromium layouts |
| --- | ---: | ---: | ---: |
| Head turn | 1,108 → 8 | 1,678 → 1,002 | 181 → 10 |
| Mirror sweep | 618 → 8 | 951 → 585 | 118 → 18 |

Each canvas keeps fixed local dimensions. A perspective matrix places it
on the measured face. Ellipse radii preserve the old circular clip under
the new transform. The totals include 428 clip assignments in the head
turn and 248 in the sweep. The replay reads layout every frame and samples
Chromium's LayoutCount before and after. Gameplay does no such reads.
All eight checks matched on visible canvas artwork and submitted corners
rounded to 0.01 CSS pixel. Browser bounds stayed within 0.06 CSS pixel
of direct projection in the updated runs. A separate WebGL comparison
sampled every fourth frame and the final frame of the wide turn. Across
46 captures, three pixels differed by one channel level at most.
These isolated counts leave full-scene compositing and phone FPS unmeasured.

Run `npm --prefix frontend run typecheck` and, from `frontend`,
`node --test --test-concurrency=1 tests/{brz-instrument-detail,cockpit-canvas-gauges,driver-cockpit,side-mirrors,cockpit-instruments,world-cockpit-controls}.test.mjs`.
TypeScript and targeted ESLint passed. The local run passed 95 tests with
four installed-model checks skipped. Coverage includes every batched vertex
and index, camera-edge clipping, restored ranges, fresh readings, HUD
blockers, mask boundaries, steering and touch ownership.

### Mirror refresh and visibility

Each original side glass uses its own rear-facing lane camera. A projected
face must be front-facing and cover at least 1% of the viewport width and
6 CSS pixels in each dimension. A sliver stays on the original material.
At compact size the capture is 160 × 120, otherwise 256 × 192. Each side is
capped at 15 Hz. Both can prime together, then share one recurring pass per
rendered frame with alternating priority. The center keeps its own 20 Hz
budget and remains unlabelled. No mirror starts a recursive capture.

### Side-mirror draw audit

A parked BRZ at Harbor with the installed Vesper portrait gave these results
in software Chromium. The viewport was 844 × 390 at 0.5 DPR. Each row counts
one side-camera refresh, including the world. Frames facing straight ahead
had no side refresh. The normal forward pass submitted 93–95 vehicle draws
with the new cabin controls, compared with a typical 91 in the earlier fit.

| View | Draws before | Draws after | Triangles before | Triangles after |
| --- | ---: | ---: | ---: | ---: |
| Left, clear | 79 | 52 | 160,979 | 50,366 |
| Right, clear | 78 | 49 | 163,255 | 44,162 |
| Left, rain | 80 | 53 | 160,979 | 50,366 |
| Right, rain | 79 | 50 | 163,255 | 44,162 |

For a repeat comparison, use the installed Harbor setup below at rest. Look
left at +55° yaw and right at −58°, both at −10° pitch and 52° FOV. Include
an early swipe, allow 105 more first-person frames for preparation, then
repeat in clear weather and rain. At each visible side face, force two passes
inside its before-render callback at the same simulation time. Alternate
their order. For the reference, temporarily bypass the side-specific vehicle
and driver masks by setting the side camera's view to an enabled view object
without rebuilding the projection matrix. Restore the original view for the
candidate and in cleanup. Count renderer submissions in each capture and
read back all four channels of the 160 × 120 half-float target with a
Uint16Array. The 22 paired passes agreed on all 1,689,600 channel values.
This extra capture and readback are measurement steps only.

Rigid parts use conservative clip-plane tests and reuse the original vertex
buffers. Animated driver meshes use joint bounds. Unprepared, moved or
unrecognized parts keep the full draw path. The first pass can therefore
cost more than the warmed measurements. The new cabin hardware still has a
cost in the forward view. No phone GPU time or frame-rate gain is inferred.

### Earlier forward comparison at 26d2036

Use the installed-asset Harbor entry setup below with the road models, a
parked car, 844 × 390 CSS viewport, 0.5 DPR, 75° factory view and clear weather.
Count actual WebGL submissions for the local vehicle separately from the
mirrors and avatar. Compare with main at `bba157f`. Then on the updated build,
hold each mirror texture and redraw the same scene and camera twice. For the
control only, bypass the before-render callback on meshes with
`staticVehicleParts` under the local vehicle. Alternate order, read the entire
422 × 195 RGBA buffer and check draw range restoration. The control and
candidate include the same new art and shifter. The pixel test measures
culling only.

| Parked local vehicle | Draws | Triangles |
| --- | ---: | ---: |
| Prior build, typical frame | 93 | 165,358 |
| Updated cockpit with clipping bypassed | 94 | 165,358 |
| Updated cockpit with clipping enabled | 91 | 155,843 |

Keeping the gear lever independently movable costs one draw. Clipping groups of
16 triangles from either end of static index buffers removes three draws and
9,515 triangles. The 12 paired frames matched on all 3,949,920 channel values.
No side-camera pass ran in those factory-view samples. In separate touch
checks on the fitted cockpit each swipe activated the corresponding side.
Sampled exposed left and right views cost 79 and 78 extra draws respectively
on a refresh frame. Wide framing can expose both mirrors even when facing
forward. These software Chromium results do not establish phone frame rate
or physical touch latency.

Run the checks from the repository root with the privately installed model.

```sh
(cd frontend && AVENSKY_BRZ_GLB="$BRZ_GLB" AVENSKY_HERO_GLB="$HERO_GLB" node --test --test-concurrency=1 \
  tests/{brz-center-stack,brz-doors,brz-gauge-clearance,driver-shift,driver-view-batches,side-mirrors,rear-camera-driver,world-cockpit-controls,cockpit-controls,wheel-console,camera-placement,camera-adjustment,cockpit-instruments,cockpit-canvas-gauges}.test.mjs)
cargo test --locked --manifest-path avenlab-server/Cargo.toml -- cockpit::tests powertrain::tests
```

## Presentation and input ownership

The native wheel, cluster, column controls and head unit declare their
capabilities once when the full vehicle is prepared. A moving or partly
offscreen input rectangle cannot revoke those capabilities and remount the old
floating wheel, gauges, minimap or radio. Body transforms, seated pose, camera
and projected targets update in that order within the same rendered frame.

The real wheel supplies the steering image and center. Its input region follows
the visible circular rim and excludes actual overlapping controls. Pointer
capture keeps steering active across a drag; release and cancellation release
the input. Input regions for the native column are measured from its actual
left and right handles. This model has no verified cruise stalk, so cruise
remains available in the full Controls panel.

The native cluster displays current vehicle telemetry. Four gauge pods sit
above the original center vents. The middle pair follows the room's combat
rules.

| Pod, left to right | Armed room | Ordinary open world / Free Drive |
| --- | --- | --- |
| 1 | NOS, nitrous reserve and active state | NOS, nitrous reserve and active state |
| 2 | HP, confirmed vehicle combat health | COND, mechanical vehicle condition |
| 3 | ULT, ultimate buildup | FUEL, remaining fuel |
| 4 | TEMP, engine temperature | TEMP, engine temperature |

Each face has a radius of 45 mm and an outer housing radius of 49 mm.
Tap the pods to enlarge the readings. Additional vehicle status information
is available on the car's screen and in Controls.

### Dashboard close-ups

Tap the map on the head unit or the map button to the right of the ignition.
Pressing `=` or numeric keypad `+` also toggles map focus. Tap a road in the
enlarged view to set a destination. The range buttons select 240, 480 or
960 m. Clear route removes the destination. Hold the map to open the
phone's route planner with the same destination.

Gauges, Pods, Map, Keys and Console switch between fitted views. Back,
Escape or the camera-cycle control restores the previous driving angle.
These views leave the saved seat profile intact. Keys frames the ignition,
hazards and assist dials and brings up Get out and Comms. Hold the ignition
key through ACC and ON to START. Release to return to ON. Tap to switch off.

Tap TRAC to change traction control. Normal mode retains the choice until
another tap or engine shutdown. In Sport, TRAC comes back on when grip
returns after wheelspin. A separate hold of just over three seconds while
stopped locks TRAC off until the engine shuts down.

The fitted dashboard hides the floating map, radio, climate panel, hazard
button, performance strip, ignition and assist switches. Looking away
keeps these hidden. Pedals, handbrake and shifter retain their usual
controls. Old saves that disabled only the center console now use the
dashboard for these functions. Disabling **Integrated dashboard instruments**
still restores the floating HUD and its individual visibility choices.

Console frames the radio and its keys. The navigation switch returns to
the map or cycles the range. Arrow keys, Home and End switch pages while
the screen has focus. The compact radio uses the entire screen for
station, playback state, volume and track title. At
844 × 390 the standard screen projects to about 71 × 33 CSS pixels. When the
3D buffer runs below display resolution, the instrument layer presents the
same radio canvas on the measured glass. It has no pointer events and hides
on page changes, overlays, clipping or departure from the driver view.
The expanded radio puts both knobs and six 44-pixel buttons before the
catalog. Hover and keyboard focus do not
open a menu; activation requires a click, tap or explicit keyboard/controller
action. Dragging or cancelling a pointer does not activate a screen control.

The native navigation page consumes the shared map telemetry and navigation
state. Canvas uploads depend on what the selected page actually displays.
Unrelated radio or engine updates cannot redraw NAV, and hidden navigation
does not compute a new route while RADIO or CAR is selected.

## Driver and mirror

The default driver camera uses the selected seated actor's measured eye
position. The BRZ view turns 11 degrees toward the center console while retaining
the 15-degree downward pitch and the player's field of view. This puts the real
wheel on the left for touch and includes the complete rear display in the tested
landscape layouts, without translating the camera out of the head. The source
head is hidden only for that first-person pass and restored for secondary scene
capture. A saved camera-editing profile remains an explicit override; the
Controls panel offers Reset driver view. The AE86's authored framing is retained.

Wheel and hand animation consume one smoothed steering sample. The arm solve
does not move the seat, spine, head, legs or source mesh. Seated clothing follows
the final arm pose, and each cuff keeps its original arm ownership when hands
approach one another. The shader cannot switch a sleeve to whichever wrist
happens to be nearer.

In the BRZ, Vesper’s stock skirt and lining follow the raised knees on
either side of the low rim. The door-side fold gives the left foot room
to clear the clutch. The center stays low and the console-side fold keeps
its original width. Both layers use the existing seated cloth shader.
Other skirts, shoes and the standing outfit keep their original fit.

The installed test in `frontend/tests/brz-gauge-clearance.test.mjs` checks
the upper calf rings from the driver’s eye and the handbrake close-up.
It samples the unraised wheel, default driving position and both trim
limits during throttle, handbrake, braking and clutch travel. The flat
fold exposes both calves in the control case. The fitted layers cover
the sampled skin while leaving the gauge and radio sight lines clear.

With the right hand on the knob, the left palm follows the first 22.5 degrees
of wheel rotation. As the arm approaches its reach limit, the wrist rolls
and the rim slides under the palm. Reversing the turn retraces that path.
The installed driver test sweeps from lock to lock and back, checking the
left hand against the rim and the right hand against the shift cap.

The fallback two-handed pose uses a different grip. After the first 30
degrees of wheel travel, the rising hand opens and lifts
slightly from the rim before regripping on its own side. The other hand maintains
contact with the rotating wheel. A second regrip covers the remainder of the
135-degree visual turn. Continuous paths and matched endpoint tangents avoid a
pose jump when steering reverses. The 961-sample bidirectional source sweep
checks contact, continuity, fixed eye position and cleanup. Actual Vesper
shop-crew views cover partial turns and both full locks; this is not approval
for every wardrobe combination.

The live rear camera image fills the authored mirror face without a text overlay.
The installed car's cage bars, parcel shelf and wing obstruct a useful physical
reflection. In the measured 36 arm/aim trials, the best trial exposed only 44 of
258 sampled front/upper-body points on a following BRZ, in disconnected bands.
The rendered result was rejected. None of that opaque geometry is hidden to
make the camera image.

A small created camera housing sits above the real rear license plate and
follows the trunk's own transform. Its lens is derived from the source plate and
trunk bounds, approximately `[.00267, .76718, -2.06686]` in the BRZ model-root
frame: behind the trunk surface, above the bumper and below the wing. It renders
the same live world and other vehicles with ordinary occlusion. The display
reverses the sensor's horizontal image to preserve mirror-style left/right
orientation.

The original glass outline, housing, adjustable arm and windshield bracket are
retained. The arm and ball joint fit the selected seated eye, including the
prepared Vesper appearance; the bracket stays fixed. The active sensor and its
actual texture dimensions are published to vehicle and driver visibility/LOD
selection, so cars behind the forward camera remain available to this view.
Deactivation and disposal release that secondary view by its owning token.
The same secondary frustum keeps already-loaded road and building instances
visible to the sensor. It does not expand streaming quotas or bypass the
camera's far plane. Fleet selection retains its existing 10 Hz polling and
uses the sensor's actual pixel budget for detail selection.

Capture is limited to 20 Hz at 512 × 160 pixels, or 384 × 120 in a compact view.
A skipped capture retains the last complete image; resize waits for an allowed
capture before reallocating its target. Capture cleanup restores render target,
cube face/mipmap, viewport, scissor, XR, shadow state and driver visibility even
if rendering fails. The render target uses its own pixel viewport independently
of the main canvas resolution scale. Regression cases cover DPR 0.75, 1.5 and 2
with both canvas and offscreen parent targets. These are resource bounds and
code checks, not a measured physical-phone frame-rate claim.

### BRZ rear-camera submission audit

The roof and bumper share large rigid batches. Their bounding spheres reach
the rear frustum even though the vertices are behind the lens or below its
image. The camera now checks only the local car's static batch leaves, using
the current trunk, vehicle and projection matrices. Any visible point satisfies
`w >= |y|` in clip space. A batch can be skipped when a conservative upper
bound on `w + y/4` is strictly negative for every vertex. The same inequality
then holds throughout every triangle.

The first check scans each position buffer once. A changed buffer version
invalidates the result. Later captures bound changes in the plane direction
using the maximum absolute vertex coordinate and recompute the translation.
Uncertain bounds, deformation, custom shaders, explicit shadow refreshes and
scene material overrides keep the ordinary render path. A `finally` block
restores the original visibility before the main camera resumes. The driver,
glass, moving hardware and following cars retain their ordinary visibility.

The local Harbor comparison used Chromium 158 with SwiftShader, the installed
BRZ and Vesper, six verified street LODs, clear weather and a stationary
first-person view at `[-57.2, 0.43, -270]` (844 × 390, DPR 0.5). The original
build was `7f999d8`. For the same-build control, a diagnostic wrapper restored
the excluded batches only inside the rear render. Counting actual submissions
via Three's `info.update` separated the nested pass from the forward pass.

| Per capture | All batches | Visibility check |
| --- | ---: | ---: |
| Rear draws | 46 | 39 |
| Rear triangles | 263,152 | 183,863 |
| Main draws | 292 | 292 |
| Main triangles | 518,233 | 518,233 |
| Main / rear street draws | 118 / 4 | 118 / 4 |

All 20 control and 20 optimized frames retained the same street submissions
and one live rear capture, with no fallback road draws. Ten additional pairs
rendered both versions at the same pose into the 384 × 120 target. All
1,843,200 RGBA channel comparisons matched exactly. Of 18 eligible batches,
ordinary frustum culling already rejected 11. The additional seven removed
79,289 triangles per capture (30.1% of rear triangles).

For a timing cross-check, the four five-frame blocks per mode ran in
`ABBA BAAB` order with the control first. After discarding each block's
first frame, median render-to-readback time was 1,065 ms for the control and
930 ms with culling. Block medians ranged from 853 to 1,854 ms for the control
and 841 to 1,010 ms with culling. The ranges overlap, and synchronous readback
on a shared software renderer includes queue stalls. The repeatable result
is fewer submitted triangles. Device frame-time improvement remains unverified.

The cockpit fixture also compared the same rear frame with a real following
BRZ centered and offset left at 512 × 160, then centered and offset right at
384 × 120. All four full-target float readbacks matched, with zero nonfinite
channels. The follower kept its three draws and 28,400 triangles in both
versions, and every local batch was visible again after the nested render.

To reproduce the geometry check, run the installed-asset
`AVENSKY_BRZ_GLB` test below. It counts previously accepted triangles against
Three's frustum and independently checks the omitted vertices in sensor space.
The recovery workflow runs it against the pinned BRZ. For visual inspection
use the cockpit browser command below with `--mirror-only`. For a paired
comparison, record the local car's visible batches at main-render entry.
Inside the rear render, read the complete RGBA float target, restore just
those batches masked during that capture, clear depth and repeat the same
render before advancing simulation time. Compare all channels, then restore
the mask before returning. Keep these synchronous reads outside gameplay.

### Seated driver in the rear camera

The local driver belongs to a separate scene group. Even with the rigid body
optimization, the BRZ sensor submitted the head, hair, body and clothing behind
its lens. The shop-crew Vesper fixture submitted 16 draws for 15 meshes because
the transparent cornea draws twice.

On each permitted capture, the seat restores the authored head selection and
checks the currently visible outfit. Each mesh contributes its position bounds
in the shared skeleton's bind space. The check transforms the combined box by
every live joint and its inverse bind matrix. With normalized, nonnegative
skin weights, each skinned vertex lies within the convex hull of those
transformed boxes. The driver can be skipped only when all boxes and rigid
accessories are behind the lens with 50 cm to spare in vehicle coordinates.
This includes the seated sleeve shader's 38 cm reach. The check follows the
trunk transform and repeats for every permitted capture. Position bounds are
cached by buffer attribute and version, including fitted bonnet replacements.

This optimization covers the bundled Vesper rig. Fitted hair, extra garments,
unrecognized attachments, replaced shaders, active morphs, detached skins and
multiple skeletons retain normal rendering. So do forced shadow updates and
scene material overrides. The mask never selects other players or changes a
vehicle's level of detail. The existing driver view registration owns cleanup
on dismount or replacement. Both visibility masks unwind on capture failure.
The mirror's 20 Hz limit, resolution, text-free surface and forward driver
presentation stay unchanged.

The first successful eligible capture for each seat and WebGL resource cache
draws the entire driver as usual. This preserves uploads under the entry cover.
An experiment that skipped the first capture deferred 3,950,102 additional
bytes of buffer data and ten texture storage allocations to the first chase
frame. Shader compilation alone did not upload them. Restoring the first
capture returned that switch to the baseline of 646 buffer allocations
(1,082,368 bytes) and two texture storage allocations. Neither build allocated
buffers or texture storage on the second switch. The test replaces the cache
to model context restoration and checks that a failed upload can be retried.

The baseline was `79b6ea6`. Repeat the Harbor setup above with the shop-crew
look. For the control, restore only the local driver's root inside the nested
render after the ordinary head mask has been lifted. For the paired readback,
keep the same pose, rig, projection and street assets. The two sets of 20
steady captures each had one live rear image per frame.

| Per capture | Driver submitted | Driver skipped |
| --- | ---: | ---: |
| Rear draws | 39 | 23 |
| Rear triangles | 183,863 | 143,426 |
| Main draws | 292 | 292 |
| Main triangles | 518,233 | 518,233 |
| Main / rear street draws | 118 / 4 | 118 / 4 |

All ten 384 × 120 Harbor pairs matched across 1,843,200 float channels.
The forward view kept eight driver draws and 22,174 driver triangles. The
cockpit fixture also matched at 512 × 160 with neutral and partial left
steering, and at 384 × 120 with full right lock in clear weather and rain.
The following BRZ retained all three draws and 28,400 triangles. None of
the 1,024,000 compared channels in these four pairs differed or were nonfinite.

Counts describe GPU submissions. Timings come from synchronous readback on
shared SwiftShader and do not establish a frame-rate gain on a phone. For the
cold-switch comparison start fresh browser sessions for each build, enter
Harbor in first person, and alternate chase and first person twice before
running any image controls. Count WebGL `createBuffer`, `bufferData` byte
lengths and `texStorage2D` during the first main render after each switch.

Run the installed regression from `frontend/` with the same pinned models as
the world recovery workflow. It checks independently posed vertices at seven
steering positions, reverses the sensor, interrupts a capture and releases the
seat. The synthetic test also moves individual parts into view.

```sh
AVENSKY_BRZ_GLB="$BRZ_GLB" AVENSKY_HERO_GLB="$VESPER_GLB" \
  node --test tests/rear-camera-driver.test.mjs tests/rear-view-mirror.test.mjs
```

### Harbor water and scenery in the rear camera

In the loaded Harbor entry view, the 200 m rear camera was submitting all
four sea tiles and 6,539 box instances. Three culls a whole instanced mesh
using one bounding sphere. A single visible rail can keep thousands of
offscreen pieces in the draw.

The first optimization narrowed two parts of the existing draws. The water
check remains in use. The box check now provides the fallback for the
compact draw described below.

- **Coastal water.** The shader maps grid rows onto local Z and adds waves
  in world Y. For each tile, bound the distance to each camera plane over
  the full width of a row. Include the sum of the absolute wave amplitudes
  times the largest swell in the weather profile, including cyclone and
  regional tracks (1.287 m today), plus 5 cm of numerical margin. The
  distance bound is linear along Z. Clip the interval, round out to full
  indexed rows and use the union across all potentially visible tiles.
- **Opaque boxes.** Starting at the last slot, test each transformed unit
  box against the camera planes. Project all three half-axes so sloped
  guardrails, rotated parents and damaged slots use their live transforms.
  Stop at the first possible hit or after 2,048 slots per batch to bound
  CPU work. Glass, wet pavement and other shapes keep their normal draws.

Both original checks preserve instance order and keep gaps between visible slots.
They change only the submitted count and the water index range. They never
rewrite buffers, alter waves, hide street models or switch levels of detail.
The scope restores draw limits on return or exception. An explicit shadow
refresh or material override uses the full geometry. The forward view and
the text-free mirror's size and capture rate are unchanged.

The baseline was `039671c`. Use the stationary Harbor setup above with the
installed BRZ and Vesper, six street LODs and a 384 × 120 target.

| Per capture at Harbor entry | Original | Limited |
| --- | ---: | ---: |
| Rear water triangles | 51,200 | 1,440 |
| Rear authored scenery triangles excluding water and streets | 78,468 | 50,352 |
| All rear triangles | 143,426 | 65,550 |
| Rear draws | 23 | 20 |
| Main draws / triangles | 292 / 518,233 | 292 / 518,233 |
| Main / rear street draws | 118 / 4 | 118 / 4 |

For paired diagnostics, snapshot the original instance counts and index
ranges before entering the nested render. Inside it, compare both sets of
limits using the same camera, clock, render target and scene. Clear between
draws, alternate which draw comes first in ABBA order, and read every float
RGBA channel after each draw. Restore the limited state before returning
and verify the full state after the outer render. Keep all synchronous
readbacks outside gameplay.

All 36 pairs at entry matched across 6,635,520 channels. The first four
were warm-up. Across the remaining 32 pairs, median nested render through
readback was 123 ms with full ranges and 84 ms with limited ranges. The
limited draw finished sooner in 31 pairs. This includes synchronous readback
on Chromium 158 with SwiftShader and excludes the CPU visibility test.
These numbers do not establish a whole-frame or physical-phone speedup.
The savings depend on where the sensor points.

Harbor entry alone cannot establish water parity. Removing the sea entirely
at the parked pose changed zero visible pixels. For a positive control, place
the diagnostic rear camera at `[-195, 2, -315]` and aim at
`[-150, -10, -305]` with the same projection. Removing water in that clear
view changed 25,225 pixels. Restoring the water and limiting the draw changed
none. Seven additional clear sensor poses including that shoreline view
matched the original ranges. These are diagnostic camera placements with
the stationary scene, separate from normal camera tracking.

Reproduce the geometry and restoration checks from `frontend/` with
`node --test tests/coastal-water-view.test.mjs tests/rear-scene-boxes.test.mjs tests/rear-view-mirror.test.mjs`.
Use the installed BRZ path below for the vehicle-specific tests. The water
test checks omitted triangles at maximum swell across 48 projected views.
The box checks cover raised rails, damage, same-size edits and cleanup.

### Compact box draws for the BRZ rear camera

The tail check above stops at the last rail that might be visible. At Harbor
entry this kept 4,196 slots, even though only 69 boxes intersected the
sensor frustum. The new check keeps the source batch intact for the main
camera, picking, damage and repairs.

For large opaque box batches, bound groups of 16 consecutive slots in the
mesh's coordinate system. Keeping the authored order preserves the draw
order of overlapping pieces. Rebuild the bounds when the matrix attribute,
its version or the count changes. For each group intersecting the sensor
frustum, check the individual boxes with the same projected half-axes and
5 cm margin as the tail check. At entry only 336 boxes need that second test.

A temporary child draws the selected transforms and colors through the same
geometry and material. Its two reusable buffers hold 1,024 slots (76 KiB in
total). Their contents stay current by checking the ordered slot IDs and
both source attributes and versions. A changed selection uploads only the
used prefix after the initial allocation. The original mesh's layer mask
and child list are restored on success or failure. Cleanup disposes the
child's instance buffers and leaves the shared resources with the source.

The compact path covers batches of 2,048 to 16,384 boxes with standard
float colors. Smaller batches, larger custom maps and views with more than
1,024 hits retain the bounded tail scan. A full buffer never drops a
visible instance. Explicit shadow refreshes and scene overrides still bypass
both paths.

The baseline was `d5f66ee`. Use the same loaded Harbor pose and target as
above. For the same-frame control, disable the child, restore the source
layers and apply the original tail count. Leave the existing water, driver
and vehicle limits in place. Compare raw RGBA channels, then check the
original instance attributes and layer mask after returning to the main
view.

| Per capture at Harbor entry | Tail check | Grouped check |
| --- | ---: | ---: |
| Box instances | 4,196 | 69 |
| Box triangles | 50,352 | 828 |
| All rear triangles | 65,550 | 16,026 |
| Rear draws | 20 | 20 |
| Main draws / triangles | 292 / 518,233 | 292 / 518,233 |
| Main / rear street draws | 118 / 4 | 118 / 4 |

In Chromium 158 with SwiftShader, all 36 parked pairs matched across
6,635,520 float channels. There were no repeat uploads to the rear instance
buffers in those pairs. After four warm-ups, the compact render finished
first in all 32 pairs, including 16 where it ran first. Median nested render
through synchronous readback was 225 ms for the tail check and 101 ms for
the compact draw. This excludes the CPU visibility check. Host load varied
substantially, so compare within pairs and avoid extrapolating to device FPS.

For CPU validation, replay the 5,239 installed slot matrices at five X/Y/Z
positions, with 24 headings in 15-degree increments per position. Use
`[-57.19,1.21,-272.07]`, `[0,4,0]`, `[200,5,-265]`, `[100,3,210]` and
`[-166,2,-35]`. For yaw `t` in radians, set pitch to `0.09 sin(3t)` and
roll to `0.046 cos(t)`. Compare the selected slot order with a full scan of
all transformed boxes without group rejection. All 120 selections matched,
averaging 317 boxes with a maximum of 919. With Node 24 the median average
CPU time over 17 warmed sweeps was 0.073 ms per capture for the tail check
and 0.157 ms with grouping and copying. Both measured about 0.039 ms at the
fixed entry pose. These CPU timings exclude GPU uploads and cold allocation.

From `frontend/`, run `node --test tests/rear-scene-boxes.test.mjs tests/rear-view-mirror.test.mjs`
with the installed BRZ path below. Tests cover same-count camera changes,
group boundaries, damage and repair, transform and color edits, buffer reuse,
dense fallback, interrupted capture, shadow refreshes and resource ownership.

### Forward street draws at Harbor entry

Long stretches of lane paint account for 185,208 of the 196,516 street
triangles in the parked view. Even a very thin strip can cover a sample,
so the live road mesh checks the position of the whole strip in the current
physical viewport. It projects all eight corners of the cached position
bounds using the current model, view and projection matrices. With positive
clip W, projected Y stays within the corner extrema throughout the box.

On a single-sample canvas, pixel centers are at half-integer coordinates.
Skip a draw only if all corners are more than 32 units in front of the
camera and project within a quarter pixel of the **same** integer row
boundary. This leaves another quarter pixel of margin to either sample.
Checks run at draw time. The mirror, offscreen passes, multisampled canvases,
XR, low precision, material overrides, displaced surfaces and modified
position buffers keep the original draw. The current Three WebGL renderer
intersects the requested index range with the available indices and exits
before issuing a draw for disjoint ranges. Verify this on renderer upgrades.
The shared range is restored after each draw and again before reuse if a
render was interrupted. Streaming, LOD choices, collision and picking stay
independent of this test.

| Parked forward camera | Original | Row check |
| --- | ---: | ---: |
| Street draws | 118 | 71 |
| Street triangles | 196,516 | 114,402 |
| All draws, typical frame | 292 | 245 |
| All triangles, typical frame | 518,233 | 436,119 |

Reproduce from `93732cc` and the updated build using the Harbor setup above,
with all six verified street models, the BRZ and Vesper in Chromium 158
with SwiftShader. Use the 75° first-person view at 844 × 390, DPR 0.5
(422 × 195 physical pixels). Count native submissions through Three's
`info.update` inside `renderBufferDirect`, separating the nested mirror.
The ordinary rear capture kept all four street draws and 16,026 total
triangles. No fallback streets appeared in the parked samples.

For paired diagnostics, render the normal frame, then hold the same mirror
texture for two main redraws without advancing simulation. Bypass only the
street mesh's before-render callback for the control. Alternate which runs
first in ABBA order, clear between draws, and read the whole RGBA8 canvas
after each draw. Verify restoration of the shared draw ranges. Repeat at
other positions and headings in clear weather and rain, and hide all
streets in a separate redraw to check sensitivity.

All 36 parked pairs matched. Another 26 clear and rainy comparisons at
422 × 195 and eight at 844 × 390 matched at entry and across diagnostic
viewpoints. The 70 pairs compared 30,941,040 RGBA channels. Hiding all
streets changed the image in 28 of the 34 sensitivity checks. At full
resolution the parked view saved 13 draws and 19,630 triangles.

After four warm-ups, median main redraw through synchronous readback was
512 ms for the control and 517 ms with the check. The latter finished sooner
in 18 of 32 pairs. An earlier run gave 488 ms and 470 ms respectively.
These timings exclude the held mirror and include software GPU stalls.
The repeatable result is the reduction in submitted geometry. Physical
phone frame time remains unmeasured.

A separate CPU check replayed the 118 baseline bounds and world matrices
at heights 195, 292, 293, 390, 585, 780, 1080, 1440 and 2160. Start at the
parked pose, then apply local Y, X and Z rotations in that order, using
`0.3 cos(t)`, `0.04 sin(3t)` and `0.03 sin(4t)` radians for 120 steps
of three degrees. Independently round every model-view and projection
multiply and add to float32 and check the projected corner intervals
against half-integer rows. Of 128,502 bounds checks, 2,367 were skipped.
Every skipped interval cleared the nearest sample by at least 0.25 pixels.
At the fixed pose, the same draws saved 19,630 triangles at height 390 and
none at 1440. Savings vary with the camera and resolution.

Run `node --test tests/road-streaming-fallback.test.mjs tests/road-jump-lab.test.mjs`
from `frontend/` for pointer and controller edits, undo, saved placement,
the shared mesh, live-to-editor recovery, odd and even viewport heights,
rolled and near-plane bounds, material changes and alternate render targets.

## Open-world policy

Mode-less open-world and Free Drive rooms admit unarmed vehicles on the server.
The client follows that accepted room capability for weapon models, battle HUD,
health markers and combat notices. Entering Free Drive does not erase a saved
competitive loadout. Explicit battle, practice and editor admissions retain
their existing policy.

Get out stays beside Comms in the Keys close-up or in the floating controls
when the dashboard is unavailable. It uses the room's advertised
walking-vehicle support and the existing stopped-car exit guard.
See [Staging open world](STAGING_OPEN_WORLD.md#unarmed-starter-world).

## Source and validation record

The local real-model audit uses production `Brz`, `RemoteFleet`, `Cameras`,
`DriverWindshield`, `DrivingOverlay` and seated-hero code with controlled network
snapshots. The following car is outside the main camera's frustum, and the audit
requires its actual installed fleet art to remain visible to the rear camera.
The controlled snapshots include all four measured source wheel hubs, with the
same visual-height alignment as the body. Their world-space positions follow
each scripted body pose through the production wheel snapshot path; every
capture checks all four rendered hubs against those positions. This avoids
leaving the local car's wheels behind as false traffic in the rear view.
The audit does not connect to the multiplayer server or modify a saved profile.
The visual sources were:

| Source | Bytes | SHA-256 |
| --- | ---: | --- |
| Full BRZ | 18,193,436 | `3f6b5f2ebd6c5bbf7f1badfcc6d4d04e4b97d229dcbfe578516a1df0ece06f9d` |
| Vesper portrait | 5,499,572 | `488bb531fcd3529e15dfabdf5e44beb1c7d327da18c5b7932a807fb291dbf592` |

The audit script rejects LFS pointers and requires captures outside the
checkout. Source-safe fixtures exercise lifecycle and input behavior in CI.
The installed-asset mirror and batching checks are explicit additional gates;
their absence is a reported skip in a public checkout.

Reproduce the real-model browser check with separately installed assets:

```sh
cd frontend
node scripts/audit-cockpit-runtime.mjs \
  --brz "$BRZ_GLB" --hero "$VESPER_GLB" \
  --chromium "$CHROMIUM_BIN" --output /tmp/avensky-cockpit-runtime \
  --steering-sweep --rain
```

Focused source checks:

```sh
npm --prefix frontend run typecheck
cd frontend
node --test --test-concurrency=1 \
  tests/driver-cockpit.test.mjs tests/world-cockpit-controls.test.mjs \
  tests/cockpit-canvas-gauges.test.mjs tests/brz-column-targets.test.mjs \
  tests/rear-view-mirror.test.mjs tests/driver-steering.test.mjs \
  tests/local-hero-seat.test.mjs tests/local-hero-presentation.test.mjs \
  tests/driving-camera-runtime.test.mjs tests/starter-driver-camera.test.mjs \
  tests/starter-armament.test.mjs tests/secondary-vehicle-views.test.mjs \
  tests/city-render-budget.test.mjs
AVENSKY_BRZ_GLB="$BRZ_GLB" AVENSKY_HERO_GLB="$HERO_GLB" node --test tests/rear-view-mirror.test.mjs
AVENSKY_BRZ_MODEL_PATH="$BRZ_GLB" node --test \
  --test-name-pattern='installed brz' tests/static-vehicle-batches.test.mjs
```

### Original cockpit audit results

These measurements predate the map and Keys close-ups. For the current
control layout, check Get out while stopped in Keys, then use Back and
verify that neither Get out nor Comms covers the passenger side in Driver.

The final source passed `npm --prefix frontend run typecheck`, ESLint over the
44 changed TypeScript source/preview files, and
`RAYON_NUM_THREADS=2 npm --prefix frontend run build -- --mode staging --outDir /tmp/cockpit-staging-build`.
The staging output contains no raw GLBs; its index and garage-runtime module
references resolve. The existing large-chunk advisory remains a build warning.

The required game-boundary, menu-routing and pose-pack command passed all 10
tests. The combined starter-driver-camera and driving-camera-runtime command
passed all 20. The actual-source rear-camera suite passed all five cases,
including the render-state and DPR checks. Secondary-view registry, fleet and
occupant checks passed all 12 cases. City rendering passed 11 source-safe cases;
the separately installed road GLB case was explicitly skipped in this checkout.
Native instrument batching also passed against the full installed BRZ.

The final real-model browser command completed 19 captured scenarios without a
page error. Every capture retained one native cockpit owner and zero legacy
wheel, minimap or radio elements. Browser hit testing, dragging and release of
the actual wheel passed at 1280 × 720, 844 × 390, 568 × 320 and 390 × 844.
The actual rear fleet remained present throughout. At DPR 1, 0.75 and 2, its
384 × 120 sensor image retained identical red-body bounds and pixel counts,
verifying that canvas scaling neither crops nor resizes the camera image.
All four local wheel hubs followed every captured body pose.

Rain used the authored 861-vertex curved windshield. Switching OFF during an
active wiper pass preserved the moving sweep, then completed it and parked at
zero while rain continued accumulating. The stopped view exposed Get out.
Hovering the racing gauges left the foreground overlay closed; an explicit
click opened Controls. Partial and full-turn captures, landscape layouts,
the rear display and both rain states were visually inspected.

The Driving controls PR workflow includes the cockpit, steering, seating,
unarmed presentation, notification, batching, rear-view, fleet and city
regressions. Environment isolation runs the quest/armament checks and full Rust
server suite before merge. Full Cargo validation is delegated to that CI gate;
it was not run in this disk-constrained local checkout.

### Performance boundaries

Protecting the native cluster, head unit, column and mirror housing from static
batching retains 18 batches from 131 eligible source meshes, saving 113 draw
ranges. The measured full model has 204,815 triangles before and after batching,
with 14,482,038 bytes of derived geometry. Source buffers, paint isolation and
source restoration are checked separately. This is geometry/draw-range evidence;
it does not establish a complete-scene GPU speedup.

### Remaining evidence

The browser audit uses desktop Chromium with software WebGL at desktop,
landscape-phone and portrait-phone viewport sizes. It establishes rendered
geometry and browser input behavior for the supplied Vesper outfit. It does not
establish physical-phone performance, native Rook fit, arbitrary wardrobe
combinations, a real controller drive or a two-player live server drive. Those
remain separate staging checks.
