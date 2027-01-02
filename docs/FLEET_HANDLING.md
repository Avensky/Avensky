# Fleet handling roadmap

## Factory and custom road setups

In Performance → Suspension, compare tire and suspension settings against the server's factory chassis. Open Tires & suspension for a compatible fleet vehicle. Rolling diameter is the physics contact diameter. Some cars have different front and rear tire artwork. Stock sag and clearance refer to the unmodified vehicle.

| Setting | Tires | Suspension |
| --- | --- | --- |
| Factory | Original grip, zero additional camber | Factory rates, height and travel |
| Wet road | Rain compound, zero additional camber | Stock ride settings for full travel |
| Dry sport | Track compound, zero additional camber | Sport springs and damping with each car's safe drop |
| Rally set | All-terrain, neutral camber | 20 mm lift, softer springs and compression damping |
| Baja set | All-terrain, neutral camber | 20 mm lift, factory spring rate and firmer compression damping |
| Custom | Individual compound, supported camber and tire upgrades | Separate ride adjustments, kits and suspension upgrades |

Presets apply when selected. Weather never silently replaces a saved choice. Wet and dry presets retain installed upgrade stages and visual offsets. These remain marked Custom until the settings match a preset. Factory clears tire and suspension stages, kit selection and saved chassis preview adjustments. It preserves unrelated upgrades, paint, rim and tread art, test surface and gearbox. The BRZ/FR-S and Camaro support per-axle camber. Other measured cars use zero additional camber.

A fresh practice or Free Drive departure uses the chosen vehicle's chassis and the installed running gear. A retained car keeps its current setup. Switch vehicles and return to refit. Competitive loadouts stay separate.

### Loose ground in Free Drive

The BRZ, FR-S and GT86 body choices use the same admitted BRZ chassis. Each admitted four-wheel road vehicle uses its own running gear on a fresh home departure. This includes all 14 regular chassis, the registered work vehicles and road pilots, the No. 27, the 1998 Supra and the ambulance. The server validates tire settings, suspension detents and applicable upgrades before checking clearance and support. Air and hydraulic modes require measured mounts. Exact retries and ordinary reconnects keep the live car intact. When Drive Out requests a different copy or tune for a retained car, leave Free Drive and depart again to install it. Fixed grids and matches keep their existing configuration. Power, gearing and nitrous upgrades stay outside regional admission.

Conventional springs change sag while the mechanical stop remains fixed. A 20 mm lift adds 20 mm of compression travel even after editing damping or anti-roll. This gives the 86 family 75 mm, Sierra 115 mm and No. 27 175 mm of nominal compression travel. On equipped trail pickups each positive 10 mm step also requests 5 mm more extension and engages the landing damper. A raised No. 27 has 175 mm of bump and 135 mm of droop on Baja settings. The TRX, Colorado Z71 and Silverado Centennial keep their measured 125 mm downward limit relative to the factory body, leaving 105 mm below the loaded hub at full lift. Air and hydraulic kits retain their separate stroke limits.

Factory A/T vehicles already have trail tread. All-terrain retains road grip and reduces rolling resistance on loose surfaces. Mud tires improve drive and lateral bite in mud at the expense of pavement and sand. Rain favors wet pavement and Track favors dry pavement. Each wheel uses the wetter of local rainfall and the water film for tread and width response, including clear-weather runoff. None of these choices unlocks a transfer case.

**Tire tuning** adjusts physical width and sidewall by 5% per step and cold pressure by 10% per step, two steps either side of stock. These are relative game settings. The simulation holds outer diameter and hub positions constant. Width, flex and inflation influence loaded grip, rolling loss, soft-ground traction and rutting. The 20 PSI Trail override temporarily replaces cold pressure. It improves flotation up to the contact patch limit and costs road grip. Rutting already accounts for air-down separately. Selecting Fitted restores the saved pressure. Appearance edits only change mesh and artwork.

