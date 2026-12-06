# Harbor Loop dispatch

Open **Mission Log → Dispatch** in the installed Harbor Loop free drive. Use the Mission Log shortcut on the phone or the Actions menu. Dispatch works alongside the existing roadside controls. Harbor Gate retains its own introductory delivery.

## Deliver freight

Choose a **Sierra** and accept a ticket. For **Flatbed recovery**, follow the hitch instructions below. For either truck-bed job, enter the tow yard from South Avenue and stop at **LOAD**. Lift off the accelerator and select **Load** in Dispatch. Other drivers can see the secured cargo. The server adds the load's mass, inertia and center of gravity to the existing truck.

| Cargo | Destination | Load | Bay width × length | Minimum reverse | Maximum heading error | Reward |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Drainage pumps | High Bridge approach | 320 kg | 5.4 × 10 m | 3 m | 18° | 65 AVB |
| Power cable | Helipad access | 760 kg | 4.2 × 8.6 m | 5 m | 10° | 130 AVB |

Approach the open end of the yellow box. Point the cab out, back the tailgate along the chevrons and bring the whole truck inside the paint. Pull forward to straighten up as needed. Stop with all four wheels down and release the accelerator. When the guide turns green, select **Unload** in Dispatch.

The server measures grounded travel and net reverse distance in the approach. Crossing the side boundary, turning away, losing contact or relocating clears reverse progress. A tow or respawn cannot supply the missing mileage. The ticket stays on the truck until delivery, cancellation or removal. A short reconnect that retains the same truck retains the ticket. Changing chassis or leaving the room ends the job. A failed save leaves the shipment aboard for retry. A successful save records the payment and receipt together for the selected career.

### Flatbed recovery

The tow yard supplies a 520 kg tandem-axle flatbed carrying a secured 1,250 kg car. The car belongs to the contract. Other players keep their vehicles and ownership records.

1. Back the Sierra onto **LOAD** with its nose toward the release office. Center it within 2 m on both axes and point within 12° of straight. Leave 11 m clear behind it. Stop and release the throttle, then choose **Hitch flatbed**. The server checks the ground, nearby vehicles, obstacles and people on foot.
2. Turn toward the gate before reaching the office. Allow extra room on the inside of the turn. The trailer has its own suspension and brakes. Watch its rear corners when changing direction.
3. At the High Bridge approach, point the truck out of the yellow box. Pull forward to line up both axles, then back the **deck** at least 6 m into the 3.8 × 8 m bay. A 45° hitch angle triggers a jackknife warning. Pull forward to straighten the rig if necessary.
4. Keep the whole deck inside the box, within 8° of straight and with no more than 12° between truck and trailer. Stop both vehicles on the ground, release the throttle and select **Deliver flatbed** for **215 AVB**. The cab can stay outside the lines.

Stop the rig before choosing **Unhitch and cancel**. This returns the contract equipment without payment. A reset, yard relocation, defeat, chassis swap or truck removal also returns the coupled rig. A short reconnect that preserves the same truck keeps its joint. Bed cargo retains the earlier recovery rules.

### How weight changes the drive

The level-road Sierra test starts braking at 14 m/s (about 31 mph) using the same inputs and road surface for every load. The cable reel adds 4.9 m of stopping distance in this simulation. The rear suspension also compresses further under load.

| Sierra configuration | Rear compression | Stopping distance |
| --- | ---: | ---: |
| Empty | 10.4 cm | 17.7 m |
| Drainage pumps | 13.1 cm | 19.8 m |
| Power cable | 16.6 cm | 22.6 m |

### Braking on a long descent

The Sierra and the recovery flatbed each track their own service-brake heat. Sustained braking can heat either set enough to trigger **Brakes hot · Pull over to cool**. The warning appears once per heat cycle. Open **CAR** to check whether it is still active, including while parked with the ignition off.

