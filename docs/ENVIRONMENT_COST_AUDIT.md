# Environment cost and collision audit

Run from the repository root with Node 24 and the frontend dependencies installed.
The command reads source metadata and uses existing layout and renderer helpers.
It does not fetch files, inspect private assets or write layouts.

```bash
node scripts/assets/environment_cost.mjs
node --test scripts/assets/test_{environment_cost,tree_lod_audit}.mjs frontend/tests/{world-rail-runs,world-transport,geo-tree-render}.test.mjs
```

The JSON report identifies missing scenery references by piece and URL slot,
and unsupported tunnel points by piece, path, span, offset and local position.
Missing references, empty default rail or tunnel coverage, default panels
without solid boxes and unsupported samples fail the command. Per-placement
collision overrides and decorative pieces are advisory.

## Checkpoint against 6f52e9145f84e1a2e20d77ee0bcc679c7a6fa86d

On Node 24.22.3 two reports matched byte for byte. All 39 tests passed with
zero skips, including a wrong-level floor, disabled wall collision, a hidden
wall, missing LODs and a tile boundary.

One default placement per transport and highway kit asset produced 50 rail
parents and 3,455 highway guardrail panels. Every panel had a solid box.
The 3,455 instance matrices require 221,120 bytes at 16 floats each. This
excludes mesh data, buffer overhead and draw calls. Wall visibility and
collision are independent. A visible wall with collision disabled retains
its panels. The translucent editor preview is a separate rendering choice.

Of 73 tunnel assets, 47 have 51 drive paths in total. There are 2,490 active
collision triangles across the kit and 19 pieces without active faces.
All 3,006 floor probes found support within 2 cm of the authored height.
Each span is sampled at 10%, 50% and 90% along the center and one quarter
of the path width to either side. This leaves portal seams, ceiling clearance
and vehicle traversal unverified.

| Authored layout | Panels / boxes | Geographic trees | Non-solid trees | Species tiles | Unique coarse files | Declared coarse bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Lake Aster | 273 / 273 | 308 | 307 | 47 | 3 | 16,451,376 |
| American Three Cities | 1,094 / 1,094 | 309 | 307 | 176 | 7 | 40,398,988 |

The estimate selects the coarse source for every eligible tree and counts
each SHA-256 once per map. Instances of one species share a file across
96 m tiles. Actual working sets depend on visibility, availability and tier.
The manifest resolves all 84 tree references across 30 definitions.
All 246 city prop definitions share one 50,388,424-byte payload. Eleven
have no solid parts, including fences stage-prop-50 and stage-prop-51.
Among 49 city prop placements, the wheel stop stage-prop-214 at
taxi-fleet-fixture-4 has no solid part. Verify intended behavior before
using these as barriers. No map or catalog changes were made.

## Next checks

Classify image reuse by material role, sampler, UV transform and alpha
handling using synthetic fixtures alongside the [tree audit](TREE_LOD_AUDIT.md).
Manifest identity cannot establish embedded texture completeness or live
delivery. Rendered transparency, wind animation, device costs and real drives
remain unverified.

## Simulated delivery failures

Against parent `f36a240a61f308048acb05f23d9af6aaa788c607`, the same audit
now removes the first staged URL for each species and tier in turn.
`preflight` reruns the source selector with that URL unavailable.
`loadFailure` walks the existing candidate list after selection. Each
replacement reports a zero-based LOD slot and declared bytes. A null value
means the staged list is exhausted. Installed assets, portable foliage and
procedural placeholders are outside this simulation.

| Staged list | Cases | Preflight replacement | Late replacement |
| --- | ---: | ---: | ---: |
| Desktop close | 30 | 30 | 30 |
| Standard middle | 30 | 24 | 24 |
| Coarse, including touch close and low middle | 30 | 24 | 0 |

Six designs have only one reduced file. For the other 24, early removal
allows reselection of the middle file. Late failure exhausts the single
coarse URL in all 30 cases. This is a reason to exercise the next fallback
layer. Actual visibility and delivery remain unverified. The audit rejects
a reduced-tier replacement pointing back to the original high-detail URL.

Node 24.22.3 passed 43 tests with zero skips. The earlier report fields
were unchanged. Next, check portable fallback dependencies and how many
placements depend on the same staged source in each layout. No delivery
requests or browser sessions were used.

## Portable fallback and shared payloads · December 10

Parent `4c85f5eaf0735cc45b08114a4673d953d40c428e`. Run the two commands above,
then run these from the repository root with Python 3 and Pillow (tested with 13.0.0).

```sh
python3 -B scripts/assets/cutout_atlas.py
python3 -B scripts/assets/test_cutout_atlas.py
```

Each layout's `portable.payloads` groups coarse sources by digest and sorts
by affected placements. A corrupt payload can affect several URL aliases.
The earlier outage table models one URL at a time. `unserved` lists species
without a staged coarse candidate. Neither layout had any.

| All trees distant | Placements | Largest shared dependency | Matrix capacity | Matrix bytes | Geometry bytes | Triangles |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| Lake Aster | 308 | pine-2, 179 placements | 385 | 24,640 | 46,320 | 62,306 |
| American Three Cities | 309 | beech-2, 64 placements | 336 | 21,504 | 132,060 | 89,778 |

The last four columns model complete staged failure with no private replacement
and one GeographicTrees group per layout. PortableStand builds one indexed
canopy per species. TreeTile rounds each matrix allocation up to a power of
two. Geometry counts generated attribute and index arrays once per stand.
Triangles count active instances once before culling and additional passes.

Both layouts depend on the same public city-foliage.webp. The 272,360-byte
file decoded to 1024 × 1024. One RGBA8 base level would take 4,194,304 bytes.
At PortableStand's 0.30 threshold, 459,864 texels pass and 588,712 fail.
Missing, undecodable, alpha-free or uniformly passing/failing atlases fail
the separate Python check. These counts exclude mipmaps and filtering.
The procedural placeholder after atlas failure still needs rendered review.

Node 24 passed 44 tests and Python passed two. Two JSON reports matched
byte for byte. Removing the new portable fields reproduced the prior report.
No network delivery, browser, GPU or device measurements. Next, compare
mixed close/middle/distant stands against this all-distant case and check
whether neighboring tiles duplicate buffers as the camera crosses a boundary.
