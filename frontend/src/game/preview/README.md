# Vehicle-selection garage

Sign-in, character selection, the Play menu, and Heroes share the live `/models/world/garage_special.glb` object. `LiveGarage.tsx` owns the canvas, the room and the entry camera. `prepareGarageDisplay.ts` applies material changes to the authored meshes. Changes here apply to every garage screen. VehiclePreview adds its actors, camera and optional turntable to that same scene. The empty room renders on demand. Its mechanics floor uses the original continuous slab in BASE_Full. The vehicle owns the inspection disk and its reflection. In the main garage the same honeycomb finish sits over the slab at the home parking coordinates. Only the ring under the glass spins during boarding. The parked car, door hinge and actor stay in world space, and the floor remains in place during manual driving and Enter World.

The boarding controller samples the walking rig before the deck reads its feet. Each grounded shoe and the two shoulders of each loaded road tire light the honeycombs they touch. When a contact leaves, the seam fades over 580 ms. A held contact stays lit without keeping the renderer awake. The inspection turntable samples tire positions in deck space, including wheel offsets and axle lift.

Garage Theme seeds a 22-second spectrum loop with a gentle 4.8-second pulse at idle. The fins and room lights keep at least 68% of the selected companion colors throughout the cycle. Tire marks and the thin rim trace use the garage accent. The 16 outer markers always follow the app theme. Choose Follow app theme to link the entire garage. Switching palettes preserves the spin, pulse and pressure contacts. A visible demand canvas wakes at 10 Hz while the effect is active. Four waves of color run along the 32 curved fins, with a bright leading fin and a fading tail. Lifting the driver handle winds up the rotor beneath the glass. Tire motion accelerates both the rotor and the independent color chase. Each frame advances the rotor less than half a fin to avoid apparent reversal at low frame rates. Two moving glints pulse on the rim as the blades accelerate. Two fixed lights spread the color through the room with a smooth rise in brightness. The strongest glow follows actual travel in either direction while the car is over the deck. Reduced motion freezes the blades and color and removes the glints. High contrast keeps the glass white at reduced brightness and disables the room tint.

Boarding opens a closed driver door to three quarters of its usual travel (45° on the FR-S). A door already fully open keeps its full swing. The driver grips the fixed interior pull before the panel starts moving and holds through the latch. This pull stays attached when the optional release lever is disabled. Manual controls and exit retain the normal range. The route planner opens the chosen shutter during the walk. The chase camera pushes toward the rear glass and cuts into the driver seat 4.35 m before the shutter. The head mask follows that cut and restores the actor on departure or cancellation. The FR-S garage camera moves 15 cm forward and 5 cm lower than its driving preset to clear the upper cage bar. A 9° downward pitch frames the palms over the gauges at 66° vertical field of view (71° in portrait). The world keeps its own camera settings. Reduced motion keeps the fixed shot.

Daylight follows shutter height and the admitted sky. A low sun and a single group of coastal palms beyond the driving limit stay visible through the windshield. The final garage frame remains until the first live driver frame is ready. A 140 ms dip and 60 ms hold at black lead into a 480 ms world reveal. Night stays neutral.

The FR-S uses its BRZ wheel assemblies as complete groups. The tire width locates each hub along the measured brake disc axis. The disc locates its radial center. A steering carrier holds the rotating group so suspension, steering and camber stay separate. The entry animation uses the door’s actual handle, the low coupe sill and the space under the roof to position the driver.

Run `node --test --test-concurrency=1 tests/garage-{turbine,tire-pressure,boarding-shutter,entry,board-driver,rims,drive-admission,world-reveal}.test.mjs tests/brz-wheel-pivot.test.mjs` from the frontend directory. On staging, select a road vehicle, change Garage Theme, and try Enter World. Watch the tires, footsteps, handle, seating, ring and first world frame. Also test manual Drive in both directions, cancellation during the walk, a rejected join and retry.

## How to edit

To change selection-stage placement, edit previewPlacement.ts / garagePlacement.ts. For a placeable garage, change worldBuilder/models and rebuild measured placement colliders; preview decoration must not become guessed physics.

Garage and Wardrobe share camera icons through `PreviewCameraViewIcon`.
Vehicle views use `PreviewCameraSelect` inside the `PreviewCameraAngles`
popover, which owns keyboard focus, Escape and controller Back. Wardrobe uses
`FittingCameraSelect` for its camera rail. Landscape phones show two columns.
The center control pauses or resumes the pose, its neighbors turn the actor,
and the outer pair orbit the room.
Adjust shared control styles in
`previewControls.css` and palette colors in the [theme catalog](../../theme/README.md).

## Heroes vehicle loading

The bottom strip mounts two to six cached or factory portraits at a time.
Each visible fleet portrait decodes independently (256 × 150). A full six-card
fleet row is 921,600 bytes of uncompressed RGBA, down from 11,550,720 for the
former shared sheet. These are pixel counts, not measured device memory.
Class, make (Road), size (other sections), and collection are workshop filters.
The strip stores a result index so a phone rotation keeps that car on the page. Keyboard focus,
search and paging have no loader side effects. A road selection waits 100 ms
before requesting the near exterior. For vehicles without a near exterior,
the station waits 320 ms and uses an installed medium model or the original.

