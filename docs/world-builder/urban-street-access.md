# U1 street access and parking

## WBE-M1 canvas mode adapter

December 14, 2026. Draft #547 remained open and draft at parent
`1cad3fbeb4bd4b731d0ec345d73687a864ef123f`. The editor now presents the
five agreed modes—Land, Connect, Build, Furnish and Review—around the existing
handlers while the breadcrumb keeps World as the persistent project and area
context. Existing street kits and Auto Road remain in Connect. Review adds a
read-only Inspect Items path that searches the current public piece metadata;
its preview omits placement, so inspecting an item cannot create an object or
enter undo history. Build and Furnish only regroup existing catalog actions.
Saved world, group, placement and connection IDs are unchanged.

Changed files:

- `frontend/src/worldBuilder/panels/LayeredWorldEditor.tsx`
- `frontend/src/worldBuilder/panels/PiecePreview.tsx`
- `frontend/tests/world-editor-mobile.test.mjs`
- `docs/world-builder/urban-street-access.md`

Reproduce the source/offline acceptance from `frontend`:

```sh
node --test --test-concurrency=1 tests/world-editor-mobile.test.mjs
node --test --test-concurrency=1 tests/street-driveway-details.test.mjs tests/street-access-connections.test.mjs tests/geo-street-access.test.mjs tests/geo-roundabouts.test.mjs
npx eslint src/worldBuilder/panels/LayeredWorldEditor.tsx src/worldBuilder/panels/PiecePreview.tsx tests/world-editor-mobile.test.mjs
npx tsc -p tsconfig.app.json --noEmit
```

All 12 mobile editor subtests and 80 driveway, access and roundabout checks
passed, with focused ESLint, app TypeScript and diff checks. The editor test
proves the exact five-mode order, persistent World context, existing Connect
street entry, read-only Review inspection, unchanged selection/document and
zero new undo entries. This is source/offline evidence only. Browser WebGL,
controller, touch, physical-device, native driving, multiplayer and staging
acceptance remain open. The next owner is the canvas editor integrator: apply
this adapter to the released immersive-view contract when its merge/deploy
hold is cleared, then repeat the same saved-draft and physical-input checks.

### Bounded Inspect Items paging

The follow-up on draft #547 keeps Review metadata discovery lightweight by
admitting at most 24 static cards at once. Previous/Next replaces that bounded
result set and moves keyboard/controller focus into the first new card instead
of leaving focus on a button that becomes disabled at the final page. Paging
does not select or place an object, mutate the open draft or add undo history.
Search still remounts the pager on its first matching page. This is a source
and JSDOM interaction check; rendered canvas, controller hardware, touch and
physical-device acceptance remain open.

In a draft, open **Kits → Street access and parking**. Choose the two-lane local street or a four- or six-lane arterial. Place the center at pavement height on level ground. With the magnet enabled, align either end to a matching street or the exposed end of a roundabout approach. Preview before applying. Rotate 180° to move the lot to the other side.

Each group adds 15 editable objects over a 36 m run. Reserve 4.4 m beyond the road edge for the walk and bike track on one side, and 26.8 m on the lot side. The 6.4 m entrance crosses a lowered sidewalk and a level bike track, leads between two rows of four visitor bays and opens onto the rear service alley. Divided streets keep their raised median. Enter from the adjacent carriageway.

The road uses the existing lane graph and socket rules. The outboard tracks, parking aisle and alley are physical surfaces. Automatic bicycle routing, turns into lots and reservation of parking spaces are outside this placement tool.

After snapping, preview checks the entrance, visitor bays, alley and the full length of both sidewalks and bike tracks. A conflict names the affected area and existing object. Move or rotate the kit and preview again. Adjacent alleys may share an edge. The check uses solid parts, conservative bounds for catalog objects, and a 3 m design envelope above the pavement. Flush garage aprons and marked traffic ribbons count as occupied. Firm grids use only the portion of each collision triangle inside the access area. Flat supporting ground can remain. Unpaved terrain, non-solid markings, later manual edits and copied groups are outside this check.

## District selectors after opening another draft

On `f81e7ed1c79895d850a7de96cf0f549b8139d579`, opening a second named
project in the mounted panel left its From and To controls pointing at
the first project's district IDs. Preview rejected the two visible
districts. The controls now retain a choice while it exists and select
distinct available districts when it disappears. The project test opens
the second draft from storage and verifies both endpoint IDs and the
preview's source document. It leaves the second project unmodified.

The 13 existing project tests passed in the combined run. The runner
exited before finishing the new test, which passed in its own process.
Next check the one-district case and keyboard focus as districts are
added or removed in an open panel.

## U2 district-link project switching

On parent `47940c3d23f5ccbdd5ebbe310d43748927067324`, confirming a
review while a second named project opened on the same map added
`link-1` to the old layout's history. The district-link panel now checks
the selected project, selection revision, layout and active preview
before applying. Switching away and immediately back also expires the
review. A fresh review adds one undoable connection.

Reproduce from `frontend` with
`node --test --test-name-pattern="district link review" tests/world-projects.test.mjs`.
The JSDOM test failed on the parent and passed after the change. All
135 focused street, roundabout and parcel tests, frontend type checking
and changed-file ESLint passed locally. The panel on the parent matched
the stacked base at `8182e590a92dd20ba32c8e19c945654402b6d1e0`.
Device focus and browser rendering remain open. Next check the district
selectors when opening a layout with different district IDs while the
panel stays mounted.

## Saved mesh clearance at a street entrance

Draft #547 parent `efb0f3db38ca9bf235b64f8d4b99e2d97684937d`, with #520 at
`68911d327c89dfa2a5e8d4be3c47a2a6767d2796`. The drafts changed separate paths
relative to `617515ee`. On the parent, sliding a synthetic canopy's 3.04 m
underside from the lowered driveway over a 0.15 m sidewalk still passed
preview. The resulting 2.89 m gap fell short of the kit's 3 m requirement.

Preview now measures the gap across the overlapping collision triangles
of the saved mesh and the proposed walk. The fixture passes above the
driveway, fails over the raised frontage and passes after a 0.12 m lift.
It also distinguishes touching the socket from entering it by 0.02 m
at five orientations. A second fixture covers a curved Y-roundabout walk.

From `frontend`, reproduce with
`node --test --test-name-pattern="saved overhead mesh|curved walks" tests/geo-street-access.test.mjs`.
The 15-file geometry suite passed all 135 tests on Node 24.24.0. Both
street-access project tests passed in JSDOM. Changed-file ESLint and
frontend type checking passed. Rendered and physical-device checks remain open.

Next, exercise the U2 district-link preview while switching between named
projects on the same map. Verify that only a fresh review can enter history.

## Measuring overhead clearance from the sidewalk

Parent `5b247ca0d1dd5692b9c5bbdd9b2e1f342bba51ec`. A synthetic
overhang with its underside 3.08 m above pavement passed preview over
a 0.15 m raised sidewalk, leaving 2.93 m of the 3 m design clearance.
After final kit alignment the preview clips the actual walking triangles
to each near-ceiling box, including the box's local slope. Flat driveways,
curb bevels and tangent returns keep their own surface elevations.
This change affects placement review only. Saved meshes and colliders
are unchanged.

The 15-file suite described below passed all 134 tests on Node 24.24.0.
The `headroom follows` regression checks a 37° street, both sides of
the curb bevel, a lowered entrance, and opposing overhead slopes.
The curved-walk test covers a rotated Y roundabout. Both project
rejection/reopen tests passed in JSDOM. Frontend type checking and
changed-file lint passed. No browser, controller or physical-phone run.

Next, check an overhead authored terrain mesh spanning two frontages.
The raised-walk refinement covers box bounds. Existing terrain-against-
zone checks still use the reference pavement height.

## Placing a street beside a saved storefront

Parent `cd73cf12210efa6ce501e2f32b4719ba59a67f2d`, #520 base
`4fc82266`. On the parent, placing a street accepted a bike track
through low shop trim on a reopened layout. The street and roundabout
preview now include projecting facade parts on parcel shops and city
buildings. These parts keep their existing non-solid physics flags.
Unrelated paint and pass-through props retain the existing rules.

From `frontend`, reproduce with
`node --test --test-name-pattern="saved shop" tests/geo-street-access.test.mjs`.
At 0°, 37° and 180° the review rejected the overlapping trim, allowed
clearance under the canopy, and rejected the same canopy after lowering
the shop by 40 cm. Moving the shop clear allowed placement. Each review
left the saved source layout unchanged.

The 15-file geometry suite passed all 133 tests. Both street-access
JSDOM project tests passed, including undo, reopen and stale preview
rejection. Type checking and changed-file ESLint passed. These are
offline editor checks. Next, check the usable passage between two
saved frontages on an angled approach, including the elevation of the
raised walk. Rendered and physical-device checks remain open.

## U2 storefront clearance on narrow infill sites

Parent `c5fb496088b7d7db62807f79733140e42d3f7eaf`. Draft #547 and
its #520 base at `4fc82266` share `617515ee`. Their changed paths did
not overlap. No branch integration or installed layout edits.

The structural lot cleared a synthetic landing by 8 cm on the parent,
but a low door trim entered the pedestrian space. Newly generated
parcels now test individual projecting parts against the existing
street setback, junction landing and other lots. Paint is unchanged.
The existing 3 m draft access height and the imported walk's 12 cm
rise determine which projections matter. Floor height is sampled at
the four corners of each projecting part. If a candidate fails, the
generator tries its smaller lot sizes. Saved projects are not rewritten.

Run the U1 suite below plus `tests/{geo-district,waterfront-district}.test.mjs`
with Node 24 and `--test-concurrency=1`. All 132 tests passed with zero
skips. The infill cases exercised straight and rotated placements after
document parsing, an overhead cornice and a retail canopy along an internal
spur. Frontend type checking and changed-file ESLint passed. No rendered
client, controller or phone checks. Next, test the reverse placement:
previewing a new street beside the projecting trim of a saved shop.

## U2 parcel boundaries at diagonal dead ends

December 10, 2026. Draft #547 started at `ffb9b3cfe0ae5b7e60c83efaa877128d68aa934c`.
The live #520 base was `4753632497f872f4a61b3d4483bb52ecdcd14900`.
The two branches share `617515e` and changed separate files. Tests ran
on the draft alone. The original 13-file suite passed 107 checks.

In two synthetic 45° GeoJSON blocks the 8 m street setback let a
building, tree and lamp overlap the corner of a 12.36 m square landing.
Both reload regressions failed on the parent. District generation now
passes the actual junction rectangles to the shared footprint test
before placing lots or fixtures. The street network and lane count match
Streets only. A clear lamp 9.4 m from the landing center stays in place.
Existing saved documents are unchanged.

From `frontend`, run the U1 command below with `--test-concurrency=1`
and append `tests/{geo-district,geo-streets,waterfront-district}.test.mjs`.
Node 24.24.0 passed all 130 tests without skips. Frontend type checking
and ESLint on geoBlocks.ts, geoDistrict.ts and geo-district.test.mjs
passed. No browser, touch, controller or physical-device checks.

Next review setbacks on narrow infill lots where the facade or canopy
extends past the solid core. Keep the walking path open and distinguish
overhead decoration from ground-level obstruction.

## Curved roundabout walk clearance

Verified draft #547 from `12dcb76` against its live #520 base at `94c948e`. The branches still share ancestor `617515e`, their changed paths do not overlap, and no branch integration was performed.

Roundabout preview now derives exact plan-view quads from each curved outer sidewalk grid and checks them after final socket alignment. This catches a fence or unrelated bike track on a tangent return without reserving the open wedge inside the bend. A saved straight sidewalk remains a continuous compatible walking surface. An existing bike track may meet only the first or last lowered quad at a street socket. Rejection does not modify the saved layout.

The street-access file passed 35 offline tests, including both lot orientations on every exposed approach and reverse roundabout placement at either end of a saved street. The 13-file U1 contract suite passed 107 tests with `--test-concurrency=1`. Frontend type checking and changed-file ESLint also passed. These are geometry, document and Rapier checks only. Browser rendering, touch, controller and physical-device workflows remain unverified.

## Adding a roundabout to a saved street

Verified draft #547 at `ef66a1c999b07bb675eddbd67a6ce120a68c12da`. The live #520 branch was at `48ebbbd`, sharing ancestor `617515e`. The two change sets touched separate paths. Tests ran on #547 alone.

A Coastal fork preview previously accepted a fence through the sidewalk after the magnet closed a 1.5 m gap. Preview now checks both sidewalks along each straight approach at the final position, including the arms away from the connection. It uses the same 3 m clearance rule as street access. Rejection leaves the saved lot untouched. Curved returns and the central island remain outside this check.

From `frontend`, run `node --test --test-name-pattern="every roundabout arm|reverse placement" tests/geo-street-access.test.mjs`. All 54 reverse connections across 27 arms and both ends of saved streets passed lane, Rapier sidewalk and bike track checks after reopening. The six Y sidewalk cases rejected the fence at grade and accepted it 5 m higher.

On Node 24 the 13 files below passed 92 tests before and 94 after the change with `--test-concurrency=1`. Frontend type checking and changed-file ESLint passed. Browser, physical phone and controller checks remain open. Next, check the curved outer walks for obstructions without reserving the open space inside a bend.

## Roundabout sidewalk continuity

Verified draft #547 at `ba27d44` against its #520 base at `6c5f142`. No changed files overlapped since `617515e`. At 2.55 m from the pavement edge, a Rapier ray measured 150 mm on the circle and the street profile required 75 mm. New roundabouts now share the street's 2.6 m sidewalk with 100 mm bevels and a 2.4 m flat top. Older layouts retain their authored geometry, including any old step.

Run `node --test --test-name-pattern="saved roundabouts" tests/geo-street-access.test.mjs` from `frontend`. After saving and reopening, both lot orientations on all 27 approaches passed lane connections in both directions, sidewalk heights within 1 mm and level bike tracks ending at the socket. A separate offline replay used seven layouts generated at `ba27d44`. All 54 placements preserved the prior objects through another save.

All 92 tests below, 13 JSDOM and project storage tests in `world-projects.test.mjs` (five batches), frontend type checking and changed-file ESLint passed on Node 24. Browser and device checks remain open. Next, check reverse placement by snapping a roundabout to a saved street with parking, including the angled approaches.

## Sidewalk and bike access

Verified draft #547 at `2217e48` against #520 at `f27c31e`. The branches share ancestor `617515e` and changed separate files. The 89 baseline tests passed. Two new cases reproduced obstructions outside the driveway before the fix.

Preview now checks both sides along the full 36 m street. At the lowered crossing the entrance warning still takes priority. A saved project can reject a blocked sidewalk, reject a blocked bike track, retry at a clear site, undo, redo and reopen without retaining a failed placement.

All 92 tests below passed with Node 24 and `--test-concurrency=1`, including both lot orientations at all 27 approaches across the seven roundabout layouts. The two street access project tests passed in JSDOM in separate runs. Changed-file ESLint and TypeScript for the street access module and its imports passed. Full frontend type checking exceeded local memory. Physical controller and phone verification remains open.

Next, verify sidewalk continuity and bike track endings at the angled T and Y approaches. Preserve the existing road sockets and project format.

## Graded road clearance

At `74549a81adfa5ac9e1bab427a153bf1944865c2a`, a 20 m sloped box could block an alley even when its low end lay outside the site. The check now clips the box along its local grade to the portion inside the vertical clearance range before testing horizontal overlap. An offline regression reproduced the false conflict and now distinguishes clear overhead and buried ends from obstructions at 0°, 37° and 180°.

The editor's prop copier already excludes intact access groups because they contain terrain. Saved two-, four- and six-lane groups now have regression coverage for both the menu filter and direct copy rejection. Ordinary prop copies remain supported.

