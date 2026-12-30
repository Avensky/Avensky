# Garage and vehicle lifecycle audit

Scope covers the playable garage, fleet and customization views, player vehicle admission, recovery and delivery. Baseline is `1db556eb7f0f`. Paths below are relative to `frontend/src/game` or `avenlab-server/src` unless stated otherwise.

## What caused the jump

Opening the workshop replaced the parked deck with a different turntable. The parked center was approximately (−3.10, 0, 0.80) and the inspection center was (0.93, 0, 1.285). That is a 4.06 m shift, plus a diameter change from 6.2 m to roughly 7.77 m. The furnishings disappeared when the roster unmounted. The shell itself stayed in place. Independently, a projected pickup could inherit the BRZ's identity or camera even while the mesh showed a truck.

The room now owns one 6.2 m platform aligned with the middle shutter. Its center is at the shutter's X and Z = 3.42 m in garage coordinates. This clears the default lifts and storage while keeping a straight exit. The character, inspection camera and driving camera can move independently. Turning the inspection model, boarding, reversing or driving away never translates the room. Selecting another model replaces the temporary vehicle. Returning from a menu preserves a manually moved car until the next materialization.

## Where changes belong

| Responsibility | Existing owner to extend | Consolidation and remaining boundaries |
| --- | --- | --- |
| Shell, lights, fixtures, deck | `preview/LiveGarageScene.tsx`, `GarageRoom` in `preview/GarageMenuFurnishings.tsx` | One live room slot sits beside the preview contents. Parked and workshop modes share the deck and furnishings. Visitors retain their own visibility rules. Keep the independent wardrobe and standalone preview paths separate. |
| Placement, walk start and clearance | `preview/garageServiceLayout.ts`, `garageDoorLayout.ts`, `garageWalkInput.ts` | Derive positions from `GARAGE_PARKING` and the door layout. Reserve the disk and the largest accepted departure corridor. The personal garage loader tries to relocate conflicting legacy items in memory using the editor's placement rules. It never writes a repaired save on load. Review a warning before saving a changed layout. |
| Selection and eligibility | `preview/garageProjection.ts`, `garageParkingVehicle.ts` | Authorize a projection against the account, career, default, titles, world and vehicle type. Resolve an explicit boarding choice, an eligible projection, then the saved hero. Unsupported saved vehicles and the overhead view use the loaner policy. Pickup identity stays with its fleet model. Materialization never grants ownership or changes a favorite. |
| Rendering and dimensions | `preview/garagePlacement.ts`, `GarageParkingMotion.tsx`, `garageParkingCamera.ts` | Both loaders share measured placement and one live footprint for boarding, walking and driving. Cached and detailed previews use the same framing calculation. Keep hero preparation and fleet asset loading distinct because their materials, wheel preparation and cache lifetimes differ. Preview meshes, thumbnails, LODs, cosmetics and reflected images do not create server bodies. |
| Camera, deck and controls | `preview/VehiclePreview.tsx`, `GarageTurbineDeck.tsx`, `RosterGaragePreview.tsx` | Frame the same anchor for inspection. Keep a single physical deck and transform tire samples relative to it. Use measured roof height for a pickup. Walking, inspection and driving keep their own input and lens settings. |
| Drive-out and retry | `preview/garageParkingStore.ts`, `social/launchGarageFleet.ts`, `social/openWorld.ts` | Bind the driver before waiting on imports or admission. Reject stale choices and mismatched retries. For manual hero entry a confirmed body survives a lost reply and is reused on retry. Animated boarding uses a provisional ticket. Fleet admission and career tickets retain their own validation. Both fleet eligibility checks use the same regional rule. |
| Player requests and special modes | `alpha/sessionActions.ts`, `social/launchGarageFleet.ts`, `social/StagingFleetPicker.tsx`, `social/WorldsPage.tsx` | `deploySelectedHero` owns the hero spawn request and matching acknowledgement. The garage launch adapter adds the regional home ticket to the fleet command. In-session runway practice and marina lobby entry share that command with different options. Neither is an alternative garage spawn. Taxi planning, minimap recovery controls, builder markers and traffic visuals do not authorize new player vehicles. |
| World placement and replication | `world_sessions.rs`, `server/staging_marina.rs` | Share `attach_spawned_vehicle` for a newly created player vehicle. The server chooses the valid spawn and attaches the body, sets model state and handles the existing announcement rule. Reattaching a retained body must preserve its state. Do not issue another spawn from the UI. |
| Travel, longbed and recovery | `rescue/rejoin.rs`, `rescue/delivery.rs`, `hub/travel.rs`, frontend `hub/longbed.ts` | Reuse the server's solo regional free-drive guard. Keep the client model list checked against the server. On-foot delivery, relocation in a car, ordinary recovery and career admission differ in ownership and physical state. Keep shortcuts out of multiplayer. |

## Regression checks

Run the garage tests from `frontend` with the project's Node version and installed dependencies.

```sh
node --test tests/garage-{parking-drive,parked-vehicle,drive-admission,boarding-shutter,board-driver,departure-route,angled-clearance,room-placement,bay-travel}.test.mjs
node --test tests/{personal-garage-save,menu-preview-lifecycle,vehicle-browse-ui}.test.mjs
```

The geometry checks cover the furnished layouts, full bay envelope, shutter and steering. Admission tests cover double submission, cancellation, failure and retry. Check client and server together whenever fleet eligibility changes. Run the repository's frontend build and server checks before deployment.

## Live acceptance

1. In the normal garage, stand near the tool chest. Compare the rim, door seams and lift positions before opening Vehicle, during Customize and after returning. Only the viewing angle and vehicle should change. Check a saved layout with props near the old center.
2. Materialize a BRZ, then the Baja. Check shadows, wheel contact, clearance while rotating, pickup roof view and third-person walking. Favorite only through the explicit action. Verify no second car appears and that an unchanged room keeps its heading.
3. Board, reverse a short distance, park and reopen the menu. Confirm the parked pose survives. Materialize the same model again to return it to the platform. Drive through the middle shutter. Verify a single admission and the correct world vehicle.
4. Repeat a failed admission and change the selection before retrying. Verify no substituted vehicle or duplicate body. Verify solo travel seated and on foot, longbed delivery and denial of solo shortcuts with another player present.

A passing geometry test cannot establish tire contact, visual continuity, camera occlusion or authored prop clearance for every mesh. Record those observations on staging with the normal hero and vehicle assets. The bay envelope limits straight departure. Rotating holograms are capped to the disk. A physically parked vehicle can extend beyond the disk into the protected lane. Check actual art before enlarging any limit.