The vehicle directory separates vehicle type from access. Garage entries
keep their career IDs. A fleet trial needs an installed model and a marina
to launch. A missing model stays in Preview only. Changing a filter leaves
the vehicle on the pad alone. Back restores the type, access, search and page.

### Color, glass and engine checks

The scaled display adds a rim to opaque surfaces. It keeps the model's materials
so hull textures, deck markings, painted vertices, navigation lights and glass
remain visible. The BRZ near and medium previews split their black trim into
five draw groups using the same buffers. This adds four draws for the selected
preview only. Recheck those ranges after changing either exterior.

Garage mirrors reuse the room's lighting probe. A box projection supplies the
bay and floor between reflected lights. Orbit the car or open a door to check
that the highlights move while painted mirror caps keep their color. This
preview omits moving actors and leaves the driving cameras unchanged.

Dedicated panes use a reflective coating. When glass shares trim, the full
vehicle uses measured triangle ranges in `mirrorFits.ts` or the cockpit's
`mirrorParts.ts`. On the 1998 Supra, check both door panes and the center
mirror. The exhaust shares the door material name and must stay chrome.
The open Rubicon uses pillar mounts. FR-S and Camaro browse models have
separate near and medium fits. Run `node --test tests/garage-mirrors.test.mjs
tests/fleet-mirror-inlays.test.mjs` from `frontend` with the models hydrated
after replacing a mesh.

For glass checks, look through the BRZ from both sides and the rear, then open
Inspect. Compare the Skyline and Sierra with their portraits. In the Patrol,
look for a solid hood and tires, transparent windows and intact grille cutouts.
Check both a colored miniature and an installed ship. The Patrol requires
its private trial asset for visual verification.

In Engine, choose a kit and press Rev. Compare plays the installed setup.
Only installing a kit changes the local driving sound. The workshop uses a
short synthesized pull. Driving keeps the existing recorded starter handoff.

Run `node --test --test-concurrency=1 tests/brz-fleet-windows.test.mjs tests/vehicle-window-coverage.test.mjs tests/trial-surfaces.test.mjs tests/fleet-hologram.test.mjs tests/engine-rev.test.mjs tests/workshop-search.test.mjs`
from the frontend directory with the catalog GLBs available.

### Refresh the portraits

The model catalog supplies 17 garage renders and 14 fleet renders, including
the tender extracted from its parent ship. The other 34 fleet images use
the illustrated scale models. A portrait's source is independent of whether
a particular release can launch the vehicle.

From the frontend directory, use Node 24, Chromium and the full Git LFS files
under `public/models/vehicles`. The optional automation package is only
needed for this offline build.

```sh
npm install --no-save --package-lock=false playwright-core@1.56.1
CHROMIUM=/path/to/chromium node scripts/build-vehicle-portraits.mjs /tmp/vehicle-review
```

Review `proof.png` for orientation, appearance and framing. Copy the individual
WebPs from `heroes/` and `fleet/` to `public/images/heroes/` and `public/images/fleet/`.
Use the vehicle model ID for garage cars and the staging catalog ID for trials.
The factory AE86 uses Toyota 3E6 red over its existing black lower body. The
missing white paint fallback is corrected before player paint, both on original
material clones and on the new fleet mesh before caching. Its simplified rims
use the axle dimensions to limit the repair to uncolored hub vertices.

On the original AE86, `LightLenses` shares a material with the clear popup
lenses. Keep the fixed cover shader separate. The tint and the existing
instanced signal pass use local coordinates measured around x = −0.029 m.
The selected near and medium previews draw just their lens triangles with
a second material. Traffic still draws the shared trim with one material.
Wiper and seat colors use shared RGB attributes on the original mesh layout.
After a re-export, check the topology guards in `ae86Details.ts` and
`ae86DriverDoor.ts`, remeasure the lamp positions and run
`node --test tests/ae86-surfaces.test.mjs` with the full GLB installed.
Check both blinkers independently, braking with a signal and the open door
before refreshing the portrait.

Run `node --test tests/vehicle-catalog.test.mjs tests/fleet-hologram.test.mjs tests/vehicle-browse-ui.test.mjs`
and check the staging bundle size. No source meshes or proof files belong in the output.

### Inspect a vehicle

The swap control beside search exchanges the catalog and preview on screen.
Portrait layouts exchange the rows. The physical vehicle stays on the garage
pad. Only the measured opening and the camera projection move. Keep the same
room object, canvas, search, selection, paint, zoom and orientation. A change
in position alone does not fire ResizeObserver, so remeasure on a swap.

