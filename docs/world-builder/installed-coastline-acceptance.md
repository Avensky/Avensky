# South Bay installed shoreline acceptance — 2026-12-17

Owner's latest satellite reference supersedes guessed plan geometry. Preserve
San Diego Bay, Point Loma, North Island, Coronado, Silver Strand and Imperial
Beach as source geography in the existing 1:8 frame. The enlarged Sweetwater
river is the only requested geographic exception; mudding is a gameplay
surface assignment on already-existing marsh ground, not permission to fill
saltwater or relocate the shore. Correct the curved Coronado Bridge from
directed GPS source and fit the approach/deck geometry independently.

This gate compares **compiled native terrain triangles** to #657's private
coastal-plan-source rather than comparing two copies of an input vector.
It intersects actual triangle planes at sea level, unions dry intervals on
each row, and reports missing bed coverage, land created in reference water,
and reference land inundated. The default row interval is 0.5 game m and
every exact source band also gets a midpoint sample. The provisional
maximum aggregate mismatch tolerance is 0.1 game m per row, not a claim of
survey accuracy. Road decks (firm or traffic surfaces) are excluded; mud
surfaces count as natural. Pass does not replace continuous boundary/mesh
analysis or native tests. Do not relax the tolerance to hide wrong geography.

Run on the private source and a separately generated installed candidate:

```sh
python -m unittest discover -s scripts/gis -p test_check_installed_coastline.py -v
python scripts/gis/check-installed-coastline.py \
  --coast PRIVATE/coastal-plan.json \
  --world PRIVATE/binational_practice_colliders.json \
  --river PRIVATE/approved-river-exception.json
```

The optional mask must be a JSON object with kind
`approved-freshwater-river-exception`, the exact coastal source frame,
a non-empty approvalReference, and polygons in projected X,Z coordinates
(each polygon is an outer closed ring plus optional closed hole rings).
Derive and review the specific river bounds from the approved enlarged
river; never use a region-wide exception. If omitted, zero exceptions are
allowed. The mask only excuses reference-land-to-water cuts, never fills
over reference coastal water; the script does not authenticate the
approval reference or independently establish freshwater provenance.

By default the gate inspects natural, solid terrain-grid objects prefixed
`binational-land-` and `south-bay-coast-` following the current shared
generator. If a new mesh adapter emits different natural terrain IDs,
pass all relevant prefixes with repeated `--ground-prefix` arguments;
review selection and terrain representation to ensure complete coverage.
Use the actual water datum in the generated frame; no private input
coordinates, hash-derived geometry or screenshot imagery are committed.
CLI emits local aggregate measurements, private input hashes and up to
12 failed row diagnostics; nonzero exit indicates failure.

Nine synthetic regressions passed locally: unchanged shore, shifted shore,
land-only freshwater exception, missing bed, island/channel, deck exclusion,
invalid source, river hole, mud terrain. At pinned #638 head 8936913b77ce71f693213561c2d261402719a2d1, compared the actual compiled 3,461-object layout against the freshly regenerated #657 source: **7,953 of 7,954 rows failed** (7,744 natural triangles in the domain). Maximum aggregate excess dry width: 596.077 game m; maximum aggregate flooded reference-land width: 743.470 game m; maximum missing bed width: 0.000020 game m. No river mask was provided for this baseline, so the latter flooding measure may include approved enlarged river cuts. This is an aggregate per-row discrepancy, not a point displacement. Source and layout SHA-256 were recorded locally. A new native candidate has not yet been evaluated. Require a real candidate run, independent water visual coverage
and shoreline overlay, measured elevation/bathymetry, bridge deck and
approach fit, road graph and native collision/streaming/driving checks.
No existing map or saved IDs changed. No merge/deploy approval.

## Independent corrected horizontal candidate

`check-coastal-plan-mesh.py` independently intersects actual classified
mesh faces (not source bands copied into a comparison artifact). Run:

```sh
python scripts/gis/check-coastal-plan-mesh.py --coast PRIVATE/coastal-plan.json --mesh PRIVATE/coastal-plan-mesh.json
python -m unittest discover -s scripts/gis -p 'test_check_*coast*.py' -v
```

14 total tests passed locally. Actual candidate: 297,168 horizontal faces,
7,954 rows, **zero failed rows at 1 mm aggregate row tolerance**. The
maximum excess/missing land width was 0.000100121/0.000052799 game m,
with 24 rows exceeding a 1 micrometre threshold (rounding at extremely
shallow source edges). This demonstrates horizontal source reproduction,
not a native world installation, elevation, renderer, water or collision
fit. The plan is much too dense for indiscriminate global collider
installation; use bounded compact sector constraints and measured heights.