All 89 tests across the 13 files below, frontend type checking and changed-file ESLint passed. No installed map or project format changed. Next, check the pedestrian and bicycle approaches for obstructions outside the entrance while preserving open gates and legal edge contacts. Physical controller and phone checks remain open.

## Site picks across blocks

At `46324593c71b39d0aff9bbb81537d44d7d7d8b0c`, changing the placement panel's block cleared a review but a pending site pick could still consume the next plan click. Picks and previews now share the same document, block and project selection checks. A two-block regression reproduced the stale event before the fix. A fresh placement then created one child under the selected block and a single history entry, leaving the other block empty.

All 88 focused tests below and all 13 tests in `world-projects.test.mjs` passed locally with Node 24. Use `--test-name-pattern` to run the project file in small batches. Two combined processes exited early under load. The affected cases passed on retry. Frontend type checking and changed-file ESLint passed. No physical controller or phone was tested.

Next, check copied access groups against the existing lot and alley conflict rules. Preserve ordinary copied groups and old saves without requiring new document fields.

## Placement focus and project selection

Verified #547 at `9989f2c5fe1d40f0960836d32e7cdbcf971172b4` against #520 at `b4af677`. Their common ancestor is `617515e`. Changed paths remain disjoint. No merge was performed.

Before the fix, site selection lost focus and a same-map project switch could commit the previous review before the new layout arrived. Site selection now focuses Cancel. Back and the cancel button return to Pick on plan. Choosing a site or adjusting a review returns to Preview on plan. Project selection invalidates the pick and review immediately. Apply also checks the current selection revision and project identity before touching history.

The 88 tests below and both street access tests in `world-projects.test.mjs` passed with Node 24. Frontend type checking and ESLint for the panel and project tests passed. The two project tests use JSDOM and simulated IndexedDB. No phone, controller hardware or browser rendering was exercised.

Next, verify placement when the active block changes within one project. Check that a pending site pick cannot move the anchor into another block and that a fresh preview enters only the chosen group.

## December 10 checkpoint — project history and recovery

Verified draft #547 at `379235795609835d936c57969794f3f70651e1c2`. The #520 base was `74230f9`, with common ancestor `617515e` and no overlapping changed paths. No branches were merged.

The new JSDOM test mounts the placement panel against a named project. A wall blocks the entrance without touching the document, history or stored project. Moving the cursor allows preview. Cancelling consumes the authoring event and discards the preview. Retry adds 15 pieces in one undo step. Undo and save recover the original document. Redo, save and reopen preserve the layout, eight bays, group membership and source revision.

From `frontend`, run `node --test --test-name-pattern="street access" tests/world-projects.test.mjs`. This test, ESLint for the file and the 88 tests below passed locally. The full project file exceeded local memory in one process. This uses simulated IndexedDB and no canvas rendering. Device, browser, driving and multiplayer checks remain open.

Next, verify which control receives focus after cancelling a site pick or preview and ensure a changed project cannot accept a stale review.

## Earlier sloped pavement checkpoint

Starting from verified #547 head `8b0966bcec0827982eb63309c82504b58515412d`, two tests reproduced missed pavement conflicts. Preview now checks firm surfaces against the entrance, lot and alley after rotation. All 88 focused tests passed locally across the 13 files below, including sloped crossings, clear overhead pavement, curb contact, level traffic and diagonal extensions at both ends of a saved kit for all three widths. Memory required serial runs and a separate turning-streets retry. Full lint and type checks depend on CI.

## Earlier access conflicts

Verified draft #547 at `6d0b4e705962f191292e24c37c391c492a05497d` against the #520 history through `5b123eb` (common ancestor `617515e`). All 79 baseline tests passed. Four new regressions reproduced missing placement errors before the fix. The expanded 85 tests passed locally across 13 files, including rotated lots, a blocked snapped entrance, offset gate posts, saved alley overlap and separate levels. Ran files serially with Node 24 and retried memory-limited runs. Local ESLint and type checking exceeded memory. Check the commit's GitHub jobs for those results.

## Earlier access kit checkpoint

Draft #547 started this pass at `979bfae`. Its merge base with #520 was `617515e`. The two subsequent base commits through `5b123eb` changed streaming and archive verification in separate files. No branch integration was performed.

The 55 existing checks passed before editing. The expanded suite passed 79 tests, including the seven roundabout layouts, lane matching, parcel regressions, save and reload, rotated Rapier surface probes and both sidewalk joins on standard one-, two- and three-lane circles. TypeScript and changed-file lint passed locally.

Run from `frontend` in Bash with Node 24 and locked dependencies.

```sh
node --test tests/geo-{blocks,roundabouts,street-detectors,street-profile-junctions,streets,turning-streets,street-surface}.test.mjs tests/world-scene-kits.test.mjs tests/road-kit.test.mjs tests/geo-street-access.test.mjs tests/park-kits.test.mjs tests/world-parcels.test.mjs tests/unified-scenic-boulevard.test.mjs
npm run typecheck
node_modules/.bin/eslint src/worldBuilder/generation/{geoBlocks,urbanFootprint,sceneKits,streetAccess,roundabouts}.ts src/worldBuilder/panels/SceneKitPlacement.tsx tests/geo-{street-access,roundabouts}.test.mjs
```

## Junction Block handoff to World Core

The synthetic Junction Block fixture places a Canyon T and a two-lane access
street in the same editor block. The magnet brings the south socket to game
XYZ (100, 4, 512). The east approach is `scene-circle-t-1-7`, the south arm
is `scene-circle-t-1-34`, and the access street is `scene-street-access-2-1-1`.
The named-project storage test saves the placement and reads it back through
the editor's storage functions using in-memory storage. Both directed trips
use a circulating lane and the south arm after reopen. Eight visitor bays
survive. N1 (`scene-street-access-2-1-7`) is at (112.01, 4.008, 487.9).

Nine downward Rapier rays verify the supporting object and level pavement
at Y = 4 m across the socket, lowered walk, bike crossing, parking aisle,
N1 and rear alley. The lane graph reaches the street beside the entrance.
Turning into N1 and returning still need a driven replay. This fixture
does not exercise player or car persistence.

Run from `frontend` with Node 24 and the locked dependencies:

```sh
node --test --test-concurrency=1 tests/geo-{street-access,roundabouts}.test.mjs
node --test --test-name-pattern="Junction Block" tests/world-projects.test.mjs
node tests/fixtures/junctionBlock.mjs > /tmp/junction-block.layout.json
```

The first command passed 62 tests and the second passed one, with zero skips.
The exported layout SHA-256 is
`0633178d1996845aff2a92b248965db5c757e4cec2a4bd5b6af0138ed63696f9`.
The tested changes are the fixture and two test files. The source was
#547 head `50c443c392e826435757f9457a4e27500bed7fcf` with the live
#520 base branch at `4583495551e1596d78456fc9cdc68ff9a582374e`.
World Core can use the export in an isolated replay. Rendered placement,
phone and controller checks remain open.

### Rendered placement and project-switch checkpoint

On `world/tijuana-roundabouts` from `0a7f6f7ce2661436e54a868182055ffda7e53b50`,
the placement panel accepted a late site pick after the user switched projects
on the same map, before React rendered the new selection. A regression reproduced
the consumed event. Picking, previewing and applying now check the current
document and project selection. The previous project's pick leaves X and Z alone.

Local Chromium 143.0.7499.0 rendered the Canyon T and two-lane access street
portraits at a 390 × 844 viewport. The test tapped Preview, pressed Enter to
place each kit, saved the named project, cleared the isolated origin's
localStorage and reloaded. The entire reopened layout matched the expected
fixture generated in that browser, including N1 at (112.01, 4.008, 487.9).
Floating-point serialization of one decorative palm's X differed between
Node 24 and Chromium by about 7e-15 m. Use the Node export above for the
published hash and compare the saved browser layout within the same engine.

From `frontend`, with Playwright and Chromium installed:

```sh
node scripts/check-junction-block.mjs
node --test --test-name-pattern="street access|Junction Block" tests/world-projects.test.mjs
node --test --test-concurrency=1 tests/geo-{street-access,roundabouts}.test.mjs
```

Set `PLAYWRIGHT_MODULE` and `CHROME_BIN` to existing local installations if needed.
The rendered check, all three selected project tests and all 62 geometry tests passed.
The runner mounts the production placement panel in an isolated synthetic project.
World Core's next test is to drive from the east approach via the south socket
(100, 4, 512) into N1 and return using the exported block. Staging, physical
phone/controller input and player/car restoration need their own evidence.

### Cancelled Junction Block placement

On parent `c30144050a260b67413725d26370494f26985730`, pressing Back on a
two-lane street preview and immediately confirming the old button could add
the cancelled group to the project. Back and Adjust placement now release
that preview immediately. The regression sends both inputs before React
renders again, then checks that a fresh preview still places, saves and reopens.

Changed files are `SceneKitPlacement.tsx`, `world-projects.test.mjs` and this
checkpoint. Three focused project tests, 62 geometry tests and changed-file
ESLint passed. Local Chromium 143.0.7499.0 placed the Canyon T and access
street and reopened their exact layout from IndexedDB. Run from `frontend`:

```sh
node --test --test-name-pattern="street access|Junction Block" tests/world-projects.test.mjs
node --test --test-concurrency=1 tests/geo-{street-access,roundabouts}.test.mjs
node scripts/check-junction-block.mjs
node tests/fixtures/junctionBlock.mjs > /tmp/junction-block.layout.json
```

The Node export SHA-256 remains
`0633178d1996845aff2a92b248965db5c757e4cec2a4bd5b6af0138ed63696f9`.
World Core can use that synthetic block for its east approach → south socket
(100, 4, 512) → N1 (112.01, 4.008, 487.9) → east approach drive. Physical
phone and controller input remain open. The verified stack base was #520 at
`49ad5d5aefdd7ed8c988de97fb1da0ac20c9ee3e`, with common ancestor
`617515eea48194bb2dff137e5fda79773518238c`.

### Junction Block site selection accepts one response

On #547 parent `e0af23005ac8c221cce0c2d482c06d0025a895d3`, Back
followed by a plan tap before React's next render consumed the tap and
replaced the cancelled anchor. Site selection now releases its active
request on the first pick, Back, or Cancel site selection. A later map
tap can go to its normal handler. The project test checks both cancellation
paths, the original coordinates and focus, and a successful pick followed
immediately by a second tap. The saved group uses the first accepted anchor.

The actual PR base was #520 at `746b99e07df095840efd5a4aa58920160a372abc`.
Changed files are `SceneKitPlacement.tsx`, `world-projects.test.mjs` and
this checkpoint. From `frontend` run:

```sh
node --test --test-name-pattern="street access|Junction Block" tests/world-projects.test.mjs
node --test --test-concurrency=1 tests/geo-{street-access,roundabouts}.test.mjs
node tests/fixtures/junctionBlock.mjs | sha256sum
```

Three project tests and 62 geometry tests passed, as did app TypeScript
and changed-file ESLint. The browser fixture built, but the Chromium
launcher could not find its executable for a rendered rerun. Physical
input remains unverified. World Core can use the synthetic east approach
→ south socket (100, 4, 512) → bay N1 (112.01, 4.008, 487.9) → east approach.
The exported layout SHA-256 is
`0633178d1996845aff2a92b248965db5c757e4cec2a4bd5b6af0138ed63696f9`.

### Saved railing at the Canyon T curb return

On #547 parent `4861b5fd7cd2aafbb2a0cec2457fd91df01dd3be`, preview
accepted a saved 0.9 m railing inside the beveled strip of the east
approach. In the synthetic Junction Block its base is at
(116.70482, 4, 577.76576), tangent yaw −117.5°. Preview now checks
the curb's two-column collision strip alongside the sidewalk mesh. It
rejects the overlap at both 0° and 37° block rotation, preserves the saved
draft after rejection, and accepts the placement when the rail is raised
3.2 m. The stacked base checked was #520 at
`746b99e07df095840efd5a4aa58920160a372abc`.

Changed files are `streetAccess.ts`, `geo-street-access.test.mjs` and this
checkpoint. From `frontend`, reproduce the failure on the parent with
the new regression, or run these checks on the fixed revision:

```sh
node --test --test-name-pattern='Canyon T curb return' tests/geo-street-access.test.mjs
node --test --test-concurrency=1 tests/geo-{street-access,roundabouts}.test.mjs
node --test --test-name-pattern='street access|Junction Block' tests/world-projects.test.mjs
node tests/fixtures/junctionBlock.mjs > /tmp/junction-block.layout.json
```

Offline acceptance covered 63 geometry tests and three editor project
tests, including reopening the snapped placement. The exported layout's
SHA-256 is `0633178d1996845aff2a92b248965db5c757e4cec2a4bd5b6af0138ed63696f9`.
World Core's next test is the east approach → south socket (100, 4, 512)
→ N1 (112.01, 4.008, 487.9) → east approach drive on this fixture.
A staged drive and physical phone/controller input remain unverified.

### Junction Block · car-sized access from the entrance to N1

The synthetic parking approach starts at game X/Z (103, 494), crosses the
lowered walk and bike track, turns on a 4.5 m radius and finishes at N1,
X/Z (112.01, 487.9), facing −Z. World Core can import
`junctionBlockParkingApproach(bay)` from `frontend/tests/fixtures/junctionBlock.mjs`.
It returns 63 ordered [X, Z, heading] poses for the saved block.

At each pose, four downward Rapier rays found level pavement at Y 4 m
under a 2.6 m wheelbase and 1.6 m track. A 4.4 × 1.8 × 1.3 m body with
0.15 m ground clearance cleared the saved colliders at all 63 samples.
A 4 cm post beside the bay tripped the body check while clearing the
wheel lines. These are sampled static checks. Driving and reversing out
remain open.

Changed files are the Junction Block fixture, the street access regression
and this checkpoint. From `frontend`, run:

```sh
node --test --test-concurrency=1 tests/geo-{street-access,roundabouts}.test.mjs
node --test --test-name-pattern='street access|Junction Block' tests/world-projects.test.mjs
node tests/fixtures/junctionBlock.mjs | sha256sum
```

All 64 geometry tests and three editor project tests passed. The exported
layout SHA-256 is `0633178d1996845aff2a92b248965db5c757e4cec2a4bd5b6af0138ed63696f9`.
The verified parent was `757324f71170facc411009dca5c4c5c20ecb01a6`,
stacked on the #520 branch whose fetched tip was
`160cff9bd59b09d1f431bb28122f1b9929976952`. The next World Core test
is a driven entry from the east approach through the south socket at
(100, 4, 512), into N1 and back out. Staging and device checks remain open.

### Junction Block · body clearance between parking poses

On #547 parent `a447b04c39ad7057e4bd6ed9a7a4257c0c83a2b7`, a synthetic
1 cm square post at X/Z (112.92644, 491.64509) cleared all 63 sampled
body poses. Halfway through one arc interval the outer front corner
intersected it. The saved-layout regression now checks the gaps between
poses in both travel directions. Along each chord it casts a level Rapier
box at the midpoint heading. The horizontal allowance encloses both the
centerline arc's deviation from its chord and the corners' rotation.
A clear cast establishes static body clearance throughout that interval.
A hit identifies a candidate for an exact intersection check.

For World Core, the saved east approach connects to the south socket
(100, 4, 512). From the lowered entrance at X/Z (103, 494), the
4.4 × 1.8 m body clears all 62 intervals to N1 (112.01, 4.008, 487.9)
and all 62 backing out along the same path. The control post was detected
both ways. Wheel support was checked at the original sampled poses.
The next dependency is a driven entry, park and reverse exit on this block.

