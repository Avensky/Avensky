# Held southern I-5 southbound / H Street exit fit

Continuation of draft PR #661 at
`a7b08155de2b48bc6b8a9cd9869e1a2566d73d87`. **Source candidate only;
do not activate, merge or deploy.** No installed road, street, native
collider, imagery, or other project's content changed. This pass fits the
southbound through datum and H Street exit opposite the previous NB
recovery. It does **not** pretend to fit the remaining upstream E Street
braid onto the new datum.

## Exact full-width southern pair

Retain the reviewed straight central carriageway and its river bridge.
At local Z=140, 66 m past the SB bridge and 66 m before the opposing NB
bridge, the dry cuts are exactly coincident in station. The carriageway
centrelines are 24 m apart, with opposite tangents. Fit to the **real**
native `i5-south-4` row 16, not the schematic local Z=520 endpoint.
Keep the real H Street SB exit `ramp-h-i5-off-s` from row 18 to its
existing signal. Candidate cuts further down that ramp produced new
same-level overlap with retained `street-0` (e.g. 75.98 m² packed at
row 24); the accepted source cut is earlier.

| Actual native or fitted site | Local X / Y / Z (game m) |
|---|---|
| Retained straight SB core row 505 | -12.000 / 5.100 / 140.000 |
| H Street fork four-lane datum | 27.909 / 2.256 / 330.067 |
| H Street fifth-lane departure | 19.389 / 2.256 / 333.333 |
| Retained H Street SB ramp row 18 | 24.498 / 2.858 / 393.378 |
| Retained I-5 SB row 16 | 62.642 / 0.750 / 422.570 |

| Fitted datum | Length | Minimum plan radius | Maximum grade |
|---|---:|---:|---:|
| Four-lane core to actual I-5 S | 294.434 m | 339.554 m | 2.323% |
| H Street auxiliary to native ramp | 61.547 m | 76.885 m | 2.857% |

Lanes remain 3.65 m. Open the fifth over 90 m, followed by 60.602 m
full-width weaving before the H exit. The outer 3 m shoulder is present
at the fork; the two branch ribbons use identical partition edges and
the original four lanes retain their datum. The through shoulder eases
back over the 98.831 m remaining to the real cut. Native widths (main
8.95 m each side and H ramp 4.825 m each side) are retained exactly.
The fork inner seam and exterior seams agree to below 1 nm.
Pin the first 12 m of each diverging branch in the packed mesh using
an opt-in source-row preservation option; the earlier converging-gore
tail option and all previous default fits remain unchanged.

## Directed guides and signs

66 added held guides, with explicit adjacent-lane transitions, the fifth
opening, through recovery, and retained native source windows. All four
straight core lanes can reach each of the four downstream native lanes
through row 24 and the actual H signal port (row 37) forward, without
inventing a link to the E Street shared signal or the opposing lanes.
All shared graph endpoint positions match. The source ends at the
retained H signal port, not a validated turn into the local street.

The held H fork's guide edges directly classify lane 4 as the exit-only
lane and lanes 0–3 as through. The future installed sign classification
must be generated from that exact accepted directed graph (rather than
the previous native lane count). Use the existing public signage
generator for H Street and the outstanding E Street fork/merge, with
real destination/exit number, advance lane-specific guides and gore
confirmation and a yellow panel only for the actual lane drop.
The installed sign generator and its previous coverage regression
(including other public regional forks and the restricted-access policy)
are not replaced or modified in this pass. Do not publish the candidate
fork's sign values as if installed.

## Contact and clearance receipts

| Measurement | Result |
|---|---:|
| Three new pavement pieces (gross packed triangles) | 156 |
| Guide contact probes (incl. retained source windows) | 10,263 |
| Missing owned source probes | 0 |
| Maximum owned-level contact residual | 5.007 mm |
| Minimum sampled new guide radius | 74.732 m |
| Maximum sampled new guide grade | 2.859% |
| Packed conflict area with protected retained roads | 0 m² |
| Packed overlap with previously fitted NB and other candidate roads | 0 m² |
| Packed parts' mutual overlap | 0 m² |
| Packed river, both trail corridors, rail conflict | 0 |

