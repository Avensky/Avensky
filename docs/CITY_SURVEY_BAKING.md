# Bake a real city survey

Use the same WGS84 frame for the terrain grid and ground texture. The builder reads source rasters once and exports the survey JSON and attributed WebP that the game can bundle. A new district can use different bounds, dimensions, sources and ocean edges. Map installation, drivable routes, building placement and camera authoring are separate steps.

The [Mini San Diego manifest](../scripts/city-surveys/mini-san-diego.json) is a working example. It links the same [frame](../frontend/src/worldBuilder/generation/miniSanDiegoFrame.json) used to project gameplay coordinates. Its [source notes](MINI_SAN_DIEGO_SURVEY.md) cover the original raster versions and geographic scale.

## Rebuild

Use Python 3.11 or later with GDAL's Python bindings, NumPy, SciPy and Pillow with WebP support. Run from the repository root.

```sh
python3 scripts/bake_city_survey.py \
  --config scripts/city-surveys/mini-san-diego.json \
  --cache /tmp/city-sources --output-dir /tmp/city-preview
```

Omit `--output-dir` to write the destinations specified in the manifest. Select `--only survey` or `--only imagery` to regenerate one product. A full bake prepares and validates both products before replacing existing outputs. The original `scripts/bake-mini-san-diego.py --cache /tmp/city-sources` entry point uses this same manifest.

## Author a district

1. Copy the manifest and create a frame JSON with a `bounds` array in west, south, east, north order. Point `frame` to that file. Give each product its own output path. Relative paths resolve from the manifest directory. Keep a gameplay origin and horizontal and vertical scales in the frame when wiring the region into the game. The survey stores elevations in real metres and applies no game scale.
2. Set `survey.size` and `imagery.size` to their respective column and row counts. A wide footprint typically needs more columns than rows for similarly sized ground cells. The game interpolates samples at cell centres. The first row is north.
3. Supply a credited single-band elevation mosaic in metres and ESA WorldCover v200 classification tiles. Each survey source has a local path or HTTPS URI and its expected SHA-256. Use referenced GeoTIFFs with declared coordinate systems and NoData values. The cache verifies every reused source. The imagery list takes local or HTTPS georeferenced, 8-bit RGB rasters. Use pinned scene URLs and provide the imagery description and credit. Both fields and the WGS84 bounds are embedded in the WebP.
4. Set `marineEdges` to the boundary or boundaries where water enters the region from the ocean. Supported values are `west`, `east`, `north` and `south`. An empty array keeps inland lakes and reservoirs at their surveyed elevations. The builder averages sixteen water classifications per output cell. Cells with at least two water samples form eight-neighbour components. Only components reaching a selected edge contribute to the marine fraction. Inspect the coast where a reservoir touches a selected frame edge or a narrow separation approaches grid resolution.
5. Bake to a review directory. The tool rejects uncovered or unknown classification, absent elevation where land is present, out-of-range heights and gaps in requested imagery. Elevation can be absent for a fully marine cell. Source coordinate transforms, the frame and requested dimensions align all three layers.

A Los Peñasquitos Canyon verification used the same San Diego sources with bounds `[-117.205, 32.901, -117.087, 32.967]`, an 80 × 48 survey, a 480 × 320 image and `marineEdges: []`. It yielded 3,840 measured cells ranging from 20 to 324 m. Inland water retained its class and no cell received a marine fraction. This is an authoring check. It can be reproduced by changing these manifest values, the two output names and the image description.

## Stored data and checks

Each JSON row encodes signed little-endian 16-bit elevations and one companion byte per cell. The high four bits represent marine coverage from 0 through 15. The low four bits represent the WorldCover class divided by ten for the decade classes. Low nibble 15 encodes class 95, mangroves. The original Mini San Diego includes no class 95 and retains its original byte streams.

```sh
python3 scripts/test_bake_city_survey.py
node --test frontend/tests/mini-san-diego-geography.test.mjs
cmp /tmp/city-preview/miniSanDiegoSurvey.json frontend/src/worldBuilder/generation/miniSanDiegoSurvey.json
cmp /tmp/city-preview/mini-san-diego-satellite.webp frontend/src/assets/worlds/mini-san-diego-satellite.webp
```
