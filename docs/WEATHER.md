# World weather

See the [storm survival and city recovery roadmap](STORM_SURVIVAL.md) for the playable prototype, regional hurricane trial, tornado route requirements, repairs and side missions.

Every live world uses its own simulation clock. Drivers at the same location and simulation time experience the same weather, including players who join late. The [cycle profile](../avenlab-server/src/assets/weather-cycle.json) controls both the browser and the server. The sky preset sets the default lighting. Harbor Loop also has a short [aurora night](#aurora-night) between fronts.

| Local weather time | Phase | Rain intensity | Coastal swell | What changes |
| --- | --- | ---: | ---: | --- |
| 0–60 s | Clear | 0% | 1× | Long sight lines and dry roads |
| 60–120 s | Rain | 58% | 1.2× | Cloud cover builds and exposed roads lose some grip |
| 120–180 s | Storm | 100% | 1.65× | Stronger slanted rain, darker light, rougher sea and shorter visibility |
| 180–240 s | Fog | 0% | 1× | Rain clears, visibility falls to 145 m, then the sky opens |

The table describes the ordinary front. The [regional tracks](#regional-storms) and [cyclone](#cyclone-passage) can change conditions at specific positions. The last ten seconds of each minute blend smoothly into the next phase. Rain and storm occupy half the cycle. Visible precipitation starts fading in at second 50 and ends at second 180, about 54% of the full loop in the open. The table gives the steady values before each transition.

## Moving fronts

The front travels 24 m/s along the unit vector (0.8, 0.6) in world X and Z. Subtract `(0.8 * x + 0.6 * z) / 24` seconds from the session clock to read the table at a location. At second 140 the origin is stormy, a point 1,440 m farther along the front’s path is rainy and a point another 1,440 m ahead is clear. The rain budget applies to an exposed stationary observer. A car following or crossing a front changes how long it spends in rain.

Clouds and coastal water sample the front at their own positions. Rain follows the local wind. The front keeps its course while gusts turn, vary across the front and build to at most 15.5 m/s in ordinary storms. A slow change in heading repeats every five cycles. Keep the Rust and TypeScript wind formulas and the reference vector in both test suites in sync. The sky and water shaders compile the shared four-phase profile.

## Regional storms

Use **world time**, shared by everyone in the session. Each patch follows its own path over the moving front, so a driver can leave heavy rain before the next phase. The times below repeat every 20 minutes. A patch ramps up and fades within its window. Local exposure depends on where it passes.

| Window | Where to look on Harbor Loop | What to watch |
| --- | --- | --- |
| 4:04–4:56 | West headland facing the liner | At 4:12 the liner is in heavy rain and the overlook has light rain. At 4:29 the overlook is in the core while the workshop approach is dry. By 4:40 the squall reaches the street. |
| 12:04–13:40 | South waterfront near (−240, −230) | The slow downpour holds 84% intensity from 12:20 to 13:24. At 12:52 the eastern road at (420, 245) is still dry. |
| 17:25–18:35 | Inland from the harbor | At 18:00 the two storm cores sit near (420, 245) and (−100, 417). At (119, 345) between them the ordinary rain continues. |

**First-cycle replay.** At (−631, 23, −8), face west just above the liner. The bolt at 260.31 s lights the upper clouds behind a darker low shelf. Thunder arrives at 261.29 s. Later cycles keep the same storm paths while strike times and positions vary. Reduced motion suppresses the visual pulse. Mute and shelter still apply to the rumble.

The [sky shader](../frontend/src/world/skyShader.ts) projects high wisps, the main bank and low shelf at different heights. Near and distant rain shafts use independent positions. A single existing strike illuminates two cloud heights, with the low shelf partially masking the glow. The sea and the sky meet at the same fog color even at peak brightness. The layers share one 64 KiB noise texture and one sky draw. Fast graphics skips two detail samples. Night maps draw the clouds during overcast weather or lightning, leaving the clear-night star and aurora path alone.

The [shared profile](../avenlab-server/src/assets/weather-cycle.json) fixes the paths in world metres for all maps. A map does not need a new setting or a random seed. Each entry gives a peak time, half-duration, fade time, center, velocity, two radii and local conditions. The optional smaller cell uses offsets in units of the parent radii. Keep lifetimes disjoint and keep both footprints separated. The [server](../avenlab-server/src/weather/regional.rs), [browser](../frontend/src/world/weather.ts) and [shader](../frontend/src/world/weatherShader.ts) use the same smooth falloff from half radius to the rim. The server differentiates the moving swell for hull response. Road wetness retains the existing three-sample history.

When tuning tracks, run the WebGL checks on a machine with Chrome and verify that no browser checks were skipped. They compare weather samples across the graphics and browser calculations, exercise both graphics modes, and check the sky at the fog boundary. The camera tests isolate shader visibility. Inspect the car roof, mirrors and glass separately with the full model.

## Cyclone passage

Every 1,200 seconds of world simulation, one compact cyclone moves across the map. Its eye passes the [west headland overlook](HARBOR_LOOP.md#west-headland-overlook) at second 615. Face west toward the liner and look slightly up. The clock belongs to the world, so joining a running session can put a driver anywhere in the passage.

| Session time in the first pass | What to look for at the overlook |
| --- | --- |
| 9:38–10:07.5 | A waterspout develops offshore in Harbor Loop. Look beside the liner around 10:00–10:03. |
| 10:00 | The first wall brings driving rain and wind toward positive Z. The liner enters the eye before the lookout does. |
| 10:08–10:22 | Rain and wind noise subside. Blue sky opens inside the daytime cloud ring. The road stays wet, the liner is back under the storm, and distant thunder can still arrive. |
| 10:30 | The other wall arrives. Rain slants the other way and the crosswind reverses. |

The shared profile places the center at (−631, −8) at second 615 and moves it by (17.5, 2.5) metres each second. It grows from second 555 to 575 and fades from 690 to 710. These dimensions fit the driving map. The dry core extends 125 m from the center with a 0.8 m/s breeze and 1.3× residual swell. Wind increases smoothly to 20 m/s around the 215–320 m ring. Rain reaches full intensity there and swell reaches 1.65×. Conditions blend back to the ordinary front by 620 m. The previous steering, traction and hull force limits remain in effect.

Keep the full schedule when sampling weather in the sky, water and wet pavement shaders. The underlying wave oscillation and falling drop animation can still wrap every 240 seconds. The Rust hull sampler includes the change in swell as both walls pass. Strike eligibility follows weather at the bolt's origin. The calm eye can see lightning outside it.

The Harbor Loop funnel is visual. It follows a moving water sample on the 240 m ring, checks for nearby solid objects and vanishes over missing sea tiles. It adds one transparent draw while visible. Reduced motion freezes the funnel texture and suppresses lightning. The cyclone supplies the physical wind. The funnel adds no suction, lift or damage.

For repeatable rain coverage, sample every 0.1 s over the 1,200 s schedule. Count rain above 0.001 and heavy rain at or above 0.9. These are stationary measurements including the regional storms.

| Exposed position (X, Z) | Any rain | Heavy rain |
| --- | ---: | ---: |
| Overlook (−631, −8) | 55.3% | 23.8% |
| Workshop approach (−383, −270) | 57.7% | 24.5% |
| Anchorage (−855, −24) | 54.8% | 22.8% |
| Harbor water (420, −420) | 55.8% | 23.0% |
| South waterfront (−240, −230) | 58.4% | 24.2% |
| East road (420, 245) | 55.7% | 26.0% |
| Smaller inland cell (−99.75, 417) | 55.0% | 24.4% |

## Aurora night

On Harbor Loop, take the western branch before the headland tunnel and park on the [overlook](HARBOR_LOOP.md#west-headland-overlook). Look slightly above the liner. The sky darkens as the fog clears. Green and violet curtains move above the mast and reflect in the waves.

| World clock within each 20-minute cycle | Harbor Loop lighting |
| --- | --- |
| 7:00–7:35 | Fade from the daytime preset into night |
| 7:35–8:25 | Stars and aurora when the local front clears. Try 8:00 from the turnout. |
| 8:25–9:00 | Return to daylight before the cyclone |

Existing night maps keep their night lighting. Their aurora also varies through the schedule. Other daytime maps stay in daylight. Darkness follows the shared clock, while local rain, cloud and fog obscure the curtains. The sampling direction and animation phase are shared by the sky and sea. Reduced motion holds both patterns still while the waves and weather continue. The sky group disappears underwater.

Use [nightSky.ts](../frontend/src/world/nightSky.ts) for the timing and [aurora.ts](../frontend/src/world/aurora.ts) for the curtain pattern. The night window reuses the existing light sources and environment texture. The aurora adds one sky draw while visible. Each wave facet evaluates its reflected ray in the existing water pass. Profile both passes on a physical phone before adding more layers.

### From the driver's seat

Park facing west toward the liner at the headland turnout. At **8:00** on the shared clock, look just above the mast. The cockpit and chase camera see the same curtains and wave reflections. Look up slightly if a roof edge cuts off the upper folds. Cloud and fog still hide the lights.

[Visibility](../frontend/src/world/visibility.ts) follows camera height above the largest body of water, or world zero on dry maps. The fog thins smoothly between 12 and 40 m above that level. Heavy rain keeps most of its haze. The water shader uses the existing weather sample to darken waves under distant rain and leave mist beneath the overlook. Clear conditions retain the original far distance.

## Land tornado

### World Builder routes

Open **Routes → Storm Route** in a standalone district. Choose an existing sand or mud strip, or use **Add strip** and place a new one. Select **Enlarge to fit** on a small unlocked strip. The arrow points in the direction of travel and the shaded footprint includes the 10 m wind radius. Use **Enable tornado**, **Reverse path** or **Disable tornado**. Changes use the layout's undo history. **Tools → Test & Save** runs the map through server validation.

- Start with a Harbor Loop draft and try Loose sand or Wet mud. Each makes a 70 m crossing. A new draft starts without a custom event. The installed course retains its longer two-surface path.
- One flat, permanent strip per world supports the event. Its minimum size is 60 × 20 m. The path follows the long axis, up to 160 m, with a 10 m inset at each end. Moving or rotating the strip updates the path. Removing the strip removes its route.
- Keep roads, roofs and other objects outside the swept rectangle. Leave at least 30 m between the centerline and every spawn. A blocked route stays editable in a local draft. Fix it or disable it before world export or a live test.
- The layout stores only `tornadoRoute.objectId` and `reverse`. The [server](../avenlab-server/src/weather/route.rs) validates a single non-repeating tile and resolves its `tornado_route` snapshot. The browser uses those endpoints and surface height for the warning, wind, funnel and sound. Airflow beyond 3 m vertically stays at the ambient value. The shared timing below also applies to custom routes.

### Installed course

On the **installed Harbor Loop**, leave the workshop heading east on South Shoreline Avenue. Look toward the optional sand and mud strip on the water side. Stay on the pavement to watch the whole passage outside the extra wind. The tunnel, garage, team pads and the paved loop keep ordinary weather.

| World clock | Off-road strip |
| --- | --- |
| 16:22–16:34 | A cloud base lowers over the sand. Nearby drivers get a 12-second countdown and paved-route guidance. |
| 16:34–17:14 | The funnel travels east from X −310 to −174 along Z −248.61. Dust gives way to mist as rain accumulates over the sand and mud. |
| 17:14–17:22 | Ground contact ends and the funnel retracts. |

The event repeats every 1,200 seconds. The warning only appears for nearby drivers within 220 m with the HUD visible. It uses the current simulation timestamp on a late join. Its distance is independent of the much smaller physical footprint. The wind sound carries beyond the strip, with cabin, roof, tunnel and mute settings applied.

The server checks the two surface slabs, spawn clearance and map origin once on selection. Only an eligible installed map sends the optional `land_tornado` flag. A copied editor layout cannot enable it. If the strip changes, revalidate its boundaries before updating the gate. Keep the [shared profile](../avenlab-server/src/assets/weather-cycle.json), [browser track](../frontend/src/world/tornadoTrack.ts) and [server wind](../avenlab-server/src/weather.rs) together.

Tangential wind reaches 18 m/s between 2 and 5 m from the center and blends back to the ordinary front at 10 m. It ramps in and out over three seconds at each end of the crossing. The same local direction steers rain and tire spray. The existing lateral load, speed threshold, shelter and acceleration cap still apply. A separate [updraft](../avenlab-server/src/weather.rs) can lift exposed light cars in the central 3.4 m when contact reaches 95%. It tapers with height and upward speed, and is capped at 21 kN and 17 m/s². Overhead cover prevents the impulse. The vortex adds no direct damage, extra hull force or change to road grip. The offshore waterspout remains visual.

The [lift regression](../avenlab-server/src/road_assists_test.rs) separately checks the exposed FR-S, a roofed FR-S and a Land Cruiser, then checks all four wheels after landing. See [the tornado crossing](ROAD_FEEDBACK_AND_STORM_RECOVERY.md#tornado-crossing) for the replay position.

In a half-second FR-S simulation on sand at 10 m/s, the event moved the car sideways 2.18 cm. The baseline and a temporary roof over the same route both measured zero lateral drift. All four tires stayed grounded. Replay `tornado_crosswind_on_sand_keeps_the_frs_grounded_and_respects_cover` after changes to the profile.

## Simulation

- The [Rust sampler](../avenlab-server/src/weather.rs) evaluates the profile at each physics substep. The [browser sampler](../frontend/src/world/weather.ts) uses the buffered vehicle time. Both use the same cubic interpolation. A pause in snapshot delivery holds the scene at the latest available time.
- Road wetness averages rain now, ten seconds ago and twenty seconds ago. This leaves a short drying period and allows a replay to seek to any tick. During wet conditions one upward query per wheeled, untracked car per substep checks for fixed overhead cover. The whole vehicle uses that exposure. Each tire still uses its own supporting material.
- At full wetness the longitudinal grip limit drops 10% on firm surfaces, 4% on sand and 14% in mud. Lateral reductions are three quarters of those values to preserve steering. The existing tire, ABS and traction control solvers consume the adjusted limits together. These are gameplay settings.
- The six hull samples receive scaled height and vertical velocity, including the rate of change of swell during transitions. Maximum combined displacement above or below mean water is 0.78 m in clear weather and 1.287 m in a storm. Excavated water, authored berth checks and recovery heights stay level. The public watercraft interface is unchanged.
- The renderer samples a local height texture made from authored overhead slabs. Rain stops at the roof while the view through open doors stays wet. It also hides rain and sky underwater. The fast graphics setting uses 3,200 camera-local rain streaks, other settings use 6,400. Rain takes one draw when visible. The daytime sky uses a procedural cloud layer. Night stars fade with cloud and fog.

## Terrain, fog and surf

World Builder supplies the land. Each newly installed, non-repeating layout gets a 12 m height grid computed from solid terrain triangles, coastal land boxes and mountain boxes. The browser and server use the same grid diagonal, yaw and fixed-grid anchor. Roads, roofs, tunnel linings and water tiles do not become hills. Repeating layouts and layouts exceeding 400,000 candidate grid samples keep the ordinary weather. Small or steep features between samples may be missed.

- **Wind.** Sample 36 m and 84 m upwind relative to the car, boat or observer. A ridge can cut ambient speed by 52% in its lee. A crest can add up to 16%, capped at 20 m/s. Apply tornado wind afterward. Keep roof and close obstacle checks on cars. The camera, tire spray and wind audio sample their own positions.
- **Fog.** Nearby slopes within 48 m thicken existing mist at low elevations. The effect fades as the observer climbs. It changes camera visibility, leaving the shared rainfall and road wetness alone.
- **Whitecaps.** A single 256 × 256 mask follows land above the dominant sea level. The shader breaks incoming crests along that shore with stronger foam in rain. The mask adds no draw pass. Canals, wave displacement and hull buoyancy retain their original calculations.

For a repeatable Harbor comparison, apply a 10 m/s eastward wind at (−455, 2, 0). The hill reduces it to 4.8 m/s. Reverse the wind at the same point to get 10 m/s, then raise the probe to 32 m to get 11.6 m/s. Check the west shore at x = −625 across z = 0, and compare with open water at x = −660. Run the browser probes in [weather-terrain.test.mjs](../frontend/tests/weather-terrain.test.mjs) and the corresponding [server probes](../avenlab-server/src/weather/terrain.rs).

## Living landscapes

All four effects use the existing simulation clock and can be sampled after a late join. They are presentation effects. Road grip, terrain collisions, wave height and buoyancy continue to use the server calculations above.

- **Trees and grass.** On live detailed World Builder layouts, each scenic pine and its understory share one instance. Update the leaning axis at most 15 times per second using wind at the trunk, with a spatially staggered gust. Roots stay fixed. Check the planted roads in Lake Aster and River Valley. The editor keeps its static preview.
- **Rain on pavement.** Exposed road boxes use the existing three rain samples spanning 20 seconds. Shallow puddles collect on flatter pavement. On ramps the transformed grade directs narrow streaks downhill. The server samples the same depressions per exposed tire on authored road, ramp and forecourt slabs. Standing water drains away from 1.2% to 8.5% grade. At full depth the additional longitudinal and lateral grip reduction ramps from 4% at 5 m/s to 23% at 32 m/s. The existing wet surface penalty still applies. Rain is interpolated between road vertices for rendering, so edges can differ slightly at a moving front.
- **Harbor Loop waterfall.** Take the raised western bypass and cross the crest near (-610, 21, -7). Water runs west from the non-solid `overlook-cascade` across the crest and turnout even in clear weather. Its position, yaw and width drive the road material, spray and grip field. Only the stronger of puddle and stream applies. The height gate keeps the road below clear. Check one side of the car crossing the edge at walking and race speeds, then repeat in rain and fog.
- **Partial hydroplaning.** On deep puddles and the spring crossing, the game estimates a water film independently for each tire. At nominal load it starts building above 22 m/s and reaches its speed limit at 35 m/s. Lighter wheels reach the threshold sooner. Grip falls by up to 38% of the remaining wet budget for braking and cornering, with a 55 ms buildup time constant and 120 ms drainage. Suspension loads remain intact. These are gameplay parameters. The 36 m/s Harbor test checks front axle entry, rear axle entry and recovery.
- **Overlook mist.** The camera entering the spray encounters a lower fog range. Crosswind shifts the plume, rain and fog thicken it, and it fades within 24 m downstream and 8 m above the crest. The existing sky and fog pass handles this in both cockpit and chase views. There is no additional particle system or change to the shared storm schedule.
- **Shore spray.** Wave crests above 18 cm can throw droplets near the mapped shoreline or scenic rocks intersecting coastal water. The highest crests reach full strength at 68 cm. One shared buffer holds up to 864 droplets within 100 m of the camera. The source list samples at most 2,048 positions. Fields above 65,536 terrain points use rock sources alone. Reduced motion stops plant sway and runoff animation and hides spray.
- **Clearing skies.** The sky samples rain up to 83 seconds ago. As daylight returns, rays appear under a gap in the clouds. Look opposite the low sun for the colored arc. The low sun is a sky effect and does not rotate shadow maps. Darkness, heavy cloud and thick fog suppress the display.

### Harbor replay

Use the first cycle of world time. At **3:25** look east from offshore at (−970, 7, −100) toward the cruise liner to see the bow. At **3:35** face west from the headland toward the bright cloud opening. At **4:14** watch waves strike the west bank near (−622, −8, 0). The camera must be above water. These are separate views of a moving front.

Run the [landscape probes](../frontend/tests/weather-landscape.test.mjs) and [WebGL sky checks](../frontend/tests/weather-field-gl.test.mjs) with Chrome enabled. Compare frame time on a physical phone before increasing detail. Future work includes independent grass patches away from pines, tracking water depth through connected low points, and reviewing the same shore from a moving deck.

## Wind and driving effects

- The server applies lateral wind loads above the center of mass at each substep. Force depends on exposed area, relative airspeed and wind across the vehicle. Acceleration is capped at 0.65 m/s² for road cars and 0.06 m/s² for floating hulls. Cars ramp in from 1 to 6 m/s, stay sheltered under cover and receive less wind within 35 m downwind of a fixed obstacle. Ships can drift at rest. The existing solver accepts these impulses without a package or network change.
- Grounded tires on exposed wet roads leave short, windblown trails. A single point buffer samples up to eight nearby cars within 55 m at up to 30 Hz. Fast quality limits the pool to four cars. Trails fade within 0.46 seconds.
- In first person, game Auto starts with rain and increases sweep speed as rain intensifies. The paired blades finish their outward and return pass before parking under cover or after selecting OFF. BRZ/FR-S rain uses the complete authored windshield surface; other cars retain the generic windshield approximation. See the control and timing details below.
- Each 15-second window has one potential flash time. Clients pick the closest eligible storm strike 320–1,720 m away. Distance in metres divided by 343 gives the thunder delay in seconds. Thunder uses the unlocked audio output, master and ambience settings. Reduced motion hides the flash and windshield animation. Submerging cancels storm audio and hides lightning.
- Visual shelter approximates roofs and bridges and can differ from collision geometry at openings. The model approximates partial hydroplaning. It omits fluid displacement, tire tread geometry and aircraft wind loads.

## Windshield controls

The FR-S stalk follows **MIST / OFF / INT / LO / HI**, with an interval ring for INT and a pull action for washer fluid. These functions are documented in the [2013 FR-S owner's manual, pages 166–167](https://assets.sia.toyota.com/publications/en/om-s/OM18012U/pdf/OM18012U.pdf) and the [2016 manual, pages 168–169](https://assets.sia.toyota.com/publications/en/om-s/OM18056U/pdf/OM18056U.pdf). Game Auto is a separate local rain-sensing convenience. The factory manual does not specify sweep durations or interval seconds.

- Existing protocol values 0–3 now read OFF, INT, LO and HI. INT makes a complete LO-speed pass and then waits at park. Its local interval preference defaults to three seconds and permits two through ten seconds. The game-tuned pass durations are 1.3 seconds for LO/INT, 0.8 seconds for HI, and 0.85 seconds for MIST/washer.
- A running pass retains its duration until park, even when rain, shelter, speed or the OFF selection changes. MIST requests one pass per press. Holding the washer keeps wiping; releasing it completes the current pass and two additional passes.
- The presentation clock owns the visible cycle. Repeated or temporarily backward timestamps freeze the current position and water history. Resuming after a gap greater than one second advances the existing pass by 0.1 seconds rather than resetting it. A new windshield instance or explicit runtime reset starts a fresh timeline.
- The BRZ surface retains all authored windshield triangles and receives continuous rain UVs. It follows the displayed model independently of camera position, camera rotation and viewport aspect. Depth testing leaves opaque pillars, dashboard and roof in front of the effect. When the physical wiper rig is available, it consumes the same normalized sweep and replaces the procedural blade drawing. Both physical and fallback blades remain visible at park. The cycle can continue while the first-person rain surface is hidden; Auto samples the glass/car position, so moving the chase camera outside a tunnel does not make a sheltered car wet.
- The BRZ clearing mask projects each blade's measured rubber contact segment around its actual pivot, axis and individual sweep angle. Both index the same cycle history used by the moving hardware. The rubber is approximated by a straight segment; the metal arm does not wipe glass. This is accumulated rain with a clearing history, not a fluid simulation. Unsupported car models keep the earlier rectangular surface, approximate circular clearing mask and procedural blades until their glass is bound explicitly.

## Verification and tuning

Run these from the repository root after editing the profile.

```sh
node --test frontend/tests/weather-*.test.mjs frontend/tests/naval-waves.test.mjs
cargo test --locked --manifest-path avenlab-server/Cargo.toml -- weather:: harbor::tests naval::tests physics::tests::
npm --prefix frontend run typecheck
npm --prefix frontend run lint
```

Compare the same Harbor Loop berth during clear weather and a storm. The 15-second Hawaii idle replays measured 0.47 m and 0.72 m of vertical travel respectively after three seconds of settling. The FR-S climbed 9.29 m in clear weather and 9.28 m in a storm through the installed viaduct turn, with no frames where both front wheels lost load. In a separate one-second straight run at 25 m/s, opposite gusts moved the FR-S laterally by −2.56 cm and +2.42 cm. Calm and covered runs had zero drift. Clear and storm braking distances were 46.02 m and 46.48 m.

For device review, join from two clients at different times. Compare the rain start and crest positions, drive from the workshop through the headland tunnel, then look back toward the high bridge from water level. Check night visibility, camera transitions and frame times on a physical phone. Repeat through the fog-to-clear transition before changing the default timing.

For windshield review, enter and leave cover during both halves of a sweep, change HI to LO and OFF near the reversal, hold and release the washer, and pause/resume snapshot delivery. Confirm a complete return to park each time. In the BRZ driver view, inspect both windshield corners and the upper edge at portrait, 16:9 and ultrawide aspect ratios, then move or turn the camera: rain should stay on the glass and behind the opaque cabin. Check INT's parked interval independently from sweep speed.

## Harbor storm review

From the [west overlook](HARBOR_LOOP.md#west-headland-overlook), face west toward the passenger liner. The same strike now lights the cloud bank, scene lights, fog and reflected highlights on the sea. One pulse controls the response and reduced motion suppresses it. The sky uses a repeating noise texture to draw cloud banks, rain shafts and a warm clearing edge. The sky and rain each use one draw.

Exposed authored road decks and forecourts darken and reflect more sky using the same three rain samples as road grip. The renderer checks cover at each slab center, so a partly roofed slab may still look wet. This adds one pavement draw to a detailed map. Water depth and the speed of the tire relative to the pavement now affect grip.

Rain, wind, roof impacts and wet tire hiss crossfade with the listener's surroundings on the shared audio output. Shelter attenuates thunder while preserving travel time. Compare a parked cabin, the street, an open workshop bay and the tunnel.

For a deterministic inspection, use the following session times, in seconds. The front reaches different positions at different times.

| Position | Time | Check |
| --- | ---: | --- |
| Overlook, (−631, 23, −8) | 24–39 | Offshore rain reaches the observation point |
| Same view | 811.8–813.8 | Lightning over the bay, a reflected glint and delayed thunder |
| North approach, X −610 | 825–834 | Drive downhill from the crest through heavy rain and watch the wheel spray |
| Workshop, (−383, 2, −310) | 825 | Look toward +Z. Rain remains visible outside the dry bay |

## Storm improvement pipeline

**Implementation queue.** The [Harbor storm review](#harbor-storm-review) describes the first integrated pass. Doorway clipping, the four sound layers, illuminated surroundings and approaching cloud banks are ready for review. Keep each item open until its device and multiplayer checks are recorded.

The first scene to get right is a car parked just inside the Harbor workshop. Watch rain blow across the open door, hear it drum on the roof, then drive out onto wet pavement as lightning reveals the bridge. From the hillside, the same storm should be visible crossing the bay.

### 1. Make shelter feel different

- [ ] **Keep rain outside the doorway.** [WorldAtmosphere](../frontend/src/world/WorldAtmosphere.tsx) uses a roof height texture to clip streaks under nearby roofs, bridge decks and tunnel mouths. Test from both sides of a workshop door. The foreground stays dry under the roof while rain remains visible beyond it. Keep the server's vehicle exposure check independent of camera position.
- [ ] **Verify every wiper pass.** Reproduce the reported flicker at the rain threshold and on entering cover. Check for an existing fix before changing [the sweep controller](../frontend/src/effects/windshield.ts). With intermittent rain, a delayed snapshot or a switch to Off, each started pass should return to park without vanishing mid-arc. Check Auto, manual speeds, wash and single wipe in the BRZ and a taller vehicle.
- [ ] **Give each space its own sound.** Layer light patter, heavy roof impacts, wet tire hiss and wind. Crossfade between an exposed street, a closed cabin, a metal workshop and a tunnel. Muffle distant thunder under cover while keeping its arrival time. Drive the loop twice and check for repeated seams, volume jumps, doubled sounds and masked dialogue. Respect mute, master and ambience controls.

### 2. Let the storm change the view

- [ ] **Light the surroundings.** Use the existing [strike event](../frontend/src/world/stormEvents.ts) for a soft cloud glow and a brief response on the bridge, wet asphalt and sea. From shore, a single flash should reveal the skyline before the rumble arrives. Keep the reduced-motion option and avoid repeated full-screen flashes.
- [ ] **Show where water lingers.** Drive road sheen, headlight reflections, tire tracks, ripples and fading spray from local rain history and surface type. Compare exposed asphalt, a roofed lane and a drying road at the same time. Puddles now affect grip. Continue brake-distance and uphill steering comparisons on mobile and desktop. Sand and mud retain their separate wet responses.
- [ ] **Give the wind a visible direction.** Bend roadside grass and flags, blow sea spray off wave crests and carry mist across the viaduct. Compare all three to the rain and the server's crosswind direction during a gust. Preserve legible lane edges and distant traffic on fast graphics.
- [ ] **Give storms a beginning and an end.** From a hill, watch a dark cloud base and distant rain curtain approach across clear water. Let low fog collect in the valley, then break up the clouds to reveal warm light on the wet harbor. Check for visible seams at the cycle boundary and when switching detail levels.

### 3. Vary the weather across the map

- [x] Add the [coastal squall, harbor downpour and paired inland storms](#regional-storms). Keep the weather and wetness on the shared clock across reconnects.
- [ ] Replay all three tracks with two drivers on the same street, then opposite sides of the front. Check the rain curtain from a moving deck and compare high and fast graphics on a phone before adding more cloud detail.
- [x] Use [World Builder elevations and shoreline data](#terrain-fog-and-surf) for hillside fog, exposed ridges, wind shadows and coastal whitecaps.
- [ ] Review the same front on a physical phone from the viaduct, shore and a ship at berth. Compare frame times and confirm visible wave height and buoyancy across tile boundaries.
- [ ] **Extend to large worlds.** After the [Harbor physics checks](HARBOR_PHYSICS_PLAN.md) and long-distance terrain and physics streaming tests pass, review the coast from a cruise deck. Once flight is playable, test cloud layers, storm avoidance and turbulence along a city-to-city route. Keep nearby detail bounded while the distant front stays visible.

### 4. Review tornadoes and auroras

- [ ] Review the offshore funnel from both approaches, water level, night mode and a physical phone. Check motion reduction and simultaneous observers. Keep the liner and road signs legible.
- [x] Implement the [test-strip tornado](#land-tornado), advance warning, paved alternative, bounded lateral wind, shelter and spawn checks.
- [x] Add a [night window](#aurora-night) over the bay with world-aligned curtains, wave reflections and reduced motion.
- [ ] Compare a late join on a phone with a desktop driver. Verify visibility from the workshop at 16:30 and the western turnout at 8:00. Review cockpit warning placement, road contrast at dusk, wet plume visibility and frame times over water.
- [x] Validate one optional World Builder path against roads, starts and roofs. Keep the event non-destructive.
- [x] Thin the low fog from elevated roads and keep coastal rain visible across the water.
- [ ] Drive the same custom route on desktop and a phone. Check the view through the FR-S roofline and wet windshield in both orientations before expanding to multiple paths.
- [ ] Try longer aurora nights from a passenger deck and, once the flight milestone is playable, above the lower cloud layer. Preserve the shared sky direction across streamed terrain.

### Acceptance checks for each increment

1. Replay the same Harbor route before and after a change, including the workshop, headland tunnel, uphill turn, high bridge and red berth. Record the simulation times and camera positions. Run the [existing checks](#verification-and-tuning) and keep the FR-S steering, sheltered drift and vessel baselines visible in the results.
2. Sample exposed fixed points at the hill, street and shore over a full repeating schedule. Preserve at least 50% precipitation time at each point and keep clear, rain, storm and fog. Report time spent in heavy storms separately so ordinary rain can stay gentle.
3. Compare two clients joining at different times and switching graphics quality. At the same position and clock time they should agree on weather, grip and strike timing. Check reduced motion, muted audio, camera changes and reconnects.
4. Compare median and 95th-percentile frame time, draw calls and memory on a physical phone and desktop over the same route. Scale back distant clouds, reflections and particles first if performance slips. Keep forces and wetness identical across quality settings.