Confirmed settings sync with the signed-in career and vehicle copy. A previously local tune remains usable until that copy has a server record. Edit the setup once to save it to the career. A timeout retries the original save up to twice before sending newer edits at the confirmed revision. Explicit denials are never retried automatically. Save revisions reject conflicting writes from another device.

## Tire heat and mixed surfaces

New rooms enable tire heat and wear by default. Set `AVENLAB_TIRE_THERMALS=off`
to change that default. A saved room's explicit choice takes precedence. At
25 °C a stationary tire retains its factory grip after the pressure update.
Rolling, braking and slip affect tire history immediately.

Run `cargo test --release tire_thermals` from `avenlab-server`. The mixed course
crosses pavement, grass, dirt, sand and mud before returning to pavement.
It checks each mount for support and accumulated wear, verifies the fitted setup
and compares final compression with the starting height. The sideslip checks
compare road, all-terrain and mud tires at matched speeds and include overheated
all-terrain tires. These controlled tests do not establish live route behavior.

## Checks

| Priority | Work | Acceptance criteria |
| --- | --- | --- |
| 1 | Tire compounds · 15 measured cars | Road preserves existing handling. Rain and track reverse their braking advantage between wet and dry pavement. Verify mixed upgrades and stock reset. |
| 2 | Static camber · pilot | Independent 0°, −1° and −2° axle settings. Check loaded lateral grip, braking cost, inward tilt and wheel centers. Check the rendered wheels on a physical device before fleet expansion. |
| 3 | Air suspension | Check garage and practice heights, full travel, ground contact and stock restoration over a raised joint on the fourteen road cars and the 1998 Supra fleet trial. |
| 4 | Hydraulics | Check lift, lean, ground contact, leveling and reconnects on fifteen vehicles. Check takeoff and landing on the ten with front hop. |

## Factory wheel fit

The detailed BRZ, Camaro and AE86 use the measured openings for visible hubs across all kits. The renderer carries the difference from the simulation mounts in the body frame so steering, wheel spin, roll and suspension travel stay independent. The hydraulic BRZ already has inset simulation mounts. Preserve those mounts and the standard cars' original physics calibration. The AE86 uses a 185 × 530 mm visual tire envelope and a matching brake assembly centered on its offset shell. Its 1.440 m front and 1.410 m rear visual tracks stay unchanged. The garage scales the exported centers with the tires. The driving view compensates once for the 265 mm visual radius relative to the 310 mm simulation radius. Keep both inboard liner seams clear of the tire shoulder. Replacement widths map the saved 75–125 controls to 75–100% of the fitted seat on both axles.

Socket cars use body-space chassis anchors. The raised collision box is independent of the wheel openings. Applying the box offset twice added 65–110 mm to several bodies in practice. The GR Supra uses centered 1.750 m front and 1.730 m rear visual tracks. Its original 1.698 m front and 1.778 m rear simulation tracks stay intact. Verify both front tires while steering and check rear symmetry after returning from a preview.

The BRZ and FR-S share a 215 × 625 mm visual tire. The body sits 18 mm higher relative to its wheel reference. A separate adjustment accounts for the difference between the 330 mm simulation radius and the measured visual radius. Keep the arch edges and adjoining trim together through compression. On both coupes 100% is the factory tire width. Each axle maps saved widths to the available clearance without changing the saved tune.

The Camaro uses a 245 mm front and 275 mm rear tire on a shell centered at X = −22.9 mm. The visual tracks are 1.420 m and 1.480 m. The tire height stays unchanged. An inset edge in the inner liner keeps the painted lip closed when the wheels turn. The CX-30, Fortuner and Land Cruiser keep their original wheel dimensions and full width controls. Small changes to the inner liner, duct or trim clear the wide front shoulders.

The Interceptor and Skyline R34 sit 30 mm higher relative to their hubs. The parked wheels move down in the garage. On the road the detailed body moves up with all its attachments while the wheels follow the simulation. The Interceptor has different front and rear radii, so its visible centers sit 8.5 mm below and above the nominal wheel center respectively. The 100% replacement tread matches the factory tread on each axle. Keep the R34 sidewall details in the clearance check.