Changed files are `frontend/tests/fixtures/junctionParkingSweep.mjs`,
`frontend/tests/geo-street-access.test.mjs` and this checkpoint.
The fetched #520 tip was `160cff9bd59b09d1f431bb28122f1b9929976952`;
its common ancestor with the tested #547 parent was
`617515eea48194bb2dff137e5fda79773518238c`.
From `frontend` with Node 24 and locked dependencies:

```sh
node --test --test-concurrency=1 tests/geo-{street-access,roundabouts}.test.mjs
node --test --test-name-pattern='street access|Junction Block' tests/world-projects.test.mjs
node tests/fixtures/junctionBlock.mjs | sha256sum
```

65 geometry and three editor project tests passed offline. Export SHA-256
was `0633178d1996845aff2a92b248965db5c757e4cec2a4bd5b6af0138ed63696f9`.
Driven, staged and physical-device verification remain open.

### Junction Block · return to the directed street

The parking fixture now connects both directed GPS lanes of the reopened
two-lane access street to bay N1. From lane 133 at X/Z (101.835, 505),
the car heads toward decreasing Z and turns left into the lowered entrance.
After parking at (112.01, 487.9), it backs into lane 132 at (98.165, 489.5)
facing increasing Z, then travels forward to (98.165, 505). Each turn uses
a 4.5 m centerline radius. The fixture assumes the opposite lane is clear.

The offline Rapier check covers 112 entry poses, 101 backing poses and
63 departure poses. Four wheel probes found level support at each pose.
The existing conservative body sweep cleared all 273 intervals. The test
also checks heading continuity at the gear changes and the direction of
motion between samples. Layout export SHA-256 remains
`0633178d1996845aff2a92b248965db5c757e4cec2a4bd5b6af0138ed63696f9`.

World Core can import `junctionBlockStreetTrip(bay, inbound, outbound)`
from `frontend/tests/fixtures/junctionBlock.mjs`. Supply the saved N1
object and the two directed lanes of `scene-street-access-2-1-1`.
Next test: drive the east approach through the south socket, follow the
entry, stop at N1, reverse to the return lane and depart forward. This
fixture supplies a geometric reference for that replay.

Changes from #547 parent `f5ea83aca4d6d69463e3297d65db9437f9bc009a`
are the fixture, `frontend/tests/geo-street-access.test.mjs` and this
checkpoint. Draft base #520 was `160cff9bd59b09d1f431bb28122f1b9929976952`,
with common ancestor `617515eea48194bb2dff137e5fda79773518238c`.
Reproduce with Node 24 from `frontend`:

```sh
node --test --test-concurrency=1 tests/geo-{street-access,roundabouts}.test.mjs
node --test --test-name-pattern='street access|Junction Block' tests/world-projects.test.mjs
node tests/fixtures/junctionBlock.mjs | sha256sum
```

### Junction Block · obstruction on the inbound lane

At parent `01c708c8bbefc3e4988e8f92be70e41784db640a`, the access kit
could snap to the south socket even when a saved solid fence occupied lane
133 at (101.835, 4, 505). The regression reproduced an accepted preview.
`frontend/src/worldBuilder/generation/streetAccess.ts` now checks the
shared profile's carriageway footprint with the existing clearance rules.
`frontend/tests/geo-street-access.test.mjs` verifies rejection, preservation
of the saved layout, and successful placement with the fence raised 4 m.

The three commands above passed offline (67 geometry tests, 3 editor
project tests, export SHA-256 `0633178d1996845aff2a92b248965db5c757e4cec2a4bd5b6af0138ed63696f9`).
World Core's next check on the saved fixture is the driven east approach,
south socket, lane 133, stop in N1, reverse into lane 132 and depart.

### Junction Block · clearance on the east roundabout approach

On #547 parent `8c09af3e81b1aa5ae68fc396d6e11ebe15bbf381`, placing the
Canyon T over a saved fence halfway along its east approach succeeded.
The fence occupied a driving lane. The placement check now covers the
straight carriageway on each arm using its transformed road profile.
The focused regression rejects the fence, preserves the saved project on
rejection and permits the same placement when the fence is raised 4 m.

Changed files are `sceneKits.ts`, `streetAccess.ts`,
`geo-street-access.test.mjs` and this checkpoint. The three commands in
“return to the directed street” passed offline with 68 geometry tests,
three project tests and the same saved layout digest. The fetched #520
base was `160cff9bd59b09d1f431bb28122f1b9929976952`; the merge base
was `617515eea48194bb2dff137e5fda79773518238c`.

World Core's next test is the driven east approach through the south
socket (100, 4, 512), lane 133 to bay N1, reverse into lane 132 and
forward departure. The editor fixture is ready for that test.

### Junction Block · circulating lane clearance

At parent `072108748351047f23114fc390840fbb4478b3ab`, Canyon T
placement accepted a saved fence on the circulating lane between the east
approach and south socket. The rejection test failed before the fix.
Placement now checks each circulating lane's transformed mesh strips.
The regression verifies rejection with the saved project intact and accepts
the overhead control raised 4 m. On a rotated Y junction, a fence just inside
the walk blocks the lane, while a fence beyond the outer walk clears it.

Changes are in `frontend/src/worldBuilder/generation/streetAccess.ts`,
`frontend/tests/geo-street-access.test.mjs` and this checkpoint. From
`frontend`, using Node 24 and the locked dependencies:

```sh
node --test --test-concurrency=1 tests/geo-{street-access,roundabouts}.test.mjs
node --test --test-name-pattern='street access|Junction Block' tests/world-projects.test.mjs
node tests/fixtures/junctionBlock.mjs | sha256sum
```

69 geometry tests and three editor project tests passed offline. Focused
lint passed. The saved layout digest was
`0633178d1996845aff2a92b248965db5c757e4cec2a4bd5b6af0138ed63696f9`.
The fetched #520 base was `160cff9bd59b09d1f431bb28122f1b9929976952`.
World Core's next test on this fixture is the driven east approach through
the circle and south socket (100, 4, 512), lane 133 into N1, reverse into
lane 132 and depart. Staging and physical-device acceptance remain open.

### Junction Block · saved fences on the yield entry and exit

On #547 parent `2e5dac1e7ea66dadbfa536f7ff6d75bbec0ae266`, the Canyon T
preview accepted a saved fence on the east yield entry at X/Z
(116.476, 579.864) and another on the exit toward the south socket at
(103.196, 566.960), tested separately at elevation 4 m. Both regression
cases failed before the change. The editor now feeds each generated yield
and one-way lane strip into its existing clearance check after placement
and rotation. The saved project survives either rejection, and both
placements succeed when the fence is raised 4 m.

Changed files are `frontend/src/worldBuilder/generation/streetAccess.ts`,
`frontend/tests/geo-street-access.test.mjs` and this checkpoint. Using
the three commands under “circulating lane clearance,” 71 geometry and
three project tests passed offline. Focused lint passed. The saved layout
SHA-256 remains `0633178d1996845aff2a92b248965db5c757e4cec2a4bd5b6af0138ed63696f9`.
The draft base was #520 at `160cff9bd59b09d1f431bb28122f1b9929976952`.

World Core's next street test, when ready, is the saved block's east yield
entry through the ring to the south exit and socket (100, 4, 512), lane
133 into N1, then reverse into lane 132 and depart. The editor tests use a
synthetic block. Driven, staged and physical-device verification remain open.

### Canyon T entry and exit pavement heights

On parent `b75106a81b7ace8d4f36576e3c5b5b5da860f9f8`, the new saved-block
regression measured a 7.82 mm front-left step at the ring. In
`roundabouts.ts`, newly generated entry, exit and shoulder strips now dip
2 mm beneath the ring at their overlapping ends (previously 12 mm).
The generator does not rewrite saved objects.

From `frontend`, run:

```sh
node --test --test-concurrency=1 tests/geo-{street-access,roundabouts}.test.mjs
node --test --test-name-pattern='street access|Junction Block' tests/world-projects.test.mjs
node tests/fixtures/junctionBlock.mjs | sha256sum
```

The regression in `tests/geo-street-access.test.mjs` casts four static
BRZ tire-center rays against the saved synthetic block at up to 25 mm
intervals along each GPS chord. All four tracks found support from the
middle of lane 49 to the middle of lane 133. Maximum sampled ring steps
were 1.30, 0.94, 1.32 and 0.94 mm (FL, FR, RL, RR). All 72 geometry
tests, three project tests and focused ESLint passed on Node 24.
Generated layout SHA-256:
`4b148f9371b1d8062c8401e473ee44dfaa2d96f058005a43e64d22d86304a309`.
Draft base: #520 at `160cff9bd59b09d1f431bb28122f1b9929976952`.

Independent Validation can repeat its 1 mm sweep on the new digest.
World Core's driven handoff is the east yield entry through the ring and
south exit, socket (100, 4, 512), lane 133 into bay N1, then reverse to
lane 132 and depart. Native vehicle, staging and device checks remain open.

### Canyon T return from N1 to the east exit

The saved synthetic Junction Block now has four-wheel support coverage on
both directed trips. From N1, back into lane 132, depart forward through
the south socket at (100, 4, 512) onto lane 77, circulate and take the east
exit to lane 48. The wheel-ray check begins and ends at lane midpoints.
All four tracks on both routes stayed within 5 mm of the 4 m pavement
elevation. On the outbound route the largest sampled ring steps were
1.30, 0.94, 1.32 and 0.94 mm (FL, FR, RL, RR).

On parent 8dbc345e188866a0ff2a29cac7026fb4ea1f2923 and fetched #520
base 160cff9bd59b09d1f431bb28122f1b9929976952, the preceding three
commands passed with 73 geometry tests, three saved-project tests and the
same layout digest. Focused ESLint passed. Changed files are this checkpoint
and frontend/tests/geo-street-access.test.mjs. World Core can use the
outbound lane sequence for a driven return after its current district gate.
Moving wheel contact, staging and physical-device acceptance remain open.

### Canyon T paved shoulder clearance

The east yield approach accepted a saved fence at (119.571, 4, 578.837)
on parent `da26e5c6d9d873803ddd5d059845489946195c2a`. The generator now
passes the shoulder mesh strips through the same clearance check as the
yield and exit lanes. The new street-access regression rejects the post at
0° and 37°, verifies the saved block survives rejection, and accepts the
placement when the post is raised 4 m.

The comparison with #520 at `4b7cf7bac11f03ffd4491ba2f5bedce85e1bb162`
used merge base `617515eea48194bb2dff137e5fda79773518238c`. The three
commands under “Canyon T entry and exit pavement heights” passed with 74
geometry and three project tests and the same saved layout digest. Focused
ESLint passed. The change covers streetAccess.ts, geo-street-access.test.mjs
and this checkpoint.

World Core can use the saved synthetic fixture for its next driven street
check when eligible. Follow lane 49 through 76 at the south socket
(100, 4, 512) to lane 133 and N1. Back into 132 and return via 77 to 48.
Moving wheel contact and chassis clearance through the east yield turn
are the next measurements.

### Infinite City · bounded sector edit transaction

PR #547 remains a draft on its actual historical #520 base
`617515eea48194bb2dff137e5fda79773518238c`; this checkpoint does not
retarget, merge or rewrite that stack. Current main at review time was
`734b08ea2425db616b4d0e41e6132f7e1406d1a0`. Main already contains the
bounded Auto Trolley authoring and low-rail selection fix from #620, so this
branch does not duplicate the trolley patch or enable passenger service.

`sectorEditTransaction.ts` adds the first offline authoring transaction shaped
against the existing U4 regional manifest fields. An editor can open one owner
sector plus its declared borrowed objects, preview owner-only replacements,
serialize and reopen the transaction, then apply the resulting patch to the
same continuous-world document. The transaction retains global placement and
group IDs, treats shared boundary features as read-only for borrowers, binds
the manifest and owner-sector source hashes, and records deterministic,
versioned neighbor-connection revisions. A stale source, changed neighbor
revision or attempted ownership transfer is rejected before the source layout
changes.

The authored register may contain more objects than one preview. Existing
2,048-object sector and active-preview guards and the 8 MiB preview-byte guard
remain local; no whole-world limit was raised. The focused fixture keeps 4,003
authored placements across four sectors while opening two and separately
rejects a 2,049-object sector. It preserves the complete distant object array
and global group membership through preview, JSON save/reopen and apply.

From `frontend`, using Node 24.24.0 and the locked dependencies:

```sh
node --test tests/sector-edit-transaction.test.mjs \
  tests/unified-sector-packaging.test.mjs \
  tests/world-project-storage.test.mjs
npx eslint src/worldBuilder/document/sectorEditTransaction.ts \
  tests/sector-edit-transaction.test.mjs
npm run typecheck
```

All 13 offline tests passed, focused ESLint passed and the full frontend
typecheck passed. This is source/offline authoring evidence only. It does not
change installed maps, publish a sector, activate runtime streaming, prove a
browser render, or establish controller/phone behavior. The next World Builder
step is to connect this pure transaction to a saved-copy editor preview and one
undo/save/reopen operation, then add an explicit multi-sector transaction for
changes that intentionally move ownership or revise a neighbor connection.

### Saved street access connection handoff

Starting from draft #547 head `02bcc443f14bc166f9967ed1e97467d6c033dfbe`,
the existing street-access geometry now exposes stable world-space connection
records for both road ends, the lowered driveway mouth and both ends of the
rear service alley. Connection IDs derive from the saved member IDs, so a
save/reopen or sector package does not invent parallel identities. The reader
does not mutate the project and rejects incomplete or mixed access groups,
including a street and alley taken from different saved placement groups.
PR #547 remains on its actual historical base
`617515eea48194bb2dff137e5fda79773518238c`; current main at this checkpoint
is `f786ff72879b2acc134aae3755ae703cfd0e4f34`.

This is an authoring contract for later parcel and garage frontage work. It
does not add a garage building, destination, installed-world placement or
runtime navigation edge. Existing layouts and generated geometry are unchanged.

From `frontend`, using the locked dependencies:

```sh
node --test --test-concurrency=1 tests/street-access-connections.test.mjs \
  tests/geo-street-access.test.mjs tests/geo-roundabouts.test.mjs
npx eslint src/worldBuilder/generation/streetAccess.ts \
  tests/street-access-connections.test.mjs
npm run typecheck
```

All 78 focused Node tests passed, focused ESLint passed and the full frontend
typecheck passed on Node 24.24.0. Changed files are
`frontend/src/worldBuilder/generation/streetAccess.ts`,
`frontend/tests/street-access-connections.test.mjs` and this checkpoint.
This is source/offline evidence only.

The next smallest urban step is to consume these IDs in one bounded saved-copy
parcel or garage-frontage preview, preserving the existing placement group and
one-step undo transaction. Browser, controller, physical-device and installed
world verification remain open.

### Connect preview for a driveway entrance

On draft #547, starting at `ca5539bc100620dda282d86cbde7fee42729a570`,
Connect → Street Kits → Local street → Preview on plan shows the driveway
mouth width, world X/Y/Z and outward heading. SceneKitPlacement reads the
connection from the prepared street members after placement and snapping.
Adjust discards the preview. Confirm uses the same placement and undo entry.

From `frontend` on Node 24, run:

```sh
node --test --test-concurrency=1 tests/{world-editor-mobile,street-access-connections,geo-street-access,geo-roundabouts}.test.mjs
npm run typecheck
npx eslint src/worldBuilder/panels/SceneKitPlacement.tsx tests/world-editor-mobile.test.mjs
```

