# Silver Strand regional collider fit · December 17

This is a private regional replacement candidate for the reviewed #698
snapshot. The source SHA check prevents applying that review to changed
objects. It does not modify the source, the shared map or player saves.
Open the JSON only as a separate binational_practice test draft. Import
Layout replaces the active document. Do not save it over a personal draft.

## Reproduction

Start with [the district build](strand-depth-district.md) through its
review-bypass step. Use the same Python environment and frontend
dependencies. Set PRIVATE to a new private working directory outside Git.
All outputs are created exclusively.

```sh
node scripts/gis/fit-strand-world.mjs "$CROSSING" "$OUT" "$PRIVATE_REVIEW" "$PRIVATE/base.json"
python scripts/gis/strand-cuts.py "$PRIVATE/base.json" "$PRIVATE/cuts.json"
python scripts/gis/strand-districts.py "$OUT" "$PRIVATE/cuts.json" "$PRIVATE/masks.json" "$PRIVATE/region.json"
node scripts/gis/test-strand-water.mjs "$OUT" "$PRIVATE/masks.json"
node scripts/gis/test-strand-region.mjs "$OUT" "$PRIVATE/region.json"
```

## Geometry

Five legacy Strand sections give way to the new highway and bike path.
The compact generator retains start and finish paint. It omits individual
stripe, guide band and lamp meshes from the isolated path. It samples
both edges together, using 0.145 m horizontal and 0.015 m vertical
tolerances. The northern deck clears older tunnels. The Palm Avenue
end sits at 2.43 m with an eased 205 m descent. Two bus stops shift
32 m along Palm Avenue. The Horton crossing gets an 11 m curb cut.

The terrain reduction pass keeps IDs and skips locked pieces. It tests
a 0.035 m tolerance on section samples and on the height difference
where the original and replacement triangles overlap. It affects
regional grids beyond the Strand. Dedicated approach cuts and crossing
regrades are separate from that tolerance. Review the retained slope at
E Street, where the largest local adjustment was 10.28 m, the J Street
tie-in, northern deck supports and the relocated transit stops in-game.

## Districts and water

The native editor groups are Silver Strand, Bay Link and Horton landing.
The masks file stores the more precise Coronado, Strand and Imperial Beach
coastal polygons inside a 95 m corridor, plus 122 water sectors in game
X/Z coordinates. These are game districts. The split points at Z 675
and 1550 are design choices. Two submerged sand grids were retired,
the northern grid shortened and both park footprints refitted to 20 m
squares on dry sites. New bank strips cover about 24,164 square meters.
The regional draft retains surrounding legacy landscape outside the fit.

marineIndex returns at most 24 candidate points from the nine nearby
sectors. It allocates no physics shapes. Water masks are based on the
district shoreline before the wider Sweetwater override. Verify that
override, vessel clearance, underwater depth, animation and device
performance before connecting wildlife. No wildlife is spawned here.

## Checks and holds

The candidate uses 30,525 of 30,720 shape units and 3,578 of 3,584
objects. Shape units count triangles and decorative parts as well as
physical geometry. The Rapier test built 4,310 colliders. All 42,296
support probes passed with a 0.0386 m peak vertical difference and zero
flagged clearance hits. The water test checked 58,200 triangle centers.
These are sampled local checks, not full vehicle or render tests.

Keep the candidate inactive until shared navigation, existing off-route
roads, terrain seams, district transitions, two-way driving, multiplayer
and mobile performance are verified. Six remaining object slots make
individual animal objects impractical. Use streamed visual instances.
