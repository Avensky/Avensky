# Selected hero continuity while driving

## Finding and change

The previous local driver was a generated, low-detail silhouette. It did not
download an extra character GLB. Its maximum silhouette was 592 triangles,
and it shared instanced geometry/materials with the remote fleet. The detailed
selected hero was prepared independently in the garage and again for on-foot
world presentation. The visual identity switch, plus repeated preparation on
on-foot mount, was the relevant problem.

The local occupied car now uses the selected hero's prepared model. Remote
cars continue to use the inexpensive instanced fleet. Selection identity still
comes from the existing authoritative character, equipped/cached career, or
permitted device choice. No character IDs, save schema, inventory ownership or
network messages changed. An absent `snapshot.driver` remains an empty seat;
a saved character alone does not imply occupancy.

The handoff uses an exclusive lease, not two parents sharing one Three.js
Object3D. Its consumers wait for the outgoing owner to release. A committed
garage/model preview can therefore move to seated driving, an entry/exit
performance, and on-foot movement without another wardrobe fit or source
download. At most one idle selected model is retained. Remote/NPC models keep
their independent disposal lifecycle.

The garage releases only when `committingDeparture` and `screen === sandbox`
are both true. The commit flag alone is insufficient because admission can
still be pending or fail while the garage is visible. At the held-frame
boundary, the old boarding controller stops before the model lease releases.
Deferred controller cleanup completes before the incoming owner can apply its
pose. Bone transforms, root pose, morph weights, visibility, raycast handlers,
shader hooks and pony motion offsets are restored. Garage environment bounce
and materialization coverage do not follow the actor outdoors.

While an exit request prepares its vehicle rig or waits for the authority
frame, the preparing presenter retains the occupied car's pose and visible
seated hero. It switches to the authoritative on-foot/transition pose when
that arrives. Cancellation reclaims the same model. A social reconnect uses
the existing cached account/slot identity; actual logout/account/career changes
retire the cache.

A complete cached preview skips duplicate portrait-tier body and garment
requests. A selected fitted hairstyle that was still loading in the garage
continues its own request against the existing source skeleton. Completion
upgrades the appearance once, and an active entry/exit finishes before replacing
its rig. An optional failed attachment retains the current actor without a
per-frame retry loop. Cold direct entry still uses the established resolver
and per-actor failure boundary.

## Pose and camera behavior

The existing authored cabin stations provide seat side, roof, wheel and pedal
targets. The actual hero receives the cockpit pose once; its parent follows
the shared vehicle interpolation and visual-alignment offset afterward. No
walking clips are built while simply seated, and full cockpit IK is not run
every driving frame. Walking animation is created only when needed on foot or
for a vehicle transition.

First-person presentation hides head, hair and headwear surfaces close to the
eye while keeping the chosen body's hands and clothing. Exterior views restore
the exact prior visibility state. The real female and male rig fixtures were
checked in both BRZ and AE86 seats for driver side, seat depth, roof clearance,
hand/pedal reach, parent motion and reversible view masking.

The final browser fixture calls the production starter Driver-camera helper.
BRZ/FR-S/GT86 aliases now use the authored right-side seat, and AE86 aliases use
their authored left-side seat. Both camera points receive the same current
source-model offset as the car/hero before the displayed body rotation and
position are applied. A focused production-frame regression covers that
conversion, late alignment reports, aliases and saved-profile bypass. Existing
custom profiles remain in their original body-local coordinates. The browser
fixture renders the source frame; it does not establish that every custom
profile or other vehicle has the correct eye position.

## Controlled real-asset browser evidence

[`local-hero-driving-browser.json`](local-hero-driving-browser.json) records the
existing source asset hashes, Node/browser versions and measured scene counts.
The probe loaded the shipped Vesper portrait, Rook, BRZ and AE86 assets in a
deterministic scene. It did not connect to a server or alter player data.

Both heroes had **one preparation** across the fixture's garage → drive →
walk → re-enter sequence. Both had **zero additional preparations and zero
additional source-loader requests during the handoff**, preserved the same
root object, and waited for an overlapping owner without changing its parent.
The single measured initial JavaScript preparation was 111.6 ms for Vesper and
7.2 ms for Rook in the final run. Those numbers are observations from this fixture,
not device-wide load-time predictions; source complexity, fitted garments,
cache state and hardware differ.

The detailed local model increases rendering work. These are complete
controlled exterior-scene counts including the car and floor, comparing the
same view with the old procedural occupant versus the selected hero:

| Hero / vehicle | Previous proxy draws | Selected hero draws | Added draws | Added triangles |
| --- | ---: | ---: | ---: | ---: |
| Vesper / BRZ | 300 | 311 | 11 | 39,845 |
| Vesper / AE86 | 44 | 55 | 11 | 39,845 |
| Rook / BRZ | 300 | 314 | 14 | 39,088 |
| Rook / AE86 | 44 | 58 | 14 | 39,088 |

These deltas compare a scene with one procedural occupant. With remote drivers
already sharing the procedural batches, removing the local instance may not
remove any fleet draw calls; the detailed local model's incremental draws can
therefore be greater than this standalone comparison. The remote fleet's
592-triangle-per-occupant / eight-shared-draw limits are unchanged.

Private local visual inspection confirmed selected faces/bodies through the
car windows, seated hands at the wheel, head/hair exclusion in the authored
Driver default, and restoration in exterior/Chase views. Rendered licensed model
images were kept outside the repository; only source and numeric evidence are
included here.

## Regression coverage and limits

The focused serial Node run passed ten tests covering the lease pool, React
effect replay/overlap, actual GameplayDrivers/HubAvatars integration, both rig
seat fits, empty occupancy, garage admission and delayed boarding cleanup,
material wrapper restoration and cached account reconnect. The remote fleet's
eight existing geometry/budget/visibility/disposal regressions also passed.
Subsequent review added explicit pending/awaiting visibility, late-hair
completion, and updated retained-local ownership assertions in the existing
hub renderer suite; the combined integration gate records those final results.

Relevant tests from `frontend`:

```sh
node --test --test-concurrency=1 tests/prepared-hero-lease.test.mjs tests/prepared-hero-react.test.mjs tests/local-hero-seat.test.mjs tests/local-hero-presentation.test.mjs tests/retained-hero-hair.test.mjs tests/garage-board-driver.test.mjs tests/hub-character-renderer.test.mjs tests/gameplay-drivers.test.mjs
```

Reproduce the controlled browser probe after materializing the existing private
assets and configuring the local Playwright/Chromium runtime:

```sh
node scripts/audit-local-hero-driving.mjs --output /tmp/local-hero-driving.json
```

This is not a measured desktop/mobile FPS improvement, a networked staging
playthrough, or exhaustive validation of every wardrobe/camera/vehicle
combination. It removes repeated local preparation when a compatible hero is
already available and deliberately spends more rendering work to show the
actual selected character. Physical-device performance and large shared-world
vehicle populations remain separate measurements.
