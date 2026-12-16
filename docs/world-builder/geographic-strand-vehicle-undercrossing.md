# Silver Strand vehicle undercrossing source separation — Dec 15, 2026 PT

Inactive #660 follow-up to `5137ef260a734e7325f937ba5d38e204bc491e32`,
with #655 `cbdf2686b0f577cbcf2bdeb2a9485da5724798b8` and shared draft
#638 `8936913b77ce71f693213561c2d261402719a2d1` unchanged. This is the
distinct fourth SR75 structure locator in the
[earlier source evidence](geographic-strand-source-evidence.md), not
one of the [three pedestrian tunnels](geographic-strand-pedestrian-undercrossings.md).
Do not introduce a road, join, clearance, collision, active race or save.
The installed origin, 0.125 horizontal frame and 12 game-m two-way
road contract remain unchanged. 0.125 is the target natural-terrain
vertical factor, not a rule for shrinking vehicles or structures.

## Provider evidence and rights

Reviewed the tile-specific USGS FGDC record via the alternate official
project metadata directory (the catalogue metadata link was not
the reliable path). It describes NAD83(2011), NAVD88 metres, November
2024 collection, credit, modification disclosure, no warranties or
endorsement. Reviewed the originating [USGS use guidance](https://www.usgs.gov/faqs/are-usgs-reportspublications-copyrighted)
and [project report](https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/metadata/CA_SanDiegoCo_D24/USGS_CA_SanDiegoCo_D24_Project_Report.pdf)
before acquisition. Verified metadata hash:
`8c660039a17e29898c8d8cb6d151023c55cfa956eaa18bdfd6627b9ff2d55d11`.
The source catalogue nominates a different QL1 LAZ, 34,925,785 bytes.
No raw LAS, GIS, provider responses, exact nodes/locators, or overlays
are included in the repository. No use of commercial assets.

Reviewed [SANDAG terms](https://opendata.sandag.org/stories/s/Data-Terms-of-Use/gt4z-srr7/)
and [SanGIS end-user agreement](https://gis.sangis.org/Documents/documents/SanGIS%20Legal%20Notice.pdf)
again before querying the original Roads_All service. The provider
describes public and private centerlines, including potentially
unbuilt or out-of-date segments. Its accuracy disclaimer precludes
using this layout as an as-built engineering survey. Keep the altered
source diagnostics private, do not misrepresent the source, and
do not treat source Z, node level, dedication, or a path as permission
or physical grade. Query used a +/-250 real-m WGS84 bounding aperture
centered on the actual inventory locator; retrieved every class, not
only the freeway classes. Count, ID-set, full geometry response and
rechecked ID-set agree: **30 features**. Source schema includes
fnode/tnode, relative f_level/t_level, direction (F/T/B), class,
status and dedication. The exact receipts are:
- roads layer: `fdea74364c1fcd84a1b57fc34b0e6f96ce66b4835fc9b794f61915c20bfe86a3`
- roads response: `cc51d7bb1d6d0a59178ccd587fecf9afdbec8c066323691bd139b9eb0f434583`
- query: `44a376917a9ca3eb6ff9f1d96be8c706f67876b6107d5c50c53d714530f5fff6`

## Correct crossing identity and topology

Caltrans inventory distinguishes SILVER STRAND UC (not PUC). Its
[official District 11 bridge log](https://dot.ca.gov/-/media/dot-media/programs/maintenance/documents/f0009158-logd11-a11y.pdf)
corroborates inventory length 34.4 real m, width 12.8 real m,
three spans, built 1989. These are inventory dimensions of the
individual recorded structure, not a survey of its underside or
both highway carriageways, and the bridge log supplies no vertical
clearance at this location. The source inventory point is 3.028 game m
(24.2 real m) from the prior connected reference; a previously
ground-screen-clear interval is not admissible proof of an at-grade
road here. That reference does not represent every carriageway.

The local source explicitly carries a shared XY endpoint at two
different levels. Exact source endpoint spread 0 game m. Two directed
state highway edges at level 2 meet one another and two named
private-class access edges at level 1 meet one another in both
directions. Three directed source continuities at this XY in total;
**zero cross-level continuities**. These are topology diagnostics,
not authorized real turns or driveable joins. A coincident endpoint
does not create a highway-to-access shortcut. Adjacent source
connections are not all classified as ramps: do not manufacture a
ramp from a class-2 line. The connector's provider status is
constructed/private; do not assume the source designation is a
current legal gate or substitute for an access survey.

The [2002 California Coastal Commission decision](https://documents.coastal.ca.gov/reports/2002/11/F5b-11-2002.pdf),
printed p. 9, documents a beach entrance reached by road under SR75
opposite the Cays entry kiosk, distinct from the three pedestrian
tunnels; it also identifies gated private streets and street parking
on the boulevard. The [2019 City of Coronado environmental study](https://www.coronado.ca.us/DocumentCenter/View/1120/South-Bay-Sewer-Realignment-Initial-Study-Proposed-Mitigated-Negative-Declaration-PDF?bidId=),
section 3.17, documents signalized ramps and separate bicycle/pedestrian
crossings. The [current State Parks page](https://www.parks.ca.gov/?page_id=654)
continues to describe access from SR75 and the ocean-side parking.
These sources support preserving genuine public beach access and
parking and the distinct grade-separated topology, but do not
establish the current property/access permissions of every coded
private edge, legal race routing, or physical passage dimensions.
Preserve the genuine lower access route pending precise rights and
clearance verification; don't delete it as density reduction and do
not turn it into an unrestricted racing shortcut.

## Actual point-cloud surface review

Actual completed catalogue download: 34,925,785 bytes, exact SHA-256
`eefda3f6609b40e8feb10098d978ec9ddaf3041eb968867624dff54c692fa6d6`.
LAS signature, version 1.4 / compressed point format 6, scale 0.01
real m, actual WKT compound EPSG:6340 + EPSG:5703 verified. Horizontal
PROJ NAD83(2011) to/from WGS84 operation reports 2 real-m accuracy
(nominal operation, not locator accuracy); Z remains NAVD88. No
mixing NOAA tidal datums or scaling structures as ground. All
8,734,339 points decoded in chunks; header and class counts agree.

| LAS class | Actual full tile count |
| --- | ---: |
| 1 | 7,943,528 |
| 2 (ground) | 710,302 |
| 7 (withheld) | 7,755 |
| 9 (water) | 61,877 |
| 17 (bridge deck) | **3,819** |
| 18 (withheld) | 19 |
| 20 (ignored ground) | 7,039 |

No synthetic or overlap flags. A 40 real-m circle centered at the
actual fourth locator fits within the tile's measured XY extent.
Class 2: 8,900 points, observed 3.58–9.91 real m NAVD88. Class 17:
all 3,819 tile points, observed 9.25–9.97 real m NAVD88, median
9.56. The approximate principal-axis plan sample extent is
35.13 × 12.26 real m (4.391 × 1.532 game m). This is consistent
with, but not a survey or assignment of, the inventory 34.4 ×
12.8 m structure. Inventory dimensions under 0.125 alone would
be 4.3 × 1.6 game m; **these are scale diagnostics, not a
replacement for the physical road width contract**.

Use the exact, complete source edges, not a chord. A 5 real-m
(0.625 game-m) proximity query is not a pavement or survey tolerance.

| Source proximity | Class 2 count | Class 17 count |
| --- | ---: | ---: |
| Prior connected SR75 reference | 948 | **0** |
| Level-2 highway pair | 1,682 | **0** |
| Level-1 private access pair | 878 | 1,097 |
| All locally queried state-highway centerlines | 2,674 | **0** |

Nearest class-17 distance to any locally queried state-highway
centerline: minimum 0.870, median 1.773, 95th percentile 2.419
game m (approximately 6.96, 14.18, 19.35 real m). The original
centerline and the separated level-2 pair miss the observed
class-17 deck footprint under the 5 real-m aperture. A private
overlay inspected against the actual returns shows the deck-class
cluster spanning the lower access alignment while the source
upper pair lies alongside the cluster. This is a **source
centerline-to-observed-structure conflict**. The lower alignment
being near overhead deck returns does not make them lower-road
elevations. Other source features, source positional accuracy and
carriageway identity must be reconciled before design. Do not
shift the highway or fabricate a ramp to fit these observations.

Unlike the PUC tile, this tile has actual class-17 surface support,
but neither its top surface nor adjacent class-2 ground is a
measured underside, lower road floor, approach or cross-section.
No subtracting unrelated elevations to claim clearance; no
terrain-based inferred deck, no road/structure surface assigned.
The earlier reconciled NAVD88/NOAA local datum model still has its
documented uncertainty; `(NAVD88 - 0.765)*0.125` is only a
provisional natural-terrain mapping, not an engineering height
conversion. The centerline discrepancy and missing structure
geometry are independent holds.

## Reproduce privately; no activation

Use reviewed source terms and catalogue metadata, exact prior source
receipts and the actual catalogue tile. Do not copy GIS into checkout.
In the same pinned local tool environment as the PUC review:

```sh
python scripts/gis/fetch-strand-vehicle-access.py --terms-reviewed \
  --bridge PRIVATE/m3/sources/bridge-private.geojson \
  --m3-summary PRIVATE/m3/validation/summary.json \
  --m3-detail PRIVATE/m3/validation/private-comparison.json \
  --tile-metadata PRIVATE/uc-tile-metadata.xml \
  --output PRIVATE/new-uc-roads
python -m unittest discover -s scripts/gis -v
PYTHONPATH=PRIVATE/point-tools python scripts/gis/review-strand-vehicle-undercrossing.py \
  --frame frontend/src/worldBuilder/generation/binationalFrame.json \
  --strand PRIVATE/m1/strand.json \
  --m3-summary PRIVATE/m3/validation/summary.json \
  --m3-detail PRIVATE/m3/validation/private-comparison.json \
  --bridge PRIVATE/m3/sources/bridge-private.geojson \
  --tile PRIVATE/uc-tile.laz --tile-metadata PRIVATE/uc-tile-metadata.xml \
  --roads PRIVATE/new-uc-roads/roads-private.geojson \
  --layer PRIVATE/new-uc-roads/roads-layer.json \
  --query PRIVATE/new-uc-roads/roads-query.json \
  --elevation-tool PINNED_658/scripts/gis/review-south-bay-elevation.py \
  --output PRIVATE/new-uc-review
```

Reacquisition can legitimately change provider data; a different hash
is a new review, not permission to overwrite these pins.
47 GIS tests passed (6 new); published bounded acquisition aperture
matches the private query. Actual complete point cloud decoded,
overlay inspected, and exact source/receipt hashes checked.
Private summary SHA-256:
`75103f2df6d6b5dea7637e69541a5ebbfd5566421de61aabdb8bd4cf930878fe`.
Private output retained separately from source; raw LAZ only in
temporary scratch. No native, traffic, device, online, staging
or road-geometry fit test, and no installed world change.

Next: obtain surveyed cross sections/Caltrans records or documented
vertical clearance at the actual vehicle passage, evaluate actual
deck, underside, lane grade, approach and parking access against
existing physical vehicle contracts before fitting. Keep this
fourth structure held as well as the three PUCs. Move to a genuinely
independent land-only at-grade source interval where width,
terrain/datum, topology and access evidence all pass; otherwise
continue evidence acquisition toward Coronado/Imperial Beach,
Sweetwater and the established freeway child holds. #542 road physics,
#547 urban street, streaming and Bay Loop work are outside this
source review. No runtime geometry, native/device or staging claim.
