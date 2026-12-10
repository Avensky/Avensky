# A5 mountain corridor review

Offline authoring tools in `frontend/src/worldBuilder/generation/mountain/`.
Checkpoint against pipeline head `38420b5ee913751ba6e0c01e8728171cc805195a`.
Reviewed [#542 at 133584e](https://github.com/Avensky/Avensky/tree/133584e567d7faf349035363416a8d521013cbee/frontend/src/worldBuilder/roads)
and its [survey notes](https://github.com/Avensky/Avensky/blob/133584e567d7faf349035363416a8d521013cbee/docs/world-builder/san-diego-baja-highways-and-soledad.md).
No district geometry, GIS, link permissions or runtime changes.

## Handoff to the road reviewer

1. Supply ordered, closely spaced cross-sections in projected game metres.
   Keep raw survey records and transforms upstream. In the #542 frame, 0.28
   vertical divided by 0.125 horizontal multiplies source grade by 2.24.
   Never rescale an already projected path. An 8% source tangent would reach
   17.92% and exceed the 16% mountain screen.
2. A5.1 uses `terrainReader(objects)(x,z)` on the selected surface's collision
   grids. It returns the highest terrain triangle or an unsurveyed gap.
   Filter stacked surfaces beforehand. Only externally verified ground
   observations carry `kind: "measured"`, source and datum. Every candidate
   keeps its assumed `design: [x,y,z]` separate. Neither ground nor the
   approximate Soledad summit establishes a deck height.
3. A5.2 calls `contourPath(rows)` with one fixed candidate at each end.
   Alternatives should form a narrow corridor with legal transitions
   between successive rows. The minimum trapezoidal absolute correction
   is a centerline area proxy. It cannot detect gaps between samples,
   crossing roads, switchback radius or swept clearance. A blocked row
   needs evidence or a new alignment. Retain the returned samples.
4. A5.3 passes design positions plus signed bank keys to `easeProfile`.
   Choose the half-length in metres and roll limit in degrees per metre.
   Only endpoints are fixed vertically. Split at mandatory pins and review
   the joining grades. Use the resulting `path` as a candidate #542
   RoadLink.path, keeping the parallel `banks` array for edge checks.
   Check `inDescentBand` for the fictional Soledad spur (5–10% net descent,
   maximum 6° bank). Run #542's pathProfile and reviewRoadDistrict with
   verified nodes, levels, widths, deck depths and vehicle dimensions.
   Its unbanked strip checks cannot certify rolled clearances.
5. A5.4 resamples both shoulders **after** easing. For each signed paved
   half-width, give `shoulderSection` outward ground readings from zero to
   the available tie-in width. A blend gives proposed heights and separate
   cut/fill areas. It assumes level land at the far edge. Check dense samples
   against the real tie-in slope before using terrainPatch. A wall review
   reserves that width and estimates a vertical face after easing the bank
   to level. No structural sizing, placement or wall collision is implied.

## Evidence and next work

The Highland entry-lip regression is synthetic. No Highland collision
profile was present on this branch. A 0.14 m difference over 1 m needs
21% peak slope with level ends. Doubling the run brings it to 10.5%.
The Soledad fixture drops 8 m over 100 m and eases a 14% to 2% descent.
These examples establish no real road elevations.

Node 24 checks after `npm --prefix frontend ci --no-audit --no-fund`:

- `npm --prefix frontend run typecheck` passed.
- From frontend, `node --test tests/{mountain-tools,scenic-road,terrain-cuts}.test.mjs`
  passed 27/27. Adding `tests/road-physics.test.mjs` gave 30/31. The catalog
  reproduction test requires Git LFS road GLBs. Only pointer files were available.
- Independently loaded #542's roadClearance.ts and regionalRoadNetwork.ts
  from the read-only revision above. For the symmetric ±16% crest in
  mountain-tools.test.mjs, call crestIntrusion on the three raw points
  then on easeProfile(keys,10,0.1).path. Static results in metres follow.

| Synthetic probe | Wheelbase | Clearance | Sharp intrusion | Eased intrusion |
| --- | ---: | ---: | ---: | ---: |
| Low car | 2.6 | 0.10 | 0.208 | 0.014 |
| Truck | 6 | 0.30 | 0.480 | 0.07225 |

Next, sample intermediate corridor spans against the shared triangles,
check both banked wheel tracks and test tie-ins on sloping ground.
Real Highland sections and datum-checked Soledad survey samples are
outstanding. No browser, server driving, multiplayer or device evidence.
