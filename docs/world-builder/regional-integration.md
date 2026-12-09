# Build and verify one district at a time

Keep one regional world and stable section IDs. Start with the freeway through the selected district, its ramps, and the sockets it shares with the adjoining districts. Check the port connections in both directions. Once the road works, connect civic parcels individually, then shops and parking. Add mountain cuts and planting in neighboring groups of streaming cells last. Keep both sides of a boundary available while checking surface height, visibility, and collision handoff. A map change should preserve the legacy layouts and leave game modes on hold.

## Local feedback

With Node 24 and the frontend dependencies installed, run the following from the repository root.

```sh
AVENSKY_SEGMENT=i5-2 node --test frontend/tests/binational-segments.test.mjs
node --test frontend/tests/binational-segments.test.mjs
```

The first command checks Palm Avenue through Downtown. Other useful IDs include i5-0 (San Ysidro), i5-905-ramp, sr905 (Otay Mesa), internacional-deck (Tijuana) and 1d-playas. An unknown ID fails with the available choices. The second command checks every section and runs automatically in World Builder placement.

Both commands sample the source alignments in memory. The scoped check builds navigation for the selected section and direct neighbors and creates Rapier colliders only for the selected pavement. It checks both directions across the joins, grades and wheel support. It does not reset accounts, build the server, or regenerate maps. Two steep inside faces on 3-valle spans 26 and 27 remain flagged for correction. Inspect those before approving a drive there.

## Integration and release

After editing, also verify the generated layout and driving map, run the relevant multiplayer drives and check a streamed boundary on a phone and controller. The fast check cannot establish installed prop clearance or runtime loading behavior.

The PR workflows reuse npm downloads and compiled Cargo dependencies. The release and development builds use separate keys. Workspace builds, test outcomes, accounts, and live worlds stay out of the dependency cache. GitHub scopes caches by branch. A cold PR can still need a complete build. A new revision cancels an older run of the same workflow on that PR. Separate PRs and manual runs keep their own runs.

Compare runner timings between revisions with the same lockfiles and compiler. Check the cache restore logs, build duration, and server test totals. Environment isolation runs the full standard Rust suite once and retains all four explicit ignored scenarios and live session tests. The old job launched 25 test commands including 20 redundant filters. Removing these filters leaves five invocations. A local Node 24 check on the initial change took 0.51 seconds for i5-2 and 1.26 seconds for all 36 sections. These measurements exclude hosted setup, Rust and multiplayer.
