# Gameplay ownership and the vehicle lifecycle

A connection admits the player to a room. The server places or recovers the actor and car. Only the live world can move them or complete a seat change. Crossing the garage threshold is ordinary movement. It never joins a room, deploys a car or switches controllers.

Use this map when changing a feature. Paths in the client column start at `frontend/src`. Server paths start at `avenlab-server/src`.

## Entry and continuity

| Responsibility | Client owner | Server authority and retirement decision |
| --- | --- | --- |
| Account, character and career | `net/socialClient.ts`, `store/social/socialStore.ts` | `server/identity.rs` and `server/characters.rs` own authenticated identity. `game/preview/garageDeviceSession.ts` derives the same display identity for the roster and device. A preview cannot grant a title or change careers. |
| Last location | `game/social/openWorld.ts` selects the installed room and checks advertised support. | `social/world_resume.rs` validates the saved positions. `server/parking/continuity.rs` saves and restores the walker and the parked car separately. Check career, map, model, copy, available space and residence. Resume an existing seat at rest. An explicit workshop choice starts at home. |
| Garage action | `game/menus/MainMenu.tsx` routes Enter World. `game/preview/driveGarageHero.ts` sends the workshop selection to that action. | Retire the separate Drive and Continue choices and the AE86 inspection-only Drive Out. The contextual station action is available when the station grid is hidden. |
| Vehicle choice | `game/preview/garageProjection.ts`, `garageParkingVehicle.ts` and `net/garageCopyContext.ts` | `server/garage.rs` checks collection and access. Keep the explicit copy, eligible projection, saved hero and supported loaner rules. `game/heroes/HeroWorkshop.tsx` shows the active number for multiple copies and rechecks it after saves. Once entry starts, `garageParkingStore.ts` checks the selected copy through the shared copy context. A late switch releases the provisional ticket through `garageAdmission.ts`. |
| World membership | `net/worldMembership.ts` constructs requests. `game/social/navigation.ts` handles lobby choices and validates the designated open world. | `server.rs` owns membership. Room codes, passwords, invitations and newly created rooms reuse the same lobby command. They cannot supply a provisional garage ticket. Leaving a room and cancelling a match queue have different effects. |
| One pending entry | `game/preview/garageParkingStore.ts` pins owner, career, selected car, destination and capability. `game/social/garageAdmission.ts` scopes the ticket, cancellation and completion. | Check the connection generation. Release only the seat acquired for that attempt. Reject changed identities, stale completions and duplicate submissions. Hero and fleet adapters share that lifecycle. No local driving or cinematic clock can trigger a join. |
| Vehicle deployment | `net/vehicleSpawn.ts` serializes setup, hero and reconnect requests. `game/alpha/sessionActions.ts` enters play after confirmation. | `server.rs` validates the request. `world_sessions.rs` creates and attaches a new body. Preserve an existing body. Setup waits for the matching acknowledgement. `net/rustSocket.ts` keeps its reconnect deadline and snapshot checks and omits a mode change. |
| Fleet selection | `net/fleetSelection.ts` supplies one command for garage, picker, marina, jobs and construction. | `server/staging_marina.rs` validates the selected craft and route. Both vehicle families use `garage_site` and `arrive_in_garage` for home arrival. Keep work, runway, maritime and numbered vehicle restrictions at their owners. |
| First visible world frame | `game/preview/GarageWorldReveal.tsx` and `game/modes/WorldEntryScene.tsx` | Keep the previous image until the matching actor, vehicle or walking pose, camera and ground have painted. Discard stale frames. A 45-second presentation timeout allows recovery. A confirmed session survives a rendering failure. |

## Simulation, controls and presentation

