# U1 street access and parking

In a draft, open **Kits → Street access and parking**. Choose the two-lane local street or a four- or six-lane arterial. Place the center at pavement height on level ground. With the magnet enabled, align either end to a matching street or the exposed end of a roundabout approach. Preview before applying. Rotate 180° to move the lot to the other side.

Each group adds 15 editable objects over a 36 m run. Reserve 4.4 m beyond the road edge for the walk and bike track on one side, and 26.8 m on the lot side. The 6.4 m entrance crosses a lowered sidewalk and a level bike track, leads between two rows of four visitor bays and opens onto the rear service alley. Divided streets keep their raised median. Enter from the adjacent carriageway.

The road uses the existing lane graph and socket rules. The outboard tracks, parking aisle and alley are physical surfaces. Automatic bicycle routing, turns into lots, conflict detection against neighboring buildings and reservation of parking spaces are outside this placement tool.

## December 10 checkpoint

Draft #547 started this pass at `979bfae`. Its merge base with #520 was `617515e`. The two subsequent base commits through `5b123eb` changed streaming and archive verification in separate files. No branch integration was performed.

The 55 existing checks passed before editing. The expanded suite passed 79 tests, including the seven roundabout layouts, lane matching, parcel regressions, save and reload, rotated Rapier surface probes and both sidewalk joins on standard one-, two- and three-lane circles. TypeScript and changed-file lint passed locally.

Run from `frontend` in Bash with Node 24 and locked dependencies.

```sh
node --test tests/geo-{roundabouts,street-detectors,street-profile-junctions,streets,turning-streets,street-surface}.test.mjs tests/world-scene-kits.test.mjs tests/road-kit.test.mjs tests/geo-street-access.test.mjs tests/park-kits.test.mjs tests/world-parcels.test.mjs tests/unified-scenic-boulevard.test.mjs
npm run typecheck
node_modules/.bin/eslint src/worldBuilder/generation/{sceneKits,streetAccess}.ts src/worldBuilder/panels/SceneKitPlacement.tsx tests/geo-street-access.test.mjs
```

Next, check adjoining lots for blocked entrances and overlapping alley footprints before placement. Test preview, cancel, undo, save and reopen on phone and controller. A rendered drive, multiplayer and physical devices remain unverified.
