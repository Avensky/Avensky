# San Diego road inventory

The [county workflow](https://github.com/Avensky/Avensky/actions/workflows/street-inventory.yml) publishes the street inventory and open decisions. Only the initial download needs network access. With Python 3.11 and Node 24 you can rerun the same steps offline from the project root.

```sh
python3 scripts/gis/logan-census.py tl_2025_06073_edges.zip --index > county.ndjson
node scripts/gis/south-bay-ground.mjs county.ndjson > south-bay.ndjson
python3 scripts/gis/verify-street-index.py county.ndjson --out-dir review
python3 scripts/gis/test_street_index.py
```

- **county.ndjson** holds the public centerlines. Each record has a Census edge ID, name, road class and longitude/latitude vertices. Only primary, secondary, local, ramp and service road classes are indexed. A single street can use many edges.
- **south-bay.ndjson** samples the estimated land elevation along each selected edge at the actual source vertices and at most 10 m apart. Each ground sample gives distance, east, estimated land height and south in local metres. This window includes roads with at least one vertex between 117.195° and 117.04° W and between 32.535° and 32.73° N. The 6% flag identifies terrain for review. Keep bridge decks and tunnels independent of that terrain.
- **review/queue.ndjson** lists open questions per edge and possible neighbors. A crossing on a map cannot authorize a GPS turn. Blank decisions mean unverified in this public import. Separate game authoring profiles and private reviews stay independent.
- **review/reviewed.ndjson** contains the evidence supplied, including partial records. **review/turns.ndjson** contains only accepted transitions. Without a decision file these start empty.

Keep corrections in your own decisions.ndjson. Run `python3 scripts/gis/verify-street-index.py --help` for the schema. Use `--reviews decisions.ndjson --out-dir pass2` with the same index. Add `--strict` to reject remaining unknowns on a reviewed subset. Existing output directories stay intact. Scripts never modify the installed world.

## Sources

[2025 US Census TIGER/Line San Diego County edges](https://www2.census.gov/geo/tiger/TIGER2025/EDGES/tl_2025_06073_edges.zip), USGS 3DEP, Copernicus DEM GLO-90 (© DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018, provided under COPERNICUS by the European Union and ESA) and marine fractions from modified Copernicus Sentinel data, ESA WorldCover project 2021, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The Avensky regional relief sampler interpolates the surveys and estimates the narrow Silver Strand sandbar.
