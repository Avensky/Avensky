# Held western distributor: both I-5 terminal directions

2026-12-19. Continue draft #661 at `796e045c0241e5ef42ce8f36e58ba520f1b0eda1`.
This replaces the **rejected** early receiving and late-conflict trials in
[sweetwater-westbound-feeder-trial.md](sweetwater-westbound-feeder-trial.md)
with a source-level coordinated inland fork. The rejected trial remains
reproducible, but is not in the new graph. No installed road, sign,
collision, bridge, trail, terrain or runtime object is changed.

## New source

Keep the actual SR-54 W → I-805 S loop and NB → SR-54 W entry
where they are: the entering SB traffic now travels west of the
existing loop rather than interleaving with the upstream exit.
Keep original `ramp-i805-sr54-4` rows 1–27, including the real
southbound port (`i805:forward:487.6317`). Preserve the four-lane
westbound datum to `sr54-west-6` row 5. From there, an extended
common carrier admits the SB feeder through a fifth 3.65 m auxiliary
lane **after** the existing exit at west-5/6. Five lanes continue
to a three-plus-two terminal fork, with the high (I-5 S) branch
recovering back to two lanes and the inner (I-5 N) branch retaining
two. The high and inner source cuts remain exactly 272 and 284,
including the existing road elevations and reference geometry
west of those cuts; no scale/shear or compressed lanes.

| New centreline fit | Length m | Min analytic radius m | Max grade |
|---|---:|---:|---:|
| Four/five-lane common carrier | 123.357 | 57.598 | 4.119% |
| SB feeder beyond native row 27 | 186.929 | 45.988 | 5.167% |
| High three-to-two recovery | 57.786 | 70.255 | 6.034% |
| Inner two-lane connection | 59.811 | 50.865 | 7.025% |

Five new **packed** top-contact sections, 380 triangles, all shared
edge seams below 1e-8 m. Maximum pack plan/surface error
32.975/8.850 mm; raw and packed full-ribbon conflict area **0 m²**
against actual retained roads, previous composed held parts and
both new branch envelopes. The new feeder crosses the retained
street-22 over 117.051 m² at minimum packed surface gap 12.629 m.
No new overlap with the actual rail, water, either low trail, or the
existing I-805 S exit loop. That exit's existing pavement and
native mouth (including already-installed junction overlap) are
unchanged; not interpreted as newly built grade-separated clearance.
All new roadway pieces explicitly reserve open space/no fill until
the full support/earthwork owner is run. Exterior edge receipt
excludes the shared merge/fork edges; it is not yet physical
guardrail placement.

## Lane graph and signage

83.390 m of five-lane carrier after the merge permits two adjacent
lane-change windows (38.754 then 44.636 m) to reach the high branch.
Source guides model only individual lane changes, never leaps or
backwards edges. The two chosen SB→high transfers have measured
path radii 42.458 and 41.645 m; the shortest other new adjacent
transfer's radius is 40.248 m. These are **below the 45 m
centreline fitter screen** and must be verified in native replay
at appropriate speeds (or eased further), not accepted on the
basis of these static source contacts. High three-to-two recovery
guide radius is 50.922 m. Original native loop approaches have much
tighter sampled radii (15.305 m on an entry and 28.860 m on the
retained exit); these are unchanged, not new eased-ramp approvals.

80 guide edges (including retained native windows); 6,051 own-level
lane-edge/centre probes, zero missing, max sampled height residual
8.551 mm, worst shared existing node residual 0.241 mm (retained
NB entry). Every incoming west-5 lane and the retained I-805 NB
entry have directed paths to the existing I-805 S exit and both
I-5 terminal directions. The new southbound feeder has paths to
both I-5 termini and **no** backwards path to the already-passed
I-805 exit. The source graph has no unresolved regional movement
in the previous explicit missing-movement list; native signal
junctions, vehicle transitions and full runtime wiring remain open.

The existing I-805 S exit still branches from the rightmost lane
which can also continue to either I-5 terminal; not an exit-only
lane. The new terminal fork has three approach lanes to I-5 S and
two to I-5 N, with a downstream recovery rather than a freeway
exit-only lane drop. Direction and exit decision come from
reachable directed graph branches. No duplicate sign generator
or hidden/public GPS changes. Re-fit the existing public guide
planner to the actual graph for advance signs, panels with route
and number, arrows, gore confirmations and readable clearance
after native ownership is connected. The world-wide missing-exit
inventory remains open.

## Verification

Reproduce with `node scripts/audit-sweetwater-western-distributor.mjs`
and `node --test frontend/tests/binational-sweetwater-western-distributor.test.mjs`.
The audit ran locally on Node 24.24.0; **4/4** focused source regressions
passed. The full held source suite then passed **96/96**, zero
failures in 99.3 seconds. The held workflow now runs the new audit
and test in addition to the previous 92 source regressions.

At the exact parent [World Builder placement run 50547959082](https://github.com/Avensky/Avensky/actions/runs/50547959082):
placement job 155970359877 passed **92/92** held source and **7/7**
installed sign checks, failed full layout export at 31,997 shapes
against the unchanged 30,720 cap. Server job 155970360056 succeeded,
including installed South Bay BRZ **17/17**, regional-readiness **2/2**,
and other regional replays. Four other workflows succeeded. These
operate on the old installed world, not the new distributor or
reference-aligned interchange.

Next: compose the now-connected source pieces into one ownership
inventory (including the explicit native replacement ranges and
old held western tails in `replaces`), generate actual roads,
terrain, rail, trails, structures, guardrails, lane graph, signs,
and authoritative colliders from it. Preserve all outside roads
and existing native exit route IDs. Solve object-budget failure
without lifting guards or removing unrelated assets. Replay every
movement and transition in the real engine, then compare actual
overhead and oblique runtime captures with the supplied satellite
reference. Do not label any design plot as the actual game render.

The draft and staging hold remain in effect. There is no reference
render acceptance, runtime candidate replay, or release approval.
