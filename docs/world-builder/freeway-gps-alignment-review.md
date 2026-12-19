# South Bay freeway geographic alignment — inactive candidate

**Review scope, 2026-12-15.** Child of the Silver Strand geographic
realignment review (#655, `b8c4436be8cba9fac788a2b517023dbef8dc74a7`).
The owner's GPS-first direction supersedes equal spacing. No new map
origin, rotation, scale, live pavement, streets, houses, or deployments
are introduced here. The candidate uses the existing geographic frame
(origin −117.163°, 32.716°; horizontal factor 0.125).

## Reproducible acquisition and safeguards

Obtain the source privately from [SANDAG Roads_All](https://geo.sandag.org/server/rest/services/Hosted/Roads_All/FeatureServer/0).
Refer to the [regional data terms](https://opendata.sandag.org/stories/s/Data-Terms-of-Use/gt4z-srr7/)
before acquisition/use. Data processed from the SanGIS/SANDAG regional
warehouse; the private candidate is neither an original SanGIS product nor
a pavement survey. No raw source geometry or source-derived candidate is
redistributed in this repository.

Use the **same** service/0/query for every class so node IDs and levels
come from a consistent source. Extent −117.28,32.53,−116.91,32.80
(intersection envelope, `inSR=4326`, `outSR=4326`, `f=geojson`,
`resultRecordCount=2000`, `outFields=objectid,roadsegid,fnode,tnode,f_level,t_level,oneway,rd20name,segstat,segclass`).
If the server indicates transfer limitation, retrieve all pages and verify
record count rather than running a partial export. Local files/filters:

| Local input | `where` |
| --- | --- |
| Roads_Freeway.geojson | `segclass='1' AND (NAMES)` |
| Roads_Highway.geojson | `segclass='2' AND (NAMES)` |
| Roads_Freeway_Transition.geojson | `segclass='8'` |
| Roads_Freeway_Ramp.geojson | `segclass='9'` |

Replace `NAMES` with:
```sql
rd20name LIKE 'I-5 %' OR rd20name LIKE 'I-805 %'
OR rd20name LIKE 'SR-54 %' OR rd20name LIKE 'SR-905 %'
OR rd20name LIKE 'SR-75%' OR rd20name LIKE 'CORONADO BAY%'
```

The [official data dictionary](https://www.sandiegocounty.gov/content/dam/sdc/pds/advance/activetransportationplan/Appendix%20E_Metadata.pdf)
distinguishes class 8 freeway transition ramps and class 9 on/off ramps;
it defines endpoint pseudo-levels as relative separation, not elevation.
ONEWAY F travels from the FROM node toward TO, T the reverse, B both.
Only maintained (M) records participate in this candidate; this is a
review filter rather than an assertion about legal access. Duplicate
records with conflicting geometry/identity fail closed. Directed edges
join only by both actual provider node ID and pseudo-level, with endpoint
positions agreeing within 0.05 game m (0.4 real m). Crossing X/Z alone
never creates a join. The generator retains disconnected runs rather
than drawing fabricated connector lines. It separately searches actual
ramp edges for each from/to movement (350 game m search limit; no other
mainline/local-road traversal).

Run from the repository root, using Python 3.10+:

```sh
python -m unittest discover -s scripts/gis -p test_review_freeway_alignments.py
python scripts/gis/review-freeway-alignments.py /private/source \\
  --output /private/freeway-candidate.json
```

The JSON includes ordered directional X/Z polylines, actual source edge
identities and level transitions, input hashes, and inactive authored
section reference slices. The output directory must be outside the
repository; the output is not a world generator input or a redistributable
asset.

## Observed results

The class queries returned 859 freeway, 57 highway, 772 transition-ramp
and 1,305 on/off-ramp records (2,993 total). 26 non-maintained records
were withheld. No remaining provider-node endpoint conflict exceeded the
0.05 game m tolerance in this run.

| Direction | Connected candidate run lengths, game m (rounded) |
| --- | --- |
| I-5 north | 601, 4, 4,018 |
| I-5 south | 4,085, 550 |
| I-805 north | 598, 45, 1,368, 1,874 |
| I-805 south | 3,241, 678 |
| SR-54 east / west | 1,325 / 1,321 |
| SR-905 east | 542, 1,162 |
| SR-905 west | 1,728 |
| Coronado Bridge north / south | 402 / 401 |

Short/disconnected runs are explicitly separate; geometry clipping,
source class/name changes, direction and maintenance filtering can all
contribute to gaps. No unsupported connection is asserted. 32 of 48
enumerated direction-pair queries returned source ramp chains. Not all 48
are legally/physically expected: the enumeration deliberately includes
possible missing routes. Observed connectivity: I-5↔SR-54 four movements;
I-805↔SR-54 eight; I-5↔SR-905 six; I-805↔SR-905 eight; Bridge↔I-5 four;
I-5↔I-805 two. Remaining queries are unresolved, not proposed new ramps.

Of 47 existing directional South Bay section identities, 34 have a
single-run reference slice at both old endpoint longitudinal coordinates;
13 are held (I-805 south 11; north 1 and 8; SR-54 east 1–5 and west 4–8).
The largest measured longitudinal-slice endpoint displacement in the
34 candidates is 390.7 game m. All retained candidates carry the existing
ID, from/to, lanes, oneWay and physical width values, rather than treating
a 1:8 coordinate transform as a 1:8 lane-width transform. Bridge and
SR-905 paths are reference-only and are not mapped into the separate
binational road generator's IDs yet. Ramp paths are directed topology
references; an old-ID/branch station mapping remains required.

## Physical width, elevations and activation gate

Opposing road centreline spacing is much smaller than car-scale roadway
width after geographic projection. At 10 game m longitudinal intervals,
where each direction has one unambiguous cut, the diagnostic measured:

| Corridor | Valid cuts | Median source centre separation | Nominal sum of half-widths | Cuts narrower than nominal |
| --- | ---: | ---: | ---: | ---: |
| I-5 | 352 | 3.315 m | 17.9 m | 351 |
| I-805 | 343 | 3.812 m | 17.9 m | 343 |
| SR-54 | 101 | 5.016 m | 14.25 m | 80 |

These are axis cross-sections, not a perpendicular swept-envelope clearance
analysis. They establish a material conflict: rendering separate ribbons
directly on each projected source centre would overlap. Preserve the
aggregate GPS corridor and real alignment first, then solve the smallest
necessary outward carriageway offsets and lane-scale ramp curvature.
Do not restore equal corridor spacing or widen the entire world.

The current X/Z candidate **must not be activated**. Relative source
levels retain interchange topology but neither prove deck height nor
clearance. The next integration must reconcile real terrain elevations and
water/bridge datum with existing vertical factor 0.28, retain safe
local-road/driveable gradients and profile clearance constraints, and
map all entrances/exits, old stable identities and links to the same
physical pavement. Check every crossing for clearance/grade, lane-width
non-overlap, support, collision continuity, directed routing, and street
access; coordinate with shoreline and racing/street fits. Rebuild the
merged collision/navigation/terrain only after those tests and a geographic
review. The six regression tests here use synthetic geometry only and
prove source graph safeguards and section identity handling, not a
finished physical world.
