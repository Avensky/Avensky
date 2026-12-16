# Silver Strand — at-grade road/bikeway transport gate, Dec 15, 2026 PT

Inactive #660 follow-up to `791ef1b2dfe7a24cb085f0e02082f84f6fd674c4`,
parent #655 `cbdf2686b0f577cbcf2bdeb2a9485da5724798b8` and shared
draft #638 `8936913b77ce71f693213561c2d261402719a2d1`. All heads
#656–#659 unchanged. #542 and #631 are working on protected I-5/SR905
return/native contact evidence; #547 is on street socket/editor
transactions; #626 on streaming collision release identity. No tests
duplicated in those lanes. This review specifically asks whether any
of the prior SR75 dry-ground intervals can accept even an isolated
at-grade ribbon under the existing geographic and road contracts.

Origin and horizontal factor 0.125 unchanged, natural vertical target
0.125. No vehicle or physical structure scaling. The prior
[terrain and datum](geographic-coastal-terrain-seams.md),
[width](geographic-strand-width-envelope.md),
[coast and structure](geographic-strand-source-evidence.md),
[pedestrian passage](geographic-strand-pedestrian-undercrossings.md)
and [vehicle UC](geographic-strand-vehicle-undercrossing.md)
holds remain bound. No assigning heights from source Z or levels;
NAVD88 and local NOAA VDatum observations remain separate from
physical road or tunnel clearance, with the documented tidal
uncertainties. No change to the existing five stable road IDs,
148 directed lane records, related access, bikeway or parking.

## Fresh private source scope and rights

