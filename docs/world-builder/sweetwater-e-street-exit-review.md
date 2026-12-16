# Sweetwater — SR-54 southbound connector and shared E Street exit

**Inactive design review**, extends #661 (smooth-sweep and terrain support). Limited to the I-5/SR-54 interchange and adjacent E Street connections. The owner described gradual descent to I-5 S, the SR-54 to E Street branch merging with the I-5 S to E Street exit, and the green bike corridor. A subsequent screenshot upload was unavailable; this review uses the owner's written requirements and previously inventoried source geometry, not that image.

## Corrected graph

SANDAG names the incoming SR-54 direction **WB** (travel toward I-5 / bay; colloquial "54E to 5S" in feedback). Identified these directed, maintained source chains from the complete local Roads_All inventory used in the support review:

- SR-54 WB common flyover: 209325 -> 209350 -> 131449 -> 220911 -> 220913 -> 220914. At source node 107758 level 1 it splits.
- I-5 S branch: 209315 -> 139500, then joins I-5 S at node 108593 level 1 (139499 -> 139459). The previous review stopped at the intermediate node 108084 level 1 rather than continuing to the actual receiving mainline.
- E Street branch from SR-54: 209314.
- Separate I-5 S to E Street exit: 209316 -> 139460 -> 139461. It splits from the mainline at 107560 level 1.
- Two feeds join at 108537 level 1. A single shared **roadway** 139470 reaches E Street at 109026 level 1. Two lanes in the review are a provisional game design, not source-surveyed lane count.
- Preserve distinct levels at 108084 (WB to I-5 S uses level 1 and the I-5 S to E Street connector uses level 2). Same projected position is not a navigation join or proof of actual elevation order/clearance.
- Verify E Street local connection (139494) feeds the previously reviewed 139482 / 139467 / shared NB sweep, without changing prior 54E curves.
- Mapped bikeway lines and both-bank reserve remain from support review; exact second-bank trail alignment / bridge clearances remain held. Do not build fill or piers over protected corridors.

## Fit

Eight review paths plus prior 54E fits; 35 unique directed source edge IDs including receiving street and WB anchor. Constrained C2 cubic B-splines hold source node positions exactly and match unit tangent at each verified junction including I-5 S receiving mainline. Game lane width 3.65 m and shoulders 1.2 / 2.5 m are provisional physical design values, not scaled GPS widths. All new fits stay within 1.25 game m bidirectional deviation screen. WB common core is 124.27 m with minimum sampled radius 29.18 m. The new WB to I-5 S continuation is 87.85 m (192.13 m minimum sampled radius); total 212.12 game m. SR-54 to E Street feeder: 69.27 m, 51.38 m radius; I-5 S to E Street feeder: 93.43 m, 92.88 m radius; shared E Street approach: 58.19 m, 25.73 m radius. WB common and shared E Street approach remain below the previous provisional 30 m review threshold; this is a design gate, not a public-road safety standard.

The two E Street centerlines are only 1.82 m apart in the conservative screen excluding the last 15 game m of each feeder; independent 7.35 m full shoulder sections would overlap. A coordinated lane offset / shoulder taper with no double pavement and a drivable shared receiver is still required. Plan lines are not lane-edge paths. Preserve grade separation at the nearby source crossing and avoid inferring physical clearance from relative levels.

## Vertical profile

A quintic polynomial evaluates elevation, first derivative (grade), and second derivative (curvature), with both endpoints prescribed. Private preview uses **dimensionless relative design height** only: high SR-54 -> continuously descending shared ramp -> fork -> easing toward I-5 S; two E Street feeders meet at common height/slope/curvature before the shared road. The demo is not a survey and does not determine crossing order or safe clearance. Actual profile anchors must be independent of bare-earth DEM and source relative levels. Once verified, use real physical game-metre deck heights, match grade and crossfall at joins, check monotonic descent, comfort, underside clearance, berm toe and bridge supports. No mesh, lane navigation, or collision is installed by this script.

## Run and checks

Private inputs and dependency setup as in sweetwater-support-review.md; use the complete prior local Roads_All inventory / matching ID set. Output outside Git.
```sh
python scripts/gis/review_sweetwater_exits.py --sources "$PRIVATE/sources" --output "$PRIVATE/sweetwater-exits"
python -m unittest discover -s scripts/gis -p 'test_review_sweetwater_exits.py' -v
```
Four local tests: positional/level joins, quintic boundary conditions, invalid domain rejection, continuous and monotonic demonstration profiles with matched endpoint grades/curvatures. Eleven earlier focused tests remain part of review. Source-only; no raw GIS coordinates, derived geometry, imagery, terrain, or native runtime changes in repository. Held until resolved lane widths/tapers, radius gates, independently verified deck heights and crossings, terrain support, bike clearance, native navigation, collision and wheel replay. No merge or staging deployment.
