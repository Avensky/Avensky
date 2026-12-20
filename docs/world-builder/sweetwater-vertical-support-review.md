# Sweetwater NB → EB longitudinal and ground-support gate

December 19, 2026. Continued held #661 at
`7aaab57d4c81c46f8104ab304327d8acacca8421`. Target **existing San Diego–Baja
/ Barrio Logan, `binational_practice`**. Current main rechecked at
`7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd`; shared #638 draft at
`9559a36d79563e4d7dfd33b12ee5a98a2fd0ecac`. Both have the proper map ID,
but main's 2,468 saved objects are a different revision from #638/#661's
3,461-object payload. The prior [55 blocking interval/catalog differences](sweetwater-main-baseline-2026-12-19.json)
remain. Git blob bytes for current main were checked against the read-only
snapshots; latter two saved collider and catalog files are byte-identical.
No sync, rebase, activation, saved-world change or deployment. Only the
independent held replacement source and diagnostics changed.

[Longitudinal profiles (not game renders)](sweetwater-longitudinal-2026-12-19.svg)
· [Pinned quantitative evidence, including SHA-256 payload hashes](sweetwater-vertical-evidence-2026-12-19.json)

## Reproduced flat-to-8% sag, both baseline revisions

Deserialize actual two-column road mesh vertices using each object's
position, scale and yaw. Evaluate real centre, left and right chord
lengths and successive grades. Do not derive the physical grade solely
from the lane guide or assume that max slope measures a vertical curve.

| Saved authored collider mesh | Zero-based row | Centre station (m) | Incoming | Outgoing | Grade step |
|---|---:|---:|---:|---:|---:|
| Main `south-bay-ramp-i5-sr54-1-0-154` | 5 | 117.534 | −0.0082% | 8.0019% | 8.0101 pp |
| #638 `south-bay-ramp-i5-sr54-1-0-56` | **22** | 117.551 | −0.0109% | 8.0001% | 8.0110 pp |

#638 has a 1.0746 pp/m successive-centre-grade rate there, right
shoulder maximum 8.152% and left maximum grade step 7.907 pp.
Main also has a later almost 8 pp crest and additional abrupt changes.
The 0–56/56–86 joint in #638 has 0.014 mm maximum horizontal mismatch and
coincident levels. The following E Street combined receiver begins
0.300 m **backward** of the single-lane capped end, not a 0.300 m forward
hole. Exact pair-only triangles overlap continuously on the centre
(5.9 mm peak level disagreement); the exact left-edge chord has
0.1492 m uncovered by the two named ribbons. An apron or alternate actual
contact owner is not established by this pair test; do not call it cleared.

An independent 40 m cubic Hermite vertical-curve trial about each old
break pins both heights and outside grades, inserts ≤1 m longitudinal
sections along existing XZ chords, and leaves both original shoulder
boundaries in place. Maximum vertical displacement ~0.401 m; centre
analytic grade rate ~0.2003 pp/m. Serialized local window max grade step
≤0.199 pp across all three tracks, max grade rate ≤0.238 pp/m.
The old main still has downstream grade defects outside that window,
and the right edge of both trial pieces still exceeds 8%.
The trial is **not** a patch to either saved world and changes no
foundations, crossing or guides. It illustrates the gradual transition
rather than hiding the real original kink.

## Actual held replacement source improvement

The separate fitted NB → EB feeder `swr-i5-north-east-feeder` uses
different XZ and the higher E Street premerge, not an overlay of the old
ramp. The earlier source already removed the abrupt 8 pp sag, but the
packed inner shoulder's 0.3206 pp/m successive-row grade-rate exceeded
our explicitly provisional 0.3 pp/m screen. Blend 40% of an arc-length
quintic into the original port quintic, matching both endpoint heights
and grades, preserving XZ, normals, stations, 3.65 m travel lane,
shoulders, exact nodes and short rail bridge. Maximum change <0.3 m;
39 packed rows unchanged. This is now in the same held source used by
pavement and guide generation. It retains the upper E Street crossing
as open; raw and packed E Street/rail/trail clearance regression passes.

| Packed feeder | Previous | New |
|---|---:|---:|
| Centre max row grade | 5.957% | 5.956% |
| Left max row grade change | 0.905 pp | 0.623 pp |
| Left max row grade rate | 0.3206 pp/m | 0.2271 pp/m |
| Centre max row grade rate | 0.2955 pp/m | 0.2067 pp/m |
| Right max row grade rate | 0.2775 pp/m | 0.1947 pp/m |

All six measured lane-group/rail-span joints (I-5 weave → feeder,
both feeder → shared core merges, and the three core span steps)
have zero horizontal/vertical endpoint gap; maximum grade change
0.0569 pp; exact pair-contact screen passed. The
34.941 m short inner rail bridge remains bridge, not fill.

**Important distinction:** actual triangulated centre chord can switch
faces within a row segment. The feeder's 76 centre face intervals
reach 6.0092% grade and 0.9122 pp maximum face step, but the maximum
face-grade rate is **0.7226 pp/m**, still above the provisional screen
(even discarding intervals shorter than 50 mm). Both 38-interval
shoulder tracks pass the rate screen. The row-profile fix is therefore
not a full physical vertical-curve acceptance. More detailed mesh
packing/vertical-face work is needed; do not simply move the nav guide
or raise the screen. Across the whole held 60-piece composition 11
pieces still exceed 8% or 1 pp face-step on at least one track.
All tests keep activation false.

## Terrain and load-path gate, not wheel contact