All 89 offline geometry and DOM test records passed. The editor test linked
the preview to the saved street member by its driveway connection ID, reopened
the layout and undid placement in one step. Urban Tools owns the next check:
compare the displayed driveway position with the lowered curb on a rotated,
snapped block in the canvas. Staged room, physical controls and native
vehicle clearance remain open. Review → Inspect Items still depends on the
immersive editor integration.

### Rotated Junction Block driveway on the plan

On `world/tijuana-roundabouts` from `d3e34a76c980c8e7d3cfade686eed5b9f080d502`,
the plan marks the full driveway opening while Connect → Street Kits previews
a local street. The line uses the inspector's prepared connection and accepts
no pointer input. Adjust removes it before another preview. Place removes it
when the saved street group replaces the preview.

The local Chromium 141.0.7390.0 check mounted the placement panel and plan
in a disposable Junction Block project at 390 × 844. It rotated the Canyon T
to 37°, requested an offset street at 38° and verified that the street
snapped to 37°. After saving, clearing localStorage and reopening the project
from IndexedDB, both rendered line ends matched the street-side ends of the
two flat sidewalk mesh rows within 1 mm. The original unrotated project
also reopened with its expected layout.

| Rotated fixture handoff for World Core | Value |
| --- | --- |
| Block / street placement group | `junction-block` / `scene-street-access-2-1` |
| Driveway connection | `scene-street-access-2-1-1:driveway` |
| Lowered sidewalk member | `scene-street-access-2-1-5` |
| Mouth center (X, Y, Z), width, outward heading | (49.812, 4.000, 509.468) m, 6.4 m, 127° |

Run from `frontend` with Node 24 and local Playwright Chromium. The browser
runner accepts `PLAYWRIGHT_MODULE` and `CHROME_BIN` for existing installations.

```sh
node scripts/check-junction-block.mjs
node --test --test-concurrency=1 tests/{world-editor-mobile,street-access-connections,geo-street-access,geo-roundabouts}.test.mjs
node --test --test-name-pattern='street access|Junction Block' tests/world-projects.test.mjs
npm run typecheck
npx eslint src/worldBuilder/scene/LayoutPlan.tsx src/worldBuilder/state/excavationPreview.ts scripts/check-junction-block.mjs
```

Both Chromium cases, 89 geometry/editor tests, three selected project tests,
frontend typecheck and focused ESLint passed.

Implementation and browser evidence live in `LayoutPlan.tsx`,
`excavationPreview.ts`, `tests/fixtures/junction-block.html` and
`scripts/check-junction-block.mjs`. Urban Tools owns the next authoring check:
identify this same entrance when selecting the saved street after reopen.
World Core can use the IDs above for its separate native support test.
Installed road access, staged gameplay and physical-device input remain open.

### Reopened street selection handoff

Starting from draft #547 head
`b824c49a4c6e97a8223f7a411dbfa2834e1db97b`, the saved-selection resolver
recovers the driveway connection from the selected street's placement group.
It uses saved object and group IDs rather than proximity or array order, so a
rotated block returns the same driveway identity and world-space handoff after
JSON save/reopen. Incomplete, ungrouped and unrelated selections do not invent
an entrance, and ambiguous complete group ownership is rejected.

Run from `frontend` with Node 24:

```sh
node --test --test-concurrency=1 tests/street-access-connections.test.mjs \
  tests/geo-street-access.test.mjs tests/geo-roundabouts.test.mjs
npx eslint src/worldBuilder/generation/streetAccess.ts \
  tests/street-access-connections.test.mjs
npm run typecheck
```

All 79 focused geometry and saved-selection tests passed, focused ESLint
passed and the full frontend typecheck passed on Node 24.24.0. The first local
attempt lacked this worktree's optional Three.js and Rapier packages; rerunning
against the existing locked dependency cache completed without source changes.

This source/offline contract does not change the immersive editor shell,
installed maps or runtime navigation. It gives the active WBE-M1 adapter one
stable read-only value to show when Review selects the saved street. Browser,
controller, physical-device and native clearance evidence remain open.

### Connect and Review saved-driveway adapter

Starting from draft #547 head
`98270138322a766530250a21e02448704ddaa0fa`, the existing Connect and Review
home inspectors now consume that saved-selection contract directly. Selecting
a reopened street shows the same `StreetDrivewayDetails` readout in either
mode: stable connection ID, width, outward heading and world X/Y/Z. The adapter
adds no pointer, keyboard or controller handler. Switching modes preserves the
selected object, saved document bytes, placement state and empty undo history.

The focused fixture reopens a two-lane access kit placed at (100, 4, 200) and
rotated 37 degrees. Both inspectors report a 6.4 m entrance at heading 127
degrees and (103.16, 4.00, 197.62) m with connection ID
`<street-id>:driveway`.

From `frontend`, using Node 24.24.0 and the locked dependencies:

```sh
node --test --test-concurrency=1 tests/world-editor-mobile.test.mjs \
  tests/street-driveway-details.test.mjs \
  tests/street-access-connections.test.mjs \
  tests/geo-street-access.test.mjs tests/geo-roundabouts.test.mjs
npx eslint src/worldBuilder/panels/LayeredWorldEditor.tsx \
  tests/world-editor-mobile.test.mjs
npx tsc -p tsconfig.app.json --noEmit
```

All 93 focused records passed, along with focused ESLint, app TypeScript and
`git diff --check`. Changed files are
`frontend/src/worldBuilder/panels/LayeredWorldEditor.tsx`,
`frontend/tests/world-editor-mobile.test.mjs` and this checkpoint. This is
source/JSDOM evidence on the historical stacked draft, not browser WebGL,
controller hardware, touch, physical-device, native driving, multiplayer or
staging acceptance. The next canvas-editor owner can carry this read-only
adapter onto the released immersive-view contract after its held branch is
sequenced; no cross-branch merge or installed-world edit occurred here.

### Resized street frontage after save/reopen

Parent `05c720c2101d4f5890a8bac95ba9840a75cc9244`, draft #547 on
`world/tijuana-roundabouts`. Selecting a resized street in a reopened block
used its original profile width and pavement height for the editor handoff.
The regression reproduced this on a synthetic two-lane street rotated 90° and
resized to 150% width, 200% height and 75% length. Its reported width was
7.92 m and its pavement Y was 4.00 m. The saved geometry gives 11.88 m and
4.34 m, with the driveway at the street edge 5.94 m from the centerline.

The connection resolver in `frontend/src/worldBuilder/generation/streetAccess.ts`
now uses the shared road profile transform for both endpoints and the driveway.
The save/reopen regression in `frontend/tests/street-access-connections.test.mjs`
checks both endpoints, width, height, driveway position and stable connection ID.
This measures the street side of the handoff. Adjoining pavement and native
vehicle clearance require separate checks if the street is resized independently.

From `frontend` with Node 24 and locked dependencies:

```sh
node --test --test-concurrency=1 tests/{world-editor-mobile,street-driveway-details,street-access-connections,geo-street-access,geo-roundabouts}.test.mjs
./node_modules/.bin/eslint src/worldBuilder/generation/streetAccess.ts tests/street-access-connections.test.mjs
./node_modules/.bin/tsc -p tsconfig.app.json --noEmit
```

Next owner is the canvas editor integrator for a Connect/Review check of the
same saved selection once the branches are sequenced. Staging and physical
touch/controller review remain open.

Verification passed on Node 24.24.0: 81 street, roundabout and detail test
records plus 13 mobile-editor records, focused ESLint, app TypeScript and
`git diff --check`. The mobile suite was rerun after restoring the tracked
angled-header stylesheet to the isolated sparse checkout.

### Renaming a saved service alley

On draft #547, parent `2a20b29c8ead09eb87045a79ee60d556020d7595`,
renaming a service alley could hide the selected street's driveway. Giving the
parking aisle the old alley label redirected both alley connections to the
16 m parking surface (member 6) in each of the 2-, 4- and 6-lane fixtures.

The connection resolver in `frontend/src/worldBuilder/generation/streetAccess.ts`
uses the persisted rear-apron ID for original street kits. World Core can use
`<street-id>:driveway` and `<rear-apron-id>:alley:start` / `:alley:end` after
either label changes. Removing the rear apron invalidates that handoff. Generic
groups without an original kit ID retain their existing lookup.

Three cases in `frontend/tests/street-access-connections.test.mjs` exercise
placement, rename, serialization, reopening and removal. They check all five
connection records against the original placement, including both 6.4 m alley
ends, and verify that inspection preserves the saved document byte for byte.
Reproduce from `frontend` using Node 24.24.0 and the locked dependencies:

```sh
node --test --test-concurrency=1 tests/{street-access-connections,street-driveway-details,geo-street-access,geo-roundabouts,world-editor-mobile}.test.mjs
./node_modules/.bin/eslint src/worldBuilder/generation/streetAccess.ts tests/street-access-connections.test.mjs
./node_modules/.bin/tsc -p tsconfig.app.json --noEmit
```

The next integration check belongs to the canvas editor owner: reopen the same
disposable placement on the sequenced immersive-editor revision and compare
the selected driveway in Connect and Review. Staged and physical input
verification remain open.

Offline acceptance on this draft passed all 97 test records, focused ESLint,
app TypeScript and the whitespace check.

### Two saved street entrances in one building scope

On parent `30284e50baed03e0498d7f12096d2214bd3dfa6d`, placing two street kits
in the same building scope caused both driveway readouts to disappear on
selection. At this depth the placement command appends both kits to the
existing group. The inspector had treated that entire group as one street.

`frontend/src/worldBuilder/generation/streetAccess.ts` now resolves each
original kit by intersecting its persisted placement IDs with its current
group membership. In the synthetic two-street fixture the handoffs are
`scene-street-access-2-1-1:driveway` and `scene-street-access-2-2-1:driveway`.
Both use the same building owner. Removing one rear apron invalidates only
its own entrance. Reading the two selections preserves the saved bytes.

From `frontend`, run `node --test tests/street-access-connections.test.mjs`.
All 10 cases passed on Node 24.24.0, including the case that failed on the
parent. The canvas editor integrator can use these IDs to check selection
across Connect and Review when the immersive branch is sequenced.

### Reopening a renamed Coastal fork approach

On road-editor parent `bf98f25df069c0c015314ca12da41a215861c9eb`,
changing a generated street's sidewalk and cycle-track labels caused a
false sidewalk obstruction at the Coastal fork's 142° approach. The
disposable fixture uses a two-lane street, a 37° junction rotation and the
same saved placement before and after inspection.

The socket check now identifies the original kit's walk and cycle slabs by
their persisted member slots and checks their height before allowing the
join. A walk raised by 0.4 m still blocks placement. The fix lives in
`frontend/src/worldBuilder/generation/streetAccess.ts`; the reproduction
and raised-walk control live in `frontend/tests/street-access-connections.test.mjs`.

From `frontend`, reproduce with:

```sh
node --test --test-name-pattern='renamed saved street still' tests/street-access-connections.test.mjs
```

The next canvas integration check is to reopen this renamed street in
Connect, preview the Coastal fork and confirm its driveway ID in Review.
That check belongs to the immersive editor integrator on the sequenced
canvas revision. Staging and physical input acceptance remain open.

Offline verification passed all 86 geometry, saved-selection and inspector
test records across the roundabout, street access, driveway details and
connection suites, plus focused ESLint and the whitespace check.

### Saved driveway after removing its parking aisle

On parent `c28c2c5a8a2c3f6256007bc083a08f7dd21d39b7`, reopening a
street kit after deleting its parking aisle still exposed the original
driveway in Object Details. The street and rear alley remained, but their
connecting apron had been removed. Draft #547 was checked against its
consolidation base `617515eea48194bb2dff137e5fda79773518238c`.

Original street kits now look up the parking apron by persisted member ID
(slot 6) and piece type. When it is absent, the four existing street and
alley endpoints retain their IDs, positions, headings and widths. The
inspector omits the driveway. The intact saved kit retains the driveway
ID, and inspecting the edited kit leaves its saved bytes intact. Older
generic groups keep their existing lookup.

Changed files are the street access generator, the connection and driveway
inspector tests, and this checkpoint. Reproduce from `frontend`:

```sh
node --test tests/street-access-connections.test.mjs tests/street-driveway-details.test.mjs
```

The missing-aisle case reproduced on the parent. The next sequenced canvas
check is to remove the aisle on a disposable placement, reopen it in
Connect and Review, then undo the removal and compare the driveway ID.
The immersive editor integrator owns that check. Native driving, staging
and physical input verification remain open.

On Node 24.24.0 the geometry and saved-connection suites passed 86 cases.
The inspector render also passed on the serialized edited group. These are
offline editor checks.

### Canvas undo restores the saved driveway identity

On parent `8914c60e117c873e048ef2fa554b8b7c5fff1aa0`, the immersive editor
now has a transaction-level regression for the saved street-access handoff.
The check reopens a two-lane street kit, selects its parking aisle through
the existing editor, confirms the delete dialog, and removes the aisle as
one undoable edit. Connect and Review both omit the now-incomplete driveway,
while the four road and alley endpoint IDs remain unchanged.

Undo restores the original aisle member, its group membership, and the exact
`<street-id>:driveway` identity in both Review and Connect. The restored
layout serializes byte-for-byte like the reopened input. The editor keeps the
street selected, creates one redo entry, and does not add another history
entry while switching modes. The regression lives in
`frontend/tests/world-editor-mobile.test.mjs`; no installed world, runtime
road geometry, save, or shared streaming contract changed.

Reproduce from `frontend`:

```sh
node --test --test-concurrency=1 --test-name-pattern='undo restores a removed parking aisle' tests/world-editor-mobile.test.mjs
node --test --test-concurrency=1 tests/world-editor-mobile.test.mjs tests/street-access-connections.test.mjs tests/street-driveway-details.test.mjs tests/geo-street-access.test.mjs tests/geo-roundabouts.test.mjs
```

On Node 24.24.0 the isolated regression and all 101 focused mobile-editor,
roundabout, street-access, connection, and inspector records passed. This is
offline editor evidence only; staging and physical keyboard, controller, and
touch acceptance remain open. The next smallest transaction check is Redo:
after undo recovery, redo the removal and verify Connect and Review withdraw
the same driveway again without changing the retained endpoint IDs.

### Canvas redo withdraws the restored driveway

The follow-up transaction check redoes the same parking-aisle removal after
Undo restores the saved driveway. Connect immediately withdraws the entrance,
Review agrees after the mode change, and the four retained road and alley
connection IDs remain byte-for-byte stable. The street stays selected, Redo
creates one past entry and clears the future stack, and switching modes adds no
history entry. The resulting serialized layout exactly matches the first
removed state.

This remains a disposable, source-only editor fixture. It does not alter an
installed world, road geometry, shared streaming, runtime navigation or a live
save. Reproduce from `frontend` with:

```sh
node --test --test-concurrency=1 --test-name-pattern='undo restores a removed parking aisle' tests/world-editor-mobile.test.mjs
```

On Node 24.24.0 the exact Redo regression passed 1/1. The parent checkpoint's
101 focused records remain the latest complete suite. A fresh complete-suite
rerun in this isolated host was not accepted because the workspace volume had
1.9 MB free and Vite dependency optimization could not write its temporary
bundle; that host-capacity failure is not a browser, editor or gameplay result.

Physical controller/touch input, browser WebGL, staging, native driving and
multiplayer acceptance remain open. The next smallest independent authoring
step is a saved entrance transaction spanning a sector boundary, using stable
group and neighbor-connection IDs without taking over World Core persistence.

### Saved driveway across two authoring sectors

Draft #547 on `world/tijuana-roundabouts`, parent
`897ef27a1cbcc4615dcd9932bafa0350f3ebdb96`. The PR targets
`plan/san-diego-baja-world-consolidation`. GitHub recorded base SHA
`617515eea48194bb2dff137e5fda79773518238c`; the fetched base branch
advertised `492d0f3a6327b0ed848f37ba6d2d097706c14ab4`. Both comparisons
locate the roundabout generator and sector edit module on the draft.

