# Point Loma and Coronado — inactive mixed-grid natural-ground pilot

Dec 16, 2026 PT. Review #660, following its transport hold at
`054ad44f2490e66dc8f785bcefaac71fb76d064a`; geographic parent #655
`cbdf2686b0f577cbcf2bdeb2a9485da5724798b8`, source world #638
`8936913b77ce71f693213561c2d261402719a2d1`. Rechecked child drafts
#656–#659 and existing author claims before starting. This is
offline source-bound terrain tessellation, not #626 streaming,
#542/#631 native vehicle contact/return or #547 street editing.
Read [integration gate](geographic-integration-gate.md),
[prior terrain and datum](geographic-coastal-terrain-seams.md)
and [Silver Strand transport hold](geographic-strand-transport-neighbors.md).
All previous road, structure, shoreline, access and parking holds remain.
Rechecked #626 at its new head `86503c9e20f57ed8567495596319bf04fd25bef1`;
its native readiness and reconnect work stays independent.

## Local source and datum evidence

Rechecked [SANDAG data terms](https://opendata.sandag.org/stories/s/Data-Terms-of-Use/gt4z-srr7/),
[SanGIS end-user notice](https://gis.sangis.org/Documents/documents/SanGIS%20Legal%20Notice.pdf),
[USGS 3DEP](https://www.usgs.gov/3d-elevation-program),
[NOAA CUSP](https://shoreline.noaa.gov/data/datasheets/cusp.html),
[NOAA VDatum](https://vdatum.noaa.gov/) and
[San Diego NOAA station datum](https://tidesandcurrents.noaa.gov/datums.html?id=9410170)
before retrieval. The regional road and bikeway sources include positional,
classification and access limitations, and CUSP has variable source
accuracy. The new bounded
[Roads_All](https://geo.sandag.org/server/rest/services/Hosted/Roads_All/FeatureServer/0)
and [Bikeways](https://geo.sandag.org/server/rest/services/Hosted/Bikeways/FeatureServer/0)
queries reuse M6's exact count, ID, complete feature and post-fetch
ID-set checks. They cover the entire 60-tile scope with 24 game-m
padding (961 roads; 132 bikeways: 4 class 1, 58 class 2, 70 class 3).
Do not use this data as survey-grade right-of-way, as-built cross
sections, legal access, or a reason to reduce genuine street circuits.
All extracts, private windows, derived triangles, overlays and coordinates
stay outside the checkout; only reusable code, tests and aggregate
receipts are published. No commercial files.

Keep the exact existing frame/origin and horizontal factor 0.125.
Natural land Y uses `(NAVD88_m - 0.765) * 0.125` as in the prior
pilot. USGS 10 m NAVD88 DEM, its catalogue and station datum are pinned
by digest. Station 9410170 MSL is 0.765 NAVD88 m and MHW is 1.388
NAVD88 m (1983–2001 epoch). Rechecked independent VDatum API probes
at the original CUSP vertices closest to the Point Loma and Coronado
shore trial windows (WGS84 to NAD83(2011) non-ballpark operation,
reported nominal horizontal accuracy 2 real m; retain original
metadata). NAVD88 zero was transformed to each tidal datum; negating
the output height gives the datum's NAVD88 reference height:

| Local probe | MHW (NAVD88 real m) | LMSL (NAVD88 real m) | Reported uncertainty (MHW / LMSL, real m) |
| --- | ---: | ---: | ---: |
| Point Loma | 1.337 | 0.767 | 0.093 / 0.091 |
| Coronado shore | 1.331 | 0.757 | 0.093 / 0.091 |

Maintain the prior 1.486 NAVD88 real-m sensitivity stencil threshold
(the prior M3 upper observation plus reported uncertainty exceeds the
new local upper 1.430 m). This conservative screen is not a spatial
water model, a flood guarantee, a survey uncertainty bound, or an
instruction to add water. No physical clearance is scaled by 0.125.
Neither source road Z nor bare-earth DEM establishes a deck, tunnel,
ramp or vehicle clearance; all such work stays held.

## Private mixed-grid method

First trial: 12 Point Loma, 12 Coronado inland and 12 Coronado
shore tiles; 24 contiguous additional Point Loma tiles examined
within the same complete source query rather than dropping negative
results. 60 total 32 x 32 game-m tiles, alternating 2 and 4 game-m
cells (30 tiles each). Screen every closed cell against the existing
M1 exact land mask, wetland reference, valid USGS interpolation
stencil and high-water checks; expand the CUSP shore-line sensitivity
by its source-reported accuracy on top of the prior 2.500539 game-m
mask margin. Hold roads and bikeways within 12 game m plus that same
margin (14.500539 game m), conservatively intersecting an expanded
cell box with full source segments. This is a *review reserve*,
not inferred street width, engineering setback or vehicle clearance.
Hold the source Caltrans inventory locator proximity at 20 game m
(not structure geometry). Parking, property, structure footprints
and actual access are not established by these masks.

For supported cells only, build clockwise XZ upward triangles.
At a coarse/fine boundary, subdivide coarse boundary edges at the
matching fine vertex and sample the real DEM independently at the
same XZ. A coarse perimeter fan uses its independently sampled
center; never interpolate a shared midpoint from coarse endpoints,
bridge a held cell, create skirts, alter the coastline or flatten
a roadway. Read back serialized triangles and verify cell coverage,
winding, finite heights, unique shared heights, and edge incidence.
These are offline candidate meshes; they are not installed, do not
establish contact or navigation, and do not modify any game source.

## Actual source-derived result

| Scope | Cells | Eligible | Held | Triangles |
| --- | ---: | ---: | ---: | ---: |
| Point Loma initial and extension | 5,760 | 42 | 5,718 | 91 |
| Coronado inland | 1,920 | 0 | 1,920 | 0 |
| Coronado shore | 1,920 | 0 | 1,920 | 0 |
| All | 9,600 | 42 | 9,558 | 91 |

5 Point Loma tiles contain inactive geometry, 264 game-m² total
(34 fine cells / 136 game-m² and 8 coarse cells / 128 game-m²).
Y range 7.0169–11.8502 game m. Hold categories are not mutually
exclusive: competing road 6,481, bikeway 3,726, coast/outside 2,639,
wetland 434, CUSP sensitivity 17, below local high water 4.
No additional datum-sensitivity-only holds. All Coronado candidates
are held; no shore fill or unauthorized road/parking deletion.
Readback: 91 upward triangles, area 264 exactly, 95 distinct XZ
vertices, maximum edge incidence 2. Independent centroid source
sampling differs from mesh interpolation by median 0.054437 and
max 0.284574 game m (fine max 0.195078, coarse max 0.284574).
This is interpolation error relative to the DEM, not absolute
survey accuracy, rideability or acceptance of a coarse collision LOD.

96 tile neighbor pairs, 1,536 seam half-edges. **One** eligible
coarse/fine half-edge (not a whole route or complete seam network)
has exact independent shared Y delta 0 game m; naïve unsplit coarse
midpoint would differ by 0.196557 game m. Other 1,535 half-edges
remain held (23 one-sided, 1,512 both held). The whole-window
private overlay and actual readback seam detail were inspected.
A separate numerical **ground-only control** which ignores
transport/structure exclusions permits 6,506 cell checks, 1,063
potential mixed half-edges and 536 distinct coarse midpoint
probes: naïve errors median 0.013946, p95 0.273017, max 0.797424
game m. It emits **no** geometry and supplies no authority to
clear any held cell. These errors explain why matching only
coarse endpoints is insufficient.

## Exact review and reproduction

Use the pinned earlier M1, M3, M6 receipts and the #658 source
elevation tool. Private source and DEM hashes are pinned in
`review-coastal-mixed-terrain.py`; a changed response needs a
new review, not a bypass of the check. Fresh source acquisition
requires reviewed terms and an empty private output outside the
checkout. The private 60-tile window configuration is part of the
local receipt, not a shipped layout.

```sh
python scripts/gis/fetch-coastal-terrain-neighbors.py --terms-reviewed \
  --frame frontend/src/worldBuilder/generation/binationalFrame.json \
  --windows PRIVATE/windows.json \
  --cusp PRIVATE/m3/sources/cusp-wgs84.geojson \
  --elevation-tool PINNED_658/scripts/gis/review-south-bay-elevation.py \
  --output PRIVATE/new-coastal-sources
python -m unittest discover -s scripts/gis -v
TMPDIR=PRIVATE/tmp python scripts/gis/review-coastal-mixed-terrain.py \
  --frame frontend/src/worldBuilder/generation/binationalFrame.json \
  --coast PRIVATE/m1/coastal.json --elevation PRIVATE/m1/elevation.json \
  --m1-summary PRIVATE/m1/validation/summary.json \
  --m3-summary PRIVATE/m3/validation/summary.json \
  --m6-summary PRIVATE/m6/validation/summary.json \
  --dem PRIVATE/elevation-agent \
  --elevation-tool PINNED_658/scripts/gis/review-south-bay-elevation.py \
  --prior-sources PRIVATE/m3/sources --sources PRIVATE/new-coastal-sources \
  --output PRIVATE/new-coastal-review
```

Use a private temporary directory with sufficient free space and
the source tools' existing Python/numpy/pyproj/GDAL/matplotlib
environment. 64 local GIS tests passed (10 new); mesh readback,
source identities and overlay inspection are separate evidence.
Summary SHA-256 `a130df79fe1b3ca56c8cf241d482048b842971e139c1f636e7ce2ca6cef9d739`;
private mesh SHA-256 `db68fbe3b650ad866bd32cb12786f5f608e16bf87850e8aed6fc9168c3a1b770`.
No native/device/staging or actual vehicle-contact test was run.
The candidate is not installed; no road or structure assigned.
No merge into #655/#638/main, deployment, live data, or save change.

Next independent geography gate: bounded Sweetwater adjoining
natural ground and authentic I-5/I-805/SR-54 source directional
topology/footprints outside the protected I-5/SR-905 native
return test. Treat river widening and lake expansion only as
separately reviewed fitting, preserve genuine access and circuits,
and require source structure elevations and physical clearance
before road activation. The Coronado holdings require authenticated
transport/parking/property footprints and physical section evidence.
