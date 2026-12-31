# Driving view and controls repair

## Integrated BRZ and FR-S cockpit

Driver view uses the detailed BRZ/FR-S model's steering wheel, native
instrument face and wiper hardware. Four gauge pods sit above the original
center vents. The installed racing interior retains its wheel and cage.

The default camera uses the seated driver's eye and looks slightly toward
the center console. Existing saved vehicle-camera profiles retain priority.
Instruments offers an explicit reset for the current driver's view.

The physical wheel turns with the existing steering input. Transparent,
accessible touch regions follow the projected wheel, horn and stalks. They use
the existing input sources, pointer ownership and release guards. The native
cluster displays confirmed speed, RPM, gear, fuel, coolant and warning state
on its fitted face.

Tap the cluster or the pods to fill the view with those instruments. The
pods show nitrous, condition, fuel and engine temperature in Free Drive.
In armed rooms the middle pair shows combat HP and ultimate charge.
Missing or stale readings display a dash. Hold the cluster to open
instrument settings.

Tap the navigation screen or the map button to the right of the ignition
to enlarge the map. The keyboard shortcuts are `=` and numeric keypad `+`.
Tap a road on the enlarged map to set a destination. Hold the map for the
phone's route planner. The close-up offers Gauges, Pods, Map, Keys and
Console. Keys brings the ignition, assists, Get out and Comms into reach.
Console shows the radio. Back, Escape or the camera-cycle control restores
the previous driving angle without changing the saved profile.

The fitted dashboard replaces the floating map, radio, climate panel,
hazard button, ignition and assist switches. The frame-rate and ping
strip also stays hidden. Turning away or resizing the window keeps the
same controls assigned to the dashboard. The pedals, handbrake and
shifter remain available. Switching views or disabling **Integrated
dashboard instruments** restores the saved HUD layout. A car without a
fitted console keeps the floating controls.

Vehicle entry now waits for the same detailed model used in the world. The
garage remains visible until the admitted player, room, vehicle and map match
and a complete model has drawn. Readiness is checked throughout the reveal,
including suspension during the fade. A bounded deadline and explicit retry
or reload recover failed loading. See [the menu handoff](MENU_DESIGN.md).

Wipers finish each outward-and-return cycle before adopting a new speed or
stopping. Rain follows the whole authored front glass, and its cleared area
uses the physical blade pivots and rubber spans. The local windshield's owned
glass material now receives the first-person tint; updating an unused shared
material previously left the real windshield too dark. See [weather](WEATHER.md).

Validation covers camera attachment, independent steering/pedal pointers,
foreground input ownership, profile restoration, projected fallbacks, stale
telemetry, resource disposal, full-model readiness, and wiper geometry/cycles.
Actual-model browser inspection is distinct from a connected staging drive.
Physical phone/controller performance and two-client rainy entry still require
device review; automated fixtures do not establish those results.

This change follows the request to remove the persistent Actions toolbar, fix
the world Driver camera, make the garage windows see-through, and fill the
Wardrobe motion cards with their drawings and an internal caption.

## Camera diagnosis

The regression fixture mounts production `Cameras`, Drei's default-camera
ownership, `PlayerCameraControls`, the editor rig, scope and inspection
controls with real stores and R3F frame ordering. WebGL drawing is stubbed and
snapshot interpolation is disabled to make the attachment measurements exact.
This is a camera-composition test, not a network timing or device benchmark.

| Reproduced case | Before | Corrected behavior |
| --- | --- | --- |
| Chase to Driver at a distant, rotated spawn | The first switched eye remained about 4.86 m from the seat. | View and vehicle changes start at their own anchor on the first available frame. |
| Pause over a moving car | The eye stopped updating; the test car moved about 52 m away from its attachment. | Camera following continues while the overlay retains input ownership. |
| Driver look-around | The eye orbited the chassis origin. | Only the view direction turns about the fixed seated eye. |
| Passing below a bridge | An X/Z-only ground guard lifted the eye from world Y 2.175 to 11.35. | The driver's position comes from the displayed chassis and its authoritative contacts. |
| Vehicle camera editor with pause | The rig could hand off to a different default seat. | The active editor rig keeps its exact profile beneath ordinary overlays. |

The change does not predict or alter the car's motion. Camera and model still
consume the shared vehicle pose. The seat follows pitch, roll and elevation,
including a defeated car's rollover; the exterior chase view retains its
existing upright wreck behavior. Walking, scope and inspection remain separate
owners with their existing floor safeguards. World authoring continues to use
its separate scene camera.

`tests/driving-camera-runtime.test.mjs` covers immediate view switching,
translation and rotation, menu input exclusion, fixed-eye look-around, an
overhead deck, combined turn/look/motion, a late snapshot after remount, a
BRZ-to-AE86 switch, a rolling wreck, scope/inspection ownership and the editor
profile under pause. The initial completed run reported 14 passing tests.

## Controls and motion tiles

The world HUD no longer mounts an Actions launcher or its brake-hint strip in
driving, walking, touch or hidden-HUD layouts. Camera and Pause stay in the
top-right header. Get out and Comms appear together in the Keys close-up or,
in layouts without a fitted console, beside the physical controls. Get out
uses the existing guarded world request.
Pending, transition, movement, room, career and vehicle checks remain intact.
The optional keyboard/controller Actions menu and its existing shortcuts remain
available; removing the toolbar does not remove Map, Mission Log or Controls.

The motion-card drawing fills its component. Its caption sits over a bottom
gradient within the image, with a separate favorite target and visible focus
and selection borders. The drawn assets, stable motion IDs, outfit draft and
Equip/Discard boundary remain unchanged. See [the animation pipeline](ANIMATION_PIPELINE.md).

## Garage glass

The installed BRZ and AE86 medium fleet exports mark `glass` as opaque with
alpha 1. Promoting from the transparent seed to one of those exports could
therefore close the windows visually. `prepareGarageFleetVehicle` now repairs
that exact role on owned material clones. It keeps source geometry, textures
and source materials unchanged.

The fleet bake includes dark glazing and some lamp covers in one draw. The
repair gives the dark glazing a neutral tint and 24% opacity while retaining
the brighter red and clear lamp classes' RGB and authored alpha. A single
transparent pass and disabled depth writes keep panes see-through from both
sides. Some dark headlight covers share the glazing class and also become
clearer; this does not add model-specific interior detail.

The production shader was rendered with the actual BRZ and AE86 medium GLBs.
Both windshields revealed the cabin and contrasting cards behind them. A GPU
readback measured window alpha 61/255 and opaque red/clear lamp samples
255/255. Source materials remained opaque and unmodified. The full multi-tier
garage audit exceeded the local browser's resources, so the successful visual
check loaded one medium GLB at a time. Sierra's medium asset was not locally
materialized. These checks do not establish physical-phone performance.

## Publication validation

Final integrated test, build and viewport results are recorded in the pull
request. Publish only after those checks pass and verify the staging publisher's
receipt for the merged commit. A green skipped deployment is not publication
evidence.