The disposable two-lane street kit straddles X = 10 m. Initially the west
sector owns the street, walks and cycle tracks. The east sector owns the
parking aisle, bays and service alley. Both sectors resolve the same driveway.
The authoring transfer takes the global and participating sector revisions,
changes the ownership and dependency lists as one manifest update, and
preserves the global placement, group, connection and driveway IDs.

The east owner can now rename the transferred street even though its anchor
is still west of the boundary. A JSON round trip with reordered placement
fields preserves the entrance geometry. Tests reject an edit by the former
owner, an out-of-bounds geometry change in a reopened patch, a mismatched
map, an incomplete transfer, and a replay against a newer manifest.

Run the offline checks from `frontend` with Node 24.24.0:

```sh
node --test --test-concurrency=1 tests/geo-roundabouts.test.mjs \
  tests/geo-street-access.test.mjs tests/street-access-connections.test.mjs \
  tests/sector-edit-transaction.test.mjs tests/unified-sector-packaging.test.mjs \
  tests/world-project-storage.test.mjs
node node_modules/eslint/bin/eslint.js src/worldBuilder/document/sectorEditTransaction.ts \
  tests/sector-edit-transaction.test.mjs
```

All 103 tests and focused ESLint passed. Changes are limited to the sector
edit module, its focused test and this checkpoint. World Core can consume the
saved two-sector fixture in `tests/sector-edit-transaction.test.mjs` as
authoring evidence. The next Urban step is to exercise a disposable saved-copy
review and undo through the existing editor transaction. Native road support,
staging and physical input remain separate open checks.

### Saved-copy review and undo

Parent `e8ced68844713a8ebfb3747fda4c8b4c84dbf363` contains the two-sector
ownership transfer. In the same module, `applyReviewedSectorEdit` now checks
the active placements, groups and versioned neighbor connections immediately
before returning a candidate to the editor's existing commit handler. The
fixture rejects a changed street, renamed group or revised neighboring sector.
A separate east-side parking edit survives the west-side driveway review.

The focused test drives the real layout store through commit, undo, redo, save,
switch away and reopen against disposable in-memory storage. It records one
undo entry, retains the selected street through undo/redo, and recovers the
same saved entrance geometry and placement IDs. It exercises the store
directly. A visible Review control and physical input still need verification
against the selected project's authoritative manifest.

Reproduce the new case from `frontend`:

```sh
node --test --test-name-pattern='saved driveway review' tests/sector-edit-transaction.test.mjs
```

All 104 checks across the six files above passed locally. The combined run
completed 53 checks before accounting for the street-access file's worker
failure. Its 51 tests passed separately with
`node --max-old-space-size=384 --test --test-isolation=none tests/geo-street-access.test.mjs`.
Focused ESLint and TypeScript for the changed module and its dependencies
passed. The runner terminated the full app TypeScript process with exit 137.
The three changed paths are the same sector edit module, focused test and
checkpoint listed above.

Next owner: Urban authoring, with the canvas integrator and World Core.
Bind Review to the active saved project's manifest revision, verify that
switching between two projects sharing a map ID cancels an open review,
then repeat the saved-copy check through the visible controls.

### Project-bound saved entrance Review

Run `u1-saved-sector-review-20261215T0905PT` continues from parent
`96877c8951d4812ed2b0e29507e4764bb57d3872`. The existing Review surface now
exposes one bounded saved-entrance transaction only when the active project
has a valid regional manifest and the selected driveway belongs to an owning
sector. The panel records the project selection revision, manifest source
hash, source document and owner sector before preview. Switching to a second
project with the same map ID cancels the open review before it can commit.

Applying the reviewed label uses the existing layout-store commit path, so it
creates one undo entry and keeps the saved street selected. The fixture proves
that the placement transform, group membership, street/driveway identity and
manifest revision do not change. Invalid manifests and incomplete or
ambiguous driveway groups do not expose the control. No road geometry,
installed world, live save, runtime residency or shared streaming code changed.

Changed paths are the sector manifest validator, the new
`SectorStreetReview` adapter, its Review-panel integration, the mobile editor
fixture and this checkpoint. Reproduce from `frontend`:

```sh
node --test --test-name-pattern='Connect|saved sector review' tests/world-editor-mobile.test.mjs
node --test tests/sector-edit-transaction.test.mjs tests/street-access-connections.test.mjs
node --test --test-isolation=none tests/geo-roundabouts.test.mjs
npx eslint src/worldBuilder/document/sectorEditTransaction.ts \
  src/worldBuilder/panels/SectorStreetReview.tsx \
  src/worldBuilder/panels/LayeredWorldEditor.tsx \
  tests/world-editor-mobile.test.mjs
```

The visible Connect/Review cases passed, as did 21 sector and saved-connection
records, all 23 roundabout records and focused ESLint. These are source and
JSDOM editor checks only. This runner killed the full application TypeScript
build and the Vite-heavy Object Details worker with exit 137; neither is
counted as acceptance. Browser WebGL, staging, native gameplay and physical
keyboard/controller/touch remain open.

Next owner: Urban authoring and the canvas integrator. The next smallest check
is to change the authoritative manifest revision while Review is open, verify
focus returns to the selected entrance after cancellation, then repeat
save/reopen and Undo through the visible panel before handing the exact
project and manifest revision to World Core.

### Manifest revision, focus and visible save/reopen

Run `u1-saved-sector-review-reopen-20261215T1137PT` continues from exact draft
parent `d09a74f6d52403778dfc4a98ff283c4c26cdd2ca`. Draft PR #547 remains open
and draft on its actual `plan/san-diego-baja-world-consolidation` base; no
branch integration, installed-world edit or map migration was performed.

The visible saved-entrance Review now returns focus to the street-label input
when an authoritative manifest revision invalidates an open preview, when the
apply guard rejects a changed project or sector receipt, and when the user
cancels. Focus is scheduled after the review controls unmount, so keyboard and
controller navigation do not retain a dead button as their input owner.

The JSDOM editor fixture now persists a complete disposable regional project,
opens the saved copy, invalidates the review by changing its manifest hash,
previews and applies again, then uses the existing visible Undo, Redo and Save
controls. Reopening the project recovers the reviewed label, original street
transform, placement-group membership, selected street and exact revised
manifest hash. The transaction does not change driveway or boundary IDs and
does not add a new input handler.

Reproduce from `frontend` on Node 24:

```sh
node --test --test-concurrency=1 tests/world-editor-mobile.test.mjs
node --test --test-concurrency=1 tests/sector-edit-transaction.test.mjs \
  tests/street-access-connections.test.mjs
node --test --test-isolation=none tests/geo-roundabouts.test.mjs
node --test --test-concurrency=1 tests/street-driveway-details.test.mjs
node --max-old-space-size=384 --test --test-isolation=none \
  tests/geo-street-access.test.mjs
npx eslint src/worldBuilder/panels/SectorStreetReview.tsx \
  tests/world-editor-mobile.test.mjs
npx tsc -p tsconfig.app.json --noEmit --pretty false
```

The focused source run passed 15 mobile editor records, 21 sector/connection
records, 23 roundabout records, 51 saved-street geometry/clearance records and
the Object Details render fixture. Browser WebGL, physical
keyboard/controller/touch, native clearance, multiplayer and staging remain
open evidence classes.

Next owner: Urban authoring and the sequenced canvas integrator. The next
smallest independent check is to keep two separated sector-owned driveway
reviews open across a same-project neighbor revision, proving only the stale
sector review cancels and the other entrance preserves its saved connection
identity. World Core may consume the exact reopened project/manifest receipt
after exact-head source checks pass.

### Saved T, Y and five-road roundabout approaches

Run `u1-roundabout-handoff-20261215T1315PT` resumes the exact draft head
`66a114048bd4cb185e6f0950fe552db9629b7fa5` on
`world/tijuana-roundabouts`. Draft PR #547 remains based on
`plan/san-diego-baja-world-consolidation` at
`617515eea48194bb2dff137e5fda79773518238c`; no main, immersive-editor or
installed-world changes are included.

`roundaboutConnections` now recovers one stable road socket for every saved
approach in the T, uneven Y and five-road kits. Each connection ID is the
saved approach object ID plus `:road`; its position, heading and width come
from the saved world transform and shared road profile. The resolver ignores
editable labels and saved object ordering, rejects incomplete or damaged
junctions, and does not mutate the reopened project. Two different junctions
inside one building group retain separate member and connection identities.
Generated roundabout geometry, lane graphs, saves and installed maps are
unchanged.

Reproduce from `frontend` on Node 24.24.0:

```sh
node --test --test-isolation=none tests/geo-roundabouts.test.mjs
node --test --test-concurrency=1 tests/street-access-connections.test.mjs \
  tests/street-driveway-details.test.mjs tests/world-editor-mobile.test.mjs
node --max-old-space-size=384 --test --test-isolation=none \
  tests/geo-street-access.test.mjs
./node_modules/.bin/eslint src/worldBuilder/generation/roundabouts.ts \
  tests/geo-roundabouts.test.mjs
./node_modules/.bin/tsc -p tsconfig.app.json --noEmit --pretty false
```

All 25 roundabout/navigation/collision records, 29 saved-selection and mobile
editor records, and 51 street geometry/clearance records passed with zero
failures or skips. Focused ESLint, application TypeScript and
`git diff --check` passed. Evidence is source/offline only; browser, physical
keyboard/controller/touch, native driving, multiplayer, staging and the
effective installed room remain open.

World Core handoff: select any reopened junction approach and call
`selectedRoundaboutAccess(layout, approachId)`. The returned member IDs and
`approachId + ":road"` connections are the exact authoring identities for a
separate boundary/residency fixture. The next smallest Urban step is a
sector-local preview/save transaction that carries these connections without
changing them; canvas integration remains sequenced behind the current
immersive-view branch rather than copied into this historical-base draft.

### A neighboring edit keeps the independent driveway review open

Draft #547 on `world/tijuana-roundabouts` started this change at
`e9613147e42f4cb80547aa1bcac30c10c10e8767`. Its actual PR base is
`plan/san-diego-baja-world-consolidation` at
`617515eea48194bb2dff137e5fda79773518238c`.

In a disposable saved project with two entrances, revising the west street
cancels the west preview. The east inspector retains its Apply control and
focus, and applying its label keeps the west edit, original east driveway
identity and one Undo entry. The JSDOM regression mounts the two existing
review controls together to exercise focus ownership.

The preview can move to the new manifest only after checking its sector,
connection revisions, selected access, active placements and groups.
An unexplained world hash change or a changed shared neighbor invalidates
the review. Serialized patches still require their original revision.

Verification from `frontend`, Node 24:

```sh
node --test --test-concurrency=1 tests/sector-edit-transaction.test.mjs tests/street-access-connections.test.mjs tests/geo-roundabouts.test.mjs tests/world-editor-mobile.test.mjs tests/street-driveway-details.test.mjs
node --max-old-space-size=384 --test --test-isolation=none tests/geo-street-access.test.mjs
./node_modules/.bin/eslint src/worldBuilder/document/sectorEditTransaction.ts src/worldBuilder/panels/SectorStreetReview.tsx tests/sector-edit-transaction.test.mjs tests/world-editor-mobile.test.mjs
./node_modules/.bin/tsc -p tsconfig.app.json --noEmit --pretty false
```

The two source runs passed 62 and 51 test records respectively, with zero
failures or skips. Focused ESLint, application TypeScript and
`git diff --check` passed. World Core can use the saved driveway and
connection IDs at the linked commit in the PR receipt. The canvas integrator
owns the next check of focus after a neighboring edit on the immersive
editor. Physical controls and the effective staged room remain open.

### Sector review of saved roundabout approaches

Run `urban-junction-review-20261215T2304Z` started on draft #547 at
`f59c6c49f7a9ac54febcea2052bd639ad15aebd0`. GitHub reported PR base
`617515eea48194bb2dff137e5fda79773518238c`; the fetched
`plan/san-diego-baja-world-consolidation` branch tip was
`492d0f3a6327b0ed848f37ba6d2d097706c14ab4`. Both comparisons include the
roundabout generator and sector review panel. The five-mode adapter was
already present on this draft.

Before this change the Coastal fork's saved road socket resolved, but
Review had no control to preview its label. Connect, Review and Object
Details now display the selected approach's socket, width, heading and
position. Review uses the owner sector's existing transaction to preview a
label, cancel it or apply it in one Undo step. Locked approaches remain
inspectable. An ambiguous placement group or owning sector cannot authorize
a label change.

The disposable `binational_practice` JSDOM fixtures exercise a driveway,
Canyon T, uneven Coastal fork and five-road Civic glorieta. They change
the manifest during preview, cancel and apply a label, check focus, undo,
redo, save and reopen. They compare the complete reopened socket selection,
group and manifest, including the east sector's reference to the west-owned
approach.

**World Core handoff.** In project `review-circle-y`, the selected west
placement is `scene-circle-y-1-39`. Its socket is
`scene-circle-y-1-39:road`; the other two are `scene-circle-y-1-14:road`
and `scene-circle-y-1-68:road`. These are saved-copy fixture identities.
The next integrated check belongs to the immersive editor owner once the
branches are sequenced: reopen that selection in Connect, apply a label in
Review, and check focus return with a controller and on a phone.

Reproduce from `frontend` using Node 24:

```sh
node --test --test-concurrency=1 tests/{world-editor-mobile,geo-roundabouts,sector-edit-transaction,street-access-connections,street-driveway-details}.test.mjs
node --max-old-space-size=384 --test --test-isolation=none tests/geo-street-access.test.mjs
./node_modules/.bin/eslint src/worldBuilder/{generation/{roundabouts,selectedRoadAccess}.ts,panels/{SectorStreetReview,StreetDrivewayDetails}.tsx} tests/{world-editor-mobile,geo-roundabouts}.test.mjs
./node_modules/.bin/tsc -p tsconfig.app.json --noEmit --pretty false
```

The focused suites passed 67 and 51 test records respectively, with zero
skips. ESLint, application TypeScript and whitespace checks passed locally.
Staging, effective-room identity, native driving and physical input remain
open.

### Sector save/reopen retains every junction socket

Run `u1-roundabout-sector-save-20261215T1611PT` continued draft #547 from
`5c9e787cbff4684f54b2b679f548d7207b2b1adb`. The PR remains open and draft on
`world/tijuana-roundabouts`, configured against
`plan/san-diego-baja-world-consolidation`. No current-main, immersive-canvas,
installed-world or runtime-streaming file is part of this slice.

Its fetched base-branch tip is now
`492d0f3a6327b0ed848f37ba6d2d097706c14ab4`; the exact merge-base retained
by this draft is `617515eea48194bb2dff137e5fda79773518238c`. This batch does not
merge, rebase or import that newer base.

Three disposable `binational_practice` fixtures now pass a saved approach
through the existing bounded sector transaction: Canyon T, Coastal fork and
the five-road Civic glorieta. The west sector owns the complete junction
placement and the east sector borrows it. A label-only owner edit is previewed,
serialized, reopened and applied. Every original `approachId + ":road"` socket,
world transform and placement-group member survives byte-for-byte. The
neighbor preview resolves the same complete socket set without taking
ownership; attempting to edit it is rejected. A changed neighbor revision
invalidates the saved patch before apply.

Reproduce from `frontend` using Node 24:

```sh
node --test --test-concurrency=1 tests/{world-editor-mobile,geo-roundabouts,sector-edit-transaction,street-access-connections,street-driveway-details}.test.mjs
node --max-old-space-size=384 --test --test-isolation=none tests/geo-street-access.test.mjs
./node_modules/.bin/eslint tests/sector-edit-transaction.test.mjs
./node_modules/.bin/tsc -p tsconfig.app.json --noEmit --pretty false
```

