# Sweetwater: short rail span and full physical cross-section review

**Inactive draft only.** This is a locally enlarged, independently measured-width
review module, not a modification of the regional 1:8 world. The owner annotated
the two ramps over the rail corridor; long aerial approaches are inappropriate.
The westbound SR-54 connector to I-5 south descends toward the receiving lane;
the rail crossing is a short bridge between two embankments. The distinct I-5
and river flyover spans farther along that connector must not be removed.
The E Street feed and merge identities from the previous review are unchanged.

## Dimensions and source scope

Use two proposed 12 ft travel lanes, 5 ft left shoulder and 10 ft right
shoulder (3.6576, 1.524, 3.048 m; 11.8872 m overall paved width).
These are nominal physical design values informed by Caltrans HDM Chapters
300/500, not surveyed lane count, taper or shoulder widths for this interchange.
The separate bike path has 10 ft pavement, 2 ft shoulders each, 3 ft lateral
clearance each side of pavement, and desired 10 ft headroom, informed by HDM
Chapter 1000. The provisional 2.5 m half-width rail buffer and 6.5 m rail
headroom are **illustrative game envelopes, not railway standards**. Real rail
clearance, track grades, overhead-line heights and as-built road decks must be
verified independently.

SANDAG Rail_SG was queried privately; 63 source features with ID and count
verification, along with the earlier complete 143-feature bicycle inventory.
Blue Line and freight track crossings and the nearby trail are screened as
independent corridors. The module reuses the previously verified road, hydro,
wetland and raster inputs; the DEM is ground, not deck elevation. Retain both
bank trail reserve corridors and separate railway spurs. Do not commit GIS
downloads, source-derived coordinates, rendered private geometry or map exports.

## Review result

At the unmodified 1:8 centerline spacing, the proposed physical road surfaces
overlap by 178.79 m² and intrude into the reserved river bank by 103.43 m² in
the selected section. The local reference algorithm searches a widening factor
in increments of 0.25; the first screened fit is 4.25x the regional horizontal
frame, with approximately 1.03 m nearest pavement separation, zero pair
overlap, zero riverbank-reserve and rail-spur overlap. This is only a local
physical-fit study, not an approved enlargement or new regional scale.

The isolated crossing portion of both ramps (not full connector lengths):
| Route | Local centerline | Land approaches | Single short span | Model minimum bike clearance |
| --- | ---: | ---: | ---: | ---: |
| SR-54 WB to I-5 S | 146.65 m | 114.21 m (77.9%) | 32.43 m | 7.58 m |
| SR-54 WB to I-5 N | 168.94 m | 127.95 m (75.7%) | 40.99 m | 7.88 m |

Both rail soffits have 6.70 m nominal clearance in this model, not independently
measured. Segment obstacle checks are based on the complete asymmetric deck
sweep rather than its centerline alone. Bridge intervals combine contiguous
track and trail obstructions; the land-side 2 m abutment pads passed obstacle
screening. Model slab depth is illustrative 0.65 m.

Earthwork uses a quintic eased toe, nominal 1V:3H maximum on unconstrained
uniform free sides, with protected cells withheld. This is not a universal
slope certification: changing base grades, constraints and retaining details
can alter realized slopes. A cell touching an exclusion is withheld in its
entirety; all four vertices are protected so mesh triangles cannot introduce
fill into a corridor. The private mesh preview raised 21,238 of 48,616 vertices,
blocked 18,750 cells and raised zero protected vertices. Support shoulder
probes outside bridge ranges were 99.48% and 98.83% for I-5S and I-5N,
respectively, before modeling abutment-pad coverage; residual transition
and toe gaps still require detailed fit. The constrained toes require designed
retaining transitions rather than sheer cut-offs.

## Reproduce locally

Use the external private directories and source receipts from the prior review.
Install the existing scientific GIS dependencies; keep all derived data outside
the working tree. Run:

```sh
python scripts/gis/review_sweetwater_short_spans.py \
  --sources PRIVATE_SOURCE_DIRECTORY --previous PRIVATE_EXIT_GEOMETRY_JSON \
  --masks PRIVATE_SUPPORT_MASKS_JSON --dem DEM_RASTER \
  --dem-info DEM_INFO_JSON --dem-receipt DEM_RECEIPT_JSON \
  --output PRIVATE_EXTERNAL_OUTPUT_DIRECTORY
PYTHONPATH=scripts/gis python -m unittest discover -s scripts/gis -p 'test_review_sweetwater_short_spans.py'
```

The source-only earthwork helper takes the private local mesh grid and base
elevations, candidate decks, and union of protected polygons. It returns the
fitted terrain plus diagnostic counts. Do not use it on live terrain until
activation gates pass. Five new tests and fifteen predecessor tests passed
locally (20 total).

## Activation remains held

Fit the approach transitions into the unchanged regional road network without
overlapping lanes or breaking neighboring alignments; resolve the underlying
scale conflict with the owner, including E Street shoulder/taper and radius
gates. Verify actual lane counts, widths and speeds, surveyed road/rail/path
elevations, actual two-bank trail geometry, shoulder-grade transitions,
abutments, retaining and hillside slopes, wetland/no-fill boundaries,
collision and native bicycle/train/vehicle traversals. Preserve independent
bridge spans over the river/I-5. No shared-world edits, merge or staging
deployment from this source-only review.
