# Inactive geographic terrain seam pilot — 2026-12-15 PT

This is an isolated child of #655, on the source-only review head
`cbdf2686b0f577cbcf2bdeb2a9485da5724798b8`, shared-world draft #638
`8936913b77ce71f693213561c2d261402719a2d1`. The installed
`binational_practice` origin, horizontal 0.125 factor, vertical 0.28,
saved identities and all generated game artifacts remain untouched.
The candidate uses natural terrain vertical 0.125, not a global
height edit. No road, deck, collider, navigation, water bed or native
admission is emitted. No merge or deployment is authorized here.

## Reconcile actual child schemas / source permissions

Reviewed the current PR discussions, heads and AGENTS.md before work.
Pinned source-only child revisions:

| PR | Tool revision |
| --- | --- |
| #657 coast | `5e288c715a68d32286df3f2319b25d61ad7a9c04` |
| #658 elevations | `3c5fb96a0a164ae0a93c93029b5302e35b27b88a` |
| #659 directional freeways | `f86f5d7cf8208ecf72860424c5de4ceab2f71124` |
| #656 local streets | `f5f3269c47fbce4fcd6b94d84228ce2e7db52976` |

The archived preliminary freeway JSON lacked the published
`widthDiagnostics` and one of the four class receipts. Do not reuse it
or combine separate provider node namespaces. The older #655
`Roads_Freeway` and `Roads_Highway` source files are deliberately used
only for the legacy cross-section/strand audit and the matching #658
terrain profiles; they are not substitute files for #659. The directed
candidate uses the four Roads_All queries from **one** service and its
published schema; source ID counts and unique sets were checked before
and after batched retrieval. Fresh private results were 859 freeway,
57 highway, 772 transitions and 1,305 on/off-ramp records; 26 withheld
non-maintained; 32/48 candidate ramp movements and 34/47 existing
section references reproduced. The other 16 and 13 are still held.

