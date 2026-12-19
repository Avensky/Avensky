# South Bay geographic realignment — review gate

**Owner decision, 2026-12-15:** real GPS and coastline proportions take
priority over equal freeway spacing. Keep the existing regional origin,
horizontal factor 0.125 and vertical factor 0.28. Do not expand or rescale
the world. Actual road sections still require vehicle-scale widths.

Shared draft: #638 at `8936913b77ce71f693213561c2d261402719a2d1`.
This review is source-only. It neither replaces the live map nor accepts
the previous shoreline as accurate. Do not install the draft's coastal
geometry until the geographic alignment is remediated and reviewed.

## Measured failure

The original `strandPlan.mjs` imposed equal spacing at Z=900:
SR-75 X=-179, I-5 X≈315 and I-805 X≈811. Real road coordinates
projected through the same regional frame produce different spacing.
The audit samples actual compiled road-ribbon row centres and the
reference road centreline crossing at corresponding world Z; it does not
apply a new scale, rotation or translation.

| World Z (m) | Old SR-75 X | Reference SR-75 X | East shift (game m) |
| ---: | ---: | ---: | ---: |
| 600 | -223.11 | -45.61 | 177.50 |
| 900 | -179.00 | 146.46 | 325.46 |
| 1200 | -130.89 | 278.87 | 409.76 |
| 1500 | -62.94 | 374.38 | 437.33 |
| 1540 | -16.40 | 436.03 | 452.44 |
| 1800 | 348.05 | 500.38 | 152.33 |

The measured largest sampled deviation is 452.44 game metres. This is
cross-section displacement, not the geodesic nearest-point distance.
At Z=900 I-5 also needs +374.06 m and I-805 +312.27 m. The real projected
SR-75→I-5 and I-5→I-805 distances there are about 543 m and 434 m,
respectively. The prior equal spacing was a gameplay design constraint,
not GPS evidence. The adjacent geometry must be re-fit together.

## Source retrieval and reproducible audit

Use the source provider's [regional GIS portal](https://sdgis-sandag.opendata.arcgis.com/)
and [terms](https://opendata.sandag.org/stories/s/Data-Terms-of-Use/gt4z-srr7/).
The source data are not redistributed here. Download directly into a
private local reference directory. The following ArcGIS REST layers were
queried on Dec 15, 2026; choose GeoJSON and output SR 4326, intersect the
given envelope (inSR 4326), return geometry. The road exports use
`outFields=rd20name,objectid`; the coastline uses
`objectid,gnis_name,ftype`; the bays use all fields.

| Local input filename | Service / 0 / query | Envelope (W,S,E,N) | Filter |
| --- | --- | --- | --- |
| Roads_Highway.geojson | [Roads_Highway](https://geo.sandag.org/server/rest/services/Hosted/Roads_Highway/FeatureServer) | -117.25,32.57,-117.04,32.76 | 1=1 |
| Roads_Freeway.geojson | [Roads_Freeway](https://geo.sandag.org/server/rest/services/Hosted/Roads_Freeway/FeatureServer) | -117.25,32.57,-116.98,32.76 | rd20name IN ('I-5 NB','I-5 SB','I-805 NB','I-805 SB','SR-54 EB','SR-54 WB') |
| sd-bays.geojson | [Bays](https://geo.sandag.org/server/rest/services/Hosted/Bays/FeatureServer) | -117.28,32.57,-117.07,32.76 | 1=1 |
| sd-nhd-coast.geojson | [NHD_Flowlines](https://geo.sandag.org/server/rest/services/hosted/NHD_Flowlines/FeatureServer) | -117.30,32.57,-117.05,32.77 | ftype=566 |

GIS data processed from SanGIS/SANDAG downloadable data and USGS National
Hydrography Dataset. This cartographic reference is not an original SanGIS
product or a legal/surveyed pavement or vertical datum. For high-resolution
shoreline refinement use [NOAA CUSP](https://shoreline.noaa.gov/cusp.html)
and review its metadata. The generator must handle the region as a
fictional game, retain native metre-scale road cross-sections, and
separately establish grade/elevation from terrain and bridges.

From a checkout containing the pinned shared commit:

```sh
git fetch origin 8936913b77ce71f693213561c2d261402719a2d1
python -m unittest discover -s scripts/gis -p test_review_silver_strand.py
python scripts/gis/review-silver-strand.py /private/reference \
  --output /private/strand-gps-audit.json \
  --preview /private/Silver-Strand-GPS-Review.png
```

Preview requires matplotlib/numpy; the audit uses the Python standard library.
Five focused unit tests pass. The observed review contains 132 sections from
Z=510 to 1820, with one ambiguous SR-75 section (Z=1260, four intersections
spanning 11.73 m). The tool emits separate candidate runs and the unresolved
section instead of silently connecting them. Additionally, the source-edge
route independently connects Silver Strand to the Palm Avenue approach with
2,731 connected source vertices over 1,545.36 game m (0.1 m snap). This is
one continuous reference path, not a dual-carriageway width/grade fit. It records hashes of the source
exports in the private JSON report. This is horizontal source evidence only.

## Integration gates, in order

1. Review the connected SR-75 source path and resolve physical dual-carriageway
   fit at Z=1260; retain north-up transform and GPS station identity. Compare the entire Bay polygon and Pacific coast
   in a common frame rather than shaping them around invented road geometry.
2. Refit Coronado village/Orange Avenue and bridge approaches, Silver Strand,
   the Palm Avenue joint, then I-5, I-805 and SR-54 in the same frame.
   Actual city streets, freeway layers and exits should preserve their
   geographic relationship. Maintain vehicle-scale lane widths and feasible
   grades, preserving or explicitly mapping stable road identities.
3. Re-home Cays, waterfront houses, parks, bikeway, marshes, piers, river
   mouth, tunnel portals and boat channels to the verified shore profile.
   Retain identifiers, ownership and saved profiles. Move linked objects
   atomically with the physical pavement; no floating road or detached portal.
4. Rebuild regional terrain, collision, navigation, vegetation, sector
   references and GPS destinations; compare generated outputs against
   the same reference and require continuous road support/tunnel clearances.
5. Review the north-up corrected native map with the owner; run BRZ, Sierra,
   bicycle, trolley, boat and two-player wet/dry/reconnect replays before
   publishing. Keep the overall map scale and existing live staging room.

The previously passed native driving checks validated collision on the
authored roads, not the geographic correspondence to real San Diego.
The current correction is **inactive**: no new road geometry, collision
or live saves are installed by the audit.
