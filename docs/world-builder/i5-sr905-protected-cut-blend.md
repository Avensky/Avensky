# I-5/SR-905 lane-protected elevation blend

Road Integration checkpoint on draft #542, parent
`773db51161d5bdae350a2ef4ca2996744feb7d2b`. The disposable fixture
`south-bay-i5-sr905-lane-protected-blend-v1` converts the accepted plan
boundary of the protected-lane cut into four source-bound triangles. Vertices
on the 1.825 m protected edge use the installed SR-905 west height; vertices
on the outer boundary use the installed I-5 height. It edits no installed map
or navigation record.

The vertices on each longitudinal side match their assigned source heights.
The original four triangles have zero plan overlap with the existing `bi-i5-905-ramp-0` footprint. Its 36.987982 m²
surface still fails the trial 10% grade gate: the largest face grade is
17.714529%. Matching the two source boundaries inside this short cut therefore
creates an excessively steep face. Both mixed end edges also need a continuation. The triangle SHA-256 is
`f2bd62724421874d5b9054370eaaa9135f27a3ecea3ed922b46fceed5476dd9c`.
The candidate remains inactive.

Reproduce from the draft root with Node 24:

```sh
git fetch origin f786ff72879b2acc134aae3755ae703cfd0e4f34
node frontend/scripts/i5-sr905-protected-cut-blend.mjs \
  f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test frontend/scripts/i5-sr905-{entry-ownership,protected-cut-blend}.test.mjs
```

The next Road Integration geometry must start the elevation change farther
upstream or reshape a longer west/I-5 boundary while preserving lane 4155,
directed movement 3602 → 4290 and the ramp footprint. Independent Validation
owns reproduction of this named fixture. Native stock-BRZ/heavy-truck contact,
staging, multiplayer, effective-room and physical-device evidence remain open.

## Upstream return at the mixed end

