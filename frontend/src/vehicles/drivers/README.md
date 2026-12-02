# Local hero and remote driver presentation

The local occupied road/tracked vehicle uses the player's selected hero, with
the same saved face, hair and outfit shown in the garage and on foot. Remote
occupied vehicles retain the deliberately small, instanced representation
described below. No detailed profile, character GLB, fitting pass or mixer is
created for each remote car.

## Selected local hero

`LocalHeroDriver` yields to an on-foot actor or a pending/active vehicle entry
or exit. The pending presenter keeps the hero seated and visible until an
authoritative actor arrives. `HubAvatar` places the seated character on the
same interpolated vehicle pose and `modelOffset` as the car. `GameplayDrivers`
excludes the local ID from the procedural fleet, so the seat cannot contain
both the real hero and a generic silhouette.

The committed `usePreparedHero` lease keeps one idle selected model between
garage, seated and on-foot presenters. It retains the prepared skeleton,
owned materials and fitted wardrobe; it does not copy the GLTF or fit the
clothing again at each handoff. An overlapping presenter waits for the current
owner to release instead of reparenting a live Object3D. A matching cached
wardrobe preview bypasses portrait-tier body/garment downloads. A hairstyle
that was still pending in the garage continues its own request and upgrades
the retained preview once it is compatible and ready. Cold entry keeps the
existing asset resolver and local failure boundary.

Garage release starts only after admission has selected the sandbox and the
garage frame is being held. Boarding, emote, cloth and lighting controllers
finish before ownership changes. The lease restores bone/root transforms,
morph weights, visibility, raycasts and baseline shader hooks; pony offsets
are reset as well. This prevents a late garage cleanup, dissolve shader or
garage-only lighting boost from changing the live world actor. A canceled
admission can reclaim its prior model. Account/career changes retire the
cache; reconnects retain it using the existing cached owner/slot contract.

`localHeroSeat.ts` uses `GARAGE_STATIONS` and the existing cockpit solver once
per mount/vehicle change for the actual rig's hips, roof, wheel and pedals.
The parent vehicle transform then carries that pose. Driving does not build
walking clips or run cockpit IK every frame. First-person view hides only
head/hair/headwear surfaces around the camera, retaining the selected body
and hands. Exterior views restore each surface's exact previous visibility.

This improves identity and removes repeated preparation; the detailed local
model costs more rendering work than the old 592-triangle silhouette. See the
[real-asset audit](../../../../docs/performance/audits/2026-12-02-hero-continuity/local-hero-driving.md)
for measured draws/triangles and the controlled browser probe's limits.

## Appearance and occupancy

`DriverAppearance` is defined in
[`driverAppearance.ts`](../../game/characters/driverAppearance.ts). It carries
body silhouette, skin/hair colors, short/long/no hair, optional headwear and its
color, and the broad top/bottom colors. The server reduces the selected profile
when spawning or equipping a player. Compact snapshot version 3 appends this
optional `driver` field; the existing version 1/2 decoders remain supported.

Missing/null `entity.driver` means unoccupied. The renderer never fills a vacant
vehicle with a fallback character. Versions 1/2 therefore display no occupants.
Retained practice vehicles keep their driver during a reconnect lease: the
character/vehicle is still represented in the world even while its socket is
offline. Resuming preserves that appearance; removing the entity removes it.
The remote fleet reads appearance from the current snapshot on each frame, so
the existing roster selector can continue suppressing React renders for pose
packets. Removing an occupant clears its instances immediately, including
between visibility polls. Palette/body changes do not rebuild the geometry.

Only the network vehicle roster mounts this component. Static parked map props,
hidden/collider-only views and the local selection preview do not gain a
gameplay occupant. Naval bridges are excluded: their authored units and ship
transforms need a separate calibration.

## Remote rendering budget and update path

The remote fleet shares eight possible instanced batches and one texture-free
Lambert material. A visible occupant uses three to five batches: skin, one body
shape, bottom, optional hair and optional headwear. Male, female and neutral
torsos have different shoulder/waist geometry. Instance colors preserve the
main outfit palette without a material or scene graph per character.

| Budget | Amount |
| --- | ---: |
| Maximum triangles per visible occupant | 592 |
| Shared geometry attribute/index data, all variants | 34,488 bytes |
| Maximum occupied-fleet draw calls | 8 |
| Shared materials | 1 |
| Character textures, skinned meshes, bones, mixers | 0 |
| Instance transform/color storage per roster capacity | 608 bytes |

These are source/CPU buffer budgets, not measured browser frame times or total
GPU memory. Actual rendered draw calls depend on which silhouette/hair variants
are visible. Sixty-four drivers still use at most eight draws; the mesh count
does not grow with the number of occupants.

One frame callback uses the same interpolated poses as the cars. Reusable
matrices/vectors and color objects avoid per-occupant frame allocations.
Transform/color buffers are uploaded only when their contents change. Colors
are parsed only when the corresponding appearance value changes.

Visibility is evaluated at 10 Hz using the projected upper-body height and a
frustum sphere. Normal mode enters at 8 CSS pixels; low-detail mode enters at 12.
The leave threshold is 72% of the enter threshold, reducing threshold flicker.
An omitted occupant performs no interpolation or transform work between polls.
Zoom affects projected size naturally, including orthographic/scoped views.
Newly visible occupants can take up to 100 ms to appear.

## Cabin placement and ownership

`driverCabin.ts` reuses the fitting-room `GARAGE_STATIONS` seat side, seat height,
roof clearance and tracked-vehicle units. Headwear lowers the seat fit enough
to remain below the roof. `roadLamps.modelOffset` supplies the same imported
visual frame used by local cars, or the measured tire-floor offset for remote
LOD cars. The tank adds its existing baked source-floor correction when no
detailed visual-alignment report exists.

The remote pose is a static seated silhouette. It does not solve wheel/hand contact,
pedals, cloth clearance or emote poses. Those details belong to the fitting-room
representation. Cabin geometry hides most of the lap and legs in normal views.

All geometry, instance buffers and the material are created in the committed
layout effect and disposed on roster replacement/unmount. An abandoned React
render creates no GPU resources. StrictMode effect replay disposes the previous
committed fleet before creating a fresh one. The remote fleet does not retain
prior rooms, profiles or driver scenes.

## Validation and remaining checks

Run `node --test tests/gameplay-drivers.test.mjs` from `frontend`. The regression
checks exercise real geometry/batch/frame code: the triangle and draw budgets,
three body silhouettes, every supported seat/roof calibration, pixel
hysteresis, live appearance/occupancy updates without roster changes,
interpolated transform placement, suppression of culled work, unchanged-buffer
reuse, and complete/idempotent disposal.

Additional local regressions are `prepared-hero-lease`, `prepared-hero-react`,
`local-hero-seat`, `local-hero-presentation`, `retained-hero-hair`,
`garage-board-driver` and `hub-character-renderer`. They cover exclusive
ownership, effect replay, cancellation/reconnect/account cleanup, late selected
hair completion, one local occupant, interpolated offsets, empty occupancy and
both authored hero rigs in BRZ/AE86 seats.

`scripts/audit-local-hero-driving.mjs` loads the existing real hero/car assets
in a controlled browser scene and records source-safe lifecycle and renderer
metrics. Optional screenshots must remain outside the repository. Physical
desktop/mobile frame time, large occupied-world scenes and custom saved
camera/wardrobe combinations still require playtesting; no FPS or VRAM
improvement is inferred from the Node tests or software WebGL probe.
