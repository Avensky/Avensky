# Geographic rebuild integration gate — Dec 15 2026

The owner superseded the equal-spacing and exaggerated-elevation policy:
preserve the current 1:8 horizontal world frame, real GPS geography and
natural slopes as closely as possible. Target a matching 1:8 natural
terrain vertical scale rather than the installed 0.28. The only creative
land-use changes are reducing streets/buildings and explicit expansions
of rivers/lakes. Usable vehicle width and structural clearance are local
engineering constraints, not permission to redraw the geography.
Keep the installed frame intact until a reviewed migration.

## Child review set (source-only, open drafts)

- #657 shoreline: 3,594 exact source vertex-event bands, 0 unresolved
  bands, independent parity check on 4,360 rows, 888 wetland parts.
- #658 elevation: USGS 3DEP bare-earth + NOAA datum; median 3.980 and max
  42.827 game m old-to-source difference at 541 comparable land nodes.
  310 SR-75 stations range 2.906–8.312 m NAVD88; matching terrain factor
  preserves sampled slopes (max 0.890%). Bridge/tunnel decks not inferred.
- #659 freeways: 34/47 authored sections have reference XZ fits, 32/48
  queried directional ramp movements supported; remaining source links
  held. Opposing GPS center spacing is smaller than nominal vehicle-scale
  pavement width, so direct replacement is not permitted.
- #656 streets: 180/467 eligible two-way street segments retained in
  initial pilot, 59 source segments form a 502.686 game m closed circuit.
  Unresolved records and access-dependent streets are not deletion
  candidates until inventory verified.

## First joint footprint screen

The #655 SR-75 connected reference, #657 land/water bands and #656
private circuit were loaded together. Same frame revision and scale.
Measure every game metre of route arclength (midpoint samples, not
source-vertex count). Probe center and outer endpoints at the normal to
each source polyline segment. The compiled draft #638 SR-75 two-way
traffic ribbon has a measured 12 game m width; the street circuit's
8 game m width is a review assumption, not a gameplay fit.

| Probe | Center samples on land | Samples with one or both edges not on land |
| --- | ---: | ---: |
| SR-75 12 m physical ribbon | 1,545/1,545 | 204/1,545 |
| Street circuit 8 m provisional footprint | 503/503 | 0/503 |

No new coastline fill or coordinate changes were made. Even the narrow
corrected shoreline cannot support a blanket pavement width at every
station. Choose verified existing structures/engineering offsets and
review local width requirements, or hold the physical fit. Never widen
the entire isthmus or move the road inland arbitrarily. The street
probe is only a screen: it does not validate corners, offsets, grade,
clearance, traffic, parking, parcel access or collision.

```sh
python scripts/gis/review-coastal-road-footprints.py \
 --coast PRIVATE/coastal-plan.json --strand PRIVATE/strand-gps-audit.json \
 --circuit PRIVATE/coronado-pilot-private.json \
 --strand-width 12 --circuit-width 8
python -m unittest discover -s scripts/gis -p test_review_coastal_road_footprints.py -v
```

Four synthetic tests passed; actual source joint probe results above.
Inputs remain local/private; regenerate from the child PR source tools
and verify hashes/terms as documented, not from copied GIS assets.

## Next implementation order

1. Reconcile candidate frames/datum; use exact shoreline mask as
   terrain boundary, preserve wetland no-build areas; terrain data on
   land only, no invented bathymetry, and explicit river/lake override.
2. Fit at-grade road footprints and physical corridor widths without
   moving the source corridor. Resolve real bridge decks, tunnel
   elevations, clearance and directional ramp topology separately.
3. Rebase street/parcel plans onto source roads after required access
   inventory and parking capacity assessment; keep genuine circuits and
   non-event connections, protect existing saves/IDs and rail alignment.
4. Isolated candidate build, overlays, native BRZ/Sierra drive tests,
   shared world streaming/collision and reconnect. No deployment or
   merge into #638/main until fixed and independently reviewed.

A 1:8 natural terrain scale is the proposed correction; no installed
vertical map, elevations, road decks or physical street meshes have been
modified by this evidence package.
