# Chula Vista Center and the San Diego auto rows

[Compare dealership plans and repair bays](dealerships.md) · [Open the site map and showroom lineup](chula-vista-auto-rows.svg) · [Browse all 22 regional mall studies](regional-mall-courts.md)

[Visit the eight compact dealerships now placed in the draft world](national-city-auto-row.md). The mall and the four full showroom studies below remain temporary previews.

## Try it in the draft

Open the San Diego–Baja world in **World Builder → World → San Diego places → Malls & cars**.

1. Pick **Chula Vista Center**. Choose **Show on map** or **View in 3D**. The outdoor walk runs between two courtyards. Bayfront Cinema, the arcade and two cafés share the upper gallery. The cinema has a marquee and ticket windows. Film screenings are still a design idea.
2. To compare sites, move the footprint 5 m at a time. Check the terrain and roads. **Reset to proposed site** returns to the original pin. **Reserve area in draft** records an empty district bounding box. Save the draft normally to retain that location. Undo reverses the reservation. Preview geometry and cars disappear when you close the panel.
3. Pick a showroom. Choose a **Building study** to compare all four designs on this lot. **Repair service** opens a workshop preview for the selected car. Select a listing to see the lineup, then inspect a car up close. Pin a dream car to come back to it while comparing lots in this panel. The pin lasts for the visit. Low detail and unavailable vehicle assets use simplified cars.
4. Start **Test drive**. Hold Accelerate, pass three blue gates and brake in the gold bay. Keyboard users can focus either pedal and hold Space or Enter. Steering follows a 126.4 m oval in a separate course preview. Each model has its own demonstration acceleration and braking. Stop within 5 m of the mark to preview the keys for that car. Overshooting requires a retry.
5. The phone map lists the current room’s dealers and proposed locations under **Places** or **Places & routes**. Selecting a place pans to the dealer or study without replacing the GPS destination. The phone does not follow unapproved local draft moves.

The 3D display is a raised editor preview. The trial uses the editor model and an assisted path. It does not run on public roads, change AVB, issue a career title or transfer a vehicle to the garage.

## Placement evidence

North is negative Z. Coordinates below are centers in game metres. Ground elevations are estimates from the installed land triangles within each rotated footprint at [f786ff7](https://github.com/Avensky/Avensky/commit/f786ff72879b2acc134aae3755ae703cfd0e4f34). The editor samples 25 surface points for display and places the review deck 0.30 m above the highest sample.

| Proposed site | Area | X | Z | Ground Y | Footprint |
| --- | --- | ---: | ---: | ---: | ---: |
| Chula Vista Center | H Street | 754.38 | 1465.23 | 3.86–8.90 | 114 × 140 m |
| Miramar Performance | Miramar Road | 394 | −2466 | 39.12–40.76 | 60 × 48 m |
| Convoy Motor Works | Kearny Mesa | 110 | −1536 | 34.57–35.52 | 60 × 48 m |
| Valley Touring | Mission Valley | −30 | −746 | 3.97–7.64 | 60 × 48 m |
| South Bay Motors | National City | 590 | 484 | 3.73–6.08 | 60 × 48 m |

The mall is turned 164.47° to line up with H Street. Its rear shop-row origin is near X 750.63, Z 1478.72. The front aisle has 24 stalls and the two rear aisles have 104 more. Two side drives link them at ground level. The ground floor has 16 units. Six more are upstairs. Both pedestrian ramps reach the cinema in the offline design check.

All five starting footprints cleared the examined road surfaces with a 10 m margin on the base map and the [#632](https://github.com/Avensky/Avensky/commit/9af006d96d3ff78d0267ae3fdb534e821e579626) and [#634](https://github.com/Avensky/Avensky/commit/46964a2becacdb23ba06592efd1a8d1867448404) snapshots. South Bay Motors now faces west on the shared strip north of the interchange. Recheck after moving a site or changing roads. This is a footprint check. It cannot certify grading, a safe driveway, service access or a GPS route.

The mall spans 5.04 m of elevation change. A preliminary west driveway tie to H Street near X 725.9, Z 1373.5 would cover about 10.8 m at approximately 1.6% grade with a proposed 6.30 m walking level. Reconcile the second entrance, grade, retaining edges, sidewalk continuity and turning clearance with the road team. The dealer buildings and Sweetwater approach use the nine remaining shapes on this branch. Leave its limits, Plaza Bonita, lane graph and live saves intact.

## From test drive to ownership

The current listings and AVB prices are fictional. For a career purchase, a server-verified test drive should qualify the specific player, listing and vehicle. A player should see the total and remaining balance, explicitly confirm the purchase, then receive one career title and a garage delivery. Retries and reconnects must never charge twice. The delivery card can record the dealer, original price and first drive. The demo result cannot authorize any of these transactions.

## References and checks

The [center directory](https://chulavistacenter.com/contact/) and [leasing plan](https://primestor.com/wp-content/uploads/2025/03/Leasing-Brochure_ChulaVistaCenter_GroundFloor_03.05.25.pdf#page=2) informed the theater and parking layout. Geographic references include [Convoy](https://www.pacifichonda.com/contact-us/), [Miramar Road](https://www.porschesandiego.com/service/contact-service/), [Mission Valley](https://www.studio.porschesandiego.com/contact-us/) and [National City's Mile of Cars](https://www.nationalcityca.gov/community/visitors/mile-of-cars). The game uses original storefronts and inventory.

Run from the repository root with Node 24.

```sh
node --test frontend/tests/shopping-mall-regional-courts.test.mjs frontend/tests/shopping-mall-retail-sites.test.mjs
node scripts/planning/chula_vista_auto_rows.mjs
```

The tests cover placement on the shared map, document validation and empty district round trips, stock removal during a trial, a successful stop for all ten cars, wrong-car and repeat handover rejection, missed returns and paused frames. Inspect the 3D assets, touch controls, routes and multiplayer behavior separately before release.
