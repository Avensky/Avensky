# Inactive SR-75 local width-envelope review — 2026-12-15 PT

Follow-up to the terrain seam review in draft #660
(`f1437c1788d928f3004e2797d61361328eddf90b`, parent #655
`cbdf2686b0f577cbcf2bdeb2a9485da5724798b8`, shared draft #638
`8936913b77ce71f693213561c2d261402719a2d1`). The geographic child
heads #656–#659 were unchanged at the start of this review;
#542 road physics, #547 street authoring, #626 streaming and #631
Bay Loop remain separate. No parallel native replays were run.

## Fixed road and datum contracts

The exact #638 `regionalExpansion.ts` declares the two-way, 12 game-m
wide `bay-strand` road (SHA-256
`e0a14edb1628128d781a417490aa91bd82febd26e13a367b05fb07c379333d9a`).
The pinned compiled collider and navigation files match the existing
five stable road IDs (`bay-strand-0` through `bay-strand-4`) and
148 directed lane records, with tunnel-feeder, Cays causeway and
bikeway dependencies. The source-direction cut unresolved in #655
remains unresolved; source stationing here is not a mapping to these
five IDs. All are left unchanged. Collider SHA-256
`ec81d17908accd9ccf56df6a720e99a3bac859c644fee07b1b5e6701b4ef03a8`;
navigation SHA-256
`50ec75570777a55dc2c741e97ef5d7fb1c8eaf2021fc26f313ef36e433b0fd32`.

No origin, horizontal factor (0.125), original road width, water
footprint, access, lane, collision or navigation change is proposed.
Candidate natural terrain vertical factor is 0.125 only; NOAA station
9410170 (1983–2001 epoch) MSL 0.765 m and MHW 1.388 m in NAVD88,
as documented in the preceding seam review. This does not establish
tidal elevation across the study area. A ground clearance in this
screen is not a physical vehicle clearance.

## Method and scope

Reused only the privately retained, previously terms-reviewed #660
inputs; no new source dataset downloaded or redistributed. Exact
previous receipt SHA-256
`098063b615a9ebe90557e2bed77d5132199ef229d7ef9f45d1f83bf267272c15`.
The new script verifies that receipt, its frame/strand/coast/elevation
hashes, the pinned old road source contract, elevation tool SHA and
actual DEM/datum receipt. It does not rerun unrelated acquisition
or native tests. The source terms and limitations in
[the preceding seam review](geographic-coastal-terrain-seams.md)
continue to apply.

Compute a union of closed, centered round capsules along every
original edge of the connected SR-75 reference (no chords across
vertices, no lateral adjustment). Exact segment/ring-boundary
distances and polygon membership screen the 12 game-m original
ribbon plus the previous conservative mask margin (1.25 game m +
one projected DEM pixel, 2.500539 game m total). A cached edge-bound
query selects complete source edges without simplification. Coastline
domain boundaries and genuine horizontal coast edges are included;
artificial seams between band strips are not. A small polygon fully
inside the envelope is not ignored; holes remain holes. Every DEM
bilinear stencil pixel for each 12-m-capsule bounding rectangle
must be valid and above provisional MHW. The DEM rectangle is
conservative and can include land outside the capsule; the extra mask
margin is not a surveyed positional uncertainty.

A reporting bin is held if **any** part of its capsule intersects or
touches a reserved reference/margin, or any required DEM pixel fails.
Bins preserve the final fractional length. Individual reasons are
overlapping, and a multi-piece bin may have both raw-coast and
coast-margin-only reasons. Round-ended source envelopes are a
diagnostic, not the actual pavement cross-section, miter geometry,
junction fit or swept vehicle volume. No continuous clear/held
boundary is asserted below bin resolution. A ground-clear bin
is not road-admitted.

## Private measured evidence

Source reference length 1,545.364 game m. Same fixed centered source
reference and width, independently grouped at two bin sizes:

| Metric | 2 game-m bins | 1 game-m bins |
| --- | ---: | ---: |
| Original-edge pieces within bins | 3,502 | 4,275 |
| Bins | 773 | 1,546 |
| Ground-screen clear bins | 262 | 530 |
| Held bins | 511 | 1,016 |
| Ground-screen clear length (game m) | 523.364 | 529.364 |
| Held length (game m) | 1,022 | 1,016 |
| Held / clear runs | 8 / 8 | 9 / 9 |
| Longest held run (game m) | 560 | 559 |
| Longest clear run (game m) | 192 | 192 |

The original three-midpoint-probe study held 506/773 stations; the
continuous footprint screen holds 511/773 bins instead. Refinement
to 1 m changes held length by 6 game m, not a resolution of the
underlying source uncertainty. About two-thirds of the reference
remains held by this specific policy.

