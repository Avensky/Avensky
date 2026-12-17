# Sweetwater regional tie-in: first directed port fit (held)

**Do not activate or merge.** Continue the physical-width reference plan,
not the rejected runtime curves. This pass uses the real
`adaptSouthBayRoads().roads` native build input, including the current
I-5, SR-54, E Street and rail/river geometry. It never modifies the
retained regional road source, plan frame, scale, saved IDs or assets.
The separate native review layout remains a fixture, not a world install.

## Northern I-5 adapters

Fit quintic Hermite centreline transitions with endpoint position,
tangent, curvature, deck elevation and grade. Carry the actual full-width
end cross-sections and independently interpolate shoulder widths; four
travel lanes remain 3.65 m each. Search cuts in only the named retained
road spans and keep the original cut index. This is not a warp of either
the whole region or the designed core.

Independent best fits of the north mouths overlap each other by
**1,321.50 m²** (at effectively the same height). The coordinated search
uses common endpoint derivative magnitudes in reverse traffic order.
It checks the full paved triangles, not just centreline spacing.

| Candidate | Native retained cut | Transition length | Min plan radius | Max sampled grade |
| --- | --- | ---: | ---: | ---: |
| I-5 SB from north | i5-south-1 row 53 | 340.04 m | 95.46 m | 1.23% |
| I-5 NB to north | i5-north-5 row 14 | 328.37 m | 103.37 m | 1.25% |

725 coordinated parameter trials. Zero full-width overlap between the
selected pair. Zero insufficient vertical-gap overlap with retained
South Bay source roadway ribbons or the fitted local plan in this
screen. The three native aux/merge/taper runs specifically superseded by
the northern replacement (`i5-south-approach`, `i5-north-5-merge`,
`i5-north-5-taper`) are excluded from the *retained* comparison, not
deleted from the world. Both transitions remain on dry land (sampled
minimum distance to the existing river axis greater than 362 m).
These are feasible **four-lane core** paths only; the northern six-lane
groups still need auxiliary lane taper, navigation, fill, paint, guardrail
and collider generation. Exact road cuts are tentative pending the full
regional object / Coronado approach clearance screen.

## External-fit evidence and held gates

The same solver attempted seven explicit directional outer ports. Five
cannot be joined within the selected native road segment, with 85 m
minimum modeled plan radius and 8% max grade. The best rejected
southern SB/NB radii are 47.23 / 43.37 m; SR-54 EB/WB are 46.65 /
38.94 m, and the latter crosses the existing river reserve. The E Street
north-approach port faces away from the current reference feeder start.
Do not move the adjacent H Street, I-805 or E Street signal to force
these fits.

The local central I-5 lanes and three ramp termini share 6-lane boundary
cross-sections; the south-side NB feeder has a 5-lane group with the
extra lane opening 40 m inside the core. All modeled travel-edge gaps at
these boundaries are zero. Their actual joining/gore geometry must be
generated without removing a through lane or contracting lane widths.

The locally straight river differs from the existing curved channel by
up to **197.74 m** in the sampled inland context. The nominal local
rail alignment differs from the existing Blue Line reservation by up to
**76.57 m**. This is a regional boundary/corridor fit problem, not a
minor shoulder seam. Retain the reference core while fitting its
outer shoulders/centerline tails and smoothly reconnecting the channel,
rail and two bank trails to the retained regional systems. Four
existing directed E Street exit / continuation road IDs do not yet
have counterparts in the reference plan (`ramp-i5-e-street`,
`ramp-sr54-e-street`, `ramp-e-street-signal`, `e-street-to-i5-north`).
Preserve their legal graph and levels in the next iteration.

## Reproduction and evidence

Source baseline for the port metrics: `ef08c41279603a310598f98f5075961e1d269277`.

- `node scripts/audit-sweetwater-regional-ports.mjs` produces the
  source fit receipt (no exported geometry or private inputs).
- `node --test --test-concurrency=1 frontend/tests/binational-sweetwater-regional-ports.test.mjs frontend/tests/sweetwater-reference-plan.test.mjs frontend/tests/sweetwater-mound-footprints.test.mjs`:
  **12/12 passing** (4 new tests, 8 preceding).
- Local broader preflight with ground, paired earthwork and south-bank
  bike tests on the existing checked-in colliders was attempted;
  those worker processes were killed by the constrained executor
  (direct replay exit 137). This is not verification of final ground
  or bike integration. Rerun on an adequate native runner.
- Source tests are not authoritative Rust driving, gameplay screenshots,
  regional layout export or approval. Staging remains held until all
  regional ports and protected objects, complete directed E Street braid,
  rail/trail water clearance, synchronized generated collider/navigation
  artifacts, native route replay and actual overhead/oblique game
  comparison are checked on the same revision.
