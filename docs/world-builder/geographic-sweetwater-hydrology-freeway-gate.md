# Sweetwater — hydrographic reconciliation and directional freeway review

Dec 16, 2026 PT. Inactive M8, #660 child of #655
`cbdf2686b0f577cbcf2bdeb2a9485da5724798b8`, based on shared
world #638 `8936913b77ce71f693213561c2d261402719a2d1`.
Parent #660 `2ee7d8084a2437c25ec767e2c714c54d83d5486d`.
Rechecked current PR heads, comments and author claims; #656–#659
remain open and unchanged. This review is of Sweetwater source
geography and adjacent offline natural land, not the protected I-5/SR-905
native return (#542/#631), #547 urban authoring or #626 streaming.
No change to the earlier SR-75, Point Loma or Coronado holds.
See [integration gate](geographic-integration-gate.md),
[prior coastal/DEM reconciliation](geographic-coastal-terrain-seams.md)
and [mixed-grid terrain](geographic-point-loma-coronado-mixed-terrain.md).

## Sources and rights

Reviewed [SANDAG terms](https://opendata.sandag.org/stories/s/Data-Terms-of-Use/gt4z-srr7/),
[SanGIS end-user notice](https://gis.sangis.org/Documents/documents/SanGIS%20Legal%20Notice.pdf),
[USGS 3DHP open data and limitations](https://data.usgs.gov/datacatalog/data/USGS%3A4e10157a-e4fd-41bf-aff0-6c537d7efbdf),
[USGS legacy NHD](https://www.usgs.gov/national-hydrography/national-hydrography-dataset),
[USGS 3DEP datum](https://www.usgs.gov/faqs/what-projection-horizontal-datum-vertical-datum-and-resolution-a-usgs-digital-elevation-model)
and [NOAA VDatum limitations](https://vdatum.noaa.gov/docs/faqs.html)
before local retrieval. NHD is retired; 3DHP supplements EDH
coverage with NHD. Neither authorizes engineering-grade
water levels, widths, legal access or current as-built design.
SanGIS/SANDAG centerlines are generalized source references,
and the game fit may be finer than their appropriate scale.
Source-derived coordinates and layouts remain private.

One bounded envelope includes all 12 published I-5/SR54 and
I-805/SR54 directed source paths and adjacent Sweetwater
reach (not the reservoir or SR-905 native fixture), plus 24
game-m source-query padding. Check provider layer identity,
exact count, complete feature geometry using unique query IDs,
then compare the post-fetch ID set. This is completeness
evidence, not a provider transaction/snapshot guarantee.
Acquire both current
[3DHP service](https://3dhp.nationalmap.gov/arcgis/rest/services/usgs_3dhp_all/FeatureServer)
and [legacy NHD service](https://hydro.nationalmap.gov/arcgis/rest/services/nhd/MapServer)
with explicit WGS84 2D output. No source hydrographic Z is
used. Fresh [Roads_All](https://geo.sandag.org/server/rest/services/Hosted/Roads_All/FeatureServer/0)
(2,582 features) and independent [Bikeways](https://geo.sandag.org/server/rest/services/Hosted/Bikeways/FeatureServer/0)
(507 features) use the same bounded envelope and include
all street classes and access, not the street-density pilot.
All 30 new exact source files, private scope/windows and output
digests are pinned in the source tool; do not distribute
raw data, coordinates, GIS extracts, overlays or derived geometry.

| Hydrographic layer | Complete features |
| --- | ---: |
| 3DHP Flowline (50) | 65 |
| 3DHP Waterbody (60) | 15 |
| 3DHP EDH workunit footprint (90) | 0 |
| Legacy NHD Flowline (6) | 70 |
| Legacy NHD Area (9) | 6 |
| Legacy NHD Waterbody (12) | 14 |

All 80 of the selected 3DHP hydrographic features report workunit
`NHD`; the queried EDH workunit layer is empty here. This is
not two independently surveyed channels. It is a comparison of
current and legacy schemas/releases. 3DHP flowline includes
39 channel lines, 22 waterbody connectors, three surface
connectors and one unenforced connector; waterbody includes
nine lakes, five rivers and one ocean/great-lake label.
Legacy polygon classification retains additional marsh records.

## Actual polygon and flowline evidence

Project the exact geometry into the unchanged frame, keep
complete features locally, then clip calculations to the
unpadded private study envelope. Validate polygon and line
geometries including holes; union without buffering into
water, interpolating gaps, redrawing banks or converting
flowlines into invented channel widths. Distinguish the
open-water references from legacy **SwampMarsh** (FTYPE 466,
[USGS code definition](https://www.usgs.gov/ngp-standards-and-specifications/national-hydrography-dataset-nhd-data-dictionary-feature-domains)).
Scoped aggregate:

| Comparison | game-m² |
| --- | ---: |
| 3DHP polygon union | 5,830.216 |
| legacy NHD polygon union (including marsh) | 14,089.143 |
| shared area | 5,830.213 |
| legacy-only polygon area | 8,258.930 |
| legacy marsh-only against 3DHP | 8,258.927 |
| legacy non-marsh-only against 3DHP | 0.003125 |
| 3DHP-only polygon area | 0.002752 |

Nearly the entire apparent discrepancy is the four retained
legacy marsh records, not source evidence that the water
channel grew by 8,259 game-m². Marsh is a separate no-build
review reserve, not permanent water or an expansion. The
primary flowline length is 2,467.034 game m, legacy 2,769.546;
all primary line length lies within 0.01 game m of legacy.
Exact shared line length is zero despite the close geometric
match: the service outputs do not coincide at exact precision.
Do not read this as evidence of separate physical rivers. Legacy contains coastline flowline records
not included in the primary flowline schema. This is
numerical/source-schema agreement, not field accuracy.
Neither water-surface geometry nor bathymetry is emitted.

## Explicit vertical and physical separation

Keep original origin, 0.125 horizontal factor and candidate
natural vertical 0.125; current installed 0.28 stays untouched.
USGS 10 m NAVD88 terrain still uses the common numerical origin
`Y = (NAVD88_m - 0.765) * 0.125`, tied to NOAA San Diego
9410170 (1983–2001). Fresh VDatum probes use original named
Sweetwater River vertices, selected deterministically by
two fixed longitudinal fractions of the review envelope.
WGS84 to NAD83(2011) operation has nominal 2 real-m horizontal
accuracy, not survey-grade proof. Explicit NAVD88-zero
conversion to MHW/LMSL:

| Probe | MHW NAVD88 real m | LMSL NAVD88 real m |
| --- | ---: | ---: |
| Lower reach | 1.379 (±0.093 reported) | 0.726 (±0.091 reported) |
| Upper reach | unsupported | unsupported |

Upper reach returns `-999999` with no uncertainty for BOTH
transforms. This is no coverage, **not** a height or zero.
Do not extend any coastal tide datum as a physical inland
water stage. The existing 1.486 real-m NAVD88 conservative
stencil sensitivity remains above lower MHW + reported
uncertainty (1.472); it is a land screen only. The fixed MSL
reference is a numerical vertical origin for the land pilot,
not local tidal truth. This does not establish river depth,
reservoir elevation, deck height or freshwater level.

Vehicle dimensions, lane width and structural/vehicle
clearance remain physical game metres; do not multiply them
by 0.125. Current source
`frontend/src/worldBuilder/generation/roadScale.mjs`
(`575384b136f4e9ccaba0c836c3e444a5793f6d8b825fd335c3a672f8f24fead9`)
defines four 3.65 m lanes + two 3 m shoulders = 20.6 game m;
six lanes including two auxiliaries would be 27.9 game m.
The existing road generator's outer guide/asymmetric widening
and fitted heights are not actual source survey geometry.
No assignment of new road, ramp, approach or structure Y.

## Directional road audit, no fabricated join

Graph #659 and its exact four-class source receipt from M1
are read using the pinned tool source, not the older separate
Freeway/Highway ID spaces. For each source-supported ramp
movement, replay the original feature ID, node + relative
level, forward/reverse permissions and full directed geometry.
Recheck this against the fresh all-class same-provider query,
including status and exact geometry. At a boundary, never
create a chord to cover an unequal provider endpoint; split
nominal plan runs instead. A planar crossing not sharing
the exact endpoint and node + level is not a connection.
Even a shared endpoint and relative level is not turn
permission or measured physical vertical order.

- 12/16 enumerated directional movements have published
  I-5/SR54 or I-805/SR54 paths; four held (all at I-5/SR54).
  115 path edge occurrences, **115 fresh full geometry and
  directed identity matches**, zero path endpoint gaps.
  101 distinct directed edges, 14 reused by multiple paths;
  keep shared trunk identity, not one duplicate mesh per movement.
- 120 mainline source edges in scope, all 120 fresh matches.
  The nominal 20.6 m mitered plan screen follows actual raw
  source vertices using the existing crossSections formula,
  no offsets or smoothing. Four-lane width is a deliberately
  lower diagnostic than some six-lane auxiliaries, not a
  fitted corridor. Exact duplicate source vertices are
  removable only for normals; noncoincident boundaries are
  separated. 38 invalid faces in scope are held/excluded,
  so measured overlap is not proof of total fit.
- Within the screened unique physical features, 248 exact
  coincident same-node/level plan contacts and **134 non-join
  planar crossings**. The latter do not authorize invented
  connections or assign physical bridge levels.
- 8/12 ramp paths intersect a hydrographic line reference;
  4/12 contact polygon area (all four contact primary water
  reference; none of those ramp centerlines contacts the legacy
  marsh polygon itself);
  11/12 contact mapped bikeway centerlines; all 12 have at
  least one existing Caltrans locator within 20 game m.
  These are plan-only contacts (edge and locator evidence),
  not roadway/bridge geometry or vehicle clearance.

| Opposing mainlines | Valid nominal plan overlap, game-m² |
| --- | ---: |
| I-5 | 8,130.146 |
| I-805 | 7,977.303 |
| SR-54 | 4,415.794 |

These incompatible side-by-side vehicle-scale widths at the
unchanged 1:8 frame remain a genuine scale-fit problem.
Nominal source width probes also encounter hydrographic
polygons and bike lines. Do not shrink lanes, shift
carriageways, move a bikeway, eliminate real parking/access,
or flatten/sculpt a deck from the DEM. No road or ramp
geometry admitted. The 4 held movements are not permission
to manufacture missing exits; the 12 are still source paths,
not verified playable physical links.

## Isolated candidate land, exact mixed-grid seams

64 private 32 game-m tiles selected as four contiguous 4x4
blocks: lower Sweetwater, middle Sweetwater, I-805/SR54
approach, and upper local reach. Alternate 2 and 4 game-m
cells. Use the M7 exact coastal/wetland/CUSP and valid
ground-stencil gates and 1.486 datum sensitivity. In addition,
hold polygon and line reference proximity within the
2.500539 game-m existing review margin. A river/flowline
reserve is not a physical river width. Preserve all source
transport centerlines, local/bike 12 game-m + margin,
larger freeway/highway/ramp 16 game-m + margin (conservative
review reserve, not validated clearance), all Caltrans
locator proximity at 20 game m. Parcel, parking and
as-built footprints remain unresolved.

| Pilot area | Eligible cells | Inactive triangles |
| --- | ---: | ---: |
| Lower Sweetwater | 0 | 0 |
| Middle Sweetwater | 19 | 44 |
| I-805/SR54 approach | 24 | 54 |
| Upper local reach | 61 | 122 |
| Total | 104 | 220 |

10,240 cells evaluated, 10,136 held. Prior coast/datum gate
alone clears 6,588, of which 23 acquire a hydrographic hold.
After all established transport/structure reserves, 105
would clear, but one additional polygon reserve holds a
cell, leaving **104 / 500 game-m²** across six tiles.
The private overlay identifies the new held cell rather
than silently covering it. A separate private distance readback
finds this cell is 0.357118 game m from the NHD marsh polygon,
6.933408 from the primary polygon and 6.933410 from the
flowline reference: the extra marsh reserve is materially relevant. Geometry Y 0.3160–2.0895 game m.
220 readback upward triangles, 160 distinct XZ vertices,
projected area 500 exactly, maximum edge incidence 2.
Source centroid interpolation residual median 0.004732 and
maximum 0.129505 game m; not absolute survey error or
physical contact acceptance.

104 adjacent tile pairs, 1,664 half-edges; **7 eligible mixed
half-edges**, independently sampled shared Y delta 0, four
distinct coarse midpoints whose naive interpolation errors
have median 0.006002 and max 0.023127 game m. 1,657 remain
held (8 one-sided, 1,649 both held). This is deliberately
incomplete offline land tessellation, not a native LOD,
collision, roadway seam or streaming acceptance.

## Reproducibility and scope of test

Private 30-source hashes and window digest are in the
review tool. Both primary and legacy source queries are
reproducible under current published schemas; changed
responses require new review. Use Python/NumPy, existing
GIS/GDAL/matplotlib environment, Shapely 2.2.0 and
pyproj 3.8.0 (locally installed into a private Python path,
not shipped). No source data is checked into Git.
Use private directories with enough disk space for the
DEM temporary conversion.

```sh
PYTHONPATH=PRIVATE/python python scripts/gis/fetch-sweetwater-source.py --terms-reviewed \
 --frame frontend/src/worldBuilder/generation/binationalFrame.json \
 --scope PRIVATE/study.json \
 --elevation-tool PINNED_658/scripts/gis/review-south-bay-elevation.py \
 --output PRIVATE/new-sweetwater-sources
PYTHONPATH=PRIVATE/python python -m unittest discover -s scripts/gis -v
TMPDIR=PRIVATE/tmp PYTHONPATH=PRIVATE/python python scripts/gis/review-sweetwater-geography.py \
 --frame frontend/src/worldBuilder/generation/binationalFrame.json \
 --coast PRIVATE/m1/coastal.json --elevation PRIVATE/m1/elevation.json \
 --freeway PRIVATE/m1/freeway.json --freeway-source PRIVATE/m1/freeway-source \
 --freeway-tool PINNED_659/scripts/gis/review-freeway-alignments.py \
 --elevation-tool PINNED_658/scripts/gis/review-south-bay-elevation.py \
 --m1-summary PRIVATE/m1/validation/summary.json --m3-summary PRIVATE/m3/validation/summary.json \
 --m7-summary PRIVATE/m7/validation/summary.json --prior-sources PRIVATE/m3/sources \
 --dem PRIVATE/elevation-agent --sources PRIVATE/new-sweetwater-sources \
 --windows PRIVATE/sweetwater-windows.json --output PRIVATE/new-sweetwater-review
```

76 local GIS tests passed (12 new): empty EDH coverage,
changed source IDs, exact polygon holes, no inferred
channel width, hydro holds, NOAA no-coverage sentinel,
fresh one-way/level/geometry checks, non-join planar crossing,
source endpoint gap preservation, nominal ribbon footprint.
Private overlay and actual readback seam detail inspected.
Summary SHA-256 `65c71f1a23c9107968778a586ba274d1cac5649c09736f321bc8c04d338af4dd`;
mesh SHA-256 `2c644e72fa993d365262bbc2864936d1cf458bbb0cb1d3ad3d8511afdc781a1b`;
private hold-distance readback SHA-256 `84ecbc83d67caff806393aae68a2a12e0f0ab25142c8dc40daefa519a927ea18`.
Local persistent scratch volume reported no free available bytes;
private receipts remain in the access-restricted local temporary
review directory, not in Git or external storage. If it is
cleared before the next review, reacquire privately with the
pinned terms/schema and revalidate the receipts.
No native, gameplay, device, collision, installed road,
water, navigation, release, deployment, live-room or save
change. No restricted geodata, images or mesh published.

Next independent action: inspect authentic Sweetwater
I-5/SR54 and I-805/SR54 crossing-specific Caltrans
structure records and available classified 3DEP source
tiles; hold actual deck heights, soffits, separation and
physical vehicle clearance until adequate tied evidence
exists, with no overlap of the protected SR-905 native
return work. Further east toward the actual reservoir,
obtain freshwater-stage/bathymetry and shoreline evidence;
do not infer tide inland or enlarge a river/lake without
a separate reviewed gameplay fit. Continue to preserve
real street circuits, parking/access and independent
road/streaming claims.
