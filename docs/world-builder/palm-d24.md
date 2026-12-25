# Palm Avenue • 9th to 10th • D24 measurement record

From the frontend dev server on this branch, open /previews/palm-d24.html. Use East, West, Overview and Median. Drag the slider to inspect the corridor. Toggle off Design overlay to see the sampled surface with schematic material colors. This is an isolated LayoutInstances preview. It does not replace the saved room or update the server.

## Evidence and coordinate handling

- [NOAA metadata for USGS D24](https://www.fisheries.noaa.gov/inport/item/80431) and [the original 11SMS489605 tile](https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/OPR/Projects/CA_SanDiegoCo_D24/CA_SanDiegoCo_2_D24/TIFF/USGS_OPR_CA_SanDiegoCo_D24_11SMS489605.tif). Collection window 8 November to 1 December 2024. Bare earth elevation model derived from LiDAR. No raw return classification or point density inference.
- GeoTIFF 2000 × 2000, 0.5 m pixels. NAD83(2011) UTM zone 11N, EPSG:6340. NAVD88 metres with Geoid18. The browser left the temporary download suffix. The 14,309,185 byte file covered the final TIFF block ending at byte 14,309,181. All pixels decoded and were finite. SHA-256 cf5a43900ed9018b2485b4cd02650ac2de8148852733c085de1f353c088eb742 pins the local input. No independent publisher checksum comparison.
- [Street names © OpenStreetMap contributors](https://www.openstreetmap.org/#map=17/32.583900/-117.112900). The intervening junction is Emory. Identify the three openings using local terrain relief, then inspect transverse sections on the perpendicular streets. At northing 3605204 the two near-road lows around 9th were at 489263.75 and 489281.75 m E. At 10th they were 489494.75 and 489513.25 m E. Adjacent profiles vary. Rounded control estimates at the Palm axis are (489272.5,3605167.0) and (489504.0,3605164.25). These are inferred street centers, not monuments. Allow several metres of horizontal uncertainty. The DEM does not establish legal boundaries, paint widths or current curb positions.
- E = 489272.5 + s. N = 3605167 − southShift(s) − z. X = s − 115.75. Game Z = z + southShift(s). Y = NAVD88 − 5 m for this preview only. The northing adjustment follows the measured gutter midpoint. Sections run grid north/south, approximately perpendicular. The 231.5 m east span differs from the gently bending alignment length by less than 0.03 m. The older 1:8 regional transform and V52 local offset do not apply.
- Sample raster coordinates at column 2(E−489000)−0.5 and row 2(3606000−N)−0.5. The half-pixel correction targets cell centers. Bilinear interpolation gives the input heights. Record to the millimetre for reproducibility, not as a claim of millimetre survey accuracy.

## Dimensions and interpretation

At ten midblock transects, take the median of 12 neighboring pixel columns, then locate opposing drainage lows in northing bands 3605144–151 and 3605179–187. Seven sections span 35 m and three span 35.5 m. This includes median and roadside space. Neither the 36.42 m overall concept nor its 20.1 m moving lanes measure the same thing. The displayed 44 m sample envelope includes 4 m on either side of a 36 m surface strip. These color boundaries are illustrative.

| East station m | North 8 m | Center | South 8 m |
| ---: | ---: | ---: | ---: |
| 0 | 5.526 | 5.555 | 5.670 |
| 48 | 5.666 | 5.639 | 5.858 |
| 116 | 6.217 | 6.334 | 6.355 |
| 152 | 6.741 | 7.002 | 6.815 |
| 200 | 7.533 | 7.775 | 7.546 |
| 231.5 | 8.108 | 8.348 | 8.121 |

The center profile rises 2.793 m (1.21% chord grade). The two 8 m offsets rise 2.582 and 2.451 m. The center follows a raised feature in the eastern half, so do not use that profile alone as a wheel path. The 120 m example was 111.5 m short of the requested span. Emory is roughly halfway along it.

## Mismatches and reproducible checks

The controlled comparison uses the same 59 stations for both meshes. One mesh spans three heights at offsets −17, 0 and +17 m. The other uses 37 heights at 1 m intervals across the main surface. Sample the game's actual triangle interpolator at 58 intermediate stations × 34 half-metre-offset positions. These 1,972 comparisons test reconstruction of the same DEM, not independent survey or native physics accuracy.

| Model | Mean absolute difference | 95th percentile | Largest signed miss |
| --- | ---: | ---: | ---: |
| Three heights | 10.07 cm | 20.76 cm | −27.71 cm at s=94, z=+10.5 |
| Dense | 1.33 cm | 3.55 cm | −10.20 cm at s=150, z=+1.5 |

A straight edge-to-center interpolation misses changing crossfall, drainage and median shape. The remaining peak is near the median. Inspect finer sections there before altering collision. A separate offline render revealed detached paint. Paint now samples the authored surface at triangle boundaries, with a small render bias. Protective strips have side faces. The design layer has no collision. It demonstrates a possible treatment, not a sign or current protected lane survey. The [9th Street project](https://imperialbeachca.gov/1717/9th-Street-Enhancement-Project) was completed after the flight. Obtain current curb breaklines and approach imagery before integrating the revised intersection.

Run from repository root with Python 3, Pillow, NumPy and SciPy:

    python scripts/city-surveys/palm_d24.py /path/to/USGS_OPR_CA_SanDiegoCo_D24_11SMS489605.tif
    cd frontend
    node --test tests/palm-d24.test.mjs tests/street-block-pilot.test.mjs
    npm run dev

Nine tests passed on Node 24 in an isolated copy with the local f786ff72 dependencies and pilot changes. The focused preview TypeScript check and standalone Vite build passed. The offline bundle mounted under jsdom. Local browser isolation prevented a WebGL screenshot. Separate Blender renders use the exported layout triangles and game vegetation meshes with approximate lighting and lamp fixtures. No connected turns, full intersections, authoritative wheel tests, normal-room loading, staging or phone acceptance.