The new review traces the actual deck centre and both exact edge
chords against their own triangles and independently traces the
**upper envelope of eligible solid land/earthwork faces**. Resolve
face-face crossings and grade thresholds analytically between knots.
Do not count roadway, rail track, bike path, water or the nearest lower
surface as foundation. Report bleed (>20 mm), missing faces, land/fill
contact (all three tracks within −20 to +250 mm of road top), or
elevated/partial unresolved. This is a conservative **ground proximity
screen**, not proof of physical support across the full width, slab
thickness, bearing, retaining wall or pier load path. Old land is the
already-cut heightfield; actual pre-cut terrain is unavailable so
at-grade vs cut cannot be guessed. Open/bridge reservations cannot earn
ground support even when old fill touches the new candidate deck.

| Saved South Bay catalog I-5/I-805 freeway only | Directional length | Three-track ground-contact length | Share |
|---|---:|---:|---:|
| Main, 46 pieces | 8,628.361 m | 0 m | 0.00% |
| #638, 50 pieces | 8,625.583 m | 815.197 m | 9.45% |
| #638 I-5 subset | 4,246.369 m | 815.197 m | 19.20% |
| #638 I-805 subset | 4,379.215 m | 0 m | 0.00% |

Compare these screen results to the owner's 80% interstate goal:
they do **not** establish the goal or the actual world-wide supported
share. They are limited to the named catalog mainline, exclude ramps
and other world highway inventory, and are not structural certification.
The old NB→EB ramp/receiver three-track screen is 0/455.719 m on main
and 118.749/310.057 m (38.30%) on #638. No support inference from
successful native wheel hits.

The 60 proposed pieces total 6,755.865 directional pavement metres
against **unchanged old held terrain**, not installed candidate terrain.
Legacy-only three-track fill contact (27.518 m) is entirely in spans
reserved open, so eligible support is 0. Of the full plan,
997.946 m has at least one terrain-bleed track;
13 open/bridge reservation pieces (531.991 m total) encounter old
terrain within the nominal 0.75 m bridge soffit envelope. The exact
obstructing legacy grade owner IDs are in the evidence; e.g.
the long lower flyover intersects `south-bay-grade-east-landing`
for 54.297 m. These are cut/rebuild obligations, not deletion
permission. The 0.75 m screen is nominal, not actual installed beams.

| Candidate declared intent | Directional length |
|---|---:|
| Bridge | 811.726 m |
| Bridge reservation | 1,126.760 m |
| Open reservation | 671.085 m |
| Embankment | 724.329 m |
| Embankment candidate | 746.161 m |
| Dry reservation | 439.897 m |
| Unclassified | 2,235.907 m |

All fill permissions are still false. The audit partitions by source
intent and observed ground proximity, but explicit at-grade/cut/fill/
bridge/tunnel decisions and actual geometry are still required for the
unclassified and reserved parts. Do not put fill under the long
flyovers or erase unrelated rail/trail/river owners. The two dry-end
mounds must taper into exact main terrain; build abutments and piers
only against the synchronized cut and structure plan.

The three saved NB→EB single-box piers have bottom about 78–80 mm below
minimum overlapping terrain footprint in both old snapshots. Their top
centres remain ~0.65 m below the road face: a wheel hit cannot establish
a load path through that gap. #638 pier 240 has two top-corner probes
outside the named ramp/receiver deck triangles. No proof of girder,
abutment, full foundation coverage, LOD seams, native collider load path
or clearance from other objects is provided. Report these as unresolved.

## Tests, CI and hold

Previous head placement job 156023643630 in
[run 50564923587](https://github.com/Avensky/Avensky/actions/runs/50564923587)
passed 96 source + 5 ownership + 6 guide tests, 7 installed sign tests and
regional contract step (99 pass, 1 skip). The
[held ownership artifact](https://github.com/Avensky/Avensky/actions/runs/50564923587/artifacts/17340817506)
was produced; the next regional export failed on **31,997 / 30,720** shapes.
No candidate runtime. Four sibling workflows passed; installed native
server job 156023643038 was still running when inspected.
Current local Node 24.24.0 held-source suite **113/113 passed** (123.786 s),
including 5 new support regressions and the separate actual feeder
row-grade check. Road-only candidate budget remains **32,790 / 30,720**
(60 road/76 surfaces, 6,398 candidate terrain triangles).
No budget increased and no unrelated assertion relaxed. Existing
signage planner regression remains 18 uncovered public forks; no new
or duplicate sign generator and no hidden-portal/GPS changes.
The installed sign pass is old-world evidence, not candidate coverage.

Reproduce with pinned main and #638 saved collider JSONs + catalogs:

```sh
node scripts/audit-sweetwater-vertical-support.mjs --full-intervals \
  --main-layout /path/to/main/colliders.json --main-catalog /path/to/main/catalog.json \
  --main-revision 7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd \
  --shared-layout /path/to/638/colliders.json --shared-catalog /path/to/638/catalog.json \
  --shared-revision 9559a36d79563e4d7dfd33b12ee5a98a2fd0ecac \
  --held-revision "$(git rev-parse HEAD)" --out sweetwater-held-vertical-support.json
node scripts/draw-sweetwater-vertical-profile.mjs sweetwater-held-vertical-support.json sweetwater-held-longitudinal.svg
node --test frontend/tests/binational-sweetwater-vertical-support.test.mjs
```

CI captures the full per-track interval, profile and longitudinal plot
alongside the existing guide and ownership receipts, before the still
mandatory regional export. The committed SVG is an analytical comparison,
not a runtime screenshot. **Missing same-revision actual gameplay views**
overhead, at driver height and below/side with shoreline and terrain on;
actual structural terrain/support/collider synchronization, complete
LOD and crossing clearance, canonical source reconciliation, signage,
native replay of every directed course/transition and full CI are
still gates. Do not release, merge or deploy.
