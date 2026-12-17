# Sweetwater paired ramp implementation — source preflight

The owner approved comparable plan sweeps, separate vertical profiles and broad,
engineered terminal embankments. This revision edits the **runtime world source**
rather than the independent GIS/visual review. No regional projection, coast,
channel, vehicle scale, road ID or legal merge direction is changed. The
compressed game plan is intentionally not an exact reflection.

## Road and support rules

- SR-54 westbound to I-5 southbound uses the independently graded high return
  (`ramp-i5-sr54-4` and `ramp-sr54-i5-landing`). Leave the whole central
  crossing open; fill is limited to its established approach/receiving banks.
- I-5 southbound to SR-54 eastbound (`ramp-i5-sr54-2`, `sr54-east-1`)
  climbs on a newly graded dry approach then spans the crossing; the first
  bent moves to the transition at station 135. Existing eastbound shared
  ridge and lane merge remain in place.
- I-5 northbound to SR-54 eastbound has a local outside recovery shoulder
  increased from 1.375 to 3.0 game metres before the paired E Street gore.
  The narrower sections at the adjacent ramp and the shared gore are
  retained. Two-lane flyovers retain 3.65 m lanes and approximately 3 m
  shoulders outside tapers.
- Reuse the rounded cross-slope on the northbound hill and selected paired
  approaches. Fit the dry E Street feeder onto its high terminal bank.
  Verify every proposed rounded terrain strip against the existing
  lower road, rail and bicycle pavement triangles before accepting it.
  Keep the existing infield decoration and shoreline.

## Local preflight — 2026-12-16

The candidate was evaluated using the exact reviewed road catalog and
authored collider layout checked out from the draft. Rebuilt affected
pavement with unsimplified source rows and existing surrounding geometry;
re-ran the actual terrain generator and existing ground regression suite.
This is **not** the export/build of the entire world.

- Source checks: 4/4 new tests passed.
- Existing terrain regression checks on provisional layout: 8/8 passed.
- Minimum sampled plan curvature radius of upper/lower central ramps:
  approximately 92.9/98.5 game m; largest longitudinal grade below 8%.
- Full-width triangle clipping at the upper/lower crossing: approximately
  10.4 m pavement-to-pavement separation (9.8 m after the 0.65 m model
  soffit allowance). Existing bicycle paths under affected roads have
  at least approximately 4.7 m deck-to-path separation, or 4.0 m with
  the same allowance.
- 6,570 vertex/edge pavement samples with generated fill below the
  riding surface; worst sampled gap ~1.3 cm. These are preflight
  measurements, not surveyed clearances.

## Release gates

Do not deploy from the source-only draft. Re-export the native road sections,
server colliders, navigation, terrain, support and scenery artifacts at the
unchanged regional scale, then run full-width crossing/rail/bridge-pier checks,
native drive replays (both directions, the E Street braid, and every merge),
bike-path continuity, performance/shape limits and staging. Exact render/collider
matching and native driving have not yet been verified. The second continuous
inner-river bikeway is missing in the current authored map and needs its own
low bank alignment/clearance pass; this revision keeps the existing bikeways.