| Responsibility | Owner | Retired path or retained boundary |
| --- | --- | --- |
| World and actor lifetime | `App.tsx`, `game/GameUI.tsx`, `game/modes/sandbox/SandBox.tsx` and `vehicles/VehicleScene.tsx` | The installed walkable main room owns one live scene and player. Sign-in, selection, fitting and placement use a preview. Rooms without physical garage support still use server admission. There is no client parking game in either case. |
| Vehicle controls | `controls/inputRouting.ts`, `store/input/inputStore.ts`, `net/inputSender.ts` | Keyboard, touch and gamepad feed the same input owner. One sender routes walking or vehicle input. Remove the local pedals, manual Park, steering, camera shortcuts, brake rules and parking overlay. See [driving controls](DRIVING_CONTROLS.md). |
| Walking and boarding | `game/hub/hubControls.ts`, server `hub.rs` and `hub/boarding.rs` | Walk into reach. Movement and cancellation can interrupt an unfinished attempt. A nearby blocker must stay in reach, with one contribution per player and attempt. The server uses health and remaining grip. Equal opponents have even odds. Two equal blockers together have a two-thirds chance. Client animation never awards the seat. |
| Physics and replication | Server `physics.rs`, `vehicle_forces.rs`, `vehicle_state.rs` and `world_sessions.rs`. Client `net/rustSocket.ts` and `hooks/usePhysicsInterpolator.ts`. | The world owns acceleration, tires, contact, damage and motion across the door. Retire the menu bicycle model, automatic route, local shutter timing and exit apron. Client interpolation, tire display and placement measurements have no authority over a body. |
| Room and placement | `game/preview/LiveGarageScene.tsx`, `GarageMenuFurnishings.tsx`, `garageServiceLayout.ts` and `garageDoorLayout.ts` | Keep one preview room and the 6.2 m deck at the center shutter, Z = 3.42 m. Preserve saved furniture. The editor checks clearances and offers explicit saves. `garageParkingPhysics.ts` is static geometry for placement and clearance checks. |
| Car art and inspection | `game/preview/garagePlacement.ts`, `GarageParkingMotion.tsx`, `VehiclePreview.tsx` and `GarageTurbineDeck.tsx` | Share the model cache and fixed anchor. The menu display has no motion loop. Retain different hero and fleet material preparation. Cockpit inspection, camera rotation and pose sampling cannot request a seat. Retire the second driver rig, temporary fleet door shader and travel sequence. |
| Sound | `audio/VehicleAudioScene.tsx`, `audio/recordedVehicleEngine.ts`, `audio/SceneAmbience.tsx` | The live mix owns engine layers and listener movement. Remove the menu departure engine, independent travel timer and shutter-driven audio. Keep local audition, radio range, volume, mute and visibility handling. |
| Modes and results | `game/alpha/sessionActions.ts`, `store/alpha/alphaStore.ts`, server `server/alpha_sessions.rs` and `server/matches.rs` | Matchmaking chooses eligible play. Practice, editor tests and match recovery reuse deployment. They retain different map, queue and recovery checks. |
| Saved builds and equipment | `net/rideSetup.ts`, `net/garageGearSync.ts`, server `server/garage_gear.rs` and `vehicle_setup.rs` | Use the equipped copy's validated setup. Preview changes, orders, claims, favorites and paid application are separate player decisions. Never create a second parts catalog to admit a car. |
| Parking, travel and recovery | `net/parking.ts`, `game/hub/longbed.ts`, server `server/parking.rs`, `hub/travel.rs`, `rescue/rejoin.rs` and `rescue/delivery.rs` | Reservation, on-foot delivery, seated relocation, towing and recovery differ in ownership and physical state. Retain solo regional guards and multiplayer denial. They do not bypass ordinary entry. |
| Jobs, transit and combat | `store/missions/dispatchStore.ts`, `game/hub/JobsBoard.tsx`, `combat`, server `server/dispatch.rs`, `server/bus.rs`, `server/rideshare.rs`, `vehicle_health.rs` and `vehicle_life.rs` | Keep dispatch, passenger, damage and revival rules on the server. HUDs and target previews can present state and request actions. They cannot change who occupies a car. |

## Other competing paths

