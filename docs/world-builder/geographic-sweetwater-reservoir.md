# Sweetwater Reservoir — freshwater datum and eastern source limits

Dec 16, 2026 PT. Inactive M12 in #660, parent
`7e348061b8e6fe116c8e906d6e2879d48850930f`, geographic parent
#655 `cbdf2686b0f577cbcf2bdeb2a9485da5724798b8`, world
#638 `8936913b77ce71f693213561c2d261402719a2d1`.
This is a new eastern geography source window outside the
M8 Sweetwater/SR54 scope and M11 crossing probes. It does not
undertake #542/#631 native road return, #547 urban authoring,
Bay Loop or #626 streaming. See [M11 structure evidence](geographic-i805-sr54-structure-crossings.md)
and [integration gate](geographic-integration-gate.md).

## Sources and terms

Re-reviewed [USGS 3DHP distribution/licence](https://data.usgs.gov/datacatalog/data/USGS%3A4e10157a-e4fd-41bf-aff0-6c537d7efbdf),
[legacy NHD retirement](https://www.usgs.gov/national-hydrography/access-national-hydrography-products),
[3DEP DEM surface treatment](https://www.usgs.gov/ngp-standards-and-specifications/lidar-base-specification-digital-elevation-model-surface),
[SanGIS terms](https://gis.sangis.org/Documents/documents/SanGIS%20Legal%20Notice.pdf)
and [SANDAG terms](https://opendata.sandag.org/stories/s/Data-Terms-of-Use/gt4z-srr7/)
before acquiring source geometry. Read the public
[Sweetwater Authority report, appendix p. 27](https://www.sweetwater.org/DocumentCenter/View/4737/SWA-Dam-Safety-Assessment-and-Reservoir-Storm-Modeling?bidId=#page=27)
for the explicitly dated freshwater elevation facts only.
No right to redistribute the report, mapping extracts,
coordinates, derived geometry or other third-party data
is assumed. The private report is exactly 4,214,564 bytes,
SHA-256 `26221654f135ffea4ea7ee21e8b1e81f230b8a9bf0b19a7a322d5d7d11df8dab`;
verified 27 pages, extract p.27 privately with Poppler.
No report pages or private GIS assets committed.

Use the official [GNIS identity 273984](https://edits.nationalmap.gov/apps/gaz-domestic/public/search/names/273984)
for Sweetwater Reservoir, San Diego County. Query exact GNIS ID
in both 3DHP and legacy NHD with explicit WGS84 2D output,
unique provider feature identities, exact counts and post-fetch
ID set. Derive the new bounded study from the complete source
polygon union + 64 game-m adjacent analysis margin
(no buffering into water). Requery all six hydrographic and
both all-class transport layers using a further 24 game-m
source-query padding. The named feature records and geometry
match exactly across the name and spatial queries. All 31
private intake files have exact pins; replace neither data nor
metadata silently. Coordinate transformation and aggregation
are documented; no survey accuracy or endorsement claimed.

## Named source shoreline and surrounding hydrography

| Named source | Features | Feature record date | Projected area game-m² | Source-reported area km² |
| --- | ---: | --- | ---: | ---: |
| 3DHP Lake | 1 | 2023-09-14 | 43,364.354641 | 2.78679368 |
| NHD Lake/Pond | 1 | 2021-03-23 | 43,364.354160 | 2.78679368 |

Both polygons have around 1,927.894 game m of boundary;
common area 43,364.350662 game-m², symmetric difference
**0.0074775 game-m²**. These are numerical geometry/source
schema results, not two independent surveys. 3DHP reports
workunit NHD, not new EDH; the local EDH workunit query has
zero records.

NHD FTYPE 390 / FCODE **39012** identifies a perennial
lake/pond at spillway stage per the
[USGS feature-domain definition](https://www.usgs.gov/ngp-standards-and-specifications/national-hydrography-dataset-nhd-data-dictionary-feature-domains).
The raw legacy ELEVATION field is 241; the cited
[feature-class dictionary](https://www.usgs.gov/ngp-standards-and-specifications/national-hydrography-dataset-nhd-data-dictionary-feature-classes)
describes a generic distance from a datum. No metadata tied to
this particular field confirms its numeric unit and vertical
datum, so do not convert that field into Y. By contrast, the
Authority report explicitly gives NAVD88 feet. Neither a
feature currency date nor a spillway-stage class proves that
the polygon was surveyed at a particular freshwater observation.

| Other bounded source query | Features |
| --- | ---: |
| 3DHP flowline | 86 |
| 3DHP waterbody | 10 |
| EDH workunit | 0 |
| NHD flowline | 86 |
| NHD area | 1 |
| NHD waterbody | 10 |

Primary hydrographic polygon union 44,753.343 game-m²;
legacy union 44,820.571 game-m², legacy nonmarsh-only
67.233 game-m², zero mapped legacy marsh area in this scope.
This is not a wetland/habitat clearance. Primary and legacy
flowline lengths 4,749.901 game m each within the study;
numerical near agreement (all primary line length within
0.01 game m of legacy) is not river width, deep water,
independent confirmation or permission to add water.

## Freshwater stage separated from coastal datum

The Authority's p.27 table explicitly labels elevations
NAVD88. Parse its Sweetwater column with feet units and
dates, rather than interpreting older unspecified-MSL or
NGVD29 values as NAVD88. Use the exact international foot
(0.3048 m) and unchanged numerical land origin
`Y = (NAVD88_m - 0.765) * 0.125`.

| Source stage reference | NAVD88 feet | NAVD88 real m | Diagnostic natural Y game m |
| --- | ---: | ---: | ---: |
| Observed 1998-02-03 | 199.53 | 60.816744 | 7.506468 |
| Observed 2026-08-03 | 224.54 | 68.439792 | 8.459349 |
| Spillway-stage reference (not a dated observation) | 242.60 | 73.944480 | 9.147435 |

These values are **not** a selected game reservoir level
or current observation. The NOAA station 9410170 +0.765
NAVD88 MSL offset is a numerical origin, not local
freshwater level. Upstream M8 VDatum had no tidal coverage;
no tide is extrapolated here. Dates of the named feature
records, dated stage, and actual sampled DEM are not
matched; USGS DEM catalogue includes multiple source dates,
not an acquisition timestamp for each exported/resampled cell.
No structural scale or vehicle clearance follows from
a natural terrain conversion.

## Existing raster and source shoreline probe

Read the exact pinned #658 10-m nominal WGS84 NAVD88
raster, unchanged grid and catalogue, using GDAL then
the published terrain sampler. Sample actual native
pixel-center lattice in the source study; extend the
lattice only for counting missing centers, with no fabricated
heights. Use closed exact primary/legacy polygon tests.
Adjacent 8 game-m near-shore ring is a diagnostic selection,
not a setback or water buffer. On the exact primary boundary
use arclength midpoint samples at nominal 1 game-m spacing
(including inner rings); compare independently sampled
DEM on the two 1.25 game-m-offset sides only when one lies
inside the primary and the other outside both source polygons.
Hold ambiguous sides and unsupported stencils.

| Actual diagnostic | Probes | Valid existing raster | Unsupported |
| --- | ---: | ---: | ---: |
| Whole study native centers | 187,920 | 132,435 | 55,485 |
| Named polygon union centers | 28,563 | 24,754 | 3,809 |
| Outside both named polygons within 8 game m | 9,374 | 7,300 | 2,074 |
| Primary boundary interpolated | 1,929 | 1,435 | 494 |

**22,565/24,754** valid named-polygon pixels (91.16%) have
the exact stored NAVD88 height 67.75 real m. That is
direct evidence of an extensive flat exported surface; do
not treat it as a measured bed, infer depths by subtracting
the 2026 stage, or interpolate the missing eastern raster.
Median named-polygon DEM minus the Aug 3 2026 observed stage
is -0.689792 real m; 24,351/24,754 samples lie below that
different-date stage. Even 273/7,300 valid nearby outside
samples are below the same stage. Neither denotes inundation
or water depth (no connected-water, stage-date or bathymetry
model). The source dataset might have hydroflattening and
dates/resolution differ; no bathymetry acquired.

Valid boundary samples median 68.635142 NAVD88 real m;
median DEM minus the dated Aug 2026 stage +0.195350
(5th/95th -0.577787 / +1.614527). 1,914 unambiguous
geometric side pairs; 15 held, 1,430 have both valid DEM
stencils. Outside-minus-inside median +1.599395 real m
(range -3.955482 to +9.305562). 1,169 of these pairs
bracket the observed Aug 2026 numerical stage, without
a date-matched shoreline. Only 26 bracket the spillway
reference; zero bracket the 1998 observation. No candidate
waterline is shifted or created from these differences.

## Admission blocker measured against exact prior inputs

The named reservoir union lies **entirely outside** the
published #657/M1 coastal mask domain. In addition, 5,866.462
of its 43,364.358 game-m² (13.53%) is outside the existing
#658 interpolation footprint. The source-derived neighborhood
is 284,558.670 game-m²: 282,555.353 (99.30%) outside
the coastal mask's rectangular domain, 84,275.017 (29.62%)
outside the current DEM interpolation footprint.
A rectangular domain only establishes potential coverage,
not valid coast/land, source stencils or engineering suitability.
This is a new scope blocker, not a candidate terrain seam
pass. Do not extrapolate, stretch or shift the existing
raster/mask or treat everything outside water polygons as
verified land. No mixed-grid land/water mesh emitted.

Preserved all-class road and bikeway source queries; 573
maintained road paths and 48 mapped bikeway paths intersect
the unpadded study (10,040.872 and 1,018.289 game m of
unioned centerline respectively). None contacts the named
reservoir polygon in plan. That observation is not an
inventory of parking, parcel access, structures, wetlands,
legal roads, traffic or verified race-fit; no street-density
or race-route pruning. Caltrans/other built-structure and
land/habitat context beyond the earlier coastal scope
requires separate complete coverage before any geometry
admission. This source-only evidence does not alter road
width, deck, ramp or physical clearance holds.

## Reproduce and verify

Obtain the official public report privately and verify length
and hash above; **do not redistribute**. Use the unchanged
#658 DEM, catalogue, NOAA datum, M1 coastal plan/summary and
pinned #658 elevation tool. Private source intake: Python
NumPy, Shapely 2.2.0 and existing fetch tools; evaluation also
requires GDAL CLI, Poppler pdftotext, Matplotlib, and the prior
GIS suite's dependencies.

```sh
python scripts/gis/fetch-sweetwater-reservoir.py --terms-reviewed \
 --frame frontend/src/worldBuilder/generation/binationalFrame.json \
 --elevation-tool PINNED_658/scripts/gis/review-south-bay-elevation.py \
 --output PRIVATE/new-reservoir-sources
TMPDIR=PRIVATE/tmp PYTHONPATH=PRIVATE/python python scripts/gis/review-sweetwater-reservoir.py \
 --frame frontend/src/worldBuilder/generation/binationalFrame.json \
 --elevation-tool PINNED_658/scripts/gis/review-south-bay-elevation.py \
 --dem PRIVATE/elevation-agent --source PRIVATE/new-reservoir-sources \
 --authority-pdf PRIVATE/authority-stage.pdf --coast PRIVATE/m1/coastal.json \
 --m1-summary PRIVATE/m1/validation/summary.json --output PRIVATE/new-reservoir-review
PYTHONPATH=PRIVATE/python python -m unittest discover -s scripts/gis -v
git diff --check
```

104 local GIS tests pass (9 new), including exact GNIS
identity and count/ID stability, explicit date/datum/unit,
no unsupported raster fill, boundary pair screening,
domain failure and access/transport holds.
Actual two-panel private overlay reviewed: authentic source
shore/flowlines, road/bike references, existing raster
limit and coastal domain limit, unsupported boundary probes
and dated numerical stage comparisons. Final summary SHA-256
`2d85f2a251dfb3f626ebe78e4239836302ec0aa9a344dbc2efdee7fdc86e8d76`;
private overlay SHA-256
`16ed88a2458a7a2b402f6d40195b81188ff086655535ca504bd3ed387721cbef`.
Raw data, source coordinates, actual plot, PDF and private
receipts remain outside the checkout in temporary storage
(persistent workspace disk full).

Next independent source gate: acquire a permitted, exact
same-frame eastward NAVD88 DEM extension with actual overlap
against #658 and measured pixel/stencil seam disagreement,
then establish a reviewed inland land/wetland/transport and
structure mask, separate from coastal tides and earlier
coastal-mask domain. Require a stage-specific source
shoreline and survey-quality depth data or hold the
water/bathymetry layer. No source expansion into unsupported
areas, no inference of bathymetry, no road/deck/join,
native/device test, staging, merge, live or save changes.
