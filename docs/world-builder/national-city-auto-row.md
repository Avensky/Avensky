# National City · Mile of Cars

[Open the placement map](national-city-auto-row.svg) · [Compare the full showroom designs](dealerships.md) · [Try the assisted test drive](chula-vista-auto-rows.md)

This branch adds eight compact dealership lots to the default San Diego–Baja layout (`binational_practice`). Five line one continuous frontage lane near Sweetwater Road. The names, inventory and lot spacing are fictional. The [National City boulevard plan](https://www.nationalcityca.gov/home/showpublisheddocument/22233/636923025671900000#page=9) informed the continuous strip. This is a game-scale approximation of the Mile of Cars.

## Find the row

Open **World Builder → World → San Diego places → Malls & cars** on the updated world. Use **Mile of Cars map** for an overhead view. In **Dealers in this world**, choose **Harbor Motorcycles** and **Visit in 3D** for the middle of the row. This moves the editor camera. It does not move the player.

On the phone, select a dealer under **Places** or **Places & routes**. The map pans to its position and keeps your existing route. Zoom in to see all five markers. If a saved room predates the change, the directory uses its own layout and labels the earlier study sites as planned. No room is overwritten.

| Dealer | District | X | Z | Display |
| --- | --- | ---: | ---: | --- |
| Pacific Truck Center | National City | 590 | 212 | Sierra, Land Cruiser, Fortuner, CX-30 |
| National Classics | National City | 590 | 280 | 1970 Charger, Camaro, AE86, Mini |
| Harbor Motorcycles | National City | 590 | 348 | Eight street and touring bikes |
| Coastline Imports | National City | 590 | 416 | Supra, Skyline R34, BRZ, AE86 |
| South Bay Motors | National City | 590 | 484 | Land Cruiser, Fortuner, CX-30, 1970 Charger |
| Convoy Motor Works / Mesa Cycles | Kearny Mesa | 110 | −1536 | BRZ, Mini, AE86, Skyline R34 and three bikes |
| Miramar Performance | Miramar Road | 394 | −2466 | Supra, Camaro, BRZ, Skyline R34 |
| Valley Touring | Mission Valley | −30 | −746 | Camaro, CX-30, Mini, 1970 Charger |

## Entering from Sweetwater

The branch adds a 10 m wide, 112 m long sloping approach near **X 600, Z 621**. Heading northwest from Sweetwater, the approach drops to the terrain at the south end of the row. Continue north along X 548. All five sales fronts face west, on your right. South Bay Motors comes first. The gold centerline marks the frontage lane. The approach is unmarked in the game.

The approach has a solid sloped surface at 4.125% grade. Across 21 samples its upper edge meets the existing road within 5 cm. The other end disappears into the ground. The lane and forecourts follow the land triangles. Existing ground provides their collision. The lane has no new GPS edges, traffic assignments or intersections. The three northern sites still need driveway connections.

## What is in the world

Each lot has one solid 32 × 6 m sales building behind a marked service court. The display windows and doors are facade art. The open court uses the existing `repair-shop` type. Stop in the gold markings in front of the building to check service. The 28 parked catalog cars have no rigid bodies. The eleven motorcycles are original static meshes in two display groups. They have no vehicle IDs, physics or purchase actions.

The four detailed showrooms, assisted test loop, workshop demonstration and Chula Vista Center are separate editor previews. They do not change career money, titles or garage ownership. The cinema and mall parking plan still require site grading.

## Rebuild and verify

Run from the repository root with Node 24.

```sh
node scripts/build-binational-practice.mjs --check
node scripts/build-south-bay-vegetation.mjs --check
node --test frontend/tests/shopping-mall-*.test.mjs frontend/tests/south-bay-corridors.test.mjs
node scripts/planning/national_city_auto_row.mjs
```

The generator appends 37 records to 2,468 existing objects. The eight buildings and one approach consume the remaining nine units of the legacy 20,480 authored shape budget, including the private mall reservation. This count does not measure live physics bodies. Retain the existing limits. Recheck road changes and the available budget before combining this with other map drafts.

On [the placement code revision](https://github.com/Avensky/Avensky/commit/e7741afc6fe604e6d49d21fe270c7aad59adecae), [World Builder placement](https://github.com/Avensky/Avensky/actions/runs/49480160995/job/152321530459) passed all 33 mall tests, the map and vegetation rebuild checks, and South Bay and regional regressions. The [frontend job](https://github.com/Avensky/Avensky/actions/runs/49480160919/job/152321524747) passed lint and type checking. An independent comparison found the original 2,468 objects in order and unchanged. The placement generator also returned the same 37 additions against the [E Street](https://github.com/Avensky/Avensky/commit/9af006d96d3ff78d0267ae3fdb534e821e579626) and [J Street](https://github.com/Avensky/Avensky/commit/46964a2becacdb23ba06592efd1a8d1867448404) snapshots separately. Combined road changes still need a shared rebuild and review.

For release, drive both directions across the tie, check the full row at street level, stop in each repair area and verify the native service result. Inspect phone and desktop visibility, road clearance, shared-room loading and reconnects on the same staging revision. Those checks remain open.