The packed through approach passes below the retained upper E Street
signal ramp (min 12.787 m), west approach (13.866 m), and bridge
(14.098 m). Both raw and packed *new* pavement ribbons are screened,
including the retained main and H tails and prior NB pieces. The
previous NB recovery's conflict with the installed old SB braid is
not considered resolved merely because the proposed four-lane SB
datum is conflict-free: all old SB pieces still exist in the game.

The old SB braid, `i5-south-3`, taper and SR-54 W landing overlap this
new dry datum at insufficient clearance, totaling 2,216.918 m² packed.
They are named pending replacements, not deleted or clear. The original
H signal approach is retained, including its existing approximately
24.706 m minimum sampled turn radius; its at-grade intersections with
`street-0` (480.748 m²) and `e-street-west` (49.419 m²) are separately
recorded, not certified as native transitions. No new earthwork,
guardrail or authoritative bridge collider is emitted.

## Next joint: test the real braid constraints before generating fill

The audit also checks fixed-port hypotheses using the same port fitter,
not a second road generator. The high flyover's exact bridge terminal
(row 653, station 660.901, Y=17.021, grade -3.287%) is retained.
All seven trial two-lane return sockets along this low SB dry datum
before/at the H fork reject at the existing grade/radius gates. Even the
latest (station 195.602) requires 10.020% maximum grade and 65.784 m radius;
the accepted fit envelope is 8%, 85 m. Earlier slots require up to 28.767%
grade. These are fixed-port trials, **not** a proof no solution exists.
Coordinate the descending high tail and the SB vertical datum from
outside the protected central core rather than forcing a compressed
ramp to the new H fork.

The direct I-5 S -> E Street exit retains a two-lane width and targets
the actual shared signal ramp row 1 (Y=16.91). Six trials on the
straight core (local Z=-30,-10,10,30,50,70) reveal that even five
centerline fits which pass radius/grade overlap the four-lane core by
312–371 m² at insufficient clearance. A separate full-width auxiliary
and correctly partitioned river deck, a real diverging alignment and
level-separated braid, and the high-flyover E Street branch's merge
into the shared two-lane receiver are necessary. Do not draw coincident
shoulders or connect both feeders to overlapping full-width pavements.
No proposed braid is activated by these trial results. Refit the
compound Braid/H joint with clearance against both new carriageways,
the retained upper signal, river, both low trails and rail. Preserve the
central high/low flyover fit and don't fill below the long span.

## Revision-bound evidence and hold

Previous exact HEAD [World Builder placement run 50010754316](https://github.com/Avensky/Avensky/actions/runs/50010754316):
job 154159525936 passed **60/60 held source** and **7/7 installed signage**
tests, then failed at unchanged production export:
`Layout limit: 30720 shapes (this layout uses 31997)`.
Job 154159525324 passed installed South Bay native BRZ replay and
retained logs, not replay of these held candidates; four other workflows
passed.

- `node scripts/audit-sweetwater-southern-southbound.mjs`: raw/packed
  source, exact seams, actual ports, protected/pending overlap, retained
  H junction, guide contacts and downstream socket feasibility receipt.
- `node --test frontend/tests/binational-sweetwater-southern-southbound.test.mjs`:
  six new tests, run with the previous 60 held-source tests.
- Source audit and preflight are included in placement CI; no skip of
  existing signs, production export, authoritative replay or other
  reviews. The first local suite attempt overlapped a second exploratory
  process and the rail test file was terminated; the serialized repeat
  passed 65/65 before the final additional downstream feasibility test.
  The final serialized Node 24 focused suite passed **66/66** (0 failed),
  including the braid socket regression. The local installed-sign test
  initially could not run in the sparse environment (missing dependencies);
  the previous exact-head CI passed all seven signs tests, and this
  revision keeps that installed implementation untouched.

Still held: the compound downstream braid, retained E Street NB tail
and its final merge, the missing I-805 NB to SR-54 WB movement,
synchronized terrain/roads/structures/guardrails/navigation/collision in
the actual regional world, shape budget, native all-movement replay
including transitions, and comparison of actual overhead and oblique
runtime images with the owner reference. This pass has no runtime
comparison images and is not a reference-match or playability approval.
