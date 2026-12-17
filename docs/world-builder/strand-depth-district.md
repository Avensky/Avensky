# Silver Strand and bay district

This private build consumes #695 sector bands, #655 road sources, NOAA
Southern California CRM v2 and the #698 bridge checkpoint. It keeps the
existing geographic origin and scales natural land and bed heights by 1/8.
The Southern California relief grid is a historical 1 arc-second regional
model referenced to mean sea level. The raw elevation tile has integer
meter samples. Source positions and water depths carry uncertainty.

[NOAA source archive](https://www.ngdc.noaa.gov/mgg/coastal/crm/data/netcdf/southern_calif_crm_v2_netcdf.zip)
and [datum and methods](https://www.ngdc.noaa.gov/mgg/coastal/grddas06/Southern_California_CRM_v.2.pdf).
Extract socal_1as_-118_32.grd. The builder checks its digest. Retrieve
Roads_Highway.geojson per silver-strand-geographic-realignment.md.
Keep all source data and generated district files private and outside Git.

Use Python 3.12 with NumPy, SciPy and Shapely 2.1.2 plus Node 24 and
the frontend dependencies. OUT must be a new private file. CROSSING is
the private candidate exported from #698.

```sh
python scripts/gis/build-strand-district.py "$BANDS" "$ROADS" "$GRID" "$CROSSING" "$OUT"
node scripts/gis/test-strand-district.mjs "$OUT" "$CROSSING"
```

## District v3 and bypass

Keep compact coastal-plan.json beside BANDS. The compiler crops the CRM
grid in memory and checks the mapped wetland mask before accepting the
open ramps. Marine deepwater is excluded from the vegetation mask.
All dimensions below are game meters. The frame remains 1/8 scale.

The wider beach is an intentional game adjustment. The compiler keeps
the highway guide and bay side fixed, extends the Pacific side west by
up to 25 m and tapers both ends. Added area measures 18,411.55 square m.
It preserves the four 3.35 m lanes, 0.8 m painted median, 2.4 m outside
shoulders, 1.6 m buffer, 3 m bicycle trail, nine lamps and six concept
sites. Minimum margins are 5.327 m for the road and 0.734 m for the trail.
The 1,548.71 m roadway deviates up to 11.251 m from its source alignment.

The 9 m two-way downtown bypass starts at road sample 508 near Imperial
Beach, crosses the path at grade, runs straight through the portal and dives
beneath the bay. Its north end meets the sloped Horton cross street.
The first downtown feeder option overlapped trolley tracks and a second
alignment overlapped a Barrio approach. Both were discarded. The central
sag takes the road down to -22.5 m beneath older tunnel alignments.

corridor_grade.py samples a curve by distance, derives both edges and adds
eased vertical curves. It rejects overlapping ramps, folded footprints
and excessive climb. In bypass(), controls steer the curve and runs set
the available descent and ascent. Rebuild after changing either. Review
the combined grade after extra vertical offsets. The compiler subtracts
both open cuts from the terrain. Use landscapeParts(data).solids as the
fifth installSector argument. Install installBypass once per district
and call its returned disposer when leaving. Rendering and Rapier use
the same floor, wall and roof faces.

```sh
python scripts/gis/test-corridor-grade.py
python scripts/gis/review-bypass.py "$OUT" "$CROSSING" "$PRIVATE_REVIEW"
```

## Quarter-mile path test

The alignment uses two rounded tangent intersections. The straight entry
continues past the portal to station 118. Bends occupy approximately
118–354 and 1644–1922 m. Minimum sampled radius is 86.1 m. The flat race
section has a standing line at 540 m, checkers at 942.336 m and runout
to 1300 m. Both starts sit about eight meters before the line. These are
geometry markers only. No traffic or timed multiplayer event is enabled.

```sh
node scripts/gis/test-strand-path.mjs "$OUT" "$NEW_PRIVATE_LAYOUT"
```

The optional output is a replacement layout for an isolated, disposable
binational_practice draft only. Import Layout replaces the current draft.
Keep it separate from existing saves and installed maps. It contains only
the path, landing, spawns, markings, lighting strips and tunnel shell.
The district preview separately includes terrain and scenery.

The generated layout round-tripped through the native parser. It used
1,071 objects, 26,144 shapes and 77 solid meshes. All 19,358 Rapier support
probes passed with peak error 0.00405 m. Roof and spawn checks passed.
The #698 shared crossing snapshot already uses 30,714 of 30,720 shapes.
Budget and replace old geometry before integration. Full driving remains
unverified.

## December 17 private checkpoint

All four curve tests passed. The 150 terrain tiles, nine lights and 445
scenery proxies passed setup and removal. All 40,332 highway and trail
probes hit. All 3,113 border comparisons matched. Another 5,284 terrain
rays passed. The bypass measured 1,925.81 m with peak center grade 8.185%.
All 4,815 floor rays hit, maximum error 0.0041 m. Additional transition
probes measured at most 0.0205 m error. Minimum sampled headroom and
cover were 5.199 and 1.548 m respectively. The conservative plan-view
pier margin exceeded 13.71 m. Bed depth is historical and scaled.

The separate object screen narrowed 163 nearby solids to 76 envelope
candidates, including 65 old terrain pieces. No track, glass circuit or
tube part remained in that screen. This is a preliminary geometry check.
The private review also proposes an 11 m curb opening at the downtown
tie-in with the original slope retained. It never modifies the source.

Next, reconcile the eleven other candidates including the curb, cross
street, old coastal pieces, bridge rail and I-5 geometry. Preserve locks,
the enlarged river and bridge edits. Check the wider 459-ID district list.
Replace superseded sectors atomically. Complete bike crossing control,
navigation, native surface tags, park driveways, streaming and vehicle
tests in both directions on the shared draft before activation. Do not
append this isolated district to existing colliders. No deployment.
