# Sweetwater held regional Blue Line fit

Status: **source candidate only; staging and activation held.** Continues
`dc418de6d3f97290fef6e6219ae5c5303b74195d` on draft PR #661; no
installed map, road plan, existing rail scenery, native route graph,
shape ceiling, or deployment setting changed.

## Rail port reconciliation

The old regional reservation was offset up to 76.57 m from the
photographed straight local rail axis. Merely changing the local
projection would distort the freeway widths and shared central geometry.
Instead, `buildSweetwaterRegionalRail` keeps the reference plan rigid
and fits an independent two-ended rail connection:

- North cut: existing **scenery mesh row at world Z=519**,
  railhead (370.201171, 5.746922, 519), exact existing tangent and
  curvature. The old rendered deck edge vertices coincide with the
  new width and top surface. The original scenery generator's
  output hash is unchanged.
- South cut: exact native reservation row **(553, 2, 1300)**,
  inside the straight retained segment. All 14 native reservation
  points from Z=1420 through the cut are retained verbatim. The old
  south scenery at Z=1300 is (548.093218, 1.650660, 1300), a different
  line: its remaining visual tail would have to be replaced, not
  treated as an authoritative port. No claim is made that the
  southern tail is an installed physical or operational rail.
- Between the ties, the rail holds local X=133 from Z=-195 to
  Z=220. Long and inner freeway crossings stay at their original
  reference stations. The railhead rises smoothly from 3.4 m to
  5.1 m between Z=-103 and -45, beneath the north inner road
  and above both low bank trails. The two C2 plan transitions
  preserve their actual end positions, tangent, curvature and grade.
- Preserve the actual Blue Line 8.9 m deck, 10 m clearance reservation,
  4 m track-center separation and 1.435 m gauge, rather than squeezing
  it to the schematic 7 m rail symbol. The width and gauge are
  generated from the same normal at every source station.

| Source measurement | Result |
| --- | ---: |
| North minimum transition radius | 105.802 m |
| South minimum transition radius | 271.853 m |
| Max sampled longitudinal grade | 5.491% |
| Rail replacement length | 811.729 m |
| Raw / packed rows | 846 / 97 |
| Max packed edge plan error | 31.108 mm |
| Max packed surface error | 7.420 mm |
| Solid top-deck contact triangles | 192 |
| Raw source probes on packed physical-style deck | 5,922 |
| Missing probes | 0 |
| Max contact residual | 6.929 mm |

The source also emits the four railhead guides, ballast, fascia and
soffit facets at exactly the same packed stations. The contact deck
is a candidate solid terrain-grid surface with no motor-traffic flag.
It is not a fully thickened native rail collider, nor do the visual
facets create authoritative side/underside collision.

## Crossing and earthwork evidence

The direction-aware full-width triangle clip checks 6 m railhead
clearance plus 0.8 m road structure when a road is above the rail;
when rail is above a road the screen uses 4.6 m plus 1.113 m rail
soffit. The separate cycleway screen uses 2.5 m plus that soffit.
Both raw and packed rail / road reference ribbons were screened;
the existing road structure endpoints are pinned during packing.

| Packed crossing | Minimum surface separation | Source result |
| --- | ---: | --- |
| I-5S → SR-54 E lower flyover | 7.876 m | Bridge only |
| SR-54 W → I-5S upper flyover | 13.934 m | Bridge only |
| SR-54 W inner turn to I-5 N (ramp 3) | 7.669 m | Short bridge only |
| I-5N / E Street merged inner turn (ramp 1) | 7.519 m | Short bridge only |
| Retained E Street east deck | 13.963 m | Deck clearance only |
| North / south bank cycleways | 4.000 m railhead / 2.887 m soffit | Both clear in source |

All four core crossings have zero insufficient-clearance area
and no overlap with their road embankment intervals or the actual
reference abutment footprints. The held northern / eastern
transition parts do not cross the fitted rail. E Street is reported
as retained and still requires its full structure-owner check.
No currently installed road, pier or earthwork is removed.

The rail river span, local Z=-50 to 66, contains the entire 800 m²
channel overlap and both 37 m² full-width trail overlaps. The two
proposed dry abutment wall footprints intersect neither water nor
either trail. No continuous rail fill is generated across the
open span. The source exposes a separate road-fill cap along
the straight rail corridor (8 m half-width with 6 m feather);
it is for the candidate road earthwork only, not a blanket cut
to retained terrain or future independently supported rail grades.
Dry rail end supports, piers, catenary, sleepers, layered terrain,
full-depth colliders, and actual removal of superseded rail scenery
and native viaduct objects remain pending. Existing long-road
flyover open reserves remain unchanged.

## Verification, gate and next steps

Previous HEAD: [World Builder placement run 49984441899](https://github.com/Avensky/Avensky/actions/runs/49984441899):
placement job 154073040115 passed **44/44 held source tests**, then
failed full production export with
`Layout limit: 30720 shapes (this layout uses 31997)`. Job
154073039819 passed existing *installed* native South Bay BRZ replay;
the other four workflows passed. This was not a replay of the
candidate interchange.

Local rail receipt: `node scripts/audit-sweetwater-regional-rail.mjs`.
The six new regressions verify exact north scenery vertex seam,
immutable native tail, original unchanged scenery hash, fixed track
gauge, core alignment and grade, packed deck contact, signed
crossing/structure/wall screens, low trail clearances, cap ownership
and distinct vertical clearance thresholds. Full focused source suite:
**50 passed, 0 failed** (includes previous entry, exit, adapters,
waterway, northern auxiliaries, regional ports, reference plan,
mound footprints and road earthwork profiles). CI preflight runs the
same tests and audit before the unchanged full regional export gate.

Still missing the I-805 NB → SR-54 W source movement,
the acceptable footprint of the expanded right-hand I-805 entry
alternative, the southern I-5 and E Street source port ties and
downstream braid, both bike trail endpoints, precise terrain/object
ownership and generated structural and collision layers, the
production shape budget, directed native replay *including every
transition*, and actual runtime overhead and oblique comparisons
against the user satellite photos. These remain mandatory.
There is no actual regional candidate runtime image or native
candidate replay on this revision; no match or release is claimed.
