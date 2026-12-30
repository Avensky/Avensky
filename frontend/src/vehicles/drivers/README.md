# Road drivers and passengers

Occupied vehicles use the approved Vesper and Dorian rigs. The driver uses
the same selected appearance as the on-foot character. An incomplete model,
missing wardrobe asset or failed seat fit leaves the seat empty.

## Selected local hero

`RoadHeroDriver` yields to an on-foot actor or a pending or active vehicle entry
or exit. The pending presenter keeps the hero seated until an authoritative
actor arrives. `HubAvatar` places the seated character on the same interpolated
vehicle pose and `modelOffset` as the car.

The committed `usePreparedHero` lease keeps one idle selected model between
garage, seated and on-foot presenters. It retains the prepared skeleton,
owned materials and fitted wardrobe. It does not copy the GLTF or fit the
clothing again at each handoff. An overlapping presenter waits for the current
owner to release instead of reparenting a live Object3D. A matching cached
wardrobe preview bypasses portrait-tier body/garment downloads. A hairstyle
that was still pending in the garage continues its own request and upgrades
the retained preview once it is compatible and ready. Cold entry keeps the
existing asset resolver and local failure boundary.

Garage release starts only after admission has selected the sandbox and the
garage frame is being held. Boarding, emote, cloth and lighting controllers
finish before ownership changes. The lease restores bone/root transforms,
morph weights, visibility, raycasts and baseline shader hooks. Pony offsets
are reset as well. This prevents a late garage cleanup, dissolve shader or
garage-only lighting boost from changing the live world actor. A canceled
admission can reclaim its prior model. Account/career changes retire the
cache. Reconnects retain it using the existing cached owner/slot contract.

`localHeroSeat.ts` uses `GARAGE_STATIONS` and the existing cockpit solver once
per mount/vehicle change for the actual rig's hips, roof, wheel and pedals.
The parent vehicle transform then carries that pose. Driving does not build
walking clips or run cockpit IK every frame. First-person view hides only
head/hair/headwear surfaces around the camera, retaining the selected body
and hands. Exterior views restore each surface's exact previous visibility.

## Occupancy and visibility

The network `driver` field marks an occupied vehicle. Room characters supply
the selected wardrobe, and compact appearance packets can supply colors and
body choice. Drivers use `useHubAvatarLook` for the same resolution as walkers.
Parked props and empty cars never acquire a driver.

`GameplayDrivers` retains the local car and any taxi carrying the local player.
It checks the main and secondary cameras ten times per second for nearby
occupied vehicles. Normal detail mounts up to four other cabins within 30 m.
Low detail mounts two within 16 m. A 4 m margin limits churn near either
boundary. Distance and screen size control whether a hero is mounted.

`roadPassengers` gives a booked player priority over a stale dispatch seat.
The booking transfers the local hero lease from the walker to the seat.
NPC parties keep the same catalog variant by party index as they board.
`roadPassengerSpot` translates the ride-share catalog hip points into cushion
positions for the seated hero solver. The passenger group follows the car's
interpolated translation, rotation and alignment offset.

## Validation

Run `node --test tests/local-hero-presentation.test.mjs tests/road-hero-passengers.test.mjs`
from `frontend` to check lease handoff, independent remote rigs, moving taxis,
catalog seats, mirror visibility and distance limits. The legacy driver batch
is isolated to historical geometry tests and a CPU benchmark.

`scripts/audit-local-hero-driving.mjs` requires private Vesper, Dorian, BRZ and
AE86 assets. It measures a single selected driver in a controlled scene.
Keep optional screenshots outside the repository. Crowded scenes and custom
wardrobes still need device profiling.