The first source run passed 70 records and the street geometry/clearance run
passed 51, all without failures or skips. Focused ESLint, application
TypeScript, checkpoint formatting and `git diff --check` passed locally. This
is source/offline authoring evidence. Browser WebGL, controller/touch hardware,
native driving, multiplayer, staging and effective-room acceptance remain
open.

World Core handoff: use `selectedRoundaboutAccess(layout, approachId)` on the
reopened owner or borrower preview. The returned saved member IDs and road
socket IDs are unchanged by the sector patch. The next Urban source step is an
atomic authoring-manifest revision receipt for an accepted roundabout patch,
updating the owner and participating neighbor revisions together while
preserving these global placement and socket IDs; it must remain separate from
runtime residency and installed-world activation.

### Atomic roundabout acceptance receipt

Run `u1-roundabout-acceptance-20261215T1705PT` continued draft #547 from
`420ed355b303c304e0e36518a9aa9e45fe33c9da`. The designated branch remained
`world/tijuana-roundabouts`; its configured base tip was
`492d0f3a6327b0ed848f37ba6d2d097706c14ab4` and its retained merge-base was
`617515eea48194bb2dff137e5fda79773518238c`. No base import, rebase, runtime
residency change or installed-world edit was performed. The source claim ends
at 2026-12-15T18:30:00-08:00.

The saved Canyon T, Coastal fork and five-road Civic glorieta patches now
produce an `avensky-sector-edit-acceptance` receipt. A receipt binds the exact
replacement objects, complete source revision, owner-sector revision and every
participating neighbor revision. Applying it is a pure transaction: the new
layout and manifest are returned together only after the patch and complete
receipt validate. Missing participants, reused revisions, changed replacement
data and a receipt replay against the accepted manifest are rejected. Hashes
remain inputs from the source builder; the editor does not invent publication
revisions.

Each accepted fixture preserves the original placement group, transforms and
all `approachId + ":road"` socket identities. The reopened owner and borrower
resolve the same next neighbor-connection revision. Source layout and manifest
objects remain unchanged, and no acceptance helper is connected to runtime
activation or an effective room.

Reproduce from `frontend` with Node 24:

```sh
node --test --test-concurrency=1 tests/{world-editor-mobile,geo-roundabouts,sector-edit-transaction,street-access-connections,street-driveway-details}.test.mjs
node --max-old-space-size=384 --test --test-isolation=none tests/geo-street-access.test.mjs
./node_modules/.bin/eslint src/worldBuilder/document/sectorEditTransaction.ts tests/sector-edit-transaction.test.mjs
./node_modules/.bin/tsc -p tsconfig.app.json --noEmit --pretty false
```

Evidence remains source/offline authoring only. Browser WebGL, controller and
touch hardware, native driving, multiplayer, staging and effective-room
acceptance are open. The next smallest Urban step is to retain this receipt in
the existing saved-project authoring handoff and reject a reopen whose project
manifest does not match it, without taking over World Core persistence or the
installed room.

### Saved-project roundabout acceptance receipt

Run `u1-roundabout-project-receipt-20261215T2004PT` continued draft #547 from
remote head `389d757370594400d3bf12f4b160daea9864df07`, tree
`e51be84459dbcbdbbc744c73f838838348b61edf`. The PR remains open and draft on
`world/tijuana-roundabouts`, with retained base
`617515eea48194bb2dff137e5fda79773518238c`. The source claim expires at
2026-12-15T22:00:00-08:00.

The existing browser-project record can now retain one latest
`avensky-sector-edit-acceptance` receipt beside its complete source and layout.
Reopen validates the accepted world/map identity, complete source revision,
owner and neighbor sector revisions, stable connection revision and exact
replacement objects before exposing the project. A changed project manifest,
neighbor revision or accepted placement rejects the record. Projects without
the optional receipt retain their version-1 format and existing behavior.

The Canyon T, Coastal fork and five-road Civic glorieta fixtures each apply an
accepted label-only owner edit, save the complete project, reopen it and recover
the unchanged placement group and every `approachId + ":road"` socket. The
regressions then alter the saved neighbor revision and accepted approach bytes
independently and verify that both damaged reopens fail. This is an editor
source contract only. It does not publish a sector, activate runtime residency,
change an installed world or alter shared-room persistence.

Reproduce from `frontend` on Node 24.24.0:

```sh
node --test --test-concurrency=1 tests/{world-editor-mobile,geo-roundabouts,sector-edit-transaction,street-access-connections,street-driveway-details}.test.mjs
node --max-old-space-size=384 --test --test-isolation=none tests/geo-street-access.test.mjs
./node_modules/.bin/eslint src/worldBuilder/document/sectorEditTransaction.ts src/worldBuilder/state/worldProjectStorage.ts tests/sector-edit-transaction.test.mjs
./node_modules/.bin/tsc -p tsconfig.app.json --noEmit --pretty false
```

The focused editor run passed 70 records and the street geometry run passed 51,
all with zero failures or skips. All 15 world-project storage/lifecycle cases
passed using the file's documented isolated-name batches; its combined process
still reaches the known runner cutoff after the first passing cases. Focused
ESLint, application TypeScript and `git diff --check` passed. Browser WebGL,
controller/touch hardware, native driving, multiplayer, staging and the
effective installed room remain open.

Next Urban step: pass this optional receipt through one live accepted-project
save action while preserving the existing undo and project-selection guards.
World Core continues to own runtime residency and shared-world persistence.

### Saving a reopened accepted junction

The active project layout save at parent `168833fad3f193c12bb1d0bbff08314d8e4284ee`
discarded an accepted Coastal fork receipt when the saved source and layout were
identical. The shared project document updater now compares the complete
normalized document only for records carrying a receipt. An equivalent save
retains it. A change to source metadata or layout clears it. The existing
project selection, storage transaction and undo handlers still own the save.

The regression uses the active project store and in-memory browser storage.
It reopens an accepted `circle-y` project, saves its layout through
`persistProjectLayout`, reads the exact receipt back, then changes only
source metadata through `persistProjectSource` and verifies the receipt clears.
It failed on the parent at the first readback. Changed files are
`frontend/src/worldBuilder/state/worldProjectStorage.ts`,
`frontend/tests/sector-edit-transaction.test.mjs` and this checkpoint.

From `frontend`, run:

```sh
node --test --test-concurrency=1 tests/{sector-edit-transaction,geo-roundabouts,street-access-connections}.test.mjs
node node_modules/eslint/bin/eslint.js src/worldBuilder/state/worldProjectStorage.ts tests/sector-edit-transaction.test.mjs
```

All 51 Node tests passed. Focused ESLint and TypeScript for the storage
module and its imports passed. The full application typecheck and Vite
editor harness exceeded this runner's memory budget. The next Urban check
is the combined editor Save button on a reopened accepted fork, including
a same-map project switch while saving. Physical controls and staging
remain open.

### Accepted sector save action stays with its project

Run `u1-accepted-sector-project-save-20261216T0506PT` resumed draft #547 from
remote head `852b696fbcd81565cf79b465c498baaf80ef675a`. The active browser project
can now commit an already validated `avensky-sector-edit-acceptance` through
one durable project update, then advance the builder and layout histories only
when the same project and source remain selected.

The action checks the accepted world, map, base and successor manifest hashes,
the complete saved source and the bounded replacement objects before writing.
It preserves the selected roundabout approach and creates one undo entry in
each editor store. If another same-map project opens while IndexedDB is still
writing, the accepted record finishes in its original project without replacing
the newly selected source, layout or selection.

Changed files are `frontend/src/worldBuilder/state/builderActions.ts`, the new
`frontend/tests/urban-accepted-project-action.test.mjs` and this checkpoint.
From `frontend`, reproduce on Node 24.24.0 with:

```sh
node --test --test-concurrency=1 tests/urban-accepted-project-action.test.mjs \
  tests/world-project-store.test.mjs tests/sector-edit-transaction.test.mjs
./node_modules/.bin/eslint src/worldBuilder/state/builderActions.ts \
  tests/urban-accepted-project-action.test.mjs
./node_modules/.bin/tsc -b --pretty false
```

All 16 focused persistence, sector and accepted-project tests passed. The two
new Vite/IndexedDB records also passed independently. Focused ESLint, full
TypeScript and `git diff --check` passed. This is offline browser-source
evidence. Physical touch/controller interaction, native driving, multiplayer,
staging and effective-room acceptance remain open.

The next smallest Urban step is to connect this action to the existing bounded
Review acceptance control without changing its preview transaction, then prove
Back/cancel leaves the saved junction and project selection unchanged. World
Core continues to own runtime residency and shared-world persistence.

### Review saves an accepted junction in its active project

Run `u1-review-accepted-project-save-20261216T0708PT` resumed draft #547 from
remote head `da717e485195b9ee4a7efd3501ac5daee1331f35`. The existing bounded
street Review control now accepts a publisher-supplied sector receipt for its
exact preview and passes the accepted edit through the durable active-project
save action. The control does not derive source, sector or neighbor revisions.
The pure acceptance contract still rejects a receipt whose replacement objects
or manifest revisions do not match the preview.

While the IndexedDB write is pending, both Review actions are disabled and an
authoring Back request cannot discard the in-flight transaction. A successful
write clears only that preview, retains the selected junction approach and
active project, and advances the existing builder/layout histories. Back and
Cancel on a later unaccepted preview remove the preview without changing the
saved accepted junction or its retained receipt.

Changed files are
`frontend/src/worldBuilder/panels/SectorStreetReview.tsx`,
`frontend/tests/urban-accepted-project-action.test.mjs` and this checkpoint.
From `frontend`, reproduce on Node 24.24.0 with:

```sh
node --test --test-concurrency=1 tests/{world-editor-mobile,geo-roundabouts,sector-edit-transaction,street-access-connections,street-driveway-details,urban-accepted-project-action,world-project-store}.test.mjs
node --max-old-space-size=384 --test --test-isolation=none tests/geo-street-access.test.mjs
./node_modules/.bin/eslint src/worldBuilder/panels/SectorStreetReview.tsx \
  tests/urban-accepted-project-action.test.mjs
./node_modules/.bin/tsc -p tsconfig.app.json --noEmit --pretty false
```

The combined editor run passed 74 records and the street geometry run passed
51, all with zero failures or skips. Focused ESLint, application TypeScript and
`git diff --check` passed. This remains offline browser-source evidence:
physical touch/controller interaction, native driving, multiplayer, staging
and effective-room acceptance are open. No installed world, highway, shared
terrain or World Core runtime changed.

The next smallest Urban step is to prove a remounted Review rejects a stale
publisher receipt after its project or sector revision changes while leaving
the last accepted junction and project selection intact.

### Reject a replayed publisher receipt after Review remounts

On draft #547 parent `04bc63d9028aae904d007b0156a74c434e9072fe`, a Coastal fork
label save advanced the sector manifest. Remounting Review with the old receipt
and entering another label offered an ordinary local Apply. Confirming it changed
the layout and undo history despite the stale receipt.

SectorStreetReview now delegates every supplied receipt to the existing sector
acceptance validator. The React DOM regression saves a junction, remounts with
the prior receipt and submits a different label. It checks the stale-receipt
error, layout and history identity, selected approach, active project, builder
document and persisted acceptance. Receipt-free edits retain their local Apply.

Reproduce from `frontend` on Node 24.24.0:

```sh
node --test --test-name-pattern='Review saves' tests/urban-accepted-project-action.test.mjs
./node_modules/.bin/eslint src/worldBuilder/panels/SectorStreetReview.tsx tests/urban-accepted-project-action.test.mjs
./node_modules/.bin/tsc -p tsconfig.app.json --noEmit --pretty false
```

The regression failed against the parent and passed against the fix. This is
offline editor and simulated IndexedDB evidence. The next Urban integration
step is to bind the publisher handoff to the selected project when supplying
the optional receipt at the LayeredWorldEditor entry point. The production
caller currently supplies no receipt.

The five adjacent roundabout, sector transaction, street access, driveway and
project store suites passed 52 tests. All three editor action cases passed in
fresh Node processes after the combined action run exhausted its heap. Focused
ESLint, application TypeScript and the diff check also passed.

### Scope publisher receipts to the selected project

On `world/tijuana-roundabouts` after `80f5324894c78f1365afdfd14851b044b0c8d394`,
`WorldBuilderPanel` and `LayeredWorldEditor` accept an optional street review
handoff containing the publisher receipt, project ID and project selection
revision captured for the request. `SectorStreetReview` checks that selection
before applying the receipt. A withdrawal during confirmation also requires a
fresh preview. Existing local label previews remain available without a publisher.

The Coastal fork action regression supplies the same valid receipt under a
different project ID and an earlier selection revision, withdraws it during
confirmation, then saves with the matching selection. The rejected attempts
preserve the editor layout. The successful save retains the approach selection
and writes the receipt to the selected project in simulated IndexedDB.

Run from `frontend` with Node 24:

```sh
node --test --test-name-pattern='Review saves' tests/urban-accepted-project-action.test.mjs
node --test --test-concurrency=1 tests/{geo-roundabouts,sector-edit-transaction,street-access-connections,street-driveway-details,world-project-store}.test.mjs
```

Urban owns the next integration test through the editor panel with an admitted
publisher handoff. Production receipt delivery, staging and device input remain open.

### Exercise the accepted junction handoff through World Builder

Run `u1-panel-accepted-project-save-20261216` resumed draft #547 from remote
head `07ee7b7b7146ce1bb37cc7462d695192bbc93fc3`. A new React DOM integration
test opens Review through the real `WorldBuilderPanel`, supplies an admitted
Coastal-fork receipt bound to the selected project and selection revision,
previews a junction-label edit, and saves it through the existing durable
project action. It verifies the selected approach and project remain active,
the selection revision does not drift, the exact receipt persists in simulated
IndexedDB, and the builder and layout documents agree after the save.

Changed files are
`frontend/tests/urban-accepted-project-action.test.mjs` and this checkpoint.
From `frontend`, reproduce on Node 24 with:

```sh
node --test --test-concurrency=1 tests/{world-editor-mobile,geo-roundabouts,sector-edit-transaction,street-access-connections,street-driveway-details,urban-accepted-project-action,world-project-store}.test.mjs
node --max-old-space-size=384 --test --test-isolation=none tests/geo-street-access.test.mjs
./node_modules/.bin/eslint tests/urban-accepted-project-action.test.mjs
./node_modules/.bin/tsc -p tsconfig.app.json --noEmit --pretty false
git diff --check
```

The editor/urban suite passed 75 records and the street-geometry suite passed
51, with zero failures or skips. Focused ESLint, application TypeScript and the
diff check passed. This is offline browser-source and simulated IndexedDB
evidence only; native driving, multiplayer, staging, touch/controller and
physical-device acceptance remain open. No production source, installed world,
highway, shared terrain or World Core runtime changed.

The next Urban integration step is production receipt delivery into the panel
once the road publisher exposes that source-bound handoff. Until then, the next
independent testable slice is the real-shell project-switch/withdrawal failure
path, preserving the last accepted junction and both projects unchanged.

### World Builder withdrawal and same-map project switch

Run `u1-shell-withdrawal-project-switch-20261216T1109PT` resumed draft #547
from remote head `dd1a994babaee81d98d1650f080c3d912978581d`. The PR remains
open and draft on `world/tijuana-roundabouts`, against the retained consolidation
base `617515eea48194bb2dff137e5fda79773518238c`; the fetched base branch tip is
`492d0f3a6327b0ed848f37ba6d2d097706c14ab4`. The source claim expires at
2026-12-16T12:45:00-08:00.

