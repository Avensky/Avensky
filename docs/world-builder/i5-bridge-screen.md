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

## Paired cross sections

Use the paired report to prioritize field checks. Each 25 m sample must be
the other carriageway's nearest sample in both directions. Check that each
point lies on the expected side of the other trace. The trial matching limits
are 8–80 m between trace points and at most 13 m along either local tangent
(half a station plus rounding allowance). These are screening parameters,
not design widths. Discard endpoints. Require five or more consecutive pairs
with the same classification and no skipped station on either trace.

Both banks suggest a cut along 2,425 m and a fill along 2,025 m of the west
trace. The remaining distance is unresolved by this screen. In particular,
a missing pair does not establish level ground. Verify each potential fill
against water crossings and structures before fitting a slope or planting.

| Candidate | West trace (m) | East trace (m) |
| --- | ---: | ---: |
| fill | 1400–1550 | 1400–1550 |
| cut | 2550–2950 | 2550–2950 |
| fill | 3625–3950 | 3625–3950 |
| fill | 4750–4850 | 4750–4850 |
| fill | 4925–5025 | 4950–5050 |
| fill | 5100–5225 | 5125–5250 |
| fill | 5350–5450 | 5375–5475 |
| fill | 5500–5700 | 5525–5725 |
| cut | 6000–6250 | 6025–6275 |
| cut | 6550–7050 | 6575–7075 |
| cut | 7175–7325 | 7200–7350 |
| fill | 9750–9875 | 9775–9900 |
| fill | 10100–10200 | 10125–10225 |
| fill | 10375–10525 | 10400–10550 |
| fill | 11025–11375 | 11025–11375 |
| fill | 12425–12525 | 12425–12525 |
| fill | 12925–13025 | 12950–13050 |
| cut | 14125–14250 | 14150–14275 |
| cut | 14275–14825 | 14325–14875 |
| cut | 14900–15150 | 14925–15175 |
| cut | 15350–15550 | 15375–15575 |

## Base pavement screen

The Palm native drive job checks the pinned private collision pack on main.
It reports counts per side in 2 km bins, using the beginning station as the label.
The last bin ends at the end of its trace. No private geometry leaves the runner.

At each public survey point, sample pavement at the centre and 0.85, 3 and 6 m
to either side, normal to the local trace. Treat separate deck heights as
ambiguous. A single deck must stay within 12 cm plus 8 percent of the lateral
distance in metres. The trial thresholds screen for gaps and abrupt steps.

- `missing` means the trace centre missed base pavement.
- `multiple` means a sample encountered distinct elevations with a supported centre.
- `wheelGap` means either 0.85 m probe lacked compatible pavement.
- `limited` means the centre and wheel pair passed but a wider probe failed.
- `wide` means all seven samples passed.

A Census trace can miss the actual lane. The 25 m spacing can also skip short
gaps. Review flagged areas against authored overlays, especially the Palm
crossing. These counts cannot establish lane continuity, shoulder width, deck
clearance or a successful drive.

## Lateral check from 10 to 14 km

Check 160 stations per trace, with a 25 m window centred on each one.
Interpolate the public trace at 2.5 m station intervals. At each of eleven
cuts check the centre, both wheel offsets (0.85 m) and both edges (1.60 m).
Try constant lateral shifts in 1 m steps up to 6 m either way. Reject multiple
levels under a probe, a centre height change over 35 cm per step, or a
crossfall exceeding 8 cm plus 8 percent of lateral distance.

- **Aligned** means the original window passed.
- **Shifted** means a parallel strip passed only after a lateral shift.
- **Stacked** means no strip passed and the middle cut saw multiple elevations.
- **Interrupted** means a strip fit the middle cut but failed elsewhere.
- **Partial** means some pavement was present but no strip fit the middle cut.
- **Absent** means no middle-cut probe found base pavement within the search.

Counts cover 500 m bins. These are independent screening windows. Adjacent
windows can choose different offsets. A frontage road or ramp can still pass,
and a narrow bend can fail. Inspect route ownership and authored surfaces
before using a flag to move a lane or add pavement.

## Connected pavement review

Across each 4 km trace propagate all reachable 3.2 m strips from the first
cut, testing centres every 25 cm within 6 m of the trace. Keep the same five
support probes and height limits. Allow at most one 25 cm sideways step per
2.5 m forward. A cut with no valid strip is unsupported. A break means
strips exist on consecutive cuts but none continues the reachable path.
Resume with all valid strips after either interruption. The first supported
cut after a void starts a new path.

Report only aggregate counts. Flag 250 m intervals by starting station.
Shared boundary cuts appear in both neighboring intervals, while a broken
step belongs to the interval it ends in. Use the whole-trace totals for
counts. A clear interval can still follow a ramp or frontage road. Check
the installed surface and lane identity before editing geometry.
