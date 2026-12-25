# Silver Strand and the Western Salt bikeway

This source checkpoint identifies the separate, two-way shared path on the San Diego Bay side of Silver Strand Boulevard. It preserves the two existing Palm Avenue bike movements as separate connections. It belongs to the same 1:1 San Diego–Baja world as the V52 recovery. The alignment is a surface reference for the INFRA and GEO teams. Installing a lane or fitting an interchange requires the terrain and authorized world package.

## Reproduce the source check

Run `node docs/world-builder/bayshore-bikeway/verify.mjs` from the repository root. The GeoJSON uses longitude, latitude in WGS84 degrees. The two parts stop on either side of the Cays Boulevard signal. Their 31.70 m separation needs an independently verified crossing, geometry and signal phase. The north end stops before the Five Points junction. No link crosses onto the Coronado road bridge. The ferry is a separate transfer.

Route data © OpenStreetMap contributors, via BikeTheRail, under ODbL 1.0. The clip retains part 23 and vertices 0 through 126 of part 24 of the October 31, 2026 route snapshot. Horizontal distances use the local 1:1 transform. Width and deck elevations do not appear in these source lines. [Route source](https://biketherail.org/data/trail/bayshore-bikeway.json) · [OSM attribution](https://www.openstreetmap.org/copyright) · [Regional bike map](https://www.sandag.org/BikeMap)

## Western Salt branch

From 13th Street in Imperial Beach, the trail follows a berm toward Main Street. The first dedicated bike bridge looks south over Pond 20. The second looks along the Otay River. Both use steel trusses over historic railway trestles. The general project cross-section here calls for 8 ft of asphalt and a 2 ft porous shoulder on each side. Verify each bridge seat, deck grade, water clearance and dry landings individually. One 190 ft design detail is available. Current evidence does not support applying its dimensions to the second structure. [Coastal Commission plan and exhibit](https://documents.coastal.ca.gov/reports/2008/1/Th25a-1-2008.pdf#page=35) · [Bridge detail](https://docs.sandiego.gov/councildockets_attach/2007/September/09-18-07%20Item%20S500%20Part%201%20of%203.pdf#page=31) · [Ground-level viewpoint sequence](https://www.circulatesd.org/la_punta_estuary_walk)

Keep salt grass, low shrubs and flowering alkali heath clustered on suitable berm ground. Leave the deck, shoulders, open mud and sightlines clear. Plant locations still require an art pass in the installed world. [Salt-pond habitat reference](https://repository.library.noaa.gov/view/noaa/21178/noaa_21178_DS1.pdf#page=69)

## Local source and runtime status, December 24, 2026

The local `palm-r4` generator on `binational_practice` used an assumed 3.66 m finished path width for eleven ground-supported sections. It cooked 6,568 m and held back 6,665 m of the sampled 13,233 m Strand interval. Dry ground coverage, conflicts with the modeled highway and cross slopes account for the missing distance. The Cays crossing is a separate gap. The native contact audit sampled the center, both lanes and edges 43,845 times, with zero missing or blocked samples and less than 1 cm maximum surface difference. No end-to-end cycle-controller run or staging deployment has been verified. The salt bridges are outside that cook.

In the matching private generator workspace run `node ib-bayshore-check.mjs --cooked --report` from `work/marine/free` after building `palm-r4`. Its terrain and installed world differ from the shared regional V52 recovery until coordinate, deck and runtime bindings are independently reconciled. The approved Coronado bridge scale remains 1:1. The next checks are both Palm movements, dry support at both edges, both cycle directions through Cays and the two salt-bridge landing profiles.
