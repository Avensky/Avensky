# A5 mountain corridor review

Offline authoring tools in `frontend/src/worldBuilder/generation/mountain/`.
Initial checkpoint against pipeline head `38420b5ee913751ba6e0c01e8728171cc805195a`.
Reviewed [#542 at 133584e](https://github.com/Avensky/Avensky/tree/133584e567d7faf349035363416a8d521013cbee/frontend/src/worldBuilder/roads)
and its [survey notes](https://github.com/Avensky/Avensky/blob/133584e567d7faf349035363416a8d521013cbee/docs/world-builder/san-diego-baja-highways-and-soledad.md).
No district geometry, GIS, link permissions or runtime changes.

## Handoff to the road reviewer

1. Supply ordered, closely spaced cross-sections in projected game metres.
   Keep raw survey records and transforms upstream. In the #542 frame, 0.28
   vertical divided by 0.125 horizontal multiplies source grade by 2.24.
   Never rescale an already projected path. An 8% source tangent would reach
   17.92% and exceed the 16% mountain screen.
2. A5.1 uses `terrainReader(objects)(x,z)` on the selected surface's collision
   grids. It returns the highest terrain triangle or an unsurveyed gap.
   Filter stacked surfaces beforehand. Only externally verified ground
   observations carry `kind: "measured"`, source and datum. Every candidate
   keeps its assumed `design: [x,y,z]` separate. Neither ground nor the
   approximate Soledad summit establishes a deck height.
3. A5.2 calls `contourPath(rows, .16, { read: contourReader(objects), maxStepM: 1 })` with one fixed candidate at each end.
   Alternatives should form a narrow corridor with legal transitions
   between successive rows. The integrated absolute correction
   is a sampled centerline area proxy. Pass the contour reader directly
   to check triangle coverage between samples. Plain callbacks only
   check sample points. Neither checks switchback radius or swept
   clearance. A blocked row
   needs evidence or a new alignment. The row controls remain in
   `samples`. Archive `observations` for the winning spans, including
   intermediate terrain and linearly interpolated design positions.
   A missing interior reading blocks that transition. The cost splits
   cut and fill at zero crossings. Without a reader only row points count.
   Recheck ground after easing because the design heights may change.
4. A5.3 passes design positions plus signed bank keys to `easeProfile`.
   Choose the half-length in metres and roll limit in degrees per metre.
   Only endpoints are fixed vertically. Split at mandatory pins and review
   the joining grades. Use the resulting `path` as a candidate #542
   RoadLink.path, keeping the parallel `banks` array for edge checks.
   Check `inDescentBand` for the fictional Soledad spur (5–10% net descent,
   maximum 6° bank). Run #542's pathProfile and reviewRoadDistrict with
   verified nodes, levels, widths, deck depths and vehicle dimensions.
   Pass each path from `wheelTracks(result, trackWidthM)` separately
   to pathProfile and crestIntrusion. Positive offsets face (-dz, dx).
   Use projected horizontal track width. A folded miter needs a smoother
   alignment. Treat a null intrusion result as insufficient path length.
   Track stations use their own arc lengths. These independent profiles
   cannot certify a rigid chassis on twisted pavement or rolled headroom.
5. A5.4 resamples both shoulders **after** easing. For each signed paved
   half-width, give `shoulderSection` outward ground readings from zero to
   the available tie-in width. A blend gives proposed heights and separate
   cut/fill areas. Pass a sixth argument
   `{ offsetM, ground }` beyond that width to match the outgoing ground
   slope. The extra reading stays outside the earthwork estimate. Omitting
   it assumes level ground. Missing evidence blocks the blend, and
   `revise-tie-in` calls for another boundary. Check dense samples against
   the real tie-in slope before using terrainPatch. A wall review
   reserves that width and estimates a vertical face after easing the bank
   to level. No structural sizing, placement or wall collision is implied.

## Evidence and next work

The Highland entry-lip regression is synthetic. No Highland collision
profile was present on this branch. A 0.14 m difference over 1 m needs
21% peak slope with level ends. Doubling the run brings it to 10.5%.
The Soledad fixture drops 8 m over 100 m and eases a 14% to 2% descent.
These examples establish no real road elevations.

Node 24 checks after `npm --prefix frontend ci --no-audit --no-fund`:

- `npm --prefix frontend run typecheck` passed.
- From frontend, `node --test tests/{mountain-tools,scenic-road,terrain-cuts}.test.mjs`
  passed 27/27. Adding `tests/road-physics.test.mjs` gave 30/31. The catalog
  reproduction test requires Git LFS road GLBs. Only pointer files were available.
- Independently loaded #542's roadClearance.ts and regionalRoadNetwork.ts
  from the read-only revision above. For the symmetric ±16% crest in
  mountain-tools.test.mjs, call crestIntrusion on the three raw points
  then on easeProfile(keys,10,0.1).path. Static results in metres follow.

| Synthetic probe | Wheelbase | Clearance | Sharp intrusion | Eased intrusion |
| --- | ---: | ---: | ---: | ---: |
| Low car | 2.6 | 0.10 | 0.208 | 0.014 |
| Truck | 6 | 0.30 | 0.480 | 0.07225 |

## December 10 follow-up against `98503410f4e6e064ee8b390d1ca2c27b3280ccbe`

Node 24 passed `npm --prefix frontend run typecheck` and, from frontend,
`node --test tests/{mountain-tools,scenic-road,terrain-cuts}.test.mjs`
(33/33). The synthetic ridge changes the selected route when its midpoint
is sampled. On a 2 m Highland-style shoulder with 0.20 m rise, matching
a 10% outgoing slope reduces the peak from 15% to 13.33%. At a 14% limit
that changes wall review to a blend. The mirrored downhill case also passes.

Checked the [#542 interface at 5d8afce](https://github.com/Avensky/Avensky/tree/5d8afcef36b923907d42ac427dad7afa78661af6/frontend/src/worldBuilder/roads)
read-only. For each track call `crestIntrusion(track.path, wheelbaseM)`
and `pathProfile(track.path)` using the vehicle dimensions above. The
stress case changes bank from −6° to +6° and back over one wheelbase
on a flat centerline. Its intentionally fast roll is a diagnostic only.

| Synthetic vehicle | Horizontal track | Stress intrusion − / + | 8% Soledad example peak grade − / + |
| --- | ---: | ---: | ---: |
| Low car | 1.6 m | 0 / 0.1682 m | 14.14% / 13.86% |
| Truck | 2.0 m | 0 / 0.2102 m | 14.17% / 13.83% |

Only the low car exceeds its assumed clearance on the positive stress
track. Both tracks of both vehicles show zero static intrusion on the
eased 8% example. No browser, driving, multiplayer or device validation.

Next, resample the eased path and both shoulder strips together and flag
terrain crossing the proposed pavement between sections. Real Highland
collision sections and datum-checked Soledad surveys remain outstanding.

## A5 strip survey · parent `d10239ab646afc3cff8f7bcb1e446ea447ab57c1`

Use `surveyStrip(easeProfile(keys,10,.1), controls)` before cutting.
Supply `read`, positive `halfWidthM`, `shoulderM`, `maxStepM` and
`maxSlope`. Measured inputs require an explicit matching design `datum`
after upstream conversion. The reader receives projected X/Z. Each row
keeps station, center, signed bank, pavement samples and both outward
shoulder decisions. The extra reading beyond each shoulder provides the
tie-in slope. Outer miters govern spacing. Split large reviews with
overlap before the 100,000 reading cap.

For [#542 at 05222ae](https://github.com/Avensky/Avensky/tree/05222ae14b95d5d80ccdea5dfe0f7fbed3f9e885/frontend/src/worldBuilder/roads),
inspect `missing` first. A nonzero count blocks a complete survey.
Inspect each row's `cuts` for sampled ground more than 0.00001 m above
design and each shoulder's `decision` for wall, bank or tie-in review.
Only the supplied terrain layer is sampled. This study provides no
measured deck height and grants no route permission.

At 1 m spacing a synthetic Highland-style 0.14 m ridge at station 5 m,
offset +2 m, appears once despite a clear centerline and endpoints. The
Soledad example's 50 m eased center stays at 1.30 m. At 0.2 m spacing
the 1.6 m low-car and 2 m truck track pairs match the banked design at
that station. A high-elevation fixture guards both signs of the 6° limit.
Real Highland sections and datum-checked Soledad records remain missing.

From frontend on Node 24.22.3, all 40 tests passed without skips.
The isolated module passed a focused TypeScript diagnostic with JSON
resolution disabled. No browser, server replay or device results.

```sh
for suite in mountain-tools mountain-strip terrain-cuts scenic-road; do
  node --max-old-space-size=130 --max-semi-space-size=1 --test --test-isolation=none tests/$suite.test.mjs || exit 1
done
```

Next, intersect terrain and pavement triangles to catch narrow ridges
between these samples. Keep holes unknown and shoulder decisions separate.

## A5.1 and A5.4 collision faces · parent `1ac93a2e0ea2677e93cc170b17432bfba30dbcd3`

For #542, use `reviewPavement(proposedPatch, selectedGround)` on one
solid terrain-grid pavement and its intended ground layer. This compares
the triangles produced by the shared collision diagonal, independently
of survey spacing. Supply the physical pavement only. Exclude navigation
ribbons, unrelated levels and the proposed patch itself. No layout is
modified. Split long routes into patches and preserve common end rows.

- Inspect `unknownM2` before accepting coverage. This sums uncovered
  horizontal area per pavement triangle. Overlapping ground patches
  cannot contribute twice. The pavement must have no overlapping folds.
- Inspect `cuts` for the worst excess on each affected triangle, its
  design point, terrain object ID and terrain height. Cut depths above
  0.00001 m are flagged. Areas at or below 1e-9 m² are treated as zero.
  A missing peak is unknown. These results describe the selected collision
  grids only and never create measured elevations.
- The 1 m strip missed a synthetic 0.12 m peak at station 4.5 m and
  offset 1.5 m. The triangle comparison located it. Opposite diagonals
  with matching corners differed by 0.20 m at their intersection. A
  duplicate partial cover left a 12 m² gap correctly unresolved.

The four commands above passed 44/44 tests with no skips. Focused
TypeScript diagnostics passed with JSON resolution disabled. No live
survey, vehicle simulation or device result. Next, generate a bounded
offline sculpt proposal from the accepted shoulder sections, compare
its resulting faces back to the design, and reject unsurveyed or
wall-review sections before any export. Keep the original ground intact.

## A5.1 sculpt preview · parent `824dc60c0eb9804fcba97b698bb1d7a802eaf9bb`

For #542, call `sculptPreview(profile, ground, controls)` with the eased
path and banks, selected collision grids, and the same four numeric strip
controls. This generates a disposable terrain grid only when both
shoulders blend and the entire footprint has ground coverage. It checks
the proposed diagonal against a separate two-column pavement in both
directions for protrusions and depressions. The comparison ribbon is
internal. No installed object, saved project or source grid is edited.

Only `preview` contains a candidate. Investigate `unsurveyed`,
`coverage-gap`, `revise` or `surface-review` before proceeding. Oversized
or folded grids throw. Keep preview IDs local and split large studies
at shared rows. A preview is not a road installation or a wall design.

All 47 local tests passed with the Node commands above. The synthetic
0.12 m ridge produced no residual cut. A 0.20 m gap across the 10 m
footprint blocked the preview with 2 m² unknown. Both signs of 4° bank
matched the endpoints of an 8% descent. Focused module diagnostics passed
with the same JSON limitation. No surveyed or live driving results.

Next, compare adjacent preview end rows after terrain-grid normalization
and check coverage along their outside tie-ins. Preserve the shared miter
when splitting a bend. Real Highland and Soledad inputs are still pending.

## A5.1 and A5.4 tiled shoulders · parent `a5ec337c2f30f735fdaa541e0c0c369fa9db6166`

For [#542 at 7858416](https://github.com/Avensky/Avensky/tree/785841671652321d70a063963efba14c90ecb220/frontend/src/worldBuilder/roads),
pass the full projected profile to `sculptTiles(profile, ground, controls, maxRows?)`.
Keep pavement half-width separate from shoulder width. The survey runs
once to preserve corner miters, then shares one row between successive
4096-point grids. Only `tiles` returns proposals. Inspect `seam-review`
for a normalized 3D mismatch over 0.00001 m. Shorten the tiles and retry.
The pavement comparison now rounds horizontal positions in the shoulder
frame so separate bounding boxes cannot introduce false coverage gaps.

Both preview APIs clip the outside edges against collision triangles.
`tie-in-review` reports the local row, side, uncovered length and worst
signed ground excess. Add the failed tile's `start` to get the strip row.
Conflicting overlapping layers also require review. The numerical thresholds
are offline comparison tolerances, independent of vehicle clearance.

Synthetic evidence includes a 700 m study split in two, a 0.20 m gap
under duplicate coverage and ±0.12 m steps between samples. On the 8%
descent, a twisted terrain quad left an 11.65 mm step on both outer
edges at opposite ends despite matching endpoints. Explicit ground rows
at both tie-ins cleared the ±4° examples.

All 51 tests in the four suites above passed serially with Node 24,
including low-car and truck screens. Memory limits required cached Node
type stripping and garbage collection between tests. Both edited modules
passed focused ES2022 diagnostics without JSON, DOM or ambient packages.
No server replay, browser, device or real survey verification.

Next, measure separate cut and fill volumes over non-overlapping terrain
faces, withholding totals for missing or ambiguous coverage. Highland
collision sections and datum-checked Soledad observations remain pending.

## A5.4 earthwork · parent `bc0bd18e165dd71439260ad2f0fa40238e4b87ee`

For #542, read `earthwork.cutM3` and `earthwork.fillM3` on each preview
for the entire sculpt, including shoulders. Use `before.earthwork` for
pavement alone. These are projected game volumes between collision faces.
The calculation splits each overlap at zero depth. Missing or multiply
covered ground returns `earthwork: null`. Inspect `reviewPavement` spans
for `unknownM2` and `ambiguous`. Exclude stacked layers and independently
check for a road doubling back over its own footprint before summing tiles.

A synthetic inclined plane crossing the design gave 3.75 m³ cut and
33.75 m³ fill. A 10 m straight with shoulders gave 8 m³ cut both whole
and tiled. All 54 tests passed with the same serial Node 24 setup above,
plus both focused TypeScript checks. No surveyed elevations or driving
results. Next, check nonadjacent sculpt faces for overlap across switchbacks
before reporting corridor totals. Real site sections remain outstanding.

## A5.4 switchback review · parent `d6a9c10f7cf76417f38e5cb4d8154dd356947d02`

For #542, use the corridor-level `sculptTiles(...).earthwork` after checking
for `kind === "tiles"`. A single ambiguous tile withholds the total. Both
preview paths now block nonadjacent spans sharing positive plan area,
including shoulders across tile boundaries. `overlap-review` identifies
the two strip rows and the first intersecting triangle pair's area.
Separate vertically stacked roads for structure review. Adjacent spans
use the shared-row checks above.

A synthetic return ending 4 m from the original centerline overlapped
its 5 m half-footprint. Ending 12 m away cleared the same test. All 56
offline tests and both focused module checks passed as above. No real
site or runtime evidence. Next, group contiguous wall-review sections
by side and cut/fill direction, breaking runs at missing evidence and
reporting reserved extents for design review only.

## A5.4 wall reservations · parent `7656b43c1dd20f621cde1b55a5c6343e653c15c5`

For [#542 at c773260](https://github.com/Avensky/Avensky/commit/c7732603cbd7336876cf94b74906a126d1323ce2),
call `wallRuns(surveyStrip(profile, controls))` before splitting a study
into tiles. Each review-only run identifies the signed shoulder, cut or
fill, centerline station range, plan length at the actual shoulder edge
and maximum sampled face height. Each sample preserves the ground record
separately from its assumed design bench. A missing pavement reading
breaks both sides. A missing shoulder or outward reading interrupts only
that side. A single station reserves zero length. Never use these runs
as installed walls, colliders or permission to sculpt.

The synthetic 20 m right-angle bend reserved 30 m outside and 10 m
inside. A Highland-style strip split at missing evidence and changes of
work. The assumed 8% Soledad descent used a 5° bank with synthetic
datum-tagged controls. No site elevations, gameplay or device testing.

Node 24.22.3 passed 59 tests with zero skips from `frontend` using
`node --test --test-concurrency=1 tests/{mountain-tools,mountain-strip,terrain-cuts,scenic-road}.test.mjs`,
including the low-car and truck track checks. Focused strict TypeScript
diagnostics passed on all eight mountain modules with JSON resolution
disabled. Next, compare the spans between stations to collision faces
for hidden holes, peaks or a reversal between cut and fill.

## A5.4 face checks · parent `e5a82fe48201bcd6f8cd45f04ce1a0057b44c03b`

For #542, pass the complete reservation report and the selected solid
terrain grids to `reviewWallSpans(report, ground)`. Each pair of consecutive
stations uses a straight design bench and the same triangle clipping as
shoulder tie-ins. Check `unknownM`, `conflict` and `reversed` before
reviewing heights. Any of these conditions withholds the span maximum.
Inspect `low` and `high` for signed terrain-minus-bench extrema. The raw
station samples remain separate. A lone station yields no span.

In the synthetic cut and mirrored fill, 1 m samples reported 2 m faces.
Clipping exposed a 4 m peak and a separate 0.5 m reversal. A 0.2 m hole
remained unknown even with duplicate cover nearby. Agreeing coincident
edges passed, while conflicting elevations withheld the height. The four
suites above passed all 62 tests without skips. Strict diagnostics passed
on all eight mountain modules with JSON resolution disabled.

No measured site sections, wall construction or driving evidence. Next,
check the reserved benches against the full banked pavement and shoulder
footprints across tight switchbacks before combining runs or estimating
any quantities. Keep wall decisions blocking automatic sculpting.

## A5.4 switchback reservations · parent `45ccc70a64e04896b4b0892d9e4c7fe0e7cbf5b6`

Read `wallRuns(...).kind` before using any extents. The report now uses
the surveyed outer XZ positions on both sides for the entire corridor,
including sections without a wall. It shares the sculpt overlap check
before normalization or tiling. If nonadjacent spans intersect in plan,
`overlap-review` identifies the first conflicting rows. Keep individual
observations for diagnosis. All `reviewWallSpans` heights are withheld
until that alignment or structure is reviewed separately.

A synthetic elevated return ending 4 m from the first centerline
intersected a blended shoulder 5 m from that centerline. Moving the end
to 12 m cleared the review. All 63 tests passed across the four suites
above on Node 24.22.3, including low-car and truck profiles. Focused
TypeScript checks passed on all eight mountain modules. No real
measurements, wall placements, browser or vehicle replays.

Next, bound the search for wider tie-ins on each side before reserving
a wall. Require explicit available width and reject new overlaps, missing
readings and incompatible outgoing slopes. Keep the original study intact.

## A5.4 wider tie-ins · parent `3162047d7de29e9868d3da5418ba553d609491ab`

For [#542 at 4344cc8](https://github.com/Avensky/Avensky/tree/4344cc8ab6b671f120e2bb974bac3d328a4aafb1),
call `studyTieIns(profile, survey, {negativeM, positiveM})` before reserving
walls. Supply the permitted normal width from each pavement edge, in game
metres, plus access to one undisturbed observation beyond each candidate.
The search uses the strip spacing and includes the exact cap. It retains
the original study and compares the first sampled blend on each wall
section. A failed search leaves that wall in place. Missing readings,
incompatible slopes, folded shoulders and overlapping returns block the
alternative. Route and wheel-track coordinates do not change. Continue
using the same track paths for the static crest screen.

On a synthetic Highland section with 0.30 m relief and a 14% slope limit,
3.10 m retained the fill wall while 3.25 m cleared the cut wall. On an
assumed 8% Soledad descent with 5° bank, 3 m cleared both 2 m shoulder
reservations across 11 stations. Both are offline comparisons. No real
survey, wall construction, vehicle replay or device verification.

Node 24.22.3 passed all 68 tests in the four suites above, including low-car
and truck screens, with zero skips. From frontend, strict TypeScript passed
on all nine modules with `node_modules/.bin/tsc --noEmit --strict --skipLibCheck --module esnext --moduleResolution bundler --allowImportingTsExtensions --target es2022 --resolveJsonModule true --noUnusedLocals --noUnusedParameters src/worldBuilder/generation/mountain/*.ts`.

Next, compare widened outer spans to selected collision faces for hidden
gaps, height conflicts and ridges between samples before sculpting. Real
Highland collision strips and datum-verified Soledad survey remain open.

## A5.4 widened collision edges · parent `c638525bbdee7446bdd186ba84c820273923a99c`

Before tiling, pass the complete study and the selected solid terrain grids
to `reviewWiderEdges(study, ground)`. Inspect both shoulders. A remaining
wall blocks both adjacent spans, even at an isolated station. An
`edges-clear` result applies only to the two surveyed boundaries. It
does not establish interior coverage, wall stability or driving clearance.

Offline synthetic checks detected a 0.14 m intrusion between stations,
a 0.20 m missing interval on each side and conflicting layers. On uniform
terrain all 20 outer spans matched. The same four suites passed 70 tests
without skips, including both vehicle profiles. The strict TypeScript
command above passed. Next, check the full variable-width surface against
collision triangles, retaining independent pavement diagonals and refusing
any unreviewed wall transition. No new field, server or device results.

## A5.1 / A5.4 variable-width preview · parent `cf8d9bbdb19350050a4e35e9d4575b823af3432c`

For #542, `widerSculptTiles(study, ground, maxRows)` checks the outer
edges before reusing the disposable sculpt and collision comparison.
Each side retains all sampled vertices, subdividing straight segments
to match columns between rows. The pavement remains a single cell across
the road. Any residual wall or uncovered footprint blocks tile delivery.
Keep source grids unchanged. Do not install the preview over them.

A synthetic 10 m Highland-style strip with one varying shoulder used nine
columns. Splitting into two tiles preserved cut and fill within 0.000001 m³
of one tile and kept the shared row within 0.00001 m. A 0.20 m interior
gap missed by both boundaries blocked the proposal with 2 m² unknown.
The four suites above passed 72 tests on Node 24.22.3 without skips and
the same strict TypeScript command passed. Offline only.

Next, measure longitudinal grade and crossfall changes at shoulder width
transitions on the actual normalized faces, including across tile joins.
Real Highland terrain and datum-checked Soledad profiles remain pending.

## A5.3 / A5.4 shoulder slope changes · parent `2593a3ecd7a861c30a61508c843e3db39e326326`

For #542 (`cdd2199`), read `slopes` on successful sculpt tile sets.
Each side reports peak absolute grade and crossfall as rise/run and
the two faces with the largest change in each component. Row indices
span the full preview. Tile, cell column and triangle indices start at
zero. The axes follow the horizontal pavement midpoint chord and its
positive normal (-dz, dx), in projected game metres. Compare both
triangles, consecutive rows across tile joins and neighboring columns
including the pavement boundary. Changes on bends use each span's
local frame. These are design diagnostics without a ride acceptance limit.

The synthetic Highland widening has 100 positive-side faces. Peak grade
was 8.91% and peak crossfall 13.48%. Grade changed by 9.91 percentage
points from row 3 to 4 despite matching tile edges. The largest crossfall
change was 8.79 points. The opposite shoulder stayed flat. An independent
synthetic taper at 8% descent and 4% bank slope retained both components
as width changed. A crest split between tiles showed the same 20-point
grade change as the unsplit version.

From frontend, Node 24.22.3 ran each of mountain-strip, mountain-tools,
scenic-road and terrain-cuts with
`node --max-old-space-size=75 --max-semi-space-size=1 --optimize-for-size --test-isolation=none --test tests/<suite>.test.mjs`.
All 75 passed across isolated runs, including low-car and truck profiles.
Memory pressure interrupted repeats and strict TypeScript. Parent CI's
[coastal return](https://github.com/Avensky/Avensky/actions/runs/48608138847/job/149372891832)
lost four-wheel contact at x = -295.83258 m in a separate server fixture.
No replay, browser or device validation of the sculpt. Highland collision
strips and datum-verified Soledad observations remain open. Next, compare
a gradual widening against the row 3–4 grade change with the same ground,
pavement and wall constraints.

## A5.3 / A5.4 tapered shoulder comparison · parent `0997e9ea2ac86909e8014a95f8180c60bb8ca6ae`

For [#542 at f8afd6b](https://github.com/Avensky/Avensky/tree/f8afd6b4e1b38a97853d48c43dfdb1ba6e655256),
pass projected game coordinates to `taperedTieIns(profile,survey,available,maxWidthRate)`.
The rate is shoulder width change per horizontal station metre. Zero
holds each side at its widest required width. The two sweeps extend
shorter blends before and after a wide station. They preserve sampled
pavement and previous observations. Required walls, missing ground,
a bad outer slope, an overlap or a fold block the comparison. Pass
the result through `widerSculptTiles` for continuous edge, coverage
and collision-face checks before comparing cut and fill.

On the same 10 m synthetic Highland hillside the 0.10 rate widened
the positive shoulder from 4.1 to 5 m within the existing 5 m limit.
The largest grade change fell from 9.91 to 1.13 percentage points and
crossfall change from 8.79 to 5.97. Cut increased from 14.238 to
15.445 cubic metres. A 0.50 rate made crossfall change worse (9.42
points). A taper alone cannot guarantee a smoother surface.

On the synthetic Soledad 8% descent at 5° bank, all 164 static terrain
samples across 1.6 m low-car and 2 m truck tracks matched the assumed
pavement within 0.000001 m. No vehicle replay or real survey is implied.
Highland collision inputs and datum-checked Soledad observations remain
open. Next, screen multiple taper rates against explicit earthwork and
slope limits, retaining blocked results for review.

Node 24.22.3 passed 80 tests without skips in frontend with
`node --test --test-concurrency=1 tests/{mountain-strip,mountain-taper,mountain-tools,scenic-road,terrain-cuts}.test.mjs`. Strict TypeScript on the mountain modules
and ESLint on the changed code and tests passed.

## A5.3 / A5.4 taper limits · parent `633f0c1a709f1725419d6172b6c7909fcba3adc6`

For [#542 at 6df85f6](https://github.com/Avensky/Avensky/tree/6df85f6932496c1b2a5b93ba9ef3ef442f42afed),
call `reviewTapers(profile, ground, controls, available, rates, limits, maxRows)`
on one terrain level in projected game metres. Supply inclusive cut and
fill limits in cubic metres and absolute grade, crossfall and change limits
as rise/run ratios. The comparison reuses a sampled baseline. Each rate
returns its blocking reason or all exceeded limits and the collision faces
behind the extrema. A missing survey, required wall or ambiguous volume
cannot qualify. No result places geometry or selects a rate automatically.

Only 0.10 met the illustrative limits among the tested rates on each
synthetic hillside. On Highland, 0.50 exceeded both slope change limits
and constant width exceeded the 15.5 m³ cut budget. On Soledad, reducing
the rate from 1 to 0.10 lowered peak shoulder grade from 17.16% to 9.00%
with 11.220 m³ fill against an 11.25 m³ limit. The assumed pavement stays
at 8% descent and 5° bank. These fixtures establish neither surveyed
elevations nor vehicle contact. Highland collision inputs and Soledad
observations with a verified datum remain outstanding. Next, retain the
station and side of a blocked widening for targeted survey or wall review.

From frontend on Node 24.22.3 the five-suite command above passed 80
tests before and 85 after, including low-car and truck tracks, with no
skips. `npm run typecheck` and ESLint on the changed modules and test
passed. Offline checks only.

## A5.1 / A5.4 blocked station handoff · parent `05ad445388341051e9153c9345285ccc85e13f17`

For a local failure, inspect `location.stationM` along the horizontal
design path and `location.signedOffsetM` from its center in the same
normal convention as the pavement samples. Use the mitered section at
bends. A missing probe may lie beyond the available shoulder. A retained
wall gives its original bench position. Strip-wide failures such as
ambiguous earthwork have no single location.

In the synthetic Highland comparison a 4 m width cap left the first
wall at station 9 m and offset +5 m (−5 m when mirrored). Constant
width on the partial survey needed an observation at station 0 m,
offset +8 m. No inferred ground heights or installed changes. Next,
locate gaps between stations at the extended outer edge. Actual Highland
collision strips and datum-verified Soledad observations remain open.

The same five suites passed 87 tests without skips on Node 24.22.3.
Changed-file ESLint and strict TypeScript on the mountain modules
passed. These checks cover offline design and collision geometry only.

## A5.1 / A5.4 between-station gaps · parent `06477c0808041a61c2f8d9a2203d6c8bd357af9f`

For an `edge-review` block, #542 can now inspect each outer span's side
and `missing` intervals. Each `fromM` and `toM` is a centerline station.
The plan length along the edge is `lengthM`. On a synthetic Highland gap
between 4.25 and 4.75 m, the straight side lacked 0.500 m of coverage and
the widening side lacked 0.5025 m. Both endpoints passed point sampling.
The tool withholds quantities and preserves disjoint gaps separately.

Node 24.22.3 passed 88 tests without skips using the five suites above.
Strict TypeScript on the mountain modules and changed-file ESLint passed.
Offline only. Next, carry the same interval evidence into proposed
retaining wall runs. Highland collision strips and verified Soledad
ground observations are still needed before site review.

## A5.1 / A5.4 wall survey gaps · parent `727c654c3653489d91114946a394960482742d65`

December 10, 2026. Reviewed #542 at `70cb451`. For each proposed cut or
fill span, `reviewWallSpans` now returns `missing` in travel order. Use
`fromM` and `toM` along the centerline, `lengthM` along the horizontal
bench, and `fromXZ` and `toXZ` for the ends of each survey request in
projected game metres. Keep the span's side and work type. A gap can
cross a station boundary. Ground Y remains unknown and wall sizing
stays blocked. The shoulder report retains its existing field set.

On the synthetic Highland bend, a 0.10 m gap in the collision surface
spanned one outside interval and two inside fragments (0.0875 and
0.0125 m). On the synthetic banked Soledad descent, each side had two
separate 0.20 m gaps. The tests preserved the fixture's source and
datum and kept assumed benches separate from observations. Next, trace
conflicting terrain layers to their source faces and stations. Actual
Highland strips and verified Soledad survey data remain outstanding.

From frontend, Node 24.22.3 passed 88 tests before and 90 after with
the same five suites, including low-car and truck profiles. No skips.
Changed-file ESLint and the strict mountain TypeScript command above
passed. Both frontend TypeScript projects passed with
`node_modules/.bin/tsc --project tsconfig.<scope>.json --noEmit --incremental --tsBuildInfoFile ../<scope>.tsbuildinfo`
for node and app. Offline geometry only. No installed changes or driving
and device verification.

## A5.1 / A5.4 conflicting collision layers · parent `ceffd68d19b015c07c0e0cd6bd65430377e7be4b`

December 10, 2026. A synthetic tie-in with heights 8 micrometres
above and below the design passed each individual 10 micrometre
tolerance. The two layers disagree by 16 micrometres. Before the fix
the preview returned zero issues across 20 edges. An agreeing middle
layer could also hide the disagreement. These values exercise the
numerical tolerance only.

The review now compares the lowest and highest active face at each
clipped endpoint, including touching seams. All 20 edges flag the
conflict with or without the middle layer. For #542, inspect
`conflictAt` for plan coordinates, span fraction and both terrain IDs,
heights and zero-based triangle numbers in each object's collision
index order. Wall and widened shoulder reports also include the
centerline station. This is one witness. It conveys no preferred
surface or measured elevation. A missing interval still has no height.

The five suites passed 93 tests with no skips on Node 24.22.3.
The previous ESLint, strict mountain and both frontend TypeScript
checks passed. Reproduce the new cases from frontend with
`node --test tests/mountain-strip.test.mjs`. Offline only. Next, compare
the contour candidate selection against ambiguous ground before
sculpting. Actual Highland and Soledad inputs remain outstanding.

## A5.2 · Conflicting contour samples · parent `e583f67fbc542315cf5b94d727f09ecb4e1967e8`

For #542 at `020718da24fd9133adc8707803a55ffdae196d3f`, build one
`read = contourReader(objects)` per projected ground selection. Use
`read(x,z)` both for terrain-derived row candidates and for interior
samples. Keep independently measured observations separate. A conflict
returns `kind: "unsurveyed"` with `conflictAt` giving the plan coordinates,
both terrain IDs, triangle indices and heights. A hole has no witness.
The contour solver skips either reading. The ordinary highest-surface
reader stays available for sculpt previews that separately report
ambiguous earthwork.

The parent selected a straight synthetic route despite an overlapping
lower grid 3 m beneath it. Both input orders now select the supported
detour. With the detour removed, row 1 blocks. The point and edge
reviews share the 10 micrometre height spread check. An agreeing middle
layer cannot mask disagreement on either side of it.

Node 24.22.3 passed all 95 tests in the five suites above with no skips,
plus changed-file ESLint and strict mountain TypeScript. Reproduce with
`node --test tests/mountain-tools.test.mjs` from frontend. These are
offline synthetic checks. No Highland or Soledad survey, installed
geometry, driving or device results. Next check a narrow conflicting
interval between point samples before accepting a contour span.

## A5.2 · Continuous contour coverage · parent `98d917d662402b633dbe2848c3a0bb7924a7975c`

Two synthetic 100 mm intervals passed between metre-spaced probes.
One had no ground, the other a buried second layer. Reusing the point
reader's triangle index for each candidate chord now blocks the hole
in both directions and selects the supported detour around the buried
layer at 0.05, 1 and 100 m probe spacing. Adjacent slabs still connect.

For #542 call `read.reviewSpan(a,b)` on design endpoints in projected
metres to inspect `gaps`, `unknownM` and `conflictAt`. A plain callback
has no triangle evidence. Correction costs still use sampled heights.
The check covers the centerline only. Keep the strip and vehicle reviews.

The same five suites passed 97 tests without skips on Node 24.22.3.
Changed-file ESLint and strict mountain TypeScript passed. Both new
cases are in `tests/mountain-tools.test.mjs`. No live or survey changes.
Next compare contour costs across a narrow ridge between samples using
the clipped face endpoints. Highland and Soledad still need surveyed inputs.

## A5.2 · Terrain breaks in contour cost · parent `e60694f286a2b15f1657b8712e43d89206ee2ada`

December 10, 2026. The parent passed the coverage gate on a synthetic
20 m chord but reported zero vertical correction across a triangular
ridge 0.2 m wide and 2 m high. The integration now splits at clipped
collision face endpoints in addition to regular probes. Coincident
stations within a nanometre merge. The 100,000 interval limit remains.

The direct route now costs 0.2 m² in both directions at 0.05, 1 and
100 m maximum spacing. The solver selects the zero-correction detour.
For #542 inspect `observations` for these additional terrain samples
and keep `samples` as the selected row controls. The area is a
centerline comparison. Use the strip review for cut and fill volumes.

All 98 tests in the five suites passed without skips. Reproduce with
`node --test tests/mountain-tools.test.mjs` from frontend. Changed-file
ESLint, strict mountain TypeScript and both frontend project type checks
passed. Offline synthetic evidence only. Next check contour selection
against the vertical curve constraints before choosing a path to sculpt.
The Highland and Soledad source dependencies remain open.

## A5.2 → A5.3 · Select contours with vertical limits · parent `2f2297f0732f880cafb108edd1020b12e4ad8399`

December 10, 2026. For #542 pass an optional fourth argument to
`contourPath(rows, .16, survey, {halfCurveM, maxGradeChangePerM})`.
Use the same half-length in `easeProfile`. The limit is absolute change
in fractional grade per horizontal metre on the design parabola.
Both adjacent spans constrain the available length. A route can now
keep a costlier arrival at a shared point when the cheapest arrival
cannot take the next grade. The solver checks one history per incoming
chord and shares each outgoing survey across histories at that point.
Use narrow rows since checking triples scales cubically with row width.

The synthetic 30 m descent drops 2.4 m. With 1 m half-lengths, the
cheap approach requires 0.08/m at station 20. The alternative needs
0.04/m. For this study only, use 8 × clearance / wheelbase² as a rate
budget from the midpoint deviation of a constant-curvature vertical
parabola in plan station. This conservative screen also limits sags.
It cannot establish contact, underbody clearance or suspension travel.

| Assumed profile | Wheelbase / track / clearance (m) | Selected Y at 10 m before easing | Correction before easing | Eased crest intrusion on each track |
| --- | --- | --- | --- | --- |
| Low car | 2.6 / 1.6 / 0.10 | 0 m | 9.6 m² | 64 mm |
| Truck | 6 / 2 / 0.30 | 0.8 m | 17.6 m² | 100 mm |

Read-only comparison with #542 at `986eb4b8263e7c405f0301c11e82632578cf1c4f`
used `pathProfile` on each eased centerline (16% maximum) and
`crestIntrusion` on both zero-bank `wheelTracks`. Keep measured inputs
separate from design controls and resurvey after easing. Highland and
Soledad ground and access evidence remain outstanding.

Node 24.22.3 passed 101 tests, zero skips, with
`node --test --test-concurrency=1 tests/{mountain-strip,mountain-taper,mountain-tools,scenic-road,terrain-cuts}.test.mjs`
from frontend. The new tests compare 12 curve settings against 81
exhaustive alternatives per setting. Changed-file ESLint and strict
mountain TypeScript passed. Offline only. No installed edits, server,
browser or device results. Next compare correction on the eased path
against the linear estimate using collision face breaks before sculpting.

## A5.3 → A5.4 · Reprice the eased centerline · parent `0cae46537a088d2a74b6025010bb96205f888834`

December 10, 2026. For #542 call
`compareProfileCost(keys, halfCurveM, maxRollDegPerM, contourReader(objects), maxStepM)`
from `mountain/profileCost.ts` before shoulder sculpting. Both estimates
use fresh collision terrain on the chosen alignment. Retain the source
observations separately. A blocked result identifies the profile and
zero-based row without returning partial totals. Use the returned
`profile` for track checks. Inspect `linear` and `eased` for separate
cut and fill areas and `deltaM2` for change in total correction.
These are projected centerline areas on emitted chords, not volumes.

A synthetic 20 m crest matched the original ground. Easing over 2 m
each side added 0.1375 m² of cut at both 0.1 and 100 m probe spacing.
The mirrored sag needed the same fill. A separate narrow ridge split
0.05 m² of cut from 9.85 m² of fill. A 100 mm gap blocked the estimate.

The same five Node 24 suites passed 103 tests without skips, plus
changed-file ESLint and strict mountain TypeScript. Offline synthetic
results only. No new site measurements, live edits, server, browser
or device verification. Next compare feasible alternatives after
easing where the linear cost ranking changes. Highland and Soledad
still require verified source profiles.

## A5.2 → A5.4 · Rank complete alternatives after easing

Parent `c7e54de74fc34163b20f013b299ac0adf4e24d8c`, December 10, 2026.
Call `rankProfileCosts(options, curve, maxRollDegPerM, contourReader(objects), maxStepM)`
from `mountain/profileRanking.ts` with distinct IDs and complete design
controls between identical end pins and banks. Read `ranked[0]?.cost.profile`
for the lowest eased correction among the feasible inputs. `linearOrder`
shows the ranking before easing. Retain the blocked alternatives and row
indices for review. An empty ranking means none passed. The shortlist
does not claim an optimum outside the supplied alternatives.

On a synthetic 8% descent with a 2° bank key, the matching 1.50 m pin
had zero linear correction but needed 0.58625 m² after easing. A 1.54 m
pin had 0.40 m² linear correction and only 0.53058 m² after easing.
Both 0.1 m and 100 m survey steps gave the same order on this collision
mesh. These are centerline areas. The heights are assumed design inputs.

Read-only check against #542 at `efd03c6ca734ae2b53b42dbabcd9745a775b5e47`
used its `pathProfile` and `crestIntrusion` on both banked `wheelTracks`
of the winning profile. With the 2.6 m wheelbase and 1.6 m track,
intrusion was 12.95 and 16.58 mm against 100 mm clearance. The 6 m
wheelbase and 2 m track gave 64.03 and 77.30 mm against 300 mm.
Maximum track grade was 15.75%. No suspension, gameplay or site evidence.

The five preceding Node 24 suites passed 106 tests without skips.
Changed-file ESLint and strict mountain TypeScript passed. Next apply
both track grades and crest margins before handing a ranked route to
shoulder sculpting. Highland and Soledad survey and access evidence
remain open. No installed geometry or changes to #542.

## A5.3 to A5.4 · Select both vehicle tracks before sculpting

Parent `e5120c6ce4c0ebc5a52dde6cb7e61caf09421a08`. Pass the output of
`rankProfileCosts`, assumed vehicle dimensions, a maximum absolute grade
and #542's `{pathProfile,crestIntrusion}` to `reviewRankedTracks`.
It returns the lowest-cost profile ID that passes both sides for every
vehicle. Each side reports grade, crest intrusion and available clearance.
A folded track, insufficient axle span or zero clearance blocks that
candidate. An empty selection leaves the shoulder preview pending.

The synthetic 20 m descent used a 15.5% track limit. The cheapest
centerline exceeded the limit on the positive-offset track of both
vehicles. The selected alternative reached 15.28% for the low car and
15.35% for the truck, with minimum static crest margins of 84 and 226 mm.
These checks describe the assumed banked wheel paths. The narrow terrain
fixture left 574 cross-section observations unsurveyed. A separate
synthetic fixture extending 6 m to either side supported a 3 m pavement
half-width and two 2 m shoulders. Its collision preview required 6.049 m³
of cut and 1.359 m³ of fill.

Reproduce with Node 24 from the A5 repository root, supplying the
read-only road modules from #542 at
`1db2916412cfce35f5aa12b6d1eee6dd1f027247`.

```sh
node frontend/scripts/mountain-track-study.mjs \
  "$ROAD_CHECKOUT/frontend/src/worldBuilder/roads/regionalRoadNetwork.ts" \
  "$ROAD_CHECKOUT/frontend/src/worldBuilder/roads/roadClearance.ts"
(cd frontend && node --test --test-concurrency=1 tests/mountain-*.test.mjs tests/scenic-road.test.mjs tests/terrain-cuts.test.mjs)
```

All 109 tests passed with zero skips. Changed-file lint and strict mountain
TypeScript passed. Next resample the selected wheel paths on the final
collision triangles before accepting their grades. Site surveys, access
verification and moving suspension evidence remain outstanding.

### A5 handoff for #542 — grade on final pavement triangles

From A5 parent `b13864afccd0325078eb2dd2158a525b8d64d629`, the study above
now also runs `reviewSculptTracks` on the selected sculpt. Supply
`[preview]` from a successful `sculptPreview`, or `result.tiles` from a
successful tiled preview, along with the selected profile, vehicle probes,
grade limit and the two #542 solvers. Each tile carries its pavement column.
The review intersects each wheel path with the final normalized pavement
faces, including the diagonal. It records gaps, conflicting surfaces and
intervals below the axle solver's 1 mm resolution. Shoulder cells cannot
supply missing pavement.

Run the same two commands above with #542 at
`94bc6b00d6a55a62702a1ae567606e70a69285c0`. On the synthetic 20 m
descent, the 2° bank control passed ideal track screening but all four
final pavement tracks exceeded the 15.5% test limit. Rebuilding with a
0.8° bank control kept the endpoint heights and both shoulders fixed.

| Synthetic peak bank control | Max final track grade | Minimum low-car crest margin | Minimum truck crest margin |
| --- | ---: | ---: | ---: |
| 2° | 16.047% | 82.4 mm | 224.7 mm |
| 0.8° | 15.419% | 85.9 mm | 232.1 mm |

Each track had 81 mesh stations. All 113 focused tests passed with zero
skips, along with changed-file lint and strict mountain TypeScript. The
elevations and probe dimensions in this fixture are assumed. Neither site
has survey evidence from this study. Moving suspension, wheel contact and
device runs are still pending. Next compare the same selected design across
tile splits on a curved descent and locate any failing grade by station
for the road reviewer.

### A5 handoff for #542 — curved descent and grade locations

Parent `9c02e33504230a801da7b8b6ed7e8d283ed3963a`. Reproduce with
the two commands above using the read-only road interface from #542
at `e424d5ba6d237d69f26087b92236f5c2d57eae13`. Each over-limit track
now reports its steepest mesh interval, with world coordinates and
horizontal stations measured from the start of that wheel path.
On the straight 2° bank fixture, the low-car negative-offset track reached
16.047% at stations 16.500–16.683 m. The corresponding truck track
reached that grade at 15.000–15.167 m. All four 0.8° tracks passed.

A separate assumed 50 m radius arc on an 8% plane was sculpted with
identical controls and three tile sizes. Neither probe could establish
a grade on the curved pavement. With four or eight tiles, all four
tracks encountered a distinct face interval below the shared axle
solver's 1 mm minimum at wheel stations 1.980–2.020 m. With one tile,
both positive-offset tracks instead reported uncovered pavement at the
entry. The low-car entry gap was about 0.00031 mm. A short interval or
gap interrupts the review before crest margin can be established.
Inspect the emitted mesh edges at those stations before altering the bank
or accepting a tile split. Retain the existing minimum solver interval.

114 focused tests passed with zero skips. Changed-file lint and focused
strict TypeScript passed. This study used static synthetic collision
geometry. Surveyed Highland and Mount Soledad heights, moving wheel
contact and device handling remain open.

### A5 handoff for #542 — original collider faces at short intervals

Parent `8df28287c634aa9ba4478b34a2b041b4a1a8eb89`. The collision-track
review now reports which original sculpt triangles cover the midpoint of
each rejected short interval. Use the tile index and ID, row, pavement
column and zero-based face index in the full terrain grid. The index
accounts for shoulder columns omitted from wheel-path sampling.

Rerunning the curved study above located the first low-car negative-offset
failure on tile 0, pavement column 5 in all three layouts. On the single
tile it falls on face 99 (row 4). With four or eight tiles it falls on
face 120 (row 5). In the split layouts this occurs near wheel station
2.016 m, inside the first tile. Changing a join between tiles would miss
that witness. Next compare the emitted row 4/5 edge against the wheel
path vertex in each normalization frame. Keep the short-interval result
unresolved until that discrepancy is understood.

115 focused offline tests passed, with zero skips, including a second-tile
case with repeated IDs. Strict TypeScript across the mountain modules and
changed-file lint passed. Measurements remain synthetic.

At parent `343b262e743cf7f6f5333aa50d768cd29b13c82c`, the same study
now projects the identical first negative-offset low-car bend vertex onto
the actual row 5 pavement edge. Read `curvedSplits[].firstBend` for the
vertex, both edge endpoints, projection fraction and signed perpendicular
distance. The projection fell inside the edge in all three layouts.
Signed offsets were +0.318 µm on one tile, −0.067 µm on four tiles and
−0.050 µm on eight. The change of side explains why the first short span
falls on face 99 versus 120. These are numerical displacements in the
synthetic serialized mesh, below the resolution of the axle solver.

The study and changed-script lint passed. Next evaluate using the emitted
row geometry to construct a companion wheel path, retaining the original
design-path result for comparison and explicit rejection of real gaps.

### A5 handoff for #542 · wheel paths on the emitted pavement rows

Parent `5330768643c8cbbcd141b486b3d208a2c518a878`. Rerun the mountain
track study above with the two road modules from #542 at
`2281462eb2a63ba1f1e6199fa53fd549a9570cff`. The new
`curvedSplits[].emitted` entries follow a fixed lateral fraction of each
exported row on the same assumed 50 m radius curve. Each wheel path is
sampled against all tiles. The original design paths remain in the report.

On the one- and four-tile layouts both low-car and truck paths reached
8.779% grade, exceeding this fixture's 8% limit. The four-tile maximum
displacement between corresponding wheel endpoints was 0.552 µm.
On eight tiles, 24 of the 32 individual wheel/tile checks found distinct
intervals below 1 mm with neighboring tiles present. All 24 could be
sampled on their owning tile alone. That local result cannot establish
continuous axle support across the seam. The separate 0.1 m gap fixture
was rejected for the center and both signed offsets.

116 focused offline tests passed on Node 24 with zero skips. The study,
changed-file lint and strict type checking of the new module passed.
Next, locate the neighboring faces involved at each rejected seam before
changing the sculpt. Actual Highland or Soledad survey and moving contact
remain open.

### A5 · Via Capri low-car pavement support handoff to #542

**Site acceptance is blocked on the Via Capri pavement survey.** The
Soledad route plan at #542 revision `23482110ff703206dabab9ddc15a5312ff8b284f`
lists Via Capri for survey. It supplies a summit reference but no paired
pavement sections for this road. Parent A5 revision
`659717cbb8354694ef4885564e9a85893cf06113` likewise has no verified
strip for the site. A real-world wheel-support or clearance result remains open.

From the A5 root, set `ROAD_CHECKOUT` to a read-only checkout of that #542
revision. This command reproduces the offline control:

```sh
node frontend/scripts/mountain-hillside-support.mjs \
  frontend/tests/fixtures/mountain-synthetic-pavement.json \
  "$ROAD_CHECKOUT/frontend/src/worldBuilder/roads/regionalRoadNetwork.ts" \
  "$ROAD_CHECKOUT/frontend/src/worldBuilder/roads/roadClearance.ts"
node --test frontend/tests/mountain-hillside-support.test.mjs
```

The JSON result includes the input and solver file hashes. The synthetic
control input SHA-256 is `b46093a8d1b887e2fd126d6aedd1d28a8f9b6bdf829188d5bf7c76a915e9650a`.
The low-car and truck each found five collision samples on each wheel
track. Both tracks followed the 8% grade, with minimum static crest
margins of 100 mm and 300 mm respectively, rounded to the nearest mm.
A separate 0.25 m longitudinal gap blocked both tracks on both vehicles.
Removing the middle survey row also failed the declared 5 m spacing check.
All 120 mountain, terrain-cut and scenic-road tests passed, with zero skips.
Changed-file lint passed.

**Next dependency and owner.** #542 survey intake supplies one contiguous
Via Capri road segment, with source-use clearance, identified pavement
returns, horizontal frame, vertical datum and station limits. Use the survey basis only after checking that evidence. Supply ordered cross-section
rows in projected game XYZ metres, with corresponding columns following
the road. Set the maximum row spacing from the reviewed coverage, split
strips at missing observations, and provide the center alignment in XZ.
Keep source data outside Git when its terms require it. A5 reruns the
command with that local input and returns the grades, crest margins and
any missing support to #542. This test screens a reconstructed pavement
mesh and assumed vehicle dimensions. Suspension, staged driving and
physical-device verification remain open.

The clearance control at parent `d0ebfa690b8f66420133c1abfe38575f66685e34`
adds a 0.12 m synthetic crest at station 5 m on a 1% uphill tangent.
Run the same CLI with `frontend/tests/fixtures/mountain-synthetic-crest.json`.
Expected exit status is 1. The shared integration study asserts that result:

```sh
node frontend/scripts/mountain-track-study.mjs \
  "$ROAD_CHECKOUT/frontend/src/worldBuilder/roads/regionalRoadNetwork.ts" \
  "$ROAD_CHECKOUT/frontend/src/worldBuilder/roads/roadClearance.ts"
```

With the pinned #542 solvers above, each track had nine mesh samples and
11% maximum grade, within the 16% screen. The low-car crest margin was
−20 mm on both tracks and the truck retained 180 mm on both. All four
crest witnesses were at station 5 m. The 120 focused tests, shared study
and changed-file lint passed. The real Via Capri segment still requires
the pavement survey described above.

### A5 · Transverse pavement coverage for the Via Capri handoff

On parent `5fcac483c60cb837139544522b48300d294c4c19`, dropping the center
observation from every row of the synthetic hillside left a 4 m transverse
span. The previous reader accepted both vehicle tracks because longitudinal
row spacing was still 5 m. Both new regressions failed on that parent.

Survey inputs now declare `maxColumnSpacingM` from the reviewed transverse
sampling coverage. The reader checks every neighboring column in projected XZ
before building collision triangles. With a 2 m limit, the complete synthetic
control passes for the low car and truck. Removing the middle column fails at
strip 0, row 0, columns 0–1 (4 m). Coincident samples also fail. Older synthetic
fixtures can omit the limit. Passing these bounds alone does not establish the
origin, accuracy or completeness of the survey.

Changed files are `frontend/scripts/mountain-hillside-support.mjs`,
`frontend/tests/mountain-hillside-support.test.mjs` and this checkpoint.
Reproduce on Node 24 from the repository root:

```sh
node --test --test-concurrency=1 frontend/tests/mountain-*.test.mjs frontend/tests/terrain-cut*.test.mjs frontend/tests/scenic-road*.test.mjs
node frontend/scripts/mountain-track-study.mjs "$ROAD_CHECKOUT/frontend/src/worldBuilder/roads/regionalRoadNetwork.ts" "$ROAD_CHECKOUT/frontend/src/worldBuilder/roads/roadClearance.ts"
```

All 122 offline tests passed with zero skips. The shared study passed with
#542 at `23482110ff703206dabab9ddc15a5312ff8b284f`. Changed-file lint passed.
**Via Capri pavement survey remains open.** #542 survey intake owns the
source-cleared pavement rows, datum, frame and reviewed spacing in both
directions. A5's next site test is to run one contiguous strip against those
solver files and report the first unsupported interval or the measured margins.

### A5 · Clearance between supported tires on a hillside

Branch `pipeline/mountain-road-tools`, parent
`ac687c1cacb785e4436bb4d8e5e9e3b755c2c1e2`. On the synthetic crown
fixture the parent passed both vehicles. Both longitudinal tire tracks clear
the crest, but a pavement ridge 0.35 m off center rises 0.14 m above the
line joining the tires at station 5 m. The low car has only 0.10 m of
assumed clearance.

The hillside CLI now cuts the reconstructed collision mesh across the
vehicle at each supplied alignment station and checks the vertical margin
at every triangle crossing. At a bend it checks both incident headings.
The lowest margin is **−40 mm for the low car** and **+160 mm for the
truck**, rounded to the nearest millimetre. The separate gap control leaves
both tire tracks supported but returns unknown transverse coverage. This
is static evidence at the specified stations. Full swept-body clearance,
suspension travel and driving remain open.

Files changed: `frontend/scripts/mountain-hillside-support.mjs`,
`frontend/src/worldBuilder/generation/mountain/vehicleReview.ts`,
`frontend/tests/mountain-hillside-support.test.mjs`,
`frontend/tests/fixtures/mountain-synthetic-crown.json` and this checkpoint.
Use Node 24 and the read-only #542 solver checkout at
`23482110ff703206dabab9ddc15a5312ff8b284f`:

```sh
roads="$ROAD_CHECKOUT/frontend/src/worldBuilder/roads"
node --test --test-concurrency=1 frontend/tests/mountain-*.test.mjs frontend/tests/terrain-cut*.test.mjs frontend/tests/scenic-road*.test.mjs
node frontend/scripts/mountain-track-study.mjs "$roads/regionalRoadNetwork.ts" "$roads/roadClearance.ts"
node frontend/scripts/mountain-hillside-support.mjs frontend/tests/fixtures/mountain-synthetic-crown.json "$roads/regionalRoadNetwork.ts" "$roads/roadClearance.ts"
```

The first two commands passed, including 124 tests with zero skips.
The last command intentionally exits 1 on the low-car obstruction and
emits both vehicle results. Fixture SHA-256:
`ff13c834d4664ae2e30a5aa297c2447cf83ee40efe26a01ffd4e32a1d01bab69`.
Changed-file lint and strict TypeScript checking of the review module passed.

**Site blocker — Via Capri pavement survey.** #542 survey intake owns a
source-cleared pavement strip with frame, datum and reviewed station and
column coverage. Include centerline stations at the measured sections.
A5 can then replace the synthetic input and report the limiting vehicle,
station, pavement point and margin on the first contiguous hillside segment.

#### Sparse centerline handoff

On `52646f417aa151ef546fbc3c1769e0ad7448dfbf`, removing the middle
alignment vertex made the same low car pass despite unchanged pavement.
The review now checks a cross-section wherever the plan crosses a collision
triangle edge, as well as at the supplied alignment vertices. This keeps
the check at station 5 m when the centerline runs straight from 0 to 10 m.
The low car fails at −40 mm and the truck clears by 160 mm, including when
the regression reverses the alignment. These are sampled axle sections.

Changed files: `vehicleReview.ts`, `mountain-hillside-support.test.mjs`
and this checkpoint. Reproduce the sparse alignment and the missing
transverse pavement control from the repository root:

```sh
node --test frontend/tests/mountain-hillside-support.test.mjs
```

All 125 focused tests above passed with zero skips. The sparse two-vertex
fixture also returned exit 1 using the pinned #542 solvers. The shared
track study, changed-file lint and strict module typecheck passed. #542
survey intake can hand over the Via Capri alignment at its reviewed
vertices together with the contiguous, source-cleared pavement rows and
their datum. A5's next site test is the same CLI against that survey.

#### Via Capri handoff — reject a folded survey strip before checking clearance

On parent `02c72b20782903808148e270aea34ebe6a92c553`, synthetic pavement
rows at X = 0, 5, 3, 8 and 10 m passed both the low-car and truck checks with
the #542 solvers at `23482110ff703206dabab9ddc15a5312ff8b284f`. Rows
overlapped on the same plane, so neither vehicle reported conflicting heights.
The revised reader checks the projected winding of each collision face after
mesh normalization. The same input now stops at strip 0, row 1, column 0,
face 0. A vertical face also fails. Both vehicles pass when the complete
rows are correctly ordered, including a downhill or opposite-shoulder ordering.

Changed files are `frontend/scripts/mountain-hillside-support.mjs`,
`frontend/tests/mountain-hillside-support.test.mjs` and this checkpoint.
Reproduce from the root with Node 24:

```sh
node --test frontend/tests/mountain-hillside-support.test.mjs
node --test --test-concurrency=1 frontend/tests/mountain-*.test.mjs frontend/tests/terrain-cut*.test.mjs frontend/tests/scenic-road*.test.mjs
```

All 127 offline tests passed with zero skips. The shared track study also
passed against the #542 revision above. This establishes rejection of local
mesh folds. A physical drive and site clearance remain unverified.

**Survey dependency for #542.** The City's overlay history identifies
Via Capri from Hidden Valley Road to Senn Way as street segment SS-027627.
Use that identifier to locate source-cleared pavement observations. The
published condition table supplies scores and the 2014 La Jolla contour
service describes bare earth. Neither supplies the transverse pavement
stations required here. [City overlay history, page 970](https://www.sandiego.gov/sites/default/files/overlayhistoryreport2017-11-03_0.pdf#page=970)
· [Pavement Condition Assessments](https://data.sandiego.gov/datasets/pavement-condition-assessment/)
· [La Jolla contour metadata](https://geo.sandag.org/server/rest/services/hosted/Topo_2014_2Ft_LaJolla/FeatureServer).

Next smallest site test: #542 survey intake supplies one contiguous strip
within SS-027627, its alignment, projected frame, datum and reviewed spacing.
A5 runs the hillside CLI against both vehicle profiles and reports the first
unsupported interval or minimum static clearance.

#### Via Capri handoff — clearance at a skewed pavement row

On parent `859acd99687692c710b31da4dedd8a19972e5a5b`, a synthetic
8% hillside with a skewed cross-section passed the low car by 20 mm.
The row crosses the centerline at station 5 m, but its 120 mm ridge
lies at station 2.5 m, 0.35 m off center. Both tire paths have full
pavement support. The axle review now also samples at the projected
station of each pavement vertex between the tires. It measures **−20 mm
for the low car and +180 mm for the truck** at the ridge. Reversing the
10 m alignment locates the same point at station 7.5 m.

The spatial query is in `pavementReview.ts`, the collision reader in
`collisionTrack.ts`, and the axle check in `vehicleReview.ts`. The named
control is `frontend/tests/fixtures/mountain-synthetic-skew.json`; it is
covered by `frontend/tests/mountain-hillside-support.test.mjs`.
From the repository root, with `ROAD_CHECKOUT` pointing to #542 at
`23482110ff703206dabab9ddc15a5312ff8b284f`, run:

```sh
node --test --test-concurrency=1 frontend/tests/mountain-*.test.mjs frontend/tests/terrain-cut*.test.mjs frontend/tests/scenic-road*.test.mjs
roads="$ROAD_CHECKOUT/frontend/src/worldBuilder/roads"
node frontend/scripts/mountain-hillside-support.mjs frontend/tests/fixtures/mountain-synthetic-skew.json "$roads/regionalRoadNetwork.ts" "$roads/roadClearance.ts"
```

All 128 offline tests passed with zero skips. The CLI exits 1 for the
low-car obstruction and prints both profiles. The shared track study,
changed-file lint and strict review-module typecheck passed. This measures
static axle sections of the reconstructed synthetic mesh.

**Site blocker for #542 survey intake.** For Via Capri segment SS-027627,
the next input is one contiguous, source-cleared strip of observed lane
pavement with alignment, projected frame, vertical datum and reviewed
spacing. A5 can then run the same command on that strip. Site clearance,
moving wheel contact and physical-device verification remain open.

#### Via Capri handoff — a tire crosses a skewed pavement edge

The synthetic control `frontend/tests/fixtures/mountain-synthetic-tire-edge.json`
places a low outer vertex on a 2% grade. On parent
`113dc92af855192c54340955b956991a3c97fa0f` both longitudinal tire tracks
passed and the low car appeared to clear the pavement by 62.5 mm.
The axle now samples where either tire crosses a collision triangle edge.
The low car's limiting sampled section is at 3.833 m, with **−38.7 mm**
of clearance. The truck retains **+126.7 mm** at 2.917 m. Both profiles
retain support under both tires. Reversing the alignment reproduces the
same physical points and margins in the focused test.

From the repository root, use Node 24 and the #542 road modules at
`23482110ff703206dabab9ddc15a5312ff8b284f`:

```sh
node --test frontend/tests/mountain-hillside-support.test.mjs
roads="$ROAD_CHECKOUT/frontend/src/worldBuilder/roads"
node frontend/scripts/mountain-hillside-support.mjs frontend/tests/fixtures/mountain-synthetic-tire-edge.json "$roads/regionalRoadNetwork.ts" "$roads/roadClearance.ts"
```

The CLI exits 1 for the deliberately obstructed low car. The report contains
both profiles and the input and solver digests. The change covers the mesh
station query in `pavementReview.ts`, its use in `collisionTrack.ts` and
`vehicleReview.ts`, the named fixture and its regression. These are static
sections of synthetic pavement.

**Site dependency for #542.** The City-hosted [Rue Adrianne survey, page 34](https://www.sandiego.gov/sites/default/files/2026-05/prj-1145966-2349-rue-adrianne-pamela-magnus-addition_0.pdf#page=34)
identifies an NGVD 29 curb benchmark at Via Capri. The surveyor limits the
map's intended use to the design project. The benchmark supplies a datum
reference only. The next site test still needs source-cleared pavement
observations spanning both wheel paths on SS-027627.

#### Via Capri handoff — missing pavement between supported axle sections

On validation parent `8ca5cb850f45e328daded1d2ebb74a6e017af8dc`, both
vehicle profiles passed a synthetic hillside with a hole between their
tire paths. The hole was 0.125 m long by 0.375 m wide. Its leading and
trailing edges both had support. The axle review now checks transverse
coverage halfway between successive mesh stations as well as at the
stations. In both directions, both vehicles report a coverage gap at the
same physical point, 2.0625 m from the uphill alignment's start. Filling
the missing strip makes the control pass. This is a static coverage check.

Changed files are the mountain modules `collisionTrack.ts` and
`vehicleReview.ts`, `mountain-hillside-support.test.mjs`, its new
`mountain-synthetic-interior-gap.json` fixture and this record.
All 130 offline tests passed with zero skips. Reproduce from the repository
root with Node 24 and a #542 checkout at
`2f2ef36784baa92f0d3927459be7a444dbef3b5c`:

```sh
node --test --test-concurrency=1 frontend/tests/mountain-*.test.mjs frontend/tests/terrain-cut*.test.mjs frontend/tests/scenic-road*.test.mjs
roads="$ROAD_CHECKOUT/frontend/src/worldBuilder/roads"
node frontend/scripts/mountain-hillside-support.mjs frontend/tests/fixtures/mountain-synthetic-interior-gap.json "$roads/regionalRoadNetwork.ts" "$roads/roadClearance.ts"
```

The CLI exits 1 for this deliberate gap. **Via Capri survey blocker:** #542
survey intake still needs a reuse-cleared, datum-referenced strip of actual
pavement on SS-027627 covering the full axle width. A5's next site test is
the same command with that strip, recording the first unsupported station
or the limiting clearance for each profile.

#### Via Capri handoff — changing crossfall between sampled axle sections

At parent `6ed5e6113c7ce22f7459b5e45d2e9c1364046218`, a synthetic
10 m strip reported +9.33 mm low-car clearance. The wheels stayed on pavement,
but the section at 5.00 m had **−2.00 mm** clearance. The right wheel path
falls relative to the left while a diagonal pavement edge moves across the
axle. On this fixture its clearance in metres is
`0.10 − 0.408 t (1 − t)`, where `t` runs from zero to one along the strip.
The minimum lies between the old sampled stations.

The axle review now evaluates interior minima along intersected mesh edges
between wheel and mesh events. On the same input the truck's limiting section
is at 5.833 m with +188.93 mm clearance. Reversing the alignment reproduces
both physical locations and margins. A constant-crossfall control clears
both profiles. These are static measurements on generated pavement.

Changed files are the mountain modules `pavementReview.ts`, `collisionTrack.ts`
and `vehicleReview.ts`, the named fixture below, the focused hillside test and
this checkpoint. Run from the repository root using Node 24 and a #542 checkout
at `750e9e4331243c9dbd1d42d5f3e28989d4b2907d`:

```sh
node --test --test-concurrency=1 frontend/tests/mountain-*.test.mjs frontend/tests/terrain-cut*.test.mjs frontend/tests/scenic-road*.test.mjs
roads="$ROAD_CHECKOUT/frontend/src/worldBuilder/roads"
node frontend/scripts/mountain-hillside-support.mjs frontend/tests/fixtures/mountain-synthetic-changing-crossfall.json "$roads/regionalRoadNetwork.ts" "$roads/roadClearance.ts"
```

The CLI exits 1 for the deliberate low-car obstruction. All 131 offline
regressions passed with zero skips. Changed-file lint and strict review-module
type checking passed. **Via Capri survey blocker:** the SS-027627 test still
needs a reuse-cleared, datum-referenced strip of observed roadway covering
both wheel paths and the pavement between them. #542 survey intake owns the
input. A5's next site test is to run the same command on that strip.

#### Via Capri handoff — four-wheel support over a combined crest and crown

At parent `7360339a6421634e5ee22a3e4683608895f9b6c9`, the low car passed a
synthetic six-centimetre crest with a six-centimetre center crown. Testing
each longitudinal tire path and the transverse axle separately left 40 mm
of clearance in each check. At station 5 m, however, the middle of the car
sits over both features while all four wheels rest lower on the pavement.

The hillside report now includes `transverse.midbodyWorst`. At sampled cuts
with a full wheelbase on one straight run, it reads the four wheel heights
from the same collision triangles. At the wheelbase midpoint it checks each
pavement breakpoint against the higher of the two possible triangulations of
those supports, plus the assumed ground clearance. Collinear alignment
vertices preserve the pose. Cuts spanning a bend or beyond an alignment end
are excluded from this measurement. It is a sampled static screen. A
positive result does not establish full swept-body or suspension clearance.

Against #542 `4c413ee64f6d279996d5a71615c3a32e65ed8f01`, the low car
failed at **−20 mm** and the truck retained **+180 mm**, both at station 5 m.
The reversed alignment with an extra vertex at the crest reproduced both
results. The collision reader, vehicle review, hillside test, named fixture
and this checkpoint changed. From the root with Node 24:

```sh
node --test --test-concurrency=1 frontend/tests/mountain-*.test.mjs frontend/tests/terrain-cut*.test.mjs frontend/tests/scenic-road*.test.mjs
roads="$ROAD_CHECKOUT/frontend/src/worldBuilder/roads"
node frontend/scripts/mountain-hillside-support.mjs frontend/tests/fixtures/mountain-synthetic-crest-crown.json "$roads/regionalRoadNetwork.ts" "$roads/roadClearance.ts"
```

All 132 offline tests passed. The CLI exits 1 for the deliberate low-car
obstruction. No site or driven result is available.

**Via Capri survey blocker (SS-027627).** The City field-book index identifies
B-10 for a preliminary drain survey with intersection elevations near Hidden
Valley Road and Via Barletta. It separately lists cross-sections for a proposed
extension. #542 survey intake can use B-10 as a retrieval lead. Before A5
can run the site test, identify existing traffic-lane pavement observations,
their coverage, date, datum, frame and reuse terms. [City field-book index,
page 169](https://www.sandiego.gov/sites/default/files/legacy/publicworks/pdf/survey_field_books/books_index/U-Z.pdf#page=169)

#### Via Capri hillside handoff — minimum evidence for four-wheel support

On parent `adc525ae1165dfa5c6afeb21e8b3514e0338f50f`, the static screen
passed both vehicles on a synthetic five-percent hillside although it had
evaluated zero four-wheel poses. Every straight section between bends was
2.005617 m long. The assumed low-car wheelbase is 2.6 m and the truck's is
6 m. Both tire paths were supported, but neither vehicle fit on a straight
section for the existing midbody measurement.

The review now returns `passes: false` and `short-straight-run` in that
case, including the available length and required wheelbase. That result
means insufficient evidence for clearance. It does not predict grounding on
a bend. On a straight run the screen also evaluates the first and last
possible wheelbase midpoints. A 6 m control with an intermediate collinear
vertex produces a supported truck pose at station 3 m in both directions.

Changed files are `vehicleReview.ts`, `mountain-hillside-support.test.mjs`,
`mountain-synthetic-short-tangents.json` and this checkpoint. Run from the
repository root with Node 24 and ROAD_CHECKOUT set to #542 at
`261d7ebe0932dd5ead37e875e100f9e7a682fcb6`:

```sh
node --test --test-concurrency=1 frontend/tests/mountain-*.test.mjs frontend/tests/terrain-cut*.test.mjs frontend/tests/scenic-road*.test.mjs
roads="$ROAD_CHECKOUT/frontend/src/worldBuilder/roads"
node frontend/scripts/mountain-hillside-support.mjs frontend/tests/fixtures/mountain-synthetic-short-tangents.json "$roads/regionalRoadNetwork.ts" "$roads/roadClearance.ts"
```

All 133 offline tests passed. The CLI exits 1 for insufficient pose evidence
on the named fixture. Focused lint and strict module type checks passed.

**SS-027627 survey blocker.** Sheet G1.5 at the Via Capri/Hidden Valley
frontage identifies a May 1, 2018 parcel survey and the curb and gutter.
The review did not establish reusable pavement observations spanning the
traffic lane. No survey elevations were imported. #542 survey intake owns
that input. A5's next site test is the command above with one dated,
datum-referenced, reuse-cleared strip covering both wheel tracks and the
pavement between them. [City-hosted survey sheet](https://www.sandiego.gov/sites/default/files/attachment_-_3_0.pdf#page=4)

#### Via Capri handoff — wheel support when an axle enters a dip

On #579 parent `6b935d8bbc1c19e0e6e92cf87fe38e035c979899`, the
synthetic crowned tangent in `mountain-synthetic-axle-dip.json` passed
the low car with 14 mm of midbody clearance. The probe sampled the
middle of the car as it crossed pavement rows. It missed the pose when
one axle reached the 100 mm dip and the middle was between rows.

The static screen now also samples wheelbase midpoints at front and rear
axle mesh crossings on straight runs. Using #542's geometry interface at
`d3ce93caf1e0250047202a76409017efd61e6178`, the low car's smallest
sampled margin was **−1 mm at 7.3 m**, while the truck retained **199 mm
at 9 m**. The individual tire tracks passed on both profiles. The focused
test also checks the reversed alignment with an extra collinear station.

Changed files are `vehicleReview.ts`, `mountain-hillside-support.test.mjs`,
the named JSON fixture and this checkpoint. Reproduce from the #579
repository root on Node 24, with ROAD_CHECKOUT pointing at the #542 revision above.

```sh
node --test --test-concurrency=1 frontend/tests/mountain-*.test.mjs frontend/tests/terrain-cut*.test.mjs frontend/tests/scenic-road*.test.mjs
roads="$ROAD_CHECKOUT/frontend/src/worldBuilder/roads"
node frontend/scripts/mountain-hillside-support.mjs frontend/tests/fixtures/mountain-synthetic-axle-dip.json "$roads/regionalRoadNetwork.ts" "$roads/roadClearance.ts"
```

All 134 offline tests passed, with zero skips. The CLI exits 1 for the
fixture's deliberate car obstruction. Fixture SHA-256 is
`aa9fe4ae5d8e6fbb2eccf008d23c87c74ddd46702050486465f031b136f30e2c`.
These sampled static margins apply only to the generated fixture.

**SS-027627 survey blocker.** The #542 route plan still identifies a
concept. The Via Capri site test needs a dated, reuse-cleared strip of
observed pavement with frame, vertical datum and coverage across both
tire paths and the pavement between them. #542 survey intake owns that
strip. A5 can then run the command above on the surveyed input. Site,
driven and physical-device acceptance remain open.

#### Via Capri handoff — check each straight run for a complete vehicle pose

At #579 parent `0d918432a96a868334cbf3b1da780f5c4b1a3f41`, one
supported truck pose on the first 6 m of an alignment allowed the entire
alignment to pass. In the synthetic mixed-tangent fixture, a bend separates
those 6 m from a final 3.015 m straight. The latter cannot contain a 6 m
wheelbase. The regression reproduced the incorrect pass before the fix.

The report now gives the start and end stations of the first straight run
without a complete sampled pose. Collinear survey vertices still share
wheelbase evidence. On the fixture, the low car retained 0.100 m sampled
clearance. The truck retained 0.300 m at its supported pose, but its result
is incomplete from station 6.000 to 9.015 m. This is a coverage failure.
Driving clearance through the bend remains unknown.

Changed files are `vehicleReview.ts`, `mountain-hillside-support.test.mjs`,
`mountain-synthetic-mixed-tangents.json` and this checkpoint. With Node 24
and ROAD_CHECKOUT at #542 `8d0f08093e31a72ea0c3eb4441523fe0edeb2ce4`,
run from the #579 repository root:

```sh
node --test --test-concurrency=1 frontend/tests/mountain-*.test.mjs frontend/tests/terrain-cut*.test.mjs frontend/tests/scenic-road*.test.mjs
roads="$ROAD_CHECKOUT/frontend/src/worldBuilder/roads"
node frontend/scripts/mountain-hillside-support.mjs frontend/tests/fixtures/mountain-synthetic-mixed-tangents.json "$roads/regionalRoadNetwork.ts" "$roads/roadClearance.ts"
```

135 offline tests passed, including both travel directions. The CLI exits
1 for the truck's incomplete coverage. Focused lint and strict TypeScript
checks passed. **SS-027627 survey blocker** remains open. #542 survey intake
owns a dated, reuse-cleared Via Capri pavement strip in a known projected
frame and vertical datum. A5's next site test uses that strip in the same
command. These synthetic results provide no site or device measurements.

#### Via Capri handoff — a crest between the midpoint and the front axle

At #579 parent `7c10afb82a1a9c627691024907037da146c630d3`, the low car
passed a synthetic 2% hillside with 20 mm of sampled midpoint clearance.
The two axles can occupy separate 50 mm dips while a ridge projects into
the underside 0.600 m ahead of the midpoint. The former test checked the
wheel tracks and the transverse midpoint and missed this pose.

The static screen now tests the pavement centerline breakpoints between
the axles at each sampled four-wheel pose, including across collinear
alignment vertices. It uses the existing wheel support model and reports
the pose station, pavement point and signed distance ahead of the midpoint.
The low car fails with **−30 mm at pose station 5.300 m**. The truck
retains **175.8 mm** at its worst sampled longitudinal point. The reverse
test finds the same ridge behind the midpoint. These are assumed vehicle
profiles on generated geometry. The test samples the chassis centerline,
and dynamic suspension and the full underbody remain unverified.

Changed files are `centerlineCrestReview.ts`, `vehicleReview.ts`,
`mountain-hillside-support.test.mjs`, `mountain-synthetic-offset-crest.json`
and this checkpoint. From this branch on Node 24, set ROAD_CHECKOUT to
an isolated #542 checkout at `c88fdc5cb9edf0d2358d8b687723e2a0180f644b`.

```sh
node --test --test-concurrency=1 frontend/tests/mountain-*.test.mjs frontend/tests/terrain-cut*.test.mjs frontend/tests/scenic-road*.test.mjs
roads="$ROAD_CHECKOUT/frontend/src/worldBuilder/roads"
node frontend/scripts/mountain-hillside-support.mjs frontend/tests/fixtures/mountain-synthetic-offset-crest.json "$roads/regionalRoadNetwork.ts" "$roads/roadClearance.ts"
```

All 136 offline tests passed. The fixture command exits 1 for the low-car
obstruction. Focused lint and strict mountain-module type checks passed.
**SS-027627 — observed Via Capri pavement missing.** #542 survey intake
owns the dated, reuse-cleared pavement strip with a known frame and vertical
datum. A5 can run this same command on that strip for site acceptance.

#### Via Capri handoff — off-center pavement crests under the wheelbase

At parent `8198e22fac59f3838c66997e39edd45cc3e668bd` the low car
passed with an 80 mm synthetic ridge 0.35 m to the side of its centerline.
The four wheels were supported. At station 5.300 m the ridge lay between
the front axle and the midpoint, where both previous centerline cuts missed it.
The hillside screen now tests collision-mesh vertices inside the four-wheel
rectangle against the higher of its two support triangulations at each
sampled pose. The reported `vertexWorst` includes the pavement point and
pose station. Triangle interiors, motion between poses and suspension still
require separate verification.

Using #542 solvers at `5e031b66a9fb65d95a0fc3cf0038c9d59920180d`,
the low car failed with a −30.0 mm vertex margin and the truck passed
with a +175.8 mm minimum vertex margin in both travel directions. These
are static results for the synthetic fixture. Changes are in the mountain
modules `pavementReview.ts`, `collisionTrack.ts`, `vehicleReview.ts`, the
hillside support test, the fixture below and this checkpoint.

```sh
node --test --test-concurrency=1 frontend/tests/mountain-*.test.mjs frontend/tests/terrain-cut*.test.mjs frontend/tests/scenic-road*.test.mjs
roads="$ROAD_CHECKOUT/frontend/src/worldBuilder/roads"
node frontend/scripts/mountain-hillside-support.mjs frontend/tests/fixtures/mountain-synthetic-off-center-crest.json "$roads/regionalRoadNetwork.ts" "$roads/roadClearance.ts"
```

137 offline tests passed with zero skips. Focused lint and strict module
type checking passed. The fixture command exits 1 for the car interference.
**SS-027627 survey blocker:** #542 survey intake owns the dated, reuse-cleared
Via Capri pavement strip with verified frame, datum and wheel-path coverage.
A5's next site test uses that strip in the same command.

#### Via Capri handoff — retain the pavement observation record

At parent `a99b0ec9ea1c553cde0c63063d838d8a90df1b23`, the support tool
accepted survey-labelled input without an observation epoch or reuse
reference, and omitted both fields even when supplied. For survey input,
include `observationEpoch` as stated by the source and `reuseReference`
identifying the reuse decision or terms. Both are nonblank text and appear
in the report. Survey intake owns verification of those statements.

The change covers `frontend/scripts/mountain-hillside-support.mjs`, its
focused test and this checkpoint. From the repository root:

```sh
node --test --test-concurrency=1 frontend/tests/mountain-*.test.mjs frontend/tests/terrain-cut*.test.mjs frontend/tests/scenic-road*.test.mjs
roads="$ROAD_CHECKOUT/frontend/src/worldBuilder/roads"
node frontend/scripts/mountain-hillside-support.mjs frontend/tests/fixtures/mountain-synthetic-off-center-crest.json "$roads/regionalRoadNetwork.ts" "$roads/roadClearance.ts"
```

138 offline tests passed. With #542 solvers at
`c88fdc5cb9edf0d2358d8b687723e2a0180f644b`, the synthetic crest command
exited 1 as expected: low car failed and truck passed. **SS-027627 remains
open.** #542 survey intake supplies one dated, reuse-cleared Via Capri
pavement strip with frame, datum and wheel-path coverage. A5 then runs the
same command with that strip in place of the synthetic fixture.

#### Via Capri handoff — detect a survey strip retracing its own pavement

At parent `b37b5713f3053b6178756cd3f5dd1d9daa572f06`, a synthetic
2% loop with a duplicated pavement span passed for both the low car and
truck. All triangles kept their local winding as the strip began a second
lap. Survey intake now runs the existing sculpt overlap check on each
individual strip before computing wheel support. It reports the strip and
the two nonadjacent spans sharing pavement area.

The synthetic loop that closes at one shared edge still passes for both
vehicles. Adding the next row rejects strip 0, spans 0 and 4. The command
line reproduced both outcomes with the #542 solvers at
`5e031b66a9fb65d95a0fc3cf0038c9d59920180d`. Changed files are
`frontend/scripts/mountain-hillside-support.mjs`, its focused test and
this checkpoint. Reproduce the regression and surrounding suite on Node 24:

```sh
node --test --test-name-pattern='may close' frontend/tests/mountain-hillside-support.test.mjs
node --test --test-concurrency=1 frontend/tests/mountain-*.test.mjs frontend/tests/terrain-cut*.test.mjs frontend/tests/scenic-road*.test.mjs
```

All 139 offline tests and focused lint passed. **SS-027627 remains open.**
The #542 survey owner supplies the dated, reuse-cleared Via Capri pavement
strip with a verified frame, datum and wheel-path coverage. A5 then runs
the hillside support command on that input for the first site-specific result.

#### Via Capri handoff — overlapping cells within a cross-section

On parent `13670bcbe37f28d9e95f255ec12f433d488102e5`, transposing the
synthetic square-loop control put its repeated pavement cells in the same
row span. The hillside command then passed both low car and truck. Survey
intake now checks positive-area face intersections within a span and
between neighboring spans as well. The repeated cells produce an input
error naming strip 0, span 0 before vehicle review. The closed control
sharing only an edge still passes both vehicles in either grid orientation.

Changed files: `pavementReview.ts`, `mountain-hillside-support.mjs`,
`mountain-hillside-support.test.mjs` and this checkpoint. From the repo root:

```sh
node --test --test-name-pattern='may close' frontend/tests/mountain-hillside-support.test.mjs
node --test --test-concurrency=1 frontend/tests/mountain-*.test.mjs frontend/tests/terrain-cut*.test.mjs frontend/tests/scenic-road*.test.mjs
```

All 139 offline tests passed. Focused lint and strict module type checking
passed. Both command-line controls used the #542 solvers at
`5e031b66a9fb65d95a0fc3cf0038c9d59920180d`. **SS-027627 remains open.**
The next site test depends on #542 survey intake providing dated,
reuse-cleared Via Capri pavement observations with verified frame, datum
and coverage across the vehicle footprint.

#### Four wheel positions at the limiting mesh vertex

On parent `d5029121349b8927735d1a0d2d0c5cad1b78e05a`, the off-center crest
report identified the obstruction and clearance margin but omitted the four
pavement heights used to calculate it. The `transverse.vertexWorst` witness
now includes `wheelSupport.rear` and `wheelSupport.front`. Each axle lists
two XYZ points in projected game metres, negative then positive track offset
relative to travel. They are static mesh samples.

With the synthetic off-center crest and #542 solvers at
`5e031b66a9fb65d95a0fc3cf0038c9d59920180d`, the uphill low-car pose at
station 5.3 m has rear supports at X 4.0, Y 0.030 m and front supports at
X 6.6, Y 0.082 m. Both axles span Z −0.8 to +0.8 m. Clearance at the
limiting vertex is −0.030 m for the low car; the truck passes, with
+0.176 m at its limiting vertex. The CLI exits 1 for this mixed result.

Changed files are `vehicleReview.ts`, `mountain-hillside-support.test.mjs`
and this checkpoint. The regression independently checks wheel coordinates
and heights for both vehicles in both directions. On Node 24, all 139
offline tests, focused lint and strict module type checking passed.

```sh
node --test --test-concurrency=1 frontend/tests/mountain-*.test.mjs frontend/tests/terrain-cut*.test.mjs frontend/tests/scenic-road*.test.mjs
roads="$ROAD_CHECKOUT/frontend/src/worldBuilder/roads"
node frontend/scripts/mountain-hillside-support.mjs frontend/tests/fixtures/mountain-synthetic-off-center-crest.json "$roads/regionalRoadNetwork.ts" "$roads/roadClearance.ts"
```

**SS-027627 remains open.** #542 survey intake owns the dated,
reuse-cleared Via Capri pavement rows, frame, datum and wheel-path coverage.
A5's smallest site test is to run the same CLI on that segment and inspect
the four reported support points against its observations.

#### Reproduce the four wheel heights from the input pavement

On `pipeline/mountain-road-tools`, parent
`b1db2da7d6e652db4ba43576675299fc145e061d`, the limiting vertex report
gave wheel coordinates alone. The static review now records the original
triangle used for each wheel height in `transverse.vertexWorst.wheelFaces`,
in the same axle and lateral order as `wheelSupport`. For hillside inputs,
`support-N` identifies input strip N. The row, pavement column and triangle
index refer to that strip's original grid. On a shared edge the report
names the face that supplied the selected height.

The synthetic off-center crest at station 5.3 m uses faces 18 and 23 at
the rear and 88 and 93 at the front of the low car. Its limiting margin
is −0.030 m. The truck has +0.176 m. With the same fixture split into
two strips, the regression reconstructs all four heights from the named
input triangles for both vehicles in both directions (within 0.000001 m).

Changed files are `pavementReview.ts`, `collisionTrack.ts`, `vehicleReview.ts`,
`mountain-hillside-support.test.mjs` and this checkpoint. All 140 offline
tests, focused lint and strict mountain module type checking passed on
Node 24. The CLI with #542 solvers at
`5e031b66a9fb65d95a0fc3cf0038c9d59920180d` exited 0 for the planar
pavement control and 1 for the low-car obstruction.

```sh
node --test --test-concurrency=1 frontend/tests/mountain-*.test.mjs frontend/tests/terrain-cut*.test.mjs frontend/tests/scenic-road*.test.mjs
roads="$ROAD_CHECKOUT/frontend/src/worldBuilder/roads"
node frontend/scripts/mountain-hillside-support.mjs frontend/tests/fixtures/mountain-synthetic-off-center-crest.json "$roads/regionalRoadNetwork.ts" "$roads/roadClearance.ts"
```

**SS-027627 remains open.** #542 survey intake owns dated, reuse-cleared Via
Capri pavement rows with a verified frame, datum and wheel-path coverage.
Once delivered, A5 can run the same CLI on one segment and check the
reported faces against its observations. Site and device acceptance remain
pending.
