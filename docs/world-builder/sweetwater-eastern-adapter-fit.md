# Sweetwater SR-54 eastern bank adapters — held

Continuation from draft revision `84da0721d2fca69eb030dce1dcdc22d4f32f46e7`.
**Do not merge, deploy or claim an actual regional render match.** The
previous inland river tie put two nominally dry westbound tails in the
channel. This pass fits all four eastern tails to real carriageway cuts
while preserving the reviewed central reference curves. The new sources
are not installed in the regional map.

## Boundary fit

Rather than shift the entire alignment or extend the bridges into
water, each direction splits its real four-lane cross section into two
adjacent two-lane groups at the selected native source station. Each
travel lane is 3.65 m wide. The 20.6 m full native paved section remains
20.6 m: 14.6 m travel, 3 m outer shoulder on each side. The groups
share the internal edge, with their inner shoulders opening smoothly
away from the fork. Position, tangent, curvature and grade are matched
at the actual offset port; neither carriageway is sheared or scaled.

- Westbound joins `sr54-west-6` row 5, 66.599 m from its directional
  logical start. This retains the upstream I-805 NB exit junction
  (`ramp-i805-sr54-8`).
- Eastbound joins `sr54-east-4` row 7, 96.781 m from its directional
  logical start. This retains the downstream I-805 SB exit junction
  (`ramp-i805-sr54-5`).
- Maximum cross-section seam residual: 1.14e-13 m (floating point).
- Core cuts use original source rows. All retained core vertex
  coordinates, heights and widths stay fixed; only the westbound
  cumulative stations are rebased. Original open bridge intervals,
  including the short direct rail opening, are retained exactly.
  The upstream E Street premerge geometry remains unchanged.
- Eight directed lane paths connect the retained native carriageway
  through the new adapter to the retained local core, with identical
  lane-width and coincident guide node positions. These are candidate
  guide runs, not installed navigation or native driving results.

| Tail | Local cut row | Length (m) | Min radius (m) | Max grade | Packed rows | Solid triangles |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| SR54 W → I5 S | 272 | 179.378 | 93.271 | 4.116% | 38 | 74 |
| SR54 W → I5 N | 284 | 173.196 | 115.397 | 4.122% | 37 | 72 |
| I5 S → SR54 E | 648 | 321.958 | 108.920 | 3.140% | 58 | 114 |
| I5 N → SR54 E after E St merge | 320 | 324.722 | 95.779 | 3.024% | 57 | 112 |

The production road fitter supplies the one-way solid pavement and
outer barrier source line. Packed plan residual ≤33.662 mm and surface
residual ≤4.695 mm. Native-seam vertices retain double precision.
All **5,994/5,994** lane-footprint land-survey contact probes hit
candidate pavement triangles (maximum height residual 4.611 mm).
The 372 gross triangles are not a net installed shape count.
The outer barrier source still needs actual guardrail/gore ownership.

## Water and structure

The screening includes both the fitted channel and its retained
native downstream continuation. The raw/fitted full-width pavement
water overlap is now 0 m² on all four tails; the corresponding
previous westbound nominal dry areas were 1,321.56 and 1,210.19 m².
The paved crest including its 0.65 m margin has 0 m² overlap with
either low trail's 3.2 m reserved riding/edge envelope. No new
insufficient-clearance crossing of the retained reference core was
found. Both raw east/west pair joins are clean. The fitted east fork
has a 0.000252 m² shared-seam sliver, reported rather than hidden.

The fill profile generator emits only the four new dry adapter strips.
A common terrain cap is available for the actual riverbed and both
low trail reserves. This is only the input to a future tile-owner
raster and collision export; slopes/toes, existing structures, bank
and trail continuations, and the final lower space below the bridge
decks require integrated terrain/structure validation. No new fill
strip is emitted beneath the preserved open core bridges.

## Remaining eastern regional conflicts

I-805 and its movements have not been edited. Three links lose the
old SR-54 receiving/dispatch junction if the candidate is installed;
they are explicitly listed as missing movements, not silently removed:

- `ramp-i805-sr54-3`: I-805 NB → SR-54 E.
- `ramp-i805-sr54-4`: I-805 NB → SR-54 W.
- `ramp-i805-sr54-6`: SR-54 E → I-805 NB.

The two eastbound adapters overlap old I-805 ramps 3 and 6 below
the 5.95 m deck-screen threshold. Packed insufficient-clearance
envelope areas in m²:

| Adapter | Old ramp 3 | Old ramp 6 |
| --- | ---: | ---: |
| I5 S → SR54 E | 113.485 | 93.126 |
| I5 N → SR54 E | 165.291 | 86.610 |

Other reported overlaps with the unchanged I-805 mainline and
retained ramps have positive deck clearance in this screen, including
the westbound I5 N connector crossing ramp 4 (min 7.969 m).
That does not establish understructure or embankment clearance.

Next fit the two eastbound I-805 junctions to the shared carriageway
without narrowing or blocking either two-lane branch, then reconcile
the westbound entry. An exploratory direct reattachment of old ramp 4
to native west-5 did not meet the candidate's 45 m radius threshold
(best ≈23 m); west-6 options either overlap the retained exit/prefix
or lack merge length before the new fork. Do not force a sharp
connector or delete the protected exit: fit the adjacent junction
and auxiliary lane system together.

## Verification and hold

- On parent `84da0721`, placement [run 49959965872](https://github.com/Avensky/Avensky/actions/runs/49959965872),
  job 153992513791, **22/22 focused source tests passed**. The full
  production export check failed with `Layout limit: 30720 shapes
  (this layout uses 31997)`. The three-cities-server job 153992513010
  passed its already-installed South Bay BRZ replay and four other
  workflows passed. That replay was not the new candidate.
- This pass: `node scripts/audit-sweetwater-eastern-adapters.mjs`
  prints exact cut/station, widths, seams, raw and fitted screens,
  contact probe counts and the three unresolved movement IDs.
- Local: `node --test --test-concurrency=1` over eastern adapters,
  regional waterway, northern auxiliaries, regional ports, reference
  plan, mound footprints, and road earthwork profile tests:
  **33 passed, 0 failed** (six new tests).
- World Builder CI runs the new report and focused tests before
  attempting the unchanged full-world gate. No shape ceiling, native
  replay, staging, publishing, or merge gate has been relaxed.

Remaining: three I-805 movements and their structures, regional rail
and south I-5/E Street braid ports, both actual Bayside bike junctions,
tile ownership and final terrain/road/paint/guardrail/bridge/collider
exports, 30,720-shape budget, every directed movement and transition
in native replay, and side-by-side overhead and oblique actual
regional runtime images against the user's supplied satellite map.
No new regional runtime frame exists for this source-only candidate.
