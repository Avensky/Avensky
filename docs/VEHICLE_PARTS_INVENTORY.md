# Vehicle parts inventory

The workshop can reuse separate meshes or build a small prop for a specific mount. A texture atlas can show a useful shape without containing a movable object. Keep model IDs, source node and primitive indices, and the asset revision together when fitting a donor.

## First inspection

| Part | Model and evidence | Next fit |
| --- | --- | --- |
| Nitrous bottle | The staging upgrade controls nitrous. The private Sierra has two empty nitro markers and an empty envelope. No bottle mesh was verified. | Use a reusable cylinder with end caps, two straps and a valve. Measure the trunk floor and the lid sweep before showing the prop. |
| Racing gauges | The two modified JZA80 Supra interiors show four auxiliary dial faces in their textures. The Civic has two separate housings, faces, glass and oil needles. The BRZ adapts the four-dial layout with fitted center vents, live telemetry and independent needles in `racingGauges.ts`. | Reuse the existing moving gauge mechanism with vehicle-specific mounts and calibrated readings. Confirm dash, steering wheel and driver sightline clearance. |
| Tires | Each AE86 hub has a separate tire. The BRZ keeps the tire separate from the rim. | Preview four tires on the stock BRZ rims. Check both beads, brake clearance, steering and suspension travel before gameplay. |
| Seats | BRZ has named front seat mounts. Both nodes are empty and coincide at the same origin. Camaro groups its seats. Civic has an independently assigned upholstery mesh. | Separate full shells from covers and belts. Keep occupant hip, wheel, pedal, camera and belt anchors with the host. |
| Roll cage | The BRZ node named `rollcage_a1` is also an empty marker. | Check roof and A-pillar alignment, seat travel, headroom and the animated door opening before transfer. |
| Snorkel | The Wrangler Sport S has a four-mesh intake assembly. | Fit an alternate mounting bracket for a lifted coupe. Keep the intake outside the windshield, wiper and hood sweeps. Off-road appearance alone does not change water physics. |
| Glass | The shared window tones provide clear, smoke and tinted profiles. Some cars export a second tint surface. | Reuse the profile and any common scratch or rain maps. Keep each windshield's curvature, UVs, seals and defroster details. |

The private entries are inspection notes. No purchased asset is included, and an identified donor is not an installed upgrade.

## Road catalog

