# Fleet handling roadmap

The BRZ and Camaro are the first practice cars. Leave saved paint, tread art and competitive loadouts independent of tire tuning.

| Priority | Work | Acceptance criteria |
| --- | --- | --- |
| 1 | Tire compounds · pilot | Road preserves existing handling. Rain and track reverse their braking advantage between wet and dry pavement. Verify mixed upgrades and stock reset. |
| 2 | Static camber · pilot | Independent 0°, −1° and −2° axle settings. Check loaded lateral grip, braking cost, inward tilt and wheel centers. Check the rendered wheels on a physical device before fleet expansion. |
| 3 | Air suspension | Check garage and practice heights, full travel, ground contact and stock restoration over a raised joint on all six fitted cars. |
| 4 | Hydraulics | Check live front, rear and side settings, single front hop, contact, tilt, leveling, landing and reconnects on the same six cars. |

## Factory wheel fit

The detailed BRZ, Camaro and AE86 use the measured openings for visible hubs across all kits. The renderer carries the difference from the simulation mounts in the body frame so steering, wheel spin, roll and suspension travel stay independent. The hydraulic BRZ already has inset simulation mounts. Preserve those mounts and the standard cars' original physics calibration. The AE86 uses a 185 × 567 mm visual tire envelope and a matching brake assembly centered on its offset shell.

Check the original wheel gap and the front liners at full lock in the garage, in practice and on another player's car. Inspect the inner chassis on the BRZ and Camaro separately. At large steering angles the inside shoulder can still intersect dark trim. Keep the AE86, Skyline, Timecar and other unvalidated cars on their existing manual settings until their lowered clearances pass.

## Hydraulics

Fit Lowrider hydraulics in the suspension shop and start a fresh practice drive. Open Cockpit → Drive while stopped to select Level, Front up, Rear up, Lean left or Lean right. Live changes stay with the current car. The garage setting supplies the starting pose for the next fresh spawn.

The BRZ, Camaro, Mini, CX-30, Fortuner and Land Cruiser support both active kits in practice. The shop and cockpit allow a front hop only from Level. Cars with opposite wheel naming conventions use the measured axle span for lean direction.

The server adjusts four spring perches at up to 190 mm/s during pose changes. The requested stance blends toward the shared −10 mm road setting as speed rises, with a level target at 10 MPH. The selected pose returns at a stop. A change of direction keeps the same rate limit. Competition, diagnostic trials and cars without a fitted kit cannot use the switches.

To hop, select Level, let all four wheels settle on flat ground and release the throttle. Front hop runs one lift and release with a two-second cooldown. Reduced motion disables the button. Reconnecting retains the selected pose and cooldown without replaying the hop. The garage hop stays a preview.

The handling audit measures body height above the axles and at both sides, checks a 45 MPH run and stop, then restores stock. The hop check measures front-wheel flight, rear contact and landing. These checks do not certify fender clearance, multiplayer visuals or phone performance.

## Air suspension

Install Air bags in the suspension shop, then start a fresh practice drive. The heights below are relative to factory ride height. The server checks the saved kit against the six tuning settings and selects the calibrated height. Existing v1 fits remain valid. Height buttons step through the four modes in order. Editing a rate returns to manual suspension. Other vehicles retain their original road limits and parked previews.

| Model | Air out | Low | Cruise | Lift |
| --- | ---: | ---: | ---: | ---: |
| BRZ | −15 mm | −10 mm | 0 mm | +46 mm |
| Mini | −30 mm | −20 mm | 0 mm | +46 mm |
| Camaro, CX-30, Fortuner, Land Cruiser | −55 mm | −20 mm | 0 mm | +46 mm |

The BRZ limit leaves steering clearance at the front fenders. The Mini limit leaves clearance at the underbody. The server selects the travel limits from the resolved vehicle, including after reloading old presets.

The detailed models use the factory wheel plane for body alignment. Wheel carriers follow the simulation. To check the handoff, inspect the wheel gap before and after closing the shop, reloading and spawning. Check another player's car too. The automated run crosses a 30 mm raised joint at 45 MPH and reinstalls stock suspension on the same body. It cannot verify clipping on a rendered car.

## Verification

Run the garage parts workflow for the native handling tests and garage save checks. Compare left and right turns, rain and storms on tagged pavement. Confirm device-local choices persist across a reload and a fresh practice spawn. Measure braking and cornering separately before tuning additional chassis. Keep the stock center and tire radius in the ray suspension model. Static camber is an approximation of the contact patch and wheel orientation.
