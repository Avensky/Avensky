# San Diego dealership studies

[Open the four elevations and site plans](dealership-plans.svg) · [See the sites and inventory on the regional map](chula-vista-auto-rows.svg)

For the eight compact lots placed in the draft world, [see the Mile of Cars and San Diego map](national-city-auto-row.md). The full designs on this page are editor previews.

In **World Builder → World → San Diego places → Malls & cars**, pick a dealership. **Building study** switches architecture without switching lots, moving the camera to a different district or replacing that dealer’s inventory. Select a listing to put that car in the front window. Compare the same vehicle across all four buildings. **Show on map** gives an overhead view. **View in 3D** opens the full building preview.

## Four street fronts

| Local design | Showroom and proposed centerpiece | What the draft builds |
| --- | --- | --- |
| **Convoy Motor Works** · Kearny Mesa | **Tide**, a compact retro coupe with a teal body. Park a classic tuner alongside for comparison. | **Brickworks** keeps the measured 25.21 × 13.22 m bookstore at the rear. An 8 m deep, clear-front addition holds the display and reception. The new canopy picks up the tuner club’s teal trim. |
| **Miramar Performance** · Miramar Road | **Apex**, a low prototype visible from the street on a terrace. Deliver the buyer’s car in the window below. | **Sky deck** has a 24 × 18 m double-height hall, tall glass, a red frame and a raised 8 × 4.5 m platform. A catalog AE86 on the platform marks the scale of a future display-only prototype. |
| **Valley Touring** · Mission Valley | **Sol**, a long-wheelbase grand tourer with a champagne finish. Meet at the lounge, then unveil it in the gallery. | **Glass arcade** pairs two 12 m wide bays in a 24 × 20 m hall. A faceted transparent vault spans the entry. The side gallery holds the car, a counter and a seating area. |
| **South Bay Motors** · National City | **Mesa**, a sage expedition SUV with a utility rack. Let visitors compare it with the Land Cruiser and Fortuner. | **Expedition hall** keeps the measured 27.99 × 15.37 m Eco Commercial building. A new 8 m deep pavilion adds a sloping canopy, a timber screen and a wide SUV display. |

The four concept vehicles are original design proposals. The editor uses existing vehicle assets. Roof exhibits have separate IDs from sale stock. The architectural illustrations are design targets, including signage, hydraulic lifts and other proposed finishes. No prototype models, functional lifts or licensed mesh derivatives were added.

## Arrival, repair and handover

Every plan uses the existing 60 × 48 m envelope. The drawings show the local street edge at the bottom. The proposed driveways still need a road connection, elevation check and vehicle swept-path test.

- **Blue** marks the west test-drive handoff. Pin a dream car, start the assisted test and brake in the gold box after three gates. The 126.4 m oval opens as a separate exercise in the editor so the vehicle cannot run through the buildings. Returning restores the design.
- **Teal** marks the central 2.6 m walk to the 3.2 m showroom opening. The selected car sits on a 6.8 × 4.9 m plinth, clear of the entrance. Three exterior stock spaces face the visitor apron. Marked visitor spaces are east of the walk.
- **Orange** marks repair drop-off. The **Repair service** button moves the selected display car into the existing 18 × 20 m repair garage. Start the eight-second demo to see sample health rise from 40% to 100%, condition from 52% to 100%, and temperature fall by 24 °C. The east side is the proposed pickup direction. This needs turning and post-clearance checks before it becomes a drive-through route.

The preview mirrors the [server repair rates](../../avenlab-server/src/physics.rs) for an eligible stopped vehicle. In a live authored bay, the vehicle center must lie within the garage’s vertical extent and the central 10.8 × 13 m rectangle at 0.5 m/s or less (about 1.1 mph). The repair-only bay does not supply fuel or nitrous. Sample progress never changes player health, condition, money, title or garage. Existing live server rules remain authoritative.

## Reuse checklist

| Piece | Source | Treatment |
| --- | --- | --- |
| Bookstore and Eco Commercial | [Three Cities catalog](../../avenlab-server/src/assets/models/tricity-buildings.json) · [Commercial catalog](../../avenlab-server/src/assets/models/commercial-buildings.json) | Reference the catalog assets at their measured sizes. The closed wall colliders stay intact. Interior access to the rear shells is excluded. |
| Tall glass | [Editor library](../../frontend/src/worldBuilder/document/libraryCatalog.ts) · [Editor materials](../../frontend/src/worldBuilder/scene/LayoutMeshes.tsx) | The existing 12 × 4 m storefront pane supplies the transparent material. The study resizes the panes to the mullion spacing and keeps the door clear. Test reflections and damage behavior before installing permanent glass. |
| Galleria | [Mall catalog](../../avenlab-server/src/assets/models/shopping-mall.json) · [Source preparation](../../scripts/assets/prepare_shopping_mall.py) | The owned Galleria is roughly 280 × 360 m and registers as one prefab. For a later private adaptation, inspect Entrance_South, Shopfronts, Facade_Windows, Vault_Glass, Vault_Arches and Vault_Long_Ribs. The preview builds a smaller independent vault. Leave the original mall and GE02 unchanged. |
| Workshop | [Workshop catalog](../../avenlab-server/src/assets/models/garage-workshop.json) · [Garage library](../../frontend/src/worldBuilder/document/libraryCatalog.ts) | Use the existing repair-shop and selection_garage. Place the red trolley (1103), workbench (1104), parts shelf (1106) and jack (1115) along the west wall outside the service zone. |
| Vehicle display | [Vehicle catalog](../../frontend/src/worldBuilder/vehicles/vehicleCatalog.ts) | Reuse the four offers at the selected dealership. A simplified model can appear if detail settings, distance or asset access limit rendering. |

The editor holds a temporary review copy. **Reserve area in draft** saves only the parcel bounds. Architectural choices, workshop equipment, cars and sample work orders are not installed or saved. Confirm frontage, grading, geometry budget and the installed room’s shared state before any native driving or repair acceptance.

## Reproduce the drawing and tests

From the repository root with Node 24, run

```sh
node scripts/planning/dealership_plans.mjs
node --test frontend/tests/shopping-mall-dealer-buildings.test.mjs frontend/tests/shopping-mall-retail-sites.test.mjs
```

[Dimensions](../../frontend/src/worldBuilder/generation/dealerPlans.ts) feed both the [preview](../../frontend/src/worldBuilder/generation/dealerBuildings.ts) and the drawing. Car silhouettes and street elevations are schematic. Checks cover the four designs on all four lots in sales and service mode, saved document isolation, assembly bounds, catalog references, the entrance opening, stop-area clearances and repair sample limits. They do not establish a visual pass on private assets or certify native collision behavior.
