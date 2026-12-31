# San Diego / Baja transport backbone

Metadata checked **December 12, 2026, America/Los_Angeles**. The companion registry is `scripts/gis/sources/sd-baja-transport-sources.json`.

## Milestone contract

Build one continuous cross-border world around fixed highway, physical railway, trolley, and verified bus-street corridors. **Every verified road used by a bus is a main street**, including small branches and connecting links. Its alignment and network connections anchor buildings. Smaller streets can vary only where they do not move protected junctions, station access, or corridor reservations.

The authored **La Jolla Shores tunnel** is a fictional **road shortcut**, with explicit mode `road`. It remains a separate design branch; public-record imports must not label it as an existing official road tunnel.

This register verifies source metadata and access references. **No complete source archive or feature set has been downloaded or audited for this register.** Feed validity, actual feature counts, missing routes/stops, source-to-world accuracy, and complete geographic coverage remain open. Dates shown by a portal are recorded separately from dataset editions and geometry vintage.

## Source register

| Source | Intended use | Verified reference and material limit |
| --- | --- | --- |
| MTS static GTFS | Bus/trolley service variants and stop inventory | [Agency developer page](https://www.sdmts.com/business-center/app-developers); [ZIP endpoint](https://www.sdmts.com/google_transit_files/google_transit.zip). Inspect archive calendars and exceptions before choosing the snapshot. Shapes are service paths, not a physical track survey. |
| NCTD static GTFS | North County service and stops | [Caltrans/Cal-ITP source record](https://reports.dds.dot.ca.gov/gtfs_schedule/2026/06/226/index.html) links the [NCTD ZIP endpoint](https://lfportal.nctd.org/staticGTFS/google_transit.zip). The report concerns June 2026 and does not prove today's feed validity. |
| SanGIS/SANDAG roads | Canonical regional road graph | [Roads_All](https://geo.sandag.org/server/rest/services/Hosted/Roads_All/FeatureServer/0), [freeway ramps](https://geo.sandag.org/server/rest/services/Hosted/Roads_Freeway_Ramp/FeatureServer/0). Native EPSG:2230, US survey feet. Inspect road status: approved/recorded segments must not automatically become existing roads. |
| SANDAG rail | Physical rail corridors | [Rail_SG](https://geo.sandag.org/server/rest/services/Hosted/Rail_SG/FeatureServer/0). Native EPSG:2230; no Z. The description cites 2014–2022 imagery, so this is a basemap requiring reconciliation. |
| SANDAG transit layers | Regional cross-check of routes and stops | [Routes](https://geo.sandag.org/server/rest/services/Hosted/Transit_Routes_GTFS/FeatureServer/0), [stops](https://geo.sandag.org/server/rest/services/Hosted/Transit_Stops_GTFS/FeatureServer/0). Retain agency-qualified IDs, parent relationships, and location types. Underlying feed dates remain uninspected. |
| Caltrans highway/road layers | Highway carriageways and statewide road cross-check | [State Highway Network](https://caltrans-gis.dot.ca.gov/arcgis/rest/services/CHhighway/SHN_Postmiles/FeatureServer/0), [All Roads](https://caltrans-gis.dot.ca.gov/arcgis/rest/services/CHhighway/All_Roads/FeatureServer/0). Native EPSG:6414 and EPSG:3310 respectively. The highway catalog description references a 2022 extraction; do not equate portal edits with geometry age. |
| Caltrans transit routes | Additional service-path cross-check | [California Transit Routes](https://caltrans-gis.dot.ca.gov/arcgis/rest/services/CHrailroad/CA_Transit_Routes/FeatureServer/0). Native EPSG:3857; [catalog](https://data.ca.gov/@caltrans/california-transit-routes). No per-feed freshness audit completed. |
| INEGI/IMT/SICT RNC **2025** | Baja highways and road graph | [RNC downloads](https://www.inegi.org.mx/programas/rnc/#descargas), [official description](https://www.gob.mx/imt/red-nacional-de-caminos). Published coverage of principal streets does not establish that every bus street is present. Inspect the SHP CRS and dictionary. |
| ATTRAPI RFN **2025** | Baja physical railway lines, structures, and facilities | [Official catalog](https://www.datos.gob.mx/es/dataset/red_ferroviaria_nacional_attrapi). Catalog updated April 16, 2026; dataset edition is 2025. Nodes, yards, and cargo facilities are not interchangeable with passenger stations. |
| IMOS route records | Official acquisition path for Baja routes | [BC-IMOS-015](https://retys.bajacalifornia.gob.mx/Portal/TyS/765?perfilId=5) offers digital route traces through a fee-bearing in-person procedure. Delivered format, route/stop completeness, eligibility, and reuse rights need verification. No request or payment has been made. |
| IMPLAN / SITT maps | Reference checks for Tijuana coverage | [IMPLAN maps](https://implan.tijuana.gob.mx/mapasconsulta.aspx), [SITT map](https://sitt.tijuana.gob.mx/rutas.aspx). No precise complete route/stop download was established. The IMPLAN TDPA master-stations map must not be treated as boarding stops without metadata. |
| INEGI topography | Supplemental terrain/infrastructure reference | [1:50,000 products](https://www.inegi.org.mx/programas/topografia/50000/). Choose a sheet/edition and inspect its CRS; this does not establish survey precision or active stops. |
| USGS 3DEP | Primary U.S. terrain reference | [Products and services](https://www.usgs.gov/3d-elevation-program/about-3dep-products-services), [program](https://www.usgs.gov/3d-elevation-program/). Metadata only; no DEM downloaded. Read resolution, vertical datum, and source vintage from the selected tile. Bare-earth terrain omits bridge deck surfaces. |

SANDAG service schemas advertise a 2,000-record response limit with pagination. An importer must reconcile expected IDs/counts after pagination; a successful first response is not a completed network download. The City [roads portal](https://data.sandiego.gov/datasets/gis-roads-all/) displays November 2, 2026; its [routes](https://data.sandiego.gov/datasets/gis-transit-routes/) and [stops](https://data.sandiego.gov/datasets/gis-transit-stops/) portals display October 2, 2026. These are catalog dates.

## Coordinate and status rules

Retain each raw file, hash, native CRS, units, source feature IDs, effective dates, and terms. GTFS supplies named latitude/longitude columns in WGS84; normalized GeoJSON must use **[longitude, latitude]**. Transform projected layers explicitly and pin one metric world transform across the border. Read the actual Mexican SHP `.prj` and metadata before transformation. Native feet must not be interpreted as metres.

Preserve the project's distinct world scales: **horizontal 0.125; vertical 0.28**. Keep physical source gradients and rendered world gradients in separate fields. Under those uniform scales, the world gradient is the source gradient multiplied by **2.24**. Terrain heights alone cannot supply road or rail bridge-deck elevations; keep structural elevations and their provenance separate.

Separate built infrastructure, operating service, approved projects, historical features, and fictional design. A service line cannot establish switches or track count; a physical rail line cannot establish current passenger service. Grade separation needs explicit evidence. Keep raw source positions separate from render offsets for platforms, sidewalks, and modular assets.

Bus-to-road matching needs a connected route sequence, travel direction, road status, crossing level, and agreement with stops. **A nearest-road candidate is never automatically approved.** Frontage roads, parallel carriageways, bridges, and terminals can make the nearest segment incorrect. Ambiguity belongs in the gap ledger. Lock accepted segments and their topology before building placement; preserve existing locks when service schedules change.

## Reuse notes

[MTS terms](https://www.sdmts.com/business-center/app-developers/terms-and-conditions) grant conditional use/reproduction/redistribution rights and restrict associated agency trademarks and copyrighted materials. [SanGIS terms](https://gis.sangis.org/Documents/documents/SanGIS%20Legal%20Notice.pdf) permit redistribution with limitations; altered outputs must be identified as derived. Preserve their specific accuracy and finer-scale attribution conditions. Verify layer-specific applicability.

[INEGI terms](https://www.inegi.org.mx/inegi/terminos.html) permit adaptation and commercial use with metadata, attribution, and transformation notices preserved. RFN resource catalogs declare CC BY 4.0. Caltrans [highway](https://data.ca.gov/@caltrans/state-highway-network-postmiles) and [transit](https://data.ca.gov/@caltrans/california-transit-routes) catalogs label their datasets Creative Commons Attribution; do not extend that license to other layers without checking. NCTD and the Baja route-map/IMOS reuse terms remain unverified here.

## Implementation sequence

1. **Pin the snapshot.** Define the study boundary, crossing buffer, operator/mode inventory, and service-date window. Download selected sources, hash them, and capture metadata and rights. Keep a gap ledger.
2. **Complete the physical network.** Reconcile highways, ramps, roads, rail lines, border joins, bridges, tunnels, and built/planned status. Check direction and connectivity at crossings.
3. **Resolve service paths and stops.** Import agency-qualified GTFS entities, calendars, exceptions, and every in-scope trip/shape variant. Match bus paths to accepted road sequences and retain ambiguous segments for review.
4. **Freeze the main streets.** Protect highways, physical rail corridors, and the union of verified bus-carrying roads. Reserve unresolved known corridors. Anchor buildings and station entrances to this network.
5. **Build the usable world.** Place concrete station assets and modular bridge/tunnel structures against protected geometry, then generate smaller streets and buildings. Keep the authored La Jolla Shores road shortcut identifiable.
6. **Gate completion and updates.** Produce coverage, connectivity, stop-access, and corridor/building-conflict reports. Compare geometry/topology hashes and stage later changes as diffs.

## Gate for claiming all stops are present

Completeness is evaluated for a declared area and service window. It requires all in-scope operators/modes to be accounted for; fully paginated datasets; valid feed relationships/calendars; every active boarding stop reconciled to its agency, route, direction, access, and platform/parent structure; and every route segment either accepted or explicitly unresolved. Do not merge opposite-side stops merely because they are close. Source coordinates and any rendered offsets must both survive.

**Tijuana/Baja remains an explicit coverage gap.** No complete public GTFS or comprehensive stop-coordinate inventory was verified. IMOS's [concession requirements](https://retys.bajacalifornia.gob.mx/Portal/DescargarFichaTyS?tramiteId=787) show KMZ route submissions, but these are application records, not a public current-service feed. A future records acquisition should ask for route variants, status/effective dates, formal stop IDs/coordinates, treatment of informal boarding, CRS/accuracy, and reuse terms. No contact or paid request is authorized by this register or has been sent.

The milestone can report verified imported coverage while these gaps remain. It cannot report a complete cross-border bus/station network until the scoped coverage gate is satisfied.
