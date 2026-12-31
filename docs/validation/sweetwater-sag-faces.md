# Sweetwater northbound I-5 to eastbound SR-54

Independent Validation sampled the two triangles of each authored road strip along straight horizontal chords. The station of a diagonal crossing comes from intersecting the track and mesh diagonal in plan. Elevation at that crossing comes from the diagonal's vertices. Grade is percent rise over horizontal run. The change rate divides the absolute change in grade by the distance between adjacent face-interval midpoints.

| Saved binational_practice source | Piece and zero-based row | Incoming face | Outgoing face | Step |
| --- | --- | ---: | ---: | ---: |
| Main 7cc96f12 | south-bay-ramp-i5-sr54-1-0-154, row 5 | −0.0083% | 7.8940% | 7.9022 pp |
| #638 9559a36d | south-bay-ramp-i5-sr54-1-0-56, row 22 | −0.0110% | 7.8967% | 7.9077 pp |

The separate held #661 generated feeder has 39 rows. At 25%, 50% and 75% of ribbon width, the largest grade steps are 0.9122, 0.9122 and 0.9121 pp at row 7. Peak change rates are respectively 0.7781 (row 8), 0.7226 (row 8) and 0.7956 pp/m (row 9). All exceed the road owner's provisional 0.3 pp/m screen. These fractional-width tracks sample the ramp interior. They do not represent specific wheels or the outer shoulders.

From the validation branch root:

~~~sh
git fetch origin 7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd 9559a36d79563e4d7dfd33b12ee5a98a2fd0ecac
node --test scripts/validation/sweetwater-sag-faces.test.mjs
~~~

Four offline tests passed on Node 24.24.0, including a twisted strip whose row midpoints conceal a grade reversal. To reproduce the pinned fixture, run the following from an isolated checkout of 605d3356ede398a9a222bc2f0c9a7ee4aa0559d2 and compare stdout with scripts/validation/fixtures/sweetwater-held-nb-eb-feeder.json on the validation branch:

~~~sh
node --input-type=module -e 'import {buildSweetwaterOwnership} from "./frontend/src/worldBuilder/generation/sweetwaterOwnership.mjs"; console.log(JSON.stringify(buildSweetwaterOwnership().roads.find(r => r.id === "swr-i5-north-east-feeder").object));'
~~~

Road Integration owns the feeder mesh. The next independent test is the same quarter-width sweep on its next generated revision. This source check gives no ground-supported percentage against the 80% interstate goal. Terrain/structure and LOD continuity, cross-piece clearance, same-revision overhead/driver/below views with shoreline and terrain, effective room identity and native replay remain open. The independent Coronado replay still requires its matched inputs.