Run `node scripts/audit-wheel-clearance.mjs` in the frontend with full vehicle assets. For these seven cars the check tests factory tires and independent rim and tire widths against fixed body surfaces. It samples the inside and outside steering angles at rest, stock and manual compression, maximum air compression and hydraulic lean. The two coupes also use the camber control. Check for visible seams and wheel gaps in the garage, in practice and on another player's car. Keep other unvalidated cars on their current settings until they pass.

Timecar retains its staggered tires and the original 1.5241 m front and 1.5084 m rear tracks. The fitted visual diameters are about 527 mm front and 587 mm rear, with the brake hardware scaled about the same hubs. Recess the inner suspension surfaces without moving the painted skin. The garage preserves the original tire bottoms; the driving rig adjusts each visual wheel by its radius difference from the 313.6 mm simulation radius. The saved 75–100 front replacement-width range maps to 75–95% of the fitted seat. Rear widths retain their existing limits.

The 1970 Charger uses a nominal 225 x 691 mm front tire and 1.4809 m visual track. Its 1.5409 m physics track and rolling diameter stay unchanged. Check both sides by position, since the left and right labels are reversed.

### Detailed wheel clearance

The garage and driving views register each detailed shell to the same wheel centers. The visual rise below leaves the physics mounts, suspension travel and saved height choices intact. With both width controls centered, compare the replacement tire with the original tread measured along its spin axis. An optional whitewall stripe can protrude beyond the rubber.

| Vehicle | Visual rise | What to inspect |
| --- | ---: | --- |
| Mini | 30 mm | The rear painted arch, black trim and underbody should meet at the crown when compressed. |
| GR Supra | 28 mm | Watch both front fenders and the hood seam through partial steering. Each original tire has eight segments. |
| 1970 Charger | 35 mm | Check the painted lip at full lock and the front links with a wide rim. |
| Sierra | 30 mm | Turn the widest front tires through 60-65% steering and full lock. Check the bumper corners and rear trim under load. |
| Enforcer | 20 mm | Hub logos should spin with the factory wheels and disappear on replacement rims. Caliper labels should turn with the brakes. |

The Charger preserves the 75-125 controls. The visible tire scales from 75% to 100% up to center, then reaches 105% front and 106% rear. The Enforcer maps its 95-120 front control to 99-104% of the fitted seat. Its staggered radii require a 7.1 mm downward correction at the front and the opposite correction at the rear. The Sierra keeps its rear tire limit of 120. These adjustments do not rewrite saved widths.

Run `node scripts/audit-wheel-clearance.mjs` in the frontend with the original road models installed. The sampled tire and replacement rim checks supplement the workshop and driving tests. Inspect live suspension motion, distant models and other players separately.

## Lowering springs and the 1998 Supra

Street retains a 10 mm drop and 10% firmer springs. Sport keeps a 20% spring increase. Both retain the same compression, rebound and roll-bar settings across the fleet. For the BRZ, AE86, Charger, Interceptor and Timecar, Sport and the lowest manual height stop at −15 mm. The Enforcer stops at −14 mm. Both Supras and the Skyline retain −20 mm. On these nine cars, lowering the spring perch keeps the original compression stop. The six saved tuning steps are unchanged.

Select the 1998 Supra, choose **Inspect 3D → Suspension**, install a kit and return to inspection. Start a fresh fleet drive. If the car is already out, switch vehicles first. A retained car keeps its existing suspension and bottle charge. This staging trial uses its own setup, separate from the GR Supra. Its original 503 mm tires sit 17 mm farther out per side, with the shell 50 mm higher relative to the hubs. Only the inner supports are recessed. The physics contact track stays at 1.194 m. Verify tire contact at both steering locks, including the low side of a lean.

