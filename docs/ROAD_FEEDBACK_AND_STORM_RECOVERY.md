# Road feedback and storm recovery

## Driving checks

Use an FR-S with its engine running. At rest select P in automatic or N
in either layout. Tap and release the accelerator twice. Park retains the
parking brake. Neutral can roll on slopes. Neither selection sends torque
to the wheels. A nearby driver hears shaft speed and a transient inferred
from rising RPM. No invitation or race is created by a pedal tap.

Accelerate, hold speed with light throttle, then release from above
4,000 RPM. A short lower-frequency exhaust tail should decay. It should
retrigger on another lift without retriggering from a repeated snapshot.
The local starter uses its recorded idle and synthesized bands. Other
road voices use per-model exhaust and intake settings. No new licensed
recordings ship with this change.

### Candidate recordings

Audition on-load and overrun from matching microphones before purchase.
Confirm the exact model, game distribution permission and protected asset
delivery. Keep WAVs and isolated loops outside public Git. Use aligned
intake, exhaust and interior tracks if available. Compare level-matched
idle, steady holds, pedal blips, shifts, engine braking and tunnel exits.

| Garage vehicle | Recording lead or outstanding need |
| --- | --- |
| FR-S, BRZ, GT86 | [Stock Toyota GT86 track recordings](https://sound-ideas.com/products/toyota-gt86-hakone-stock-race-track) for onboard layers. [BRZ revs](https://www.pond5.com/sound-effects/item/171820054-start-sound-and-engine-revving-20-boxer-engine-subaru-brz) for starts and blips. Check for steady holds. |
| Modified GT86 | [Sweet SFX turbo GT86](https://www.sweetsfx.com/product/toyota-gt86/) only for a turbo build. |
| AE86 | [Modified Corolla AE86](https://sonniss.com/sound-effects/toyota-corolla-modified-ae86-1986/) for a separate high-rev voice. |
| Camaro | [Camaro SS REV model](https://www.crankcaseaudio.com/conent). Confirm access to raw audio and browser support. |
| Mini | [Cooper S](https://www.asoundeffect.com/sound-library/mini-cooper-s/) |
| Land Cruiser, Fortuner | [3 L diesel Land Cruiser](https://sonniss.com/sound-effects/toyota-land-cruiser/) for diesel variants only. |
| Sierra | [GMC Sierra stop and idle](https://www.prosoundeffects.com/sound-effects/PSE_KCVV1/jobC6/gmc-sierra-truck-ob-stop-idle-02-m2). Still need pulls and coast. |
| Timecar | [DMC-12 V6 reference](https://freesound.org/people/SkyernAklea/sounds/623436/). Verify reuse terms. |
| Supra, Skyline, Charger, CX-30 | Source separate A90, R34, period V8 and Mazda recordings. Avoid extracting game mods. |
| Enforcer, Interceptor | Match the selected engine family and body resonance before sourcing donor recordings. |

## E-brake drift entry

Use the driving HUD lever, keyboard B (rebindable), or controller B.
A moving pull starts the momentary rear cable immediately. Let go within
200 ms while steering at least 14% in a forward gear at 7 m/s or faster
to request a pitch entry. The engine must be running, the wheels grounded
and the service brake released. The entry uses up to 400 ms of rear cable
with a brief front-biased service brake input. Large sideslip, loss of
support and normal braking end the assist early. Allow 750 ms between
entries. The driver still controls the steering and recovery.

Holding progressively increases the cable to full over 600 ms and keeps
it there until release. Lifting after a hold does not trigger a tap.
Grip loss follows the loaded rear brake demand and tapers at high speed.
Normal traction and ABS settings are preserved. At 5 km/h or slower the
HUD lever retains its separate parking latch. A pull begun while driving
remains momentary even if the car comes to a complete stop.

Test with a stock FR-S in Drive at about 68 km/h with TCS on. Steer
one-third into a bend and tap B for 100 ms. Countersteer as the rear steps
out and ease back into throttle. Compare against the same turn without
a tap and a straight tap. The server test also covers full steering and
an opposite turn at about 104 km/h. This is pitch entry only. No automatic
clutch kick, direct yaw impulse or persistent change to a tire tune occurs.

## Rubber and traction

Run the dry straight and powered turn tests, then smoke the driven wheels
on a low-grip paved surface with TCS off. Service brakes with ABS and
partially pulled cable brakes must not report lock from input alone.
Loose surfaces can signal slip without depositing pavement rubber.
Current wheel contact and the current skid bit gate interpolated marks.
The renderer requires 50 ms of new receipt time above 0.34 intensity and
stops below 0.22. This keeps light scrub audible without a black trail.
Check the actual reported route by eye, including modified tires and wet roads.

## Tornado crossing

Use Harbor Loop at simulation time 1,013 s on the sand strip, x = -242 m,
z = -248.608 m. The short core impulse respects overhead cover, elevation,
mass and vertical speed. It affects road cars on admitted routes. A single
instanced mesh carries 36 visual fragments close to the funnel. Reduced
motion disables them. They have no colliders or independent damage.

## Temporary storm closures

On Harbor Loop drive along South Shoreline Avenue near X −244, Z −262.6.
Use the inland lanes to pass. The tornado lifts at 17:22 on the repeating
20-minute simulation clock. A warning and scattered debris appear at that
point. The server waits seven seconds, then requires three uninterrupted
seconds without a vehicle in or approaching the closure. A vehicle projected
to enter in the next 1.5 seconds delays dispatch. The crew skips the job if
traffic prevents placement within one minute. World Builder crossings use
one side of the admitted strip at its actual elevation. No new map data is
required. Reversing the crossing also reverses the work zone.

The physical closure is 26 by 6.4 metres. On a clear road the first crew
starts at 17:32. Two animated workers clear rubble for 32 seconds, repair
the surface for 45 seconds, then inspect for 13 seconds. The asphalt patch
only appears on pavement. Barriers, service truck and crew clear together
when the server retires the temporary collider. The other side stays open.
Nearby road drivers get an advance warning. Late arrivals use the current
snapshot and start time. Reduced motion keeps the lights steady and freezes
tool movement. Test both approaches and observe the reopening at 19:02
when the site was clear on arrival.

This first pass stages debris and surface damage on a schedule. It does
not overwrite saved layouts, reset unrelated rail damage, persist orders
across restarts, simulate crew travel, or redirect navigation and races.
The truck and workers share the work-zone collider. The crew uses simple
instanced figures. Detailed worker models and physical device review remain open.

## Next milestone for persistent infrastructure repairs

1. Record a damaged rail as a server work order keyed by world, map revision,
   road level, lane and panel ID. Merge repeated hits. Never mutate the
   authored layout. A replacement map invalidates obsolete orders.
2. Group adjacent damaged panels and reserve the affected lane. Publish a
   closure and alternate route to navigation, AI, race admission and the
   minimap together. Keep parallel decks, tunnels and at least one route
   to each active spawn open. Defer the closure if no detour exists.
3. Use simulation time to dispatch one crew per work zone after the funnel
   clears. Show cones, truck and workers only nearby. Reconnecting players
   reconstruct the same phase and remaining work from the server clock.
4. Wait for an empty repair volume before restoring the panel and collider.
   Reopen only after the collision and lane revisions agree. Clear props,
   route penalties and obsolete work orders together.
5. Verify two clients, late join, a parked car blocking restoration, a
   second storm, two road levels, map replacement and a server restart.
   Budget near-camera debris and crew instances independently of town size.

## DR-01 checkpoint — short taps on the input clock

Keyboard B and an already sampled controller B now use the same 60 ms
minimum as a moving touch pull. The HUD still releases immediately. The
sender retains only the e-brake edge, never steering, throttle or service
brake. The deadline starts on the rising edge and repeated polls cannot
extend it. Disconnect and menu resets cancel it. A service brake, parking
latch, non-car or speed at or below 5 km/h suppresses extension. The server
still determines drift eligibility. No tire, steering or assist tuning changed.

Run from the repository root using Node 24 and stable Rust.

```sh
node --test frontend/tests/driving-ebrake-tap.test.mjs
node scripts/physics/replay-ebrake-taps.mjs
```

The isolated replay drove the actual server brake state machine at 120 Hz
with an eligible turn, ideal delivery and 100 uniformly offset input phases
per source and send rate. All seven Node cases and both Rust tests passed.

| Already observed input | Sender | Raw misses | Misses with minimum |
| --- | ---: | ---: | ---: |
| Keyboard, 8 ms | 60 Hz | 52 | 0 |
| Controller, one 120 Hz poll | 60 Hz | 50 | 0 |
| Keyboard, 8 ms | 30 Hz | 76 | 0 |
| Controller, one 120 Hz poll | 30 Hz | 75 | 0 |

These are synthetic timing cases. A button press between controller polls
cannot be recovered. Delayed or dropped packets can still lose an input.
Next, run the full server `drift_brake_frs_turn_in` and mirrored powered
corner tests. Compare time to steer, yaw, rear slip and recovery on keyboard,
controller and touch before changing the steering ramp. Browser and device
checks, DR-02 tire marks and TW-01 towing are still open.
