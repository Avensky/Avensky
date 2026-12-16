# Sweetwater Reservoir — eastern DEM source lattice review

Dec 16, 2026 PT. M13, inactive on geographic child #660,
parent `ba7f0ed266bae612d25f2f5d73767afb50bdc779`, geographic
parent #655 `cbdf2686b0f577cbcf2bdeb2a9485da5724798b8`,
world #638 `8936913b77ce71f693213561c2d261402719a2d1`.
Follow [M12](geographic-sweetwater-reservoir.md) and the
[geographic integration gate](geographic-integration-gate.md).
The new bounded study is a raster coverage/seam experiment;
it is neither an installed terrain nor a road/collision
candidate. #656 racing/access, #542/#631 native road physics,
#547 urban roads, #626 streaming and Bay Loop retain their
separate scopes and tests.

## Intake and datum

Before private retrieval reviewed the official
[USGS dynamic 3DEP service](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer),
[USGS elevation vertical datum guidance](https://www.usgs.gov/faqs/what-projection-horizontal-datum-vertical-datum-and-resolution-a-usgs-digital-elevation-model),
[USGS EROS data citation and use](https://www.usgs.gov/centers/eros/data-citation/),
and [DEM treatment of bridges and water](https://www.usgs.gov/ngp-standards-and-specifications/lidar-base-specification-digital-elevation-model-surface).
Retain attribution and explicit source hashes. No source
redistribution, derivative geometry publication or endorsement
assumed. Only review code, tests and aggregate evidence
are committed.

Reused published #658 elevation tool at
`3c5fb96a0a164ae0a93c93029b5302e35b27b88a`, same
actual pinned old DEM/NOAA/catalogue/service/export bytes.
Fetched a **separate** eastward WGS84 single-band Float32
GeoTIFF using #658 export schema: WGS84 bbox/image CRS,
bilinear interpolation, no provider aspect correction,
integer original-grid cell bounds, 128 intersecting columns,
139 new columns, 410 rows and two-cell study stencil margin.
No change to source resolution, no resampling the original
raster or filling unsupported cells. Actual GDAL header
and byte-level Float32 readback checked; 109,470/109,470
new pixels valid. The current parsed service response is
identical to the old service response, even though its bytes
differ. Eleven intersecting catalogue records, exact counts,
unique identities and stable ID sets around the feature
query, all USGS bare-earth NAVD88. This is not proof of the
contribution of each tile to the dynamic mosaic or that a
future export is byte-identical. The actual seven intake
files are pinned in the evaluation source, including new
GeoTIFF (787,334 bytes), SHA-256
`854263aba05a39c063ebaa7d6ea0d3b42111ac4a843a9856f132d86e62b7a651`.

Original origin (-117.163, 32.716) and horizontal scale
0.125 unchanged; **review-only** natural vertical factor
0.125, not a mutation of the installed 0.28 frame field.
Same #658 diagnostic numerical land datum,
Y = (NAVD88 real metres - 0.765) × 0.125, from
[NOAA San Diego station 9410170](https://tidesandcurrents.noaa.gov/datums.html?id=9410170)
(1983–2001 tide epoch). This fixed numerical land offset is
not the freshwater stage or spatial tidal datum transform.
Retain M12's specifically dated Authority NAVD88 stage check,
not the raw legacy ELEVATION field; no inferred current
inland shoreline, water depth, bridge deck or ramp height.
Vehicle/structure headroom remains physical with proven
road/collision contracts; do not compress clearances as
natural terrain or infer deck heights from bare earth.

## Actual overlap evidence

GDAL header alignment in original global pixel coordinates:
maximum absolute corner drift 5.2750693e-11 pixels (well
inside the 1e-6 pixel numerical alignment check).
All 52,480 corresponding overlap pixel pairs valid.

| Actual corresponding evaluation | Valid pairs | Exactly equal | Maximum absolute difference (NAVD88 real m) |
| --- | ---: | ---: | ---: |
| Whole corresponding pixel overlap | 52,480 | 52,472 | 0.0000152587890625 |
| Two prior easternmost columns | 820 | 820 | 0 |
| All complete common 2×2 stencils at (0.5, 0.5) | 51,943 | 51,911 | 0.000003814697265625 |
| All complete common stencils at (0.25, 0.75) | 51,943 | 51,911 | 0.00000858306884765625 |
| All complete common stencils at (0.75, 0.25) | 51,943 | 51,911 | 0.00000858306884765625 |
| Easternmost common stencils, each of these three fractions | 409 | 409 | 0 |

All eight differences are a single adjacent Float32
representable step, between 2 and 96 columns from the
prior easternmost column. Their maximum absolute difference
in candidate natural Y is 0.0000019073486328125 game m.
Do not assume a cause even if differences are numerically
small. No averaging over a mismatch or hiding the mismatch
with a tolerance. I chose a conservative exact whole-overlap
gate: **strict source overlap parity does not pass**; the
actual two-column local edge check does pass, and is not a
terrain mesh/collision seam or release pass. Future review
may choose a documented deterministic source priority and
numerical tolerance with independent evidence; do not
silently change source precedence here.

All 410 valid neighboring pixel-center pairs across the
old extent within the new source have actual NAVD88
height steps from -2.487862 to +4.128677 real m
(median +0.016518). These are **different GPS positions**
(terrain slope), not same-point height disagreements.
Do not flatten the new continuation to force edge levels
or fabricate interpolated terrain outside source support.

## Coverage versus remaining admission holds

| Fixed M12 sample set | Original source valid | Previously missing now observed in new source | Unsupported by either |
| --- | ---: | ---: | ---: |
| Original-lattice centers throughout M12 study (187,920) | 132,435 | 55,485 | 0 |
| Original-lattice centers within exact named source polygon (28,563) | 24,754 | 3,809 | 0 |
| Actual named boundary interpolation probes (1,929) | 1,435 | 494 | 0 |

Union of the two interpolation footprints covers the
complete M12 study and named source polygon (0 game-m²
outside). The 12,838 named polygon centers valid in both
are exactly equal. At 762 common named boundary probes
the maximum sampled absolute difference is 1.51644e-10
real m. These are separate source coverage tests only:
no joined DEM, selected source mosaic, water surface,
bathymetry, land mask, terrain mesh or road geometry was
emitted. Coverage at the selected probes is not survey
accuracy. The reservoir remains entirely outside the
existing #657/M1 coastal mask domain. A flat hydroflattened
raster is not a reservoir bed.

The **next geometry admission is held** pending independently
reviewed inland land/wetland/habitat and transport/structure/
parcel/parking/access coverage, an explicit source overlap
admission policy, and stage-specific shoreline or
independent surveyed depth information for a water/bottom
candidate. Keep M11 and earlier deck/clearance, ramp topology,
road-width, sidewalk/bikeway and access holds. Do not route
through nonexistent ramps, prune genuine race or parking
access, superimpose it on the prior coast mask, expand the
waterline, shift the origin or adjust source scale. If the
source and physical contracts permit, only then try a separate
inactive terrain/road/collision build with actual seam,
navigation and physical road fit tests. Native/device
playability is unverified.

## Reproduce and verify

Use the exact prior M12 private source and summary and #658
private DEM, datum, service, catalogue, export and pinned
elevation tool. Fetch outside the repository only after
reviewing source terms; a future export with different
bytes must be independently re-reviewed before evaluation.
Requires Python, NumPy, Shapely, pyproj, GDAL CLI and
Matplotlib with the prior GIS tools/dependencies.

```sh
python scripts/gis/fetch-sweetwater-eastern-dem.py --terms-reviewed \
 --frame frontend/src/worldBuilder/generation/binationalFrame.json \
 --elevation-tool PINNED_658/scripts/gis/review-south-bay-elevation.py \
 --old-dem PRIVATE/elevation-agent --scope PRIVATE/m12-source/scope.json \
 --m12-summary PRIVATE/m12-review/summary.json --output PRIVATE/new-m13-source
TMPDIR=PRIVATE/tmp PYTHONPATH=PRIVATE/python python scripts/gis/review-sweetwater-eastern-dem.py \
 --frame frontend/src/worldBuilder/generation/binationalFrame.json \
 --elevation-tool PINNED_658/scripts/gis/review-south-bay-elevation.py \
 --old-dem PRIVATE/elevation-agent --reservoir-source PRIVATE/m12-source \
 --m12-summary PRIVATE/m12-review/summary.json --source PRIVATE/m13-source \
 --output PRIVATE/new-m13-review
PYTHONPATH=PRIVATE/python python -m unittest discover -s scripts/gis -v
git diff --check
```

113 local GIS tests passed (9 added). Actual private overlay
visually inspected: named shore and previous interpolation
boundary, separate new raster, whole overlap differences
and markers for the eight unequal cells. Actual M13 receipt
SHA-256
`4d88153d61e0c781461311ae3934a10d48b4898cb99c204ba9bba6c66654ba23`;
actual private plot SHA-256
`6ebc2f9f3eb7fb6905fdcf8c45ed72565c15c43d773a8b0c558fa373a0a1f91f`.
Raw source data, receipts and actual plot remain in the
private temporary workspace (persistent workspace is full).
No frontend, map, native or device test claim; no geometry
installed, merging, staging, live data or save changes.
