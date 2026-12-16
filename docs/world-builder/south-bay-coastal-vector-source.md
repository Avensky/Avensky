# South Bay coastal vector source — inactive candidate

This is the coastal-source child of #655, **not** live terrain. It removes
equal-spacing assumptions from the source stage without changing any
runtime layout, identifiers, road width, race route, sector, collision,
water level, terrain height, building or asset. The owner approved real
geography on December 15, 2026. All coastline geometry stays at its
projected source positions; saltwater bays/ocean and marshes are not
enlarged to make room for roads. River and lake enlargement is explicitly
not performed by this candidate.

## Source, licensing and datum

The same WGS84 NHD coastline and SanGIS/SANDAG bays inputs described in
[the GPS realignment review](silver-strand-geographic-realignment.md)
are read privately from the regional portal. Respect its data terms;
neither the data nor the derived geometry are checked into this branch.

Wetland boundaries come directly from US Fish and Wildlife Service
[National Wetlands Inventory](https://www.fws.gov/program/national-wetlands-inventory/data-download)
[Wetlands MapServer layer 0](https://fwspublicservices.wim.usgs.gov/wetlandsmapservice/rest/services/Wetlands/MapServer/0).
Query the intersecting WGS84 envelope -117.30,32.57,-117.05,32.77,
then request all matching IDs in complete batches. Preserve OBJECTID,
ATTRIBUTE and WETLAND_TYPE. Do not confuse NWI classification with
terrain height, legal boundary, navigation depth or a current field survey.
[NOAA CUSP](https://shoreline.noaa.gov/cusp.html) is a future higher-resolution
shoreline comparison, not an input used here.

The frame is pinned to shared draft #638 commit
`8936913b77ce71f693213561c2d261402719a2d1`, the parent under GPS-review
#655. Origin [-117.163,32.716], horizontal scale .125 and vertical .28
are unchanged. This is the existing approximate local planar projection,
not a zonal UTM transformation or a certified engineering survey.
**No elevation, bathymetry, tide or vertical datum is produced.** An
independent measured vertical source and compatible conversion are required.

## Generate and verify

Use a full checkout with the pinned #638 commit accessible, and retrieve
the NHD coastline and bays from their providers (see #655's linked
source retrieval table). All downloads and generated outputs should be
in a private local directory, not the repository:

```sh
python -m unittest discover -s scripts/gis -p test_build_coastal_geography.py
python scripts/gis/fetch-coastal-wetlands.py /private/reference/sd-wetlands.geojson
python scripts/gis/build-coastal-geography.py \
  --coast /private/reference/sd-nhd-coast.geojson \
  --bays /private/reference/sd-bays.geojson \
  --wetlands /private/reference/sd-wetlands.geojson \
  --private-output /private/reference/coastal-plan.json
```

The NHD layer is the line-source only, FTYPE=566. The coastal plan uses
the world window X=-1350..1750, Z=-260..1920 (north to south), which
contains the relevant Point Loma, North Island, Coronado, Silver Strand
and Imperial Beach shorelines plus the inner bay. The western seed in
this window is open Pacific; the eastern seed is inland mainland.
That physical assumption must be revalidated for any other domain.

All original projected coastline segment endpoints become strip events.
Within each consecutive pair of events, their exact linearly interpolated
X boundaries separate alternating water and land. Connected islands,
inlets and harbor basins are therefore not smeared across fixed rows.
No convex hull, smoothing, artificial widths, selective vertex reduction
or fabricated shoreline is used. Any duplicate, crossing or parity error
blocks generation instead of silently creating a fill. Horizontal-source
segments remain explicit for boundary samples. Bay polygons label rather
than overwrite land/water; NWI polygon parts preserve rings and holes and
reserve all classified wetland/water areas against building placement.

## Observed QA (downloaded Dec 15, 2026)

| Metric | Result |
|---|---:|
| Exact vertex-event strips | 3,594 |
| Coastline segments | 3,595 |
| Largest number of simultaneous crossings | 17 |
| Unresolved strips | 0 |
| Classified horizontal domain | 6,758,000 world m² |
| Land | 3,622,704.424 world m² |
| Coastal water | 3,135,295.576 world m² |
| Partition residual | < 0.000001 world m² |
| Independent brute-force rows at 0.5 world m intervals | 4,360 |
| Maximum discrepancy vs original coastline on these rows | < 0.000001 world m |
| Bay polygon parts | 1 |
| NWI polygon parts intersecting window bounds | 888 |
| NWI estuarine/marine wetland polygon parts | 388 |

Seven unit tests passed (simple sloped shoreline, island/horizontal
boundary, incomplete parity, duplicate, intersecting edges, wetland hole,
independent bay label). Observed classification probes:

| Location | World X | World Z | Candidate surface |
|---|---:|---:|---|
| Point Loma | -950 | 450 | land |
| North Island | -500 | 200 | land |
| Coronado | -200 | 400 | land |
| Silver Strand | 147 | 900 | land |
| Pacific west of Strand | 65 | 900 | water / no build |
| San Diego Bay east of Strand | 300 | 900 | water / no build |
| Imperial Beach | 400 | 1800 | land |

These are example interior probes, not POI anchor corrections. Near the
reference boundaries, additional source comparisons and resolution reviews
are needed; numerical agreement with the input does not prove survey
accuracy. The exported input hash manifest enables comparisons over time.

## Integration contract — do not activate yet

The version 1 JSON is an inactive, private horizontal source.
`bands[i].z0/z1` are exact world-Z events. Each span is
`[leftX0,rightX0,leftX1,rightX1,surface]` with X values at the two
events. Use these trapezoids or their two-triangle subdivision as planar
constraints when rebuilding the **existing** terrain/sector meshes;
clip precisely at sector borders and reuse shared edge vertices.
A vertex with collapsed width represents a legitimate shoreline vertex,
not a missing polygon. The reference classifier uses binary search plus
linear interpolation and wetland rings, including conservative boundary
exclusion; outside the domain is unknown/no-build. Interior freshwater
polygons are not cut into the coastal base surface by parity; their
measured hydrography must be integrated separately, and intentional river
or lake expansions must be separately tracked and limited to those types.

Build the matched terrain height and ocean/bay floor from the elevation
agent's measured source. Do not guess Y=0 for all water/land or flatten
beaches, tunnels, bridges or marshes. Refit the SR-75 and Coronado approaches,
SR-54/Palm Avenue links and I-5/I-805 in the same frame with native game
vehicle widths. Protect racing route continuity, clearance and grades.
A road in a wetland needs explicit review, not automatically paved land.
Re-home existing IDs for buildings, lots, parks, piers and road furniture;
never use a no-building flag to delete saved identities silently. Require
collision support, lane/racing clearance, correct bridge grade/underpass
clearance, waterline/terrain seam checks, road graph connectivity and
identity migration before replacing any active layout. This source
branch alone is not a deployable fix.