The real `WorldBuilderPanel` regression first saves an accepted Coastal-fork
label and its source-bound receipt in one browser project. With another
accepted Review preview open, withdrawing the publisher handoff rejects Save
and leaves the accepted layout, active project and persisted receipt exact. A
second preview is then cancelled by opening another project on the same map
through the existing project action. The old Save control disappears, the new
project opens with its own unchanged document, and both IndexedDB records still
match their pre-switch bytes.

Changed files are
`frontend/tests/urban-accepted-project-action.test.mjs` and this checkpoint.
From `frontend`, reproduce on Node 24.24.0 with:

```sh
node --test --test-name-pattern='withdrawal and project switch' tests/urban-accepted-project-action.test.mjs
node --test --test-concurrency=1 tests/{world-editor-mobile,geo-roundabouts,sector-edit-transaction,street-access-connections,street-driveway-details,world-project-store}.test.mjs
node --max-old-space-size=384 --test --test-isolation=none tests/geo-street-access.test.mjs
./node_modules/.bin/eslint tests/urban-accepted-project-action.test.mjs
./node_modules/.bin/tsc -p tsconfig.app.json --noEmit --pretty false
```

The new real-shell record passed. The six adjacent editor/sector suites passed
71 records, all five accepted-project cases passed in isolated Node processes,
and the street-geometry suite passed 51 records. Focused ESLint, application
TypeScript and `git diff --check` passed. The accepted-project file retains its
documented combined-process heap cutoff, so its five cases were run in fresh
processes with identical source and dependencies.

This is offline React/JSDOM and simulated IndexedDB evidence. Browser WebGL,
controller/touch hardware, physical-device focus, native driving, multiplayer,
staging and the effective shared room remain open. No production handler,
installed world, highway, shared terrain or World Core runtime changed.

The next independent Urban source check is to reopen the accepted project
after the same-map switch and require a fresh selection revision before another
publisher receipt can save. Production receipt delivery remains owned by the
road publisher, and immersive physical-input review remains sequenced with its
canvas owner.

### Reopened accepted project requires a fresh publisher handoff

Run `u1-reopen-fresh-receipt-20261216T1337PT` resumed draft #547 from remote
head `850bf066dcc72986ed908dde35e761c3e4f1c545`. The PR remains open and
draft on `world/tijuana-roundabouts`, with retained merge-base
`617515eea48194bb2dff137e5fda79773518238c`; the fetched consolidation branch
tip is `492d0f3a6327b0ed848f37ba6d2d097706c14ab4`. No rebase, base import,
installed-world edit, merge or deploy occurred.

The real `WorldBuilderPanel` regression accepts a Coastal-fork edit, switches
to another browser project on the same map, then reopens the accepted project.
Reopening advances the project-selection revision. A second, otherwise valid
publisher receipt carrying the pre-switch revision is rejected before it can
change the layout, editor history or either stored project. Supplying the same
receipt with the reopened selection revision saves the second accepted label,
keeps the approach selected and active project stable, advances the persisted
receipt, and leaves the sibling project's complete stored bytes unchanged.

Changed files are
`frontend/tests/urban-accepted-project-action.test.mjs` and this checkpoint.
From `frontend`, reproduce on Node 24.24.0 with:

```sh
node --test --test-name-pattern='fresh selection revision' tests/urban-accepted-project-action.test.mjs
node --test --test-concurrency=1 tests/{world-editor-mobile,geo-roundabouts,sector-edit-transaction,street-access-connections,street-driveway-details,world-project-store}.test.mjs
node --max-old-space-size=384 --test --test-isolation=none tests/geo-street-access.test.mjs
./node_modules/.bin/eslint tests/urban-accepted-project-action.test.mjs
./node_modules/.bin/tsc -p tsconfig.app.json --noEmit --pretty false
```

This is offline React/JSDOM and simulated IndexedDB evidence. Browser WebGL,
controller/touch hardware, physical-device focus, native driving, multiplayer,
staging and effective-room acceptance remain open. No production handler,
installed world, highway, shared terrain or World Core runtime changed.

Local Node 24.24.0 verification passed the new reopen/fresh-receipt record and
all five existing accepted-project records in isolated processes. The six
adjacent editor, roundabout, sector, street-selection and project-store suites
passed 71 records, while the dedicated street geometry/clearance suite passed
51. Focused ESLint, application TypeScript and `git diff --check` passed with
zero skips or suppressions.

The next independent Urban source check is a cold browser-store reopen of this
twice-accepted project, requiring the newest receipt and every saved approach
socket to survive without restoring the earlier project-selection revision.
Production publisher delivery and physical-input review retain their existing
owners.

### Cold project open restores the twice-accepted Coastal fork

On draft #547, branch `world/tijuana-roundabouts`, this check extends
`f4ca926d6552e42ee90ab1fa4343dd1e3a0db7f2`. That parent exercises the
warm editor switch and rejects a publisher receipt tied to the old selection.
The cold-open case in `frontend/tests/urban-accepted-project-action.test.mjs`
writes two consecutive accepted revisions through the existing project storage
API to simulated IndexedDB before either editor store has opened the project.
It opens the project by ID through `openWorldProject` and checks the new
selection revision, latest receipt, manifest hash, restored layout and second
street label.

For World Core, the representative authoring fixture is the rotated
`circle-y` Coastal fork in a local `binational_practice` project. Each of its
three saved approach object IDs independently resolves through
`selectedRoundaboutAccess(layout, objectId)` to the original placement group,
member IDs and the complete set of sockets, including position, heading and
width. This fixture supplies synthetic publisher hashes. Production acceptance
still needs a receipt from the road publisher bound to the actual project,
selection and source revision.

Reproduce from `frontend` on Node 24:

```sh
node --test --test-name-pattern='cold project open' tests/urban-accepted-project-action.test.mjs
```

All seven accepted-project cases passed in separate Node processes, together
with 71 adjacent editor, geometry and project-store checks and focused ESLint. The initial two-editor test design
exceeded the runner's memory budget. The retained case exercises the durable
storage boundary with one fresh editor. The existing warm-switch test covers
panel interaction separately. The local Chromium launcher exited 127 because
its browser executable was absent. A real browser restart, device input, native
driving and staged room evidence remain open. Next owner is Road Integration
for the real receipt, then Urban for the same save/reopen check on that handoff.

### Cold storage parity for Canyon T and Civic glorieta

Run `u1-cold-junction-parity-20261216T1610PT` resumed draft #547 from remote
head `1b64fea2059606ff307b0efcb43d7f8aec8556df`. The PR remains open and
draft on `world/tijuana-roundabouts`, with retained merge-base
`617515eea48194bb2dff137e5fda79773518238c`; the fetched consolidation branch
tip is `492d0f3a6327b0ed848f37ba6d2d097706c14ab4`. No rebase, base import,
installed-world edit, merge or deploy occurred.

The new lightweight storage regression gives the saved Canyon T and five-road
Civic glorieta the same twice-accepted cold-reopen coverage as the Coastal
fork without requiring a rendered editor shell. Each fixture persists two
accepted owner/neighbor revisions through the existing IndexedDB transaction,
then reads a fresh stored record and verifies the newest receipt, source hash,
label, placement group and every original `approachId + ":road"` socket. Canyon
T retains three sockets and Civic retains five; neither fixture derives IDs
from object order or proximity.

Changed files are
`frontend/tests/urban-roundabout-cold-storage.test.mjs` and this checkpoint.
From `frontend`, reproduce on Node 24.24.0 with:

```sh
node --test --test-concurrency=1 tests/{geo-roundabouts,sector-edit-transaction,street-access-connections,world-project-store,urban-roundabout-cold-storage}.test.mjs
node --max-old-space-size=384 --test --test-isolation=none tests/geo-street-access.test.mjs
./node_modules/.bin/eslint tests/urban-roundabout-cold-storage.test.mjs
git diff --check
```

The focused persistence/roundabout/sector/socket run passed 52 records and the
street geometry/clearance run passed 51, with zero failures or skips. Focused
ESLint and `git diff --check` passed. The full application TypeScript command
was attempted in this memory-constrained workspace and stopped at its explicit
512 MB V8 heap limit; this batch changes no application TypeScript. The existing
React/JSDOM driveway-details process was also killed by the runner's remaining
memory, while its underlying street-access and geometry suites above passed.

This is offline source and simulated IndexedDB evidence. Browser WebGL,
controller/touch hardware, physical-device focus, native driving, multiplayer,
staging and effective-room acceptance remain open. The next owner is Road
Integration for a real publisher receipt; Urban then repeats the saved
project/reopen proof against that exact source-bound handoff.

### Saved turning-street sockets in Connect and Review

Run `u1-turning-street-sockets-20261216T1720PT` resumed draft #547 from
remote head `b3290aced4982515c448c01a3e800adf2d6d0971`. The PR remains open and
draft on `world/tijuana-roundabouts`, with retained merge-base
`617515eea48194bb2dff137e5fda79773518238c`. No rebase, base import,
installed-world edit, merge or deploy occurred.

The existing **Cul-de-sac turning bulb** and **Three-arm roundabout** kits now
expose their saved approach ribbons through the same read-only road resolver
used by Connect, Review and Object Details. Each socket is the saved approach
object ID plus `:road`; its world position, heading and width come from the
saved collision ribbon. Reopen, label changes and object reordering preserve
the exact socket set and deterministic order. Incomplete, mixed,
non-approach or multiply-owned selections expose no socket.

The mobile editor regression places each kit in a disposable
`binational_practice` project, reviews a saved approach against the regional
manifest, rejects a changed manifest, applies one label-only edit, undoes and
redoes it, saves, reopens and resolves the same sockets in both Connect and
Review. Selection, placement-group membership, manifest data and existing
project identity remain unchanged. The dead-end inspector labels the socket
as **Dead-end street approach** without adding another input handler.

Changed files:

- `frontend/src/worldBuilder/generation/selectedRoadAccess.ts`
- `frontend/src/worldBuilder/generation/turningStreets.ts`
- `frontend/src/worldBuilder/panels/StreetDrivewayDetails.tsx`
- `frontend/tests/turning-street-connections.test.mjs`
- `frontend/tests/street-driveway-details.test.mjs`
- `frontend/tests/world-editor-mobile.test.mjs`
- this checkpoint

Reproduce from `frontend` on Node 24.24.0:

```sh
node --test --test-concurrency=1 \
  tests/{world-editor-mobile,geo-roundabouts,geo-turning-streets,sector-edit-transaction,street-access-connections,street-driveway-details,turning-street-connections}.test.mjs
node --max-old-space-size=384 --test --test-isolation=none \
  tests/geo-street-access.test.mjs
./node_modules/.bin/eslint \
  src/worldBuilder/generation/{selectedRoadAccess,turningStreets}.ts \
  src/worldBuilder/panels/StreetDrivewayDetails.tsx \
  tests/{turning-street-connections,street-driveway-details,world-editor-mobile}.test.mjs
./node_modules/.bin/tsc -p tsconfig.app.json --noEmit --pretty false
git diff --check
```

The focused editor/junction/sector run passed 79 records and the dedicated
street geometry/clearance run passed 51, with zero failures or skips. Focused
ESLint, application TypeScript and `git diff --check` passed. Evidence is offline
source, React/JSDOM and saved-project behavior only. Browser WebGL,
controller/touch hardware, native driving, multiplayer, staging and the
effective shared room remain open.

World Core may consume `selectedRoadAccess(layout, approachId)` from this exact
revision for the saved dead-end or three-arm boundary fixture. Runtime
residency and installed-world activation remain outside this lane. The next
smallest Urban source step is a boundary-sector transaction for one of these
turning-street sockets using a real publisher receipt when Road Integration
provides it; until then, physical input review remains with the immersive
canvas owner.

### Complete saved street, driveway and service-alley handoff

Run `u1-complete-access-sockets-20261216T1738PT` resumed draft #547 from
remote head `84f4ead117c126b6970df8bcf4cb51e49f84e471`. The PR remains open and
draft on `world/tijuana-roundabouts`; its historical stacked base was not
rebased or imported. No installed-world edit, highway, shared terrain, World
Core runtime, merge or deployment occurred.

`selectedStreetAccess` now returns the complete saved connection set for each
existing two-, four- and six-lane street-access kit while preserving the
existing `driveway` field used by Connect, Review and Object Details. The five
connections are the two street ends, the lowered driveway entrance and both
ends of the rear service alley. Their IDs remain derived from saved object IDs:
`<street>:road:start`, `<street>:road:end`, `<street>:driveway`,
`<alley>:alley:start` and `<alley>:alley:end`.

This is a read-only contract extension. Reopen, editable labels, placement
rotation, object reordering and two placements sharing one building scope
retain independent connection sets. Removing the parking aisle still
withdraws the driveway selection, so the editor does not advertise a garage
entrance after its connecting pavement is gone. Existing mobile Connect and
Review continue to show the same primary driveway socket and keep one input
owner.

Changed files:

- `frontend/src/worldBuilder/generation/streetAccess.ts`
- `frontend/tests/street-access-connections.test.mjs`
- `frontend/tests/world-editor-mobile.test.mjs`
- this checkpoint

Reproduce from `frontend` on Node 24.24.0 with:

```sh
node --test --test-concurrency=1 \
  tests/{world-editor-mobile,sector-edit-transaction,street-access-connections,street-driveway-details,turning-street-connections}.test.mjs
node --max-old-space-size=384 --test --test-isolation=none \
  tests/geo-street-access.test.mjs
./node_modules/.bin/eslint \
  src/worldBuilder/generation/streetAccess.ts \
  tests/{street-access-connections,world-editor-mobile}.test.mjs
./node_modules/.bin/tsc -p tsconfig.app.json --noEmit --pretty false
git diff --check
```

The focused editor, sector, selection and junction run passed 51 records and
the street geometry/clearance run passed 51, with zero failures or skips.
Focused ESLint, application TypeScript and `git diff --check` passed. Evidence
is offline source, React/JSDOM and saved-layout behavior only; browser WebGL,
controller/touch hardware, native driving, multiplayer, staging and the
effective shared room remain open.

World Core may consume `selectedRoadAccess(layout, streetId).connections` from
this exact revision as the representative local-street/garage/alley boundary
fixture. Road Integration still owns a real publisher receipt; Urban can bind
the same five IDs to a source-bound sector transaction when that receipt is
available. Physical input review remains with the immersive canvas owner.

### Complete access sockets in the saved-street inspector

Run `u1-complete-access-inspector-20261216T1805PT` resumed draft #547 from
remote head `ba642fd9ce4fff4ed837097eda74ea5616b3455d`. The PR remains open and
draft on `world/tijuana-roundabouts`; its historical stacked base was not
rebased or imported. No installed-world edit, highway, shared terrain, World
Core runtime, merge or deployment occurred.

Connect, Review and Object Details retain the existing driveway as their
primary saved socket and now also list the other four connections returned by
the accepted read-only handoff: both street ends and both service-alley ends.
The list reuses the current inspector, adds no input handler and does not change
selection, placement, undo history or saved bytes. Roundabout and turning-street
approaches keep their existing single selected-approach presentation.

The first full mobile-editor replay also found a branch-head test regression:
the previous complete-connection assertion expected five sockets for the
three-arm and fork roundabouts even though those selections correctly expose
their three saved approaches. The fixture now derives the expected count from
the selected road contract, without changing generated geometry or runtime
behavior.

Changed files:

- `frontend/src/worldBuilder/panels/StreetDrivewayDetails.tsx`
- `frontend/tests/street-driveway-details.test.mjs`
- `frontend/tests/world-editor-mobile.test.mjs`
- this checkpoint

