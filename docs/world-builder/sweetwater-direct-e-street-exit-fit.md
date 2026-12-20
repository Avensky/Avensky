# Held direct I-5 S -> E Street exit and shared north/core graph seam

Continuation of draft PR #661 at
`584e60229cefbcdd633a3389719891ea36de3a90`. **Source candidate only;
do not activate, merge or deploy.** This replaces the failed direct
socket trial in the held plan, not the installed map. The high SR-54 W
exit/return is still outstanding. No other project, installed object,
native collider or public GPS route is changed.

## Full-width independent feeder

The previous direct two-lane exit fit passed centerline constraints
but crossed the straight southern through deck at insufficient
clearance. Instead, preserve all four through-lane centers, their
elevations and inner shoulder, and add two full-width auxiliaries in
the existing SB direction. The original northern paired adapter's
four-lane mouth feeds this approach. From the actual reference row 0,
open lane 4 over stations 120–210 (local Z=-245 to -155), then lane 5
over 210–280 (-155 to -85). Both lanes are full width for the remaining
30 m at the fork. All lane-center spacings are 3.65 m; no affine
distortion or movement of the central four-lane datum.

| Site | Local X / Y / Z (game m) |
|---|---|
| Straight SB datum at split, row 310 | -12.000 / 5.100 / -55.000 |
| Two-lane direct departure center | -22.950 / 5.100 / -55.000 |
| Eased independent feeder intermediate | -32.000 / 7.700 / 105.000 |
| Actual shared signal road, row 1 | -3.660 / 16.910 / 252.150 |

At the fork, four through lanes and two exit lanes occupy a single
partitioned pavement cross-section: unchanged inner 10.3 m half-width,
outer 17.6 m, intact 3.65 m travel lanes and 3 m outside shoulder.
The direct branch starts with 3.65 m inside half-width (two lanes,
zero internal shoulder at the gore) and 6.65 m outside half-width.
The through shoulder starts at its four-lane travel edge. Both inner
branch/outer through shoulders reopen gradually as the feeder
separates; the exact native signal and southern SB approach widths
are restored at their seams. The original river bridge begins at row
307 (local Z=-58), ends at 439 (+74), and the fork is three metres
after its start. Pin those structure boundaries; the 3 m widened
bridge head and remaining straight four-lane bridge are separate
owned sections, not two stacked copies.

The independent feeder follows two quintic fits with one exact
intermediate tangent, grade (7%) and curvature. It stays low while
passing under the lower flyover, diverges west, then rises and eases
inland to the actual two-lane E Street signal road. This is a new
two-stage fit, not the single socket-to-signal chord.

| Fitted feeder piece | Length | Minimum plan radius | Maximum grade |
|---|---:|---:|---:|
| Diverging river approach | 160.296 m | 335.531 m | 7.000% |
| Eased upper approach | 152.643 m | 102.797 m | 7.377% |

All ten pavement/structure seams agree within 1 nm. Pin the first
12 m of approach and diverging sections using the existing terrain
fitter's opt-in row preservation; this eliminates the microscopic
packed overlap at the older low-flyover mouth without changing that
older geometry. The straight central SB lanes remain exactly the
source rows through the dry cut at row 505 (local Z=140).
The opposite SB/NB southern datum and H Street fit remain unchanged.

## Directed graph and signage input

82 new local guides, including neighboring-lane transitions on the
approach, both sequential auxiliary openings, four straight through
runs, both lanes of the direct exit and their adjacent changes, and
the retained signal approach through native row 38. Each of the four
real northern incoming through lanes reaches both E Street signal
lanes, all four downstream I-5 S lanes and the real H Street exit
port via the combined source graph. The path ends at the retained
signal port; the vehicle turn at that junction still requires native
replay.

The older northern adapter ended at unstationed mouth IDs. Normalize
those six outgoing guide endpoint IDs only into the existing row-0
node convention. No guide geometry changes. The four core seams have
zero positional discrepancy; the two older lower-flyover seams
retain the measured **0.0125 mm** positional discrepancy and remain
subject to integrated native transition verification. The outer
incoming lane reaches the existing lower-flyover source guides,
SR-54 E and the I-805 exit, rather than ending at an orphaned
northern auxiliary label.

The graph classifies both outer lanes 4 and 5 as genuine E Street
exit-only lanes; through lanes 0–3 have no direct exit edge at this
fork. The existing public signage generator must use this actual
installed graph once approved for activation: advance route/destination
and exit-number information, lane-specific directional arrows, gore
confirmation and yellow EXIT ONLY only for these actual drops. The
already installed guide generator, existing regression coverage of
other public forks, and hidden/restricted access policy are unchanged.
This receipt is not a new sign generator or approval of future signs.

