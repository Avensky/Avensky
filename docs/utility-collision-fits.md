# Utility and patrol collision candidates

These six models have individual lower and cabin hulls for offline review. Driving still uses the existing collision shapes. The audit uses the full-detail source revisions checked by the garage panel audit at `9db7cdfe`. No model bytes, rendering materials or server settings change.

From `frontend` with Node 24 and the full Git LFS models, run

```sh
node scripts/utility-collision-fits.mjs
REQUIRE_GARAGE_GLB=1 node --test tests/utility-collision-fits.test.mjs
```

The CLI reports the source digest, full visual size, two convex point sets and two candidate mirror sensor boxes. A missing, changed or undecodable calibrated asset fails the audit. The strict test command requires the six materialized GLBs. Without the environment variable, tests for materialized geometry skip Git LFS pointers. The Rapier JS tests exercise both shapes on one body with or without downloaded art.

## Measured fit

Coordinates use metres relative to `CHASSIS_ANCHOR`, Y up and positive Z forward. The lower hull has 16 points and the cabin has eight. Apply the vehicle's existing chassis offset once. The Sierra cabin ends before the bed. Each proposed mirror box encloses only the part of the mirror extending beyond the maximum body width.

| Vehicle | Visual width × height × length (m) | Mirror overhang −X / +X (mm) | Worst side gap (mm) | Worst upper gap (mm) |
| --- | --- | --- | ---: | ---: |
| CX-30 | 2.132 × 1.540 × 4.329 | 131 / 131 | −11 | −45 |
| Fortuner | 2.075 × 1.806 × 4.800 | 106 / 109 | +49 | +32 |
| Land Cruiser | 2.113 × 1.922 × 4.926 | 86 / 95 | +30 | −128 |
| Sierra | 2.469 × 2.225 × 5.868 | 200 / 200 | +54 | +32 |
| Enforcer | 2.242 × 1.251 × 4.484 | 121 / 121 | +131 | −85 |
| Interceptor | 2.099 × 1.174 × 4.455 | 29 / 29 | +40 | −247 |

Positive gaps mean the hull reaches into empty space. Negative gaps mean art protrudes. Each comparison intersects triangles at 15 interior stations spaced every sixteenth of the visual length. Side measurements sample both sides between 0.27 and 0.64 m above the model bottom, including tires. Upper measurements include visible trim. The script reports the longitudinal location of each largest sampled difference. Narrow accessories and extreme tips can fall between stations. These are sampled silhouette errors, not continuous surface distances.

## Review before activation

- Check CX-30 hood clearance, Fortuner rocker clearance and the Sierra cab sides against low walls. The Sierra antenna is excluded from the solid shape.
- Check Land Cruiser rails and roof glass. Its original vertical envelope leaves visible roof parts exposed.
- Check the Enforcer waist against posts. A single convex lower body bridges the recess between the arches. The Interceptor rear wing extends above the proposed hull. Check it as a separate breakaway part. Police light bars also need review.
- Preserve the cabin mirror, door ownership, lights and paint. All six exterior assemblies need triangle splits or attachment verification before removal. The mirror boxes are nonblocking sweep candidates. The Interceptor exposes only about 29 mm per side, so test narrow posts at speed.
- The city bus, van, garbage truck, three heavy trucks and medium truck need cab and cargo measurements. The semi needs a separate trailer check. The forklift, excavator and Tatra need motion sweeps for forks, boom, bucket and bed. Their eleven staging entries remain manual. Neither ground catalog registers a motorcycle. Two-wheel vehicles need rider and lean clearance before fitting.
- The tests do not establish in-game handling, visual sign-off, shared-client replication or device performance.
