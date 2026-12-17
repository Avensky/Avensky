# Silver Strand and bay district

This private build consumes #695 sector bands, #655 road sources, NOAA
Southern California CRM v2 and the #698 bridge checkpoint. It keeps the
existing geographic origin and scales natural land and bed heights by 1/8.
The Southern California relief grid is a historical 1 arc-second regional
model referenced to mean sea level. The raw elevation tile has integer
meter samples. Source positions and water depths carry uncertainty.

[NOAA source archive](https://www.ngdc.noaa.gov/mgg/coastal/crm/data/netcdf/southern_calif_crm_v2_netcdf.zip)
and [datum and methods](https://www.ngdc.noaa.gov/mgg/coastal/grddas06/Southern_California_CRM_v.2.pdf).
Extract socal_1as_-118_32.grd. The builder checks its digest. Retrieve
Roads_Highway.geojson per silver-strand-geographic-realignment.md.
Keep all source data and generated district files private and outside Git.

Use Python 3.12 with NumPy, SciPy and Shapely 2.1.2 plus Node 24 and
the frontend dependencies. OUT must be a new private file. CROSSING is
the private candidate exported from #698.

```sh
python scripts/gis/build-strand-district.py "$BANDS" "$ROADS" "$GRID" "$CROSSING" "$OUT"
node scripts/gis/test-strand-district.mjs "$OUT" "$CROSSING"
```

## Geometry and placement

The 140 independent 125 m tiles cover the Strand and parts of the bay,
including the bridge. The coastal footprint follows the source bands.
Place the matching compact coastal-plan.json alongside the sector bands.
The compiler reads its mapped wetlands for site exclusion. Marine deepwater
is excluded from the wetland mask. Water coverage comes from the bands.

At the existing 1/8 world scale, keep the travel cross section at gameplay
width. Four 3.35 m lanes, a 0.8 m painted median and two 2.4 m outside
shoulders span 19 m. The separate 3 m bay-side bikeway has a 1.6 m buffer.
The road shifts up to 11.251 game m from the source alignment to stay on
land. Minimum margins measure 0.714 m for asphalt and 0.734 m for the path.
The corridor measures 1,548.71 m and the bikeway 1,538.43 m. Peak center
grade is 0.598%. Nine poles sit in the buffer. No ocean cut was made.

Three picnic parks with six marked stalls each, two concept villas and
eight townhomes use six dry, non-overlapping 24 m square sites outside
the wetland mask. These are illustrative placements. Reeds, 98 shore rocks,
palms, shrubs and trees use seeded sampling. Vegetation is stylized.
Lots are visual overlays. Grade entrances, resolve bicycle crossings,
add parking navigation and inspect foundation contacts before activation.

## Local checks and handoff

Use landscapeParts(data).solids as the fifth argument to installSector.
The 140 terrain tiles, nine lamps and 360 simplified scenery proxies
passed creation and removal. All 40,332 road, shoulder and bike rays
hit with proxies enabled. Peak vertical guide difference was 0.00703 m.
All 2,898 border comparisons matched. Another 4,930 terrain rays passed
with props removed. All nine bridge pier center bases reached terrain.
Minimum sampled deck-to-ground gap measured 3.8 m. Boat clearance and
tunnel cover remain unverified. The historical depth grid is for scenery.

Review 449 existing object IDs including five road pieces, 75 bikeway,
three Cays and 33 marina candidates. Recheck 56 tube and 92 glass route
pieces against the bed and preserve the 41 Sweetwater candidates and
enlarged river during integration. This preview shows the base shoreline.
Do not append these colliders to the old district or remove locked edits.
Replace affected sectors together after resolving end connections, native
surface tags, streaming, driving, bicycle routing and mobile performance.