## Source pavement and clearance evidence

| Measurement | Result |
|---|---:|
| Six packed pavement pieces (gross triangles) | 272 |
| Guide contact probes (including retained signal window) | 16,350 |
| Missing owned-level probes | 0 |
| Maximum height residual | 6.836 mm |
| Min sampled new guide radius | 76.818 m |
| Max sampled new guide grade | 7.431% |
| Insufficient clearance with protected retained roads | 0 m² |
| Insufficient clearance with other fitted candidate roads | 0 m² |
| Mutual overlap among the six pieces | 0 m² |
| Rail clearance conflict | 0 m² |

The raw and fitted full paved envelopes pass under the unchanged
lower flyover with at least 6.388 m packed deck-to-deck separation
at the direct river branch crossing. It also clears the high flyover
with 10.750 m at the river branch, and 6.678 m at the upper branch.
The upper approach crosses the prior SB dry fit with 10.202 m
minimum separation. These are paved-surface gaps, not actual
soffit/guardrail/pier clearance receipts.

The straight I-5 bridge still covers the river; the new direct
branch adds 861.230 m² of packed river projection and spans both
low cycle corridors, with surface gaps of 4.003 m and 4.682 m,
while the I-5 surface retains 4.000 m. The previous 4 m deck-to-trail
screen has zero conflict; **no fill** is generated below either
crossing. All six sections are held out of fill generation, including
the two dry embankment candidates: earthwork and bridge supports
must be clipped against the fully coordinated braid and actual
river/trail/rail ownership. The upper independent feeder remains an
open bridge reservation because the future return must cross it.
The two native signal lanes retain radii 27.969 and 24.319 m; these
are existing slow junction turns, not certified freeway geometry.

The old installed SB braid, direct ramp, high exit/landing and other
named proposed replacements overlap at insufficient clearance by
7,692.581 m² against these six fitted sections. No old road has
been removed, and this figure does not certify the unresolved high
exit or return. The source remains wholly inactive.

## Next: compound high flyover exit and return

Retain this independently fitted feeder and the actual signal socket
as constraints, not as proof that the whole braid fits.
The high return must descend onto a real full-width SB auxiliary
before the H exit, with enough directed weaving/taper run. Its
previously screened fixed bridge-terminal/low-datum fits fail grade.
A coordinated later portion of the high bridge and SB dry profile
may be needed; do not alter the protected near-mirrored central
crossing or make room by squeezing lanes. At the new upper direct
crossing the 6.678 m packed deck gap leaves only about 0.728 m over
the prior 5.95 m road clearance gate. Do not simply lower the high
tail at that crossing. Test coordinated plan/grade separation before
bringing the high exit into the actual shared two-lane receiver.
Repartition the shared receiver/merge with one pavement owner and
forward lane transitions; no independent overlapping two-lane and
one-lane pavement at the signal.

## Revision-bound verification and release hold

Previous exact HEAD [World Builder placement run 50021334294](https://github.com/Avensky/Avensky/actions/runs/50021334294),
job 154195299533: **66/66 held source tests** and **7/7 installed
signage tests**, then unchanged full export failure
`Layout limit: 30720 shapes (this layout uses 31997)`.
Server job 154195299240 passed the existing installed South Bay and
public tunnel native BRZ replay and kept its evidence; it did **not**
drive the held replacement geometry. Four other workflows passed.

- `node scripts/audit-sweetwater-direct-e-street-exit.mjs` — raw
  and packed source receipts, port/seam/bridge, contacts, directed
  graph, protected and pending overlap, trail and rail screens.
- `node --test frontend/tests/binational-sweetwater-direct-e-street-exit.test.mjs`
  — five new local tests passed, including the actual northern mouth
  graph and physical source guides. The complete serialized held
  source suite on Node 24 passed **71/71** (0 failed).
- The same audit and test are added to placement CI preflight without
  weakening any existing source tests, signs, native or export gates.

Still held: high exit and high return, the E Street NB retained-tail
merge, the I-805 NB to SR-54 WB movement, real regional synchronized
terrain/pavement/navigation/bridge/rail/guardrail/collider generation,
shape accounting, full native drive including junction transitions,
and same-revision overhead and oblique actual runtime render
comparisons against the owner satellite reference. This source-only
fit produced no runtime reference image or native physics acceptance.