The [15-model scan](https://github.com/Avensky/Avensky/actions/runs/49949867581) counts named primitives, excluding empty nodes and parent groups. A tire may use several materials and one mesh may cover more than one seat. A zero means that the names did not identify a primitive. The glass column can include small panes and trim. Inspect the shapes and texture atlas before assigning a part.

| Catalog ID | Tire | Seat | Glass | Trunk |
| --- | ---: | ---: | ---: | ---: |
| ae86 | 4 | 0 | 1 | 0 |
| brz | 4 | 0 | 16 | 10 |
| camaro | 4 | 3 | 13 | 2 |
| charger70 | 0 | 0 | 3 | 0 |
| skyline34 | 10 | 2 | 3 | 0 |
| supra | 32 | 0 | 2 | 0 |
| supra-1998 | 0 | 0 | 7 | 6 |
| mini | 4 | 2 | 2 | 0 |
| cx30 | 4 | 0 | 6 | 0 |
| fortuner | 8 | 2 | 2 | 0 |
| landcruiser | 10 | 0 | 3 | 0 |
| sierra | 4 | 1 | 1 | 0 |
| enforcer | 4 | 0 | 2 | 0 |
| interceptor | 4 | 0 | 3 | 0 |
| timecar | 0 | 0 | 2 | 0 |

The Camaro has three seat meshes at nodes 91–93 totaling 1,695 triangles. Each is 1.24–1.39 m across and spans both sides of the cabin. Separate the driver and passenger geometry before attempting a single-seat swap. The Skyline has two seat primitives inside `BODY_GEO`. The Mini and Fortuner use materials on `INTERIOR_GEO`. The Sierra's abbreviated `Seatbe` could be a belt. None of these entries proves that a shell and its rails separate cleanly. The scan identified no named bottle, cage, snorkel or gauge primitives among these 15 models.

The separate private inspection found seven relevant Civic gauge components totaling 3,876 triangles, including two oil needles. The Bomex and Versus Supras show four auxiliary faces each in their texture atlases. Their switch labels alone provide no evidence of a bottle. The Wrangler Sport S intake has four meshes under the snorkel assembly.

## Reproduce

Run these from the frontend directory with Node 24 and the project dependencies.

```sh
node scripts/garage-parts.mjs > garage-parts.json
node scripts/garage-parts.mjs /private/car.glb > /private/car-parts.json
node --test tests/garage-parts.test.mjs
```

The first command scans GLB headers for the road catalog and records each file's SHA-256. The Garage parts check also publishes the full road report in the garage-parts workflow artifact. It never decodes images or uploads anything. The second scans the supplied models, labeled by input order. Keep private results outside the public repository. The report marks missing LFS objects and exits unsuccessfully for incomplete input. A part may match multiple categories. Count distinct node and primitive pairs when estimating cost. Empty markers and parent assemblies have no triangles of their own. Unnamed geometry and texture-only details need a visual check.

The headless tire pilot works on neutral inspection clones and reuses the four donor primitives. Its outer-envelope check is independent of the original handling data. The measured source tire is about 250 mm wide and 623 mm in diameter. The BRZ tire meshes measure about 267–268 mm wide and 655 mm in diameter in the neutral pose. The provisional radial overlap at the host rim is about 17 mm, compared with about 12 mm on the original. This is a visual fit candidate only. Do not infer wheel clearance or grip from a box fit.

## Rendering budget

- Keep the parts index offline. Extract reusable components ahead of time. Selecting a tire should never download the donor car.
- Reuse geometry and textures. Keep independent transforms for each needle, rolling tire and hinged assembly. Pack static parts with a common finish together.
- Count visible mesh groups and triangles before and after each swap. Record actual renderer calls, transparent layers, texture memory and frame times separately on the same phone and camera.
- Keep cabin details in close inspection and the occupied cockpit. Hide trunk-only props when the lid is closed unless they remain visible through glass. Use the exterior silhouette at distance.
- Avoid a second windshield layer for tint. Use one shared material definition with isolated per-car settings. A common shader can reduce program variants. It does not automatically batch vehicles or eliminate overdraw.

## BRZ tire test

The offline comparison uses the stock BRZ as its baseline. All four donor tires attach to the original wheel parents, and Restore removes only the temporary parts.

| Neutral BRZ | Visible mesh groups | Triangles | Change from stock |
| --- | ---: | ---: | ---: |
| Original tires | 259 | 204,815 | 0% |
| Full AE86 tires | 259 | 351,395 | +71.6% |
| Reduced AE86 tires | 259 | 219,521 | +7.2% |

The four tire geometry buffers measured 16,401,504 bytes before reduction and 501,652 bytes after. The largest change to a tire's outer box was 0.283 mm rounded up. These figures describe a headless neutral pose. They exclude texture memory, driver overhead and hidden GPU passes. Tread, UV quality and clearance under load still need visual and motion checks. See the [fit and reduction run](https://github.com/Avensky/Avensky/actions/runs/49948990949).

## Cargo prototype

The original blue cylinder in `garage-fittings.mjs` uses one opaque vertex-colored mesh with two straps and a valve. It costs 768 triangles and has no image texture. The fit check expects a measured clear space and the floor height in car coordinates. Its test box is a fixture. The BRZ test separately checks the actual closed model. At both straps the chassis is about 330 mm high and the lid about 910 mm. A 466 mm tray spans the bay at a height of 460 mm. Each foot samples the chassis at all four corners. The bottle and tray together use one opaque mesh and 804 triangles. The inspection rejects an occupied bay and removes the assembly without changing the original. This neutral pose excludes the lid sweep and loaded suspension. Check visibility, the hinge path and other stored items before connecting the prop to the workshop.

## Panel paint and shared art

In the full road vehicle workshop, open Appearance → Body paint. The hood and rear panel (trunk, hatch, tailgate or rear deck) each have a Match body option, a separate color and an optional design. Solid clears the art. Camaro 50 reuses the measured factory motif. Twin rally, Center and Stinger also have independent stripe colors. Velvet Bite, Lone Wolf and Charro de Plata reuse the transparent artwork in the side print catalog. Apply saves both panels with the current car. Discard leaves the saved look intact.

These choices use the existing full model in the studio, parked garage, portrait bake and driving rig. Lightweight traffic and fleet proxies retain body paint only. The Camaro fender labels are two small overlays covering opaque body paint. Only the four triangles of those labels are hidden. The grille, rear letters, center emblem, vents, lamps and shared atlas remain available. AE86 paint follows two measured vertex islands and leaves the black lower stripe and headlight mechanism alone.

In headless Chromium with software WebGL, switching between solid and stripes at the same front three-quarter view held the Camaro at 120 renderer calls and 48,681 triangles, the BRZ at 282 and 206,514 and the AE86 at 47 and 714,289. Prints load on selection. Repeated use of a design shares the same texture until the last user releases it. These comparisons cover the full model under inspection lighting and exclude other traffic, the moving driver and physical-phone frame times.

## Steering and exhaust

The stock AE86 steering wheel has a white placeholder texture. The identified geometry uses separate leather, metal spoke and boot colors. The tailpipe effect follows the measured lip near (0.440, 0.247, −2.023) m. The hollow opening and metallic lip are part of a 4,300-triangle exhaust island in the same primitive as the wipers. The inventory recognizes it by file digest before applying its index ranges.

The offline BRZ wheel test keeps the AE86 column boot, scales the three donor pieces by 1.1424 to the 344 mm rim, rotates around the measured pivot and restores the original. The separated inspection model went from 37 mesh groups and 706,225 triangles to 41 groups and 701,376 triangles. The BRZ has twin outlets, so its muffler assembly stays on the donor pending a compatible fit. Neither part is an equippable upgrade. Check animated hand contact and bumper clearance before offering them.

Run the mesh checks from the frontend with the three catalog models installed.

```sh
REQUIRE_GARAGE_GLB=1 node --test --test-concurrency=1 tests/garage-panel-paint.test.mjs tests/camaro-fenders.test.mjs tests/garage-parts.test.mjs tests/ae86-surfaces.test.mjs
node --test tests/garage-loadout.test.mjs tests/garage-style-ui.test.mjs
```

## Intercoolers

The 15 road models yielded one named intercooler reference. BRZ node 122, `ENGINE_INTERCOOLER`, is an empty marker. The other 14 exports had no named core. The audit found no interchangeable core in this set. The existing Engine shop cooling stages stay unchanged.

The parts scan recognizes intercooler and charge air cooler names, including front, top and side mounts (FMIC, TMIC and SMIC). The swap audit records brackets and pipes separately from the core. It skips radiators, oil coolers, decals and material-only matches as donors. A candidate needs a single rigid core, the same known layout, dimensions within the stock core envelope and measured host bracket and pipe geometry. Check the intake and pipe routing, grille visibility and clearance to the bumper, radiator, fan and moving hood before offering any swap. Restore the stock parts and check the rendering cost.

## Automated road coverage

Run these from the frontend after installing dependencies and fetching the full road models.

```sh
node scripts/garage-panel-audit.mjs > garage-panels.json
node scripts/garage-swap-audit.mjs > garage-swap-audit.json
REQUIRE_GARAGE_GLB=1 node --test --test-concurrency=1 tests/garage-panel*.test.mjs tests/garage-swap-audit.test.mjs tests/garage-cargo.test.mjs
```

The Garage parts check rebuilds both reports with the inventory on relevant pull requests. Each of the 15 road assets needs a matching SHA-256, two nonempty panels and a measured binding. A changed source or a new car fails coverage until inspected. Keep each range ordered and triangle-complete. Protect these mesh names from batching and register the remaining index count if a door splits off. Verify a light and dark coat, accent and illustration on the real model. Inspect hinges, glass, lights and wing clearance. The two Supra hatches have narrow strips immediately behind the glass. A high view avoids the wings. Lightweight proxies, tracked vehicles, trial-only craft and illustrated cards have separate geometry.

Both scripts accept additional local self-contained GLBs as positional arguments. Keep their reports and files private. The panel scan reports candidate primitives. The swap scan measures local donors against stock hosts. Named objects and compatible dimensions are leads only. Fit each item against real attachment points, check articulation, suspension, steering, entry, restoration and rendering cost before enabling an option. Separate motorcycle paint from wraps, including on profile adoption.

In Appearance → Trunk accessories on the BRZ, choose the blue bottle to preview it with the trunk open. Apply saves that car's cosmetic tray. Empty restores the original. The server checks the hero's actual car. There is no power or nitrous effect. The measured tray adds one visible mesh and 804 triangles with the lid open and no visible triangles when shut. The test checks the stock floor at eight points and sweeps the trunk through 145 samples with a 10 mm margin. These are geometry checks. Physical phone frame times remain unmeasured.
