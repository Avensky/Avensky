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
The road follows the connected directed study corridor with local smoothing,
a full footprint containment test and 7.2 m across two lanes. No widening
or fictional ocean cut was used. In the narrowest spot the dry margin is
only 0.232 game m. This is a model fit with very little tolerance for a
shoulder. Recheck before adding roadside furniture or traffic.

The compiler intersects each cell with land, water and road boundaries.
The road replaces underlying ground inside its footprint. The seabed
uses bilinear relief samples and the source shoreline pins sea level.
Near the shore the slope is limited and sign mismatches are corrected to
keep the finer land mask intact. 3,504 of 29,349 vertex samples (including
shared points) needed polarity corrections. Shallow areas that required
correction are unsuitable for navigation-depth decisions. Bed tint decays
with depth. Nine lights use one dusk shader with warm pools and solid poles.
The deepest district vertex is 4 game m below MSL. Do not infer tunnel room
from these scaled heights.

## Local checks

The centerline measured 1,544.73 game m with 0.4114 m maximum sampled
Hausdorff deviation and 0.598% peak center grade. Three.js and Rapier
share the same local-coordinate geometry. The tests exercised every
sector, triangle winding and area, depth tint, light support and collider
removal. All 21,770 road rays and 4,670 additional terrain rays found
support. Largest road guide error was 0.00264 m. The 2,845 shared border
matches agreed within 0.000001 m. All nine bridge pier center bases
reached the revised terrain. Minimum sampled deck-to-terrain spacing
was 3.8 m. This does not establish boat or overhead clearance.

## District handoff

The review array retains 455 IDs and lock flags. It includes existing
over-water structures, submerged tunnels and objects near the road.
A flag alone never justifies moving or deleting an object. Refit the five
legacy SR-75 pieces and the 75 bikeway candidates first, then the three
Cays and 33 marina candidates. Check the 59 tube and 95 glass-route pieces
against the new floor before moving portals. Preserve the 41 Sweetwater
candidates and existing enlarged river via a bounded cut during district
integration. The regional preview shows the base shoreline before this cut.

This output is an isolated district replacement. It cannot be appended
to the old collider layout. Integrate sector loading, replace superseded
terrain and road IDs atomically, keep the bridge and river edits, fit the
north and south connections, refresh lanes, physical surface tags and
vegetation, and validate shared driving, streaming, tide, wetland overlap
and mobile cost. The JS probe uses geometric trimeshes and has no Rust
pavement tags. No staging or device acceptance is implied.
