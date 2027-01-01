# Terrain residency audit harness

This is a source-only, terrain-only audit for the existing `binational_practice`
world. It transforms authored `terrain-grid` vertices into world X/Y/Z,
identifies nominal AABB edge contacts, compares nearby boundary samples, counts
authored terrain faces, and reports whether the source declares level or LOD
metadata.

It never loads Rapier, admits a sector, evicts support, changes a map, or
measures renderer frames, server ticks, memory, reconnect, or wheel support.
Nominal edge contacts can include stacked decks, parapets, embankments and
other intentionally overlapping pieces. Therefore `candidate_discontinuities`
are review witnesses, not confirmed physical seams. Missing level/LOD metadata
keeps continuity acceptance held.

Pinned input for this run:

- game main: `1db556eb7f0f21140ff7ba8b2aef5f0339985eb4`
- source: `avenlab-server/src/assets/blocks/binational_practice_colliders.json`
- Git blob: `003a6a19b591f1a295462153d7d2622f9e6cfb69`
- bytes: `1,367,744`

Run from the game checkout:

```sh
node scripts/validation/terrain-residency-audit.mjs
node --test scripts/validation/terrain-residency-audit.test.mjs
```

Exact-source analysis at the pinned main produced 2,468 authored objects, 1,481
terrain records, 17,760 terrain faces, and 1,824 nominal edge-contact
candidates. 361 candidates were flagged for unmatched boundary samples or a
vertical delta above the 0.01 m review tolerance; the largest candidate delta
was 208.261229 m. These are not accepted seams: the source has no per-object
level metadata and no LOD metadata, so stacked/bridge/deck interpretation is
unresolved. Native body/collider counts remain null.

The next smallest action is an exact source-owned level/LOD or terrain-tile
manifest receipt, followed by a focused native collision-support test on the
authorized runner. Do not use this output to clear the terrain, road, staging,
or garage-departure gates.


## Source-scope guard

The audit now reports source_scope separately from geometry. The pinned
binational_practice_colliders.json corpus is classified as
held-historical-stock-corpus unless an owner-approved
accepted-1to1-terrain-receipt is supplied. A receipt must identify the
canonical map, horizontal and vertical scale of 1, registered coordinate frame,
terrain revision, and the exact SHA-256 of the bytes being audited. A
source-scope-eligible result still remains offline review evidence; it does not
prove native residency, wheel support, staging, or garage departure.