| Overlapping hold reason (game-m length) | 2 m | 1 m |
| --- | ---: | ---: |
| Coast raw | 232 | 226 |
| Coast extra margin only | 92 | 93 |
| Bay reference | 318 | 316 |
| Wetland reference | 908 | 899 |
| DEM at/below local MHW | 352 | 336 |

At 2 m, 514 game m of bins are held by the wetland reference alone.
No outside/invalid DEM bins. Wetland inventory is not evidence that
pavement is absent, or that the actual road must be moved. At 2 m,
the unbuffered coast-only screen clears 1,313.364 game m. The
difference from the complete ground screen identifies why narrowing
based merely on coast is not sufficient.

Diagnostic centered mask-only width sensitivity, retaining the same
margin and excluding the DEM screen (game m of reference clear):

| Hypothetical width (game m) | 2 m | 1 m |
| --- | ---: | ---: |
| 8 | 613.364 | 621.364 |
| 10 | 569.364 | 575.364 |
| **12 (current)** | 529.364 | 532.364 |

Even the unapproved 8 m sensitivity gains only 84 game m of mask
clearance at 2 m; narrowing or offsets are not an accepted remedy.
No road, water, wetland or shoreline geometry was emitted. An
internal plot of the original source path, clear/held colors and
centered width cap was inspected alongside the aggregate receipt;
coordinates, ordered station intervals and overlay remain private.
No new restricted GIS, candidate art/mesh, or commercial asset is
added to version control.

## Reproduction

Run from this source-only checkout with the same previously permitted
private inputs and the exact #658 tool. Output must be a new private
directory outside checkout. Use the 1 m sensitivity with a separate
output directory.

```sh
python -m unittest discover -s scripts/gis -v
python scripts/gis/review-strand-width-envelope.py \
  --frame frontend/src/worldBuilder/generation/binationalFrame.json \
  --strand PRIVATE/strand.json --coast PRIVATE/coastal.json \
  --elevation PRIVATE/elevation.json --receipt PRIVATE/joint-final/summary.json \
  --dem PRIVATE/south-bay-dem \
  --elevation-tool PINNED_658/scripts/gis/review-south-bay-elevation.py \
  --step 2 --output PRIVATE/new-width-2m
```

Measured summary SHA-256 (2 m)
`51322f52fc6c99e2eee9f035f398d12cde3cdc4047e3662cdd9132076e08fff0`;
(1 m)
`7022505e5a382554ab9164ea18349360678abcb273d250a3851f4c1b1e1821d4`.
Focused tests cover exact crossings/touch, parallel and degenerate
edges, tiny polygons and holes, cached boundary coverage, source
bends/fractional length, overlapping holds, grouped continuity, DEM
stencil, full synthetic audit and genuine coastal edges. No game,
native, device, staging or physical clearance claim.

## Next independent evidence gate (not geometry admission)

1. Resolve the wetland-only holds by **local source comparison**, not
   blanket wetland deletion. Review the [NOAA CUSP shoreline catalog](https://shoreline.noaa.gov/cusp.html)
   and exact feature-level source metadata, accuracy, date, datum,
   and terms before any new private fetch; geographic shoreline
   proxy is not a pavement survey: feature sources vary in accuracy,
   the horizontal reference is NAD83, and some water-under-structure
   features are absent. Confirm relevant coastal source
   coverage and [NOAA VDatum](https://vdatum.noaa.gov/) spatial
   transformation applicability/uncertainty; do not assume a single
   station transforms Pacific, bay and river water levels. Separate
   tidal and freshwater masks; no unreviewed lake/river expansion.
2. Identify real structures from authoritative records. The
   [Caltrans bridge inventory](https://caltrans-gis.dot.ca.gov/arcgis/rest/services/CHhighway/State_Highway_Bridges/FeatureServer/0) is a
   locator/inventory, not surveyed deck elevations. Obtain actual
   structure alignment, deck survey or classed lidar deck evidence
   (see [USGS LidarExplorer](https://apps.nationalmap.gov/lidar-explorer/))
   and its quality/datum. The [USGS DEM surface specifications](https://www.usgs.gov/ngp-standards-and-specifications/lidar-base-specification-digital-elevation-model-surface)
   bare-earth surface is ground, including beneath bridges, not
   evidence of deck height. Resolve physical vehicle envelopes,
   vertical separation and approach transitions using the existing
   road contracts; if not supported, hold the individual segment.
3. Keep all genuine local street circuits and parking/access; do not
   change #656 or freeway movement mapping here. For each independent
   road pilot, reconcile its exact stable IDs and directional source
   width before native source-to-derived geometry. No guessed joins,
   surveyed-deck substitution, density-based freeway removal, or
   merge/deploy/save operation.
