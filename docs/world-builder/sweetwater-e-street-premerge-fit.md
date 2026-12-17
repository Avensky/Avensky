# Held E Street premerge and northbound continuation

**Source candidate only; no activation, merge or staging.** Continues
`76f0c423d0cf44d2ac823cfb9e56c4a110095d64` on PR #661.
The central reference road, river, rail source, the earlier regional
eastern connector, and all installed assets remain unchanged.

## Actual regional signal and premerge

The schematic south inner lead started at local Z=480; the actual
E Street east signal is world (496, 16.911648, 1240), local approximately
(111.64, 16.91, 333.06). The original E Street north fork at
local (84.47, 20.05, 261.17) cannot reach the low reference premerge
before the short rail bridge under the 8% grade and 45 m radius
screen. Keeping its old high approach and simply pulling the local
road into the existing fork is not a viable fit.

The held alternative uses the exact existing north approach's first
native row, tangent, curvature, grade and width at the signal.
It opens a second full-width lane over a 59.495 m eased shared approach
to local (100, 16, 275), then separates the two actual E Street
directions. E Street toward I-5 north joins exact retained
`e-street-to-i5-north` row 40 (world 387.677651, 18.305335,
1098.461538), retaining every source row after it. E Street toward
SR-54 east joins the outside lane of the reference inner sweep at
row 165, before the short rail bridge. Both actual lane centers
and both outer shoulder edges coincide at each fork/merge.

The old one-lane I-5 exit mouth overlaps the retained H Street
on-ramp and I-5 North 3 at an insufficient gap (one initial fitted
alternative had approximately 96 m² and 177 m² of insufficient
clearance respectively). Instead, the new I-5 feeder begins at
an exact 12.775 m lateral offset from actual
`i5-north-3` row 10 (world 409.185894, 10.327498, 1176.479813).
Its socket at (421.002235, 10.327498, 1171.624433) is the sixth
lane center of a **prospective** six-lane compound cross-section.
Its first 1.825 m inner edge is the travel edge of the prospective
fifth auxiliary lane; all travel lanes remain 3.65 m wide. The
socket has no installed navigation lane or physical connection yet.
The real four-lane roadway, H Street signals and full H Street ramp
pavement are kept intact in this pass. Do not interpret the source
guide from this pending socket as a completed native movement.
Build the H Street weaving/auxiliary and parallel southern
mainline joint next, or revise this dry-end alternative if the
complete fit fails.

| Candidate | Length | Minimum plan radius | Max grade |
|---|---:|---:|---:|
| E Street shared approach | 59.495 m | 65.148 m | 5.004% |
| E Street → retained I-5 N tail | 123.940 m | 53.091 m | 6.603% |
| E Street → SR-54 E feeder | 129.123 m | 61.078 m | 5.967% |
| Prospective I-5 N → SR-54 E feeder | 124.328 m | 54.089 m | 5.946% |

The lane-opening source guide itself has 70.034 m minimum sampled
radius and 5.127% maximum grade. The reference two-lane inner
curve is retained verbatim from row 165 to the existing eastern
adapter cut at row 266. The original short rail bridge boundaries
are pinned in the production-style triangle fitter, not shifted
to absorb the new premerge.

## Source/physical receipts

The eight candidate pavement pieces use the actual road fitter
and solid one-way terrain grids, preserving exact packed shared
vertices, 3.65 m travel widths and 3 m outer shoulders at both
two-lane joints. Seven local source guide segments replace only
the prior inner-curve prefix; existing eastern graph IDs and routes
are retained. From the real E Street signal source node the E Street
NB continuation and SR-54 EB receiving lanes / I-805 NB exit are
reachable. The prospective outer I-5 socket reaches SR-54 EB but
has **no** fabricated incoming native edge. The retained E Street
NB tail still needs its final merge to the newly fitted I-5 core,
and the signal's actual turns are not replayed.

| Measurement | Result |
|---|---:|
| Owned packed pavement triangles (gross, not net regional budget) | 316 |
| Maximum edge plan error | 33.709 mm |
| Maximum packed surface error | 7.895 mm |
| Guide contact probes | 2,223 |
| Missing probes | 0 |
| Maximum owned-level contact residual | 7.519 mm |
| Fork, merge and eastern seam discrepancies | Below 1 nanometre |

The full-width raw and packed screens detect no insufficient gap
with protected retained roads outside the existing signal's
at-grade shared footprint, and no conflict with other candidate
reference roads. The E Street signal footprint overlap is explicit:
packed overlap with E Street bridge is 28.292 m² (old 34.785 m²)
and with E Street east is 21.425 m² (old 26.554 m²).
These are junction areas, not grade-separated crossings. Junction
surface ownership and turn replay remain required.

The E Street NB upper road passes over the new I-5 → SR-54 feeder:
47.913 m² packed intersection, 6.880 m minimum deck separation.
It also passes over retained I-5 North 4 with 6.499 m minimum deck
separation. One open reservation from station 67.710 through the
end of the upper connector (123.940) covers both intersections.
The proposed dry entry wall has zero overlap with either lower
road and no end wall is generated at the open continuation.
No fill is emitted or base restored under this crossing; the
actual layered terrain, dry supports, pier/abutment and guardrail
ownership must be implemented and checked. Exterior edge guides
come from the packed pavement, not independently approximated
centerline geometry.

The core's short bridge over the previously fitted full rail
reservation has 7.519 m minimum packed railhead-to-road separation
and zero insufficient-clearance area. All new pavement and crest
ribbons clear both low trails and the channel. The packed fork has
a tiny 0.000165 m² shoulder overlap with 0.128 mm vertical difference;
retain this residual explicitly for final shared seam cleanup.
It is not an accepted exact non-overlap result.

## Verification / hold

Previous HEAD: [World Builder placement run 49992210205](https://github.com/Avensky/Avensky/actions/runs/49992210205).
Placement job 154098335166 passed **50/50 held source tests**,
then failed the full production export:
`Layout limit: 30720 shapes (this layout uses 31997)`.
Job 154098335621 passed the existing **installed** South Bay BRZ
native replay, not a replay of this candidate. The other four
workflows passed.

- `node scripts/audit-sweetwater-e-street-premerge.mjs`: source
  receipt with actual port positions, graph and ownership limits,
  raw/packed road/rail/river/trail screens and separate open reserve.
- Five new tests: exact real cuts and immutable retained source,
  full-width branch/merge seams, directed graph reachability, owned
  contact, actual short rail bridge and open crossing classification.
  Full focused source suite **55 passed, 0 failed** locally
  (prior 50 plus the five new tests); the new focused tests were
  rerun after pinning each retained core part's structure kind.
- Expanded World Builder CI source preflight retains the unchanged
  full regional export check and all existing native replay jobs.

Still required: real southern I-5 mainline/six-lane/H Street
auxiliary geometry and lane transitions; the downstream I-5 S /
SR-54 W E Street shared exit braid; the retained NB tail merge
and signal turn; final westbound I-805 entry and eastbound loop
footprint; both bike trail endpoints; unified terrain, structures,
pavement, lane navigation, guardrails and authoritative colliders;
production shape budget; every native route/transition and actual
overhead and oblique regional runtime comparison to the user photos.
There is no actual candidate runtime image or native candidate
replay on this revision. Keep staging held.
