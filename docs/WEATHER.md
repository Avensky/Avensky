# World weather

Every live world uses its own simulation clock. Drivers in the same session see the same weather, including players who join late. The [cycle profile](../avenlab-server/src/assets/weather-cycle.json) controls both the browser and the server. Day and night remain map choices.

| World time | Phase | Rain intensity | Coastal swell | What changes |
| --- | --- | ---: | ---: | --- |
| 0–60 s | Clear | 0% | 1× | Long sight lines and dry roads |
| 60–120 s | Rain | 58% | 1.2× | Cloud cover builds and exposed roads lose some grip |
| 120–180 s | Storm | 100% | 1.65× | Stronger slanted rain, darker light, rougher sea and shorter visibility |
| 180–240 s | Fog | 0% | 1× | Rain clears, visibility falls to 145 m, then the sky opens |

The last ten seconds of each minute blend smoothly into the next phase. Rain and storm occupy half the cycle. Visible precipitation starts fading in at second 50 and ends at second 180, about 54% of the full loop in the open. The table gives the steady values before each transition.

## Simulation

- The [Rust sampler](../avenlab-server/src/weather.rs) evaluates the profile at each physics substep. The [browser sampler](../frontend/src/world/weather.ts) uses the buffered vehicle time. Both use the same cubic interpolation. A pause in snapshot delivery holds the scene at the latest available time.
- Road wetness averages rain now, ten seconds ago and twenty seconds ago. This leaves a short drying period and allows a replay to seek to any tick. During wet conditions one upward query per wheeled, untracked car per substep checks for fixed overhead cover. The whole vehicle uses that exposure. Each tire still uses its own supporting material.
- At full wetness the longitudinal grip limit drops 10% on firm surfaces, 4% on sand and 14% in mud. Lateral reductions are three quarters of those values to preserve steering. The existing tire, ABS and traction control solvers consume the adjusted limits together. These are gameplay settings.
- The six hull samples receive scaled height and vertical velocity, including the rate of change of swell during transitions. Maximum combined displacement above or below mean water is 0.78 m in clear weather and 1.287 m in a storm. Excavated water, authored berth checks and recovery heights stay level. The public watercraft interface is unchanged.
- The camera uses authored overhead slabs to hide rain under cover. It also hides rain and sky underwater. The fast graphics setting uses 3,200 camera-local rain streaks, other settings use 6,400. Rain takes one draw when visible. The daytime sky uses a procedural cloud layer. Night stars fade with cloud and fog.

Wind currently sets the rain angle. The weather model has no lateral wind forces, tire hydroplaning, localized puddles, lightning or precipitation audio. Visual shelter tests approximate roofs and bridges and can differ from collision geometry at openings.

## Verification and tuning

Run these from the repository root after editing the profile.

```sh
node --test frontend/tests/weather-cycle.test.mjs frontend/tests/naval-waves.test.mjs
cargo test --locked --manifest-path avenlab-server/Cargo.toml -- weather::tests harbor::tests naval::tests physics::tests::
npm --prefix frontend run typecheck
npm --prefix frontend run lint
```

Compare the same Harbor Loop berth during clear weather and a storm. The 15-second Hawaii idle replays measured 0.47 m and 0.72 m of vertical travel respectively after three seconds of settling. The FR-S climbed 9.29 m through the installed viaduct turn in both runs, with no frames where both front wheels lost load.

For device review, join from two clients at different times. Compare the rain start and crest positions, drive from the workshop through the headland tunnel, then look back toward the high bridge from water level. Check night visibility, camera transitions and frame times on a physical phone. Repeat through the fog-to-clear transition before changing the default timing.