Inspect 3D opens the same turntable across the station. For career vehicles,
keep the painted exterior visible until full detail is ready and reuse the
model for Customize. Keep the two most recent detail references warm. Only
the model that owns the current rig can expose its controls. Set Main remains
a separate hold. Check that Back restores the page, search and selection.

Trial vehicles start loading after 280 ms on one selection. Inspect 3D skips
the delay. An abandoned download is aborted and an obsolete decode releases
its private geometry and materials. Bounds include height and the full path
of the hull during rotation. The floor reflection uses the existing stage.

The catalog and inspection render on demand. Zoom, drag, reset, asset arrival
and viewport changes wake the canvas. Inspection holds the chosen angle.
The room and platform use their original lighting. The detailed workshop
models receive an additional diffuse and specular fill on owned materials.
Preserve hook composition and cached-source ownership. See the [vehicle latency audit](../../../../docs/performance/audits/2026-12-02-vehicle-workshop/README.md)
for reproduction, image parity, work counts, and device-measurement limits.

## Performance camera

On road vehicles, Follow edits starts on. Opening a category sets the view
for its first part. Selecting a different part can move the camera again.
Changing stages only changes the estimates. Back restores the selected part
and a second Back returns to the whole car while following is enabled.

Turn off Follow edits to keep the current shot. Whole car resets zoom and
framing. A manual camera preset takes priority until the player chooses
Showroom or resumes following. Resuming targets the current part immediately.

The camera uses the detailed vehicle's measured bounds and tire contact
points in local space. Keep the part and category targets in sync in
vehicleDetailViews.ts and upgradeGroups.ts. Review transitions past the
garage rails, particularly those between the hood, exhaust and grille.

### Staging fleet check

Open [the staging fleet check](https://staging.avensky.com/?fleet-check) and choose
**Run fleet check**. It downloads the released models sequentially, ignoring
local imports. It checks each digest, decoded bounds, platform fit, wheel hubs,
glazing, paint restoration, portrait slot and the dimensions of the shared sheet.
It does not drive the cars or judge the appearance of a rendered portrait.

For a smaller run, [check the three work pickups](https://staging.avensky.com/?fleet-check=work-pickups).
This checks their separate portrait strip and all 15 paintable parts on
each pickup. Inspect the grille, wheel centers and tailgate in the garage.
The Strand Rescue 08 door graphics and both Baja Sprint spares should remain.

Compare the Sierra with smaller cars from the same Vehicle view. Light smoke
is the default until a profile saves a different tint on this device. Inspect
both sides of the Enforcer and Interceptor after their full models load.
Their 2K markings depend on the original door UVs. The GT-R retains its own map.
Storage labels describe suitable destinations. Home parking requires an
accessible, measured bay from the property system.

### Software rendering and staging review

On SwiftShader, llvmpipe and other detected software drivers the shared room
caps the backing buffer at 900,000 pixels, skips the bloom and planar passes,
and uses one direct light per decorative bank. The emissive surfaces, glow
quads and fixture probe remain. Hardware keeps its existing quality settings.
On private regional staging, a detected software renderer or unavailable
WebGL context opens the overhead view. Use `?garage-safe` to request it
directly, including on devices that hide the renderer. Both Enter World and
Drive use the normal garage spawn and server checks. The overhead view uses
a BRZ loaner if necessary and leaves the saved favorite alone. If the
renderer stops during boarding, choose Enter World again to retry.
If the tab crashes during the first 30 seconds of garage startup, reload
that tab within two minutes of startup for one overhead attempt. A
tab-local timestamp clears on normal navigation or after 30 seconds.
When tab storage is unavailable, use `?garage-safe` directly.

Remove `?garage-safe` to return to the usual 3D view on hardware. Use
`?garage-3d` to test 3D on a software driver with a working WebGL context.
Elsewhere, `?garage-safe` forces the software budget.
Run `node --test tests/garage-budget.test.mjs` to compare 12 direct lights
with one on a 12-bulb work light and check the pixel ceiling.

For a staging-only visual review use `?vehicle-review=landcruiser` or
`?vehicle-review=sierra`. This mounts the Vehicle chooser on the live garage
without starting the character roster or the game connection. Check normal
character entry separately. This shortcut cannot verify profile saves.

### Point Loma circuit on private staging

With the corrected Point Loma room active as the regional main world, use
`?ib-loop-check` on staging. Check room status, choose the reviewed private
Point Loma guide and start the BRZ lap. Keep the tab open. The guide stays
local. The server chooses a fixed starting position for this run and requires
an empty grid, a fresh signed-in departure and the pinned collision release.
Ordinary Enter World departures still use the garage pads.

The clock runs from the first forward crossing to the second. The runout
allows the BRZ to stop. Inspect tire contact, travel and load along with the
Voltaire and Famosa samples. A stopped or interrupted run is incomplete.
A grid lap does not verify the drive from the garage to the circuit.

### Interrupted manual handoff

Leaving gameplay before the garage reveal releases the manual driving controls.
Run `npm --prefix frontend run test:garage-exit` for the consolidated CI suite.