| Former overlap | Current owner and boundary |
| --- | --- |
| Old scene wrappers, arrow selectors, loading screen, demonstration roster and revolving camera | `game/GameUI.tsx` mounts `game/modes/WorldContents.tsx`, `game/alpha/HeroSelection.tsx`, `game/modes/sandbox/SandboxSetup.tsx` and `game/ModeLoadingScreen.tsx` for their respective states. `effects/Cameras.tsx` chooses the live view. Removed the orphan components and exports, including the garage-only hint dismiss button. Keep optional prompts in active controls. |
| Taxi phone and dispatch vehicle release | `game/hub/vehicleReclaim.ts` derives one action from the current server board. The walking and driving views share the label, eligibility, pending lock and dispatch command. Taxi destination selection stays on the phone. The Harbor home visit retains its room and walker. |
| Rollover assistance, cockpit service and map recovery | `net/roadside.ts` owns command fields and validates world and ticket. The server distinguishes a helper's target, confirmed righting, a road rejoin and ordinary reset. |
| Surface and camera installation lookups | `net/regionalInstallation.ts` shares an in-flight receipt for one connection, account, career, world, revision and overview choice. Successful and failed reads are released. Each consumer checks whether its own scene is still active. The chart's road overview stays distinct. |
| Rendering preferences and diagnostics | `game/menus/SettingsMenu.tsx` owns display controls. Debugger opens that tab and remembers the parent. Captures owns the performance overlay. Never add another view distance or interpolation control to Debugger. |
| Player profile, session hero and queue | `net/socialClient.ts` validates the display name and owns rename, refresh, hero selection and mode cancellation. Keep the editor's hero choice and the queue's Back action. A cleared hero and an abandoned room are different requests. |
| Editor and coastal test drive | `worldBuilder/document/editorApplyRequest.ts` owns the apply command and byte calculation, using `net/socialPacket.ts` for the same envelope as the transport. Preserve prepublished coastal bytes, the installed base checks and authored map limits. |
| Independent callers outside gameplay | The dedicated staging lap driver tests the wire protocol separately. The app graph check keeps it out of normal play. `game/hub/worldTransportRequests.ts` models planning fixtures only. Offline geometry, wardrobe thumbnails, diagnostics, sign-in entry points and saved-map recipes can be absent from the game graph and still have legitimate callers. |

## How to repeat the audit

With Node 24 and frontend dependencies installed, run from the repository root.

```sh
node frontend/scripts/garage-ownership.mjs --audit
npm --prefix frontend run typecheck
cd frontend
node --test --test-concurrency=1 tests/garage-drive-controls.test.mjs tests/garage-drive-admission.test.mjs tests/garage-chunk-recovery.test.mjs tests/garage-boarding-shutter.test.mjs tests/garage-audio-continuity.test.mjs tests/garage-world-reveal.test.mjs tests/social-worlds.test.mjs tests/session-recovery.test.mjs tests/harbor-dispatch.test.mjs tests/menu-interactions.test.mjs tests/startup-menu.test.mjs
```

The ownership check rejects extra or missing client definitions for the listed commands and identifiers from the retired controllers. Audit mode reports static imports, literal actions, protocol references, preview consumers and equal client function bodies of at least 320 normalized characters. Review each candidate against its callers before deletion. Dynamic dispatch, conditional code, native behavior and differently written algorithms require separate review. The Rust scan reports protocol references. Rust tests exercise authority.

The initial exact matches were in world authoring. Keep the frozen yacht club recipe for saved layouts. The road and canal in `libraryCatalog.ts` now share one generator for rock and collision geometry. `unified-mountain-study.test.mjs` pins both cell grids, the bed and the non-solid water. Use saved-layout fixtures before consolidating any frozen recipe.

## Staging acceptance

1. Sign in off center on foot, then in a saved seat. Repeat with another career and another vehicle copy. Check facing, parked position and a safe fallback for invalid space.
2. Materialize the BRZ and a wide pickup. Inspect, customize and return. Check lifts, shadow, roof view and the same deck. Drive the real vehicle through the shutter with keyboard, touch and controller. Count one admission, one car and no change of room at the threshold.
3. Cancel while loading, approaching and entering. Reject one join, retry once and change selections during another join. Verify that no old ticket removes a newer occupant.
4. With separate players, try equal one-on-one and two-on-one blocks. Leave reach, obstruct the approach and repeat a press on the same attempt. Confirm the result once on every client.
5. Repeat entry and return with the same assets. Compare live listeners, frame callbacks, decoded audio, retained meshes, GPU resources and frame times. Check seated and on-foot travel and recovery restrictions. Static counts alone cannot verify frame pacing or absence of leaks.
