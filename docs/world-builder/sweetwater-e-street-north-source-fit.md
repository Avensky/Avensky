# Held E Street northbound continuation — raw source fit

Continuation of draft PR #661 at `2bc9cd01c693785e1246ab055f58f0bc2594db77`.
**No activation, merge or deployment.** This is a new exact source fit,
not a packed candidate, placed roadway, native replay or reference render.

## Reconcile the actual E Street socket

The existing E Street premerge connector ends at native
`e-street-to-i5-north` row 40 (local X/Y/Z
33.818 / 18.305 / 172.715). Its old retained continuation ends
against the original curved/higher I-5 datum, not the straight
reference core. A direct fit of its retained tail is inadequate:
a local search of 152 radius/grade-admissible trials over native
cuts 40–100 and core merge rows 540–630 found no clear full
ribbon. The best trial (cut 92 to row 630) conflicted with the
lower flyover over 94.860 m², minimum deck gap 2.297 m.

Keep the actual premerge socket and original four straight NB lane
centres. Instead plan a three-stage elevated feeder that passes
above the lower flyover, below the high flyover, and joins the
fifth NB lane on the dry north bank.

| Exact fit location | Local X / Y / Z (game m) |
|---|---|
| Native row 40 | 33.818 / 18.305 / 172.715 |
| Crest intermediate | 30 / 19.6 / 75 |
| Descending intermediate | 37 / 12.2 / -45 |
| Fifth lane socket at reference core row 680 | 21.125 / 5.1 / -160 |

All three fits preserve their endpoint grades, headings and curvature;
the original one-lane 6.4 m paved width at the native cut is retained.
Do not compress the 3.65 m travel lane. Close the shared inner shoulder
only before the merge. The receiving core is unchanged in position,
elevation and lane centers, and its two internal river bridge boundaries
remain rows 446 and 578. The auxiliary is full at the merge then
recovers through a 60 m taper over rows 695–755. Preserve the actual
neighboring SR-54 W inner return, rather than widening the straight main
all the way to its northern compound socket.

| New source piece | Length | Minimum plan radius | Maximum grade |
|---|---:|---:|---:|
| Southern crest | 97.958 m | 59.108 m | 6.114% |
| Above lower deck | 120.591 m | 77.686 m | 7.500% |
| Below high deck to merge | 116.533 m | 54.878 m | 7.567% |

All five raw shared-edge/center seam residuals are below one nanometre.
Using exact projected reference paved triangles and signed clearance,
the lower crossing over 90.443 m² has minimum feeder-above-lower
separation 6.446 m. The high crossing over 92.287 m² has maximum
feeder-minus-high height -6.924 m. No insufficient clearance area
was found in this raw reference screen, including the widened NB
recovery against the neighboring inner curve. This is explicitly
a deck-surface check; not a soffit, barrier or pillar check. The
entire elevated feeder reserves open structure and forbids fill
until actual corridor and support ownership can be confirmed.

## Evidence and limitations

The execution host disconnected during exploration. The exact
native port was recovered from the previous CI audit `nbPort`
at the same revision, and the repository's pure reference-plan,
port-fit and triangle-intersection routines were executed in
the available JavaScript tool environment with that exact port.
The final source function was run with those same routines:
three fits, five seams and both signed crossings measured as above.
No synthetic port, external map, guessed coordinate or production
object was used to establish this raw receipt. The new Node test
suite and audit use `adaptSouthBayRoads` to recompute the actual
port directly and are added to held source CI:

- `node scripts/audit-sweetwater-e-street-north-source.mjs`
- `node --test frontend/tests/binational-sweetwater-e-street-north-source.test.mjs`

The disconnected local host prevented running those Node commands
on this revision. Do not count the three newly authored tests as
passing until CI or restored local execution demonstrates it.

Previous exact-head [placement run 50052702139](https://github.com/Avensky/Avensky/actions/runs/50052702139):
job 154302958359 passed 81/81 held source and 7/7 installed
signage regressions, then failed the installed layout shape cap
(31,997 > 30,720). Server job 154302957952 passed installed South
Bay/BRZ native drive, then failed the connected coastal climb
wheel-contact replay. The other four workflows passed. These are
not acceptance evidence for the held geometry.

## Next concrete integration

Pack this raw source with the same pavement fitter. Check the complete
ribbon against all retained native and fitted candidate roads, both
trails, river, rail, and each shared edge; adjust the source if any
conflict remains. Compose the E Street row-40 guide, five-to-four
recovery, straight NB core, western inner return and actual northern
native port graph. This merge is not a public freeway exit and must
not receive yellow EXIT ONLY signage; preserve existing genuine fork
decisions and use the existing public guide generator. There is no
new public GPS reveal or installed sign. Test every directed movement
including the remaining I-805 NB to SR-54 W port, all signal turns,
structures/terrain, native colliders, global export budget and actual
overhead/oblique reference comparisons. No runtime match is claimed.
