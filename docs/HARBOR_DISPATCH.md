# Harbor Loop dispatch

Open **Mission Log → Dispatch** in the installed Harbor Loop free drive. Use the Mission Log shortcut on the phone or the Actions menu. Dispatch works alongside the existing roadside controls. Harbor Gate retains its own introductory delivery.

## Deliver freight

Choose a **Sierra** and accept a ticket. Route to the tow yard, enter from South Avenue and stop at **LOAD**. Lift off the accelerator and select **Load** in Dispatch. Other drivers can see the secured cargo. The server adds the load's mass, inertia and center of gravity to the existing truck.

| Cargo | Destination | Load | Bay width × length | Minimum reverse | Maximum heading error | Reward |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Drainage pumps | High Bridge approach | 320 kg | 5.4 × 10 m | 3 m | 18° | 65 AVB |
| Power cable | Helipad access | 760 kg | 4.2 × 8.6 m | 5 m | 10° | 130 AVB |

Approach the open end of the yellow box. Point the cab out, back the tailgate along the chevrons and bring the whole truck inside the paint. Pull forward to straighten up as needed. Stop with all four wheels down and release the accelerator. When the guide turns green, select **Unload** in Dispatch.

The server measures grounded travel and net reverse distance in the approach. Crossing the side boundary, turning away, losing contact or relocating clears reverse progress. A tow or respawn cannot supply the missing mileage. The ticket stays on the truck until delivery, cancellation or removal. A short reconnect that retains the same truck retains the ticket. Changing chassis or leaving the room ends the job. A failed save leaves the shipment aboard for retry. A successful save records the payment and receipt together for the selected career.

### How weight changes the drive

The level-road Sierra test starts braking at 14 m/s (about 31 mph) using the same inputs and road surface for every load. The cable reel adds 4.9 m of stopping distance in this simulation. The rear suspension also compresses further under load.

| Sierra configuration | Rear compression | Stopping distance |
| --- | ---: | ---: |
| Empty | 10.4 cm | 17.7 m |
| Drainage pumps | 13.1 cm | 19.8 m |
| Power cable | 16.6 cm | 22.6 m |

## Help a stranded driver

Stop in a rut, near storm damage or with major vehicle damage and call for a tow. A patrol can respond along the available route. The caller can also flag down a nearby truck. In a 4WD, check Dispatch for open calls. Friends sort first. Take the call, follow the marker and stop 8–30 m away with a clear line. Release the accelerator and connect the winch. The helper holds the brake and the caller releases theirs while the winch pulls. Existing rescue rewards and daily limits apply.

## Reclaim a vehicle

In public rooms with walking enabled, step out of a stopped road car to send it to the yard. Staying over 60 m away on foot for 90 seconds also requests a tow. Return within range to clear the countdown. If all three bays are occupied, the tow waits. Follow the marker on foot to the counter or your assigned bay, select **Reclaim** and return to your car.

The yard holds the existing vehicle in the room. Reclaim is free, ownership stays with the driver, and there is no permanent impound or real-money charge. Roadside calls use a short winch pull. Yard transfers relocate the vehicle directly. Articulated trailers and flatbed transport are outside this version.

## Checks

From the repository root, run the following checks with the locked dependencies installed.

```sh
cargo test --locked --manifest-path avenlab-server/Cargo.toml -- rescue server::tests::dispatch server::freight server::yard tow_yard freight_weights
npm --prefix frontend run typecheck
cd frontend
node --test --test-concurrency=1 tests/harbor-dispatch.test.mjs tests/tow-yard-scene.test.mjs tests/recovery-fleet.test.mjs tests/soft-ground.test.mjs tests/cockpit-controls.test.mjs tests/minimap-visibility.test.mjs
```

The targeted Rust runs on the local branch based on `bffe1e4` passed 22 checks across rescue, route clearance, yard access, freight handling and dispatch. The multi-client tests use in-process clients and prescribed speeds with physics contacts. They cover a selected friend's call, both jobs, an interrupted database write and a duplicate payout request. The UI inspection used example dispatch data in Chromium at 844 × 390 and 1280 × 720. The 3D inspection used simplified preview lighting.

For live review, use two clients in one public Harbor Loop. Check call priority, joining and releasing a rescue, a missed approach and retry on each job, visibility of the other truck's cargo, and owner release after leaving a parked car. Confirm phone landscape controls and controller focus during the same drive.