Reviewed [SANDAG data terms](https://opendata.sandag.org/stories/s/Data-Terms-of-Use/gt4z-srr7/)
and [SanGIS end-user notice](https://gis.sangis.org/Documents/documents/SanGIS%20Legal%20Notice.pdf)
before both new extracts. The regional road source includes
private, dedicated, undedicated and potentially unbuilt records;
the data are not an engineering survey or verified property/
access rights. Do not represent processed graphics as original
provider data or assume their positional accuracy at this scale.

The actual [Roads_All](https://geo.sandag.org/server/rest/services/Hosted/Roads_All/FeatureServer/0)
and separate [Bikeways](https://geo.sandag.org/server/rest/services/Hosted/Bikeways/FeatureServer/0)
service query used the unchanged route bounding aperture plus
20 game-m padding, with provider count, unique ID set, full feature
geometry and post-fetch ID-set equality checks. Separate source
layer identities: do not join bicycle IDs to road IDs. Metadata
explicitly distinguishes class 1 multi-use paths (physically
separate from motor traffic), class 2 bicycle lanes, class 3
bicycle routes, class 4 separated bikeways and class 5 bicycle
boulevards. The [SANDAG Regional Bike Map](https://www.sandag.org/BikeMap)
provides the regional context. Neither a mapped path nor the
separation class establishes its actual width or elevation, access
permission for motors, present-day as-built geometry or race
eligibility. Private use only; neither raw GIS nor derived layout,
coordinates, feature IDs or overlay is committed.

750 Roads_All features / 14,415 original edges; 99 bikeway features
(39 class 1, 33 class 2, 27 class 3). Provider response is not limited
to an intentionally selected highway class or street-density pilot.
Exact receipts:

| Source file | SHA-256 |
| --- | --- |
| Roads_All layer | `fdea74364c1fcd84a1b57fc34b0e6f96ce66b4835fc9b794f61915c20bfe86a3` |
| Roads_All response | `fefe1a33ed9cefe298fe9c6b63cfe5ee1c1b3ed3fd1bd72a1e8c1587a96e4d89` |
| Roads_All query | `d4aae767c0d37a29a1cf501035c6fff1b9b848e0ba1bffe0feb309fa6532b046` |
| Bikeways layer | `38729134ad6ac03d82902710b4ee0401eb6aaf900548465be7bb28cd22ccf0ab` |
| Bikeways response | `ab9b843883f7283915a9566bf2328b362944af1d5835abe763c612085e37951e` |
| Bikeways query | `f29b99f44f39f3207ecba1fd6362a22447407416df9eec73b12098d761c3a0d9` |

## Source identity and actual existing cross-section

Use all 3,502 original-edge pieces split only at the previous
2 game-m station boundaries. Match **both ends** of a piece to the
same complete class-2 source edge at the prior 0.1 game-m snap
tolerance, not a single nearest vertex, chord or distance-only
crossing. 0 unmatched pieces, 5 pieces ambiguous across distinct
provider features; 2,742 source edges uniquely mapped at least
once. A source feature transition requires endpoints at the same
provider node and relative level within the prior snap tolerance. One-way, ambiguous,
non-level-1 or non-maintained/non-dedicated sources remain held
for the current two-way contract. Level 1 and maintained/dedicated
status are not engineering proof of grade or permission.
Non-matched edges (including other highway carriageways, local,
private, and military road classes) within the same 12 game-m
capsule + 2.500539 game-m prior margin are held. These are
competing-footprint diagnostics, not blanket recommendations to
delete those roads. Matching source edges in the reference chain
are excluded from this neighbor tally; links still need a full
stable-ID, turn, access and physical design review.

At the exact pinned `regionalExpansion.ts` and
`binationalRoads.ts` contracts, the current two-way 12 game-m
firm ribbon is made using `crossSections` miter normals, not a
center-only line. The road generator source SHA is
`e0a14edb1628128d781a417490aa91bd82febd26e13a367b05fb07c379333d9a`;
crossSections source SHA is
`27fc6e9d05fddf7139f8deb95ab177f14771a90528b7d3bb0e2ef233f49664e7`.
Evaluate original vertices with that exact normal formula
(no simplification, offset or smoothing), construct the two
plan triangles per grid cell in the existing grid winding,
and evaluate the report-bin pieces by interpolating the
outer boundaries. The original 5,460 plan triangles include
8 non-upward or collapsed triangles, in 8 reporting bins;
4 such bins previously had no ground/CUSP hold. Their diagnoses
are plan-only, not a Rapier/native face-winding replay. The
maximum miter radial half-extent is 6.014452 game m. A naive
trip through raw source vertices is therefore not a physical
road mesh, even without other constraints.

Use exact closed-segment versus triangle tests to compare
every bikeway path to the actual mitered plan footprint,
including contained segments and boundary contact. Separate
the 6 game-m capsule, 6 + prior margin capsule, and mitered
plan intersection (the shapes differ around bends and endcaps).
A class 1/4 line inside a physical vehicle ribbon represents
an unresolved independent transport corridor, not a reason
to route bicycles into the freeway or create an artificial
street-racing shortcut. No bikeway clearance width is assumed.

## Measured evidence — no at-grade admission

The previous ground + independent CUSP screen leaves 261 of
773 bins (521.364 game m) potentially clear on land, **not**
ready roads. Probe them with the independent source identity,
neighbor, miter, bicycle and structure-locator checks above.

| Private source-ground scope | 2 game-m bins |
| --- | ---: |
| Whole SR75 reference | 773 |
| Earlier ground/CUSP potentially clear | 261 |
| Earlier clear, also road-neighbor and plan-winding screen clear | 48 (96 game m) |
| Earlier clear, 12 m raw capsule contacts bike line | 260 |
| Earlier clear, exact mitered 12 m plan contacts bike line | 258 |
| Earlier clear, exact mitered plan contacts separated class 1/4 | 233 |
| Earlier clear, prior SR75 structure locator proximity (20 game-m diagnostic) | 18 |
| Earlier clear AND road-neighbor clear, exact miter overlaps class 1 | **48 / 48** |
| All gates in this screen potentially clear | **0** |

Reason categories overlap; the single earlier-clear bin without
a padded bike contact still has competing motor-road centerlines.
The whole-route miter intersects bikeway source in 727 bins,
702 with class 1. Of the previously clear bins, neighbor
reason counts include 111 other class-2 highway, 108 local
street, 105 named private, 76 military, 24 other private road,
22 arterial/collector, and 13 alley. 28 prior clear bins map
to single-direction highway source. These are reasons to
preserve/resolve, not deletion candidates or routing authority.

One prior 52 game-m land/CUSP-clear run has no competing road
centerline in the padded footprint; one 2 m bin in it fails
the miter-winding screen, leaving 50 game m over two fragments.
The longest completely clear road-neighbor fragment across
the entire prior ground-clear scope is 38 game m. Every
bin in that 52 m run intersects a separated class-1 path,
with per-bin minimum centerline distance ranging from 0.504
to 2.785 game m. The private two-panel overlay was inspected:
the actual independently sourced bikeway line is inside the
12 m plan ribbon in the detailed fragment. The goal of preserving
genuine transport/access makes this a real unresolved scale-fit
conflict, not permission to remove the trail, shrink the road,
move the source route, fill shore, or activate a truncated
ribbon. The road and bikeway geometries have their stated
source-accuracy limits; verify actual as-built cross sections
and local positional accuracy before any fit.

The joint coastline/DEM/shore/seam results are unchanged.
The new screening rigorously holds all road geometry;
therefore **no native road mesh, collision, navigation,
source-to-stable-ID migration or physical driving test was
attempted**. A plan projection of the pinned cross-section is
not a playable geometry claim.

## Reproduction and follow-up

Reacquire both sources privately only after reviewing the
source terms. Different source hash is a new review.
For an exact baseline crossSections file, use
`git show 8936913b77ce71f693213561c2d261402719a2d1:frontend/src/worldBuilder/roads/binationalRoads.ts`
from the pinned repository. No shared branch checkout or merge
is needed.

```sh
python scripts/gis/fetch-strand-transport-neighbors.py --terms-reviewed \
  --frame frontend/src/worldBuilder/generation/binationalFrame.json \
  --strand PRIVATE/m1/strand.json --output PRIVATE/new-transport-sources
python -m unittest discover -s scripts/gis -v
python scripts/gis/review-strand-transport-neighbors.py \
  --frame frontend/src/worldBuilder/generation/binationalFrame.json \
  --strand PRIVATE/m1/strand.json \
  --m2-summary PRIVATE/m2/summary.json \
  --m3-summary PRIVATE/m3/validation/summary.json \
  --m3-detail PRIVATE/m3/validation/private-comparison.json \
  --m5-summary PRIVATE/m5/validation/summary.json \
  --cross-sections PRIVATE/binationalRoads.ts \
  --elevation-tool PINNED_658/scripts/gis/review-south-bay-elevation.py \
  --sources PRIVATE/new-transport-sources --output PRIVATE/new-transport-review
```

54 local GIS tests passed (7 new); exact query envelopes,
source hashes and private overlay verified. Summary SHA-256
`87bf3226d2656bf8f710799facc5f41707dc400728deccdba6e9b6dd916e071b`.
No native/device, staging, actual geometry fit or gameplay claim.

Next independent gate: obtain actual source road/bikeway
cross-section or suitable authorized classed/imagery evidence
of separate right-of-way and physical width/grade, resolve
the eight invalid plan triangles without moving GPS geometry
arbitrarily, and verify source parking/access (not density
deletion). Hold the whole presently tested SR75 candidate.
The independent geographic lane can next examine the
Point Loma/Coronado coastline intersection with land-only
terrain or Sweetwater/adjacent freeway source direction and
footprint farther from the active I-5/SR905 return fixture;
no duplicated author work, ramp reconstruction, guessed
deck or shared draft/main merge, deployment, live data or
save changes.
