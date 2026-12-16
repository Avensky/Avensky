# SR-75 shoreline, tidal datum and structure-source comparison — Dec 15, 2026 PT

Inactive follow-up to #660 at `9cb041973751b4cebe2ba73e01a9f338e8185148`,
#655 `cbdf2686b0f577cbcf2bdeb2a9485da5724798b8`, and shared draft #638
`8936913b77ce71f693213561c2d261402719a2d1`. Geometry child heads
#656–#659 and their source claims were rechecked before work, as were
#542, #547, #626 and #631. None of those authors' files or native
tests is changed. No installed geometry, save, map ID, navigation,
collider, frame origin or factor is changed. Candidate natural terrain
vertical factor remains 0.125 (installed 0.28), not a vehicle/deck
scale.

## Reviewed sources and rights

Acquired a private copy of the [official NOAA CUSP West distribution](https://geodesy.noaa.gov/dist_shoreline/West.zip)
via the [NOAA Shoreline Data Explorer](https://nsde.ngs.noaa.gov/more.html).
The Nov 10, 2026 archive is 42,514,338 bytes, SHA-256
`715d062ab57aa4356aa7fb2f3d6e3cf3a9419da6a6f18b5854d81d41e02d607a`.
The [CUSP product description](https://shoreline.noaa.gov/cusp.html)
and [NGS disclaimer](https://www.ngs.noaa.gov/disclaimer.html) were
reviewed. CUSP includes NOAA **and external** source material. Keep
feature credit, source IDs, dates, reported accuracy and source
citation fields in the private extracts; no redistribution or
assumption that every external source is freely reusable. CUSP is a
variable-accuracy shoreline, sometimes MHW proxy, not a legal
boundary, road survey, polygon mask or complete representation of
structures over water. The [FWS limitations](https://www.fws.gov/page/wetlands-data-limitations-exclusions-and-precautions)
state that NWI is based on imagery and ecological classification,
not current pavement or regulatory proof. The previous regional
GIS terms continue to apply. No wetland removal or water filling.

[Caltrans State Highway Bridges](https://publish.data.ca.gov/dataset/state-highway-bridges)
is designated Creative Commons Attribution; credit Caltrans. Its
[REST layer](https://caltrans-gis.dot.ca.gov/arcgis/rest/services/CHhighway/State_Highway_Bridges/FeatureServer/0)
is an inventory from Mar 12, 2024, point geometry, HasZ=false. It is
not surveyed deck or bridge underside data; use as locator only.
No absence of a structure is inferred from absence of a point.

NOAA [VDatum API](https://www.vdatum.noaa.gov/docs/services.html),
[uncertainty description](https://vdatum.noaa.gov/docs/est_uncertainties.html)
and [CO-OPS station metadata](https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations/9410170.json)
reviewed. USGS [bare-earth DEM treatment](https://www.usgs.gov/ngp-standards-and-specifications/lidar-base-specification-digital-elevation-model-surface)
removes bridge decks. The independent classed point cloud follow-up
uses USGS [data use/credit guidance](https://www.usgs.gov/faqs/are-usgs-reportspublications-copyrighted)
and the actual tile metadata before downloading; no commercial
mapping imagery or restricted files in this repository.

## Independent shoreline and NWI comparison

Pinned exactly to the preceding 2 m width receipt SHA-256
`51322f52fc6c99e2eee9f035f398d12cde3cdc4047e3662cdd9132076e08fff0`
and interval SHA-256
`f088a99177645a3573b15125e24442942d66205446424a63db4e095bb1f9cef9`.
Reconstructed original source-edge pieces from the same connected
reference; compared all 773 bins, preserving fractional final bin
and old width (12 game m, 6 m radius). No new source route fitted.
CUSP polylines clipped to a local lon/lat window with the route's
24 game-m distance-query padding entirely inside that crop.
Feature attributes and line vertex counts are checked across the
GDAL native NAD83 EPSG:4269 to nominal RFC7946 WGS84 transform.
Observed numerical shift below 0.000006 game m is **not** proof of
horizontal accuracy, epoch or NAD83 realization equivalence.
No transformed location is treated as engineering accuracy.

708 local CUSP features, 22,578 retained original/clipped edges,
including 189 explicit MHW, 2 approximate MHW, 34 apparent marsh,
450 man-made shore/features and 33 other. Reported source horizontal
accuracy 0.6–20 real m, source dates 2001–2024, 695 NOAA credit and
13 USFWS credit. 49 missing source IDs and 664 missing dedicated
citation fields (other attribution retained). 14 specific features
are within old margin plus their reported accuracy sensitivity:
7 explicit MHW, 6 man-made, 1 marsh, NOAA credit, source dates
2001–2013, stated accuracy 0.6–1.1 real m; all have source IDs,
none has dedicated source citation field. Not a new survey.

Capsule/distance comparison to CUSP is line **proximity**, whereas
NHD-based original coast screen is land-mask occupancy. These do
not measure interchangeable boundaries. Mask margin 2.500539 game m
is unchanged. Adding the reported CUSP feature accuracy times 0.125
to it is a sensitivity only, not a calibrated positional confidence
bound. Neither source becomes a pavement or bridge mask.

| Corridor evidence (2 m bins) | Bins | Game-m length |
| --- | ---: | ---: |
| CUSP line touches raw 12 m capsule | 128 | 256 |
| CUSP line within original mask margin | 186 | 372 |
| Both prior raw-coast hold and CUSP raw line proximity | 57 | 114 |
| Prior raw-coast hold without CUSP raw line proximity | 59 | 118 |
| CUSP raw line proximity without prior raw-coast hold | 71 | 142 |
| Prior ground-screen clear but CUSP within mask margin | 1 | 2 |

No extra bins enter under the stated-accuracy sensitivity for this
particular extract. The last row is **additional pending review**,
not a revision to the old receipt, i.e. no previously held segments
are released. No CUSP line touched the raw capsule in previously
ground-clear bins. A private overlay was inspected.

Wetland-only holds previously totaled 514 game m (257 bins):
442 m of those bins contact a raw NWI polygon, 72 m contact only
its extra margin. The detailed inventory class audit finds:

| NWI class within raw capsule (overlapping bin groups) | Game-m length |
| --- | ---: |
| Estuarine and marine wetland | 256 |
| Freshwater emergent wetland | 246 |
| Estuarine and marine deepwater | 14 |
| Riverine | 2 |

CUSP explicit MHW line touches 14 m of the wetland-only group and
is within old margin in 28 m. The other 486 m of the group are not
near a CUSP line by this screen; **that is not proof of dry ground
or permission to delete NWI**. Tidal shore and freshwater interiors
are different evidence types. Genuine crossing/road and freshwater
features need independent local source evidence; no blanket fill
or widening. Maximal hold runs and source coordinates stay private.

## Spatial datum probes (not a water surface)

Eight actual VDatum MHW/LMSL pairs were retrieved: four independently
chosen locality probes (station vicinity, Pacific, bay, Imperial
Beach vicinity) and the four current CO-OPS station metadata
coordinates. Generic contiguous region failed (412); West Coast
NAVD88 to tidal with NAD83_2011 target also returned a frame error.
Successful West Coast requests use NAD83_2011 input, IGS14 target,
NAVD88 zero in metres, `s_z=0`, both height conventions, target
MHW or LMSL. Local tidal zero in NAVD88 is **negative** of the
returned target-coordinate height for input NAVD88 zero.
Report actual output uncertainties; do not use the returned shifted
IGS14 XY as a new map origin or corrected road coordinate. The
station coordinates and sample horizontal frames are query inputs,
not newly surveyed station monuments.

| Actual model output | NAVD88 height (real m) | Reported uncertainty (real m) |
| --- | ---: | ---: |
| MHW | 1.314–1.393 | 0.091–0.093 |
| LMSL | 0.721–0.768 | 0.090–0.091 |

NOAA CO-OPS station datum data are from 1983–2001 epoch. Difference
against two stations with an absolute NAVD88 tie:

| Station | Observed MHW / MSL in NAVD88 | VDatum minus observed MHW / LMSL (real m) |
| --- | --- | --- |
| San Diego 9410170 | 1.388 / 0.765 m | -0.043 / -0.041 m |
| Imperial Beach 9410120 | 1.340 / 0.765 m | -0.026 / -0.024 m |

South San Diego Bay 9410135 and Ballast Point 9410155 response
does not supply a NAVD88 tie; compare their measured MHW-minus-MSL
only (0.649 and 0.597 m; modeled 0.658 and 0.593 m).
No false absolute station height inferred for either. All absolute
differences at the two tied station query coordinates are below
their returned model uncertainty. This is a **sample comparison**,
not a calibrated statistical accuracy test. Epoch/model version,
source errors, geographic grid coverage, shore crossings, interpolation,
tidal-to-freshwater transitions and bathymetric uncertainty still
require independent review. The prior provisional local MSL origin
0.765 and MHW 1.388 are unchanged in the terrain candidate.
A spatial datum field would use common NAVD88 reference and convert
to game height with the same 0.125 factor, not scale dynamic tides,
bridge decks and vehicle clearances as one surface. No water bed,
datum grid, or water surface emitted.

## Structures and next source candidate

Caltrans local extent query returned 372 points; counts, unique IDs
and ID sets before/after the query agree. 9 records specifically SR75;
four are within a conservative 20 game-m (160 real-m) locator radius
of the exact connected reference. Three nearest bins are held, one
previously ground-screen clear. These are actual inventory locators,
not candidate bridge spans. No width or deck height can be obtained
from their point geometry. No conclusion about SR905 from its absence
in this limited query window.

The [USGS TNM product API](https://www.usgs.gov/the-national-map-data-delivery/gis-data-download)
was queried per locator (metadata only). All four have a candidate
2024 San Diego County D24 lidar tile whose **catalogue bounding box**
contains the locator; three held locators share the same 20,079,901-byte
candidate tile, the fourth a different 34,925,785-byte tile.
Each query disclosed one catalog item filtered out for lack of a
download URL; the listed items are not claimed complete. Bounding
box does not prove point coverage, deck classification or deck
identity.

The exact candidate tile's standard vendor XML link and ScienceBase
link returned HTTP 403, but the official
[Rockyweb project's metadata directory](https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/projects/CA_SanDiegoCo_D24/CA_SanDiegoCo_2_D24/metadata/)
supplied the tile-specific XML (SHA-256
`0a4d6f8a8eecc8d5ec73cec76e93caf94b6f8a629f3e5b2bef5a1b6780a3114f`).
It states access is unrestricted subject to USGS disclaimer, source
credit and disclosure of modifications, no accuracy warranty; the
tile's acquisition dates are Nov 9–21, 2024, LAZ 1.4,
NAD83 NSRS2011 and NAVD88 metres. Read the full metadata before use.
The [USGS project report dated Aug 26, 2026](https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/metadata/CA_SanDiegoCo_D24/USGS_CA_SanDiegoCo_D24_Project_Report.pdf)
(SHA-256 `d60c7dd6c15eb8cefde883812926d9d3e5041732d5575cee3a1e5b37ae65fbb7`)
confirms work unit 301182 QL1, horizontal EPSG:6340 (UTM 11N NAD83
2011), vertical EPSG:5703 (NAVD88) with GEOID18, hydro-flattened
0.5 m DEM, project-level nonvegetated point-cloud RMSE 5.80 cm,
class 17 bridge deck **in project classification scheme**. The
[NOAA companion DEM metadata](https://www.fisheries.noaa.gov/inport/item/80431)
independently describes that project. Project stats are not an
accuracy statement for any individual bridge/deck; the actual tile
class-17 points, footprint, alignment and physical support/underside
are still required. The catalogue comparison itself reads no LAZ
points.

**Bounded next action:** fetch/verify the one permitted exact tile
locally (20,079,901 bytes from catalog); confirm LAS header, CRS,
scale, class counts and local class 17 components against the three
held locators and actual source edges, and distinguish class 2 ground
below. Use the existing source contract and NAVD88 natural height
factor/anchor; do not infer underside, abutments, deck thickness,
vehicle clearance, or route joins from the top surface. If the data
does not cover a named structure, keep it held. Then review a
small source-supported at-grade or structure segment before any
isolated physical geometry candidate. Preserve existing road IDs,
circuits, parking/access; no native replay duplication or
activation. Work toward Point Loma/Coronado, Imperial Beach,
Sweetwater and I-5/I-805/SR54/SR905 via the same evidence separation.

## Reproduction (private only)

Review the above terms and provider metadata anew. Use a new local
directory outside checkout; use official regional zip, not tiles
from the visualization, which may simplify source polylines.
GDAL 3.10.3 commands for the measured extract:

```sh
unzip West.zip -d PRIVATE/west
ogr2ogr -f GeoJSON PRIVATE/cusp-native-nad83.geojson PRIVATE/west/West.shp \
  -spat -117.30 32.57 -117.05 32.77 \
  -clipsrc -117.30 32.57 -117.05 32.77 -lco RFC7946=NO
ogr2ogr -f GeoJSON PRIVATE/cusp-wgs84.geojson PRIVATE/cusp-native-nad83.geojson \
  -s_srs EPSG:4269 -t_srs EPSG:4326 -lco RFC7946=YES -lco COORDINATE_PRECISION=10
```

Private extract SHA-256: native
`e872085d70780cf75181b4250fc03b97c3c255cdf523a7e54cb59efc409292cf`;
WGS84 `c3a8a8abed0c1354590c1e63f9eeeb77e59eb241a12cb1a4d479ca1f1068aa0f`.
Caltrans REST layer metadata `?f=pjson` → `bridge-layer.json`.
Layer `/query`: where=1=1, geometry=-117.30,32.57,-116.98,32.77,
geometryType=esriGeometryEnvelope, inSR=4326,
spatialRel=esriSpatialRelIntersects. Save returnCountOnly, returnIdsOnly
responses (f=json) as `bridge-returnCountOnly.json` and
`bridge-returnIdsOnly.json`; query f=geojson, outFields=*, outSR=4326,
returnGeometry=true as `bridge-private.geojson`; repeat IDs as
`bridge-ids-after.json`.

CO-OPS station metadata HTTPS GET root
`https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations/`
plus station ID and `.json`, and station ID +
`/datums.json?units=metric`, as `station-ID.json`, `datums-ID.json`.
VDatum `https://vdatum.noaa.gov/vdatumweb/api/convert` explicit
query: region=westcoast, s_h_frame=NAD83_2011, t_h_frame=IGS14,
s_coor=geo,t_coor=geo,s_x=longitude,s_y=latitude,s_z=0,
s_v_frame=NAVD88,t_v_frame=MHW or LMSL,s_v_unit=m,t_v_unit=m,
s_v_elevation=height,t_v_elevation=height. Use exact CO-OPS
metadata coordinates and four probes in the script. Save
`vd-tide-ID-MHW.json`, `vd-tide-ID-LMSL.json`,
`vd-LABEL-MHW-igs14.json`, `vd-LABEL-LMSL-igs14.json`.
TNM product queries per near SR75 inventory point use
`https://tnmaccess.nationalmap.gov/api/v1/products`,
datasets=Lidar Point Cloud (LPC), bbox=point lon/lat plus/minus
0.0005°, max=100, outputFormat=JSON. Save
`tnm-lpc-locator-OBJECTID.json`. The input hashes and complete
aggregate/coordinate receipts are in the private output.

```sh
python -m unittest discover -s scripts/gis -v
python scripts/gis/review-strand-source-evidence.py \
  --frame frontend/src/worldBuilder/generation/binationalFrame.json \
  --strand PRIVATE/m1/strand.json --coast PRIVATE/m1/coastal.json \
  --width-summary PRIVATE/m2/summary.json --width-intervals PRIVATE/m2/private-intervals.json \
  --elevation-tool PINNED_658/scripts/gis/review-south-bay-elevation.py \
  --sources PRIVATE/source-comparison --output PRIVATE/new-source-review
```

Measured aggregate summary SHA-256
`1cbc9128063af9cf3abbe0b87c05313d7e9dc7cf73ddc80df6fb1bdc064fc944`.
37 local GIS tests passed (8 new, 29 previous); no native,
physical-device, multiplayer or staging test. All geospatial records,
station receipts, captured metadata, exact intervals and private
overlays remain local. No raw GIS or derived geometry published.
