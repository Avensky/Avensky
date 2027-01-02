# Coronado Avenue to the SR-75 approach

![I-5 outside ground relative to each mainline](i5-bridge-screen.svg)

Use python3 scripts/gis/i5-bridge-report.py for an offline screen. Recheck all inputs with /usr/bin/python3 scripts/gis/i5-bridge-screen.py CACHE --fetch using an existing writable directory, GDAL, SciPy and NumPy.

The 2025 Census San Diego County edges start at regional Z 15500 and stop near the X coordinate of the eastern end of the Logan deck guide. This is a review window, not the ramp connection. The two mainlines each have their own northward stationing. Match them spatially before comparing. West and east identify the starting trace and its outward normal, including through the turn toward Logan.

Each row gives side, distance travelled in metres, X, Z, Census edge ID, then bare earth at the trace and 24, 32 and 40 metres outward. The final four letters identify each return in order. D means [D24](https://www.fisheries.noaa.gov/inport/item/80431), C means the [county composite](https://gis.sangis.org/maps/rest/services/Public/SD_Merged_DEM/ImageServer) at a D24 void. Heights use the existing NAVD88 minus 0.765 m tie. Both raster sources and the Census archive have pinned hashes. Do not mix epochs to grade pavement.

The offline report lists runs spanning at least 100 m with all three offsets consistently higher or lower by over 0.75 m, or all within that band. The tolerance is for screening. Exclusions are incomplete. A bare-earth depression can be a channel under a bridge and a high bank can be an adjacent ramp. Check structures, pavement returns, sight lines, existing roads, lateral clearance and drainage before authoring any terrain. Use verified vegetation only. Keep structures and gores clear.

## Initial work areas

- At 1.4–1.55 km both traces suggest a raised road. Inspect the toe and drainage before reserving low grass or wildflower coverage.
- At 2.55–2.95 km and 6.525–7.075 km the banks rise consistently. Check sight lines before placing taller trees toward the crest.
- At 14.15–15.15 km verify retaining walls, adjoining streets and SR-75 structures before interpreting a cut as exposed soil.
- Keep the SR-75 connection, ramps, shoulders, water, structures and unresolved returns free of automatic planting. Check the shoulder-to-bank survey before placing roots. Use instanced approved plants with shared LOD and preserve clear space for barriers.