Allow extra stopping distance once the brakes are hot. In manual mode, selecting a lower gear lets the engine help slow the rig when both pedals are released. To cool the brakes, stop both the Sierra and the deck, select **P** on the automatic selector and wait for the **Service brakes** warning in CAR to clear. The separate parking-brake lever retains its own setting when the selector changes. Releasing the lever and shifting to **N** lets the rig roll on a grade.

## Help a stranded driver

Stop in a rut, near storm damage or with major vehicle damage and call for a tow. A patrol can respond along the available route. The caller can also flag down a nearby truck. In a 4WD, check Dispatch for open calls. Friends sort first. Take the call, follow the marker and stop 8–30 m away with a clear line. Release the accelerator and connect the winch. The helper holds the brake and the caller releases theirs while the winch pulls. Existing rescue rewards and daily limits apply.

## Carry another driver's car

In Harbor Loop free drive, sign into an account or the staging portal. Stop an available Sierra within 16 m of the other car, with open space behind the truck for the deck. In **Mission Log → Dispatch**, choose that driver. The owner receives an offer naming the driver and vehicle and can decline or allow loading. Either driver can end an unaccepted offer. It also expires after 60 seconds or a lost connection.

Accepting secures the owner's existing road car to a 520 kg articulated deck. Its own chassis supplies the cargo mass. Its paint, fuel, damage and authenticated career stay with it. The supported load is a four-wheel passenger vehicle within the deck dimensions and 1,850 kg limit. The owner may remain seated or stand beside the car during loading. Once secured, its controls cannot drive it off the deck. Both participants can reconnect to their original vehicles during the room's normal reconnect lease. To unload, stop the rig on supported road with clear space behind or beside it, then choose **Unload**. A blocked unload leaves the car secured so the driver can reposition.

## Take a city tow call

In a public Harbor Loop room with walking enabled, the city can list a stationary car after its owner gets out. A blocked traffic lane, hydrant, red curb or breakdown starts its timer when the owner walks more than 8 m away. An ordinary unattended car outside parking requires more than 60 m of separation. Dispatch shows the owner why it is timing the car and how long they have. Returning before hookup or moving the car cancels that report. A stopped car with its driver inside is exempt. The marked workshop lot, overlook turnout and painted recovery bays protect parked vehicles. The through lane between the tow-yard gate and the intake must remain clear. The server checks the vehicle footprint and the height of the road or lot, including where roads overlap.

| Dispatch reason | Continuous stationary time with the owner away |
| --- | ---: |
| Blocking a through lane | 30 seconds |
| Blocking a fire hydrant | 30 seconds |
| Red curb | 60 seconds |
| Broken down outside parking | 60 seconds |
| Other unattended car outside parking | 90 seconds |

Calls appear in priority order, with blocked traffic first. An available Sierra driver gets a Dispatch radio briefing when a new call reaches the top of the list. The installed red curbs and hydrants are on South Avenue at the workshop frontage and by the tow-yard office, and on North Avenue. For dispatch, breakdown means no more than 20% hull health or mechanical condition in a vehicle still present on the road. Cars already in a combat or fuel-exhaustion respawn follow their existing recovery timer.

A signed-in Sierra driver can route to a call, park within reach and claim it. The city authorizes only the vehicle named by the active report. Drive the loaded flatbed through the South Avenue gate, stop at the central yard intake, then hand the car over. If all three recovery bays are blocked, it stays on the deck for another attempt. To give up the assignment, return to the pickup area and unload. Unclaimed calls go to the existing city service after another three minutes. A claimed job has an eight-minute limit. If the carrier leaves or times out while the bays are full, the city retains the same car. Dispatch marks its location and checks for space once per second. An open marked space at the workshop serves as overflow. The owner can reclaim there or wait for an official bay. While every checked space is blocked, the city suspends the vehicle's collisions and movement so it cannot obstruct the road.

## Reclaim a vehicle

The owner's Dispatch screen points to the Harbor yard when the car is impounded. Walk to the release counter or the assigned bay and choose **Reclaim**, then walk to your car to get in. Reclaim is free. The city and the towing player receive no ownership interest or freight payment. A driver can also request a voluntary tow to the yard from beside their stopped car.

