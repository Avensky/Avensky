# Fleet handling roadmap

The BRZ and Camaro are the first practice cars. Leave saved paint, tread art and competitive loadouts independent of tire tuning.

| Priority | Work | Acceptance criteria |
| --- | --- | --- |
| 1 | Tire compounds · pilot | Road preserves existing handling. Rain and track reverse their braking advantage between wet and dry pavement. Verify mixed upgrades and stock reset. |
| 2 | Static camber · pilot | Independent 0°, −1° and −2° axle settings. Check loaded lateral grip, braking cost, inward tilt and wheel centers. Check the rendered wheels on a physical device before fleet expansion. |
| 3 | Air suspension · pilot | BRZ and Camaro share garage and practice heights. Check clearance, full travel, ground contact and stock restoration over a raised joint. Verify the visible wheel gap on a device before expanding. |
| 4 | Hydraulics · queued | Replace the five poses sharing a single driving setup with independent axle and side control. Bound travel and test contact, roll, transitions and reconnects. |

## Air suspension

Install Air bags in the suspension shop, then start a fresh practice drive. The heights below are relative to factory ride height. The server checks the saved kit against the six tuning settings and selects the calibrated height. Existing v1 fits remain valid. Height buttons step through the four modes in order. Editing a rate returns to manual suspension. Other vehicles retain their original road limits and parked previews.

| Mode | Height change | BRZ static clearance | Camaro static clearance |
| --- | ---: | ---: | ---: |
| Air out | −55 mm | 65 mm | 145 mm |
| Low | −20 mm | 100 mm | 180 mm |
| Cruise | 0 mm | 120 mm | 200 mm |
| Lift | +46 mm | 166 mm | 246 mm |

The detailed models use the factory wheel plane for body alignment. Wheel carriers follow the simulation. To check the handoff, inspect the wheel gap before and after closing the shop, reloading and spawning. Check another player's car too. The automated run crosses a 30 mm raised joint at 45 MPH and reinstalls stock suspension on the same body. It cannot verify clipping on a rendered car.

## Verification

Run the garage parts workflow for the native handling tests and garage save checks. Compare left and right turns, rain and storms on tagged pavement. Confirm device-local choices persist across a reload and a fresh practice spawn. Measure braking and cornering separately before tuning additional chassis. Keep the stock center and tire radius in the ray suspension model. Static camber is an approximation of the contact patch and wheel orientation.
