# Freeway cross sections

Run from the repository root with Node 24 and the GIS environment used by
i5-north-grade.py. Keep survey caches outside the repository.

```sh
python3 scripts/gis/freeway-banks.py alignment.json /path/to/d24 > survey.json
node frontend/scripts/freeway-sections.mjs scripts/gis/data/i5-palm-coronado.json survey.json > sections.json
node --test frontend/tests/regional-freeway-sections.test.mjs
```

## Inputs

Use the existing street description parser for directional through lanes.
The Palm study records 4M north and 4M+1A south in Table 4-14. The latter
is an auxiliary lane associated with the exit. Keep acceleration wedges and
terminal turn lanes separate. The report does not set taper stations or the
3.05 m project shoulder target. Verify those against the alignment.

Export the alignment in the regional metre frame, before terrain grading.
Set segment equal to the study segment, frame to regional-metres, source to
the alignment revision, pins to a map of D24 filenames to SHA-256 digests
and rows to increasing station records. Use the same tile checks and
NAVD88 offset as i5-north-grade.py. For a pre-sampled survey supply ground
in local metres per side and omit the Python step.

Example row (illustrative only)

```json
{"s":100,"forward":{"through":4,"auxiliary":0},"backward":{"through":4,"auxiliary":1},
 "left":{"stripe":[-20,8,100],"normal":[-1,0],"run":16},
 "right":{"stripe":[17,8,100],"normal":[1,0],"run":16}}
```

Stripe is the outside white line [x,y,z]. Include auxiliary pavement before
measuring the shoulder. Normal is the outward unit [dx,dz]. Run is the
horizontal distance to undisturbed ground beyond the proposed bank. Use
dense stations at curves, ramp tapers and grade changes. Keep probes clear
of adjacent ramps, buildings and upper decks. One lateral sample per side
cannot recover a complex hillside.

Supply crossings as an array with id, from, to, freeway (over or under),
soffit (minimum underside elevation), lower (maximum pavement height) and
required (minimum clear height). Include the entire skew opening and walks.
The Logan passage from #644 is the over case, with independent lower street
geometry. Never reuse its compressed coordinates. Coronado Avenue and the
Palm flyover are under cases for I-5. Do not cut holes in the lower freeway.

## Output and release

The output contains shoulder and bank quads, opening limits, abutment
edges and planting candidates resolved by gardenSpecies. A bridge retains
pavement without earth beneath. The lower street, piers and deck are owned
by the crossing builder. Skip missing models. Before baking, check sight
lines, crown spacing, matching shoulder tapers, adjacent roads and collision.
This offline plan does not install surfaces, change route guides or mark
staging verified. Compare generated road and ground together, then drive
both directions including the auxiliary lane and inspect both bridge levels.