The room retains the player's existing vehicle through a short reconnect. Permanent impound storage across a server restart and a transferable vehicle-title inventory are outside this system.

## Call a taxi

On foot in Harbor Loop, open **Phone → Taxi**. The Phone button is in the upper-right corner of the screen. Press **Shift+P** on a keyboard or **D-pad Up** while on foot on a controller. **Mission Log → Taxi** also opens the service. Pick **Taxi to tow yard** or **Taxi home**. Rides are free. Stand on clear ground with room for the cab beside you. When a driver is on shift, they can accept your call. Your phone identifies the driver and car. Wait beside the stopped car and choose **Board ride**. You can choose **Use Harbor Taxi now**, or wait up to 30 seconds for an unclaimed request to switch to the city service. The city cab arrives after another five seconds and waits up to 90 seconds for **Board taxi**. With no driver on shift, the city cab starts immediately.

- **Get your car back.** The yard trip takes you to the release counter. If the city holds your car in workshop overflow, the app shows **Taxi to workshop overflow** and checks the car's location again before dropping you off. Choose **Reclaim vehicle** in the Taxi tab or Dispatch, then walk to your car and get in.
- **Go home.** The cab drops you at the Harbor Workshop garage entrance. Choose **Enter home garage** in the Taxi tab to visit your furnished private garage. Choose **Walk outside** to resume on foot in the same Harbor room. Your car stays where it was parked or impounded.

Nearby players see the waiting city cab. A city ride uses a timer. With a player driver, the passenger travels in the moving car and gets out on clear ground when the driver completes the fare. If the stop is obstructed, the taxi waits and the rider can end the trip at pickup. A short reconnect follows the existing room lease. If a car disappears while you are away, check **Mission Log → Dispatch** for the owner's impound status and location. Municipal parking enforcement begins only after the owner gets out.

## Take a Ride Share shift

In a listed, passwordless **Harbor Loop** free-drive room, take the wheel of a passenger vehicle and open **Phone → Ride Share → Start driver shift**. Choose an offer to see the party size, stops and fare. NPC groups wait at six curbside stops, including West South Avenue, the Harbor Workshop forecourt and the tow yard east apron. Everyone in the room sees the same people. Two drivers whose cars can fit a group see the same fare until one accepts it. Live calls from the same room appear when other players request a taxi. Players waiting together for the same stop can share one fare up to the car’s seat limit.

Choose **Route to pickup** for GPS, park on level ground and release the accelerator. For an NPC party, pull up beside the waiting group, choose **Pick up riders** and hold the brake while they walk to the doors. If you pull away too soon, stop beside them and retry. Each human passenger chooses **Board ride** from their own phone. Once everyone boards, follow the drop-off marker. To leave with part of a live group, use **Depart with …** while parked. The city cab serves the missing riders. Stop at the destination and choose **Drop off riders** for the fare. The program pays the driver in AvenBits, and the passenger rides for free. NPC passengers get out and walk to the curb. Their pickup stop gets a new group 30 seconds after a completed drop-off. Stay on shift for another trip or choose **End shift**.

| Example vehicle | Passenger seats | Boarding order |
| --- | ---: | --- |
| Supra | 1 | Front passenger |
| BRZ | 3 | Rear right, rear left, front passenger |
| CX-30 or Sierra | 4 | Rear right, rear left, rear center, front passenger |
| Fortuner or Land Cruiser | 6 | Three in the second row, two in the third, then front passenger |

A curbside reservation lasts three minutes. If you cancel or disconnect before boarding, the group becomes available to other drivers again. The driver’s seat is reserved. The program quotes the fare before acceptance and pays for a completed trip once. Ending a trip early pays no fare. A stranded passenger can choose **Finish trip with Harbor Taxi**. If the driver disconnects, the city service takes over the existing booking.

### Try a shared pickup with two drivers

