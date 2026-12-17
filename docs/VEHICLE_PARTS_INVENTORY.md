# Vehicle parts inventory

The workshop can reuse separate meshes or build a small prop for a specific mount. A texture atlas can show a useful shape without containing a movable object. Keep model IDs, source node and primitive indices, and the asset revision together when fitting a donor.

## First inspection

| Part | Model and evidence | Next fit |
| --- | --- | --- |
| Nitrous bottle | The staging upgrade controls nitrous. The private Sierra has two empty nitro markers and an empty envelope. No bottle mesh was verified. | Use a reusable cylinder with end caps, two straps and a valve. Measure the trunk floor and the lid sweep before showing the prop. |
| Racing gauges | The two modified JZA80 Supra interiors show four auxiliary dial faces in their textures. The Civic has two separate housings, faces, glass and oil needles. The BRZ has a working three-pod console in `racingGauges.ts`. | Reuse the existing moving gauge mechanism with vehicle-specific mounts and calibrated readings. Confirm dash, steering wheel and driver sightline clearance. |
| Tires | Each AE86 hub has a separate tire. The BRZ keeps the tire separate from the rim. | Preview four tires on the stock BRZ rims. Check both beads, brake clearance, steering and suspension travel before gameplay. |
| Seats | BRZ has named front seat mounts. Both nodes are empty and coincide at the same origin. Camaro groups its seats. Civic has an independently assigned upholstery mesh. | Separate full shells from covers and belts. Keep occupant hip, wheel, pedal, camera and belt anchors with the host. |
| Roll cage | The BRZ node named `rollcage_a1` is also an empty marker. | Check roof and A-pillar alignment, seat travel, headroom and the animated door opening before transfer. |
| Snorkel | The Wrangler Sport S has a four-mesh intake assembly. | Fit an alternate mounting bracket for a lifted coupe. Keep the intake outside the windshield, wiper and hood sweeps. Off-road appearance alone does not change water physics. |
| Glass | The shared window tones provide clear, smoke and tinted profiles. Some cars export a second tint surface. | Reuse the profile and any common scratch or rain maps. Keep each windshield's curvature, UVs, seals and defroster details. |

The private entries are inspection notes. No purchased asset is included, and an identified donor is not an installed upgrade.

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

The original blue cylinder in `garage-fittings.mjs` uses one opaque vertex-colored mesh with two straps and a valve. It costs 768 triangles and has no image texture. The fit check expects a measured clear space and the floor height in car coordinates. Its test box is a fixture. Measure a real trunk, including the lid motion and stored cargo, before assigning an attachment. Keep the prop on the chassis when the trunk lid lifts.
