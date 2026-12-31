# I-5/SR-905 early heavy-truck arc support

Independent Validation parent
`a995d0c9da265424b5eedb86047ee06a0c2eafcc` reproduces Road Integration
revision `fd26bd6dccb8b77a9d4be8bab6e96edddf403da4` against installed source
`f786ff72879b2acc134aae3755ae703cfd0e4f34`. The source collision document
remains SHA-256
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`.
The regenerated `south-bay-i5-sr905-early-truck-arc-v1` fixture hashes to
`d7fcb6e692739e41a82d04df202137c91ea52ca31292b660acd4fcb599779f21`.

The standalone test does not import Road Integration's polygon-intersection
helpers. It independently tessellates all 32 arc segments, clips each triangle
against the committed `bi-i5-0-1` freeway and `bi-sr905-west-0` receiver
ribbons, subtracts any shared coverage, and interpolates both committed
support heights at the join to `bi-i5-905-ramp-0`.

| Offline source measurement | Result |
| --- | ---: |
| Arc plan area | 111.450891 m² |
| Covered by west receiver | 60.667770 m² |
| Covered by freeway ribbon | 22.930394 m² |
| Shared receiver/freeway coverage | 0.000000 m² |
| Outside both committed ribbons | **27.852727 m² (24.991%)** |
| Segments with some unsupported area | 0–15 of 0–31 |
| Segments with no support from either ribbon | 11–12 |
| Maximum unsupported segment area | 3.482840 m² at segment 11 |
| West receiver above ramp at the join | **0.030533 m** |

The unsupported interval is contiguous. Although the 15 m plan radius clears
the prior optimistic heavy-truck wheel-center lower bound by 0.115400 m, that
does not establish pavement support. The emitted fixture is a two-dimensional
row study; it supplies no continuous fitted surface, tread/chassis clearance,
or native wheel-contact evidence. The 30.533 mm join difference is an authored
support-height comparison, not an observed wheel step.

Run from the validation branch root with Node 24 and both revisions available:

```sh
git fetch origin fd26bd6dccb8b77a9d4be8bab6e96edddf403da4 f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test scripts/validation/i5-sr905-early-truck-arc-support.test.mjs
```

One offline case passes. This is a new scripted source-geometry reproduction,
not native driving, installed-world activation, staging, multiplayer or
physical-device evidence.

**Actionable failure:** keep the early-arc study inactive. Road Integration
owns a continuous 3D taper/surface that covers the 27.852727 m² gap, removes or
acceptably blends the 30.533 mm join difference, preserves lanes 3602 → 4290
and then resubmits a named revision. Independent Validation should repeat this
same clipping and height check before native stock-BRZ or heavy-truck replay.
The separate Coronado 4600→4602 original-input native gate remains open and
unchanged.
