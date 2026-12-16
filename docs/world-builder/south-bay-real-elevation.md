# South Bay: measured elevation replacement review

**Review only; no live terrain, lane meshes, bridge decks, navigation, world scale or
colliders are changed by this work.** This investigates the elevation problem for
#655. Existing frame origin and horizontal scale are preserved exactly. The owner
requested accurate proportions: recommend a candidate vertical scale of **0.125**
(1:8), the same as horizontal. The existing 0.28 multiplies every terrain slope by
2.24 relative to the real longitudinal distance. A 10 m source rise becomes 1.25
game m, instead of 2.8 game m. Structure clearances and lane widths are a separate
full-vehicle-scale design constraint, not a reason to exaggerate hills across the
whole region.

## Authoritative sources, datum, bounds

- [USGS 3DEP National Map elevation service](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer):
  bare-earth DEM, WGS84 geographic raster. Intersecting primary catalogue query
  returned 68 USGS DEM records with NAVD88 as their vertical datum. This is a
  dynamic mosaic and not a road deck survey; confirm the catalogue again on refresh.
- Export 2026-12-15: bbox (west,south,east,north) = [-117.26,32.57,-116.98,32.76],
  2700 × 2100, single Float32 band; WGS84 cell spacing 0.000103703704° longitude by
  0.0000904761905° latitude (roughly 9.7 × 10.0 m in source, 1.2 × 1.25 game m).
  Bilinear interpolation used in export and sampling, not new finer-resolution
  survey information. All 5,670,000 output cells numerically valid; raw range
  -5.312 to 324.953 m NAVD88. Negative marine values are **not** validated bathymetry.
