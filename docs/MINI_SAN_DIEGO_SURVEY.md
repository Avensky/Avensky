# Mini San Diego survey

The terrain, coastline and satellite ground texture share a north-up WGS84 footprint from 117.36°W to 116.76°W and 32.625°N to 33.00°N. Downtown at 117.163°W, 32.716°N defines the origin. East increases X and north decreases Z. The horizontal scale is 1:8. One metre of measured elevation becomes 0.28 game metres. This exaggerates relief by 2.24 times relative to horizontal distances.

| Game layer | Source and credit | Processing |
| --- | --- | --- |
| Land elevation | U.S. Geological Survey, [3D Elevation Program](https://www.usgs.gov/3d-elevation-program/about-3dep-products-services). One arc-second DEMs [n33w118](https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1/TIFF/historical/n33w118/USGS_1_n33w118_20260915.tif) and [n33w117](https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1/TIFF/historical/n33w117/USGS_1_n33w117_20260915.tif), 15 September 2026 archive. | Area-averaged to a 480 × 300 cell-centred grid, rounded to whole real metres, then bilinearly interpolated. The game cuts the sampled ground around roads and underground access. |
| Coastal water and land classification | © ESA WorldCover project 2021. Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. Zanaga et al. (2022), [ESA WorldCover 10m 2021 v200](https://doi.org/10.5281/zenodo.7254221), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). | Classified tiles N30W120 and N30W117 sampled 4 × 4 times per elevation cell. Water connected to the western ocean boundary supplies the marine fraction and shoreline. Inland reservoirs retain their surveyed elevations. |
| Ground colour | Contains modified Copernicus Sentinel data (2024). [Sentinel-2 Level-2A cloud-optimised archive](https://registry.opendata.aws/sentinel-2-l2a-cogs/), [Copernicus Sentinel legal notice](https://cds.climate.copernicus.eu/licences/ec-sentinel). | A single Sentinel-2B pass on 19 October 2024. The 11SMS and 11SNS true-colour scenes use red, green and blue bands 4, 3 and 2. The cropped, bilinearly reprojected image is 2048 × 1536 pixels. |

The source grid represents approximately 117 × 138 real metres per cell, or 14.63 × 17.28 game metres. Each imagery pixel covers approximately 27 × 27 real metres. In the native game view the image wraps over the same triangles that support the car. The satellite imagery can include buildings and streets from the acquisition date. The racing roads, buildings and scenography are authored in 3D.

The source DEM provides onshore relief. Offshore the game uses a shallow three-game-metre seabed and a zero-height water surface. A visual extension carries the open Pacific beyond the game boundary. Piers, engineered waterfront edges and narrow inlets can be smaller than the terrain or classification grid.

## Rebuild

Run this from the repository root with Python 3.11 or newer, GDAL, NumPy, SciPy and Pillow. The cache holds the two elevation rasters and two classification rasters. GDAL retrieves the portions of the two satellite rasters needed for the footprint.

```sh
python3 scripts/bake-mini-san-diego.py --cache /tmp/mini-san-diego-sources
node --test frontend/tests/mini-san-diego-geography.test.mjs
```

The script verifies SHA-256 checksums for the four source survey rasters. The immutable Sentinel scene IDs are `S2B_11SMS_20241019_0_L2A` and `S2B_11SNS_20241019_0_L2A`. Use `--only survey` or `--only imagery` to regenerate one output. The sampler and terrain renderer both use the bounds in `frontend/src/worldBuilder/generation/miniSanDiegoFrame.json`. The game ships the baked products and requires no GIS service at runtime.

## Author and inspect a racing district

The frame defines the common map origin and both distance scales. Roads take geographic control points, while scenery takes game coordinates. For another region, keep its footprint and source rasters together, project the road alignments into that frame, and call `regionalRelief` with that region’s elevation and marine-water samplers. Supply road corridors, garage openings and protected grid cuts before generating the terrain. Registered roads, race gates, destination parking, collision and scenery all use the same coordinates.

Rebuild the authored map, generate its navigation, then sync the installed map catalog from the repository root.

```sh
node scripts/build-mini-san-diego.mjs
node scripts/build-driving-map.mjs mini_san_diego
node scripts/sync-world-builder-map.mjs
node scripts/build-mini-san-diego.mjs --check
node scripts/build-driving-map.mjs mini_san_diego --check
node --test frontend/tests/mini-san-diego-{geography,roads,places}.test.mjs frontend/tests/installed-mini-san-diego-circuit.test.mjs
```

Play from Free Drive by selecting **Mini San Diego**. Choose **View street map** in the map selector or World Builder to see the circuit, its driving direction and the downtown destinations. With the frontend development server running, open `/previews/geographic-city.html?view=sunset&time=1170` to render the same map, scenery and atmosphere from a fixed camera. Built-in camera names are `market`, `curb`, `terrace`, `descent`, `gardens`, `pocket`, `shores`, `aquarium`, `campus`, `torrey`, `gliderport`, `cove`, `shoal`, `bay`, `sunset` and `east`. For another shot supply `eye=x,y,z`, `target=x,y,z` and an optional `fov`. Add `clean` for a frame without controls. The file chooser accepts the same optional city detail kit used in gameplay.

## Place scenery after cutting roads

The survey supplies the initial sites. Once road cuts and shoulders are complete, the generator seats each roadside tree on the uppermost finished land, bank or sidewalk at its trunk. It clips the collision triangles against each rotated building footprint to find the highest and lowest ground under the whole lot. The floor meets the uphill edge and a solid footing reaches below the downhill edge. Lots that exceed the district grade limit are left open. This keeps foliage and buildings in contact with the surface at La Jolla's switchbacks.

## Use the geographic camera

Choose **Mini San Diego → Open geographic camera** in Free Drive or World Builder. Open the camera panel, select a preset or enter longitude, latitude, bearing, eye height and tilt. Bearing is clockwise from true north. A bearing of 270° looks west toward the Pacific and 90° looks inland. Eye height is measured in game metres above the installed surface, including a bridge deck or bay water. **Copy view link** preserves a view for another visit. The local city art picker uses the same optional detail kit as gameplay.

For example, open `/previews/geographic-city.html?lon=-117.245&lat=32.839&bearing=270&height=8&pitch=-2&time=1170` for a westward look from La Jolla. To use another set of bounds, elevations, imagery or ocean-facing edges, follow the [city survey baking guide](CITY_SURVEY_BAKING.md).

## A day off in Mini San Diego

Free Drive should feel like having an afternoon to yourself. Shorten the travel between recognisable places, keep the curves legible at an easy pace, and give a player a reason to look around each one. New neighbourhoods should keep their own buildings, planting and street life. The Pacific and the evening sun lie west of the city. Inland ridges rise to the east.

On the La Jolla summit descent, alternate sheltered bends and open views of the water. Set homes back from the shoulder on surveyed terraces. Keep low branches clear of the driving lane and seat each trunk at the finished grade. A coastal palm avenue, a residential hillside and a wooded inland or lakeside road should have different planting. The mountain-road reference sets the standard for how rock, understory, water, road markings and rails meet at the edge of a bend.

Downtown, look at the block from the curb after a shower. Warm shop windows, signals, awnings, tree cover and places to sit give the street life at the driver's scale. Check what those same materials look like in dry daylight. Softer overcast light, wind moving the canopy and reflections on wet asphalt should describe the same weather.

For a road-height review open **Geographic camera**, select a road under **Scenic drive**, then choose **Drive this road**. The camera follows that road's installed pavement at 7 metres per second, in the right lane with a 1.36-metre eye height. Pause anywhere and copy the view link. **Light and weather** revisits the same bend at different points in the game's weather cycle. **After the rain** retains water on the pavement as the western sky brightens. **Sun shadows** follows the camera and can be toggled independently. A link such as `/previews/geographic-city.html?drive=sd-summit&metres=45&time=270` opens at rest. Review a bend from both the road and a high view, with and without the optional city art. Use the native drive camera to judge motion, geometry and sightlines.

### Coastal gardens and wildlife

Cypress Court, Sandstone Terrace and Pacific Gallery are fictional homes assembled in World Builder. Their terraces follow the game terrain. The three plans share walls and window assemblies, with different upper wings, timber screens and roof treatments.

At Glorietta Bay, open **Glorietta Bay gardens** to see planting from the road. The generator groups coastal scrub, flowers and garden rosettes along selected corridors. It checks the finished soil, road panels, structures and water before seating each plant. The living canopy and roadside planting respond to the local wind.

Open **La Jolla coast · dolphin watch** to watch a small pod surface between the kelp patches. Each plant holds to the shelf while its canopy moves with the local water mesh. These are original models in authored Pacific habitats. The beds and swim route sit outside the bay and marina. Choose **Under the kelp canopy** for a submerged view of the small school that passes between the stipes. **Let time pass** runs the native weather and water clock. An explicit time in a shared camera URL holds those conditions unless it also includes `clock=live`.

### La Jolla coast

**La Jolla Cove · sandstone beach** looks across a small north-facing pocket cut into sandstone. The local terrain interprets a feature smaller than the survey grid at game scale. Its sand and flanking ledges have collision. **La Jolla Shores · beach and surf** visits the longer sandy beach by Kellogg Park, a small lifeguard lookout, and nearshore breakers driven by the local weather. At the same spot, select **Calm Pacific** for small spilling waves or **Pacific swell** for larger sets and whitewater on the sand. **Birch Aquarium at Scripps** is an original game-scale exterior on the bluff above the Shores and Torrey Pines route.

Geographic references include the [Cove description](https://www.sandiego.gov/lifeguards/beaches/cove), [Shores description](https://www.sandiego.gov/lifeguards/beaches/shores), [Kellogg Park directions](https://aquarium.ucsd.edu/sites/default/files/2017-02/La%20Jolla%20Shores%20map2015.pdf) and [aquarium facility coordinates](https://www.sdmts.com/stephen-birch-aquarium).

**Geisel Library, UC San Diego** stands on the campus side of the Torrey Pines drive. The center of the university’s published building footprint in California State Plane Zone VI (EPSG:2230) transforms to 32.881167434° N, 117.237557602° W. The game projects that point to X −872.885 m, Z −2282.903 m and grades the foundation to the local terrain. The compressed road passes about 36 m west of the building, giving a driver a view across campus. The original game model has six stepped bands of reading-room windows above sixteen outward-leaning concrete piers. It is also available in the World Builder’s Buildings palette under Coastal landmarks. [UC San Diego GIS footprint](https://admin-enterprise-gis.ucsd.edu/server/rest/services/Hosted/GeiselLibrary/FeatureServer) · [UC San Diego architectural history](https://geisel50.ucsd.edu/about/architecture.html)

### UC San Diego to the Pacific

Select **La Jolla Shores → UC San Diego → Gliderport** under **Scenic drive**. The camera follows the northbound pavement past Birch Aquarium and the campus, turns left at a shared road junction, then follows Torrey Pines Scenic Drive west into the bluff turnout. The continuous course uses two of the map's 25 roads. The Pacific appears to the driver's left on the northbound crest and ahead on the westbound approach. The dirt turnout has a physical deck and edge rail, with a windsock driven by the local wind.

The campus, city-owned Gliderport and coast are represented at game scale. The public parking area at the [end of Torrey Pines Scenic Drive](https://www.flytorrey.com/directions/) inspired the turnout. The [Torrey Pines City Park site](https://www.sandiego.gov/sites/default/files/rfitpg.pdf) is distinct from the state natural reserve farther north.
