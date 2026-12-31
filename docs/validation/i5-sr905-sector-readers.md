# I-5/SR-905 crossed-sector collision readers

Independent Validation checkpoint on `pipeline/world-road-regressions`, parent
`b459f730a2ba23d0d33ad5be3ca971d41d2dd07c`. The installed source is current
main `f786ff72879b2acc134aae3755ae703cfd0e4f34`. The exact Road Integration
target is draft #542 `f311e2ca52ea68859198413a12b00d5a5b322749`, using disposable candidate
`south-bay-i5-sr905-receiver-fit-v1` with replacements SHA-256
`09c56630774320a0aaeaee809fdc0ecb1e0ecf05619e0a7b4fc32d20e071c7aa`.

The standalone regression transforms the five named road collision ribbons to
world bounds and indexes each immutable placement into every touched 512 m
cell, separately from its one stable owner cell. It then samples the two ramp
lanes and their ten immediate successors at no more than 0.25 m spacing. Every
lane sample cell must retain a reader reference to its road collider.

The source and fitted candidate both contain five unique placements and 12
cell-reader references. The receiver fit preserves every stable object ID,
owner cell and crossed-cell set. A home-cell-only index reproduces seven absent
reader references across `bi-i5-1-0`, `bi-sr905-west-0` and `bi-sr905-0`.
Southbound I-5 successor lanes 3606–3608 each cross cells `s_2_4`, `s_2_3`
and `s_1_3`; all three are covered by `bi-i5-1-0`. Removing only its `s_2_3`
reader in memory makes the control fail.

Run from the validation checkout with Node 24, the pinned commits fetched and
the existing frontend dependencies available:

```sh
git fetch origin main refs/pull/542/head
node --test scripts/validation/i5-sr905-sector-readers.test.mjs
```

This is revision-bound offline source and reader-accounting evidence. It does
not implement runtime streaming, allocate or evict native colliders, prove
wheel contact, measure server memory/tick time, or establish staged/two-player
driving. World Core owns native reference-counted retention and create-before-
remove lifecycle behavior. Road Integration retains geometry ownership. The
next Independent Validation action is the exact native lifecycle replay on
#626 when an authorized Rust runner has sufficient writable space; the
original-input Coronado 4600→4602 repeat still separately awaits its trace.
