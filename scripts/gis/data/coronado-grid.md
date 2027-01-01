# Coronado and Silver Strand road authoring sources

The compact street grid uses all original 2025 Census TIGER/Line vertices rounded in the existing project registration. X and Z are metres, with east and south positive. TLIDs identify road features and TNIDs identify actual shared endpoints. Digitization order describes geometry. It does not establish traffic direction or the number of lanes.

## Regenerate the grid

Download the San Diego County EDGES and FACES archives and the national FACESMIL table from the [2025 Census distribution](https://www2.census.gov/geo/tiger/TIGER2025/). Run from the project root with the three zip files available locally.

```sh
python3 scripts/gis/coronado-grid.py tl_2025_06073_edges.zip tl_2025_06073_faces.zip tl_2025_us_facesmil.zip frontend/src/worldBuilder/roads/coronadoStreetGrid.json
python3 scripts/gis/test_coronado_grid.py
```

The importer verifies all three source archive hashes. It uses road classes S1100, S1200, S1400, S1630 and S1640. Village roads adjoin a non-installation face of Coronado (PLACEFP 16378) and lie north of 32.666°N. The Southern Village limit includes Strand Way and the Shores. Interior installation streets, alleys, trails, service aisles, residential blocks and bridge deck meshes are outside this extraction. Public-road dedication and current physical access need separate evidence.

The SR-75 mainline uses the existing 9th-to-Orange TIGER chains and the return from 7th to 9th. Each side street extends to its next mapped decision point when its public-facing approach is present in the source. At 7th the additional junction at local Palm has its own north–south connector. The signed list `toNinth` follows positive TIGER digitization from north of 7th to the south side of 9th. The northbound source gap near the Cays is intentional in the topology. The island grid ends at the two native bridge-deck join nodes. Coronado Bay Road and the transitions at those joins need deck profiles.

## County inventory cross-check

The attribute crosswalk uses [County ROADS_ALL](https://gis-public.sandiegocounty.gov/arcgis/rest/services/sdep_warehouse/ROADS_ALL/FeatureServer/0). Each signed ROADSEGID identifies a source feature and its geometric alignment with the corresponding TIGER line. Positive aligns with the county vertices. The compact county table retains its original field codes. Spatially ambiguous or uncorroborated matches remain open. Functional road classes describe designations, so they cannot establish actual through or turn-lane counts at stop lines. The county sometimes models both carriageways as a single two-way line.

Compile a fresh candidate crosswalk into a temporary file for review before replacing the checked-in one. The tool can also take an archived county FeatureCollection via `--snapshot`.

```sh
python3 scripts/gis/coronado-county-evidence.py frontend/src/worldBuilder/roads/coronadoStreetGrid.json /tmp/coronado-county-evidence.json
```

Each match requires compatible names, an absolute local tangent dot product of at least 0.88 and distances of at most 9 m at samples spaced no farther than 12 m apart. A gap under 0.35 m between the best and second-best matches is ambiguous. Exact legal restrictions, signs, pockets and stop lines need traffic-control evidence. `dedicated-inventory` records a dedicated road in constructed or maintained status with no pending flag. Private or restricted records and alternate classifications receive a review status. At Rainbow the county inventory classifies Bayside Way toward Pelican Lane as private. Its entrance is absent from the northbound TIGER topology.

Geometry comes from the U.S. Census Bureau. County classification evidence is derived from SanGIS road inventory and was processed for this project. [SanGIS use and accuracy notice](https://gis.sangis.org/Documents/documents/SanGIS%20Legal%20Notice.pdf).

## Compare the county inventory back to the grid

The optional reverse audit uses GDAL/OGR to intersect the active, dedicated county vehicle-road inventory with Coronado's civilian TIGER faces. The bridge edge lies on this municipal footprint even though the game keeps its deck in a separate asset. A boundary tolerance of approximately 5 m limits disagreement from differently positioned source lines.

```sh
python3 scripts/gis/audit-coronado-grid.py frontend/src/worldBuilder/roads/coronadoStreetGrid.json tl_2025_06073_faces.zip tl_2025_us_facesmil.zip
```

In the audited snapshot 593 of 634 distinct county segment IDs had a recorded crosswalk to at least one TIGER feature. A second, looser comparison sampled every other county segment at intervals up to 12 m and used a 15 m distance threshold and a 0.82 absolute tangent dot product. All samples passed for 24 segments, some passed for nine, and eight had no such match. The last group contains five SR-75 directional or ramp records and three Glorietta Boulevard records. These sample comparisons support visual review only.

### Northbound passage at Coronado Cays

County road segments 58289 and 58304 meet at node 111520. The 2022 USDA NAIP
image shows two northbound lanes through the overlap between Census features
636005456 and 195709648. The generator keeps both original source records.
In the reviewed itinerary, one directed passage links **interior stations** on
those records. Its two lane guides follow the measured pavement. At their ends,
the carriageway center is 4.18 m and 7.57 m from the corresponding road traces.
The exporter leaves adjacent lane alignment open at both boundaries.

The survey uses 205 transverse observations and checks 14 recurring divider
markings. The published image resolution is 0.6 m. The fit residual measures
agreement with image picks. Ground profiles use the 2024 D24 bare-earth lidar.
The surface has 816 triangles across two lanes. Checking 33,048 points on
those triangles against the same D24 raster gave maximum differences of
0.041 m in the median-side lane and 0.053 m in the bay-side lane.
These differences measure agreement with that raster.

Before either correction, the normal room had tagged road beneath 210 of 421
median-side center samples and 5 of 421 bay-side center samples in this
window. Those are single-point ground queries. The native check separately
probes all four wheel positions before driving the BRZ. The original test window and ground samples remain available for comparison.

A follow-up northbound attachment search covered roughly 2 km around Silver
Strand State Beach. Outside the three mapped structure zones, none of 1,587
photographed cross-sections matched the full width of the installed road. The
best two-lane wheel-support run was three consecutive one-metre stations.
The first repair checkpoint is at 32.631045, -117.139798, about 148 m north of
Coronado Bay Road and beyond the pedestrian underpass. Across 41 consecutive
stations the installed surface fell 0.98–2.31 m short of the photographed
bay-side pavement edge (median 1.45 m). Farther north the median-side lane had over 550 m of
continuous support while the bay-side lane still lacked support. Version 2 below extends both lanes through these gaps.

The review photo is a cropped, WebP-compressed copy of the **USDA National
Agriculture Imagery Program 2022**, served by the California Department of Fish
and Wildlife, CC Attribution. Its request used the CDFW NAIP_2022 ImageServer,
EPSG:6340 input/output, native X 2235–2745 m and Z 10305–10785 m, 850 × 800
pixels, bilinear resampling and no aspect-ratio adjustment. The photo is included
in the offline review so that moving the station cursor needs no requests.
[Image source and license](https://publish.data.ca.gov/dataset/naip-2022-60cm-california)

At SR 75/7th, the southbound auxiliary exit leads toward Old Palm. The
northbound auxiliary is a right turn.

### First northbound repair north of Coronado Bay Road (v1)

The original Free Drive repair at the checkpoint above used the same measured
cross-sections for vehicle contact and for both regional cameras. Two lighter
concrete lanes meet a dark paved shoulder. The corrected alignment tapers
inboard at its ends to meet the existing asphalt, by 1.98 m in local X at the
south end and 3.28 m at the north end. The middle follows the photographed
edges. The rendered white paint uses conventional markings. The 0.6 m imagery
does not resolve the individual dash lengths or the edge-line colors.

The horizontal survey contains 350 rows in three spans, measuring 724 m along
the northbound roadway. Caltrans structures 57 0332L and 57 0333 interrupt
the survey. Version 1 left these gaps unfilled. Its 73.8 m patch in the northernmost
span remains available to clients with a v1 installation receipt. Version 2
below replaces this patch in the normal room. At this location the 2024 D24 ground tile provides
NAVD88 elevation. The installed road provides both end ties and the matching
height at the median edge. Surface Y is NAVD88 minus 2 m in this room.

To reproduce the public survey, cache the exact four CDFW-hosted USDA 2022
NAIP exports listed in `scripts/gis/cays-repair-imagery.json`. From the
repository root, run the following commands with authorized local input paths.

```sh
python3 scripts/gis/cays-repair-survey.py . "$NAIP_CACHE" /tmp/cays-survey.json
cmp /tmp/cays-survey.json frontend/src/worldBuilder/roads/caysRepairSurvey.json
node frontend/build-coronado-streets.mjs /tmp/coronado-network.json
node -e 'const fs=require("node:fs"); const n=JSON.parse(fs.readFileSync("/tmp/coronado-network.json")); fs.writeFileSync("/tmp/cays-alignment.json",JSON.stringify(n.caysBaySurvey))'
python3 scripts/gis/cays-bay-repair.py /tmp/cays-alignment.json "$DEM_CACHE" "$NORMAL_ROOM" /tmp/cays-road.json --repo .
cmp /tmp/cays-road.json avenlab-server/src/world/caysBayRepair.json
```

The road review embeds a crop of the 2022 NAIP image at X 2129–2230 and
Z 9360–9466, in the local EPSG:6340 frame. It plots both the photographed
edge and the final road, including the registration tapers.
[Image source and license](https://publish.data.ca.gov/dataset/naip-2022-60cm-california)

Eight missing ten-metre terrain cells around the two approaches contain dry
land in the aerial and D24 elevation in all of the sample positions. They
are reconstructed at five-metre spacing with ground material. They support
the normal vehicle footprint and its look-ahead when braking. The source
package remains immutable. Building these cells does not classify adjacent
land as a traffic lane. Rebuild them with the same authorized local inputs:

```sh
python3 scripts/gis/cays-bay-ground.py "$DEM_CACHE" "$NORMAL_ROOM" /tmp/cays-ground.json --repo .
cmp /tmp/cays-ground.json avenlab-server/src/world/caysBayGround.json
```

### Northbound Cays crossing and pedestrian underpass (v2)

The normal Free Drive surface uses one 1,477.4 m strip, including the
previous Bay Road patch, with 712 cross-sections at 2 m intervals in local Z.
Each row gives Z followed by X,Y pairs for the median edge, center stripe,
bay-side lane edge and shoulder edge. The native collision mesh, both regional
cameras and the northbound pilot use the same controls. The importer exports
the installed strip under `caysCrossings`. With an explicit NAVD88 datum it
also exports both lane guides in that frame under `caysCrossingGuides`.
The earlier `caysPassage` remains an independent 419 m aerial cross-check.

The baker fits concrete edges to the 2022 NAIP imagery. Across occlusions it
uses adjacent widths. Heights are smoothed medians of nearby 2024 USGS 3DEP
D24 returns within 12 cm of a local ground estimate. Filter residuals describe
fit to this cloud, not survey accuracy. World Y is NAVD88 minus 2 m. Edge
heights blend with the installed surface. The two end tapers move 2.38 m
and 3.28 m inboard in X over 54 and 50 m of Z, respectively. The estimated
2.55 m apron narrows to 20 cm at the joins. Paint spacing is conventional.

At 57 0332L, 3,819 class 17 returns describe the west bridge deck. Its
34.38 m measured span is a separate profile for southbound work. No part
of that profile raises the eastern through lanes. At 57 0333, the point
cloud supports the roadway and both outdoor pedestrian approaches. Their
alignment estimates the crossing station. The interior and vertical clearance
cannot be inferred from those samples. No pedestrian tunnel mesh is installed.

Use the same NAIP cache as above plus `naip22.png` from the URL in
`caysNorthSurvey.json`. Cache the four [USGS San Diego D24 point-cloud tiles](https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/CA_SanDiegoCo_D24/CA_SanDiegoCo_2_D24/LAZ/)
listed in `cays-crossings.py` in that directory with their original names.
The baker checks the image and LAZ hashes. It needs NumPy, SciPy, Pillow,
laspy with lazrs and the pinned normal room. Ground sampling also needs GDAL.
Run from the repository root. Keep the room and raw inputs outside the tree.

```sh
node frontend/build-coronado-streets.mjs /tmp/coronado-network.json --navd88-at-zero 2
python3 scripts/gis/cays-crossings.py /tmp/coronado-network.json "$NAIP_CACHE" "$NORMAL_ROOM" /tmp/cays-crossings.json
cmp /tmp/cays-crossings.json avenlab-server/src/world/caysBayCrossings.json
python3 scripts/gis/cays-bay-ground.py "$DEM_CACHE" "$NORMAL_ROOM" /tmp/cays-approaches.json --extension
cmp /tmp/cays-approaches.json avenlab-server/src/world/caysBayApproaches.json
node --test frontend/tests/cays-*.test.mjs frontend/tests/regional-strand*.test.mjs
```

The extra 12 dry-land cells cover the two braking envelopes. Their aerial
footprints are in `cays-crossing-ground-imagery.json`. The one near the Cays
structure must remain at least 40 m east of the observed bridge. Terrain
is independent of the two concrete lanes.

The two additional review images are WebP conversions of the USDA NAIP 2022
exports from CDFW (same attribution and license above). They use EPSG:6340
and the same bilinear settings with two pixels per metre. The Cays image
covers X 2252–2428 and Z 10004–10168. The pedestrian crossing image covers
X 2108–2280 and Z 9418–9582.