## Hydraulics

Fit Lowrider hydraulics in the suspension shop and start a fresh practice drive. Open Cockpit → Drive while stopped to select Level, Front up, Rear up, Lean left or Lean right. Live changes stay with the current car. The garage setting supplies the starting pose for the next fresh spawn.

The AE86, Charger, Enforcer, Timecar and 1998 Supra use compact hydraulics. Front or rear lift raises one axle to +35 mm and holds the other at −10 mm. Lean moves the two sides to −15 mm and +35 mm. These cars omit front hop. The AE86 is fitted for the compact range only. A full hop reaches the Charger’s inner support or the Enforcer’s livery. The server rejects a hop on these cars without starting a cooldown.

On the other ten cars the shop and cockpit allow a front hop only from Level. Cars with opposite wheel naming conventions use the measured axle span for lean direction.

The GR Supra, Skyline and Interceptor have less room in the arches. Their raised axle sits at +55 mm and the opposite axle at −10 mm. A lean puts the low side at −15 mm and the high side at +55 mm. The server chooses the travel for the fitted vehicle. A Sierra with a trailer attached returns to Level and cancels any pending hop. Bed loads are tested independently of trailers.

The server adjusts four spring perches at up to 190 mm/s during pose changes. The requested stance blends toward the shared −10 mm road setting as speed rises, with a level target at 10 MPH. The selected pose returns at a stop. A change of direction keeps the same rate limit. Competition, diagnostic trials and cars without a fitted kit cannot use the switches.

To hop, select Level, let all four wheels settle on flat ground and release the throttle. Front hop runs one lift and release with a two-second cooldown. Reduced motion disables the button. Reconnecting retains the selected pose and cooldown without replaying the hop. The garage hop stays a preview.

The handling audit measures body height above the axles and at both sides, checks a 45 MPH run and stop, then restores stock. The hop check measures front-wheel flight, rear contact and landing. These checks do not certify fender clearance, multiplayer visuals or phone performance.

## Air suspension

Install Air bags in the suspension shop, then start a fresh practice drive. The heights below are relative to factory ride height. The server checks the saved kit against the six tuning settings and selects the calibrated height. Existing v1 fits remain valid. Height buttons step through the four modes in order. Editing a rate returns to manual suspension. Other vehicles retain their original road limits and parked previews.

| Model | Air out | Low | Cruise | Lift |
| --- | ---: | ---: | ---: | ---: |
| BRZ, Interceptor, Charger, AE86, Timecar | −15 mm | −10 mm | 0 mm | +46 mm |
| Skyline R34, GR Supra, 1998 Supra | −20 mm | −15 mm | 0 mm | +46 mm |
| Enforcer | −14 mm | −9 mm | 0 mm | +46 mm |
| Mini, Sierra | −30 mm | −20 mm | 0 mm | +46 mm |
| Camaro, CX-30, Fortuner, Land Cruiser | −55 mm | −20 mm | 0 mm | +46 mm |

At 45 MPH entry over a 30 mm joint, test both directions with 40%, 70% and full steering. On the Enforcer a 25 mm air drop allowed 70.6 mm of outside wheel rise in a turn. The 14 mm limit keeps the full air stroke within the 60 mm sweep. Existing Enforcer Air out and Low settings use the new heights. All five compact hydraulic kits keep the original compressed strut length at Level. Full steering on the loaded outer wheel differs from the unloaded inner wheel, so sample their actual angles separately.

The BRZ limit leaves steering clearance at the front fenders. The Mini limit leaves clearance at the underbody. The server selects the travel limits from the resolved vehicle, including after reloading old presets.

The detailed models use the factory wheel plane for body alignment. Wheel carriers follow the simulation. To check the handoff, inspect the wheel gap before and after closing the shop, reloading and spawning. Check another player's car too. The automated run crosses a 30 mm raised joint at 45 MPH and reinstalls stock suspension on the same body. It cannot verify clipping on a rendered car.

