# Silver Strand: private road footprint acquisition gate

This offline review helper follows the measured land-only milestone in
[`silver-strand-streamed-staging.md`](../../docs/world-builder/silver-strand-streamed-staging.md).
It does **not** create game roads or approve movement, and it does not change
the normal staging room or the 351-window land test.

Run from `tools/silver_strand` with Python 3.11+ and Shapely 2.x:

    python -m unittest -v test_road_footprint_review
    python road_footprint_review.py /private/routes.json \
      ../../avenlab-server/src/assets/strand-game-mesh.json /private/new-review \
      --manifest-sha <trusted-manifest-sha256> --mesh-sha <trusted-mesh-sha256>

The output directory must not exist. Input and output geometry and associated
survey provenance stay private. Pin both complete files independently. The
script expects:

- `map_id: "binational_practice"`, `crs: "EPSG:6340"` in projected E,N metres.
- `indexed_window_keys`: canonical integer [west,north] 10 m source-window
  keys. The set must contain all reviewed mesh keys. Index membership is not
  proof of dry ground.
- `routes`: separate objects with unique `id`, `radius_m` and `coords_en`
  (ordered [E,N] pairs). Directions and structure levels remain separate
  references, including coincident lines. The radius is a source-acquisition
  envelope; specify the chosen shoulder allowance and review halo outside the
  tool. It is not lane width or a surveyed road edge.
- Optional `hold_regions`: unique IDs and projected two-dimensional GeoJSON
  geometry for unresolved structures, shore contacts and level crossings.
  Missing tags do not mean safe.
- A revision-pinned `avensky-game-terrain-mesh` with the exact canonical
  1:1 frame, 10 m grid and reviewed keys. Only keys are consumed; no new
  elevations are derived.

The complete positive-area footprint partitions onto the native quarter-metre
pixel-centred lattice, including shoulders and the requested halo, not merely
the reference line. The helper rejects a truncated partition. Window keys are
deduplicated across directions, but the per-reference area totals are not
additive where the footprints overlap. The queue sorts by geometric proximity
to the reviewed land, not road distance or connectivity.

`summary.json` records route-by-route areas, window counts and explicit hold
tags. `windows.csv` separates reviewed terrain, indexed-but-unreviewed and
not-in-index; the latter is not necessarily missing publisher coverage.
Every row remains on HOLD, even when all terrain keys are reviewed. Do not
use these reports as a collision or navigation manifest.

## Before native road integration

Use the nearest small source-road slice for a terrain/shoulder and access
review. Verify the entire support footprint against source cells and current
dry-land classifications; independently review vertical datum, actual pavement,
bridge/underpass supports and connected levels. The road-reference buffer is
not a driveway from the existing trial. Keep unresolved channel and deck
crossings closed. Only a subsequent source-bound road/deck payload and native
paired vehicle and client geometry tests can justify staged road travel.
