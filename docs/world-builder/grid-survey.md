# Trace a street from survey to wheel contact

Select a terrain grid in World Builder and expand **Survey grid · metres**. Select a zero-based vertex. The inspector reads the authored object without changing the map. It does not load point clouds or sample the server. A two-column traffic or trail ribbon exposes the horizontal edge span and the signed rise from column 0 to column 1. Ordinary terrain has no inferred road width. Catalog lane counts are design metadata. Check actual paint and turn pockets separately.

## Reproduce one comparison

1. Pin the source tile, acquisition date, coordinate systems, units, survey classification and map revision. Record the layout object ID, vertex index, row, column and X/Y/Z. Indices may change when a ribbon is resampled.
2. Transform the horizontal position using the project's registered frame. Check a second landmark far from the origin. Translation can align one landmark while hiding a rotation, axis reversal or scale error. Do not apply a projected metre offset directly to latitude and longitude.
3. Inspect a narrow cross-section of the cloud perpendicular to the road. Separate ground, deck, curb, vegetation and water returns at the same horizontal location. Reject unsupported areas. A bare-earth raster may remove the entire bridge. Do not average two stacked roads. Record how many returns support the chosen surface and how far they are from the sample.
4. Convert heights to metres and the intended vertical datum first. A constant local origin offset is only the last step. It cannot replace a geoid transformation. Enter source height and signed offset, including zero when confirmed. Both fields are required. Changing the vertex clears the source measurement.
5. Worked example with synthetic values: 9.750 m source and −2.000 m offset give expected Y 7.750 m. An authored vertex at 8.000 m sits 0.250 m high. The sign tells you which way the model differs. It does not tell you which input is wrong.
6. Recompute the vertex from normalized coordinates u,v,w and object dimensions W,H,D. Rotate around Y using yaw in radians. X = originX + uW cos(yaw) + wD sin(yaw). Z = originZ − uW sin(yaw) + wD cos(yaw). Y = originY + vH. Check the unrounded values before judging millimetre differences.
7. At an interior sample use the actual triangle indices in terrainGrid.ts and barycentric interpolation in X/Z. Bilinear interpolation can disagree even when all four corner heights match. Repeat on both sides of every tile seam. At a bridge select the correct layer by its identity and elevation range.
8. Compare the same station in the intermediate compiler output, saved layout, rendered surface and cooked collider. Use matching revisions and a ray restricted to the intended surface. Log hit position and normal. Wheel hubs include tire radius and suspension travel, so compare the contact point to the road. Repeat after a cold stream, reverse traversal and reconnect.

## Interpret the pattern

| Observed residual | First discriminating check |
| --- | --- |
| Nearly constant across independent level sites | Compare origin subtraction, units and vertical datum at control points |
| Changes with slope | Recheck X/Z registration. A 2 m shift on a 5% grade can look like 0.10 m of height error |
| Opposite signs at left and right edges | Recheck edge order, bank, curb inclusion and centerline alignment |
| Abrupt jump at crossing | Separate upper deck, lower road and terrain before fitting |
| Seams after a pavement-only fix | Compare adjacent ground cells, shared vertices and constraints |
| Correct authored heights but floating tires | Verify installed collision digest, contact surface and rendered LOD |
| Failure only after streaming | Compare resident sectors and support before eviction |

## Review the loop

Start with Palm Avenue and a single intersecting street. Record both edges before, through and beyond each junction. Measure widths perpendicular to travel and distinguish paved span, lane widths, parking, shoulders, sidewalks and separated paths. A skewed row can overstate perpendicular width. Count lanes per direction. Record stop signs by approach, signal heads separately from street lamps, and yield entries and island footprint at confirmed roundabouts.

Follow the bikeway through crossings and park entrances. Check deck transitions on Coronado and stacked ramps on I‑5. Mark unverified controls unknown. Reserve sight lines, bicycle clearance and access before proposing trees, planting or lights. Defer house lots. Repeat the same process in another city with its own registration.

For every discrepancy record source, revision, station, surface, expected height, authored height, visual height, contact height, uncertainty, first divergent stage and next check. Keep unsupported samples open. Passing a drive does not certify survey accuracy.
