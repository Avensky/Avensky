# World weather

Every live world uses its own simulation clock. Drivers at the same location and simulation time experience the same weather, including players who join late. The [cycle profile](../avenlab-server/src/assets/weather-cycle.json) controls both the browser and the server. Day and night remain map choices.

| Local weather time | Phase | Rain intensity | Coastal swell | What changes |
| --- | --- | ---: | ---: | --- |
| 0–60 s | Clear | 0% | 1× | Long sight lines and dry roads |
| 60–120 s | Rain | 58% | 1.2× | Cloud cover builds and exposed roads lose some grip |
| 120–180 s | Storm | 100% | 1.65× | Stronger slanted rain, darker light, rougher sea and shorter visibility |
| 180–240 s | Fog | 0% | 1× | Rain clears, visibility falls to 145 m, then the sky opens |

The last ten seconds of each minute blend smoothly into the next phase. Rain and storm occupy half the cycle. Visible precipitation starts fading in at second 50 and ends at second 180, about 54% of the full loop in the open. The table gives the steady values before each transition.

## Moving fronts

The front travels 24 m/s along the unit vector (0.8, 0.6) in world X and Z. Subtract `(0.8 * x + 0.6 * z) / 24` seconds from the session clock to read the table at a location. At second 140 the origin is stormy, a point 1,440 m farther along the front’s path is rainy and a point another 1,440 m ahead is clear. The rain budget applies to an exposed stationary observer. A car following or crossing a front changes how long it spends in rain.

Clouds and coastal water sample the front at their own positions. Rain follows the local wind. The front keeps its course while gusts turn, vary across the front and build to at most 15.5 m/s in storms. A slow change in heading repeats every five cycles. Keep the Rust and TypeScript wind formulas and the reference vector in both test suites in sync. The sky and water shaders compile the shared four-phase profile.

## Simulation

- The [Rust sampler](../avenlab-server/src/weather.rs) evaluates the profile at each physics substep. The [browser sampler](../frontend/src/world/weather.ts) uses the buffered vehicle time. Both use the same cubic interpolation. A pause in snapshot delivery holds the scene at the latest available time.
- Road wetness averages rain now, ten seconds ago and twenty seconds ago. This leaves a short drying period and allows a replay to seek to any tick. During wet conditions one upward query per wheeled, untracked car per substep checks for fixed overhead cover. The whole vehicle uses that exposure. Each tire still uses its own supporting material.
- At full wetness the longitudinal grip limit drops 10% on firm surfaces, 4% on sand and 14% in mud. Lateral reductions are three quarters of those values to preserve steering. The existing tire, ABS and traction control solvers consume the adjusted limits together. These are gameplay settings.
- The six hull samples receive scaled height and vertical velocity, including the rate of change of swell during transitions. Maximum combined displacement above or below mean water is 0.78 m in clear weather and 1.287 m in a storm. Excavated water, authored berth checks and recovery heights stay level. The public watercraft interface is unchanged.
- The camera uses authored overhead slabs to hide rain under cover. It also hides rain and sky underwater. The fast graphics setting uses 3,200 camera-local rain streaks, other settings use 6,400. Rain takes one draw when visible. The daytime sky uses a procedural cloud layer. Night stars fade with cloud and fog.

## Wind and driving effects

- The server applies lateral wind loads above the center of mass at each substep. Force depends on exposed area, relative airspeed and wind across the vehicle. Acceleration is capped at 0.65 m/s² for road cars and 0.06 m/s² for floating hulls. Cars ramp in from 1 to 6 m/s, stay sheltered under cover and receive less wind within 35 m downwind of a fixed obstacle. Ships can drift at rest. The existing solver accepts these impulses without a package or network change.
- Grounded tires on exposed wet roads leave short, windblown trails. A single point buffer samples up to eight nearby cars within 55 m at up to 30 Hz. Fast quality limits the pool to four cars. Trails fade within 0.46 seconds.
- In first person, Auto starts with rain and shortens the time between sweeps as rain intensifies. The paired blades finish a pass under cover and park as the glass dries. Choose Off, Low, Mid or High to override the local sensor. Wash and single wipe still work. The shared windshield plane approximates the glass across car models.
- Each 15-second window has one potential flash time. Clients pick the closest eligible storm strike 320–1,720 m away. Distance in metres divided by 343 gives the thunder delay in seconds. Thunder uses the unlocked audio output, master and ambience settings. Reduced motion hides the flash and windshield animation. Submerging cancels storm audio and hides lightning.
- Visual shelter approximates roofs and bridges and can differ from collision geometry at openings. The current model omits localized puddles, hydroplaning and aircraft wind loads.

## Verification and tuning

Run these from the repository root after editing the profile.

```sh
node --test frontend/tests/weather-*.test.mjs frontend/tests/naval-waves.test.mjs
cargo test --locked --manifest-path avenlab-server/Cargo.toml -- weather::tests harbor::tests naval::tests physics::tests::
npm --prefix frontend run typecheck
npm --prefix frontend run lint
```

Compare the same Harbor Loop berth during clear weather and a storm. The 15-second Hawaii idle replays measured 0.47 m and 0.72 m of vertical travel respectively after three seconds of settling. The FR-S climbed 9.29 m in clear weather and 9.28 m in a storm through the installed viaduct turn, with no frames where both front wheels lost load. In a separate one-second straight run at 25 m/s, opposite gusts moved the FR-S laterally by −2.56 cm and +2.42 cm. Calm and covered runs had zero drift. Clear and storm braking distances were 46.02 m and 46.48 m.

For device review, join from two clients at different times. Compare the rain start and crest positions, drive from the workshop through the headland tunnel, then look back toward the high bridge from water level. Check night visibility, camera transitions and frame times on a physical phone. Repeat through the fog-to-clear transition before changing the default timing.
