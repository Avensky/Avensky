# Sweetwater: terrain-supported ramp and bikeway review
Status: **review only / activation held**. Extends #661; limited to I-5/SR-54 at the Sweetwater River. Does not modify the shared world or any other interchange.

## Owner-directed requirements

- Preserve the previously reviewed smooth I-5 N / local street feed -> two-lane sweep -> I-5 S / SR-54 E merge order and near-paired layout. Keep emergency shoulders and gradual grades.
- Start ramps on measured landforms where feasible. Fit graded embankments to the independently established deck profile, then transition onto an abutment and viaduct as required. No floating pavement, no blanket elevated deck, no filled river, no sudden terrain slabs.
- Reserve room on **both inner river banks** for bicycle/pedestrian continuity. Distinguish the user's second-bank requirement from the official mapped route. The existing mapped Sweetwater, Gordy Shields Bridge and Bayshore bikeway connections are separate protected paths, not ramp lanes. The bay-facing route is not automatically duplicated along every freeway or street.
- Keep wetlands, channel and existing roads free of unapproved fill or piers. Embankment landscape slopes should match the adjacent land, including the paired landscaped infields. The model must use the same scale frame as the shared world.

## Reproducible source-only local review

The private source inventory was independently refreshed Dec 16, 2026, within WGS84 envelope -117.122,32.637,-117.090,32.664 (intersects; verified returned object ID set/count). 586 SANDAG Roads_All features, 143 SANDAG Bikeways features (14 class 1, 52 class 2, 71 class 3, 6 class 4), 12 USGS 3DHP waterbodies, 48 3DHP flowlines. All 21 predecessor route identities and graph levels were recovered. Official bikeway line data is not a survey of usable widths, surface, status, or clearance. Legacy NHD services did not respond; this review relies on 3DHP and the prior shoreline wetland mask instead.

Input GeoJSON files (private, download from providers' FeatureServer query with outSR=4326, f=geojson, no truncation): roads-private.json, bike-private.json, hydro-water-private.json, hydro-line-private.json with matching *-ids.json (returnIdsOnly) and *-query.json (count and params.geometry). Roads require objectid,roadsegid,rd20name,rd20full,segclass,segstat,oneway,fnode,f_level,tnode,t_level; bikeways require objectid,road_name,bike_class,class_name,jurisdiction. Hydro requires all fields. Sources: SANDAG Roads_All and Bikeways layers 0; https://3dhp.nationalmap.gov/arcgis/rest/services/usgs_3dhp_all/FeatureServer/60 and /50; previous USGS 3DEP elevation raster and coastal plan. Use lawful private source access; do not commit source exports or derivatives.

Prerequisites: Python with NumPy, SciPy, Shapely >=2 and GDAL CLI. Input the prior elevation raster, gdalinfo metadata, receipt containing source.rasterSha256, and reviewed coastal plan.
```sh
python scripts/gis/review_sweetwater_support.py --sources "$PRIVATE/sources" \
  --dem "$PRIVATE/terrain.tif" --dem-info "$PRIVATE/dem-info.json" \
  --dem-receipt "$PRIVATE/results.json" --coast "$PRIVATE/coastal-plan.json" \
  --output "$PRIVATE/sweetwater-support"
python -m unittest discover -s scripts/gis -p 'test_review_sweetwater_support.py' -v
```

Frame: existing 1:8 horizontal and provisional natural vertical; ground grid 2 game m, numeric NAVD88 origin 0.765 m (not water stage). All corner and center stencils must exceed previous conservative 1.486 m NAVD88 land screen and each complete cell must clear water/wetlands/flowline reserve plus 1.25 game m. Ground samples are not deck measurements. Private candidate dry mesh: 13,932 total cells, 8,818 clear, 5,114 held, 9,566 vertices, 17,636 upward-facing triangles, 35,272 game m². All withheld cells remain unresolved, not excavated. No terrain flattening or fill is generated.

## Embankment and clearance gate

Screen both shoulders and six provisional game metres on either side, reserving 5 game m outward from river polygon on each bank, 2.5 game m either side of mapped bikeway/flowline center. Those are **review allowances** (not surveyed or final widths). Entire footprint must avoid water, wetlands, bank-trail/flowline reserve, mapped bicycling lines and other roads, and pass dense DEM checks. Overlap at a legitimate shared ramp merge must be resolved by a verified joint model rather than blindly allowed. All screened routes currently have held segments; conservative other-road overlap and wetlands masks mean no clear complete proposed fill.

Only once independently verified physical deck heights are available, fit each embankment toe by dropping the side slope until the first dry-ground intersection. Prototype 2H:1V slope is illustrative, requires selection against terrain; missing deck/ground, cut, steep or unresolved toe requires review. Where span needed, create a transition, abutment and continuous deck; fit piers outside trail, road, and water exclusion corridors, verify underside clearance and collision / navigation in native game. Do not infer bridge height from DEM, level tags or this illustrative slope. No bridge placement or trail activation in this change; opposite-bank path alignment still needs fitting.

Tests: five synthetic terrain footprint/toe/mesh cases plus six prior sweep cases. This milestone produces private measured terrain and protected corridor data, not a native-rendered or playable update. No raw source / GIS-derived mesh, map, copied imagery, live world edits, collision changes or deploys on this PR.