Reproduce from `frontend` on Node 24.24.0 with:

```sh
node --test --test-concurrency=1 \
  tests/{world-editor-mobile,geo-roundabouts,geo-turning-streets,sector-edit-transaction,street-access-connections,street-driveway-details,turning-street-connections}.test.mjs
node --max-old-space-size=384 --test --test-isolation=none \
  tests/geo-street-access.test.mjs
./node_modules/.bin/eslint \
  src/worldBuilder/panels/StreetDrivewayDetails.tsx \
  tests/{street-driveway-details,world-editor-mobile}.test.mjs
./node_modules/.bin/tsc -p tsconfig.app.json --noEmit --pretty false
git diff --check
```

The focused editor, junction, sector and socket run passed 79 records and the
street geometry/clearance run passed 51, with zero failures or skips. Focused
ESLint, application TypeScript and `git diff --check` passed. Evidence is
offline source and React/JSDOM only; browser WebGL, controller/touch hardware,
native driving, multiplayer, staging and the effective shared room remain
open.

World Core can use the same five stable IDs from the reopened local-street
fixture without relying on inspector order. Road Integration still owns the
real publisher receipt needed for the boundary-sector transaction. The next
independent Urban check, if that receipt remains unavailable, is keyboard and
controller focus traversal across the read-only socket list on the sequenced
immersive canvas build; physical-device acceptance remains with that owner.

### Read-only socket focus traversal

Run `u1-saved-socket-focus-20261216T1913PT` resumed draft #547 from remote
head `9806c6e77f3e49d6adc0e99f4c92c201172a3a5a`. The exact historical stacked
base remains `617515eea48194bb2dff137e5fda79773518238c`; the former #520 branch
has independently advanced to `492d0f3a6327b0ed848f37ba6d2d097706c14ab4`.
This run did not rebase, merge or import that later branch.

The reopened local-street regression now walks the same visible-control list
used by keyboard Tab containment and controller directional focus in both
Connect and Review. Every actual control is reached once, while the driveway's
four additional saved sockets remain semantic read-only rows with no focusable
descendant and no second input owner. The replay also confirms that selection,
placement, undo history and serialized layout bytes do not change.

Changed files:

- `frontend/tests/world-editor-mobile.test.mjs`
- this checkpoint

Reproduce from `frontend` on Node 24.24.0 with:

```sh
node --test --test-concurrency=1 \
  tests/{world-editor-mobile,geo-roundabouts,geo-turning-streets,sector-edit-transaction,street-access-connections,street-driveway-details,turning-street-connections}.test.mjs
node --max-old-space-size=384 --test --test-isolation=none \
  tests/geo-street-access.test.mjs
./node_modules/.bin/eslint tests/world-editor-mobile.test.mjs
./node_modules/.bin/tsc -p tsconfig.app.json --noEmit --pretty false
git diff --check
```

The junction, sector, socket and mobile-editor run passed 79 records and the
street geometry/clearance run passed 51, with zero failures or skips. Focused
ESLint, application TypeScript and `git diff --check` passed. Evidence remains
offline source, React/JSDOM and generated geometry only; browser WebGL,
physical keyboard/controller/touch hardware, native driving, multiplayer,
staging and effective-room acceptance remain open.

This closes the independent focus-traversal check without changing production
controls. Road Integration remains the next owner for a real source-bound
publisher receipt; Urban can then replay the existing boundary-sector
preview/save/reopen transaction against that exact handoff. No installed
world, highway, shared terrain, World Core runtime, merge or deployment was
changed.

### Saved parking and alley members focus their own road handoff

Run `u1-saved-access-member-selection-20261216T2310PT` resumed draft #547
from remote head `d49728e80c39c923e2322d526d664140cd350f26`. The pull request remains
open and draft on `world/tijuana-roundabouts`, with historical stacked base
`617515eea48194bb2dff137e5fda79773518238c`. No rebase, base import,
installed-world edit, highway, shared terrain, World Core runtime, merge or
deployment occurred.

Connect, Review and Object Details can now resolve the existing saved parking
aisle and rear service alley as members of their complete two-, four- or
six-lane street-access placement. Selecting the parking aisle focuses the same
stable driveway entrance as the through street. Selecting the saved rear alley
focuses its `:alley:start` connection and still lists the driveway, both street
ends and the opposite alley end as read-only sibling sockets. Parking bays and
unrelated group members do not become road connections.

The resolver continues to derive placement ownership from saved member IDs and
group membership. It does not use proximity or object order, and the operation
does not modify the project, selection identity, placement state, undo history
or serialized layout bytes. The inspector keeps one input owner and labels the
focused driveway or service-alley connection explicitly.

Changed files:

- `frontend/src/worldBuilder/generation/streetAccess.ts`
- `frontend/src/worldBuilder/panels/StreetDrivewayDetails.tsx`
- `frontend/tests/street-access-connections.test.mjs`
- `frontend/tests/street-driveway-details.test.mjs`
- `frontend/tests/world-editor-mobile.test.mjs`
- this checkpoint

Reproduce from `frontend` on Node 24.24.0:

```sh
node --test --test-concurrency=1 \
  tests/{street-access-connections,street-driveway-details,world-editor-mobile}.test.mjs
node --test --test-concurrency=1 \
  tests/{geo-roundabouts,geo-turning-streets,sector-edit-transaction,turning-street-connections}.test.mjs
./node_modules/.bin/eslint \
  src/worldBuilder/generation/streetAccess.ts \
  src/worldBuilder/panels/StreetDrivewayDetails.tsx \
  tests/{street-access-connections,street-driveway-details,world-editor-mobile}.test.mjs
./node_modules/.bin/tsc -p tsconfig.app.json --noEmit --pretty false
git diff --check
```

The two focused runs passed 37 and 45 records respectively, with zero failures
or skips. Focused ESLint, application TypeScript and `git diff --check` passed.
Evidence is offline source and React/JSDOM only; browser WebGL, physical
keyboard/controller/touch input, native driving, multiplayer, staging and the
effective shared room remain open.

World Core may use `selectedRoadAccess(layout, memberId).selectedConnection`
for the representative saved driveway or alley boundary fixture without
assuming that the through street is selected. Urban's next bounded source step
is to carry one selected service-alley member through the existing sector-local
preview/save/reopen transaction while preserving the same group and connection
IDs. A real publisher receipt remains owned by Road Integration.

### Service-alley socket across a sector-local save

Run `u1-service-alley-sector-save-20261216T2320PT` continues the exact draft
tree delivered by `u1-saved-access-member-selection-20261216T2310PT`. A
disposable `binational_practice` street-access placement now treats the saved
rear alley as an east-owned feature borrowed by the west sector while the
through street remains west-owned and borrowed east.

The east transaction renames only the selected alley, preserves the placement
group and both neighbor revisions, serializes one replacement, reopens it and
recovers the same `<alley>:alley:start` selected socket plus the complete five
connection set. The west preview sees the alley as borrowed and read-only. The
source project, global group membership and stable street/alley IDs remain
unchanged.

Changed files are `frontend/tests/sector-edit-transaction.test.mjs` and this
checkpoint. Reproduce from `frontend` on Node 24.24.0:

```sh
node --test --test-concurrency=1 tests/sector-edit-transaction.test.mjs
./node_modules/.bin/eslint tests/sector-edit-transaction.test.mjs
git diff --check
```

All 15 sector transaction records passed with zero failures or skips. Focused
ESLint and `git diff --check` passed. This is source/simulated authoring
evidence only; it is not a production publisher receipt, installed-world edit,
native residency result, multiplayer replay, staging result or physical-device
acceptance.

The full application TypeScript command was attempted but this runner killed
the process at its memory limit. This slice changes only the focused JavaScript
fixture and checkpoint; the preceding source batch passed application
TypeScript at the exact tree reused here. Exact-head checks remain required.

World Core may consume the fixture's opposite ownership pair without changing
road geometry: the west-owned through street and east-owned service alley keep
separate stable feature IDs while both sector previews retain the same neighbor
revision set. Road Integration remains the next owner for a real source-bound
publisher receipt. Urban's next independent step is the saved project action
for this alley transaction once that receipt exists; no synthetic receipt is
promoted to production acceptance.

### Saved driveway with a pass-through parking aisle

On validation parent `c117916c8a94eff3cea2981a6c6e0c3bf1b0814e`, reopening
a street kit with collision disabled on the parking aisle still offered the
driveway socket. Both the object-level and all-parts-disabled cases reproduced.
The socket resolver now checks the saved aisle's solid flag and requires at
least one collision-enabled part, matching the authored box collision rules.
The two street ends and two alley ends retain their IDs. Restoring collision
and reopening restores the original driveway ID.

This batch uses the earlier local parking-aisle patch on the current draft.
Changed files are `frontend/src/worldBuilder/generation/streetAccess.ts`,
`frontend/tests/street-access-connections.test.mjs` and this checkpoint.
From `frontend`, run:

```sh
node --test --test-concurrency=1 tests/{street-access-connections,sector-edit-transaction}.test.mjs
./node_modules/.bin/eslint src/worldBuilder/generation/streetAccess.ts tests/street-access-connections.test.mjs
```

All 32 offline tests and focused ESLint passed on Node 24.24.0. The separate
Vite inspector test `tests/street-driveway-details.test.mjs` exited 137 on
this runner. Repeating with a 192 MiB JavaScript heap exhausted that heap.
Urban's next verification is the inspector test on a runner with sufficient
memory. The production sector-save action still awaits Road Integration's
publisher receipt. Native driving, staging and device review remain open.

### Reopened service-alley endpoints

On parent `f055ea1dfc06d5b29bb32e922c6b4180d6d80f7c`, a reopened
`street-access-2` block still offered both rear alley endpoints after the
author disabled collision on the alley or every one of its parts. Both
regressions failed against the parent. The socket resolver now withdraws
the two alley endpoints independently of the street and parking aisle.
Restoring support and reopening the layout recovers the original IDs,
positions, headings and widths.

The World Core fixture is `rear-alley-support`. Its saved rear member is
`scene-street-access-2-1-15`, with endpoint suffixes `:alley:start` and
`:alley:end`. The street and parking entrance retain their three sockets.
Object Details renders the driveway with the two alley endpoints absent
and returns empty details for the disabled alley selection.

Changed files are the streetAccess generator, street-access-connections
and street-driveway-details tests, and this checkpoint. From `frontend`:

```sh
node --test --test-concurrency=1 tests/{street-access-connections,sector-edit-transaction,street-driveway-details,geo-roundabouts,geo-turning-streets}.test.mjs
./node_modules/.bin/eslint src/worldBuilder/generation/streetAccess.ts tests/{street-access-connections,street-driveway-details}.test.mjs
```

All 63 offline tests passed on Node 24.24.0, including the previously
pending Object Details render. Focused ESLint passed. Road Integration
owns the publisher receipt for the production sector-save action. Urban
can then exercise the saved alley transaction with those revisions.
Staged driving and physical-device review remain open.

### Rear alley selection when the parking aisle is unavailable

At parent `88c3a7d7b2ab99e9d3c3d83bd513d01d325c883f`, three saved-block
regressions reproduced the same issue. Removing the parking aisle, disabling
the aisle object, or disabling its parts withdrew the driveway and also hid a
supported rear alley from Connect, Review and Object Details. Selection now
uses the chosen member's own connection. Reopening the block preserves both
rear endpoints and the driveway stays unavailable until its aisle is restored.

World Core handoff for the synthetic `street-access-2` block in
`binational_practice`: east owns `scene-street-access-2-1-15`, west references
it, and the two sockets retain `:alley:start` and `:alley:end`. The focused
sector test renames the alley, saves and reopens the patch, and checks the
connections in both sector previews with the aisle enabled and disabled.

Changed files are the streetAccess selection resolver, street-access-connections,
street-driveway-details and sector-edit-transaction tests, and this checkpoint.
On Node 24.24.0 all 115 offline records and focused ESLint passed. From frontend:

```sh
node --test --test-concurrency=1 tests/{street-access-connections,sector-edit-transaction,street-driveway-details,geo-roundabouts,geo-turning-streets,geo-street-access}.test.mjs
./node_modules/.bin/eslint src/worldBuilder/generation/streetAccess.ts tests/{sector-edit-transaction,street-access-connections,street-driveway-details}.test.mjs
```

Road Integration owns the publisher receipt needed to repeat the project-save
test on a real source revision. Staging, native driving and device input remain open.

### Reopened street with collision disabled

On draft #547 at `36ea8c93045c3e5651aa0cdffe6d246afaeab279`, disabling
the through street or all its collision parts left three obsolete connections
in the saved-block editor. Both cases reproduced on the rotated four-lane kit.
The PR's actual base was `617515eea48194bb2dff137e5fda79773518238c` on
`plan/san-diego-baja-world-consolidation` (86 commits ahead, zero behind).

The street access resolver now omits the two road ends and the driveway in
these cases. World Core's synthetic handoff retains only
`scene-street-access-4-1-15:alley:start` and `scene-street-access-4-1-15:alley:end`.
Restoring the street's collision and reopening restores the original five
connections, including their IDs, positions and headings.

Changed the resolver, its saved-connection test and this checkpoint. All
117 offline tests across the six files below passed on Node 24.24.0.
Focused ESLint passed. Reproduce from `frontend`:

```sh
node --test --test-concurrency=1 tests/{street-access-connections,sector-edit-transaction,street-driveway-details,geo-roundabouts,geo-turning-streets,geo-street-access}.test.mjs
./node_modules/.bin/eslint src/worldBuilder/generation/streetAccess.ts tests/street-access-connections.test.mjs
```

Urban's next test is partial collision on an arterial with a solid median
and disabled pavement slab. Road Integration owns the source revision and
publisher receipt for the production sector-save check.

### Partial collision on a saved arterial

At parent `fba9077bcaae95c9c626c00ab6630c6e06cf643e`, the four-lane
street still offered both road ends and its driveway after the pavement slab
lost collision. Its narrow raised median remained solid. The saved-block
resolver now requires a solid box covering the standard street footprint.
Reopening the patch in the neighboring sector retains the borrowed street ID
and exposes only `scene-street-access-4-1-15:alley:start` and
`scene-street-access-4-1-15:alley:end`. Restoring the slab restores the
original handoffs even with the median disabled.

The PR targets `plan/san-diego-baja-world-consolidation`. Its live tip
was `492d0f3a` and the merge base was `617515ee`. The two revisions
had diverged by 87 urban commits and 151 base commits before this patch.
Changed streetAccess.ts, the saved connection and sector transaction tests,
and this checkpoint. The six-file command in the preceding section passed
119 offline records on Node 24.24.0. Focused ESLint passed for the resolver
and both changed tests. World Core can use the two alley IDs above in the
synthetic four-lane fixture. Urban's next case is a full-width replacement
slab vertically displaced from the saved socket. Production sector-save
verification still needs Road Integration's publisher receipt.

### Pavement elevation after a part edit

At `8f144a63831b77f73ec39e8ef627c43b6ef9c26f`, moving a full-width
slab down one metre left all five handoffs selectable after reopening.
Street connections now check the slab's top against the socket elevation
using the saved object's vertical scale. The rotated arterial fixture
checks offsets of −1 m and +1 m, two surviving rear alley IDs, and exact
restoration of all five connections when the pavement returns.

The six-file command above passed all 120 offline tests with zero skips.
Focused ESLint passed for streetAccess.ts and street-access-connections.test.mjs.
To reproduce just this case from frontend, run
`node --test --test-name-pattern='saved elevation' tests/street-access-connections.test.mjs`.
Road Integration owns the publisher receipt for the production save check.
Urban can then repeat the owner/neighbor preview on that revision.
