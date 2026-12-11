# Gardens elevated turn after the ring-1 closure

**Acceptance failed on main `372cebda7f0ee3f1dd29edd617692ce8efae2dd7`.**
Closing ring-1 leaves a directed GPS turn from Gardens Approach to ring-0.
At station 8.847394 m from the start of that turn, all four vertical rays
through a synthetic 2.6 m wheelbase and 1.7 m track hit ring-1 in the
intact layout. Removing its collider from the in-memory copy changed the
nearest hits to two streets below the viaduct.

| Nearest fixed collider | Rays after closure | Distance below GPS height |
| --- | ---: | ---: |
| pavement-260 | 2 | 41.866681 m |
| city-paving-475 | 2 | 41.878682 m |

The GPS sample is at (451.345309, 41.878681, 478.844877) m. The cast
starts 0.7 m above the sample and extends 65 m downward. Upper-deck
support requires an upward-facing hit within 0.16 m of the GPS height.
The fixture reports the hit identity even when it fails that test.
It uses static offline Rapier queries. It measures neither suspension
travel nor vehicle motion.

## Reproduction and handoff

From the validation branch, with Node 24 and the frontend's locked
dependencies installed, run:

```sh
node --test frontend/tests/gardens-level-crossing.test.mjs
node frontend/tests/fixtures/gardens-level-crossing.mjs --require-support
```

The first command checks the instrument. The second prints the target
revision, map digest, wheel positions and both sets of hits, then exits 1
for the current closure. For an exact main replay, use a separate detached
checkout of the SHA above with its locked dependencies. Copy only
`gardens-level-crossing.mjs`, `gardensFootprint.mjs` and
`threeCityCollisionWorld.mjs` from the validation fixture directory to
the same relative location and run the second command.

The main replay and validation parent `35088a511630330d1abc82c3005ed97588707bc5`
matched in every report field except revision. Two main runs produced
byte-identical JSON. Map SHA-256:
`0674d0f34114d3777361a21dead12a10d71b5bbd3f83a84a36680d30a6fed277`.
All 19 focused tests passed across the new probe, footprint, closure,
deck heights and standalone validation suites. Drafts #520 (`8182e590`),
#542 (`2281462e`) and #547 (`50c443c3`) were inspected separately.

**Next owner:** roadway integration should determine whether the closure
should remove this turn from GPS or preserve upper-level support. After
that decision, repeat the strict probe and the moving Gardens replay.