## Verification

Run the Sierra over the 30 mm joint at 45 MPH with the drainage pumps (705 lb), pallet (1,323 lb) and cable reel (1,676 lb). Use the game's freight centers and inertia. Record rear sag, minimum remaining travel and recovery relative to the loaded height. The cable reel exhausted travel on the original air setup. Progressive rear support engages past normal sag on the air kit. Repeat a single hop with each payload, verify rear contact throughout and check both leans, axle raises and the return to Level.

Run the garage parts workflow for the native handling tests and garage save checks. Compare left and right turns, rain and storms on tagged pavement. Confirm device-local choices persist across a reload and a fresh practice spawn. Measure braking and cornering separately before tuning additional chassis. Keep the stock center and tire radius in the ray suspension model. Static camber is an approximation of the contact patch and wheel orientation.

## Work vehicles in Free Drive

The server and wheel renderer share `work-suspension.json`. These are gameplay estimates. They keep the fitted wheel centers, power and speed caps. The empty axle share and sag set each wheel's spring rate. The damping ratio controls compression and rebound before garage adjustments. Rear helpers engage progressively as the bed settles.

| Vehicle | Front share | Sag / bump (mm) | Damping ratio | Test load (kg) |
| --- | ---: | ---: | ---: | ---: |
| City bus | 42% | 145 / 125 | 0.94 | 450 |
| Refuse truck | 44.5% | 108 / 145 | 1.04 | 2,500 |
| Dry van hauler | 39% | 132 / 150 | 0.96 | 3,500 |
| Car transporter | 43% | 123 / 143 | 1.01 | 2,700 |
| Bucket truck | 47.5% | 106 / 135 | 1.06 | 1,200 |
| Box truck | 48.5% | 118 / 128 | 0.97 | 1,600 |
| Van | 56.5% | 101 / 100 | 0.91 | 600 |

The server adds 75 kg per online bus rider and rebuilds the mass when the manifest changes. Offline practice riders remain local. Existing freight job eligibility stays in place. The six other load cases use controlled ballast. The load center and length determine axle split and inertia. Damping and braking respond to supported mass. Run `regional_work_fleet` to check rear sag, unloading, stopping from 14 m/s and recovery over a 65 mm one-sided bump.

## Wheel rotation through jumps

Each road wheel keeps its own tread speed while clear of the ground. Coasting
preserves that speed. Drive torque can spin up powered wheels, traction control
limits excess speed, the pedal brakes both axles and the cable brakes the rear.
These inputs produce no tire thrust in the air. On landing, any difference from
the surface speed uses the longitudinal grip left after cornering, drive and
braking. The 25–75 ms blend used by the landing damper also filters brief ray gaps.
Run `bottomed_road_fleet_baja_airborne_controls` to compare a split dirt and
pavement landing with traction control on and off.

## Recovery flatbed

The Sierra flatbed samples terrain at each of its four struts. Soft ground
reduces spring and damping response around the loaded height. Its passive road
tires keep their own grip settings. The trailer follows the driver's progressive
rear cable and retained lever position. A drift assist after release stays on
the truck. Full cable pressure can hold loaded trailer tires within available
grip. Run `flatbed_response_test` for independent pads and brake pressure.

## Baja No. 27

The all-terrain setup with 20 mm lift uses 135 mm of droop and 175 mm of compression. Test the stock and raised truck with `bottomed_road_fleet_baja` and run `regional_work_fleet_baja` across both Donax jumps and back onto sand. The speed-limiter launches use a separate controlled landing surface. The installed Palm wheel-support run repeats the fitted route using the staged map.

With the registered private derivative set in `AVENSKY_BAJA_DETAIL_GLB`, run `node --test frontend/tests/baja-wheels.test.mjs`. Check each millimetre of shock movement, sample tire intersections through steering and bank angles, and restore every corner to its loaded height. Review existing contacts separately from new mesh pairs beyond the original extension stop.
