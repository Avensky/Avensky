# I-5/SR-905 early taper elevation conflicts

Independent Validation parent
`b747d748e4ecd07123dfbd5ac6703501f20577ac` reproduces Road Integration
revision `ec72060eeee2ffdf351d00ebe5df44f198293acd` against installed source
`f786ff72879b2acc134aae3755ae703cfd0e4f34`. The source collision document
remains SHA-256
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`.
The emitted `south-bay-i5-sr905-early-taper-arc-v1` placement hashes to
`e51e568d35dbcfffb39d1ac722975ceed29edb60006257b5ab8c7e1d5115fb95`.

The standalone regression materializes the road owner's generator at its exact
revision, then independently reconstructs every serialized terrain vertex and
triangle. It uses a validation-local convex clipper and barycentric height
interpolation; it imports none of Road Integration's overlap or object-height
helpers. The 49-row strip is one solid firm terrain grid with 96 nondegenerate
triangles.

| Offline source measurement | Result |
| --- | ---: |
| Overlap with `bi-i5-0-1` | 345.319125 m² |
| Maximum above `bi-i5-0-1` | **0.331732 m** |
| Overlap with `bi-sr905-west-0` | 60.667770 m² |
| Maximum below `bi-sr905-west-0` | **0.300966 m** |
| Overlap with `bi-i5-905-ramp-0` | 36.531143 m² |
| Maximum below `bi-i5-905-ramp-0` | **0.089338 m** |

The strip is continuous as serialized, but continuity alone does not make it
fit the installed supports. Matching the final receiver edge still leaves an
89.338 mm upstream ramp conflict, and the linear profile crosses more than
0.3 m above/below the freeway and west receiver. These are authored-triangle
height differences, not observed suspension travel, wheel contact, chassis
clearance or vehicle damage.

Run from the validation branch root with Node 24 and both revisions available:

```sh
git fetch origin ec72060eeee2ffdf351d00ebe5df44f198293acd f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test scripts/validation/i5-sr905-early-taper-elevation.test.mjs
```

One offline case passes. This is a new scripted source-geometry reproduction,
not native driving, installed-world activation, staging, multiplayer or
physical-device evidence.

**Actionable failure:** keep the linear early-taper candidate inactive. Road
Integration owns a surface that fits all three overlapping installed supports
without changing the directed 3602 → 4290 handoff, then must publish a new
named revision. Independent Validation should repeat this exact triangle clip
and height interpolation before native low-car or heavy-truck replay. The
separate Coronado 4600→4602 original-input native gate remains open and
unchanged.
