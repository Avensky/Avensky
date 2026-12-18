# Regional mall studies

Open **World Builder → Build → Scene kits → Regional malls**. Pick a center, choose a floor and select a tenant in the directory. The gold unit is the selected destination. White marks show open entrances. On the ground plan, the rear ramp starts at the left of the site. A second ramp at the right edge of six sites connects parking directly to the first gallery. The front surface aisle runs across the bottom. Chula Vista adds two rear aisles connected along both sides.

These 22 designs are original game layouts for the remaining destinations in the 23-center register. Plaza Bonita keeps its existing site, registered prefab and [coordinated expansion](https://github.com/Avensky/Avensky/pull/630). Chula Vista Center has a [proposed H Street location and showroom map](chula-vista-auto-rows.md). The remaining designs have no assigned world coordinates. Every shop name is fictional.

[Open the visual atlas](regional-mall-atlas.svg)

## Comparing the plans

| Center | Layout | Levels | Units | Surface bays | Featured tenant |
| --- | --- | ---: | ---: | ---: | --- |
| Chula Vista Center | Twin courts | 2 | 22 | 128 | Bayfront Cinema |
| Otay Ranch Town Center | Orchard walk | 1 | 14 | 28 | Orchard Press |
| Las Americas Premium Outlets | Outlet courtyards | 1 | 24 | 32 | Border Stitch |
| Westfield UTC | Transit terraces | 2 | 22 | 28 | Torrey Table |
| Península Tijuana | Jardines en altura | 3 | 30 | 28 | Cine Mirador |
| Alameda Otay Town Center | Paseo de los portales | 1 | 16 | 28 | Café Umbral |
| Plaza Sendero Tijuana | Mercado central | 1 | 14 | 28 | Mercado Sendero |
| Fashion Valley | Palm galleries | 2 | 26 | 32 | Palm & Pleat |
| The Valley | Market square | 1 | 12 | 24 | Valley Harvest |
| Grossmont Center | Garden arcades | 1 | 13 | 28 | Mesa Books |
| Parkway Plaza | Cinema hall | 1 | 14 | 24 | Matinee West |
| Mershops North County | Summit hall | 3 | 25 | 24 | Summit Games |
| The Shoppes at Carlsbad | Coast gallery | 2 | 22 | 28 | Tide Cinema |
| Carlsbad Premium Outlets | Courts by the coast | 1 | 19 | 28 | Saltline Supply |
| Del Mar Highlands Town Center | Sunset steps | 2 | 17 | 20 | Sky Deck Café |
| One Paseo | Village lanes | 1 | 9 | 20 | Lane Editions |
| Plaza Río Tijuana | Patios del río | 1 | 13 | 28 | Río Abasto |
| Galerías Hipódromo | Terraza de cine | 2 | 20 | 24 | Cine Terraza |
| Macroplaza Insurgentes | Plaza mayor | 1 | 14 | 28 | Casa del Este |
| Paseo Chapultepec | Patio de noche | 1 | 8 | 16 | Cine Nocturno |
| Viejas Outlet Center | Creek walk | 1 | 17 | 28 | Creekside Run |
| The Forum Carlsbad | Garden forum | 1 | 12 | 24 | Garden Ceramics |

## Shorter walks to upper levels

The six designs below have two independent approaches to the first gallery. On the 0.5 m grid, the second ramp cuts the walk from the central parking crossing to Chula Vista’s cinema from 270 m to 157 m. The table compares the longest upper-level walk at each site. These are orthogonal design-path estimates.

| Center | Rear ramp only | With direct approach |
| --- | ---: | ---: |
| Chula Vista Center | 312 m | 199 m |
| Westfield UTC | 342 m | 217 m |
| Península Tijuana | 449 m | 350 m |
| Mershops North County | 407 m | 320 m |
| The Shoppes at Carlsbad | 342 m | 217 m |
| Galerías Hipódromo | 312 m | 199 m |

## Editor behavior

- Each plan generates its own walls, recessed shop openings, fixture layouts, open squares, patterned canopy or planting modules, focal feature and arrival aisle. An ordinary bay spans 12 m. Some shops span two bays. The 383 named units include eight lobby studies.
- Shop entrances are 3.2 m clear openings. The upper walk is 4 m wide with a 5.4 m rise per floor. Ramps rise along local X, with matching sloped rails and supports. Península and North County have a second returning flight. A surface aisle with 3 m stalls provides an approach study at every site.
- The editor builds one selected design at a time. Where a draft has room, use **Preview on plan** and review the site before applying. The anchor sits at the center of the rear shop row. Set Y to walking height. The local +Z side faces parking. Applying uses the existing group and undo flow. The editor checks document limits. It cannot certify site clearance, terrain, connecting roads or gameplay.
- The current regional source has 20,468 authored shape units plus three reserved private groups. Its 20,480 limit leaves nine available. The studies need 298–1,088 each. The floor directory therefore stays available in review mode. Keep all limits intact while [sector admission](https://github.com/Avensky/Avensky/issues/622) is in development.
- Full programming is still open. The outline studies do not provide operating shops, moving doors, live attractions, commissioned transit stops, towers, structured parking, underground levels or multiplayer state. The columns assume level ground. Survey actual grade and fit roads and foundations before placing any center in the shared world. Confirm the unresolved frontage for Viejas and Paseo Chapultepec.

## Verification

Run from the repository root with Node 24.

```sh
node --test frontend/tests/shopping-mall-regional-courts.test.mjs
node scripts/planning/regional_mall_atlas.mjs
```

The geometric test samples the actual support surfaces at 0.5 m spacing, with a 0.35 m obstacle margin, 1.9 m headroom and a maximum 0.06 m rise per grid step. Starting in each central parking crossing, it checks the approach, threshold and inside of each destination. A blocked shop and removed upper ramp must fail. Separate checks cover repeat placement, saved identities, reserved private groups and invalid input. The grid is an offline approximation. Native routes, vehicle access, functional activities, saves, reconnects, performance and staging still need independent evidence.

Next, grade the proposed Chula Vista Center parcel and check both entrances against the current H Street pavement and sidewalk. Keep the two entrances, fountain, upper cinema and parking approach distinct from the existing Plaza Bonita mall.
