# Sweetwater directed exit guide pass — held

Continuation of draft PR #661 at `b8f41fcbf19ad5eb3857b2d57f0dd97234f18396`.
**Installed-road presentation/graph validation only.** The reference-fitted
replacement is still a source candidate, not installed or activated. No
road, terrain, lane, collider, staging, or unrelated project changes are
made by this pass.

The December 16 owner requirement covers every public controlled-access
exit, but this pass is scoped to the Sweetwater approaches, the adjacent
H Street auxiliary/exit, and the eastern receiving-road fork affected by
the held fit. The existing roadside renderer replaces its three fixed
gantries/six faces with one graph-driven atlas/geometry batch; no second
sign generator, no separate GPS routes. The installed directional catalog
and `southBayMovementAllowed` select actual outgoing branches and lane
indices. A route direction is resolved from its receiving graph, not the
numeric ramp suffix. The same installed ramp ID `ramp-i805-sr54-6` reaches
I-805 **SOUTH** today but is used for a proposed NB movement in the held
candidate, so labeling it NORTH on the installed world would be wrong.

Guide destinations and numbered plaques use regional game destinations
and Caltrans' published [I-5 exit list](https://dot.ca.gov/-/media/dot-media/programs/safety-programs/documents/exit/f0017888-5.pdf#page=21)
and [SR-54 exit list](https://dot.ca.gov/-/media/dot-media/programs/safety-programs/documents/exit/f0017892-54-a11y.pdf#page=1).
They are California-style game signs, not a claim of exact real sign
face wording, typography, or field installation.

| Installed directed choice | Exit plaque | Exit lanes (0 = leftmost) | Exit only |
|---|---|---|---|
| I-5 S → SR-54 E | 9 | 4, 5 | yes |
| I-5 S → E Street | 8B | 4, 5 | yes |
| I-5 S → H Street | 8A | 4 | yes |
| I-5 N → H Street | 8A | 3 | no |
| I-5 N → SR-54 E | 9 | 3 | no |
| SR-54 W → I-5 N | 1B | 2, 3 | no |
| SR-54 W → I-5 S (terminal left choice) | 1A | 0–3 (shared right two) | no |
| SR-54 W 1A connector → E Street | secondary choice, no invented exit number | 1 | no |
| SR-54 E → I-805 S (installed) | 2 | 3 | no |

Eight scoped forks, 16 directed choices including the continuation choices,
40 faces/25 stations. Arrow positions follow the native lane guide's
cross-section offset, not the midpoint of an expanding shoulder. Optional
lanes keep the actual through permission and get a directional exit arrow
without a misleading yellow strip. The H Street southbound advance is
on the real predecessor before the E Street bridge; its lane group
is projected through the taper's directed links. The decision panel uses
a shorter shoulder mount (a full-height gantry overlaps the upper bridge).
The other NB advance was moved upstream out of the H Street crossing.
The five-metre-plus overhead panels and low shoulder markers remain
visual roadside objects; physical sign-support ownership is still to be
emitted from the unified candidate structure/collider graph.

Gore-side confirmations were tested against the actual installed lane
envelopes. Several first guesses intruded into other lanes, and were
moved to downstream separated windows. In particular the installed
I-5 N → SR-54 E gore-side confirmation is 117 m from its source start,
and H Street NB is 72 m: **not accepted as final gore placement**.
Re-fit the markers to the actual candidate forks, sign sight lines,
local clearances and true gores when the reference geometry is active.

## Regression inventory / access

The generator reports unrecognized scoped movements instead of silently
inventing a label. The regional catalog also exposes 18 additional
freeway fork approaches outside this pass: eight I-805, three SR-125,
six SR-54, and the Otay fork. These are a coverage regression inventory,
not a claim that any other project's sign assets were inspected/removed.
The public Bay Link and other public tourist/rest spurs still need a
world-wide graph/placement audit in their existing systems. The public
external Bay Link socket is not a Sweetwater freeway decision; no hidden,
quest-restricted, external or unrecognized branch receives a public guide
from this planner. Local access/warning signs and GPS access policies must
be checked by their owning systems. E Street local signal turns and
entry premerge are not freeway exits and must still be replayed.

## Evidence and release hold

- Previous revision [placement CI run 50001687323](https://github.com/Avensky/Avensky/actions/runs/50001687323):
  job 154129270786 passed **55/55** held source tests, then failed the
  unmodified full export limit (`30720` allowed, `31997` shapes).
  Four other workflows passed; native server job 154129271185 passed
  the installed South Bay road/public tunnel BRZ replay and retained
  its evidence. No candidate replay.
- `node --test frontend/tests/south-bay-roadside.test.mjs` against
  the exact installed collider asset blob
  `abe8db4a346bf45e5b47aed60a2024f8ae227f08`: **7 passed / 0 failed**.
  The test assembles the driving graph (12,043 lanes) and compares each
  scoped movement's actual source lane indices, confirms yellow eligibility,
  unique faces, overhead clearance, shoulder guide envelopes and retained
  cycle/guardrail/deck behavior. Combined with the 55 held source tests,
  **62 passed / 0 failed** locally; the seven sign tests were rerun after
  resolving the receiving route direction from the graph. New CI step runs before the existing
  export gate so this evidence cannot be silently skipped by the shape cap.
- Changed TypeScript/TSX files passed focused ESLint and syntax transpilation.
  Full frontend typecheck was attempted but the local process was killed
  (exit 137); full typecheck, GPU/driver-view sign legibility, exact actual
  runtime sign and support validation are still outstanding.
- The fitted reference geometry, north/south and E Street auxiliary
  ports, downstream exit braid, eastbound loop and westbound I-805 port,
  rail, river, trails and physical source gates from the preceding receipt
  are unchanged. No runtime comparison image or all-movement candidate
  replay is claimed. Staging remains held.