Road Integration parent `546e010d5dad4fad7002a2d775f3418dfc856ef2`.
Independent Validation measured the upstream end midpoint 0.149801 m below
westbound SR-905 and 0.219544 m above I-5. At the opposite end the continuing
westbound road was 0.322928 m higher.
[Independent fixture and both coordinates](https://github.com/Avensky/Avensky/blob/a654545df6411e4a7ff73aab18bee784a27ccf75/docs/validation/i5-sr905-blend-perimeter.md)

Fixture `south-bay-i5-sr905-upstream-return-v1` extends the full upstream
edge to the line where the two pinned source ribbons have equal elevation.
The generator clips the overlap of individual source faces outside the
protected lane, solves for that line and chooses the gentler of the two
diagonals. The extension and parent share the complete 3D end edge. At the
new terminal the common line runs from X/Z (1052.245356, 2094.956189)
to (1053.425456, 2098.111226).

| Offline measurement, extension only | Result |
| --- | ---: |
| Maximum longitudinal extension | 19.158388 m |
| Footprint shared by the I-5 and westbound SR-905 source ribbons | 53.988654 m² |
| Face grades on the two upward-facing triangles | 8.885278% and 0.154907% |
| Largest outer-edge height residual across source triangle breaks | < 0.000001 m |
| Overlap with the existing ramp footprint | 0 m² |

The triangle digest is
`3f7136127c82eebbfd85d006696b177103196b1a3abee2c269f1744113c1619e`.
The generator, focused test and shared face-grade function are in
`frontend/scripts/i5-sr905-{upstream-return,upstream-return.test,protected-cut-blend}.mjs`.

```sh
git fetch origin f786ff72879b2acc134aae3755ae703cfd0e4f34
node frontend/scripts/i5-sr905-upstream-return.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test frontend/scripts/i5-sr905-{entry-ownership,protected-cut-blend,upstream-return}.test.mjs
```

Four offline tests passed with zero skips on Node 24.24.0. Independent
Validation can repeat the new terminal and parent-edge measurements on this
fixture. Road Integration still owns the downstream end, the 17.714529%
parent face and the ownership cut needed to replace competing source pavement.
The fixture stays inactive. Native wheel and chassis evidence, effective-room
staging, multiplayer and phone acceptance remain open.

### Downstream cross-section trial

Road Integration parent `a1c5ca773a401baf8991bc18890cf9d2672f27ab`.
The same generator now emits `downstreamTrial`. The 3.776626 m straight
end edge falls at 15.675236%. Changing the triangle diagonal while retaining
that straight edge and its two heights cannot meet the 10% trial limit.

Keeping its high point and plan heading, the solver intersects the 10% grade
line with the actual I-5 collision faces. The first match beyond the old end
is at X/Y/Z (1080.373720, 4.604496, 2086.769876), a 5.886690 m run. This
requires extending the end **2.110065 m**. The new tie is on I-5, outside
both the westbound SR-905 and ramp ribbons. This is a proposed cross section.
A two-dimensional transition still needs a fitted surface, explicit pavement
ownership and a grade check on every face before driving.

The generator, test and this checkpoint changed. The same three-file test
command above passed five tests on Node 24.24.0. The next Road Integration
step is to fit the neighboring section and check the resulting strip against
the retained westbound lane, ramp and full perimeter. Independent Validation
can reproduce the isolated upstream patch and proposed downstream tie.

### Downstream receiving width · inactive source fixture

Road Integration parent `da5f8723e8651a16d749e8a0c894afd70464ec32` and
Validation witness `213b5b2aed9d632bcbbfffb3eb29008580355f11`.
The previous 10% section ran along the I-5 edge. The centered strip missed
the receiving pavement on its outside half. The generator now emits a
separate two-triangle alternative, `south-bay-i5-sr905-inboard-strip-v1`,
in the same pinned world. One side follows the original section heading.
Both high endpoints lie on the protected SR-905 boundary; the low edge
extends 1.6 m inward on I-5. An additional 4 m of run is a design choice
for this offline fixture. Neither dimension is a surveyed lane dimension.

On world `f786ff72879b2acc134aae3755ae703cfd0e4f34` the two face grades are
8.217446% and 5.036978%. Both full end edges agree with their assigned
source triangles at every triangle crossing (0 m computed residual). The
ramp intersection is 0 m². The strip overlaps **6.042604 m² of the parent
blend**. The surfaces cannot be installed together as independent colliders.
Next, Road Integration must resolve ownership across that overlap and test
the resulting perimeter. Independent Validation can probe the two fitted
edges and triangle grades now. Native contact and effective-room behavior
are open.

Changed the upstream-return generator, focused test and this checkpoint.
Six offline tests passed on Node 24.24.0. The generated face array has SHA-256
`ff889729ee89e9fb3970c460f95b70fbfc5f19bc28008021f5f4d2cff5802ce6`.

```sh
git fetch origin f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test frontend/scripts/i5-sr905-{entry-ownership,protected-cut-blend,upstream-return}.test.mjs
node frontend/scripts/i5-sr905-upstream-return.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
```

### Single-owner downstream strip · offline trial

Road Integration parent `a38fbf32674fb18137478be1d11e0496706411d9`,
independent overlap witness `55be2842fec7fa454406792e2107c52ecdbf4693`.
The new disposable fixture `south-bay-i5-sr905-trimmed-parent-v1` assigns
the strip its full footprint and clips the parent triangles in X/Z, keeping
each retained vertex on its original height plane. The five retained parent
triangles and two strip triangles remove 6.042604 m² of duplicate pavement.
Their residual positive-area overlap is zero.

**The perimeter still fails.** At X/Z (1077.052644, 2086.333901), the strip is
4.960308 m high and retained parent face 1 is 4.599663 m high. The pinned
I-5 ribbon `bi-i5-0-1` independently gives 4.599663 m there. The maximum
strip/retained-parent step is 0.360646 m. Raising only the parent at this
point would break its tie to I-5. The fixed high endpoint of that straight side
is only 3.776629 m away at Y = 5.150536 m. Meeting both heights requires at
least 14.586373% peak grade along the side. At the trial 10% limit it needs
at least 5.508732 m of horizontal run for the same drop. Retriangulation alone
cannot satisfy both constraints. Road Integration owns relocating the tie or
changing the transition footprint before repeating the full perimeter test.

On `binational_practice` at `f786ff72879b2acc134aae3755ae703cfd0e4f34`,
the fixture uses the existing 3602 → 4290 source link. Seven focused offline
tests passed, including pairwise ownership, retained-area conservation,
source-plane heights and the seam witness. The two new files are the
downstream-ownership generator and its test. This checkpoint is the only
other changed path. Independent Validation can reproduce the seam from the
emitted faces. The fixture remains inactive. Native driving, the effective
room revision and physical-device acceptance remain open.

```sh
git fetch origin f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test frontend/scripts/i5-sr905-{entry-ownership,protected-cut-blend,upstream-return,downstream-ownership}.test.mjs
node frontend/scripts/i5-sr905-downstream-ownership.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
```

### Shared draft landing handoff, December 15

Road Integration parent `bad30b752ee072382b24732858bad52857d22eb7`.
Use `south-bay-i5-sr905-shared-landing-v1` for the #638 road draft at
`426743255bf5d92aee11a289e466a6f7de2d6c39`. It reads that revision's
navigation and collision files directly. The trimmed-parent study above
remains inactive. The shared draft already has its own fitted landing.

On lanes 3600, 3601 and 3602 the tool intersects the directed centerline
with the west ribbon and measures the vertical difference from I-5 at
every triangle boundary on either surface throughout the shared interval.
The intervals retained their exact X/Z endpoints.

| I-5 lane | Maximum separation on the earlier source (m) | Maximum on #638 (m) |
| --- | ---: | ---: |
| 3600 | 0.324080 | <0.000001 |
| 3601 | 0.418384 | <0.000001 |
| 3602 | 0.512688 | <0.000001 |

Both connector centerlines (4290 and 4291) follow the ramp pavement within
0.000001 m on #638. The receipt lists both sets of directed predecessors
and successors, all five support IDs and record hashes, and the complete
navigation and collision hashes. Independent Validation can use the emitted
intervals to place wheel and chassis probes on the same inputs. The authorized
integrator still needs the effective room revision before staging acceptance.

```sh
git fetch origin f786ff72879b2acc134aae3755ae703cfd0e4f34 426743255bf5d92aee11a289e466a6f7de2d6c39
node frontend/scripts/i5-sr905-shared-landing.mjs 426743255bf5d92aee11a289e466a6f7de2d6c39
node --test frontend/scripts/i5-sr905-shared-landing.test.mjs
```

The new generator and focused regression accompany this checkpoint. The
matched-revision regression passed on Node 24.24.0. This gate covers
authored centerline geometry. Vehicle, multiplayer and device gates stay open.

### Directed ramp exits on the shared draft, December 15

Road Integration parent `c9842f5791260114a8c572b6cf648d366d8027fa`.
Release fixture `south-bay-i5-sr905-directed-exits-v1` targets #638 at
`426743255bf5d92aee11a289e466a6f7de2d6c39` in `binational_practice`.
It covers the four successors of ramp lane 4290 at junction 1258 and the six
successors of ramp lane 4291 at junction 1163. The five support IDs and per-object
digests are in the receipt. The collision SHA-256 is
`c43e89455b69690a299e218f76616e6a66553babd6a2bb89e1ccb5ff9052814c`.
The navigation SHA-256 is
`b618a42c1f3d8bfde092cbb523826377ad1aa0f0de4410962f7c87b801bd1530`.

The shared-landing tool now clips each straight endpoint chord against every
triangle of the five firm road ribbons. It retains each overlapping height and
reports uncovered intervals. The route-exits tool separately builds the full
driving map with the candidate's own code, checks the selected lane records
against its serialized navigation, and calls its GPS route builder for each
directed pair. It clips each segment between the two sockets in the resulting
polyline. No geometry replacements are needed to reproduce either measurement.

All ten GPS exits have centerline support across all 80 segments. Maximum absolute
GPS-to-pavement offset over the measured segments is 0.000000239 m. Heading
changes include the transition from the ramp and the transition onto the receiver.

| Movement | GPS geometry at the socket |
| --- | --- |
| 4290 → 4156 / 4157 | Each receiving lane heads 179.22° from the ramp heading. Largest individual GPS bends are 44.34° and 33.66°. |
| 4291 → 3608 | The 6.963 m GPS turn changes heading 91.170620° at its first interior point, game XYZ (1057.938779, 4.744124, 2080.646582). |
| 4291 → 3606 / 3607 | These successors also reach `bi-i5-1-0`. Their largest individual GPS bends are 16.92° and 50.94°. |

**Handoff.** Independent Validation can use 4291 → 3608 as the bounded
steering witness and 4291 → 3606 as a same-ribbon comparison. Road Integration
should check which exit the locator and planner actually select from a moving
BRZ before proposing a turn or lane change. The report preserves the intermediate
XYZ points for wheel/chassis placement. The two-lane source fixture supplies a
path explicitly. Player route selection, native driving, legal movement, the
effective staging room revision and physical-device behavior remain open. The
Coronado original-input repeat remains a separate gate.

From the Road Integration checkout, with a new disposable worktree path:

```sh
candidate=426743255bf5d92aee11a289e466a6f7de2d6c39
git fetch origin "$candidate" f786ff72879b2acc134aae3755ae703cfd0e4f34 e6d1551542d539bbd05ad2a8afd8a86578916ca0
git worktree add --detach ../i5-route-candidate "$candidate"
node frontend/scripts/i5-sr905-route-exits.mjs "$candidate" ../i5-route-candidate
node frontend/tests/road-integration/i5-sr905-route-exits.mjs ../i5-route-candidate
node --test --test-concurrency=2 frontend/scripts/i5-sr905*.test.mjs
```

Node 24.24.0 passed the candidate route regression and 48 road-tool tests.
Changed files are the receiver-fit and shared-landing scripts, the shared-landing
test, the route-exits script and its candidate test, and this checkpoint.

**Locator and routing follow-up.** Starting from Road Integration
`85e59b0b934b4516e805b461495645594f66282c`, the same fixture now checks
whether the candidate's locator and path search actually select the sharp exit.
Nine synthetic coordinate pairs use heading-aware starts at 50%, 80% and 95%
of ramp 4291 and unfiltered midpoint destinations. Each starts on 4291.
For each start, the destination on 3608 selects 4291 → 3608 and reproduces
all three XYZ vertices around the 91.170620° bend in the pose-aware GPS output.
The destination on 3606 selects 4291 → 3606. The downstream destination on
3613 selects 4291 → 3607 → 3613. Both comparison routes avoid the witness.

The route-exits generator, its focused regression and this checkpoint changed.
The route-exits command and candidate regression above both passed on Node
24.24.0. The receipt includes each pose, heading, destination, selected lane
sequence and witness match. Independent Validation can now replay the 50%
start with the two near destinations, using the same stock BRZ and four-wheel
contact, steering, chassis clearance, progression and reset measurements. These
coordinate probes exercise GPS selection offline. Native vehicle response and
the effective staged room remain unmeasured for this case.

### Tangent return from ramp 4291 to I-5 lane 3608

Road Integration checkpoint on draft #542, parent
`b09cc6c9fd1d6d14491c04e36c38163a1670cc55`. The disposable fixture
`south-bay-i5-return-arc-v1` reads shared road candidate
`dffbd35fe394638361ffb160074cf1df092068d4` (#638). The 15 m radius is a
design assumption in game metres. The current GPS route contains a 91.17°
corner. This alternative leaves the ramp 15.657242 m before the socket,
turns 81.858135° along a circular arc and joins the receiving lane 7.238525 m
after its start. Both tangents follow the original directed lane headings.

The fixture exports 42 XYZ points, five named support digests and the source
navigation and collision hashes. All 41 plan chords have pavement over their
full lengths. Maximum absolute difference between the interpolated height
and the upper named pavement face is below 0.000001 m, including changes of
face within overlaps. That tolerance describes source arithmetic. The runner
did not load a saved room or measure real-world deck heights.

Changed files are `frontend/scripts/i5-sr905-return-arc.mjs`,
`frontend/tests/road-integration/i5-sr905-return-arc.mjs` and this checkpoint.
Node 24.24.0 passed the three fixture tests and all 48 existing road-tool tests.
Reproduce from the road tools checkout:

```sh
candidate=dffbd35fe394638361ffb160074cf1df092068d4
git fetch --depth=1 origin "$candidate" 426743255bf5d92aee11a289e466a6f7de2d6c39 f786ff72879b2acc134aae3755ae703cfd0e4f34 e6d1551542d539bbd05ad2a8afd8a86578916ca0 f311e2ca52ea68859198413a12b00d5a5b322749
node frontend/scripts/i5-sr905-return-arc.mjs "$candidate"
node --test frontend/tests/road-integration/i5-sr905-return-arc.mjs
node --test --test-concurrency=2 frontend/scripts/i5-sr905*.test.mjs
```

Independent Validation can use the exported polyline to check the full swept
width, nearby traffic lanes and barrier clearance before any native drive.
Road Integration retains the change to production navigation until the earlier
departure and downstream join have that clearance evidence. Staging, wheel
contacts, multiplayer and physical-device results remain open.

### Lane-width return surface for independent clearance

Road Integration checkpoint on draft #542, parent
`24f464c0c3482643d8214d1c2c7d38f5d072b00b`. Disposable fixture
`south-bay-i5-return-surface-v1` targets the current shared-road draft #638 at
`8936913b77ce71f693213561c2d261402719a2d1`. It does not alter that draft.
The bound collision SHA-256 is
`ec81d17908accd9ccf56df6a720e99a3bac859c644fee07b1b5e6701b4ef03a8` and
the navigation SHA-256 is
`50ec75570777a55dc2c741e97ef5d7fb1c8eaf2021fc26f313ef36e433b0fd32`.

The fixture turns the supported 4291 to 3608 centerline into an 82-triangle
lane surface. Its 3.65 m width is measured between adjacent receiving lanes
3607 and 3608, not supplied as a new road-design constant. Both edges sample
the upper face of the five named shared-world road supports at every row.

| Offline surface measurement | Result |
| --- | ---: |
| Rows / triangles | 42 / 82 |
| Plan area | 78.205166 m² |
| Maximum face grade | 2.629975% |
| Maximum fitted-center deviation from the centerline | <0.000001 m |
| Clearance from the surface edge to adjacent receiver lane 3607 center | 1.825000 m |
| Clearance from the surface edge to opposite ramp lane 4290 center | 3.425000 m |

All edge vertices retain at least one named pavement support. Their upper
owners are `bi-i5-905-ramp-0`, `bi-sr905-west-0`, `bi-i5-0-1` and
`bi-i5-1-0`. The triangle SHA-256 is
`8a56bd242a752c4e47b23edeba8fa4028e5e348f7a463d9081d1d6f75a8a0556`.

Changed files are `frontend/scripts/i5-sr905-return-surface.mjs`, its focused
road-integration test and this checkpoint. Reproduce with Node 24:

```sh
candidate=8936913b77ce71f693213561c2d261402719a2d1
git fetch origin "$candidate"
node frontend/scripts/i5-sr905-return-surface.mjs "$candidate"
node --test \
  frontend/tests/road-integration/i5-sr905-return-arc.mjs \
  frontend/tests/road-integration/i5-sr905-return-surface.mjs
node --test --test-concurrency=2 frontend/scripts/i5-sr905*.test.mjs
```

This is an inactive source-only surface. It establishes no barrier, shoulder,
rail, collider or legal-turn clearance and supplies no surveyed datum or deck
height. Independent Validation owns full vehicle swept-width, adjacent-lane
and barrier checks on this named geometry. Road Integration must keep the
production navigation replacement held until that evidence passes. Native
wheel contact, chassis clearance, effective-room staging, multiplayer, wet/dry
driving and physical-device acceptance remain open.

### Sector handoff for the inactive I-5 return surface

Road Integration started at #542 head `ac5b6ff4cfb8e94b3a38911c1741b7b4ad8032a6`.
The `south-bay-i5-return-surface-v1` receipt now includes the 3D bounds
of its full-width triangle mesh and the source index, stable placement ID,
serialized authored-record digest, home cell and conservative reader cells
for each upper support observed at the row edges. Cell coordinates follow
the road release's 512 m X/Z partition. The record digest identifies the
authored JSON object. World Core uses its own collision-index digest for
native admission.

On shared draft `8936913b77ce71f693213561c2d261402719a2d1`, the 4291 → 3608
surface lies in cell (2,4), with game Y from 4.796779 to 5.177175 m. Its
triangle hash remains `8a56bd242a752c4e47b23edeba8fa4028e5e348f7a463d9081d1d6f75a8a0556`.

| Support placement | Zero-based source index | Home cell | Conservative reader cells |
| --- | ---: | --- | --- |
| bi-i5-905-ramp-0 | 214 | (2,4) | (2,4) |
| bi-sr905-west-0 | 208 | (2,4) | (1,3), (1,4), (2,3), (2,4) |
| bi-i5-0-1 | 192 | (2,4) | (2,4) |
| bi-i5-1-0 | 193 | (1,3) | (1,3), (1,4), (2,3), (2,4) |

Reproduce with Node 24 from a checkout containing the pinned shared commit:

```sh
node frontend/scripts/i5-sr905-return-surface.mjs 8936913b77ce71f693213561c2d261402719a2d1
node --test frontend/tests/road-integration/i5-sr905-return-surface.mjs
```

Changed files are the road-release bounds helper, return-surface reporter,
focused return-surface test and this checkpoint. The bounds test includes
a negative cell and a crossed intermediate cell without a vertex.
World Core can use receiver 193 to test retention when the owner-cell
reader leaves and the (2,4) reader stays. Independent Validation retains
the swept-width and barrier checks. Runtime residency, physical driving
and the effective staged room remain open; this fixture stays inactive.

### Independent return swept-clearance checkpoint

The independent read-only screen keeps the same shared-world commit, source
digests, lane IDs and surface triangle hash above. It follows the 15 m tangent
arc with a 12 m front-axle approach and 12 m departure. Stock BRZ and Sierra
chassis dimensions and steering locks were checked against
`avenlab-server/src/vehicle_setup.rs` at the pinned world commit. The
front-axle path is a planar no-slip kinematic study, not a driving replay.

At 0.05 m maximum front-axle steps, each rectangle includes the full front
and rear overhang and an intersample motion pad. Subtracting the union of
actual named pavement triangles from every padded rectangle checks full
footprint coverage (not just four corners). The same test uses the fitted
lane strip extended back/forward along its actual directed lanes.
Neighbor checks reserve the measured 1.825 m receiver half-lane width and
2.625 m opposite-ramp half-lane width. The obstacle screen projects all
3,350 solid non-terrain authored shapes/compound parts in plan, ignoring
height conservatively; the input has no repeated, legacy or implicit
ground shapes. It is not a surface-height or suspension screen.

| Vehicle | Padded poses | Peak steering | Uncovered support / lane footprint | Reserved 3607 clearance | Reserved 4290 clearance | Source obstacle hits |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| BRZ | 933 | 11.0103° | 0 / 0 m² | 0.738775 m | 1.665002 m | 0 |
| Sierra | 933 | 15.2782° | 0 / 0 m² | 0.497626 m | 1.502943 m | 0 |

Both pass the conservative planar envelope; the result also passes an
independent repeat at 0.025 m sample spacing. Regression fixtures prove
that overlapping pavement cannot conceal an interior hole, an intersecting
or contained adjacent lane is detected, and an inserted rotated compound
guardrail blocks the sweep. The result is specific to the authored source:
any newly authored barrier, rail, shoulder or world revision requires a
new pinned review. No tire-patch, terrain intrusion, multi-level native
collision, speed or rendered roadside inspection is implied.

Reproduce with Node 24 from a checkout containing both pinned shared commits:

```sh
git fetch origin 8936913b77ce71f693213561c2d261402719a2d1
git fetch origin dffbd35fe394638361ffb160074cf1df092068d4
node frontend/scripts/i5-sr905-return-clearance.mjs
node --test frontend/tests/road-integration/i5-sr905-return-{arc,surface,clearance}.mjs
node --test --test-concurrency=2 frontend/scripts/i5-sr905*.test.mjs
```

Executed on Node 24.24.0: 12 focused tests and all 48 interchange
regressions passed (zero failures/skips); staged diff whitespace check passed.

The receipt reports `offline-clearance-pass-native-held` and
`activation: inactive`. Next: World Core's two-reader retention check for
receiver 193, then authoritative stock BRZ/Sierra native progression
4291 → 3608 (wheel loads, support owner IDs, chassis contact, steering,
wet/dry and reconnect). Road Integration may prepare a separately reviewed
navigation/collision regeneration only after the designated native gates.
No shared-world, production-navigation, installed map, save, staging or
deployment changes are made in this checkpoint.

### Vertical terrain check for the inactive I-5 return

Road Integration checked all 82 faces of `south-bay-i5-return-surface-v1`
(4291 → 3608) against the solid terrain grids in shared draft #638 at
`8936913b77ce71f693213561c2d261402719a2d1`. Tooling parent on #542 is
`24c0749eb03a046a62a5fc0305b7ad7b257ae45f`. The reporter reconstructs
terrain triangles with their authored scale, rotation and collision diagonal,
clips each overlapping pair in plan, and measures signed height differences
at the clipped polygon vertices. Plane differences are linear inside each
polygon. The result covers positive-area overlaps with nondegenerate faces.

The four named pavement owners (source indices 192, 193, 208 and 214) match
the candidate throughout their measured overlaps to within 0.000001 m.
The only other overlapping terrain grid, `binational-land-16-38` (1215),
lies **2.619548–2.955014 m below** the candidate across its 78.205166 m²
footprint. The closest ground occurs on candidate face 68 at game
(x 1054.465291, z 2072.452562). This measures separation to authored terrain.
Pier support, overhead clearance for a moving vehicle and native suspension
remain separate checks. A rotated synthetic patch with a raised corner
strictly inside the candidate catches intrusion between candidate vertices.

Run on Node 24 with the shared revisions specified above:

```sh
node frontend/scripts/i5-sr905-return-terrain.mjs
node --test frontend/tests/road-integration/i5-sr905-return-{arc,surface,clearance,terrain}.mjs
node --test --test-concurrency=2 frontend/scripts/i5-sr905*.test.mjs
```

The change adds the return-terrain reporter and regression, exports the
existing triangle-height sampler in the receiver-fit tool, and records this
checkpoint. Independent Validation can reproduce the terrain receipt against
the pinned collision and fixture digests. World Core owns two-reader retention
of receiver 193. Native wheel/chassis progression and the effective staged
room remain open. The return surface stays inactive.

Node 24.24.0 passed all 14 focused tests and all 48 interchange tests, with
zero skips. A shallow checkout needs the historical comparison commits used
by the interchange suite, including the old-map rejection input
`d9003cfc659ab5a15d43e076b547c76a5a5e51a6`.

### Revision-bound return connection and collider handoff

Road Integration continued from #542 head
`76ecd50644f4af5a9882f4ab410484d63d157fc1` without changing shared draft
#638 or activating `south-bay-i5-return-surface-v1`. The new handoff gives the
inactive 4291 -> 3608 movement a stable connection ID,
`south-bay-i5-return-surface-v1:ramp-4291-to-i5-3608`, and its candidate
triangle mesh a separate stable collider ID,
`south-bay-i5-return-surface-v1:firm-collider`.

The movement revision binds the exact navigation digest, candidate collider
revision, join XYZ and explicit vertical-reference status. The collider
revision binds the 82 source triangles, firm/solid collision semantics,
surface bounds and source collision digest. Geometry or elevation changes
either revision while the two stable IDs remain suitable for saved route and
handoff references. A paired release digest prevents a navigation-only or
collision-only candidate from being mistaken for this reviewed pair.

The candidate remains owned/read in cell (2,4). Its collision-reader handoff
retains source placements 214, 208, 192 and 193. Receiver 193 is still owned
in (1,3) and explicitly referenced by the (2,4) reader. All four dependency
records retain their authored-record digest and conservative reader cells.

The vertical reference deliberately remains `datum: unreconciled`,
`relativeLevelStatus: unverified`, with null from/to levels. The measured
2.619548-2.955014 m separation is only authored game terrain below the
candidate; it is not a surveyed deck elevation, vertical datum, under-road
clearance or support design.

The exact movement revision is
`29e585d43fdc7b14c5a3852b545a59106db94d57c564855ff0652b9786659d5a`;
the candidate collider revision is
`9e8f3bc1170674ca6b632f2d1e5f517024e2f73e418a11f04bbcae2ea4affe48`;
their paired release is
`df339ff7058cc3a71b32a09ea08d1bc87b7c573e36820a9d63a89acad1a08500`.
The collider helper rejects a claimed geometry digest that does not match its
triangle bytes.

Reproduce on Node 24 against shared-road revision
`8936913b77ce71f693213561c2d261402719a2d1`:

```sh
node frontend/scripts/i5-sr905-return-handoff.mjs
node --test frontend/tests/road-integration/i5-sr905-return-{arc,surface,terrain,handoff}.mjs
```

This source-only checkpoint establishes stable connection/collider identity,
paired revision evidence and the exact World Core reader dependency. It does
not grant a legal turn, define pier/fill support, replace production
navigation, activate a collider or establish native/staging/multiplayer/device
acceptance. Independent Validation owns a revision-bound reproduction. World
Core owns two-reader retention; an authorized native runner remains the next
owner for stock BRZ/Sierra contact, chassis progression and reconnect after
those gates.

Node 24.24.0 passed 11 focused return tests and all 48 I-5/SR-905 tool tests,
with zero failures or skips; `git diff --check` passed. Changed files are the
new return-handoff reporter and regression plus this checkpoint.

### Matched upper-side queries on the return collider

Road Integration continued from `4e8eaa7b2953e1eb16116f879fd4441328126f09`
on the inactive 4291 → 3608 fixture. Independent Validation's winding witness
is at `3758411934880739f130ec0b116690f9160bed6d`. Both variants use the
same 84 f32 vertices from #638 at `8936913b77ce71f693213561c2d261402719a2d1`.
Reversing only triangle order within each face gives geometry digest
`d9f2f7300759cbbbbba4450d7f4adccf0046eb128015bee666cce91927fe3f4c`.

Node 24 and the locked frontend Rapier WASM 0.12.0 queried 82 face centers
and 81 internal edge midpoints per variant. All 163 downward rays hit from
1 m above. All 163 stationary spheres (0.1 m radius, center 0.095 m above
the surface probe) returned contact. Corresponding ray distances and normal
Y values matched exactly. The greatest sphere-distance difference was
4.70e-7 m and the greatest sphere normal Y difference was 5.97e-8
(both rounded upward).

With the pinned source commit available to Git and frontend dependencies
installed, run from the repository root:

```sh
node --test frontend/tests/road-integration/i5-sr905-return-{handoff,winding}.mjs
node frontend/scripts/i5-sr905-return-winding.mjs --mesh
```

The three focused tests passed. The new winding reporter exports both index
buffers, shared vertices and query centers for the independent comparison.
This measures static queries against one isolated mesh. The authorized
server replay runner owns the next test with server mesh flags, surrounding
colliders and the same stock vehicle pose on each variant. Record wheel IDs,
contact normals, suspension travel and chassis clearance. Route activation,
staging and effective room acceptance remain open.

### Source-bound server replay for the matched windings

Road Integration prepared the bounded native input on #542 head
`f054dbbda865deb574e7bd7f459934a3d94ef552`. It remains pinned to shared-road
draft #638 at `8936913b77ce71f693213561c2d261402719a2d1`. The input verifies that
exact revision's collision blob as
`ec81d17908accd9ccf56df6a720e99a3bac859c644fee07b1b5e6701b4ef03a8`
before constructing either trial.

The replay carries the stable connection, collider and paired-release IDs
from the preceding handoff. Both variants share 84 f32 vertices and 18 stock
BRZ poses across the interior of the 4291 → 3608 return. Each variant has 82
faces. The control uses geometry digest
`8a56bd242a752c4e47b23edeba8fa4028e5e348f7a463d9081d1d6f75a8a0556`;
the comparison reverses only each face winding and uses
`d9f2f7300759cbbbbba4450d7f4adccf0046eb128015bee666cce91927fe3f4c`.

The temporary native map retains solid surrounding collision within 30 m.
For this bounded fixture that set is `binational-land-16-38`. It removes the
four competing pavement objects already represented by the candidate mesh:
`bi-i5-905-ramp-0`, `bi-sr905-west-0`, `bi-i5-0-1` and `bi-i5-1-0`. The
source-bound JavaScript test rejects a missing surrounding set, a surviving
competing pavement object, a digest mismatch or a changed vertex/face count.

On an authorized Rust runner with the repository's locked dependencies, the
replay uses the existing `PhysicsWorld`, stock `brz` configuration, vehicle
collision groups and wheel snapshots. For every pose and winding it records
the four wheel IDs, candidate collider handle, contact normal, suspension
compression and ratio, plus candidate collider handles and minimum clearance
from all four chassis corners. It does not change server physics or production
map loading.

Generate and inspect the exact input with Node 24:

```sh
node --check frontend/scripts/i5-sr905-return-native.mjs
node --test \
  frontend/tests/road-integration/i5-sr905-return-native.mjs \
  frontend/tests/road-integration/i5-sr905-return-handoff.mjs \
  frontend/tests/road-integration/i5-sr905-return-winding.mjs
node frontend/scripts/i5-sr905-return-native.mjs
```

The four focused source-bound tests pass with zero failures or skips. The
generated receipt contains 18 poses and input digest
`5d768b1bf2a3cb0775c86c31a1756191862196998eb27337ac7d54dbb9ddd0b1`.
This workspace has no Cargo, rustc or rustfmt, so it did not execute the
native replay. The exact runner command is:

```sh
node frontend/scripts/i5-sr905-return-native.mjs --run
```

Until that command passes on the authorized server runner, this is a
source-bound native replay fixture, not native contact evidence. It does not
activate the return, replace navigation or collision, establish legal travel,
verify the effective room, prove multiplayer recovery, or provide staging or
physical-device acceptance. The return surface remains inactive. Road
Integration next repairs any exact-head compile or contact failure reported
by the runner, then hands the receipt to Independent Validation and World
Core without changing #638.

### Interior poses for the isolated winding comparison

At fixture revision `0d4da24a4ed85b34cadedff1ae4961c754b619f0`, three of
72 projected stock-BRZ chassis corners fell outside the candidate pavement
for each winding. Both rear corners missed on row 3 and the front-left corner
missed on row 37. Those rows straddle the ends of the isolated mesh. Testing
support there requires the adjoining pavement and its collider identities.

The stationary winding comparison now samples rows 5 through 35 in steps of
two. In the offline footprint regression all 64 projected chassis corners
fall strictly inside triangle faces for each winding. Road and collider inputs
are still pinned to `8936913b77ce71f693213561c2d261402719a2d1`. The paired
road release remains `df339ff7058cc3a71b32a09ea08d1bc87b7c573e36820a9d63a89acad1a08500`.
The revised 16-pose replay input digest is
`528e80806c799141bdc82c8d2d559dca1d78863e36a1b70e1e462f9983ec409a`.

Reproduce the four passing offline tests and print the replay input receipt:

```sh
node --test frontend/tests/road-integration/i5-sr905-return-{handoff,native,winding}.mjs
node frontend/scripts/i5-sr905-return-native.mjs
```

Independent Validation can repeat the footprint check at this revision. Road
Integration's next native test is the 16-pose comparison on an authorized
Rust runner using `node frontend/scripts/i5-sr905-return-native.mjs --run`.
Wheel contact and chassis clearance remain unmeasured by this run. Both end
transitions remain open for a separate traversal with the adjoining pavement.

### Native replay logging and receipt checks

Road Integration found a harness error at parent
`0359a5797604b9dd9df39beaba8ee3077795fc55`. The server refreshes wheel
snapshots and returns `trace_now`, which is true only on an enabled diagnostic
logging tick. The replay asserted that flag at every pose, so it could abort
before inspecting the first contact even when all four wheels were supported.
The fixture now checks the refreshed wheels and collider hits directly.

A second error allowed a successful Cargo invocation with zero matching tests
to return JSON null. The launcher now requires one passing test and exactly
one receipt for the requested input, both windings and every pose. It checks
the four named wheel measurements, collider handle attribution and chassis
clearance fields before returning the receipt.

Changed the Rust fixture and Node launcher in `frontend/scripts/i5-sr905-return-native.{rs,mjs}`
and its Node regression in `frontend/tests/road-integration/i5-sr905-return-native.mjs`.
Five focused offline tests passed with Node 24, including synthetic logs with
missing, duplicated, stale and incomplete evidence:

```sh
node --test frontend/tests/road-integration/i5-sr905-return-{handoff,native,winding}.mjs
```

The stock-BRZ pose input and paired road release are unchanged. Native wheel
measurements still require `node frontend/scripts/i5-sr905-return-native.mjs --run`
on the authorized Rust runner. This run verified the logging semantics from
server source and exercised the launcher parser with synthetic output.

### 4291 → 3608 suspension collider attribution

Road Integration updated the inactive return fixture on draft #542 from
`3e68bbffec9cdba4929cd3d06fa80411c8e744e4`. The map and navigation input
is `8936913b77ce71f693213561c2d261402719a2d1`. The fixture had reported
the collider below the wheel center even though the server selected support
from the suspension mount. Those rays can select different surfaces.

`frontend/scripts/i5-sr905-return-native.rs` now gets the collider, normal
and compression together from the server suspension query. Each of the 16
interior stock-BRZ poses requires direct candidate support on all four wheels
and compression matching the refreshed wheel snapshots. The four chassis
corner clearance rays are measured separately. The launcher in
`frontend/scripts/i5-sr905-return-native.mjs` requires the suspension source
in the receipt. Its regression in `frontend/tests/road-integration/i5-sr905-return-native.mjs`
rejects both a legacy receipt and one explicitly identifying a wheel-center ray.

The legacy parser accepted the unmarked synthetic receipt before the fix.
All four offline tests passed with Node 24.24.0 after the fix:

```sh
node --test --test-concurrency=1 frontend/tests/road-integration/i5-sr905-return-{handoff,native}.mjs
```

Road Integration's next test on the authorized Rust runner is
`node frontend/scripts/i5-sr905-return-native.mjs --run` on this commit.
Retain the paired native receipt for Independent Validation. This workspace
lacked the Rust toolchain. Both windings still need native measurements
before choosing a surface. Moving traversal and staging remain open.

### Reproducing the 4291 → 3608 capture on the same server code

On Road Integration parent `ea212519981d0f13cce2ae622a96c765d3f1dd98`,
the receipt identified the geometry input from `8936913b77ce71f693213561c2d261402719a2d1`.
Cargo builds the physics server from the replay checkout, so the geometry
revision alone could identify multiple different server builds.

The native launcher and Rust probe in `frontend/scripts/i5-sr905-return-native.{mjs,rs}`
now include the checkout commit in the compiled probe's `codeRevision` field.
The launcher checks the server and probe paths for local changes before Cargo
and again before forwarding its output. It verifies that the receipt names the
commit at the end of the run. The geometry, 16 pose inputs and paired windings
retain input SHA-256 `528e80806c799141bdc82c8d2d559dca1d78863e36a1b70e1e462f9983ec409a`.

Five offline tests passed on Node 24.24.0, including the new receipt and Git
checkout cases in `frontend/tests/road-integration/i5-sr905-return-native.mjs`:

```sh
node --test --test-concurrency=1 frontend/tests/road-integration/i5-sr905-return-{native,handoff}.mjs
```

Road Integration owns the next capture from this commit on the authorized
Rust runner using `node frontend/scripts/i5-sr905-return-native.mjs --run > return-native.json`.
Independent Validation can then run its single-document reader on the result.
This workspace lacks Cargo and rustc. Wheel support, clearance and a winding
choice remain pending for this stationary fixture.

### Main-source comparison for the 4291 → 3608 return

Road Integration compared the same 3.65 m wide disposable surface on #638
source `8936913b77ce71f693213561c2d261402719a2d1` and main
`e5538aceb9724de52be45b7444d93a65ec425bff`, using road tooling based on
`5bd9e1ec1451584663ce74bacf0d08d5b3acac2d`. Both sources retain the
directed connection and produce 42 rows and 82 triangles. Maximum face
grade changes from 2.630% to 83.819% (face 65 on main). At row 33 on main,
the westbound SR-905 and I-5 pavement edges are at 4.826890 and 4.531070 m.
Their midpoint sits 0.188674 m below the fitted arc. These are game heights.

The surface reporter now identifies the worst row and its edge owners and
marks the fit blocked when it fails the pinned surface regression's grade
or centerline bounds. Independent Validation can reproduce the source
comparison with the commands below. The script, matching surface test
and this document changed. All ten offline tests passed with Node 24.24.0.

```sh
node frontend/scripts/i5-sr905-return-surface.mjs 8936913b77ce71f693213561c2d261402719a2d1
node frontend/scripts/i5-sr905-return-surface.mjs e5538aceb9724de52be45b7444d93a65ec425bff
node --test --test-concurrency=1 frontend/tests/road-integration/i5-sr905-return-{surface,handoff,native}.mjs
```

Keep the native comparison on its exact producer `5bd9e1ec` and #638
geometry. Independent Validation owns the source comparison and eventual
receipt check. Road Integration owns the stationary capture on an authorized
Rust runner. Installed-room identity, driving and staged acceptance remain open.

### I-5 return with a downstream taper

Road Integration parent `c539e0476bc64d05c5c97f0ba9cd5fa825f256f7`.
Fixture `south-bay-i5-return-extended-taper-v1` uses lanes 4291 → 3608 in
`binational_practice` at main `e5538aceb9724de52be45b7444d93a65ec425bff`.
It retains the first 64 source-study faces, continues the upstream pavement
plane across the abrupt drop, then blends onto the I-5 receiver over a
40 m design extension. Both terminal corners meet the receiver pavement.
The 162 faces have a maximum grade of 2.506%, down from 83.819% in the
original main-source study. Geometry SHA-256 is
`0a253bd7abd0edbcaf4975922f34c68d3b107595a639b229a149948613f281e1`.

The highest sampled edge is 0.377348 m above existing pavement at row 33,
edge 1. The draft stays inactive. Independent Validation can reproduce
the face grades and endpoint fit from the emitted triangles. Road Integration
owns a lateral transition and fill-volume check at that edge, including
adjacent lane intrusion, before proposing native wheel or chassis tests.

Changed this checkpoint, the standalone taper script and its focused test.
With both world revisions fetched, Node 24.24.0 passed all 11 offline tests.

```sh
node frontend/scripts/i5-sr905-return-taper.mjs
node --test --test-concurrency=1 frontend/tests/road-integration/i5-sr905-return-{surface,handoff,native,taper}.mjs
```

Effective room identity, staging and physical-device driving remain unverified.

### Raised edge of the I-5 return taper

Road Integration parent `e0c0102bb112d091e21c71b5a936c617cc57c0d1`.
The `south-bay-i5-return-extended-taper-v1` reader now measures the vertical
space beneath the candidate and the lateral run available on the receiver.
The game-world source is `e5538aceb9724de52be45b7444d93a65ec425bff`,
lanes 4291 → 3608. The candidate retains geometry digest
`0a253bd7abd0edbcaf4975922f34c68d3b107595a639b229a149948613f281e1`.

The lift over the original study strip integrates to **4.365705 m³**.
The 40 m extension adds **23.255843 m³** above the receiver pavement.
Integration uses the affine height difference over each triangle intersection.
These are game-space volumes relative to the two stated reference surfaces.
The finite envelope for neighboring lane 3607 uses half the measured lane
spacing (1.825 m) on each side. Its overlap with the taper is below 1e-8 m².
That result covers the taper footprint only.

At row 33, edge 1, continuing the cross-section outward from the raised
corner reaches the edge of contiguous `bi-i5-1-0` pavement in **2.956292 m**.
The boundary elevation is 4.528086 m and the mean descent to it is **12.865%**.
This section remains open for a lateral tie-in. Road Integration owns a
disposable refit that reduces the lift there, followed by another width,
grade and neighbor-overlap check before any native driving trial.

Changed the taper reader, its focused test, the receiver-face helper export
and this checkpoint. Independent Validation can reproduce the section with
the taper command above. All 12 tests in the four listed suites passed on
Node 24.24.0. Evidence is offline source geometry. Native wheel contact,
effective-room, staging and device verification remain open.

### Fixed-footprint elevation refit, lanes 4291 → 3608

Road Integration parent `4cc87116fff6cf5a1321de18706d28502c982a1a`.
The taper generator now computes a one-dimensional elevation refit for each
outward section on rows 33–81. It holds the entry height and receiver boundary
height fixed. It follows the actual edge-1 polyline from the entry, then the
outward section to the first contiguous receiver boundary. A constant grade
between the two endpoints gives the smallest possible peak absolute grade on
this path. Each row is a separate best case. The rows do not form a new mesh.

Rows **33–41** cannot meet the study's 3% envelope even with unrestricted
intermediate elevations. At row 33 the approach runs 15.149488 m and the
outward section adds 2.956292 m. The optimal intermediate edge height is
4.638960 m and still requires 3.750442%. With the same endpoint elevations,
at least 4.529112 m of additional horizontal run is necessary. Moving the
entry upstream changes its elevation and requires a fresh calculation.
A lower bound under 3% on later rows does not establish full-width support.

The named fixture is `south-bay-i5-return-extended-taper-v1` on main source
`e5538aceb9724de52be45b7444d93a65ec425bff`. The CLI emits the 49 results
as `fixedPlanRows` alongside the original triangle, collision and GPS digests.
Changed the taper generator, its focused test and this checkpoint.

```sh
node frontend/scripts/i5-sr905-return-taper.mjs
node --test --test-concurrency=1 frontend/tests/road-integration/i5-sr905-return-{surface,handoff,native,taper}.mjs
```

All 13 Node tests passed. Independent Validation can check the lower bound by
summing edge lengths and reading the boundary elevation independently. Road
Integration's next geometry test is a longer disposable approach with its
entry fitted to actual ramp pavement, then a whole-width grade and adjacent
lane clearance check. The fixture remains inactive. Native contact and
effective-room driving are pending.

### Actual-ramp upstream refit, lanes 4291 → 3608

Road Integration parent `127e49b212743856828abe979f3ed6a80ea7c543`.
The new source-only fixture `south-bay-i5-return-upstream-refit-v1` uses
`binational_practice` main source
`e5538aceb9724de52be45b7444d93a65ec425bff`. It preserves directed source
adjacency 4291 → 3608 and samples its added entry row directly from
`bi-i5-905-ramp-0`, instead of extending the prior row-zero elevation as a
constant. It then measures the full 3.65 m strip and the lateral receiver wing
against lane 3607.

Solving the one-dimensional 3% lower bounds against the rising ramp moves the
entry **20.586939 m upstream**, to ramp station **14.300189 m**. The inner and
outer longitudinal profiles are 2.624396% and 2.971644%, respectively. That is
not sufficient for a three-dimensional pavement face: the lane-width strip
reaches **3.561412%**, while the lateral receiver wing reaches **4.143894%**.
The maximum cross-section slope is 1.958604%. The 10.377129 m² lateral wing is
fully contained by the named I-5 receiver pavement, and the complete candidate
has zero plan overlap with the lane 3607 envelope.

Geometry SHA-256 is
`80b36baaa375affe845d00af8f9d17fb787108edddffe7f9e7172754a804000e`.
The candidate is therefore `blocked-whole-width-face-grade`; it is not an
installed road object or a navigation replacement. Independent Validation can
reproduce the exact source geometry and the authorized integrator should keep
the release inactive.

```sh
node frontend/scripts/i5-sr905-return-refit.mjs
node --test --test-concurrency=1 frontend/tests/road-integration/i5-sr905-return-{surface,handoff,native,taper,refit}.mjs
```

Fourteen focused Node 24 tests pass with zero skips. Native wheel contact,
effective-room identity, staging, multiplayer and physical-device evidence
remain open. Road Integration's next smallest geometry test is to solve the
upstream start and lateral-wing length against the actual 3D face-grade bound,
then repeat support and lane-clearance checks before requesting native replay.

### Available-ramp 3D grade solve remains blocked

Road Integration parent `25485360ae428568c84fa29c84d5a8aec66e3fdb`.
The source-only fixture `south-bay-i5-return-3d-grade-fit-v1` searches the
complete available length of directed ramp lane 4291 and 13 lateral-wing
starts on the I-5 receiver. It uses the same `binational_practice` source
`e5538aceb9724de52be45b7444d93a65ec425bff`. Each candidate measures every
3D strip and wing face rather than relying on the prior one-dimensional edge
lower bounds. The wing widens gradually to the named receiver boundary and
samples that boundary from `bi-i5-1-0`.

The least-bad candidate consumes the entire **34.887128 m** available before
lane 4291 station zero and begins its tapered wing at source row 32. The wing
is **4.131678 m** long, reaches **3.350742 m** wide and has 17 non-degenerate
triangles. Its full footprint remains on the named receiver support with zero
overlap against lane 3607. The transition is fill-only at its measured wing
vertices, ranging from 0 to **0.103643 m** above the receiver. Both wing seams
close within numerical precision.

This does **not** meet the 3% disposable study bound. The lane-width strip
reaches **3.758144%** and the tapered wing reaches **3.976797%** at face 85.
All 13 searched wing lengths remain above 3%. Geometry SHA-256 is
`6a04336ef9ebfe37db984864d5e7ffb8f13d4cd55ace6a02d3b5cfd4ec6c7d74`.
The result is `blocked-whole-width-face-grade` and must not advance to native
replay or installation.

```sh
node frontend/scripts/i5-sr905-return-refit.mjs --grade-fit
node --test frontend/tests/road-integration/i5-sr905-return-refit.mjs
```

Road Integration cannot resolve this candidate by moving its start farther
upstream on lane 4291: the search already reaches station zero. The next
smallest geometry decision is to change the terminal crossfall/receiver
footprint while preserving 4291 → 3608, or explicitly replace the 3% trial
bound with a reviewed criterion. Independent Validation can reproduce this
blocked fixture on the exact source revision. Native contact, effective-room
identity, staging, multiplayer and physical-device evidence remain open.

### Upward contact faces on the 4291 → 3608 grade-fit study

Independent Validation reproduced 101 downward faces on Road Integration
parent `3c5015a03edbd1896b79751b9a1f26f2b5734f63`. The grade-fit emitter
now orients the final 84 strip and 17 receiver-wing triangles upward. Reversing
that vertex-order change recovers the exact previous geometry digest, including
face order. The new triangle SHA-256 for
`south-bay-i5-return-3d-grade-fit-v1` is
`4340827a751004655f47cbb0dfa91b5655cceb11ae99e4b6ef086597f7a682b1`.
The fixture reads the same `binational_practice` source at
`e5538aceb9724de52be45b7444d93a65ec425bff`.

The strip peaks at 3.758144% and the wing at 3.976797%. Choosing the
lower-gradient diagonal independently in each of the 42 strip quads still
leaves 27 above the 3% trial limit, with a best achievable peak of 3.726285%
on those fixed vertices. Changing winding addresses contact orientation;
meeting the grade limit requires changing the fitted vertices or footprint.

Changed files are this checkpoint, `frontend/scripts/i5-sr905-return-refit.mjs`
and its test under `frontend/tests/road-integration/`. On Node 24, all 18
focused offline cases passed, including entry/exit seam, receiver footprint,
adjacent-lane exclusion and face orientation. Reproduce from the repository
root with the pinned source available:

```sh
node frontend/scripts/i5-sr905-return-refit.mjs --grade-fit
node --test frontend/tests/road-integration/i5-sr905-return-{arc,clearance,refit,surface,taper}.mjs
```

Independent Validation can verify the replacement winding and grade digest.
Road Integration retains the terminal crossfall and footprint refit. Keep this
study inactive pending that refit and independent verification. Native wheel
contact, staged driving and physical-device evidence remain open.

### Constrained elevations for the 4291 → 3608 return

Road Integration parent `22e3f03fc6e2d98d200fe2af766d706cdb054a33`.
The disposable `south-bay-i5-return-constrained-elevations-v1` fixture fits
one elevation per shared vertex. The offline solver minimizes total absolute
height change, fixes both entry and exit corners and the terminal receiver
edge point, and holds every wing vertex at or above its prior elevation.
It constrains each face gradient inside a 32-sided polygon within the 3%
grade disk. The acceptance test independently calculates actual face grades,
checks all X/Z coordinates, shared heights and upward winding, and clips
source terrain faces against the candidate.

| Offline measurement | Strip (84 faces) | Receiver wing (17 faces) |
| --- | ---: | ---: |
| Parent peak grade | 3.758144% | 3.976797% |
| Fitted peak grade | 2.999999% | 2.993116% |

The binary64 little-endian triangle array hashes to
`83772c5661505a50e19fd92c680ea94f052f751d7a0bf1d4b469e59a22429f1a`.
World inputs are from `binational_practice` at
`e5538aceb9724de52be45b7444d93a65ec425bff`. Collider JSON SHA-256 is
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`.
Source pavement rises 0.121400 m above the fit at the ramp and 0.288508 m
at SR-905 west. The I-5 receiver's maximum positive difference is below
1e-8 m. Keep the study inactive. Independent Validation owns the vertex and
overlap repeat. Road Integration next needs a pavement tie-in that resolves
the ramp overlap and establishes the intended SR-905 crossing clearance.

From the repository root with Node 24 and Python 3, NumPy 2.3.5 and SciPy
1.17.0, the focused fit test passed. To emit or verify the fixture:

```sh
git fetch origin e5538aceb9724de52be45b7444d93a65ec425bff
node frontend/scripts/i5-sr905-return-refit.mjs --grade-fit | python3 frontend/scripts/i5-sr905-return-elevation-fit.py
node --test frontend/tests/road-integration/i5-sr905-return-elevation-fit.mjs
```

Native contact, effective room revision, multiplayer and device evidence
remain open. The fit and its solver run solely in the offline study.

The retained parent cases and new fit passed together (three tests, zero
skips) with `NODE_OPTIONS=--max-old-space-size=160 OPENBLAS_NUM_THREADS=1
node --test --test-concurrency=1 frontend/tests/road-integration/i5-sr905-return-{refit,elevation-fit}.mjs`.

### Fixed-footprint ramp tie at 4291 → 3608

Road Integration parent `40d24366244b069893e2512443804956abab148e`.
The offline fixture `south-bay-i5-return-ramp-tie-v1` uses the same
`binational_practice` source at `e5538aceb9724de52be45b7444d93a65ec425bff`,
node 1163, 101 triangles, five fixed seam vertices and receiver-wing
minimum elevations. The original unconstrained-by-ramp fit remains available.

The new tool clips every candidate triangle against both faces of firm
source collider 214, `bi-i5-905-ramp-0`. Its 290 constraints compare
elevations at overlap vertices. Between vertices the height difference
is linear. The solver first minimizes the worst ramp protrusion, then
minimizes total height adjustment at that optimum. Two 32-sided bounds
on the 3% grade disk distinguish a poor solver fit from a geometric limit.

| Measurement | Metres |
| --- | ---: |
| Worst source ramp protrusion in the previous fit | 0.121400 |
| Lower bound under the exact 3% grade limit, from the outer polygon | 0.106638 |
| Worst ramp protrusion on the emitted grade-compliant mesh, face 29 | 0.108451 |
| Maximum I-5 receiver protrusion, source 193 | 0.000000 |
| Maximum SR-905 west surface above the emitted mesh, source 208 | 0.285971 |

The lower bound applies to this footprint, triangulation, fixed seams and
wing floors. It rules out a flush ramp tie by moving these elevations alone.
The emitted mesh peaks at 2.999999% grade. Its binary64 little-endian triangle
SHA-256 is `74555713c935b4a71e4df5d59606107e9504f8121a6bf65fcd9fa0226cfb35dd`.
SR-905 west still requires an intended level and underside clearance check.
The fixture stays inactive. Wheel contact, driving, staging, effective-room
revision and device acceptance remain open.

From the road branch with Node 24, NumPy 2.3.5 and SciPy 1.17.0:

```sh
git fetch origin e5538aceb9724de52be45b7444d93a65ec425bff
OPENBLAS_NUM_THREADS=1 node frontend/scripts/i5-sr905-return-ramp-tie.mjs
OPENBLAS_NUM_THREADS=1 node --test --test-concurrency=1 frontend/tests/road-integration/i5-sr905-return-{ramp-tie,elevation-fit,refit}.mjs
```

Four focused tests passed with zero skips. Changes cover the optional
elevation solver mode, the ramp-tie generator and regression, the shared
barycentric helper export and this checkpoint. Independent Validation can
repeat the signed ramp separation at the named digest. Road Integration's
next disposable comparison should vary the ramp tie-in footprint while
keeping the same source colliders, directed connection and grade bound.

### Quarter-lane return footprints · offline handoff

Road Integration compared two disposable bends for `binational_practice`
4291 → 3608 on draft #542, starting at `de0e5485683274493e727f929d54142d8ab2e562`.
Both translate the approach cross-sections by up to one quarter of their
width and taper back to the original alignment before the receiver wing.
The five fixed seam vertices, wing floors, source colliders and 3% face
grade limit are common to the three trials. All elevations are game metres.

| Footprint | Lower bound for ramp protrusion | Measured peak on emitted mesh | Face |
| --- | ---: | ---: | ---: |
| Previous fixed footprint | 0.106638 m | 0.108451 m | 29 |
| Toward inner edge | 0.096419 m | 0.098058 m | 1 |
| Toward outer edge | 0.112487 m | 0.114473 m | 20 |

Both alternatives retain upward winding on all 101 triangles, with zero
measurable overlap onto lane 3607 and zero measurable receiver protrusion
(source 193). SR-905 west (208) rises 0.285971 m above both meshes.
Its intended level and underside clearance remain open.

**Independent Validation fixture** `south-bay-i5-return-quarter-lane-inner-v1`.
Binary64 little-endian triangle SHA-256
`01dcf8e7f00885f219263c4bcfe6a41054760529b89d4d2d0b9b8f85fd9db821`.
Source collider 214 protrudes at X 1071.892165, Z 2071.778533 on face 1.
In addition, the outer edge from row 17 has only 11.798175 m of run to the
fixed exit. Descending from the source ramp at that row to the exit at 3%
requires at least 14.852355 m. Subdividing that same edge cannot recover
the missing 3.054181 m. This bound depends on retaining both endpoint heights.

World source is `e5538aceb9724de52be45b7444d93a65ec425bff`.
Main at `5d9b59811337bb9860c5e17e7fb6130971e031e9` has identical
collision and navigation blobs (`003a6a19`, `60481f2d`).
Reproduce with Node 24.24.0, NumPy 2.3.5 and SciPy 1.17.0:

```sh
git fetch origin e5538aceb9724de52be45b7444d93a65ec425bff
OPENBLAS_NUM_THREADS=1 node frontend/scripts/i5-sr905-return-ramp-tie.mjs --toward-inner
OPENBLAS_NUM_THREADS=1 node frontend/scripts/i5-sr905-return-ramp-tie.mjs --toward-outer
OPENBLAS_NUM_THREADS=1 node --test --test-concurrency=1 frontend/tests/road-integration/i5-sr905-return-{footprints,ramp-tie,elevation-fit,refit}.mjs
```

The changes cover the ramp-tie generator, the solver's two pinned input
meshes, the reusable lane-rectangle helper and the footprint regression.
Five focused offline tests passed. Both proposals stay inactive. No native,
effective-room, staging or physical-device result was collected.
Independent Validation can repeat the face-1 and edge-run measurements.
Road Integration's next geometry test is to locate a longer supported
return to lane 3608 and measure its remaining run from the source-ramp
edge before solving elevations; preserve the adjacent lane and endpoint
connectivity.

**Downstream landing check.** Starting from #542 commit `eae65f5b1dfbdf0c8f4866a09543c85ba9554911`,
the follow-up script and regression locate a 4 m continuation of the inner
trial in the direction of lane 3608. This rounds the row-17 shortfall up to
a whole game metre. All 14.6 m² of the proposed strip lie on lane 3608 and
firm collider 193. Its measured overlap with lane 3607 is zero. At the new
outer endpoint (X 1052.799362, Z 2064.443877), receiver Y is 4.503099 m.
Accounting for this downhill receiver, the row-17 descent has 0.013702 m
of vertical margin at 3%. This single edge constraint passes.

Reproduce `south-bay-i5-return-downstream-landing-v1` with the same
world revision and tool versions as the quarter-lane trials:

```sh
OPENBLAS_NUM_THREADS=1 node frontend/scripts/i5-sr905-return-downstream.mjs
OPENBLAS_NUM_THREADS=1 node --test frontend/tests/road-integration/i5-sr905-return-downstream.mjs
```

One additional offline test passed. Independent Validation can repeat the
receiver coverage and signed descent margin at this endpoint. Road
Integration can now test a full-width mesh with the receiver wing and its
terminal seam moved together. Until every face and source overlap passes,
the landing is an inactive footprint. Native replay remains gated.

**Full-width downstream return · Independent Validation handoff.**
Starting at #542 `2663b56611da8946a06a9a8db897c985624e3cd9`,
Road Integration moved the two terminal strip corners and the outside wing
seam 4 m downstream together. Two new strip triangles and two wing
triangles join the original mesh at shared vertices. The pinned 105-face
solver input retains the original entry pair and uses the three new exit
seam heights sampled from firm I-5 pavement. No installed map edit.

Named fixture: `south-bay-i5-return-downstream-mesh-v1` for
`binational_practice` 4291 → 3608, source
`e5538aceb9724de52be45b7444d93a65ec425bff`. Emitted triangle SHA-256
(binary64 little-endian, Node 24.24.0 / SciPy 1.17.0):
`d0d5580cb80f06f20a51098a37848076e790f322d4c5eca2609ef81ea8fe9cbe`.

| Offline measurement | Result |
| --- | ---: |
| Maximum ramp 214 protrusion (original footprint → downstream) | 0.108451 m → less than 0.00000001 m |
| Maximum receiver 193 protrusion | 0 m |
| Maximum grade over 105 upward-facing triangles | 2.999999% |
| Projected receiver-wing coverage on collider 193 | 19.594248 of 19.594248 m² |
| SR-905 west 208 above the proposed surface where they overlap | 0.007274–0.186568 m |

The ramp and receiver checks pass at the stated tolerance. These signed
top-surface distances establish neither underside clearance nor driven
contact. The candidate also rises as much as 0.052654 m above the source
ramp and 0.396399 m above the receiver within their overlap areas.

```sh
OPENBLAS_NUM_THREADS=1 node frontend/scripts/i5-sr905-return-downstream.mjs --mesh
OPENBLAS_NUM_THREADS=1 node --test --test-concurrency=1 frontend/tests/road-integration/i5-sr905-return-{downstream,footprints,ramp-tie,elevation-fit,refit}.mjs
```

Changes cover the downstream mesh emitter and regression, the shared ramp
solver entry point, topology-specific seam indices and this checkpoint.
Seven focused offline tests passed. Independent Validation can repeat the
signed separation on colliders 214, 193 and 208. Road Integration needs
the intended level and common-datum deck/underside or same-level pavement
contract for 208 before choosing a crossing treatment. The candidate is
inactive; effective-room, stock-BRZ, multiplayer and device gates remain open.

**SR-905 crossing lane handoff.** Parent `b843b00fafcdf9010aa2080eb5631b04a0316dbb`.
On world `e5538aceb9724de52be45b7444d93a65ec425bff`, the downstream mesh
covers 45.335105 m of GPS lane 4156 and 4.443921 m of lane 4157 in plan.
Both run from node 1258 to 1257 on collider 208 (`bi-sr905-west-0`).
Neither has a directed turn into 4291. Lanes 4154 and 4155 feed 4291 at
node 1258 in the opposite direction, and their centrelines have zero
covered length. A treatment that joins the entire overlap as a ramp mouth
would therefore also occupy two opposing lanes.

The `south-bay-i5-return-downstream-mesh-v1` receipt now intersects each of
the 12 directed centrelines with the 105 candidate faces, unions the resulting
intervals along each lane, and records its explicit ramp adjacency. Changed
the downstream emitter and its road-integration test. Reproduce from the
repository root with Node 24 and SciPy 1.17.0:

```sh
git fetch origin e5538aceb9724de52be45b7444d93a65ec425bff
OPENBLAS_NUM_THREADS=1 node frontend/scripts/i5-sr905-return-downstream.mjs --mesh
OPENBLAS_NUM_THREADS=1 node --test --test-concurrency=1 frontend/tests/road-integration/i5-sr905-return-{downstream,footprints,ramp-tie,elevation-fit,refit}.mjs
```

Independent Validation can repeat the two centreline lengths and turn
directions on these inputs. Road Integration's next design test is a
return alignment clear of both opposing lanes, or a grade-separated option
once deck and underside evidence is available. This fixture remains
inactive. Native clearance, wheel contact and the effective room are open.

All seven focused offline tests passed, with zero skips.

### Outside alignment at the return entrance

Road Integration parent `9479b2b2decc37b6282715e3434eac4d6ee29353`.
Fixture `south-bay-i5-return-approach-screen-v1` uses the pinned navigation
and colliders of `binational_practice` at `e5538aceb9724de52be45b7444d93a65ec425bff`.
At node 1258, incoming lanes 4154/4155 reverse heading by 179.219° into ramp
4291. The other two incoming lanes, 4160/4161, change heading by 12.529°.
Their endpoint gaps are 14.489 m and 15.323 m. The complete 50.544 m ramp
centreline lies inside the inferred lane 4156 rectangle.

The disposable plan study moves a 3.650 m strip toward the outside of lane 4157.
The width comes from neighbouring lane spacing. Moving 8.084289 m puts the
nearest corner on the outer edge. Intersection with rectangles 4156/4157
falls from 162.251441 m² to below 1e-8 m². This leaves zero design margin
at that corner. SR-905 west and the I-5 receiver cover 151.935068 m² and
24.135207 m² respectively in plan. These individual areas can overlap.

Changed the downstream emitter, its regression and this checkpoint. Reproduce
from the repository root using Node 24 and SciPy with the pinned commit available:

```sh
export OPENBLAS_NUM_THREADS=1
node frontend/scripts/i5-sr905-return-downstream.mjs --approach
node --test --test-concurrency=1 frontend/tests/road-integration/i5-sr905-return-{downstream,footprints,ramp-tie,elevation-fit,refit}.mjs
```

Independent Validation can clip the two emitted X/Z faces against both lane
rectangles. Road Integration next needs a supported feeder transition with
shoulder clearance and a fitted receiver. The integrator should keep this
plan fixture inactive. Effective room, native driving and device review remain open.

Eight focused offline tests passed, followed by three downstream tests with
the final two pavement-area assertions. Both runs had zero skips.