Open **Worlds & social → Worlds** on two devices with separate accounts. Join the same listed, passwordless room that uses the **Harbor Loop** map. The room owner can use **Invite link** to bring the second driver to that room. Take two BRZs, start both shifts, and find the same two-person fare by its pickup and destination. Have one driver accept it. The offer should disappear from the other phone while the group stays visible at the curb. Have the second driver close their phone and watch from beside the stop. Both drivers should see the group board the first car. At the destination, both can watch the passengers leave, and the driver who completed the trip should receive one fare.

## Checks

From the repository root, run the following checks with the locked dependencies installed.

```sh
cargo test --locked --manifest-path avenlab-server/Cargo.toml -- friend_flatbed friend_transport parking_tow parking_rules --include-ignored --nocapture
cargo test --locked --manifest-path avenlab-server/Cargo.toml -- rescue server::tests::dispatch server::freight server::yard tow_yard pickup_test trailer:: flatbed_pose
cargo test --locked --manifest-path avenlab-server/Cargo.toml -- flatbed_drives_from_load --ignored --nocapture
cargo test --locked --release --manifest-path avenlab-server/Cargo.toml harbor_flatbed_full_trip -- --ignored --nocapture
npm --prefix frontend run typecheck
cd frontend
node --test --test-concurrency=1 tests/harbor-dispatch.test.mjs tests/tow-yard-scene.test.mjs tests/recovery-trailer.test.mjs tests/flatbed-network.test.mjs tests/compact-snapshot.test.mjs tests/recovery-fleet.test.mjs tests/soft-ground.test.mjs tests/cockpit-controls.test.mjs tests/minimap-visibility.test.mjs
```

The original two truck-bed jobs were tested on a branch based on `bffe1e4`. The multi-client tests use in-process clients and prescribed speeds with physics contacts. They cover a selected friend's call, both jobs, an interrupted database write and a duplicate payout request. The UI inspection used example dispatch data in Chromium at 844 × 390 and 1280 × 720. The 3D inspection used simplified preview lighting.

The shorter docking fixture uses the installed Harbor pickup and delivery surfaces. It advances past the cross-town distance requirement in test code and moves the coupled rig to the approach. It prescribes reverse speed while the actual simulated contacts, hitch, reverse progress and final stop determine delivery. The trailer handling tests separately exercise steering, braking, sway and tongue load.

The recovery branch based on `8f2a848` also drove the coupled rig out of LOAD on the installed map at 60 Hz. After pickup the test controls only throttle, brakes and steering. Peak articulation was 17.77° and the smallest sampled lateral gap between a rig corner and a gate post was 6.53 m. The independent brake test started at 14 m/s with a lateral disturbance and stopped in 17.98 m. The hitch reached 3.23° during that stop.

The local staging build, frontend type check, lint on the changed client files and 100 targeted frontend checks passed. Run the Vite build and browser tests sequentially because the build regenerates the map catalog. The flatbed controls were inspected in Chromium at 844 × 390 and 390 × 844. The replay uses recorded physics poses, the Sierra and trailer geometry, and simplified materials and lighting.

The full delivery replay starts the unhitched Sierra on LOAD. Two independent in-process clients join the public Harbor simulation. The driver hitches the loaded flatbed, then drives the entire 519.97 m route with steering, throttle and brake inputs. The observing car is within 110 m for the reconnect and handoff. The same truck, trailer and job survive the interrupted connection. Both clients receive the same three trailer angles on a fresh snapshot after reconnecting.

The deck backed 7.00 m in the approach and stopped 0.05 m from the bay centerline at 0.63° from straight. The hitch peaked at 30.86° on the trip and finished at 0.82°. The observing client could see the trailer and its release. Only the owner could deliver. Repeating the owner's delivery request returned the same receipt, and the reloaded SQLite career showed one **215 AVB** credit.

For live review, use two clients in one public Harbor Loop. Check call priority, joining and releasing a rescue, a missed approach and retry on each job, a full drive from LOAD through the gate to the High Bridge approach, visibility of the other truck's cargo, and owner release after leaving a parked car. Confirm phone landscape controls and controller focus during the same drive.
