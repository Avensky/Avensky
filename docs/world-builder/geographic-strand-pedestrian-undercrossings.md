# Actual Silver Strand structure tile and pedestrian access — Dec 15, 2026 PT

Inactive follow-up to #660 at `c805534350f7d5f7c12e35e7b5725bc14ac22752`,
#655 `cbdf2686b0f577cbcf2bdeb2a9485da5724798b8` and shared draft #638
`8936913b77ce71f693213561c2d261402719a2d1`. The existing origin,
0.125 horizontal scale, 12 game-m two-way Strand ribbon, five stable
road identifiers and all installed geometry/navigation/collision
remain untouched. Candidate natural terrain vertical factor is 0.125,
not a physical structure or vehicle scale.

## Actual source intake

The preceding [source comparison](geographic-strand-source-evidence.md)
identified three held SR75 inventory locators whose catalogue
bounding boxes share one QL1 point cloud tile, and a fourth locator
in a different tile. The original linked tile metadata returned
403; the provider's own alternate project metadata directory
served the exact tile-specific FGDC record. Reviewed its
access/use constraints before acquisition: USGS data credit,
acknowledge modifications, no guarantees, temporal limitations and
no misrepresentation of endorsement. Also reviewed originating
[USGS use guidance](https://www.usgs.gov/faqs/are-usgs-reportspublications-copyrighted)
and the [project report](https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/metadata/CA_SanDiegoCo_D24/USGS_CA_SanDiegoCo_D24_Project_Report.pdf).
The tile-specific metadata SHA-256 is
`0a4d6f8a8eecc8d5ec73cec76e93caf94b6f8a629f3e5b2bef5a1b6780a3114f`.
No commercial or raw source file is published, including the LAZ,
any point extract, source GIS, exact locators and private plot.

Fetched the actual tile using its USGS TNM catalog downloadURL.
Byte count verified against catalog: 20,079,901. SHA-256:
`b01ee296bc850816fb33012d4da181e7d460f2c17d307332f26c6e5c426baab4`.
LAS signature, compression, version 1.4, point format 6, coordinate
scale 0.01 real m, WKT compound horizontal EPSG:6340 / vertical
EPSG:5703 were checked from the **actual header**. These are
NAD83(2011)/UTM 11N and NAVD88 metres; project GEOID18 noted in
the metadata. Coordinate quantization is not measured accuracy.
The prior source comparison receipt and private detail are also
exactly bound by hash. No new DEM or datum model was substituted.
The horizontal-only PROJ operation to WGS84 and inverse both use
the nominal NAD83(2011) conversion; reported operation accuracy 2
real m is not a surveyed locator tolerance. Z stays in its original
NAVD88 coordinates; no geoid conversion or road height assignment.

## Actual complete decoded tile

The complete LAZ file was parsed in chunks with laspy 2.7.0 and
lazrs 0.9.0; pyproj 3.8.0 provides horizontal conversion. Count
agrees with header: **5,303,116 points**. This is measured, not
inferred from the project classification scheme.

| Actual LAS class | Points |
| --- | ---: |
| 1 (unclassified) | 4,493,667 |
| 2 (ground) | 477,335 |
| 7 (low noise, withheld) | 2,035 |
| 9 (water) | 328,188 |
| 17 (bridge deck) | **0** |
| 18 (high noise, withheld) | 324 |
| 20 (ignored ground) | 1,567 |

2,359 withheld points (all class 7/18), no synthetic or overlap
flags. No class 17 points anywhere in this exact tile, despite
class 17 being described in the broader project report.
This neither disproves a structure nor establishes deck/floor
height from class 2 or unclassified returns.

Three exact locator query circles (40 real-m radius, all inside
the decoded tile's XY bounding extent) retained only non-withheld,
non-synthetic class 2 and class 17. Their real surface measurements
remain private. A 5 real-m (0.625 game-m) centerline proximity
probe to the original full source edges is an evidence aperture,
not a road width. It uses exact segment distances, not the chord
across source turns.

| Local evidence | Result |
| --- | ---: |
| Ground class 2 points in all three neighborhoods | 26,147 |
| Ground class 2 points within source-center proximity | 4,420 |
| Class 17 points in all three neighborhoods | 0 |
| Ground observed overall NAVD88 range | 1.02–6.24 real m |

Per-locator class 2 counts: 8,444, 8,672, 9,031. Source-center
proximity counts: 1,405, 1,494, 1,521. No deck or underside
surface assigned. The private three-panel overlay shows actual
sample returns, exact source path and the three locator points
with shared NAVD88 color scale. No extrapolation under the road.

## Resolve real access type; keep physical elevations held

The three held records are named Silver Strand PUC in the
[Caltrans inventory](https://caltrans-gis.dot.ca.gov/arcgis/rest/services/CHhighway/State_Highway_Bridges/FeatureServer/0).
[California Coastal Commission emergency-action documentation](https://documents.coastal.ca.gov/reports/2022/2/Th12/Th12-2-2022-report.pdf#page=30)
for Silver Strand State Beach identifies the group as three
pedestrian undercrossings, not elevated highway bridges. Official
[California State Parks description](https://www.parks.ca.gov/?page_id=654)
confirms the three below-highway pedestrian connections between
ocean-side parking and the bay-side park, with vehicle access
excluded from those tunnels and the bay-side park. It also
describes four large parking lots with approximately 1,000
vehicle spaces collectively. This is group-level identity and
access evidence, not an as-built drawing, present-day condition
or precise mapped portal/space count for the game.

**Gameplay implications:** these PUCs are genuine pedestrian
access, not candidate vehicle tunnels or racing shortcuts. Keep
parking and genuine street/racing access on the permitted road
side; no arbitrary access removal, marsh fill, widening,
fabricated bridge or fake ramp join. The terrain class audit is
consistent with inability of aerial lidar to establish subsurface
clearance. The USGS [DEM surface treatment specification](https://www.usgs.gov/ngp-standards-and-specifications/lidar-base-specification-digital-elevation-model-surface)
distinguishes bridges (removed from bare earth) and culverts
(road surface may remain); **do not assign a new structure class
from that rule alone**. The current tile has no measured class-17
deck support and cannot establish tunnel floor, roof underside,
portal grade, approach transition, physical vehicle clearance or
pedestrian collision. Neither terrain-height scaling nor applying
the provisional `(NAVD88 - 0.765)*0.125` game conversion supplies
those missing physical dimensions. Keep all three corresponding
road/structure holds pending actual cross sections/records.

## Reproduction and follow-up

From the preceding private source comparison, use the exact
permitted catalogue tile and exact metadata (review source terms
first). Python with pinned local packages (not installed in game
runtime):

```sh
python -m pip install --no-cache-dir --target PRIVATE/point-tools \
  laspy==2.7.0 lazrs==0.9.0 pyproj==3.8.0
python -m unittest discover -s scripts/gis -v
PYTHONPATH=PRIVATE/point-tools python scripts/gis/review-strand-structure-tile.py \
  --frame frontend/src/worldBuilder/generation/binationalFrame.json \
  --strand PRIVATE/m1/strand.json \
  --m3-summary PRIVATE/m3/validation/summary.json \
  --m3-detail PRIVATE/m3/validation/private-comparison.json \
  --bridge PRIVATE/m3/sources/bridge-private.geojson \
  --tile PRIVATE/held-locator-tile.laz \
  --tile-metadata PRIVATE/m3/sources/project-tile-metadata.xml \
  --elevation-tool PINNED_658/scripts/gis/review-south-bay-elevation.py \
  --output PRIVATE/new-structure-review
```

41 local GIS tests passed (4 new, 37 previous). All 5.3 million
points decoded and count reconciled; private class overlay
inspected. Receipt SHA-256
`132e05470a3eabe4cebb3d5f5a976fcd05b712ad6b54b26016a760a63298cc2f`.
No native, traffic, physical device, staging, multiplayer or
geometry-fit claim. No shared draft change.

Next independent gates:
1. For the PUC group, get Caltrans/State Parks actual structure
   plans or independently documented portal, grade, opening and
   roof/floor evidence, and preserve pedestrian-only access and
   parking geometry. Do not infer an underground opening from
   absent above-ground class 17. Map the three real structures to
   exact source roads and existing stable IDs only after support.
2. Check the fourth independent SR75 inventory locator's separate
   QL1 tile and exact source metadata/permissions for actual
   class-17 evidence; it was previously ground-screen clear, which
   is not approval when a locator is nearby. This is a distinct
   source-only geographic task, not #542/#547/#626/#631 replay.
3. Parallel future at-grade candidate work must use a genuine
   source route and positive width, shoreline/datum, source
   direction/identity and full physical road-contract evidence.
   Hold unsupported segments. Progress toward Point Loma,
   Coronado, Imperial Beach and Sweetwater freeway approaches only
   on isolated review branches. No merge, deploy, activation or
   save changes.
