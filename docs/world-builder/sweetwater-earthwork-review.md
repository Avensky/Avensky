# Sweetwater · full-width earthwork ownership review (held, 2026-12-19)

**Not installed, not a visual match, not acceptance.** Target:
`binational_practice`, the existing San Diego–Baja world with Barrio Logan.
[PR #661](https://github.com/Avensky/Avensky/pull/661) remains a draft.
The reviewed input is `605d3356ede398a9a222bc2f0c9a7ee4aa0559d2`;
main `7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd` has the same map ID
but 55 blocking source/catalog differences from the candidate (see
[previous main comparison](sweetwater-main-baseline-2026-12-19.json)).
The held 3,461-object payload and #638
`9559a36d79563e4d7dfd33b12ee5a98a2fd0ecac` remain separate from main.
The replacement roads, earthwork cell trial, and new banks are independent
source studies only. No map, saved player state or staging asset is changed.

## Exact full-width contact, including between the three tracks

The previous [vertical review](sweetwater-vertical-support-review.md)
traced centre and shoulders through the actual collision triangles, using
the highest eligible solid ground. A narrow ridge can still lie between
those three chords. The new `sweetwaterEarthworkReview.mjs` clips the exact
triangle footprints, interpolates the serialized road/ground height
difference at polygon vertices and clips again at the 20 mm bleed and
provisional 0.75 m top-to-ground soffit thresholds. Station-affine
partitioning of each road face respects bridge/dry ownership boundaries
inside a packed segment. It reports each road/ground triangle, legacy cell,
span and full-width area instead of raster sampling or nearest-road hits.

These are **projected face-pair areas**, not a geometric union: stacked
legacy terrain layers can double-count areas. The 0.75 m screen does not
certify the actual future girder soffit/clearance, full structural load
path, retaining-wall bearing, foundations or LOD seams. Ground proximity
is not support. The source study is intentionally separate from native
gameplay and the final visual/reference gate.

## Isolated conservative cell partition

Split only named `south-bay-grade-*` legacy grids with open-bridge
obstruction. Protect the entire original grid cell from removal if any
positive-area intersection exists with a nonbridge/dry/unclassified
candidate road, retained/regional roadway, the old uncertain catalog
footprints, either bike trail or rail deck/bed footprint. Do not remove
regional land or other classes of owner. The three held catalog row-count
mismatches remain recorded and their existing road footprints are protected.
The trial does not grant blanket deletion of an old road-derived owner.

A partition preserves the exact original frame, points, triangle diagonal,
surface and every remaining cell; compact only adjacent identical strips.
The trial can be reconstituted from the original layout SHA-256 and the
named cell indices, and its isolated serialized replacement fragments are
retained by CI. It is not a completed mounding or grading operation:
dropping a whole cell may remove nonconflicting soil, leave an abrupt edge,
or reveal older terrain. Non-road structure, foundation, parcel, vegetation,
water and streaming ownership still require review. We have not fitted
the necessary boundary transitions or instantiated piers. Do not install
the trial as-is.

| Held candidate against legacy terrain | Before | Whole-cell trial |
|---|---:|---:|
| Full-width probable bridge obstruction, projected pair m² | 5,163.915 | 3,905.282 |
| Full-width terrain bleed, projected pair m² | 12,943.180 | 12,389.989 |
| Nonbridge proximity, projected pair m² | 1,197.019 | 1,197.019 |
| Centre/both-edge longitudinal bridge obstruction | 531.991 m | 412.555 m |
| Centre/both-edge longitudinal terrain bleed | 997.946 m | 950.258 m |
| Conservative three-track ground contact | 0 m | 0 m |
| Legacy solid terrain triangles | 12,544 | 12,512 |
| Legacy solid terrain objects | 1,108 | 1,114 |

This removes 16 whole cells on 6 old earthwork owners (3,363.268 m²
projected cell area), cutting the provisional bridge-obstruction area
24.37% and measured obstructed length 22.45%. 53 of 69 offending legacy
cells are not removable under this conservative rule. Mixed cells at
the west bank, E Street hill, ramp braids and eastern dry landing must be
regraded/partitioned precisely rather than cutting across their protected
footprints. The remaining obstruction and maximum terrain-above-deck
11.206 m are hard failures. The trial saves only 32 triangles and is not
a solution to the regional shape limit.

Separately, exact triangles from the new fitted river banks, channel bed
and bike benches (eight proposed terrain owners) intersect the 60 road
pieces over 12,382.326 m² pair area, with no bleed or nominal soffit
obstruction and minimum deck-to-ground separation 4.095 m. This supports
the low-bank/long-span source geometry, but proves neither physical
bike/rail clearance after synchronized regional terrain ownership nor
foundation contact. Old ground remains present in the actual saved map.

## NB → EB, fixed two-column surface feasibility

Recheck the old main and #638 NB → EB pavement against their own saved
terrain. Full-width proximity screen: main 0 m², #638 1,556.492 m²;
minimum deck-ground gap 5.744 m and 0.0477 m respectively where the
meshes overlap. Neither is structural acceptance. The prior report
measured the main old break and #638 piece 0–56 at zero-based row 22:
approximately 8.01 pp abrupt sag; their separately fitted 40 m local
vertical trial is not installed. The previous report's length-based
I-5/I-805 scoped proximity shares remain 0% main, 9.45% #638; the
I-5 subset was 19.2% on #638, versus the owner's 80% interstate goal.
These are not world-wide structurally supported shares.

The actual held replacement `swr-i5-north-east-feeder` still has
a physical centre face-grade rate of 0.72258 pp/m despite the prior
quintic row-profile improvement. A fixed-ribbon LP study using the
existing 39 packed rows, both shoulder XZ positions, actual terrain
diagonal and first/last two levels cross-checks the observed grades,
steps and rates against the vertical receipt. With grade ≤8%, step
≤1 pp and every interior height free, the optimum worst face rate is
**0.46582 pp/m**, above the provisional 0.3 pp/m screen. With at most
10 mm vertical correction, the optimum is 0.59359 pp/m. This rules out
merely adjusting elevations at those particular fixed packed rows;
it does not rule out alternate packing, continuous shoulder/centre
tessellation or a new constrained fit. The prior short rail bridge,
dry-end mounds, widths, and long-span open reservations are unchanged.
No vertical threshold was relaxed. The next geometric iteration must
change physical packing and prove the same contact geometry is consumed
by rendering, navigation and native collision.

### Independent bank-aware alternative (NOT the held replacement)

A second, separate feasibility study permits at most 2% crossfall,
1 cm centre-height correction, 0.2 pp/m crossfall change and 0.1 pp
change in the original end chord grades; exact endpoint edges and XZ
remain pinned. It demonstrates a way past the level-row bottleneck
without increasing mesh triangles. On a separately serialized physical
two-column traffic ribbon (39 rows, 76 triangles), exact actual
left/centre/right face grade rates are all 0.22361 pp/m (below 0.3),
max face grade 6.0452%, max face step 0.995 pp. Max physical XZ,
width and endpoint height change all zero. Both actual adjacent joint
contact screens pass; max step at joint 0.1391 pp. Realized crossfall
≤2%, crossfall rate 0.11937 pp/m. These are three-track physical
source results, not runtime or wheel-track acceptance. The trial does
not change the candidate's level-row mesh. The existing common source
contracts, raw/packed crossing and guide/shoulder code assume level
cross sections; introducing bank in just one serialized mesh would
desynchronize them. The next implementation must reconcile those
consumers, validate all wheel tracks and crossings/clearance, and
generate the same geometry for rendering, collision and navigation.
The rest of the interchange and terrain/support failures remain.

## Reproduce

The detailed machine receipt (including all conflicting face pairs),
partitioned meshes and prior longitudinal/replay obligation evidence
are uploaded by the existing held-source workflow, never deployed.
Pinned compact [evidence JSON](sweetwater-earthwork-evidence-2026-12-19.json)
records exact payload hashes, owners, cells, protected footprints,
main/#638 separately and the fixed-ribbon study. With the pinned saved
payloads extracted externally, run:

```sh
node scripts/audit-sweetwater-earthwork.mjs \
  --held-revision "$(git rev-parse HEAD)" \
  --main-layout MAIN_LAYOUT --main-catalog MAIN_CATALOG --main-revision MAIN_SHA \
  --shared-layout SHARED_LAYOUT --shared-catalog SHARED_CATALOG --shared-revision SHARED_SHA \
  --out sweetwater-held-earthwork.json --partition sweetwater-held-earthwork-partition.json
node --test frontend/tests/binational-sweetwater-earthwork.test.mjs
# Optional independent optimization study (NumPy + SciPy):
python scripts/audit-sweetwater-fixed-ribbon-grade.py sweetwater-held-vertical-support.json --out fixed-ribbon-grade.json
node scripts/audit-sweetwater-crossfall-trial.mjs fixed-ribbon-grade.json crossfall-physical.json
```

## Local checks and prior CI, outstanding release gates

Node 24.24.0: all 116 tests in `frontend/tests/binational-sweetwater-*.test.mjs`
passed, including the five new exact clipping/partition regressions.
The pinned main/#638/candidate earthwork audit and optional HiGHS
fixed-ribbon feasibility study completed successfully. The tests assert
source behavior and preservation, not acceptance.


On `605d3356`, Actions [run 50566288495](https://github.com/Avensky/Avensky/actions/runs/50566288495)
passed the held geometry (97/97), ownership (5/5), guide compiler (6/6),
vertical support (5/5) and installed signage (7/7) suites. The
[held artifact](https://github.com/Avensky/Avensky/actions/runs/50566288495/artifacts/17341635851)
was finalized (10,624,701 bytes). Placement CI failed the existing full
world build at 31,997/30,720 shapes, separate from the candidate's
32,790/30,720 road-only study. Native server CI passed, including old
saved-world Sweetwater route slices and BRZ tests; the
[native artifact](https://github.com/Avensky/Avensky/actions/runs/50566288495/artifacts/17342241179)
does not drive the replacement. The distinct cloud asset streaming
job failed staging frontend build preparing the unrelated radio track
`maou-46-yoake-no-highway-7052b2ecb46d.mp3`. No unrelated fix was applied.

The candidate still has unresolved physical gradients, terrain/structure
ownership, full-world budget, and unplaced graph-derived signs. The
prior 504 native replay obligations cover 614 edges, 1,203 directed
transitions and 147 boundary movements, all unexecuted for the candidate.
Neither this source study nor the old-world native results may be called
a successful world render. Require the exact same installed revision with
terrain and shoreline on, overhead, driver-height and below/side camera
views versus the supplied satellites, longitudinal profiles and native
replay, plus world-wide sign/gore consistency and applicable global
ground support measurement. **Keep draft and staging held.**
