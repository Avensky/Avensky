# Sweetwater River: I-5 crossing source evidence, I-805 tile intake

Dec 16, 2026 PT. Inactive follow-up in #660, parent
`22fcb3d8e434c07f8659ec4b0267a1d92d50a5b1` (M8),
#655 `cbdf2686b0f577cbcf2bdeb2a9485da5724798b8`,
shared world #638 `8936913b77ce71f693213561c2d261402719a2d1`.
No installed geography changes; no native return replay or duplicate
#542/#631 tests, #547 authoring or #626 residency work.
See [M8 hydrographic and directed freeway review](geographic-sweetwater-hydrology-freeway-gate.md).

## Recovery and source intake

The M9 runner timed out during the LAZ transfer. The volatile
checkout and M8 private receipts were lost; a new isolated checkout
was fetched at the exact last M8 source tree
`d44cc5dc6958c0fa8932c87c7f3bf74c00d0fae9`.
Previously retained M1, M3, M7 and #658 bare-earth inputs were
read-only, checked against the published hashes. Do not call these
new terrain-mesh checks: M8 private mesh and overlay are not
recovered by this milestone.

Re-reviewed [SanGIS notice](https://gis.sangis.org/Documents/documents/SanGIS%20Legal%20Notice.pdf)
and [SANDAG terms](https://opendata.sandag.org/stories/s/Data-Terms-of-Use/gt4z-srr7/),
[USGS 3DHP](https://data.usgs.gov/datacatalog/data/USGS%3A4e10157a-e4fd-41bf-aff0-6c537d7efbdf),
[legacy NHD](https://www.usgs.gov/national-hydrography/national-hydrography-dataset),
[NOAA VDatum limitations](https://vdatum.noaa.gov/docs/faqs.html),
[USGS attribution guidance](https://www.usgs.gov/centers/eros/data-citation/)
and [USGS bridge DEM treatment](https://www.usgs.gov/ngp-standards-and-specifications/lidar-base-specification-digital-elevation-model-surface)
before private retrieval. All source extracts and visualizations
stay private, including the provider index, exact locator locations,
LAZ bytes and decoded points. Source observations only; no survey
accuracy, warranty, endorsement or derived asset redistribution.

Regenerated the M8 bounded source files with the original published
fetch tool and recovered exact scope hash. Two legacy metadata
records differ in bytes from the M8 pins (old metadata copies are
unavailable for bytewise diff). Their current layer identities,
geometry types, USGS credit, OID and feature-code field types were
rechecked; exact legacy flowline and polygon feature and query
digests agree with M8. Pin the re-reviewed metadata in this tool,
not in the historical M8 receipt:

- Legacy flow layer: `70e97ec280f9aa7a9977ea612be7b0625741b1c2344e6dd1a612c0d7afc62ec7`
- Legacy waterbody layer: `b17f5409bef2d18edf20edcea82e0751d25659e2215063dc7d74bd3500d00ce2`

The [Caltrans State Highway Bridges](https://caltrans-gis.dot.ca.gov/arcgis/rest/services/CHhighway/State_Highway_Bridges/FeatureServer/0)
2024 inventory is point geometry, not footprints, legal access or
as-built profiles. The M3 exact private bridge layer and extract
distinguish the I-5 northbound and southbound Sweetwater River
bridges from the separately named Sweetwater Channel bike path.
The layer's length and width fields lack explicit units, and it
does not provide deck levels, soffits or clearances; fields are
diagnostic only and are not used to size geometry.

M9 previously identified TNM item
`6aa357da1ba49ba2943a90d1` for tile 11SMS490612 (38,982,457
bytes). M10 reacquired its [official exact metadata](https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/LPC/Projects/CA_SanDiegoCo_D24/CA_SanDiegoCo_2_D24/metadata/USGS_LPC_CA_SanDiegoCo_D24_11SMS490612.xml),
matching the M9 hash, size, title and native datum.
ScienceBase's direct item request returned 403; the old TNM catalog
copy is unavailable. Do not infer a grid tile from a name.
Independently acquired the actual four-component project tile index
from the USGS
[project directory](https://prd-tnm.s3.amazonaws.com/index.html?prefix=StagedProducts/Elevation/metadata/CA_SanDiegoCo_D24/CA_SanDiegoCo_2_D24/spatial_metadata/USGS/).
Verified the provider object lengths, component hashes, EPSG:6340
native SRS, polygon identities and work unit 301182. Its polygon
covers all three 100-real-m probe bounding squares. Extent evidence
alone is not complete point coverage.

The **next independent I-805/SR-54** study identifies five named
river and highway-separation inventory locators. Actual tile-index
geometry selects precisely two tiles, whose union covers all five
100-real-m probe bounding squares. This is a new source intake
result, not a deck association, ramp join or construction approval.

| Tile | Expected LAZ bytes | Metadata SHA-256 |
| --- | ---: | --- |
| [11SMS492613](https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/LPC/Projects/CA_SanDiegoCo_D24/CA_SanDiegoCo_2_D24/metadata/USGS_LPC_CA_SanDiegoCo_D24_11SMS492613.xml) | 52,656,359 | `1255408ed99c12b3afe31b0fee9f7bd1c22b3cbf1d99b3f606b2e73e64db06d8` |
| [11SMS493613](https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/LPC/Projects/CA_SanDiegoCo_D24/CA_SanDiegoCo_2_D24/metadata/USGS_LPC_CA_SanDiegoCo_D24_11SMS493613.xml) | 56,894,748 | `cfdace63f20ba952718b93e43dcad1f753d93c8a32b95bdcdeb07476853d3f36` |

The actual metadata identifies NAD83(2011)/UTM 11N, NAVD88
metres, temporal limitations and use constraints. These two LAZ
files are **not decoded in this review**; no physical I-805
geometry or relative height assigned. The next review must
check their headers, point counts, overlapping/adjacent boundary,
exact directed road edges and competing structure associations.

## Actual complete I-5 point cloud and source seam observations

The regenerated source record matches **28/30** exact M8 file
hashes; both exceptions are the two explicitly re-reviewed metadata
files above. All 3DHP/NHD feature, Roads_All/Bikeways, query, scope,
NOAA result and probe-selection bytes match. This checks restored
source inputs, not a reconstructed M8 land mesh.

Downloaded the complete I-5 LAZ from the exact metadata's distribution
URL. Actual byte length **38,982,457**; SHA-256
`bd7e45d1e3c9da6519ee396c03870df569dabc0064974cfd9b4532946aa247d3`.
Actual LAS header: compressed 1.4, point format 6, coordinate
quantization 0.01 real m, compound EPSG:6340 / EPSG:5703.
The horizontal-only NAD83(2011)/WGS84 PROJ operation reports nominal
2-real-m accuracy in each direction. Z stays in its NAVD88 metre
coordinates; coordinate quantization is not survey accuracy.

| Actual decoded class | Tile points |
| --- | ---: |
| 1 (unclassified) | 7,613,672 |
| 2 (ground) | 2,163,041 |
| 7 (low noise) | 1,329 |
| 9 (water) | 98,407 |
| 17 (bridge-deck classification) | 345,599 |
| 18 (high noise) | 3 |
| 20 (ignored ground) | 16,769 |
| Total | 10,238,820 |

Full tiled decode matches the point count in the actual header.
1,332 withheld noise returns, no synthetic or overlap flags.
Three 100-real-m circles about the exact inventory points are within
the actual XY return bounding extent and the index polygon. In their
union, no point is counted twice by overlapping locator queries.
374 of 384 complete interior 10-real-m cells contain any non-withheld,
non-synthetic return; ten lack such evidence. This is not full
continuous coverage or a closed surveyed surface.

The private three-panel overlay compares class 2, 9 and 17 returns
on one common NAVD88 colour scale with original source roads,
mapped bikeways, primary hydrographic and legacy marsh boundaries
and point inventory locators. It shows distinct elevated structures
crossing in plan. It was inspected after final generation; the
apparent overlap does not create a navigable or legal connection.

| Selected class | Points in union | Within 5 real m of any maintained road/bike reference | Distinct nearest name/class group by heuristic | Ambiguous near centre | Over primary polygon |
| --- | ---: | ---: | ---: | ---: | ---: |
| 2 | 66,869 | 13,306 | 10,925 | 2,381 | 1,004 |
| 9 | 9,608 | 192 | 188 | 4 | 8,960 |
| 17 | 88,094 | 50,951 | 39,491 | 11,460 | 54,558 |

These are **source reference proximity diagnostics**, not lane
footprints. Exact source segments are retained (not endpoint chords).
Seven distinct maintained road/bike name/class groups compete.
A return counts as distinct-nearest only when within 5 real m
(0.625 game m) and its next group is strictly more than 4 real m
farther away. Neither threshold is surveying tolerance, width,
an assigned deck or route. Grouped names can span multiple edges.
The exact #659 directed mainline source features were reconstructed
from the four pinned source classes; 4/4 NB and 4/4 SB local edge
occurrences match the refreshed all-class feature identities,
directed endpoints, relative levels and full XZ geometry.
The named SB/NB inventory point distances to their respective source
mainline references are 9.480 and 13.886 real m; the two centre
references contact the primary water polygon over 12.026 and
12.028 game m. The separate bike locator is 1.735 real m from the
nearest mapped bikeway. These are not surveyed offsets or span
lengths. All source paths and access remain unmodified.

### Positive evidence of multiple elevations, even within XY proximity

At the nominal 1-real-m equivalent game-XZ grid (0.125 game m
per cell), require at least four classified returns in a cell.
Flag maximum-minus-minimum elevation of at least 2 real m as
a diagnostic spread, never a physical clearance or separate
deck assignment. This test directly measures overlapping height
observations rather than inferring them from the source node levels.

| Class | Eligible cells | Spread at least 2 real m | Largest observed spread, real m |
| --- | ---: | ---: | ---: |
| Ground 2 | 7,991 | 0 | 1.53 |
| Water 9 | 719 | 0 | 0.17 |
| Deck 17 | 8,890 | 746 | 17.49 |

Even the distinct-nearest class 17 subsets are vertically mixed.
For NB and SB proximity subsets, respectively, 54/816 and 66/664
eligible cells have spread at least 2 real m, with maximum spans
15.72 and 16.74 real m. The separate bikeway-proximity subset has
68/454 such cells and 14.85 real-m maximum span. Do not select a
global median or maximum as the correct surface. Some class 17
returns may be from a crossing structure over the nearer reference.
These results disallow an automatic single-height deck fit from
XY association or source labels alone.

## Datum and physical geometry remain distinct

All paired point/DEM comparison values are real NAVD88 metres.
The retained #658 raster and NOAA station 9410170 receipt match
the reviewed hashes. Numerical natural terrain origin:
`Y=(NAVD88_m - 0.765)*0.125`; unchanged origin, horizontal factor
0.125, candidate natural vertical factor 0.125, installed 0.28
unchanged. The restored lower-reach VDatum results are MHW 1.379
(±0.093 reported) and LMSL 0.726 (±0.091) real m NAVD88;
upper-reach conversion remains unsupported, not zero. The prior
land screen remains 1.486 NAVD88 real m. The water returns are
time-of-acquisition observations rather than tides, river stage,
bed elevations or bathymetry.

All 164,571 selected class 2/9/17 points have valid interpolated
raster samples. Median point-minus-bare-earth difference for class
2 is -0.00238 real m (5th/95th -0.905 / +0.629); for class 17 it is
12.015 real m (5th/95th 2.800 / 22.700), maximum 23.675.
The raw class 17 elevation range is 5.49–23.72 real m NAVD88.
Applying the natural-land scale to the paired difference alone
would yield median 1.502 game m, **not** a physical opening.
The different source dates/resolution and USGS interpolated
bare earth beneath bridges mean neither these differences nor
top-of-deck returns are direct underside, floor, structural
thickness or measured clearance.

Vehicle dimensions, roadway widths and structural clearance
remain physical game metres. Source `roadScale.mjs` still
requires 20.6 game m nominal four-lane/shoulder width, 27.9
with two additional lanes. Opposing and ramp-width overlaps
from M8 remain held. Do not scale vehicle clearance by 0.125,
create a road surface at a class-2 or class-17 median, turn the
bike access into a racing shortcut or fit a false ramp connection.
Do not expand Sweetwater or assign water geometry. No fit is
admitted until tied structure-specific deck/soffit/approach
evidence, widths, stable IDs and source/gameplay contracts
can be separated and independently checked.

## Reproduce source-only and private

Use the earlier M8 fetch command and original private scope
hash, requiring all source data and current reviewed metadata
pins. Fetch the exact official metadata and index from the linked
project directories, retaining the four shapefile components
with their original names. The I-5 metadata distribution
URL identifies its LAZ; check length and SHA before decode.
Retain the two next-step metadata files privately as
`11SMS492613-meta.xml` and `11SMS493613-meta.xml`.
Use Python with NumPy, GDAL CLI, Matplotlib, Shapely 2.2.0,
pyproj 3.8.0, laspy 2.7.0, lazrs 0.9.0.

```sh
TMPDIR=PRIVATE/tmp PYTHONPATH=PRIVATE/python python scripts/gis/review-sweetwater-structure-crossing.py \
 --frame frontend/src/worldBuilder/generation/binationalFrame.json \
 --elevation-tool PINNED_658/scripts/gis/review-south-bay-elevation.py \
 --freeway-tool PINNED_659/scripts/gis/review-freeway-alignments.py \
 --freeway PRIVATE/m1/freeway.json --freeway-source PRIVATE/m1/freeway-source \
 --dem PRIVATE/elevation-agent --m8-sources PRIVATE/restored-m8-sources \
 --prior-sources PRIVATE/m3/sources --tile-index PRIVATE/index-and-next-metadata \
 --tile PRIVATE/i5.laz --tile-metadata PRIVATE/i5-meta.xml \
 --output PRIVATE/new-crossing-review
PYTHONPATH=PRIVATE/python python -m unittest discover -s scripts/gis -v
git diff --check
```

86 local GIS tests passed (10 new), including competing exact
source-edge proximity, true locator identity, withheld geometric
index gaps/wrong CRS, empty class evidence, raster discrepancy
as diagnostic only, separate hydro reserves, mixed vertical
spread and incomplete coverage. Actual private summary SHA-256
`ac968be5bede38b1ec048ca4ebc4f06b2ccd0018f5b9ca7c652933e05847d0ad`;
private overlay SHA-256
`aab622dca06d43182cfcf9aeec837d7a3ea6dda31a023cd99c244fa39b50c4a2`.
Persistent local disk is full; private regenerated evidence is
in access-restricted temporary storage and may require regeneration
after reconnect. No raw data, plot or derived geometry committed.

Next: on I-805/SR-54 decode the two verified index tiles privately
after their terms and hashes are rechecked; handle tile boundaries
and competing stacked observations, source-specific bridge records
and physical clearances without guessing. The Sweetwater I-5
actual source review passes, not the geometry admission gate.
No road, water, structure, navigation, collision, shared draft/main,
live/save, staging, native/device or release change.