Source terms reviewed Dec 15, 2026:
[SANDAG data terms](https://opendata.sandag.org/stories/s/Data-Terms-of-Use/gt4z-srr7/),
[SanGIS end-user notice](https://gis.sangis.org/Documents/documents/SanGIS%20Legal%20Notice.pdf),
[FWS NWI data limitations](https://www.fws.gov/program/national-wetlands-inventory/data-download),
[USGS 3DEP](https://www.usgs.gov/3d-elevation-program) and
[NOAA local tide station](https://tidesandcurrents.noaa.gov/datums.html?id=9410170).
The local-only reference combines processed regional GIS, NHD, NWI and
USGS/NOAA source observations. Regional generalized geometry is not
an engineering survey, nor its own proof of sub-metre source accuracy.
Do not redistribute raw inputs or candidate geometry, including the
overlay, as repository files or public attachments. All new data,
mesh output, private specs and preview remain in a local review area;
only source code, tests and aggregate evidence are in this PR.

The joint tool verifies the exact frame and baseline, the inactive
candidate schemas, matching coastline/bay and elevation-audit hashes,
the directed candidate's four raw file hashes, and the native terrain
plan digest. The street output does not carry an origin or frame hash:
re-run its pinned tool with the pinned frame, private source/spec,
rather than admitting it solely on its scale field. The elevation
tool is also pinned by source SHA and checks the actual DEM and NOAA
receipt. The directed and original freeway exports have different
acquisition schemas and must never be compared as the same IDs.

## Vertical and geometric separation

USGS NAVD88 ground is converted to provisional local-MSL game height
by `Y=(NAVD88_m - 0.765)*0.125`. Station 9410170 (1983–2001 epoch)
gives MSL 0.765 m and MHW 1.388 m above NAVD88. This is an anchor for
the isolated land pilot, not a spatial tidal correction. Do not extend
it as verified MSL offshore, across the Pacific shore, into Mexico or
to inland waters. No ocean/estuary bed elevations are inferred.

Candidate tiles use independent 32-by-32 game-m squares on a common
integer lattice at 2 game-m intervals (six privately selected groups
of four neighboring tiles spanning the study domain). Each candidate
cell plus its shoreline/DEM stencil margin must lie strictly in source
land across **all** intervening vertex-event strips. Bay labels and
wetland ring boundaries/interiors, including small polygons wholly
inside a cell, hold cells; polygon holes remain distinguishable.
Every contributing DEM pixel must be valid and above local MHW.
No gap is interpolated, flattened or filled. The margin is 1.25 game m
plus one projected DEM pixel; it is a conservative review assumption,
not a survey uncertainty estimate. Wetland overlap is a hold, not
a mandate to remove an existing road or building.

Shared borders are not averaged: independently evaluated common
vertices must match at both ends of each eligible adjacent cell edge.
This only tests seam consistency on this review lattice (not native
streaming or arbitrary mixed-LOD seams). Separately, the old native
terrain plan's repeated exact XZ nodes are compared against the
source-candidate Y. Different-resolution border interpolation remains
an integration gate.

## Measured private results

- Re-generated #655 reference, #657 coast, #658 elevations and #656
  circuit from previously independently fetched source files and
  exact published tools. Coastal source: 3,594 bands, 0 unresolved,
  4,360 independent rows, maximum numerical source-boundary discrepancy
  2.3e-13 game m. The old-to-source discrepancy remains 3.980 median
  and 42.827 maximum game m across 541 screened land occurrences.
- 24 inactive terrain test squares, 6,144 possible cells: 4,777 eligible
  cells, **9,554 triangles**, 1,367 withheld (486 coast/outside and
  881 wetland). All 24 tiles contain supported triangles. Candidate Y
  range is 0.147–13.830 game m above the provisional local MSL anchor.
- Shared-border segments: **286 joined, 98 intentionally held**,
  maximum repeated candidate Y discrepancy **0 game m**.
- Existing native terrain plan: 901 sample occurrences, 767 distinct
  exact XZ points and 118 repeated point keys; 58 comparable repeated
  keys agree exactly; 60 held. This is duplicate-node evidence only.
- Private overlay shows source coastline, SR-75, directional freeway
  mainline references, actual local circuit and screened terrain tiles
  in the unchanged frame. No picture released.

Three-probe ground-only road screen at 2 game-m midpoint stations
(center and two ribbon edges; 12 m original Strand width, provisional
8 m street circuit, authored widths for mapped freeway sections):

| Corridor | Stations | All 3 dry ground | Held |
| --- | ---: | ---: | ---: |
| SR-75 | 773 | 267 | 506 |
| Coronado circuit | 251 | 251 | 0 |
| I-5 NB | 857 | 699 | 158 |
| I-5 SB | 854 | 675 | 179 |
| I-805 NB | 757 | 563 | 194 |
| I-805 SB | 881 | 636 | 245 |
| SR-54 EB | 415 | 374 | 41 |
| SR-54 WB | 417 | 386 | 31 |

The stricter SR-75 result (163 coast/outside, 379 wetland overlaps,
categories can overlap) does not contradict the parent 1 m outer
water-only screen of 204/1,545. These are different sampling intervals
and hold policies. The wetland data include generalized polygons and
the conservative buffer; they must be resolved by local evidence, not
by moving the source route or deleting existing access.

The refreshed directional width diagnostic still finds that 351/352
I-5, 343/343 I-805 and 80/101 SR-54 unambiguous cuts have opposing source
centerline separation smaller than summed nominal half-widths.
Do not activate these ribbons. SR-905, Coronado Bridge and all ramps
remain topology-only, with stable old-section mapping, width, access,
physical structure and elevation unverified. The three-probe test is
not a continuous footprint/corner/cross-section or clearance test.

## Reproduction

Obtain the four exact child scripts via their pinned revision (separate
worktrees or source-only exports). Use their documented private input
commands and keep the #655 original highway/freeway source names
separate from #659. New private acquisition helper:
`python scripts/gis/fetch-geographic-freeway-source.py PRIVATE/new-directed-source --terms-reviewed`.
It checks counts and unique ID sets, not snapshot atomicity if an
upstream feature changes without changing its ID. The measured
acquisition used an equivalent local batched-ID query and then the exact
published #659 tool. Recheck provider terms and completeness before
each refresh. The helper's own synthetic tests cover incomplete,
changed and duplicate/mismatched source IDs.

Run the parent #655 audit, #657 coastal builder, #658 elevations and
#659 directed source review per their documents. Run this integration
from a full or sparse checkout with the pinned native terrain plan:

```sh
python -m unittest discover -s scripts/gis -v
python scripts/gis/review-coastal-terrain-seams.py \
  --frame frontend/src/worldBuilder/generation/binationalFrame.json \
  --strand PRIVATE/strand.json --coast PRIVATE/coastal.json \
  --elevation PRIVATE/elevation.json --freeway PRIVATE/freeway.json \
  --freeway-source PRIVATE/directed-source --dem PRIVATE/south-bay-dem \
  --elevation-tool PINNED_658/scripts/gis/review-south-bay-elevation.py \
  --street-tool PINNED_656/scripts/gis/review-local-street-circuit.py \
  --street-source PRIVATE/coronado-local.geojson \
  --street-spec PRIVATE/coronado-pilot-spec.json \
  --windows PRIVATE/windows.json --output PRIVATE/new-joint-review
```

`windows.json` is a private selection of integer tile indices
(`{"tileSize":32,"step":2,"tiles":[[0,0],[1,0]]}` is only a schema
example, not the measured selection). The private measured selection
hash was
`00e7ef5e10a0317233de02f4f3949c7f719c7eb76f54cc2693d4208de966701d`.
The joint receipt binds its exact bytes and other private source
digests. DEM raster digest:
`16c1db537973767df78171d6ec6a80d180b33cb146eb49ad3865830fb2c88e45`.
The old audited terrain plan and source tool hashes are verified at
runtime; raw derived outputs are not committed.

Local 19 Python tests passed (10 new; 9 parent tests), private candidate
generated, all triangle windings checked, private overlay inspected.
Final private mesh SHA-256:
`56ae656b230b99a9f9928cd9ff8a8de83135c35c4939519fd8002a7569e2483a`.
Aggregate receipt SHA-256:
`098063b615a9ebe90557e2bed77d5132199ef229d7ef9f45d1f83bf267272c15`.
No native Rapier, drive, device, multiplayer, browser or staging test
was run. The review mesh is a deliberately incomplete local candidate,
not generated Avensky install geometry.

## Next bounded work and holds

1. Private exact local width-envelope study: group the SR-75 held
   stations into continuous stretches, separate coast vs wetland vs
   true structures, compare the minimum necessary local carriageway
   fit with physical lane/collision contracts and preserve source
   corridor and existing stable IDs. Obtain missing high-resolution
   shore, road-deck and structure evidence; no blanket fill, guessed
   elevation or undocumented lateral shift.
2. Reconcile spatial tidal datum and freshwater masks/bathymetry. Keep
   documented owner-reviewed river/lake expansions as a separate
   candidate override (none in this pilot).
3. Review individual genuine road section fits, full vehicle clearance,
   intersections, actual source ramp movements, tunnels, parking/parcel
   inventory and racing access with their respective owners. Keep #542
   road physics, #547 street authoring, #626 streaming and #631 Bay Loop
   regression work independent; no overlapping native replay.
4. Only when the source/physical constraints permit, build the native
   source-to-derived terrain, navigation and collision candidate in an
   isolated draft and perform revision-bound validation. No shared
   draft/main merge, staging or save changes.