- [NOAA San Diego tide station 9410170 datum values](https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations/9410170/datums.json?units=metric),
  [station datum reference](https://tidesandcurrents.noaa.gov/datums.html?id=9410170):
  local epoch 1983–2001, accepted 2017-09-20. MSL is 2.052 m on station datum and
  NAVD88 is 1.287 m: local MSL = +0.765 m NAVD88; local mean high water =
  +1.388 m NAVD88. In the candidate, game sea level Y=0 corresponds to the local
  MSL reference:
  `y = (NAVD88_m - 0.765) * 0.125`.
  This is a local station conversion, not a spatial NOAA VDatum solution for the
  entire binational region. Do not extend it unvalidated to the Pacific outside
  the harbor, Mexico or inland lakes.
- The WGS84→XZ projection matches the existing `geographicFrame.ts`, origin
  (-117.163, 32.716), horizontal factor 0.125; no extra scale, snapping, rotation,
  or arbitrary coastline reshaping.
- Roads, bay polygons and coastline were consulted as local source references;
  respect SanGIS/SANDAG source redistribution restrictions. Do not commit raw
  linework, restricted source geometries or profile coordinates derived from them
  without checking rights. Only scripts and aggregate measurements are tracked
  here. USGS raster and NOAA station receipt can be reacquired independently.

## Measured results

At 5 game m (40 source m) along the continuous SR-75 reference, all **310** sampled
stations passed the conservative low-water/coast screen. The terrain is **low and
flat**:

| Reference terrain | Elevation in m NAVD88 | Uniform-scale game Y above local MSL |
| --- | ---: | ---: |
| SR-75 Silver Strand route | 2.906–8.312 | 0.268–0.943 |
| Point Loma W–E transect, latitude 32.685 | 3.527–109.434 | 0.345–13.584 |
| Sweetwater W–E transect, latitude 32.66 | 2.941–50.893 | 0.272–6.266 |

Only screened points are included; transects are illustrative sampled lines, not
maximum heights of their whole regions. Strand maximum sampled **bare-earth
longitudinal slope** is 0.890% vs 1.993% for the previous 0.28 scaling. Under an
illustrative 8% road-slope screening criterion, the strand's sampled terrain
requires no height-fitting departure. This is not proof of installed lane deck
clearance or precise road grade.

| Per-carriageway source sections | Stations | Screened/blocked | Grade intervals | >8%, uniform / exaggerated | Near-grade runs fit / rejected |
| --- | ---: | ---: | ---: | ---: | ---: |
| I-5 NB (44 sections) | 337 | 332 / 5 | 289 | 24 / 34 | 33 / 10 |
| I-5 SB (40 sections) | 331 | 325 / 6 | 286 | 23 / 25 | 28 / 11 |
| I-805 NB (51 sections) | 365 | 365 / 0 | 314 | 28 / 35 | 30 / 21 |
| I-805 SB (48 sections) | 364 | 364 / 0 | 316 | 24 / 34 | 28 / 20 |
| SR-54 EB (35 sections) | 270 | 268 / 2 | 233 | 7 / 42 | 33 / 2 |
| SR-54 WB (43 sections) | 278 | 278 / 0 | 235 | 2 / 10 | 42 / 1 |

The review considers each source feature touching the area -117.16..-117.00,
32.60..32.69, independently. These numbers are soil/ground **under** the road,
not deck, tunnel, slope standard or driveable clearance measurements. Bridges,
ramps, retaining walls, overpasses and interchange tie-ins are **unverified**
even where candidate fitting passes. One rejected run is any contiguous land
segment for which anchored-endpoint 8% slope and 0.35 game m maximum DEM departure
cannot both hold; no guessed grade is generated. Small feature ends can produce
greater variation; no extent beyond selected features is implied.

The tool also measured the actual native terrain sample plans from revision
`8936913b77ce71f693213561c2d261402719a2d1` (30 tiles, 901 sample occurrences,
including shared border duplicates). Of 541 comparable screened land occurrences,
the old installed-candidate terrain differs from measured uniform-scale terrain
by **median absolute 3.980 game m, maximum absolute 42.827 game m**. Remaining 360
occurrences have unresolved water/coast/outside-source classification. Explicit
review-only tiles carry their unchanged XZ plan, previous Y, measured NAVD88 and
candidate Y, delta and status. It is insufficient to lower or shift all old tile
heights blindly; the native grid needs rebaking and shared edges, coast/cuts and
road contacts revalidated as one geometry.

## Re-run

Python 3, NumPy and GDAL CLI (`gdalinfo`, `gdal_translate`) are required. Run
outside the public game asset directories. Fetch script checks new output
directory; retain the original exports and source digests for reproducibility,
since the service changes over time.

```sh
python scripts/gis/fetch-south-bay-elevation.py /tmp/south-bay-dem
python scripts/gis/review-south-bay-elevation.py \
  --source /tmp/south-bay-dem \
  --frame frontend/src/worldBuilder/generation/binationalFrame.json \
  --strand-audit /private/reference/strand-gps-audit.json \
  --freeway /private/reference/Roads_Freeway.geojson \
  --bays /private/reference/sd-bays.geojson \
  --coast /private/reference/sd-nhd-coast.geojson \
  --native-terrain frontend/src/worldBuilder/generation/southBayNativeTerrain.json \
  --out /tmp/south-bay-elevation-review.json
python -m unittest discover -s scripts/gis -p 'test_review_south_bay_elevation.py' -v
```

The optional native terrain input must be the same frame and installed candidate
revision as the baseline. The only accepted strand audit references matching
source digests; use the local connectedReference-bearing audit, not a summary
missing original private geometry. The output contains per-station WGS84 and
XZ, source NAVD88 height, explicit pixel provenance (upper-left pixel index of
four bilinear samples), candidate uniform Y, baseline exaggeration Y, and
status. Low-water values, source bay interiors, a 1.25 game m coastline/bay-edge
uncertainty strip and invalid values are blocked, not interpreted as land. This
screen is conservative but not a comprehensive topological land/water mask.

Observed receipt SHA-256 (original export, not repeat download guarantee):
`16c1db537973767df78171d6ec6a80d180b33cb146eb49ad3865830fb2c88e45`.
Tests executed: 7 unit tests passed (frame roundtrip, source pixel center and
NoData, bounded fitting, infeasible fitting rejection, polyline sampling,
polygon inside/outside, wet-sample guard). Actual run produced 264 profiles;
all successful fitted land runs satisfy anchored endpoints, maximum absolute
departure 0.35 game m and maximum slope 8%. All rejected/blocked runs remain
without inferred fit heights.

## Integration gate

1. Adopt the measured land candidate on a coherent geographic height grid,
   with new source-backed shoreline/river/lake masks. Preserve real coast and
   peninsula placement; target only owner-approved wider rivers/lakes separately.
   Do not treat a DEM ocean value as bed depth, nor clamp every shore to an
   invented uniform berm. Obtain survey/bathymetry and local tidal datum
   reconciliation for physically navigable water.
2. Retain vehicle-sized lanes, curvature, full-clearance structures and
   tunnel portals; obtain structure/deck evidence or document inferred engineered
   ramps independently. Never interpolate through an unresolved structure or
   connect divided lane ends by nearby coordinates.
3. Rebuild native terrain, pavement, collision and navigation together. Sample
   road cross-sections and vertical curvature at higher detail than 5 game m;
   validate shared borders, road contact, slope/crest transition, drainage/
   shoreline clearance, car/race loop entry and both directions at operating
   speed. Preserve elevation-aware building and street reduction without flattening
   terrain for a fictional layout.
4. Validate terrain and road contact with visual and drive evidence. No tests in
   this PR certify a production map or staging/device release.
