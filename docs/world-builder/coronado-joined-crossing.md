# Coronado crossing geometry checkpoint

This private build step fits the #694 geographic deck and #695 coastal
constraints into a copy of the #638 authored layout at 8936913b. The only
accepted input map blob is abe8db4a346bf45e5b47aed60a2024f8ae227f08.
The builder preserves all existing IDs and refuses locked replacements.
The output is an inactive authored-layout candidate. Keep the private
source data and generated plan outside the repository.

## Reproduce

Use Node 24 and the frontend dependencies, including Rapier 0.12.0.
Generate the compact sector bands using #695 and the bridge plan using
#694 with its old compiled bridge comparison. Supply the actual #638
collider map as WORLD. Use a fresh private destination for OUT.

```sh
node scripts/gis/fit-coronado-crossing.mjs "$WORLD" "$BRIDGE" "$SECTORS" "$OUT"
node scripts/gis/test-coronado-crossing.mjs "$WORLD" "$BRIDGE" "$SECTORS"
node scripts/gis/probe-coronado-crossing.mjs "$OUT"
```

The local route joins the existing Park and Village junction on the island
to the retained Barrio Logan approach segment 1. Four succeeding local
slabs become terrain ribbons with identical solid and visible triangles.
The eastern landing connects perpendicular to the five-lane deck. The
existing through bridge traffic tag remains two-way. Five separate guide
paths in the candidate represent three mainland-bound lanes and two
island-bound lanes. They have yet to enter the server lane graph.

The deck follows a 399.465 game m horizontal alignment. The designed
elevations are 4.55 m at the island, 16.1 m at the crest and 10.95 m at
the mainland. Each approach eases into the retained road height. The
vertical profile and approach curves are gameplay design choices fitted
to the existing geometry. The existing modeled bed supports the nine
repositioned piers. Treat elevations, tide, foundation depths and boat
clearance as provisional until the updated terrain and bathymetry exist.

## Local results

Five source, continuity, identity and failure tests passed. The existing
layout parser accepted the private copy with 30,714 shapes plus three
reserved for the mall. Maximum sampled design edge grade was 9.92%.
The WebAssembly physics screen evaluated 12,836 surface rays with zero
misses. The maximum difference from the guide surface was 0.03136 game m.
44,518 wheel rays at 1.68 m track width found continuous support, with
a maximum consecutive height difference of 0.02663 m at approximately
0.25 m spacing. A 4.6 by 1.9 m car envelope sampled at 11,680 positions
on the five guides had zero guard or parapet intersections. Sampled
surface-to-surface spacing over the southbound I-5 grid was at least
4.716 m and over the trolley track at least 7.020 m. Pier center tops
agreed with the collision surface within 1 mm and the bases reached the
current modeled bed.

The probe uses local mesh coordinates, translated and rotated like the
server. It includes nearby terrain meshes and simple solid boxes. It skips
sloped boxes, imported models and non-box parts. The vehicle envelope is
a yaw-oriented geometric sweep for barriers. Wheel samples do not model
steering limits, suspension, speed, traffic or multiplayer. The native
Rust server and phone build have not been exercised.

## Remaining integration

The #695 coastline classifies the bridge crossing and both landing centers.
This build leaves the rest of the compiled terrain, water and enlarged
river untouched. It does not install the complete revised shoreline.
Regenerate the affected terrain and verify the river mask with #693.
Refit the four directional freeway ramp branches before opening them.
The current local landing has protective rails across the unused sides.
Remove only the sections required by confirmed ramp connections.
Regenerate lanes and vegetation together and recheck route turns, grade,
edge clearances, vehicle and boat access, two-player native drives,
streaming and recovery. Three spare shapes remain. Additional geometry
needs a corresponding simplification or a sector budget solution.
Keep the shared world and saved documents intact during that work.
