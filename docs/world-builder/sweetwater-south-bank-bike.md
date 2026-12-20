# Sweetwater south-bank bicycle continuation

This source change adds the missing south-side local river trail at the I-5 /
SR-54 interchange. It preserves the existing north-side river path and
Bayside Bikeway, the 1:8 regional projection, river centreline, shoreline
and all freeway lane IDs.

## Geometry

- Connect at the actual east edge of the existing Bayside path, on the
  descending southern approach. Both seam endpoints use the original
  riding surface elevations, with a gentle crossfall blend over 8 m.
- The separate 3.7 m firm ribbon has a continuous Hermite plan tangent and
  shape-preserving longitudinal profile. It stays outside the navigable
  river channel, crosses below the freeway and trolley, then follows the
  low side of the elevated SR-54 east embankment.
- Use a short deck over the inlet/underpasses, sparse supports below the
  riding surface, and a low gravel bench along the bank. Reserve the
  trail's entire width before fitting the shared eastbound embankment.
  The narrow western portion of the bank requires a steep engineered
  retaining edge in the compressed map, not a bicycle climb.
- Extend rendered soffits over the bike undercrossing outside the old
  river-radius mask. The new eastern endpoint is a low continuation
  socket for the next regional trail section, not a complete county-wide
  path. Neither trail enters the motor-vehicle navigation graph.
- Pack the source ribbon to a bounded collision mesh (4.5 cm plan and
  1.2 cm elevation fitting targets). Retain the fascia only on the short
  elevated approach, and use a coarser separate bank bench.

## December 16, 2026 local preflight

Against the exact pinned draft's authored surroundings and the separate
provisional revision of the seven affected road ribbons:

- 441.7 game m of new trail, 3.7 m clear width.
- Max source longitudinal grade approximately 3.55%; minimum source
  curve radius 15.5 game m. Packed path contains 85 cross-sections,
  maximum sampled adjacent chord turn 5.70 degrees.
- Full-width pavement overlap clipping: 4.48 game m minimum deck-to-trail
  separation (3.83 m using the same conservative 0.65 m model soffit
  allowance as the freeway preflight).
- Trolley underside clearance at least approximately 4.7 game m using
  the track object's full 1.4 m height as a conservative depth allowance.
  No existing pier intersections detected in the provisional footprint test.
- No sample of the revised fill or gravel bench reaches the riding surface.
- 3/3 new bicycle-specific tests, 12/12 preceding terrain and paired-ramp
  tests passed. These are game geometry checks, not survey measurements.
- The initial dense trail consumed approximately 2,890 shape units;
  the packed path, bench, limited fascia and four supports use 510.
  No global layout cap was increased. The existing regional artifact
  is already near the 30,720 shape limit. The conservative unsimplified
  provisional layout totals at least 31,749 part/triangle shape units,
  excluding additional kit/rail accounting. The full native fitter and
  compaction must be run, and any remaining excess resolved before export.

## Release gate

Source-only draft: rebuild the actual world collider and navigation
artifacts and run the existing native/staging freeway and bike checks.
Verify full support foundations, both bicycle T junctions, bank
continuation, exact clearance against the final packed road and rail
meshes, shape/streaming budgets, and actual ridden transitions. No
regional cap changes or deployment are authorized by this preflight.
