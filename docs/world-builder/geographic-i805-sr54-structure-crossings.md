# I-805 / SR-54 — two-tile crossing evidence

Dec 16, 2026 PT. Inactive M11 in #660, parent
`b69db32600978e7b919b942241bc217033e6a4c3`,
geographic parent #655 `cbdf2686b0f577cbcf2bdeb2a9485da5724798b8`,
shared world #638 `8936913b77ce71f693213561c2d261402719a2d1`.
Rechecked #656–#659 and author claims before starting. This is
source geography at I-805/SR-54 only: not I-5/SR-905 native
return, Cays, Bay Loop, urban authoring or streaming validation.
See [I-5 structure crossing and two-tile intake](geographic-sweetwater-structure-crossing.md)
and [Sweetwater hydrographic and directed freeway gate](geographic-sweetwater-hydrology-freeway-gate.md).

## Exact private source intake

Read the exact USGS project metadata and previously reviewed
[SanGIS notice](https://gis.sangis.org/Documents/documents/SanGIS%20Legal%20Notice.pdf),
[SANDAG terms](https://opendata.sandag.org/stories/s/Data-Terms-of-Use/gt4z-srr7/),
[USGS DEM bridge treatment](https://www.usgs.gov/ngp-standards-and-specifications/lidar-base-specification-digital-elevation-model-surface)
and [NOAA VDatum limitations](https://vdatum.noaa.gov/docs/faqs.html).
Retain the M10 reviewed source metadata, index and hashes, recovered
M8 source receipts, M3 Caltrans locator inventory, M1/#659 directed
paths, and #658 DEM/catalogue/NOAA receipt. No new SANDAG or Caltrans
raw GIS dissemination. The [Caltrans inventory](https://caltrans-gis.dot.ca.gov/arcgis/rest/services/CHhighway/State_Highway_Bridges/FeatureServer/0)
is 2024 point geometry, not a structure survey, deck profile, width
or clearance certificate.

The two [official USGS metadata files](geographic-sweetwater-structure-crossing.md)
report acquisition Nov 9–21, 2024, no guarantee of accuracy/current
condition, credit to originating agencies, description of modifications,
and no implied endorsement. Metadata and exact size are checked
before private retrieval, and exact downloaded bytes are pinned.
Only observations from selected nonwithheld, nonsynthetic points,
spatial deduplication, projection, and diagnostic aggregation are
performed; neither source points nor fitted GIS geometry are shared.

| Official tile | bytes | actual LAZ SHA-256 |
| --- | ---: | --- |
| 11SMS492613 | 52,656,359 | `a663cd2bffa1852de4049bddf639d2e2a37da60e20c79f65b5e35df5b1ea8cde` |
| 11SMS493613 | 56,894,748 | `efe5e0bf3c755235eb48f6a6c71e20f0aed2ae77a71593983f59010f01e9feeb` |

Their native compound CRS (NAD83(2011) UTM 11N / NAVD88,
EPSG:6340/5703), LAS 1.4 compressed format 6 and 0.01-real-m
quantization must match the decoded headers. The actual provider
tile index (not a guessed grid from names) requires two adjacent
rectangular polygons covering all five 100-real-m probe squares.
The exact shared index boundary is not a mesh or road seam.

The five Caltrans locators are specifically: I-805 SB over the
Sweetwater River, N805-E54 connector over the river, I-805 /
SR-54 separation, N805-W54 connector / SR-54 separation,
and S805-E54 connector / SR-54 separation. These are not all
structures in the interchange. A local locator's 100-real-m
neighborhood can include several competing decks and overlaps;
neighborhood counts cannot be summed or attributed to that
facility. Distances to local published paths are relative plan
diagnostics; paths may share edges, and the nearest path is not
a verified association. No exact private source locator
coordinates are published.

## Seam and vertical sampling method

Count every decoded class and withheld/synthetic/overlap flag.
Select returns within the **union** of the five 100-real-m
native-coordinate circles; exclude withheld/synthetic returns,
not actual good observations that cross an index perimeter.
Measure any good-return coverage both across the union and
within each point's own source index. Header extent is a
separate bounding-rectangle check, not surface coverage.
For per-class ground (2), water (9) and bridge-deck (17) evidence
report raw selected return counts and distinct quantized XYZ
within each tile and union. Coincident XYZ is counted once for
spatial sampling, not asserted to be the same physical LAS pulse;
different elevations at the same XY remain separate observations.

Along the verified shared index edge, use 2-real-m-length bins,
a 2-real-m band on each side, and only complete 2-by-4-real-m
rectangles within one locator circle. Pair each class's
distinct spatial samples on its own tile/side (half-open strips),
record empty/unpaired bins, then compare native NAVD88 median
and combined vertical span. Adjacent median differences may
reflect true terrain slope, stacked structures, samples at
different XY and/or classification; they are **not** exact seam
height discontinuities or clearances. The native seam diagnostic
does not create a mesh stitched to the road or water.

Use the previous validated maintained road/bikeway groups and
per-class source-proximity check (within 5 real m of a center,
second-nearest gap greater than 4 real m is only a nominal
separation heuristic). For each 1-real-m equivalent game-XZ
cell with at least four distinct XYZ samples, record vertical
spread at least 2 real m. This is an observation of mixed
levels, not a grade or vehicle criterion. Never collapse
different elevations into an inferred single deck.

## Actual two-tile evidence

Both LAZ files were fully decoded: **26,301,894 returns** agree
with the two header counts (12,672,759 west; 13,629,135 east).
502 withheld records (west 486, east 16), no synthetic or
overlap-flagged records. Local union: 1,330,233 good returns
of all classes; none outside its own index. The provider
index's shared boundary is 1,000 real m, zero area overlap;
the two actual header XY extents have zero area overlap and
cover all probe bounding squares (zero uncovered area).
All 958/958 complete 10-real-m probe interior cells have at
least one good return, also 958/958 from the owning index.
This does not imply complete surface/mesh or under-deck coverage.

| Class | Raw selected west | Raw selected east | Unique XYZ union | Within-tile repeated XYZ |
| --- | ---: | ---: | ---: | ---: |
| 2 ground | 77,945 | 146,226 | 224,171 | 0 |
| 9 water | 0 | 0 | 0 | 0 |
| 17 bridge deck | 44,002 | 167,035 | 211,022 | 15 |

No exact quantized XYZ or XY shared between tiles for these
selected classes (including no cross-tile different-Z sets at
shared XY). This is consistent with the abutting source index,
not proof that surfaces on both sides meet. In a total of 97
complete cross-seam sampling bins:

| Class | Paired | West only | East only | Neither | Median east-minus-west NAVD88 (real m) | Max combined span (real m) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 62 | 2 | 1 | 32 | -0.030 | 1.35 |
| 9 | 0 | 0 | 0 | 97 | unsupported | unsupported |
| 17 | 34 | 0 | 0 | 63 | +0.010 | **7.03** |

Class 2 paired median differences range -0.415 to +0.410
real m. Class 17 adjacent median differences range only
-0.045 to +0.040 real m, yet one paired bin has 7.03 real-m
combined vertical spread. A near-zero median difference
therefore cannot admit a single seam/deck elevation.

### Hydrographic and directed-path evidence

The local extent has **zero** primary, legacy non-marsh and
legacy marsh polygon area, but two near-coincident primary
and legacy flowline references (72.013621 and 72.013620 game m).
Both I-805 mainlines and four of the six locally present
directed ramp paths make plan contact with hydrographic
flowlines (not water polygons). The two Caltrans river
locators are respectively 69.096 and 61.951 real m from the
named primary Sweetwater River line. The observed absence
of class 9 in these circles, and presence of a mapped flowline,
do not establish a dry channel, physical water width/level or
bathymetry. Do not buffer or widen the river here from either.

Revalidated the exact #659 directed endpoints, node levels,
permissions, complete edge geometry and fresh all-class source
records: I-805 NB 9/9, SB 8/8, SR-54 EB 11/11, WB 9/9.
**37/37 local mainline edges**, and **53/53** local directed
ramp edge occurrences across six paths, all exact matches.
Those 53 edges are distinct within this local ramp screen
(the full M8 scope retains shared trunks). Two other previously
published movements are outside the probe extent; not newly
missing or permission to construct a join. Mainline I-805
has four relative level-changing edges; this does not assign
actual Y or authorization to drive a turn.

Among 13 competing maintained road/bikeway name/class groups,
143,498 class-17 samples are within 5 real m of a reference;
42,796 of them remain ambiguous by the nominal separation
heuristic. The named I-805 SB river inventory locator is
3.022 real m from a published SR-54 EB → I-805 SB path versus
5.166 from the I-805 SB mainline. This is evidence against
choosing a structure solely by the nearest source center.
No actual structure-to-path identity inferred.

| Class | Eligible one-real-m XY cells | At least 2 real-m vertical spread | Max span (real m) |
| --- | ---: | ---: | ---: |
| 2 | 26,042 | 0 | 1.55 |
| 9 | 0 | 0 | unsupported |
| 17 | 21,022 | **185** | **9.62** |

Even among isolated-nearest plan subsets, I-805 SB mainline
has 4/1,249 cells with at least 2 real-m spread (max 8.24),
and I-805 SB ON class 8 has 102/2,572 (max 9.62). The N805-E54
locator neighborhood (5,102 eligible cells, max 1.29) is less
ambiguous in this particular test, but absence of a large
within-cell spread cannot establish facility association,
soffit, deck profile or clearance. Neighborhoods overlap;
do not sum their counts as if independent.

## Datum and physical road hold

All 435,193 distinct selected XYZ samples (ground and class 17)
have valid paired interpolated DEM samples. Median point
minus #658 bare earth is -0.0172 real m for class 2 (5th/95th
-1.123 / +0.962), +10.138 real m for class 17 (5th/95th
+2.673 / +15.723, max +22.816). For class 17 the native
NAVD88 elevation range is 12.69–29.12 real m. Its median
DEM difference times 0.125 is 1.267 game m, **not a physical
opening**. The minimum class-17-minus-DEM observation is
negative (-2.529 real m), another warning against interpreting
the difference as actual floor-to-top distance. USGS bare
earth convention interpolates terrain beneath bridges;
these date/resolution differences and top returns do not
supply underside, floor, thickness or clearance.

The exact original GPS world origin and 0.125 horizontal
scale remain unchanged. Candidate natural Y is still
`(NAVD88_m - 0.765) * 0.125` using the reviewed NOAA station
9410170 numerical origin. Installed 0.28 remains untouched.
Rechecked pinned VDatum: lower reach MHW = 1.379 ±0.093
and LMSL = 0.726 ±0.091 real m NAVD88, upper reach has no
coverage; 1.486 real-m NAVD88 is a conservative land screen,
not a river stage. Do not use these tidal values for
freshwater farther inland.

Physical vehicle geometry remains in game metres:
`roadScale.mjs` nominal 20.6 (four lanes plus shoulders)
or 27.9 (two additional lanes) game-m width. M8 opposing
and ramp-width fit holds, physical structure clearance and
bikeway/access protection remain in effect. No road surface,
new ramp connection, water stage/width, or fitted deck emitted.
The seam **source observation** milestone passes, not
candidate structure or road geometry admission.

## Replay and checkpoint

Use prior M10 official pin-verified tile metadata and four
index components. Privately download only the reviewed
distribution URLs and verify byte lengths and hashes above.
Use the same M8 recovered source set, M1 and M3 receipts
and #658/#659 tool files as M10. Keep all raw sources and
derived visualization outside the checkout. Python with
NumPy, GDAL CLI, Matplotlib, Shapely 2.2.0, pyproj 3.8.0,
laspy 2.7.0 and lazrs 0.9.0.

```sh
TMPDIR=PRIVATE/tmp PYTHONPATH=PRIVATE/python python scripts/gis/review-i805-sr54-structure-crossings.py \
 --frame frontend/src/worldBuilder/generation/binationalFrame.json \
 --elevation-tool PINNED_658/scripts/gis/review-south-bay-elevation.py \
 --freeway-tool PINNED_659/scripts/gis/review-freeway-alignments.py \
 --freeway PRIVATE/m1/freeway.json --freeway-source PRIVATE/m1/freeway-source \
 --dem PRIVATE/elevation-agent --m8-sources PRIVATE/restored-m8-sources \
 --prior-sources PRIVATE/m3/sources --tile-index PRIVATE/index-and-metadata \
 --tiles PRIVATE/two-laz-tiles --output PRIVATE/new-i805-review
PYTHONPATH=PRIVATE/python python -m unittest discover -s scripts/gis -v
git diff --check
```

Actual private 3-panel overlay inspected: separate ground,
no-water-return panel, bridge class, pink tile boundary,
mapped hydrographic paths, roads, bike references and five
numbered locators. Summary SHA-256:
`8638795fc81d49180330ed1ac46cf2b2a6f2e309642c2eb52df5d57abafdffa6`;
private overlay SHA-256:
`86fc96d53bda8f590f36747cd15652d51a4e30fb5c0c0c30b09aa5089177f69f`.
95 local GIS tests (9 new, including synthetic actual LAZ
decode/flags, nonoverlapping index validation, wrong-side and
empty seam bins, native quantization, coincidence and distinct
Z, and flowline without water polygon). Only code, tests and
aggregate source receipt are committed. Persistent workspace
disk remains full; private source/derived bytes in temporary
storage may require regeneration after reconnect.

Next independent source review: east toward Sweetwater
Reservoir, stage-specific shoreline and adjacent natural
ground. The Sweetwater Authority's public 2026 report
[appendix on reservoir elevations, p. 27](https://www.sweetwater.org/DocumentCenter/View/4737/SWA-Dam-Safety-Assessment-and-Reservoir-Storm-Modeling?bidId=#page=27)
explicitly identifies NAVD88 feet for dated freshwater
observations, so review it separately from coastal tides and
older unspecified-MSL/NGVD29 readings. Match time and datum
to a permitted source polygon and DEM; don't infer surveyed
bathymetry or inundation from a hydroflattened raster, fill
river line width, or expand water without separate review.
I-805/SR-54 remains held for structure-specific top/underside
and approach evidence and physical section fitting; do not
move a carriageway or join ramps solely to resolve compression.

No native/device/staging claim, no installed source geography
or save/live data changes, no merge into #655/#638/main.
