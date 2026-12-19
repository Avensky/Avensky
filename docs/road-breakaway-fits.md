# Road cars after the collision pilot

Both Supras now join the [five-car driving tests](GARAGE_FLEET.md#road-collision-milestone). The Skyline, Charger, Mini and Timecar remain offline candidates. The table records the original surface audit so it can be reproduced independently of the complete assemblies.

Run from `frontend` with Node 24 and the catalog GLBs hydrated through Git LFS.

```sh
node scripts/audit-road-breakaways.mjs
REQUIRE_GARAGE_GLB=1 node --test tests/{road-breakaway-audit,supra1998-road-parts,gr-supra-road-parts}.test.mjs
```

The second command also checks all nine hood and door fits on the three pilot GLBs after static batching. It compares the AE86 right door and mirror together with the original garage door face by face, rounded to 0.1 mm. It verifies geometry and restoration only. Driving, live cockpit interaction and device performance need separate tests.

## Source review

At source revision `9db7cdfe`, 2 of the 24 regions have dedicated cover meshes, 17 have candidate islands in shared meshes and 5 remain unresolved. Numbers below are **triangle counts** for a single selected surface per region. Each mirror still needs its mount and reflective face checked. A lead on a trim surface does not establish ownership of the whole assembly.

| Stock model | Left mirror | Right mirror | Front | Rear | Fit decision |
|---|---:|---:|---:|---:|---|
| 1998 Supra | 615 | 615 | 2,655 | 1,368 | Active in staging. Mirror caps split from door paint. The rear plate travels with the cover. The exhaust stays fixed. |
| GR Supra | 366 | 366 | 5,752 | 3,803 | Active. Both caps and the front share paint. The fitted rear assembly takes the plate and its bulbs and leaves the upper brake light in place. |
| Skyline R34 | 47 | 47 | Hold | Hold | The small side pieces need review. No reliable independent cover was established in the shared paint. |
| 1970 Charger | 1,020 | Hold | 2,702 | 1,996 | One mirror lead only. Verify the chrome pieces and leave the structural beams fixed. |
| Mini | 203 | 203 | Hold | 748 | Mirror caps share the roof material. Front trim reaches the wheel arch. Keep hatch paint separate from the rear cover. |
| Timecar | 48 | 45 | 236 | Hold | Check both asymmetric mirrors. Rear fascia overlaps the deck paint selection. |

The separate Nissan GT-R Patrol uses a private staging GLB. Its catalog dimensions and digest are available but the source geometry was unavailable here. Do not reuse the R34 fits for that vehicle.

## Complete removable assemblies

Triangle counts for the full models without custom plates follow. Door counts exclude the mirrors, which travel with their doors until separately lost. Each fit checks the source mesh names, vertex and index counts, and index order before making any cuts. If the export changes unexpectedly, it leaves the original visible.

| Model | Left mirror | Right mirror | Front cover | Rear cover | Left door | Right door | Hood |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1998 Supra | 834 | 789 | 3,707 | 1,590 | 1,428 | 1,415 | 1,172 |
| GR Supra | 1,887 | 1,887 | 12,162 | 11,510 | 9,267 | 8,864 | 9,613 |

## Interpreting the audit

The audit uses the existing garage panel SHA-256 checks and decoded full-detail scene. It groups triangles within one primitive using positions rounded to 0.1 mm so duplicated seams can be inspected together. Selection requires a unique mesh, expected triangle count, side and position. The output includes zero-based triangle ranges with exclusive ends. Keep the gaps between runs. A changed digest, ambiguous match or invalid source fails the command. A documented hold produces no triangle ranges.

The five sections cut across the neutral model at 4%, 18%, 50%, 82% and 96% of its length from tail to nose. Values are in millimetres. The width band spans 200–500 mm above the model's lowest point. It can include tires and miss wheel openings. The highest point can include a wing or antenna. Inspect adjacent cuts and align to wheel or chassis anchors before choosing a tapered solid. The raw samples are unsuitable as automatic collider dimensions.

Before enabling any model, verify the complete assembly visually, restore all materials and original indices after repair, check both door poses, and run grazing, front, rear and roof-contact tests. The 1998 Supra uses a distinct staging vehicle setup. Keep its measurements separate from the GR Supra.
