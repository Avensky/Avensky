# Environment cost and collision audit

Run from the repository root with Node 24 and the frontend dependencies installed.
The command reads source metadata and uses existing layout and renderer helpers.
It does not fetch files, inspect private assets or write layouts.

```bash
node scripts/assets/environment_cost.mjs
node --test scripts/assets/test_{environment_cost,tree_lod_audit,canopy_lifetime}.mjs frontend/tests/{world-rail-runs,world-transport,geo-tree-render}.test.mjs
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

## Mixed canopy detail at tile boundaries · December 10

Parent `c2434ec7ac787377726223e08a3b0e4c6b8e25d4`. Run
`node scripts/assets/canopy_crossing.mjs` alongside the environment audit.
Two synthetic camera paths cross x = 192 and x = −480 and return, with
seven samples each. Each uses one group in authored order and assumes all
model sources fail but the foliage atlas loads. The probe uses nearestTrees,
including its retention bonus, and mirrors GeographicTrees' 2 m update
threshold and tier limits. These are layout-local samples, not drive paths.

| Layout and mode | Peak matrix bytes | Peak geometry bytes | Repeated geometry bytes at peak | Peak triangles |
| --- | ---: | ---: | ---: | ---: |
| Lake Aster desktop | 28,480 | 387,456 | 0 | 98,402 |
| Lake Aster touch | 26,176 | 309,216 | 131,448 | 74,722 |
| Lake Aster low | 25,408 | 177,768 | 0 | 68,514 |
| American Three Cities desktop | 22,144 | 438,204 | 0 | 94,026 |
| American Three Cities touch | 21,696 | 260,148 | 0 | 90,810 |
| American Three Cities low | 21,632 | 217,452 | 0 | 90,466 |

At the first Lake Aster touch sample, 55 species/tier/tile combinations
use seven portable batches. Spatial boundaries alone do not duplicate
portable geometry. Touch uses separate near and middle components with
the same middle detail. The repeated bytes match by species, level and
SHA-256 over attribute and index formats and contents. Sharing those
immutable arrays could reduce 309,216 bytes to 177,768 at that sample.
Instance matrices, wind state and selection owners remain independent.
No renderer change or realized device saving is claimed.

Node 24.22.3 passed 47 tests with zero skips using the command above.
The environment report matched the parent byte for byte. The crossing
report repeated identically. The catalog audit and atlas check passed,
as did both Python tests. No private data, network delivery, browser or
hardware tests. Next, model overlapping group lifetimes and safe disposal
before recommending a cache across streamed groups.

## Overlapping canopy owners · December 10

Parent `0be04a085e405801d455d65f69c520f062c683e9`. Run
`node scripts/assets/canopy_lifetime.mjs` to split the same layouts at
the probe boundaries. The west and east groups independently select detail
at a fixed eye on the boundary. Load west, load east, unload west, reload
west, unload east and unload west. This synthetic split allows both groups
their own near-tree budget, so compare the two ownership strategies within
each row. These groups do not represent installed sector boundaries.

| Both groups loaded | Per-component geometry bytes | Shared geometry bytes | Independent matrix bytes | Created / disposed across replay |
| --- | ---: | ---: | ---: | ---: |
| Lake Aster desktop | 728,592 | 387,456 | 31,744 | 10 / 10 |
| Lake Aster touch | 598,632 | 177,768 | 28,800 | 6 / 6 |
| Lake Aster low | 335,736 | 177,768 | 27,840 | 6 / 6 |
| American Three Cities desktop | 579,900 | 438,204 | 24,128 | 18 / 18 |
| American Three Cities touch | 359,148 | 260,148 | 23,744 | 14 / 14 |
| American Three Cities low | 316,452 | 217,452 | 23,680 | 13 / 13 |

The offline pool keys geometry by species, level and buffer digest. Each
step verifies every resident owner's arrays against an independent build
and observes Three.js disposal events. No geometry survives final release.
Instance matrices are counted separately. Counts exclude audit scratch
buffers, material state, textures, driver memory and GPU lifetime.

All 50 Node tests and both Python tests passed without skips. The environment
and crossing CLI reports retained exact parity and the lifetime report
repeated byte for byte. Runtime ownership is unchanged. Next, test replacing
one group's fallback as higher detail arrives while another group still
depends on it, including late failures. Browser mount order and device costs
remain unverified.

## Foliage delivery during group changes · December 10

Parent `21ac0e88e774ee2fd61332d4d0f38b1683cad6fa`. Run
`node scripts/assets/canopy_lifetime.mjs --delivery` for the same two
synthetic groups. The first shared canopy gets a successful west replacement
and a failed east replacement. East retries, unloads and returns. The new
request succeeds before the old failure arrives. A request is tied to
one stand and mount. A late callback cannot affect a newer owner.

The report counts portable trees as `instances` and simulated replacements
as `servedInstances`. The sum measures coverage. Replacement cost is unknown.
The table compares both groups before delivery and after the late failure.

| Layout and mode | Replaced trees | Shared portable geometry bytes before → after | Portable matrix bytes before → after |
| --- | ---: | ---: | ---: |
| Lake Aster desktop | 5 | 387,456 → 282,612 | 31,744 → 31,360 |
| Lake Aster touch | 8 | 177,768 → 177,768 | 28,800 → 28,032 |
| Lake Aster low | 5 | 177,768 → 112,044 | 27,840 → 27,456 |
| American Three Cities desktop | 4 | 438,204 → 395,508 | 24,128 → 23,808 |
| American Three Cities touch | 58 | 260,148 → 240,348 | 23,744 → 19,392 |
| American Three Cities low | 59 | 217,452 → 197,652 | 23,680 → 19,328 |

In all six probes the east failure retained the shared geometry. Lake Aster
touch still needed the same spruce buffer for other stands after both
selected stands were replaced. All buffers were released on teardown.

All 54 Node tests above and both Python atlas tests passed. The three previous
reports matched the parent byte for byte. The delivery report repeated
identically. The source audit found 3,455 guardrail panels with boxes, zero
gaps in 3,006 tunnel samples and no missing manifest references. The 19
pass-through tunnel pieces and 11 city props still require intent review.
No runtime, network, browser or hardware behavior was tested. Next, cover
partial visibility when the shared atlas fails during a pending replacement.

## Foliage atlas interruption · December 10

Parent `29b8f4216a3889f72ecf7f4c9c2c924a7b09d5ec`. Run
`node scripts/assets/canopy_lifetime.mjs --atlas-outage`. This offline
scenario forces a shared atlas failure after the west replacement arrives,
while the east request is pending. It then remounts east, completes a
replacement during the outage and explicitly simulates atlas recovery.
The renderer's ScenicProps branch supplies the procedural placeholder.
The simulation does not establish actual visibility or automatic retry.

| First failed atlas frame | Served | Procedural | Of those procedural, awaiting a model |
| --- | ---: | ---: | ---: |
| Lake Aster desktop / touch / low | 3 | 305 | 2 / 5 / 2 |
| American Three Cities desktop | 1 | 308 | 3 |
| American Three Cities touch | 3 | 306 | 55 |
| American Three Cities low | 3 | 306 | 56 |

Add `servedInstances`, `placeholderInstances` and portable `instances`
for total coverage. Pending requests overlap that total. Buffer counters
include only the portable path. The atlas outage released all portable
geometry in these probes. Only owners still requiring it reacquired it.
A stale callback changed no coverage. The public atlas had 459,864 of
1,048,576 base texels pass the 0.30 cutoff.

All 57 Node tests passed individually by file with `--test-isolation=none`
after an isolated subprocess exited early. Both Python tests passed.
The four previous reports matched the parent byte for byte and the new
probe repeated exactly. No private files, live assets or runtime changes.
Next, separate expected pass-through trim from unresolved collision
coverage on the tunnel and city prop lists. Device cost remains open.

### Collision defaults and placement overrides (base cd47883)

Run `node scripts/assets/pass_through.mjs` from the root. Inspect
`catalog` for default pass-through pieces and `placements` for exceptions
and disabled geometry in Lake Aster and American Three Cities. The exit
status flags changes in effective solidity, lost wall or roof roles, a drivable tunnel without
active floor triangles or a default tunnel unexpectedly lacking collision.
Use environment_cost for actual pavement sample coverage.

All 19 pass-through tunnel pieces explicitly disable solidity and have
no driving paths. All 11 pass-through prop definitions have zero source
parts. The editor supplies a disabled box for each. Only one such prop
was placed in the two layouts. The American Three Cities Wheel Stop
(`taxi-fleet-fixture-4`, `stage-prop-214`) follows the decorative default.
No tunnel placements were present. There were zero overrides affecting
solidity. These checks establish configuration only. The wheel stop
cannot be counted as a vehicle barrier based on its label.

Two report runs matched byte for byte. Node 24 passed 61 tests, running
`node --test-isolation=none --test <file>` separately for scripts/assets
test_pass_through, test_environment_cost, test_tree_lod_audit and
test_canopy_lifetime plus frontend world-rail-runs, world-transport and
geo-tree-render. `python3 -B scripts/assets/test_cutout_atlas.py` passed
both tests. Synthetic placements exercised wall and roof loss with
active pavement. Next, compare these findings against authored tunnel
placements when available. Visual and device validation remain open.

### Saved tunnel placements and joints (base 691910b)

Run `node scripts/assets/authored_tunnels.mjs` from the root. It scans
committed block collider JSON with authored layouts and reports invalid
model revisions, placement overrides and the maximum distance between
corresponding corners at each expected summitSpine joint. The three
reviewed routes include the viaduct entry, the reversed ascent and
deck zero of the Summit Crossing underpass. The audit checks those
explicit connections even when pieces move apart. A missing member,
inactive floor or gap over 0.0001 m fails the check. This tolerance
matches the offline socket tests.

Across 20 layouts, Alpine Circuit and Regional Drive each had four
tunnel placements. Summit Crossing had five. Together the 13 placements
had 14 paths and 1,046 enabled collision triangles. All 13 joints passed.
The one decorative Wheel Stop remained unchanged. The scenery inventory
had no missing URL slots and the rail audit found 3,455 boxes for 3,455
default highway panels. Embedded textures in private models, live
delivery, wheel contact, headroom and device performance remain unverified.

Node 24.22.3 passed 65 tests with zero skips. Both atlas tests passed.
The new report repeated byte for byte and the four prior reports matched
the baseline. Synthetic faults included moved, reversed and resized bores,
lost floors and walls, stale revisions and invalid masks.

```bash
node --test --test-concurrency=1 scripts/assets/test_{authored_tunnels,environment_cost,tree_lod_audit,canopy_lifetime,pass_through}.mjs frontend/tests/{world-rail-runs,world-transport,geo-tree-render}.test.mjs
python3 -B scripts/assets/test_cutout_atlas.py
```

Next, trace the active tunnel LOD files to the delivery inventory and
count unique declared bytes by route, including failure of a shared file.

### Tunnel detail inventory and shared failures (base 26478442a0bf61be062fd3c885eecdf50b801792)

Run `node scripts/assets/tunnel_delivery.mjs` from the repository root.
All 13 saved placements reference LOD 0 in the local Structures kit.
The staging world inventory declares no sizes for those four members.
The default report lists them under `missingSizes` and returns null for
incomplete byte totals. This does not indicate a broken network delivery.

For a strict offline check, pass `--inventory metadata.json` with an array
of public catalog URL, SHA-256 and size records. Each row needs `url`
(`local:` followed by the transport ID), `sha256` (lowercase hex matching
LOD 0) and `size` (positive integer bytes). The tool reads metadata only.
An incomplete inventory returns status 1. Stale revisions, conflicting
sizes and duplicate URLs fail. Bytes count distinct digests over the
whole route. A file failure is scoped to a single local member because
the transport loader shares each installed blob across placements.

| Route | Placements | Members | Structural proxy triangles | Active collision triangles |
| --- | ---: | ---: | ---: | ---: |
| Alpine Circuit | 4 | 3 | 602 | 284 |
| Regional Drive | 4 | 3 | 602 | 284 |
| Summit Crossing | 5 | 4 | 796 | 478 |
| Combined | 13 | 4 | 2,000 | 1,046 |

Losing the shared entrance member affects the descent and ascent on all
three routes. Together their fallback meshes have 1,428 triangles and
their collision surfaces retain 672. Counts include repeated placements.
The audit uses the renderer's lining generator and visibility masks.
It excludes camera selection, draw calls, actual private model bytes,
embedded textures and GPU or device measurements.

Add `scripts/assets/test_tunnel_delivery.mjs` to the preceding Node
command. All 70 Node tests and both Python tests passed. Two reports
matched byte for byte and five earlier reports matched their baselines.
A synthetic four-member inventory passed. Removing the underpass entry
failed strict mode while retaining complete costs for the other routes.

Next, probe fallback lining gaps at the measured portal joints. Existing
socket tests measure deck edges and do not cover the visual shoulders.

### Visible lining at covered joints (base 14b475bdca255fa3050fe950f9c03ff28f9e6f6f)

Run `node scripts/assets/tunnel_lining.mjs`. After checking the saved
socket and collision revisions, the tool transforms the structural
fallback triangles using the authored scale, heading and translation.
It compares two sections 1 cm either side of each covered joint in one
travel frame, including the reversed ascent. Horizontal probes measure
both walls. Vertical probes measure the surfaces above and below the
two lanes and both shoulders at offsets of 3 m and 9.3 m from center.
Missing hits or differences over 0.1 mm fail the command.

All 90 pairs across nine joints passed. The largest difference was
0.045 mm using the offline geometry before GPU buffer conversion.
A synthetic 10% taller bore preserved the deck sockets but exposed
440 mm roof steps and 16 mm curb steps at both ends. Lowering the roof
below the sample height produced eight missing upward hits. A rotated
copy of the complete spine passed. These samples do not establish
continuous coverage, physical shoulder support or vehicle clearance.

Add `scripts/assets/test_tunnel_lining.mjs` to the 70-test command above.
All 75 Node and two Python tests passed. The lining report repeated
byte for byte and the delivery report stayed unchanged. No private
geometry, renderer or device was used. Next, check guardrail placement
overrides across saved layouts and separate deliberate visual-only runs
from lost collision coverage.

### Saved guardrail overrides (base c46c47da6ba2d1642955cef3e03927b071e847e5)

Run `node scripts/assets/guardrail_placements.mjs`. The report compares
emitted rails by parent and panel ID with a visibility-enabled copy of
each complete layout. This retains Summit's legacy shoulder replacements.
Hidden walls, disabled wall collision and disabled object collision have
separate counts. The check rejects missing or extra panels, stale output
against a mask, and lost or collapsed box sections including partial bends.
An explicit override records saved configuration without inferring intent.

Across 20 saved layouts, 14 contained rails. All 14,764 panels had a box,
including 920 on Summit Crossing. No overrides were present. The summed
matrix payload was 944,896 bytes across layouts, excluding GPU overhead.
This checks generated editor geometry before damage. It cannot establish
runtime server parity, box alignment or continuous impact protection.

The report repeated byte for byte under Node 24.22.3. Five new tests
include synthetic mask, stale output, missing identity and partial coverage
cases. All 80 Node tests and two Python tests passed. Reproduce from root.

```bash
node --test --test-concurrency=1 scripts/assets/test_{authored_tunnels,environment_cost,tree_lod_audit,canopy_lifetime,pass_through,tunnel_delivery,tunnel_lining,guardrail_placements}.mjs frontend/tests/{world-rail-runs,world-transport,geo-tree-render}.test.mjs
python3 -B scripts/assets/test_cutout_atlas.py
```

Next, check displaced boxes against the authored panel frame. A shifted
box with positive dimensions still passes this count and identity audit.

### Guardrail box placement (base e778d14464a7b600218b59e6590881ed95ffc428)

The same command now checks eight world-space corners per box against
the catalog section at the saved placement, with a 0.1 mm tolerance.
It uses the source panel rise and assigns each bend section a separate
box. Single-box unsplit excavation rails count under `legacy` and have
no independent alignment check. None occurred in the 20 layouts.

All 14,764 visible panel boxes matched the editor templates, including
7,557 with nonzero rise. This checks consistency within the editor.
A shared error in the template or fitted path can still pass. A rotated
synthetic bend with one shifted section reported 60 mm error. A stale
fitted panel with a 30 mm sideways shift and 80 mm rise change reported
50 mm maximum corner error. Both faults retained the panel counts.

The preceding commands passed 83 Node tests and two Python tests.
The report repeated byte for byte. No browser or physical contact test.
Next, check the emitted rail IDs and solid masks against an independent
server export, with special attention to prefix-based bridge replacements.

### Editor and server guardrail comparison (base 75553596d7e385519ce8ddab5178c728acd562b7)

Run from the repository root with Node 24.22.3, frontend dependencies,
stable Cargo, the server's locked dependencies cached locally and
directory symlinks available. The comparison runs one Rust test in a
temporary project. It uses the server's own rail expansion and never
starts a game server. The JSON report lists discrepancies by layout and
rail ID. A mismatch, duplicate identity or incomplete export fails the run.

```bash
CARGO_PROFILE_TEST_DEBUG=0 CARGO_PROFILE_TEST_CODEGEN_UNITS=16 CARGO_INCREMENTAL=0 node scripts/assets/guardrail_parity.mjs
node --test scripts/assets/test_guardrail_parity.mjs
```

Across 20 saved layouts, all 16,369 records agreed on ID, piece, solid
flag and number of solid boxes. The 14,820 active records include 14,764
highway panels and 56 downtown barriers. The server keeps 1,549 compact
parents inactive to preserve indices. The audit accounts for those parents
separately from the panels that replace them.

Five extra synthetic cases cover Summit Crossing. A matching embedded
prefix kept 134 editable shoulder panels plus 65 fitted panels. An unrelated
prefix retained all 199 fitted panels. Hidden walls emitted none. Both
visual-only variants emitted 199 panels with collision disabled.

Two Rust exports matched byte for byte. The expanded Node suite passed
87 tests. Both Python
atlas tests passed. The catalog audit found no gaps at 3,006 tunnel floor
probes. The four tunnel file sizes remain unavailable. The coastal budget
still leaves 280,960 bytes against a smallest registered tree of 5,142,280
bytes. These are metadata and offline checks. No texture downloads, GPU
timings, server impacts or physical-device tests.

Next, compare the actual editor and Rust collision box transforms. Matching
identities and counts cannot rule out a shifted, tilted or resized box.

### Guardrail collision geometry (base 782b4648d25ce5f14d9daeae1dea66bde44a856e)

Repeat the preceding parity command. After expanding each layout, the
test now isolates the metal objects and calls `AuthoredLayout::spawn`
at zero origin with all interaction groups. It reads each Rapier cuboid
or graded convex hull through its parent body index. The report compares
the eight transformed vertices to editor box corners without assuming
vertex order. Missing and extra colliders fail separately. The offline
threshold is 1 mm to allow for 32-bit transforms out to about 3 km.

Across 20 saved layouts the audit compared 14,820 boxes (118,560
corners). The largest measured discrepancy was 0.3564 mm in Mini San
Diego. Harbor Loop had 717 boxes and a maximum discrepancy of 0.0501 mm
rounded up. No inactive parent produced a collider. The five synthetic
cases added 532 boxes and no mismatches. A deliberately shifted 60 mm
beam, a duplicated corner and missing or extra boxes failed as expected.

The expanded suite passed 88 Node tests and two Python tests. The Rust
test used only local source and cached dependencies. This checks isolated
static geometry before damage. It does not establish continuous coverage
between panels, streaming behavior, impact response or device performance.

Next, measure adjoining fitted panel ends within each authored run.
Preserve intentional openings between separate runs and distinguish
visual seams from collision gaps. Tunnel byte sizes remain unverified.

### Adjoining guardrail ends (base abbcb2e2e17c2acf998211c3ace64b4904113ee6)

Run `node scripts/assets/guardrail_joints.mjs` and
`node --test scripts/assets/test_guardrail_joints.mjs` from the root.
The audit reconstructs profile run boundaries from scaled stations.
It measures the offset between nominal panel ends independently of
the separation between solid beams. Face normals and edge cross products
test the graded boxes for a separating plane. The largest projected gap
is a lower bound on distance. Either metric over 1 mm fails the audit.

Of 20 saved layouts, 11 had internal joints. Across 1,627 fitted runs,
all 7,060 internal joints had active collision on both sides and both
metrics stayed below 0.001 mm. Separate runs and standalone placements
are never joined by proximity. A synthetic 50 mm beam gap failed with
aligned panel ends. A 30 mm vertical panel offset failed while the
collision boxes still overlapped.

Node 24 passed the previous 88 tests plus four joint tests, with no skips.
Two audit outputs matched byte for byte. Both Python atlas tests passed.
The environment cost command still reported 3,455 panels, 221,120 matrix
bytes in the kit sample and zero gaps in 3,006 tunnel floor probes.
These are editor transforms and public metadata. No private mesh,
rendered appearance, damage simulation or device timing was measured.

Next compare the same joints using the Rust export's rounded collider
vertices. Retain intentional openings and report the responsible panel IDs.
Tunnel delivery sizes remain unverified.

### Installed guardrail joints (parent 5ca90f788c9f2883748cd5e8989796e0144322ef)

Run the offline Cargo and Node parity command above. The report now gives
the largest projected separation between installed Rapier hulls within
each authored run, with both panel IDs. Vertex order comes from matching
the exported coordinates to the editor corners. Missing boxes are reported
individually and break the chain. The existing 1 mm review threshold applies
to joints as well as individual boxes.

Across 20 saved layouts, 14,820 installed boxes supplied 7,060 internal
joints. The largest projected gap was 0.200 mm rounded up, between
`@sd-coast-link-rail-1-91:2` and `@sd-coast-link-rail-1-91:3` in Mini
San Diego. The five synthetic layouts supplied 260 additional joints.
A separate fault fixture shifted two beams by 0.75 mm each. Both corner
checks passed individually, and the joint check caught their 1.50 mm gap.

Two Rust exports produced byte-identical reports. All 93 Node tests in
the preceding suite (including the guardrail parity and joint files) and
both Python atlas tests passed. The environment audit still counted 3,455
kit panels and 221,120 instance-matrix bytes. These results cover static
collision and declared resources. Impact behavior and device costs remain open.

Next, compare individual city-prop collision parts on the saved maps.
A placement can retain collision while using different parts from the catalog.

### City prop collision parts (parent ec0a51fbc5d0975c81036986efdf24ad7de0603c)

Run `node scripts/assets/city_prop_collision.mjs` and
`node --test scripts/assets/test_city_prop_collision.mjs`. The report compares
the active parts of each saved prop with its catalog template in the object's
local frame. It lists missing template indices and added placement indices.
Order and color have no effect. Duplicate shapes count separately. Overrides
are advisory. An unregistered staged prop or a corpus with no props fails the CLI.

The 20 saved layouts contain 70 placements in five maps, with 119 active
parts and one pass-through wheel stop. Three Binational Practice parasols
retain one active pole while the canopy is pass-through. Four park benches
across Lake Aster and Mini San Diego use four active parts in place of the
stock box. All seven overrides still register as solid in an object-level
check. No unknown staged prop was found.

Two reports matched byte for byte. All 97 Node tests in the expanded suite
passed with zero skips. These are authored collision definitions. Rendered
opacity, actual player impacts and physical-device performance remain open.

Next, trace the shared city-prop model to its public delivery inventory.
Measure how many saved placements depend on a failed file and which have
independent proxy coverage.

### Shared city-prop delivery and proxy cost (parent a1fc10173b29e73d4ac866e0d7dc0b3663351594)

Run `node scripts/assets/city_prop_delivery.mjs` to list potential close-detail
requests, their selected nodes and every consuming placement. The 70 saved
placements select 29 props in one registered 50,388,424-byte file. A late
failure of its URL affects all 70 potential requests across five maps. None
has an alternate URL. An unavailable node has a narrower effect. Node 166
(the park bench) serves 11 placements. These counts describe dependencies
across the corpus. Actual transfers depend on visibility and cache state.

Run `node --test scripts/assets/test_city_prop_delivery.mjs frontend/tests/city-prop-proxy-cost.test.mjs`.
The delivery tests cover URL aliases, node selection, missing inventory and
preflight fallback. The proxy test mounts the real distance-limited low-tier
component in React Three Fiber with a stub renderer. It found visible geometry
for all 70 placements without an asset fetch. Summed across the maps, the
Three scenes held 104 meshes, 2,556 triangles after instancing and 6,720 bytes
of instance matrices. These are CPU-side scene counts, not frame timings.

The expanded metadata and geometry suite passed all 99 tests and the proxy
mount passed separately on Node 24.24.0. The delivery reports matched byte
for byte. The next check is a deliberately rejected close-detail request
through the actual error boundary, followed by a change in detail level.
The low-tier mount establishes proxy availability only. Browser pixels,
GPU and physical-device measurements remain open.

### Shared city-prop request failure (parent 65f229f8d9072ebf3265760342c84c27822b5be1)

Run `node --test frontend/tests/city-prop-proxy-cost.test.mjs` with the
frontend dependencies installed. The offline test moves the saved Lake Aster
duck-pond and Mini San Diego museum benches near one camera. The detailed
tier requests their shared file once. A synthetic rejection reaches both real
asset boundaries. The visible proxy triangle counts stay at 48 and 12 during
the pending request, after rejection and through a low/high detail cycle.
Both remounted boundaries receive the cached failure without another request.

Both renderer scenarios and the 99 focused geometry and metadata tests passed
on Node 24.24.0. Two city-prop delivery reports had identical SHA-256 digests.
The renderer counts mounted Three geometry using a stub renderer. Browser
pixels, physical-device timing and real service delivery remain unmeasured.
Next, verify that a missing node in a successfully parsed shared file affects
only its own placements.

### Compare one stationary block across cold and warm texture loads

Branch `pipeline/asset-lod-tools`, parent `2ad716b919f66b854a245af9c5dd1a011ce81008`.
The comparison reads two JSON exports from the game's Performance recorder
and a local pair manifest. It reports the selected texture's transfer bytes
separately from frame interval p50/p95/p99, intervals of at least 100 ms and
peak sampled renderer texture count. The recorder waits for assets and three
seconds of readiness before sampling. These frame intervals therefore describe
the stationary view after loading. Visual quality requires its own image review.

**Capture handoff.** Use a permitted test session on a known build. Start with
a new browser profile with caching enabled. Park one vehicle at the Mini San
Diego museum block. Fix the camera, weather, quality, viewport and device.
Select one same-origin texture used by the block with a known content digest
from the exact build. Complete a Performance recording and export JSON.
Read its timing in the same page before leaving. The standalone function in
`scripts/assets/texture_timing_receipt.mjs` can be pasted into a DevTools
snippet as a function declaration (omit `export`) and called locally:

```js
await textureTimingReceipt(resourceUrl, contentSha256)
```

Return to the same block in a **new navigation in the same profile**, with
the cache enabled. Repeat using the same view and recording length. A receipt
reads the existing Resource Timing entry without fetching the texture again.
It hashes the request URL and records the caller-supplied artifact digest.
A missing, ambiguous, opaque or service-worker response cannot qualify.

Create `pair.json` with top-level `cold` and `warm` objects. Each contains
its recorder `runId`, exact 40-character build `revision`, the same nonempty
`block`, `device`, `view` and `weather` labels, and its own `texture` receipt.
For `binational_practice`, each side also needs a `room` object from that visit.
Record the authenticated numeric `regional_world_id`, `main_world_id` and
`current_world_id`, the selected room's `map`, and `documentSha256`.
Compute the latter from the effective authored document actually loaded by
the room, using the same serialization on both visits. Use the saved
override if present. Keep login information and document contents out of
the manifest. The comparator matches these operator-supplied values across
visits. It cannot determine which document a server served from a Git SHA.
Keep the JSON exports and manifest local. Run from the repository root:

```sh
node scripts/assets/block_capture_pair.mjs cold.json warm.json pair.json
node --test scripts/assets/test_block_capture_pair.mjs
node --test scripts/assets/test_texture_timing_browser.mjs
```

The last command needs Playwright and Chromium. Set `PLAYWRIGHT_MODULE` to
an installed Playwright module path and `CHROME_BIN` to an installed browser
executable when using separate installations. All 14 checks passed on Node
24.24.0, including a real loopback HTTP cache experiment in headless
Chromium 143.0.7499.0. A generated 90-byte SVG yielded 390 transfer bytes
cold and zero warm; the server received one texture request across both pages.
The frame comparison tests used synthetic recorder data.

Changed files are the four scripts named above and this checkpoint. The
playable-block comparison remains open. **Next owner:** the capture operator
supplies the two museum-block exports and receipts from an authorized session.
The asset lane can then run the comparison and record measured frame intervals.
Screenshots, staged timing and physical-device results remain outstanding.

### Small texture revalidation during a cold capture

On parent `afed0cccce788f0550b68a26fd8251230279c3ff`, the comparison
accepted a revalidated 90-byte texture as a cold download. On loopback,
Chromium 143.0.7499.0 reported transfer sizes of 390 bytes for the first
body, zero for the fresh cache hit and 300 for a conditional request
answered with HTTP 304. The 304 retained the 90-byte encoded size.
The comparator now requires the Resource Timing full-body value for cold
evidence. [Resource Timing transferSize](https://www.w3.org/TR/resource-timing/#dom-performanceresourcetiming-transfersize)

The regression failed on the parent. All 15 checks passed with Node 24 and
Chromium using the two test commands above. Changed files are the pair
comparator, its test, the loopback browser test and this checkpoint.
The next owner is the playable-block capture operator. Collect the same
parked museum view twice on one build and apply the comparison before
reporting gameplay frame percentiles. Image quality needs a separate review.

### Cached missing texture in the museum-block comparison

Parent `1717e66dd15902739741820a5b483e574fc4fe09` accepted an HTTP 404
as evidence of texture delivery. In a local Chromium 143.0.7499.0 test, a
15-byte error body registered 315 transfer bytes on the first navigation
and zero on the second. The server received one request. Those byte counts
alone satisfied both cache checks, even with the expected digest supplied.

The timing collector now records the same-origin HTTP response status, and
the comparison requires 200 in both receipts. Older receipts without a status
need recapture. The supplied SHA-256 still identifies the expected artifact;
these receipts establish HTTP delivery and cache behavior only.

From the repository root with Node 24, Playwright and Chromium installed:

```sh
node --test scripts/assets/test_block_capture_pair.mjs scripts/assets/test_texture_timing_browser.mjs
```

All 18 tests passed, including cold and cached 404s in Chromium, an offline
206 case and a receipt missing the status. Changed files are the receipt
collector, pair comparator, their two tests and this checkpoint.

**Open measurement.** The capture operator owns the next pair of stationary
Mini San Diego museum recordings in an authorized playable session. Keep the
camera and settings fixed, export both frame timelines and read one matching
HTTP 200 texture receipt per navigation. The asset lane can then compare frame
P50/P95/P99 and stalls. The loopback run supplies neither museum frame timings
nor a visual-quality assessment. Physical-device evidence remains outstanding.

### Counting 100 ms stalls in the museum comparison

On parent `7caf7901bf2c811535d00082b7a1707800defc99`, the comparator
reported one stall in each of two synthetic recordings. The production
recorder received 99.9996 ms in the first and 100.0004 ms in the second.
Both exported intervals rounded to 100 ms. The revised comparison reports
zero stalls and one stall respectively, using the recorder's full-precision
count after checking it against the exported intervals. For older exports
with an ambiguous interval and no recorded count, `stalls100Ms` is null.
Their frame percentiles and texture measurements remain available.

Changed files are `scripts/assets/block_capture_pair.mjs`,
`scripts/assets/test_block_capture_pair.mjs` and this checkpoint.
From the repository root, run:

```sh
node --test scripts/assets/test_block_capture_pair.mjs scripts/assets/test_texture_timing_browser.mjs
```

All 21 tests passed, including 20 offline comparisons and one loopback
Chromium cache test. The playable-block milestone awaits the capture
operator's cold and warm exports and matching texture receipts from the
same parked museum view. The asset lane's next test is to run
`node scripts/assets/block_capture_pair.mjs cold.json warm.json pair.json`
on that pair. Visual review and device timings remain open.

### Repeat the capture at the Embarcadero museum spawn

On `pipeline/asset-lod-tools`, the generic pair check at
`ba438e1fada33ae3e51427b0b0b35f57d7f6674a` accepted two stationary
recordings elsewhere on the map when both were labeled “museum”. The museum
command now resolves the road, spawn and terrain image from the supplied game
commit. It checks both recordings' map and every sampled horizontal position
against a three-metre radius around the spawn. The existing one-metre
stationarity and heading checks still apply. The operator can print the
capture target before recording.

At that revision, park at `spawn-red-1` beside `sd-city-embarcadero-road-11`
in Mini San Diego (X −109.491, Z 38.997). The source spawn yaw is −154.864°.
Use the same stationary driver view both times. Select the request for
`frontend/src/assets/worlds/mini-san-diego-satellite.webp`, which
`MiniSanDiegoSurface` loads for the terrain. Its 951,654 bytes hash to
`5d35aaaa8d18a18fad26781f82aff9bc0553ff6e476459cb7be16c1cf9d23f2d`.
The museum check matches the specified digest and checks the browser's
decoded HTTP body size against the file length. The timing entry alone
cannot hash a response body.

From the repository root, with the tested game commit available locally:

```sh
revision=ba438e1fada33ae3e51427b0b0b35f57d7f6674a
node scripts/assets/museum_block_capture.mjs "$revision"
node --test scripts/assets/test_block_capture_pair.mjs scripts/assets/test_texture_timing_browser.mjs
node scripts/assets/museum_block_capture.mjs "$revision" cold.json warm.json pair.json
```

The first two commands passed. The Chromium 143 loopback test decoded the
actual museum terrain image in two navigations of one profile. Resource
Timing recorded 951,954 transfer bytes cold and zero warm, with one image
request at the server. All 22 automated tests passed. The wrong-map,
off-station, wrong-build, mismatched digest and wrong response-size checks
used synthetic recorder exports. Changed files are the new museum command,
the timing receipt collector, the two tests above and this checkpoint.

The third command awaits two recorder exports and their matching receipts.
The capture operator owns the next run in a permitted playable session.
The asset lane can then report frame percentiles and stalls. Keep any image
review and physical-device timing as separate results.

### Museum texture identity on cold and warm navigations

On parent `f6788d2e1e1853073b768526dd80c29b8cb057e1` a caller could supply
the SHA-256 of a different, equal-length file and receive a successful
texture receipt. The timing API reports sizes but cannot identify those
bytes. The optional body check hashes the selected URL's current cached
HTTP response and compares it to the build artifact. It fails on a cache
miss, a digest mismatch or a controlling service worker. It leaves the
original navigation's transfer and response timestamps in the receipt.

After finishing the frame recording on each navigation, collect its receipt
once, before navigating away:

```js
await textureTimingReceipt(resourceUrl, contentSha256, { verifyCachedBody: true })
```

The museum report's `verifiedCachedBodies` counts matching body digests
across the two receipts. Existing timing-only receipts still compare and
contribute zero to that count. A cache-body match does not assess image
quality or establish which texture was bound to a draw call.

Changed files are the timing collector, museum comparator, their two tests
under `scripts/assets`, and this checkpoint. Reproduce from the root with
Node 24, Playwright and Chromium:

```sh
node --test scripts/assets/test_block_capture_pair.mjs scripts/assets/test_texture_timing_browser.mjs
```

All 22 tests passed. Local Chromium 143.0.7499.0 verified both cached museum
bodies against the build digest with a single terrain request reaching the
loopback server. The cold transfer was 951,954 bytes and the warm transfer
was zero. The same-size wrong digest failed, and verification of a
no-store response failed without another server request.

The capture operator still owns the two Performance exports from the same
stationary Embarcadero driver view. With those exports and corresponding
receipts, run the museum command above to measure frame percentiles and stalls.
Playable frame timing and visual review remain open.

### Verify the recorded driver view at the museum station

At `41397c4f8a6bebf1bcf11243e299e7b57977f12c`, two museum runs in gallery
view passed the comparator even when the operator requested the driver view.
The museum comparator now reads the camera and editor settings exported by
the Performance recorder for each selected run. Both must record
`FIRST_PERSON` with the editor closed. The target command prints the
required camera alongside the red spawn and Embarcadero road ID.

Reproduce the offline check from the repository root:

```sh
node --test scripts/assets/test_block_capture_pair.mjs
node scripts/assets/museum_block_capture.mjs "$(git rev-parse HEAD)"
```

All 21 offline tests passed. The museum fixture accepts a first-person pair
and rejects matched gallery, default and bird’s-eye pairs, plus first-person
runs with the editor open. Changed files are the museum comparator, its
paired-capture test and this checkpoint. The separate loopback test could
not launch Chromium in this run because the browser executable was missing.

The capture operator owns the next measurement. Record a cold and a warm
navigation at `spawn-red-1` on `sd-city-embarcadero-road-11` in the same
permitted playable session. Use the tested build SHA with both Performance
exports and their receipts:

```sh
node scripts/assets/museum_block_capture.mjs "$tested_build_sha" cold.json warm.json pair.json
```

Playable frame timing and visual review are both pending.

### Bind museum captures to the authored level and heading

On parent `7376250881333c5c76a518f6a2f4c6aa9ef1afed`, two stationary
first-person recordings could share the museum X/Z coordinates while sitting
on another vertical level or facing a different direction. The museum target
now includes a two-metre vertical diagnostic envelope and a five-degree
heading envelope around the authored red spawn. Every recorded location must
stay inside both, in addition to the existing three-metre horizontal station
and one-metre pairwise movement limits. These tolerances qualify the capture;
they are not road, deck or survey measurements.

Changed files are the museum comparator, its focused test and this checkpoint.
Reproduce from the repository root with Node 24:

```sh
node --test scripts/assets/test_block_capture_pair.mjs
node scripts/assets/museum_block_capture.mjs "$(git rev-parse HEAD)"
```

The offline fixture rejects a matched pair on the wrong level and a pair
facing beyond the permitted heading difference. Playable frame timing and
visual review remain open. The capture operator still owns the cold and warm
Performance exports and matching texture receipts from the same authorized
Mini San Diego museum session.

### Museum frame pacing · duration of freezes

The cold/warm comparator now reports the longest frame and total time in
frames lasting at least 100 ms for each navigation. On synthetic 250-frame
inputs with the same 20 ms p99 and one stall apiece, it distinguishes a
500.0004 ms cold freeze from a 120.0004 ms warm freeze. The values describe
the offline regression. The museum block still needs a playable capture.

The comparator checks unrounded recorder totals against the exported frame
samples, allowing for each sample's 0.001 ms precision. Older exports use
the rounded samples. If a legacy run has a 100 ms sample and no recorder
count, total stall time and count are unknown. Visual quality remains a
separate review.

Parent was `e4de5d773ca1bfff7deeba03f62ae3a50613e1c5`. Changed files are
`scripts/assets/block_capture_pair.mjs`, `scripts/assets/test_block_capture_pair.mjs`
and this checkpoint. All 22 offline tests passed. Reproduce from the repo root:

```sh
node --test scripts/assets/test_block_capture_pair.mjs
node scripts/assets/museum_block_capture.mjs "$tested_build_sha" cold.json warm.json pair.json
```

The capture operator owns the next test. Supply the two Performance exports
and paired texture receipts from the same authorized first-person view at
`spawn-red-1` on `sd-city-embarcadero-road-11`.

### Museum texture fetch duration

The paired report now includes `resourceDurationMs` for each navigation.
It runs from the selected texture's Resource Timing start to response end.
It includes cache lookup on a warm hit. Image decode, GPU upload, frame
pacing after warm-up and visual quality are separate observations.

On parent `2578935115964a05c555090af8f3a6c4ab2f27a6`, the receipt
retained navigation start and response end only. In the synthetic control,
the request started 1,200 ms into the navigation and lasted 42.5 ms.
The updated comparator reports 42.5 ms, accepts a zero-duration warm
hit at the timer's resolution, and returns null for older receipts
whose resource start is unavailable. Inconsistent timestamps fail validation.

Changed files are `scripts/assets/texture_timing_receipt.mjs`,
`scripts/assets/block_capture_pair.mjs`, their paired and loopback browser
tests, and this checkpoint. On Node 24, run:

```sh
node --test scripts/assets/test_block_capture_pair.mjs
node --test scripts/assets/test_texture_timing_browser.mjs
node scripts/assets/museum_block_capture.mjs "$tested_build_sha" cold.json warm.json pair.json
```

24 offline tests passed. The loopback browser test could not launch its
Chromium executable here. The capture operator's next test is one cold
navigation and one warm navigation in the same permitted first-person
museum session at `spawn-red-1` on `sd-city-embarcadero-road-11`.
Save both Performance exports and resource receipts. Playable timing and
visual review remain open.

### Museum frame pacing and renderer workload

The paired report includes the Performance recorder's p95 draw calls and
triangles for each run. These counters help the reviewer spot changes in
submitted geometry when comparing frame intervals at the same station.
Each percentile comes from its own recorder series. Older exports without
the counter report null. A recorded zero remains zero.

Parent `0dbf9f836a72db275f5f1d071339affc6cb1fb5d` omitted both counters.
On Node 24, `node --test scripts/assets/test_block_capture_pair.mjs` passed
25 offline tests after the change to that test and
`scripts/assets/block_capture_pair.mjs`. The synthetic control pairs equal
20 ms frame p95s with draw-call p95s of 18 and 6. Visual quality remains
unassessed.

The capture operator's next step is to supply cold and warm Performance
exports and texture receipts from the same first-person museum station,
`spawn-red-1` on `sd-city-embarcadero-road-11`. From the repository root,
run `node scripts/assets/museum_block_capture.mjs "$tested_build_sha" cold.json warm.json pair.json`.

### Museum capture station pavement check

At parent `8774a381192333ed3f1126aeafb39ba43c318aae`, the station check
accepted positions within the road object's bounding circle. The comparator
also accepted a synthetic timeline sample 0.25 m outside a pavement edge
while it was within the station tolerance. The museum comparator now uses
the authored pavement box's offset, size and yaw for the spawn and every
recorded position. This is a horizontal footprint check.

Changed `scripts/assets/museum_block_capture.mjs` and
`scripts/assets/test_block_capture_pair.mjs`. On Node 24, all 26 offline
tests passed with `node --test scripts/assets/test_block_capture_pair.mjs`.
Running `node scripts/assets/museum_block_capture.mjs 8774a381192333ed3f1126aeafb39ba43c318aae`
resolved the installed spawn inside the 12.392 by 16.437 m museum road slab.

Next owner is the capture operator. Supply the paired first-person
Performance exports and texture receipts from this station, then run
`node scripts/assets/museum_block_capture.mjs "$tested_build_sha" cold.json warm.json pair.json`.
Playable frame timing and visual quality both await capture evidence.

### Horton storefront resource preparation

Asset lane parent `46d9977a84c6d3a4ba6dfc7d6c56974aa3955595`. The offline inventory reads the installed map, Tri-City catalog and U4 registry from the same Git commit. It pairs each shop's LOD0 digest with a digest of its catalog collider definitions, retains individual placement IDs and masks, and reports world-space bounds including enabled collision vertices. The cell range conservatively includes contact at a 512 m cell edge.

```sh
node scripts/assets/horton_model_inventory.mjs 1ccdf3ae2f3fa3bd66cb9b83f25bfe799a46202e
node --test scripts/assets/test_horton_model_inventory.mjs scripts/assets/test_block_capture_pair.mjs
```

At that world revision (map SHA-256 `afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`), 24 Horton storefront placements reference eight LOD0 visual digests. Nine placement bounds touch multiple cells. Zero of the eight assets are listed in the U4 model registry. The report covers the named shops and excludes their separate pavement pads. It reads committed metadata only. Node 24 passed 29 focused tests.

Next Assets test: exercise two readers of one shared storefront definition through the existing model pool using synthetic bytes, including last-reference release and return. Actual decoded texture sharing, draw calls, native collision, and playable cold/warm frame pacing still require runtime evidence.

### Horton storefront shared-resource lifetime

Asset lane parent `5919326c1b08db575f729ef92138685cfcdfd116`. The Horton inventory now emits a versioned digest pairing each LOD0 visual revision with its collider-definition revision and retains the placement IDs using that resource. A focused production-pool test selects the four installed `tricities-cafe` placements from world revision `1ccdf3ae2f3fa3bd66cb9b83f25bfe799a46202e`, substitutes a source-safe synthetic GLB, and gives two readers the same dependency pair.

```sh
node --test scripts/assets/test_horton_model_inventory.mjs
(cd frontend && node --test --test-concurrency=1 tests/horton-model-lifetime.test.mjs tests/regional-model-resources.test.mjs)
node scripts/assets/horton_model_inventory.mjs 1ccdf3ae2f3fa3bd66cb9b83f25bfe799a46202e
```

All ten focused tests passed on Node 24.24.0. The lifetime test requires one load and one parse for the concurrent readers, retains the decoded resource after the first release, disposes it after the final release, and performs a new load/parse when the resource returns. An otherwise identical visual dependency with a different collider-pair digest receives a separate pool entry. The deterministic report SHA-256 was `5b273df22b87d4e537d2aa951bc960909e17940cef6e0eeecfbd8341817ee4aa`. This is offline synthetic ownership evidence, not U4 registry admission, private-byte delivery, rendered texture sharing, native collision or playable frame pacing. The eight Horton definitions remain outside the finite U4 model registry.

Draft PR #627 initially exposed the older atlas test to the private-publisher workflow without installing its declared Pillow dependency. The workflow now installs the same pinned Pillow 13.0.0 used by the local atlas evidence before running the complete Python asset suite; the atlas test remains active.

Next Assets test: prepare a source-only U4 dependency candidate receipt for one representative Horton definition without registering or activating it, including exact declared bytes and catalog projection when authorized source metadata is available. The separate cold/warm museum capture still belongs to the capture operator.

### Installed bridge, landing and tunnel resource receipts

Assets checkpoint on `pipeline/asset-lod-tools`, parent `cc3f264c2ae92f4b91d3d3a6b8ddf4bc50c49cbd`. The new `scripts/assets/installed_transport_dependencies.mjs` pairs each assembly's authored collision definition with its visual definition and generated stripe geometry. It retains placement IDs, conservative bounds and 512 m cell ranges. Each discovery card contains a static SVG of placement envelopes and one detail target ID. A consumer can inspect the card without fetching a model. Each pair describes the selected source placements. Native collision handles, detailed-model delivery, rendered appearance and frame timings still require separate evidence.

At main `f786ff72879b2acc134aae3755ae703cfd0e4f34`, the installed map SHA-256 was `afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`. Each isolated assembly ran through that same commit's production `cityRoadPaint` function. The returned vertex arrays gave these triangle counts.

| Assembly | Placements | Explicit paint placements | Generated white triangles | Generated yellow triangles |
| --- | ---: | ---: | ---: | ---: |
| Coronado Bridge deck, parapets and village landing | 7 | 0 | 0 | 248 |
| Matadero bridge | 5 | 0 | 116 | 68 |
| El Soler tunnel and cut | 6 | 0 | 136 | 80 |
| Internacional approach and deck | 13 | 0 | 400 | 216 |

The 31 solid source placements contain 24 solid box parts and 1,036 authored terrain triangles. The older branch parent instead has 13 explicit paint placements across the three border assemblies and lacks the named Coronado assembly. The comparator exits 1 for that missing assembly. Drawing an entire resident scene can change paint at nearby crossings. These counts establish assembly-level source dependencies only.

From a checkout containing the two commits, use Node 24, Git and tar.

```sh
node --test scripts/assets/test_installed_transport_dependencies.mjs scripts/assets/test_horton_model_inventory.mjs
node scripts/assets/installed_transport_dependencies.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
node scripts/assets/installed_transport_dependencies.mjs cc3f264c2ae92f4b91d3d3a6b8ddf4bc50c49cbd
```

Node 24.24.0 passed all eight focused tests. Main's receipt digest was `b3417bdb2c2bfa4e703b1e3215c92252f94ac929193f1386d91b5cb2b1174b74`. Next, Assets can apply the same receipt to Road Integration's named candidate and compare the per-assembly pairs. The capture operator still owns the paired cold/warm museum run with separate texture and frame-pacing evidence.

#### Revision-bound transport comparison

The reusable comparator now distinguishes unrelated whole-map changes from
changes to transport placement identity, roles, generated paint, visual and
collider revisions, transformed bounds, boundary coverage and static discovery
cards. Missing, added or changed assemblies fail the comparison without
claiming that a metadata match proves gameplay.

The staged Coronado road candidate `e6d1551542d539bbd05ad2a8afd8a86578916ca0`
and current main `f786ff72879b2acc134aae3755ae703cfd0e4f34` have
different complete map SHA-256 values (`5c0487ebaa85b5c976084febd676064334bcbc577b15873e3bc6743743d7c162`
and `afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`).
Their four audited transport assemblies nevertheless produce the same receipt
SHA-256, `b3417bdb2c2bfa4e703b1e3215c92252f94ac929193f1386d91b5cb2b1174b74`.
All visual/collider pairs, generated stripe coordinates, bounds, 512 m coverage
and metadata-only discovery cards match. This binds the source dependency
receipt across subsequent unrelated map changes; it is not an independent
native replay of Coronado or acceptance of the full shared route.

```sh
node --test scripts/assets/test_installed_transport_dependencies.mjs scripts/assets/test_horton_model_inventory.mjs
node scripts/assets/installed_transport_dependencies.mjs --compare \
  e6d1551542d539bbd05ad2a8afd8a86578916ca0 \
  f786ff72879b2acc134aae3755ae703cfd0e4f34
```

Node 24.24.0 passed all ten focused tests. The comparison exited zero with all
four assemblies `stable` and no changed route IDs.

Next Assets action: run this comparator on Road Integration's next named,
current-main-based candidate, then retain the exact visual/collider pair and
static-card receipt for Independent Validation. Native contacts, texture
decoding, draw calls and physical-device cold/warm frame pacing remain separate
open evidence.

#### Per-placement barrier collision audit

Assets branch parent `7093c21e32295a7a7ad1f40c8d7086c209cbcad5`.
The transport audit now reports the ID of each named barrier lacking an
enabled terrain or box collision definition. One solid parapet could
previously satisfy the assembly role while its neighbor was pass-through.
The regression exercises an entirely decorative barrier, an empty shape
list and an all-disabled part list alongside an intact parapet.

```sh
node --test scripts/assets/test_installed_transport_dependencies.mjs
node scripts/assets/installed_transport_dependencies.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
```

All eight focused tests passed on Node 24.24.0. The main source receipt
`0293cba65b6c440f723d7d09c24cc36433b14aeda99a45d5a425df33abb119ec`
found enabled collision definitions for four Coronado, two Matadero and four
Internacional barriers. El Soler's audited assembly contained zero named
barriers. This check measures authored shape presence. Native contact along
each segment and the cold/warm block capture still require runtime evidence.
Assets owns the same check against the next pinned road candidate.

#### Per-placement bridge support collision audit

Assets branch parent `c2cb3e1ff878c18e70741016a5eaabf186e6c8eb`.
The same transport receipt now checks every named bridge support instead of
letting one colliding pier satisfy the assembly role for neighboring bents.
Unsupported support IDs participate in the revision comparator and produce an
actionable `support-collision` dependency without changing the installed map.
The focused regression covers a decorative support, an empty shape list and
an all-disabled part list next to an intact pier.

```sh
node --test scripts/assets/test_installed_transport_dependencies.mjs
node scripts/assets/installed_transport_dependencies.mjs \
  f786ff72879b2acc134aae3755ae703cfd0e4f34
```

Ten transport tests and three retained Horton resource tests passed on Node
24.24.0. The main source receipt
`33ab43743ea8a9ef1361f98e773422dcf12ed0b623c2bac9fa511f7fc062e20c`
found enabled definitions on both Matadero supports and all six Internacional
supports. Coronado and El Soler contain no placements classified as bridge
supports in these four named assemblies.

#### Per-placement tunnel portal and lining collision audit

The receipt also requires every selected tunnel portal and lining placement to
retain its own enabled terrain or box collision definition. A focused negative
control removes the portal and lining definitions separately, preserves the
other tunnel member and verifies actionable `portal-collision` and
`lining-collision` dependencies in the revision comparator.
The main receipt found enabled definitions on both El Soler portal faces and
its lining; the other three audited assemblies contain no tunnel structures.

This is source metadata evidence. It does not establish native contact with a
pier or tunnel wall, structural simulation, rendered appearance, playable
clearance or device frame pacing. The next Assets action is to bind this full
barrier/support/portal/lining audit to Road Integration's next named candidate.

#### Immutable transport definitions versus placement instances

Assets branch parent `86c8493aba7698bc1603d98a2f30cf33164922f0`.
The installed transport receipt now groups placement-independent visual and
collider definitions by digest. Placement identity, position and yaw remain
instance data. Size, local geometry, material color, model metadata and
collision shape data remain part of the immutable definition. Generated road
paint is counted separately from placement-backed visual definitions. This
prevents authored placement count from being reported as shared-resource or GPU
draw-call evidence.

At current main `f786ff72879b2acc134aae3755ae703cfd0e4f34`, the four named
assemblies contain 31 placement visual instances backed by 31 unique placement
visual definitions, 31 collider instances backed by 31 unique collider
definitions, and seven generated-paint instances backed by seven unique paint
definitions. Therefore this source representation provides no repeated
immutable transport definition to instance across the audited assemblies. It
does not imply that the renderer fails to batch compatible primitives. The
receipt SHA-256 is
`b16bff0950427104496db18f140df5ca62de710ffdc25a56f1943a695521938e`.

| Assembly | Placement visual definitions / instances | Paint definitions / instances | Collider definitions / instances |
| --- | ---: | ---: | ---: |
| Coronado bridge and landing | 7 / 7 | 1 / 1 | 7 / 7 |
| Matadero bridge | 5 / 5 | 2 / 2 | 5 / 5 |
| El Soler tunnel | 6 / 6 | 2 / 2 | 6 / 6 |
| Internacional deck | 13 / 13 | 2 / 2 | 13 / 13 |

```sh
node --test scripts/assets/test_installed_transport_dependencies.mjs scripts/assets/test_horton_model_inventory.mjs
node scripts/assets/installed_transport_dependencies.mjs \
  f786ff72879b2acc134aae3755ae703cfd0e4f34
node scripts/assets/installed_transport_dependencies.mjs --compare \
  e6d1551542d539bbd05ad2a8afd8a86578916ca0 \
  f786ff72879b2acc134aae3755ae703cfd0e4f34
```

Fourteen focused tests passed on Node 24. The staged Coronado candidate and
current main remain compatible with identical resource-aware receipts and no
changed route IDs. This is offline source accounting only: it does not measure
decoded mesh/texture sharing, draw calls, GPU memory, native collider memory,
tick/frame time, visual quality, gameplay or physical devices. The next Assets
action remains a comparison against Road Integration's next named candidate;
the separate cold/warm playable-block capture stays with its existing operator.

### I-5/SR-905 receiver-fit asset handoff

Assets parent `3fc1ace5faeb0b833fee6b845020a4412657608a`. The audit accepts
Road Integration's release manifest and disposable receiver-fit JSON. It checks
the committed map and nav digests, each selected support record, both overlay
digests and replacement membership before comparing the effective documents.
It uses paint code from the pinned world revision. The road draft supplies
only the fixture and generator. Its historical installed map is excluded.

From the Assets checkout with both commits fetched, on Node 24:

```sh
road=82d10a7486f7d68ab8e28fb2cb4b9675c7c43eff
world=f786ff72879b2acc134aae3755ae703cfd0e4f34
review=$(mktemp -d)
git archive "$road" -- frontend/scripts/i5-sr905-receiver-fit.mjs \
  frontend/scripts/i5-sr905-support-footprint.mjs frontend/src/worldBuilder/document \
  frontend/tests/fixtures/i5-sr905-road-release.json | tar -xf - -C "$review"
node "$review/frontend/scripts/i5-sr905-receiver-fit.mjs" "$world" > "$review/fit.json"
node scripts/assets/installed_transport_dependencies.mjs --receiver \
  "$review/frontend/tests/fixtures/i5-sr905-road-release.json" "$review/fit.json" > "$review/assets.json"
sha256sum "$review/assets.json"
node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory}.mjs
```

Offline acceptance: 15 tests passed. Receipt SHA-256
`2c9355f7a6ca9b9b5e923f505caf1880ad3a7477303e9a3e4c87aad456bb057f`.
The five support IDs, aggregate bounds and cell coverage stayed stable.
The paired visual/collider digest changed from
`0be679994ef01df8985c68e4aaa84a96e6cf7d7cad009c801de2a40f216112ad` to
`9f9567b2051b3f3eb35df5f4d86415581b1aa5ca14243e9cfafba6b53835074d`.
Generated paint geometry, immutable resource definitions and the static card
receipt changed. The receiver still has five placement visual definitions,
five collider definitions and two generated paint definitions, one instance
each. The four prior assembly receipts stayed stable.

Independent Validation can reproduce this overlay comparison. Road Integration
owns the lane 4158 GPS-height residual and the next revised candidate. The
Assets follow-up is the same comparison on its replacement. The existing
operator retains the cold/warm texture and frame capture. This source check
provides no native contact, visual-quality, frame-time or staging acceptance.

### I-5/SR-905 profiled GPS segments and fitted asset definitions

Assets parent `dfd39247e87741d2d66fc1a757a00100cfb8d476`. Road candidate
`south-bay-i5-sr905-profiled-navigation-v2` at
`e470fbbe46118f5bbfc899558c74e8a1a222f736` uses the fitted supports against
world `f786ff72879b2acc134aae3755ae703cfd0e4f34`. The optional fourth CLI
argument binds the GPS overlay digest and both base blobs to the collision
replacement digest. The receipt maps each affected support ID to its visual
and collider definition hashes. Six replacement lanes and six appended
segments reference two fitted support placements.

| Support | Original lane indices | Additional segments |
| --- | --- | ---: |
| `bi-sr905-0` | 4158–4161 | 4 |
| `bi-i5-905-ramp-0` | 4290–4291 | 2 |

Reproduce from the Assets checkout with both source revisions fetched:

```sh
road=e470fbbe46118f5bbfc899558c74e8a1a222f736
world=f786ff72879b2acc134aae3755ae703cfd0e4f34
review=$(mktemp -d)
git archive "$road" -- frontend/scripts/i5-sr905-{profiled-navigation,receiver-fit,support-footprint}.mjs \
  frontend/src/worldBuilder/document frontend/tests/fixtures/i5-sr905-road-release.json | tar -xf - -C "$review"
node "$review/frontend/scripts/i5-sr905-receiver-fit.mjs" "$world" > "$review/fit.json"
node "$review/frontend/scripts/i5-sr905-profiled-navigation.mjs" "$world" > "$review/profile.json"
node scripts/assets/installed_transport_dependencies.mjs --receiver \
  "$review/frontend/tests/fixtures/i5-sr905-road-release.json" "$review/fit.json" "$review/profile.json" > "$review/assets.json"
sha256sum "$review/assets.json"
node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory}.mjs
```

Sixteen focused tests passed. Receipt SHA-256 is
`8097da340319949a4b82ee54c64cd6442d96535a15e2cb7e73cddae808af81d5`.
This is offline evidence for authored resource identity. Road Integration
owns the reported height hold at 3600 → 4290. Independent Validation can
replay the receipt on its replacement. The existing capture operator owns
cold/warm playable-block frame pacing and texture measurements.

### On-demand committed transport detail

Assets parent `0a6d12ef5e72f8898ffdc966a8e02e5300dd7a28`. Static
transport discovery cards remain bounded SVG and summary metadata. A caller can
now request one card's trusted placement ID and receive only that placement's
committed visual/collider definition pair, transformed bounds, role and 512 m
coverage. Arbitrary route or placement IDs fail closed. A visual-only markings
selection returns no collider instead of inventing one.

```sh
node --test scripts/assets/test_installed_transport_dependencies.mjs \
  scripts/assets/test_horton_model_inventory.mjs
node scripts/assets/installed_transport_dependencies.mjs --detail \
  f786ff72879b2acc134aae3755ae703cfd0e4f34 \
  internacional-deck
```

All 17 focused transport/resource tests passed on Node 24.24.0. The selected
Internacional surface is `bi-internacional-approach-0`; its detail receipt
SHA-256 is
`e4dd39c159c4bd176cc4622b034dfd51ef0405abf6e999facd996c6ff1eb2da8`.
The visual and collider definition hashes remain distinct and revision-bound.

The detail path reads committed public source metadata only. It does not load
GLB, texture or licensed bytes, initialize a renderer, register a catalog item,
allocate native collision or change production. Runtime visual quality,
decoded sharing, draw calls, memory, frame pacing and gameplay remain separate
gates. The next Assets action is to rerun the visual/collider/resource
comparison on Road Integration's replacement for the current profiled-height
hold, then hand its exact receipt to Independent Validation.

### Disposable I-5 exit apron resource comparison

Assets parent `1a90521d1272292b55e5f3a118c47547bfc4f4cc`. The
`--receiver` audit accepts the road owner's transition apron after the
profile argument. It checks the apron bytes and both overlay digests, then
compares the fitted freeway and west receiver before and after adding that
single placement. The same source paint generator runs in both views.

| Offline source measure | Fitted supports | With apron |
| --- | ---: | ---: |
| Authored placements / unique placement visual definitions | 2 / 2 | 3 / 3 |
| Collider definition instances / unique definitions | 2 / 2 | 3 / 3 |
| Generated paint definitions | 2 | 2 |
| Authored solid terrain triangles | 10 | 12 |

Reproduce from the asset branch root with Node 24 and both commits fetched:

```sh
road=504f65bcb0922b7cafa017c567211f01bffcc0a5
world=f786ff72879b2acc134aae3755ae703cfd0e4f34
review=$(mktemp -d)
git archive "$road" frontend/scripts frontend/src/worldBuilder/document \
  frontend/tests/fixtures/i5-sr905-road-release.json | tar -xf - -C "$review"
for name in receiver-fit profiled-navigation transition-apron; do
  node "$review/frontend/scripts/i5-sr905-$name.mjs" "$world" > "$review/$name.json" || exit 1
done
node scripts/assets/installed_transport_dependencies.mjs --receiver \
  "$review/frontend/tests/fixtures/i5-sr905-road-release.json" "$review/receiver-fit.json" \
  "$review/profiled-navigation.json" "$review/transition-apron.json" > "$review/assets.json"
sha256sum "$review/assets.json"
node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory}.mjs
```

20 tests passed. Receipt SHA-256:
`9f3f65324831594761593aec3e2905c948d86fcb142b890c7f065bfec1e7350d`.
Changed files are this checkpoint, the transport dependency script and its
focused test. Independent Validation can compare the receipt on these inputs.
Road Integration owns the revised exit footprint before native replay. The
playable-block capture operator retains the cold/warm frame and texture check.

### Outer shoulder resource handoff

The disposable `south-bay-i5-sr905-outer-shoulder-v1` is a footprint study
beside through lane 3602. Its road and movement fields reference the exit
under study. Road Integration retains the route and native clearance gate.

From Assets parent `2247355e8eb017b3f1ff90b672aec547d8bfb2e7`, use the
preceding reproduction with road commit `d875f4120e3ff4b09f2ec7bcdcb266a190087437`
and the same world commit. After generating the receiver and profile, run:

```sh
node "$review/frontend/scripts/i5-sr905-transition-apron.mjs" "$world" --outer-shoulder > "$review/shoulder.json"
node scripts/assets/installed_transport_dependencies.mjs --receiver \
  "$review/frontend/tests/fixtures/i5-sr905-road-release.json" "$review/receiver-fit.json" \
  "$review/profiled-navigation.json" "$review/shoulder.json" > "$review/shoulder-assets.json"
sha256sum "$review/shoulder-assets.json"
```

The two supports and shoulder yield three placement visuals, three collider
definitions, two generated paint definitions and twelve authored terrain
triangles. The shoulder's visual digest is
`4cdbc75956df154fed3f65537b2942b218621d2d4ee537d56c85056f8b296365`
and its collider digest is
`56a2f136c5c7c00b93154c8ea44ba807d0dc364ac076d400884adec95322e646`.
Independent Validation can reproduce the offline receipt
`2296a7af8115aad2f9c466a1b2bb70a7a8884c6e651ff7fd1ff00134feafd37f`.
The standalone comparator now verifies the supplied fitted geometry against
the receipt and requires both source IDs exactly once. A shifted fit reproduced
a false acceptance on the parent. The focused transport and Horton suites
passed all 20 tests on Node 24.24.0. The capture operator owns the pending
paired frame and texture measurements.

### Full-width outer-lane taper resource handoff

Assets parent `ebfdf7dffa510371e1a90d5f743b9e9ca12e598a`. Road
Integration's `south-bay-i5-sr905-outer-lane-taper-v1` at
`af19f107c2c29b3ee25e6b5fff50cf6b1b20e902` replaces the narrow shoulder
study with a full 3.65 m footprint from installed lane 3602 to the west
receiver. The asset audit accepts either the retained apron schema or this
new patch schema without treating either disposable object as installed.

The taper is bound to world `f786ff72879b2acc134aae3755ae703cfd0e4f34`,
the fitted support digest, exactly two source support IDs, source adjacency
3602 → 4290, shoulder digest
`5926027d9088031c9c8ee9f4080c4f2d20fdf2b88c5ce29476ac3718702fb14c`
and patch digest
`31af69d625251c934f320f2ab11403d7eccfe51ef4aae26fef6eaff85e282788`.
The combined fitted view covers 512 m cells (1, 3) through (2, 4).

| Offline source measure | Fitted supports | With full-width taper |
| --- | ---: | ---: |
| Placement visual definitions / instances | 2 / 2 | 3 / 3 |
| Generated paint definitions / instances | 2 / 2 | 2 / 2 |
| Collider definitions / instances | 2 / 2 | 3 / 3 |
| Authored solid terrain triangles | 10 | 36 |

The resulting visual revision is
`c17561b0b8be62f4a28b2c0de3052e8969df3c76e503426674d240eca6ace3f9`,
the collider revision is
`bfb397cbb7424bb259ba6e2795fd1cc2f2567845b6c98f7b377db8ad6051392d`
and their pair is
`f2f287908f41cbd01f3d0c7d086bf39eda5e9b620747f40f50350e012676112a`.
The complete offline receipt SHA-256 is
`a68fd8a4a079dcb132040cc39f463f47000a76e2d9f829092d21935ebdf90bd9`.

```sh
road=af19f107c2c29b3ee25e6b5fff50cf6b1b20e902
world=f786ff72879b2acc134aae3755ae703cfd0e4f34
review=$(mktemp -d)
git archive "$road" -- frontend/scripts frontend/src/worldBuilder/document \
  frontend/tests/fixtures/i5-sr905-road-release.json | tar -xf - -C "$review"
node "$review/frontend/scripts/i5-sr905-receiver-fit.mjs" "$world" > "$review/fit.json"
node "$review/frontend/scripts/i5-sr905-profiled-navigation.mjs" "$world" > "$review/profile.json"
node "$review/frontend/scripts/i5-sr905-exit-taper.mjs" "$world" > "$review/taper.json"
node scripts/assets/installed_transport_dependencies.mjs --receiver \
  "$review/frontend/tests/fixtures/i5-sr905-road-release.json" "$review/fit.json" \
  "$review/profile.json" "$review/taper.json" > "$review/assets.json"
sha256sum "$review/assets.json"
node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory}.mjs
```

Twenty-one focused tests passed on Node 24.24.0. Negative controls reject a
changed geometry digest, stale shoulder digest, malformed adjacency and
pass-through taper collision. The subsequent constant-radius turn at Road
Integration `3bb2fb4789452eb46d45928f660e6d719c80bcc5` fails its heavy-truck
offtracking bound, so this resource handoff does not activate or endorse that
turn. Native contact, rendered quality, frame pacing, staging and physical
devices remain open; the existing capture operator retains the cold/warm
playable-block measurement.

### Sector-owned transport resource references

Assets parent `87f84968e95a490d9e01135d0d09ccd752d7d4be`. Each immutable
placement visual, generated-paint visual and collider definition now carries
the conservative 512 m cells crossed by its authored instances. The reference
projection accepts a deduplicated active-cell union and reports which stable
definitions and placement IDs those cells retain. A shared definition used by
two placements in one cell receives one sector reference while both authored
instance IDs remain distinct. A boundary placement contributes every crossed
cell without duplicating its instance. Releasing the first reader retains the
definition; releasing the final reader projects zero retained definitions.

The current installed source remains
`f786ff72879b2acc134aae3755ae703cfd0e4f34`, with map SHA-256
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`.
The complete source audit found the following conservative reference totals:

| Installed assembly | Cells | Visual definitions / cell references | Collider definitions / cell references |
| --- | --- | ---: | ---: |
| Coronado bridge and landing | (-1, 0) to (0, 0) | 8 / 12 | 7 / 10 |
| Matadero bridge | (1, 4) to (2, 4) | 7 / 10 | 5 / 7 |
| El Soler tunnel | (1, 4) to (2, 4) | 8 / 13 | 6 / 9 |
| Internacional deck | (2, 4) to (3, 4) | 15 / 19 | 13 / 15 |

Reproduce the Internacional union, one-reader handoffs and final release from
the asset branch root with Node 24:

```sh
revision=f786ff72879b2acc134aae3755ae703cfd0e4f34
node scripts/assets/installed_transport_dependencies.mjs --references \
  "$revision" internacional-deck 2,4 3,4
node scripts/assets/installed_transport_dependencies.mjs --references \
  "$revision" internacional-deck 2,4
node scripts/assets/installed_transport_dependencies.mjs --references \
  "$revision" internacional-deck 3,4
node scripts/assets/installed_transport_dependencies.mjs --references \
  "$revision" internacional-deck
node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory}.mjs
```

The full installed-source receipt SHA-256 is
`e8741c73fcc0c695aa9a92fc41f53ed170409be70309d2e8bcd918983bd60213`.
The receipt file SHA-256, including formatted JSON, is
`6d8b451afff72793e8055c17fa897914d4b11011d8d1e684efda10dfd127a91f`.
This is an offline ownership projection from committed placement bounds. It
does not allocate or release model, texture, renderer or native collider
resources, and it does not measure GPU/native memory, draw calls, tick time,
frame pacing, visual quality, gameplay or physical devices. World Core owns
native active-reader lifecycle evidence. The capture operator still owns the
paired cold/warm playable-block measurement. Assets next consumes Road
Integration's next accepted revision-bound freeway dependency candidate.

### Visual and collider revisions for each transport placement

Assets checkpoint on draft #627, based on `bcf8e4fcc677309d905e39c5b61a57083c1e066a`.
The installed-source audit now keys each visual/collider revision pair to its placement ID
and crossed sectors. Equal definitions can share the same digest across separate placements.
A visual-only placement records a null collider. Generated paint batches remain separate.
The selected-detail command checks the pair against the source object. The sector projection
checks recorded pairs against the definition inventory and can reconstruct them for older v1 receipts.

On `binational_practice` at `f786ff72879b2acc134aae3755ae703cfd0e4f34`, the audited
assemblies had 31 authored placements with collider definitions and seven generated paint batches.
At the Coronado landing, cells (-1, 0) and (0, 0) together covered seven placements with ten
sector references. The three placements crossing both cells were `bay-bridge-1`,
`bay-bridge-parapet--1-1` and `bay-bridge-parapet-1-1`. Selecting only the western cell
retained four pairs, selecting only the eastern cell retained six, and clearing both retained zero.

Reproduce from the branch root with Node 24:

```sh
rev=f786ff72879b2acc134aae3755ae703cfd0e4f34
node scripts/assets/installed_transport_dependencies.mjs --references "$rev" coronado-bridge-landing -1,0 0,0
node scripts/assets/installed_transport_dependencies.mjs --detail "$rev" coronado-bridge-landing bay-bridge-1
node --test scripts/assets/test_installed_transport_dependencies.mjs scripts/assets/test_horton_model_inventory.mjs
```

Both suites passed (25 tests). This checkpoint measures committed metadata. The capture
operator's next test is a paired cold/warm drive on the same playable block and effective
room revision, recording texture delivery, frame pacing and visual quality separately.
Native retention through a player handoff remains with World Core.

### Fail-closed placement resource pair inventory

Assets checkpoint on draft #627, parent
`cb119d7cb7728170e1579387a8ee10988434b1bf`. The visual/collider pair
inventory now validates the complete identity-to-coverage relation before it
projects any active sector references. It rejects a placement claimed by two
visual or collider definitions, a collider placement without a matching
visual resource, disagreement between placement IDs and ownership instances,
stale reader-cell ownership and visual/collider coverage disagreement. This
prevents a malformed or damaged receipt from silently selecting the last
collider revision for a stable placement ID.

The positive installed-source control remains `binational_practice` at
`f786ff72879b2acc134aae3755ae703cfd0e4f34`, map SHA-256
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`.
The Coronado two-cell union, each one-cell handoff, final release and selected
`bay-bridge-1` detail all passed the stricter inventory. The selected pair
revision remains
`3da1bd81e8516d2e19e581d76baed284e42686d0b0490bd1bcb946a652ac4d87`;
no installed source or receipt schema changed.

```sh
rev=f786ff72879b2acc134aae3755ae703cfd0e4f34
node scripts/assets/installed_transport_dependencies.mjs --references "$rev" coronado-bridge-landing -1,0 0,0
node scripts/assets/installed_transport_dependencies.mjs --detail "$rev" coronado-bridge-landing bay-bridge-1
node --test scripts/assets/test_installed_transport_dependencies.mjs scripts/assets/test_horton_model_inventory.mjs
```

Both suites passed (26 tests), including duplicate, orphaned and inconsistent
negative controls. This is committed-metadata validation only. No model,
texture, renderer or native collider resource was loaded, released or
published. Road Integration head
`5d16dc5b6b251cbad8e35439a4df7492c3cea270` remains an inactive disposable
support-fit trial with unresolved grade, crossfall and overlapping-support
height conflicts, so it is not an accepted dependency candidate. Assets next
compares the first accepted replacement while the existing capture operator
retains cold/warm texture delivery, frame pacing and visual-quality evidence.

### Generated road paint at a sector handoff

At parent `285ff1729cdc69e19b7a37d802269d1675c81121`, removing a cell from
a generated marking's reader list made the projection silently release that
marking while its recorded bounds still crossed into the active cell. The
new regression reproduces this with one triangle crossing x = 512 m. The
projection now checks generated batches against their per-instance sector
coverage before returning a reference count. A paint batch has one owner and
zero authored placement IDs.

Offline installed-source check for `binational_practice`, Coronado Bridge and
village landing, revision `f786ff72879b2acc134aae3755ae703cfd0e4f34`,
map SHA-256 `afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`:
one yellow paint batch had two sector references across (-1, 0) and (0, 0),
one in either cell alone, and zero after both left. The two-cell JSON receipt
had SHA-256 `d4f1d53bf4e1a9e1194c00e7ea44800ae41448b4ca4c841705ea4f03f05537fc`.

```sh
node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory}.mjs
node scripts/assets/installed_transport_dependencies.mjs --references \
  f786ff72879b2acc134aae3755ae703cfd0e4f34 coronado-bridge-landing -1,0 0,0
```

Both suites passed under Node 24.24.0 (27 tests). The implementation and
regression are in `scripts/assets/installed_transport_dependencies.mjs` and
`scripts/assets/test_installed_transport_dependencies.mjs`. The next Assets
comparison needs Road Integration's accepted replacement. The capture operator
owns cold/warm texture and frame pacing measurements on the same playable block.

### Regional cold/warm comparison binds both visits to the effective room

On Assets parent `0529ddc51c2174ebf38947b6f06702fb31777a1c` the comparator
accepted two regional capture exports with only a matching build and map
as world identity. The capture-pair script and its focused test now reject
missing room evidence, a changed room binding, a different effective
document, and a selected map inconsistent with the recording. The three
world IDs may differ within one visit. A successful comparison carries the
five matched fields into the result.

Reproduce with `node --test scripts/assets/test_block_capture_pair.mjs`.
All 27 tests passed on Node 24.24.0, including the synthetic regional pair
and existing museum fixture. The capture operator owns the next test on
the same playable block: collect one real cold/warm pair with room evidence
on both visits, then compare texture delivery and frame intervals. Rendered
quality and physical-device performance still need direct observation.

### Texture and geometry counts between timeline observations

Parent `4bb001c5ec5fb66a69658935d0315f716f69860c`. The comparison in
`scripts/assets/block_capture_pair.mjs` now returns the recorder's p95
texture and geometry counts for each visit alongside the maximum texture
count seen in the slower timeline. Counts describe renderer resources;
their sizes in bytes and visual quality require separate evidence.
Older recordings without a summary return null for its percentile.

The synthetic regression in `scripts/assets/test_block_capture_pair.mjs`
runs the production recorder twice. Every fifth cold frame reports 21
textures, between timeline observations. Both timelines peak at zero,
while the frame-sampled texture p95 is 21 cold and zero warm. Both visits
have geometry p95 of three. Before this change the comparison omitted
the two recorder summaries. Run from the root on Node 24.24.0:

```sh
node --test scripts/assets/test_block_capture_pair.mjs
```

All 28 offline tests passed. The existing capture operator owns the next
measurement on the same playable Bay Loop block with matched effective-room,
build and texture receipts. Staged and physical-device frame cost and visual
quality remain open.

### Resource counts at the first and last block observations

#### Comparing city detail and pending preparation across visits

On parent `602214b070e788ef9704c381ffac82323c020825` the comparator omitted
the city streaming observations recorded by the render probe. In the new
synthetic pair both visits have a 20 ms p95 frame interval and a peak of 12
sampled textures. The cold fixture reports one detailed chunk, five proxy
chunks and two pending preparations at its last observation. The warm
fixture reports six detailed chunks, zero proxies and zero pending.

`scripts/assets/block_capture_pair.mjs` now exposes the per-frame p95 and
sample count alongside timestamped timeline observations for each counter.
Older exports can supply either source independently. Missing observations
are null. The counters describe the client-side city workload. Visual
quality still requires a separate review.

The regression in `scripts/assets/test_block_capture_pair.mjs` failed on
the parent. With Node 24.24.0 all 73 tests passed using
`node --test scripts/assets/test_{block_capture_pair,installed_transport_dependencies,horton_model_inventory}.mjs`.
The capture operator owns the next test using paired stationary recordings
from the same Bay Loop block, build and effective room.

#### Co-observed city representation during an LOD transition

Assets run `asset-lifetime-20261216T0213Z` on draft #627,
`pipeline/asset-lod-tools`, started from
`d5d6619a0276d1fbd063afe4f7b574521fd01738`.

On parent `d5d6619a0276d1fbd063afe4f7b574521fd01738`, the three city
counters could come from different timeline observations. Their individual
summaries could not establish how many detailed-plus-proxy chunks were
represented together, or whether pending preparation had settled at the last
observation.

The comparator now builds a second, co-observed timeline only when detailed,
proxy and pending counts are present on the same observation. It reports the
first and last composition, minimum and peak represented chunks, and whether
the last pending count is zero. A partial observation fails closed; an older
capture with no city counters remains explicitly null. The synthetic cold and
warm visits both retain six represented chunks while moving from 0 detailed / 6
proxy to 1 / 5 and then 6 / 0. The cold fixture still has two pending at its
last observation, while the warm fixture settles to zero. A nonzero pending
count is unresolved preparation evidence, not proof of a network failure.

Reproduce from the repository root with Node 24:

```sh
node --check scripts/assets/block_capture_pair.mjs
node --check scripts/assets/test_block_capture_pair.mjs
node --test scripts/assets/test_{block_capture_pair,installed_transport_dependencies,horton_model_inventory}.mjs
```

All 73 offline test records passed on Node 24.24.0 with zero failures or
skips. Both changed scripts passed syntax checks and `git diff --check`.
This remains synthetic source/tooling evidence. No playable capture, renderer
memory, native collision, visual-quality, staging, multiplayer, catalog,
private-byte, upload, publication, or physical-device result is claimed. The
existing capture operator retains the matched Bay Loop cold/warm run; its
exports can now distinguish complete representation from unfinished
preparation without conflating either with frame time.

Assets run `asset-lifetime-20261216T0046Z` on draft #627,
`pipeline/asset-lod-tools`, started at
`05039baf177d8784b49ce6dda2a95b9875230039`.
The comparison now reports the first and last observed counts of renderer
textures and geometries in each visit, their timestamps, peak, observation
count and net change. One observation gives an unknown net change. A
timeline observation can repeat the recorder's last available value.
Determining individual resource disposal or memory in bytes requires
additional evidence.

In a synthetic pair, both visits peaked at 20 textures and had 20 ms
p95 frame intervals. From 100 ms to 4,900 ms the cold count returned from
20 to its initial 12. The warm count ended at 20, eight above its first
observation. A separate five-second fixture using the production recorder
recorded 50 timeline observations of three geometries from 100 to 5,000 ms.

The comparator and its tests are in `scripts/assets/block_capture_pair.mjs`
and `scripts/assets/test_block_capture_pair.mjs`. Run from the repository root:

```sh
node --test scripts/assets/test_{block_capture_pair,installed_transport_dependencies,horton_model_inventory}.mjs
```

On Node 24.24.0, all 72 offline tests passed with zero skips. The capture
operator owns the next measurement using two stationary exports from the
same Bay Loop block and effective room. Run
`node scripts/assets/block_capture_pair.mjs cold.json warm.json pair.json`
and compare resource counts and frame pacing. Visual review is still open.

### Renderer-summary coverage for paired captures

Parent `f3c8239404f3dceed7805976e82ba16b4973627a`. A renderer percentile can
look complete even when it was computed from only a small part of the frame
window. The cold/warm comparator now records the sample count for draw calls,
triangles, textures and geometries and rejects a present renderer summary if
its sample count differs from the raw frame count by more than one. The
one-sample tolerance covers a capture beginning or ending between the render
probe's before- and after-frame hooks. A genuinely absent legacy summary stays
explicitly null rather than being treated as measured.

The focused synthetic capture records 250 raw frame intervals and 250 texture
and geometry observations on both visits. A 249-observation boundary case
passes and reports its count; a 25-observation texture summary fails instead
of emitting a misleading p95. Reproduce on Node 24 with:

```sh
node --test scripts/assets/test_block_capture_pair.mjs
```

This validates offline receipt completeness only. The capture operator still
owns the real matched cold/warm Bay Loop capture. Texture bytes, renderer
counts, frame pacing and visual quality remain separate outputs, and no asset,
catalog, installed world or runtime activation changed in this checkpoint.

### Create-before-remove transport resource handoff

Assets checkpoint on draft #627, parent
`d9dec05585e077d80ed4ed20735244ef06864208`. The installed transport audit
now compares the current and next 512 m reader sets as an ordered resource
handoff: prepare additions, commit the next readers, then release retired
definitions. Immutable visual and collider revisions used on both sides stay
retained even when their placement instances change. Distinct revisions are
both counted in the temporary handoff union, and placement-level
visual/collider pair IDs remain separate from shared definition identities.

The source-bound Coronado landing control used installed world revision
`f786ff72879b2acc134aae3755ae703cfd0e4f34`. Moving from cell `(-1, 0)` to
`(0, 0)` projected 5 → 8 → 7 active visual definitions and 4 → 7 → 6 active
collider definitions for current, handoff and next sets. The plan adds,
retains and releases 3 / 4 / 1 visual definitions, 3 / 3 / 1 collider
definitions and 3 / 3 / 1 placement pairs. The formatted receipt SHA-256 is
`7cfe43c83d9a29600c672d3a1ce19a44665d11ba14150710111b0a38e41ce802`.

Reproduce on Node 24:

```sh
node --test scripts/assets/test_installed_transport_dependencies.mjs scripts/assets/test_horton_model_inventory.mjs
node scripts/assets/installed_transport_dependencies.mjs --transition \
  f786ff72879b2acc134aae3755ae703cfd0e4f34 \
  coronado-bridge-landing -1,0 --to 0,0 > /tmp/avensky-asset-transition.json
sha256sum /tmp/avensky-asset-transition.json
```

All 29 focused tests passed on Node 24.24.0. The new controls prove that one
shared immutable definition is not disposed between neighboring readers and
that changed visual/collider definitions coexist through the handoff. This is
offline committed-metadata evidence only: no model, texture, renderer, native
collider, installed map, catalog or private asset was loaded, activated or
published. World Core owns the native lifecycle; the existing capture operator
still owns the matched cold/warm playable-block run. The next Assets action is
to apply this transition receipt to Road Integration's first accepted
revision-bound freeway candidate, without activating it.

### Placement identity in a Coronado handoff

On asset-tool parent `35655261244df5936abf5d81e02e60bf6400736c`,
the transition listed the correct visual/collider pair digests but emitted
empty instance lists even for active placements. Each active pair now lists
its saved placement ID on the side of the boundary that owns it.

For `binational_practice` source `f632fb98990b68de5d0e2eebb92a7871489b3742`,
the move from (-1, 0) to (0, 0) adds deck `bay-bridge-0` and its two
parapets, retains deck `bay-bridge-1` and its two parapets, and releases
`coronado-village-apron`. The formatted receipt SHA-256 is
`ac62e708aab6d1a6b4493585057b41f360b959182308b4733c351f54f393cf9f`.

Run from the repository root:

```sh
node --test scripts/assets/test_installed_transport_dependencies.mjs scripts/assets/test_horton_model_inventory.mjs
node scripts/assets/installed_transport_dependencies.mjs --transition f632fb98990b68de5d0e2eebb92a7871489b3742 coronado-bridge-landing -1,0 --to 0,0
```

All 29 offline tests passed on Node 24.24.0. The capture operator owns the
separate cold/warm frame and texture measurements on the same playable block.

### Validate the selected bridge placement against its recorded sector coverage

Asset-tool parent `7af447829d6809e47c993e52752d27d508bc581c`, draft #627.
The detail reader previously accepted a moved placement with an old receipt:
the immutable visual/collider digests still matched, but the reader returned
the new bounds alongside the old resource owners. A synthetic 1,024 m move
reproduced the mismatch. The detail reader now checks the selected placement
against both definitions' ownership and the optional stored pair. Older
receipts without the pair list use the definition ownership directly.

On `binational_practice` source `b485756378838412c63f3ee89c2f7bdae8e6087b`,
Coronado deck `bay-bridge-1` passed with visual and collider readers in
(-1, 0) and (0, 0). The pair SHA-256 is
`3da1bd81e8516d2e19e581d76baed284e42686d0b0490bd1bcb946a652ac4d87`.
The synthetic move fails against either stale receipt and passes after
regeneration, reusing the immutable pair.

Changed files are this checkpoint, `scripts/assets/installed_transport_dependencies.mjs`
and its focused test. All 30 offline tests passed on Node 24.24.0.

```sh
node --test scripts/assets/test_installed_transport_dependencies.mjs scripts/assets/test_horton_model_inventory.mjs
node scripts/assets/installed_transport_dependencies.mjs --detail b485756378838412c63f3ee89c2f7bdae8e6087b coronado-bridge-landing bay-bridge-1
```

Assets can apply the same check to the first accepted freeway replacement.
The capture operator owns the same-block cold/warm texture and frame-pacing
comparison. Runtime residency, effective-room state and device costs remain open.

### Exact sector ownership for disjoint generated road paint

Asset-tool parent `ef88e0a406111c0d39b119227a813ae5fb1e6033`, draft #627.
Generated white or yellow paint is one immutable color batch, but its earlier
sector ownership used the batch's rectangular envelope. Two markings in cells
(-1, 0) / (0, 0) and (2, 0) therefore retained the batch in empty cell (1, 0).

New v2 generated-paint ownership records the exact 512 m cells touched by its
triangles while retaining the conservative batch envelope for validation and
v1 receipt compatibility. The projection deduplicates repeated triangles,
rejects a triangle-cell list that disagrees with its reader inventory and
releases the color batch when a handoff enters only an empty envelope cell.
Authored placement visual/collider ownership remains on v1 because its bounds
are already the intended conservative support contract.

The installed Coronado control on `binational_practice` source
`b485756378838412c63f3ee89c2f7bdae8e6087b` still retains its continuous
yellow batch in both (-1, 0) and (0, 0). The two-cell projection has eight
active visual definitions / 12 visual sector references and seven active
collider definitions / 10 collider sector references. Its JSON SHA-256 is
`0e8f8598418171d604b33da4b89e2efab658e7582a050af3ecaf78ee675944cf`.
The west-to-east create-before-remove plan retains the yellow batch and has
SHA-256 `a1ef291d449d951625e90db998db6614d915b75a4dd82410df93deff75b51291`.

Reproduce from the branch root with Node 24:

```sh
node --test scripts/assets/test_installed_transport_dependencies.mjs \
  scripts/assets/test_horton_model_inventory.mjs
node scripts/assets/installed_transport_dependencies.mjs --references \
  b485756378838412c63f3ee89c2f7bdae8e6087b coronado-bridge-landing -1,0 0,0
node scripts/assets/installed_transport_dependencies.mjs --transition \
  b485756378838412c63f3ee89c2f7bdae8e6087b \
  coronado-bridge-landing -1,0 --to 0,0
```

All 31 focused offline tests passed. This changes source-only audit metadata;
it does not allocate or release renderer/native resources, edit the installed
world, activate a catalog, publish private bytes, measure frame pacing or
establish rendered quality. The existing capture operator retains the real
matched cold/warm playable-block run.

### Sparse validation of generated paint owners

On asset branch parent `f8cc343746ac0a98b2d077b34f8b73220927b410`, two small
paint triangles in sectors (-128,-128) and (128,128) caused validation to
enumerate a 257 × 257 envelope. The auditor now checks each occupied cell
directly against both inclusive coordinate ranges. The test exercises the
two owners, an empty reader and an out-of-envelope claim.

Run `node --test --test-isolation=none --test-name-pattern='distant paint islands' scripts/assets/test_installed_transport_dependencies.mjs`.
In one matched Node 24.24.0 run per version, peak process RSS was 95,304 KiB
before and 44,256 KiB after (Linux child-process rusage). The transport and
Horton test command above passed all 32 cases. The pinned Coronado two-sector
projection retained SHA-256 `0e8f8598418171d604b33da4b89e2efab658e7582a050af3ecaf78ee675944cf`.
Assets owns the same projection on Road Integration's next accepted candidate.
The capture operator owns the separate cold/warm texture and frame measurements.

### Failed-prepare resource ownership

Assets checkpoint on draft #627, parent
`6c254a4471fbbd9c102af77b6bffa61bf76cbfcb`. The transport transition receipt
now states the source-safe failure disposition before reader commit. A failed
prepare retains every current visual definition, collider definition and
placement pair, discards only newly prepared additions, and records zero
current releases. Shared immutable definitions that already serve both sides
remain current resources rather than fabricated additions.

The synthetic west-to-east handoff covers both important cases. Identical
surface definitions retain one visual and one collider definition while the
uncommitted eastern placement pair is discarded. When the eastern surface has
a distinct size/revision, the plan retains the western visual/collider pair
and discards the newly prepared eastern pair; neither path releases current
support on failure. This is an offline ownership recipe, not observed runtime
rollback, native disposal, collision continuity, multiplayer or staging
evidence.

Reproduce with Node 24:

```sh
node --test scripts/assets/test_installed_transport_dependencies.mjs \
  scripts/assets/test_horton_model_inventory.mjs
node scripts/assets/installed_transport_dependencies.mjs --transition \
  b485756378838412c63f3ee89c2f7bdae8e6087b \
  coronado-bridge-landing -1,0 --to 0,0
```

The formatted Coronado transition receipt SHA-256 is
`a07a45d03693a30615e1ad32eb47961fbed467c9afc514b8535bba5584d2b467`.

Road Integration head `773db51161d5bdae350a2ef4ca2996744feb7d2b` keeps
`south-bay-i5-sr905-lane-protected-cut-v1` inactive with a measured
0.597948 m height step, so it is not an accepted replacement for the
revision-bound Assets comparator. The next Assets action remains applying this
receipt to the first accepted candidate. The existing capture operator retains
the real matched cold/warm texture, frame-pacing and visual-quality comparison.

### Successful-commit resource ownership

Assets checkpoint on draft #627, parent
`79a6fe963763867530dda2c9b58495cc8a05e36e`. The transport transition now
records the success disposition that complements the failed-prepare receipt.
Prepared additions are activated with the next reader set, shared immutable
definitions retain their next-reader references, and retired definitions and
placement pairs are released only after the commit. Every category records
zero releases before commit and its resulting active count must match the
next-reader projection.

The synthetic revision-changing handoff proves the full replacement case:
one prepared visual/collider/pair is activated, the matching old resource is
retired, and the eastern placement ID replaces the western placement ID
without mixing their visual/collider pair revisions. The source-bound
Coronado move from cell (-1, 0) to (0, 0) activates 3, retains 4 and retires 1
visual definition; activates 3, retains 3 and retires 1 collider definition;
and activates 3, retains 3 and retires 1 placement pair. Its resulting active
counts are 7 visuals, 6 colliders and 6 placement pairs, exactly matching the
next-reader projection. The formatted receipt SHA-256 is
`98d8420dbeaf1553905e916ed3a4091c6273bf70074111e0e9fed5cef0799245`.

Reproduce with Node 24:

```sh
node --check scripts/assets/installed_transport_dependencies.mjs
node --check scripts/assets/test_installed_transport_dependencies.mjs
node --test scripts/assets/test_installed_transport_dependencies.mjs \
  scripts/assets/test_horton_model_inventory.mjs
node scripts/assets/installed_transport_dependencies.mjs --transition \
  b485756378838412c63f3ee89c2f7bdae8e6087b \
  coronado-bridge-landing -1,0 --to 0,0
```

All 34 focused offline tests passed on Node 24.24.0. This remains a
committed-metadata ownership recipe: it does not observe renderer/native
allocation, resource disposal, collision continuity, effective-room state,
multiplayer, frame pacing, staging or physical-device behavior. World Core
owns runtime lifecycle enforcement. Assets next applies both success and
failure dispositions to Road Integration's first accepted revision-bound
candidate; the inactive 0.597948 m-step candidate remains ineligible.

### Coronado handoff planning cost

On `pipeline/asset-lod-tools`, the planner at parent `692f3c962f658ce0a90e2acd37956a17ccced65f`
rebuilt and validated identical placement pairs for the current, next and combined
reader sets. The planner now validates once per synchronous call. The legacy-receipt
test compares complete plans and corrupts a previously validated receipt to check
that a subsequent call rejects it.

On Node 24.24.0, the median batch mean fell from 1.115 to 0.625 ms per plan
for the Coronado landing moving from (-1,0) to (0,0). The benchmark times
in-memory planning after source extraction. It warms both implementations with
100 calls each and alternates their order across seven batches of 200 calls each.
The formatted CLI receipt retained the SHA-256 above. All 34 focused tests passed.

To repeat from the repository root, fetch the pinned world commit in the preceding
section and run these commands in Bash with Node 24:

```sh
bench_dir=$(mktemp -d)
git show 692f3c962f658ce0a90e2acd37956a17ccced65f:scripts/assets/installed_transport_dependencies.mjs > "$bench_dir/parent.mjs"
PARENT_MODULE="$bench_dir/parent.mjs" node --input-type=module - <<'JS'
import assert from 'node:assert/strict';
import * as current from './scripts/assets/installed_transport_dependencies.mjs';
const prior = await import(process.env.PARENT_MODULE);
const source = await current.installedTransportDependencyReceipt('b485756378838412c63f3ee89c2f7bdae8e6087b');
const args = [source.routes.find(r => r.id === 'coronado-bridge-landing').resources, [[-1,0]], [[0,0]]];
const planners = [prior.planTransportResourceTransition, current.planTransportResourceTransition];
assert.deepEqual(planners[0](...args), planners[1](...args));
for (let i = 0; i < 100; i++) for (const plan of planners) plan(...args);
const times = [[], []];
for (let batch = 0; batch < 7; batch++) for (const i of (batch % 2 ? [1,0] : [0,1])) {
  const start = performance.now();
  for (let j = 0; j < 200; j++) planners[i](...args);
  times[i].push((performance.now() - start) / 200);
}
console.log(times.map(series => series.sort((a,b) => a-b)[3]));
JS
node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory}.mjs
```

Assets next runs the same audit on the first accepted road replacement.
The capture operator owns the separate playable-block texture and frame measurements.

### Southbound I-805 Exit 8 ramp resources · December 15

Assets checkpoint on draft #627, parent `dbbe1760e77f32edff8443bff94023a7a177442f`.
The audit can select either Exit 8 branch in the shared #638 draft. It uses the
numbered panel and pier IDs from that draft, generates the selected panels'
paint, and provides the existing static thumbnail, individual placement detail
and sector handoff for each branch. The inventory covers ramp panels and piers.
It excludes the adjacent freeway mainlines, seam connectors and traffic routing.

World `binational_practice` at `426743255bf5d92aee11a289e466a6f7de2d6c39`,
map SHA-256 `c43e89455b69690a299e218f76616e6a66553babd6a2bb89e1ccb5ff9052814c`.

| Exit 8 branch | Pavement panels | Solid piers | Unique placement visuals / colliders | Generated paint batches | Visual/collider revision pair |
| --- | ---: | ---: | ---: | ---: | --- |
| Outside to SR-54 east, ramp 3 | 2 | 1 | 3 / 3 | 2 | `d68a2a3d74a219c4bb063c5c4fa69a82df728563735db459066059f4a229202c` |
| Inside to SR-54 west, ramp 4 | 2 | 4 | 6 / 6 | 2 | `310b63c8988cbdbc51bd277c091d24901e4fd8c532775bf29702fa8bed41e524` |

Both branches changed placement IDs, paint, visual definitions, collider definitions
and bounds since `ea8644b1e89148e6f3836b76b8c2ec8a696854c3`.
The westbound projection from cell (1,1) to (0,1) retains panel
`south-bay-ramp-i805-sr54-4-0-44`, adds three placement pairs and retires two
after commit. The combined working set contains six placement pairs.
Formatted handoff SHA-256: `9a1fc164a262126bbf4a775e2559bc6b8cd2d8b73b74208e90ca23b332419615`.

Run from a checkout containing both world commits with Node 24:

```sh
road=426743255bf5d92aee11a289e466a6f7de2d6c39
prior=ea8644b1e89148e6f3836b76b8c2ec8a696854c3
audit=scripts/assets/installed_transport_dependencies.mjs
node --test scripts/assets/test_installed_transport_dependencies.mjs scripts/assets/test_horton_model_inventory.mjs
for branch in i805-south-sr54-east i805-south-sr54-west; do
  node "$audit" --route "$road" "$branch"
  node "$audit" --compare "$prior" "$road" "$branch"  # exits 1 for changed resources
done
node "$audit" --transition "$road" i805-south-sr54-west 1,1 --to 0,1
node "$audit" --detail "$road" i805-south-sr54-west south-bay-ramp-i805-sr54-4-0-44
```

All 35 focused offline tests passed on Node 24.24.0. Both route receipts were
complete, each cross-revision comparison detected changes, and the same-revision
westbound control passed. Independent Validation can check contact on the
retained panel against the matching room revision. Native support, the effective
room revision, and the capture operator's cold/warm frame and texture measurements
remain open.

### Northbound Exit 8 asset handoff · December 15

On parent `7ee30e978488f29d19c5c92f9b90c8a2506038da`, the audit could
select only the **southbound** I-805 ramps numbered 3 and 4. The shared
highway handoff's inside-west and outside-east fork is **northbound**.
The preceding checkpoint measures the southbound placements. For the
photo-referenced northbound approach, use the two selections below.

Both selections read `binational_practice` from road draft #638 at
`426743255bf5d92aee11a289e466a6f7de2d6c39`, map SHA-256
`c43e89455b69690a299e218f76616e6a66553babd6a2bb89e1ccb5ff9052814c`.

| Northbound selection | Source ramp | Authored resources in cell (1,1) | Route visual/collider revision pair |
| --- | --- | --- | --- |
| Outside to SR-54 east | 1 | 2 pavement panels, 1 solid pier, 2 generated paint batches | `8e1eacc3fad6eadfed09d17f5ba026ff5b02da0ce446dd8c3dddfbae87973bfb` |
| Inside to SR-54 west | 2 | 2 pavement panels, 1 solid pier, 2 generated paint batches | `9b4094848d6bbbe7f3aa7b5119aebc44531c24bd69d73a3778805a9ff0fa618c` |

Together the two scoped inventories have six distinct placement visuals,
six distinct collider definitions and four generated paint definitions.
The selected east pier `south-bay-pier-ramp-i805-sr54-1-295` has resource
pair `638f7a4a633cd07b2ac39eadd3eeece2acaac0c37b027e71ef58228a6d1f8e70`.
Its detail output now identifies the Git revision, map path and digest, and
route revision pair so a reviewer can match an individual placement to its
inventory. These scopes cover the named ramp panels and piers. Mainline decks,
surveyed structure identity and native clearance need separate evidence.

Run from the repository root on Node 24 with the road commit fetched:

```sh
road=426743255bf5d92aee11a289e466a6f7de2d6c39
audit=scripts/assets/installed_transport_dependencies.mjs
node --test scripts/assets/test_installed_transport_dependencies.mjs scripts/assets/test_horton_model_inventory.mjs
node "$audit" --route "$road" i805-north-sr54-east
node "$audit" --route "$road" i805-north-sr54-west
node "$audit" --detail "$road" i805-north-sr54-east south-bay-pier-ramp-i805-sr54-1-295
```

All 36 focused tests and both syntax checks passed. Both route receipts
were complete and the selected pier matched the map, route and placement
digests. Changed files are the audit, its focused transport test and this
checkpoint. Independent Validation can use the two route IDs once the
effective room revision is known. The existing capture operator owns the
same-block cold/warm texture and frame-pacing comparison. Those measurements
and native collision acceptance remain open.

### Pier elevations within one sector · December 15

On parent `5a39e5e383c0ebeb37923194a4dc66c8ea223ef3`, a disposable fixture
raised a pier by 0.5 m. Detail inspection accepted the old receipt and returned
the new bounds with the old route revision. Its shared mesh/collider definitions
and horizontal sector were identical across the move.

The audit now checks the selected placement's ID, name, position, yaw and
size against a compact placement digest. Legacy receipts verify those fields
through their existing route visual digest. The regression rejects the stale
receipt in both formats and accepts a refreshed receipt with the original
shared resource pair. The fixture did not move a committed road object.

Road draft `426743255bf5d92aee11a289e466a6f7de2d6c39` was read separately.
Its actual northbound outside-east pier `south-bay-pier-ramp-i805-sr54-1-295`
has placement digest `6430ecc7de62188f39db8eb8635a5e94ae9f451ce15c664eb72bba34f5af3281`
and resource pair `638f7a4a633cd07b2ac39eadd3eeece2acaac0c37b027e71ef58228a6d1f8e70`.

Reproduce from the repo root with the road revision fetched:

```sh
node --test scripts/assets/test_installed_transport_dependencies.mjs scripts/assets/test_horton_model_inventory.mjs
node scripts/assets/installed_transport_dependencies.mjs --detail 426743255bf5d92aee11a289e466a6f7de2d6c39 i805-north-sr54-east south-bay-pier-ramp-i805-sr54-1-295
```

All 37 focused tests passed on Node 24.24.0 with zero skips. Both scripts
passed syntax checks. Changes cover the transport audit, its test and this
checkpoint. Independent Validation can compare the placement and resource
digests against the effective room when available. The capture operator
retains the cold/warm texture and frame-pacing comparison.

### Silver Strand–National City tunnel candidate resources · December 15

Run `asset-tunnel-audit-20261215T1916Z` on `pipeline/asset-lod-tools`
started from parent `e6161de6343a93b959236e43a4d3f8d183235bf1`. Its scheduled claim
expiry was `2026-12-15T20:30:00Z`; the source claim is released by the commit
containing this checkpoint. Draft PR #627 remains the Assets lane.

The opt-in route `silver-strand-national-city-tunnel` reads the public tunnel
candidate from road draft #638 at
`426743255bf5d92aee11a289e466a6f7de2d6c39`. It is deliberately absent from
the default installed-world inventory because the exact effective staging room
has not been established. Its committed `binational_practice` map SHA-256 is
`c43e89455b69690a299e218f76616e6a66553babd6a2bb89e1ccb5ff9052814c`.
The route selector accepts only `south-bay-tube-{road,roof,walls}-<number>`;
the adjacent `south-bay-glass-run-*` course and preview-like IDs do not belong
to the public tunnel receipt.

| Source accounting | Measured value |
| --- | ---: |
| Road panels | 24 |
| Solid tunnel roofs | 19 |
| Solid paired wall assemblies | 19 |
| Total solid placements / solid part boxes | 62 / 81 |
| Unique visual definitions / visual instances | 59 / 62 |
| Unique collider definitions / collider instances | 59 / 62 |
| Collider-paired placement instances | 62 |
| 512 m reader cells | `(-1,1)` through `(1,1)` |

The receipt is complete: no surface or lining role is missing, every selected
placement has enabled collision metadata, and no unsupported pavement or lining
ID was found. Route visual/collider pair SHA-256 is
`2dcd9ce06dba326e4d508bf1d32b27cdf58bbfbb52481572c8dd621af7b46cf0`;
formatted receipt SHA-256 is
`9c4be20d827c80c8c68e63d08b7cdc222cd47d2318c51bbfaad221906adad9f0`.
The selected on-demand detail `south-bay-tube-roof-10` is bound to placement
revision `8e3f5fe5fded15a58b5f9dd8e8aa4d24f9e4d87d60179b9fc5ade1b6d612717b`
and visual/collider resource pair
`e52c939e2bd7b4cf74f78180d58c7e892798d9a5c77433bb8872d660ff46c0d9`.

Moving the reader from cell `(-1,1)` to `(0,1)` produces the existing
prepare-additions → commit-next-readers → release-retired order. The temporary
union contains 56 visual definitions, 56 collider definitions and 59 placement
pairs before the western reader can leave. The failure disposition retains all
seven current definitions and pairs and releases none of them. These are
metadata ownership counts, not measured renderer or Rapier allocations.

Reproduce from the repository root with Node 24 after fetching the road commit:

```sh
road=426743255bf5d92aee11a289e466a6f7de2d6c39
audit=scripts/assets/installed_transport_dependencies.mjs
node --check "$audit"
node --check scripts/assets/test_installed_transport_dependencies.mjs
node --test scripts/assets/test_installed_transport_dependencies.mjs \
  scripts/assets/test_horton_model_inventory.mjs
node "$audit" --route "$road" silver-strand-national-city-tunnel
node "$audit" --detail "$road" silver-strand-national-city-tunnel south-bay-tube-roof-10
node "$audit" --transition "$road" silver-strand-national-city-tunnel -1,1 --to 0,1
```

The focused transport suite passed 35/35, and the combined owned transport and
Horton instancing suites passed 38/38 with zero skips. This
is offline committed-source evidence only. It does not establish installed-room
activation, native collision, tunnel clearance, driving, multiplayer, texture
quality, memory, tick/frame pacing, staging or physical-device acceptance.
Independent Validation owns the later exact-room clearance/contact repeat. The
existing capture operator retains the cold/warm texture and frame-pacing
comparison on the playable block.

### Silver Strand tunnel wall-side collision audit

Run `asset-tube-wall-sides-20261215T1943Z` completed its source claim on
`pipeline/asset-lod-tools` (draft #627, parent `d6a0c93c994015fd4fb3d87c345cbd1ab47cda42`).
The parent reported a complete dependency set after a fixture disabled either
one of a wall assembly’s two collision boxes. The transport audit and its
focused test now check for a positive-volume solid box on each side of local
Z and a matching roof/walls placement ID per enclosed segment. Either
direction of a missing partner is reported by ID. Open approach panels have
no roof requirement. These checks establish authored dependencies only.

On road candidate `426743255bf5d92aee11a289e466a6f7de2d6c39`, all 19 wall
assemblies passed both side checks and all 19 roofs had matching walls.
The source map digest is recorded above. Receipt SHA-256 is
`ad330d7a71c93f9c8867e7af46d0fdacd0efea84f50f70e779c2bce9d818bfa6`.
From the repository root, repeat the two-suite test and scoped route command
above. Node 24.24.0 passed 38/38 tests, including same-side solid boxes and a
missing partner. The changed files are the transport audit, its test, and
this checkpoint. Independent Validation owns native contact and clearance
on the effective room. The playable-block capture owner retains the cold/warm
texture and frame-time measurement.

### Silver Strand enclosed span floor ownership

On draft #627, parent `35e2c8eea1cd6a89a9daafb61e93a23a550056b7`,
an open approach made the receipt pass even after the floor of an enclosed
span was removed. The transport audit now resolves each roof and wall placement
to its numbered excavated road and tests its centre against the floor's enabled
box footprints in the floor's local coordinates. A missing floor is reported
once per span. A displaced lining anchor names both affected placements.

On road candidate `426743255bf5d92aee11a289e466a6f7de2d6c39`, 19 roof and
19 wall assembly centres matched their 19 floors. The five open approaches
required no lining. The scoped source receipt was complete, SHA-256
`17de45b4d7f51f2290c0267b33f42d632baed1d74714ca976a1de3dc2b3d0612`.
This measures horizontal source alignment at one point per lining placement.
Vertical clearance and continuous wheel support require independent native evidence.

Reproduce from the repository root with Node 24.24.0:

```sh
node --test scripts/assets/test_installed_transport_dependencies.mjs scripts/assets/test_horton_model_inventory.mjs
node scripts/assets/installed_transport_dependencies.mjs --route 426743255bf5d92aee11a289e466a6f7de2d6c39 silver-strand-national-city-tunnel
```

The regression failed on the parent and the updated two-suite run passed
39/39 with zero skips. Changed files are the scoped audit, its transport test
and this checkpoint. Independent Validation owns clearance and contact on
the effective room. The assigned capture operator owns the cold/warm measurements.

### Regional cold/warm texture identity

On parent `8becca66920de1c9e45425baaa2c9bad5577b4ad`, the generic paired
capture comparator accepted a supplied cache-body digest that disagreed with
the selected texture in either visit to the same regional document. The
museum-specific check already caught that discrepancy. Both entry points now
use the same comparison. Each visit reports whether a supplied body digest
matched, and the pair counts matching visits. Receipts without a body digest
remain usable for transfer and frame measurements.

Changed files are `scripts/assets/block_capture_pair.mjs`,
`scripts/assets/museum_block_capture.mjs`, the paired-capture test and this
checkpoint. The synthetic regional regression failed before the fix. All 68
records passed with zero skips on Node 24.24.0 using:

```sh
node --test scripts/assets/test_block_capture_pair.mjs scripts/assets/test_installed_transport_dependencies.mjs scripts/assets/test_horton_model_inventory.mjs
```

The capture operator's next test is to compare two actual stationary exports
from the same playable block and effective document with the existing
`block_capture_pair.mjs cold.json warm.json pair.json` command under Node.
The synthetic exports supply no playable frame time or visual-quality result.

### Installed bridge barrier vertical profiles

Run `asset-barrier-profile-20261215T2218Z` started from draft #627 parent
`e37a0d99bff55115139aec6a82c91a385e8e7dbd`. The source claim is released
by the commit containing this checkpoint. A transport receipt previously
treated enabled terrain collision as sufficient even when a parapet row had
collapsed to zero authored height. The audit now records each barrier's
collision kind, row count, collision-triangle count, minimum vertical extent
and maximum centre-to-centre segment distance. An enabled terrain barrier
fails closed when any row has no vertical extent. The regression proves that
case separately from a missing collider.

The installed source remains revision
`f786ff72879b2acc134aae3755ae703cfd0e4f34`, with committed
`binational_practice` map SHA-256
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`.
All ten selected parapets across the three existing bridge receipts had
enabled vertical terrain collision profiles:

| Route | Barriers | Rows | Collision triangles | Minimum authored height | Largest reported segment |
| --- | ---: | ---: | ---: | ---: | ---: |
| Coronado bridge landing | 4 | 128 | 248 | 1.390 m | 13.099 m |
| Matadero bridge | 2 | 20 | 108 | 1.800 m | 13.932 m |
| Internacional deck | 4 | 51 | 282 | 1.800 m | 18.124 m |
| Total | 10 | 199 | 638 | 1.390 m | 18.124 m |

Reproduce from the repository root with Node 24.24.0 after fetching the
installed source revision:

```sh
node --check scripts/assets/installed_transport_dependencies.mjs
node --check scripts/assets/test_installed_transport_dependencies.mjs
node --test scripts/assets/test_installed_transport_dependencies.mjs \
  scripts/assets/test_horton_model_inventory.mjs \
  scripts/assets/test_block_capture_pair.mjs
for route in coronado-bridge-landing matadero-bridge internacional-deck; do
  node scripts/assets/installed_transport_dependencies.mjs --route \
    f786ff72879b2acc134aae3755ae703cfd0e4f34 "$route"
done
```

All 69 owned synthetic records passed with zero skips. The three source-bound
route receipts were complete with no unresolved dependency. This is offline
committed-source geometry and collision-metadata evidence. It does not prove
continuous side coverage between sampled rows, native Rapier contact,
breakaway behavior, driving, the effective room, staging, multiplayer,
rendered quality, memory or frame pacing. Independent Validation owns native
side-contact acceptance on a pinned road release. The existing capture
operator retains the actual cold/warm texture and frame-pacing comparison.

### Missing final city LOD observation in paired captures

On `pipeline/asset-lod-tools` at parent `688f7edce90a9b4b6f5a32ed0d521f0b4de20d4c`,
a synthetic stationary capture recorded zero pending assets at 0 ms and
omitted all three city metrics at 4900 ms. The comparison reported
`settledAtEnd: true`. The comparator now returns `null` whenever the last
timeline point lacks city metrics. Its `last` field still reports the time
and counts actually observed. A complete final observation continues to
report whether the pending count was zero.

Changed `scripts/assets/block_capture_pair.mjs` and its paired-capture test.
Reproduce with `node --test scripts/assets/test_block_capture_pair.mjs`.
All 33 offline tests passed on Node 24.24.0, including earlier pending counts
of both zero and two. The capture operator's next measurement is the cold
and warm visit to the same playable block with the effective room revision,
texture receipt, frame intervals and final city metrics recorded for each.

### Collapsed faces in positive-height barrier strips

At parent `7dfe4fcf7c9419166bb14621191f5dc819281304`, duplicating one
lower parapet vertex across neighboring rows left both rows 2 m tall. The
transport audit returned complete even though one of the two grid faces
had zero area. The regression now exercises that case. The audit uses
the World Builder terrain validator and reports its reason against the
placement in the route receipt and revision comparison.

On main `750cb15be6949ab64d5ac8a5c7b348f2ad17a4ef`, map
`binational_practice` SHA-256
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`,
all ten audited parapets passed this source check. Coronado accounts for
248 grid triangles, Matadero 108 and Internacional 282.

Changed files are this checkpoint, `scripts/assets/installed_transport_dependencies.mjs`
and `scripts/assets/test_installed_transport_dependencies.mjs`. From the repository
root with Node 24 and the target commit fetched:

```bash
node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory,block_capture_pair}.mjs
for route in coronado-bridge-landing matadero-bridge internacional-deck; do
  node scripts/assets/installed_transport_dependencies.mjs --route 750cb15be6949ab64d5ac8a5c7b348f2ad17a4ef "$route"
done
```

All 70 offline tests passed. Independent Validation owns side-contact replay
on the accepted road and effective room. The block capture operator owns
the matched cold/warm texture and frame-pacing measurement.

### CPU submission time in the cold/warm block comparison

At draft #627 parent `17fba37606ab264710a1a0fb41578bd412bd3509`,
the paired report dropped the Performance recorder's `cpuSubmitMs` summary.
The render probe measures elapsed time between its before-render and
after-render hooks. Each visit now reports its own p95 in milliseconds and
sample count. Missing measurements return null. Fractional milliseconds are
valid, and the existing per-frame coverage check also applies to this metric.

In the synthetic recorder regression both visits had a 20 ms frame p95,
while CPU submission p95 was 6.125 ms cold and 1.25 ms warm over 250 samples
each. These are fixture inputs. The report keeps frame intervals, render
submission time, texture delivery, and visual review separate.

Changed this checkpoint, `scripts/assets/block_capture_pair.mjs`, and
`scripts/assets/test_block_capture_pair.mjs`. Two focused assertions failed
before the fix. On Node 24.24.0 the following command passed all 75 offline
tests with zero skips:

```sh
node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory,block_capture_pair}.mjs
```

The capture operator owns the next measurement on the same playable block
with matching effective room, renderer settings and selected texture. Report
the observed submission-time distribution alongside the frame intervals.
GPU time and visual quality require their own evidence.

### CPU submission distribution in the cold/warm block comparison

Run `asset-block-cpu-distribution-20261216T0710Z` started from draft #627
parent `f9770972f9bc9b00cee29799a2e05e9ae9b08179`. The paired report previously
kept only the Performance recorder's CPU submission p95 even though current
exports also contain the mean, p50, p99 and standard deviation. The comparator
now retains the complete measured distribution and sample count. Legacy
p95-only exports remain readable; a partially populated current distribution,
non-finite value or unordered percentile fails closed.

Changed files are `scripts/assets/block_capture_pair.mjs`, its focused test
and this checkpoint. The focused synthetic capture first failed because the
extra distribution fields were absent. Reproduce from the repository root:

```sh
node --check scripts/assets/block_capture_pair.mjs
node --test scripts/assets/test_{block_capture_pair,installed_transport_dependencies,horton_model_inventory}.mjs
```

This is offline comparator evidence only. The constant fixture samples do not
measure a playable block, GPU time, visual quality, memory, staging or a
physical device. The existing capture operator still owns matched cold/warm
visits with the same effective room, camera, renderer settings and texture.

### Frame interval distribution in the cold/warm block comparison

Run `asset-block-frame-distribution-20261216T0015PT` continued draft #627
from exact remote head `d832dd5a4e96c2b9c1d6fb1619ca1f5ddba370e7`. The paired report previously
retained frame p50, p95 and p99 plus stall totals, but discarded the recorder's
mean and standard deviation. Both visits now retain the complete distribution
derived from their validated raw frame intervals: sample count, mean, p50, p95,
p99 and standard deviation. Delivery timing, CPU submission and visual review
remain separate fields.

The synthetic regression uses 250 alternating 10/30 ms intervals for the cold
visit and 250 constant 20 ms intervals for the warm visit. Both have a 20 ms
mean, while their standard deviations remain 10 ms and 0 ms respectively.
These are fixture values, not playable performance measurements.

Changed files are `scripts/assets/block_capture_pair.mjs`, its focused test
and this checkpoint. Reproduce from the repository root on Node 24.24.0:

```sh
node --check scripts/assets/block_capture_pair.mjs
node --test scripts/assets/test_{block_capture_pair,installed_transport_dependencies,horton_model_inventory}.mjs
```

The existing capture operator still owns matched cold/warm visits on the same
playable block, effective room, camera, renderer settings and selected texture.
GPU time, visual quality, native gameplay, staging and physical-device evidence
remain open. No catalog, private bytes, installed map, runtime or production
system changed.

### Horton storefront ownership across two sector readers

Run `asset-horton-readers-20261216T0110PT` adds an optional sector selection
to the Horton metadata inventory on draft #627, parent
`5be0e01112f548241238c2ae2673597cbed051ee`. The command retains the
visual/collider pair digest and placement-level masks. A storefront spanning
two selected sectors appears in each reader list and once in the union.

Source was `binational_practice` at `e5538aceb9724de52be45b7444d93a65ec425bff`,
map SHA-256 `afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`.
The report also binds the model catalog and dependency registry hashes.

| Selected 512 m cells | Distinct placements | Visual/collider pairs | Distinct LOD0 visual digests |
| --- | ---: | ---: | ---: |
| (-1, 0) | 6 | 5 | 5 |
| (0, -1) | 4 | 4 | 4 |
| Both | 9 | 5 | 5 |

Both cells reference `bin-horton-shop-0`. Removing the (0, -1) reader
keeps all five definitions for the six placements in (-1, 0). This measures
authored ownership from bounds. Decoded memory, draw calls, the effective
room, and cold/warm frame costs require a runtime capture.

Changed files are `scripts/assets/horton_model_inventory.mjs`, its focused
test and this checkpoint. Node 24.24.0 passed all 77 focused tests, zero skipped.
From the repository root with the source revision fetched:

```sh
node --test scripts/assets/test_{horton_model_inventory,installed_transport_dependencies,block_capture_pair}.mjs
node scripts/assets/horton_model_inventory.mjs e5538aceb9724de52be45b7444d93a65ec425bff --cells -1,0 0,-1
```

Next runtime measurement belongs to the existing capture operator. Collect
the selected texture and frame intervals on matched cold/warm visits to the
same playable block. Assets can compare the exports against their bound revisions.

### Enabled storefront collision triangles per sector selection

On draft #627, parent `f93bea64ec91e1aee704c426bd5ea4353fe920f6`,
the Horton inventory now counts catalog triangle triplets per solid placement
for roles whose visibility and collision masks are both enabled. The sector
union sums each placement once, including storefronts shared across cells.
On world source `e5538aceb9724de52be45b7444d93a65ec425bff`, cell (-1, 0)
has 88 enabled triangles and (0, -1) has 64. Together they have 128 across
nine placements and five visual/collider pairs. Adding the cell totals would
double-count 24 triangles on the shared storefront.

Reproduce with Node 24 from the repository root:

```sh
node --test scripts/assets/test_horton_model_inventory.mjs
node scripts/assets/horton_model_inventory.mjs e5538aceb9724de52be45b7444d93a65ec425bff --cells -1,0 0,-1
```

All four inventory tests passed, including mask exclusion and reader overlap.
The figures describe authored collision metadata. The capture operator owns
the next matched cold/warm playable-block measurement.

### Animated foliage transparency contracts

Run `asset-tree-material-contract-20261216T0320PT` started from draft #627
parent `5da003eac762b23630874fff459e69e2fd049748`. The optional verified-local
tree audit already rejected missing core texture and sampler references and
classified repeated image bytes by alpha mode. It did not validate or report
the material-level foliage properties that distinguish a two-sided cutout
from an otherwise identical one-sided or alpha-scaled variant.

The reusable binding audit now validates each material's alpha mode, cutoff,
double-sided flag and four-component base-color factor. Its aggregate receipt
counts opaque, mask, blend, double-sided, alpha-scaled and ignored-cutoff
materials without emitting model, material, image or path identifiers. Shared
image candidates now conflict when double-sided state or base-color alpha
differs, in addition to the existing role, sampler, UV and alpha-mode checks.

Reproduce from the repository root with Node 24:

```sh
node --check scripts/assets/texture_roles.mjs
node --test scripts/assets/test_tree_lod_audit.mjs
node scripts/assets/tree_lod_audit.mjs
node --test --test-concurrency=1 \
  scripts/assets/test_{environment_cost,tree_lod_audit,canopy_lifetime,pass_through,installed_transport_dependencies,horton_model_inventory,block_capture_pair}.mjs \
  frontend/tests/{world-rail-runs,world-transport,geo-tree-render}.test.mjs
```

The focused tree suite passed 9/9 and the wider owned source run passed
139/139 with zero skips on Node 24.24.0. The tests use generated GLBs only.
No private tree bytes, live catalog, renderer, collision world or production
system was read or changed. An actual aggregate receipt remains gated on the
existing authorized recovery root. Rendered leaf quality, decoded alpha
coverage, foliage pass-through collision, frame pacing and physical-device
behavior remain separate evidence. The next Assets step is to run this
aggregate against the authorized recovered tree set when it is available,
without exposing model paths or private bytes.

### Decoded animated foliage alpha coverage

Run `asset-tree-alpha-coverage-20261216T0420PT` continued draft #627 from
exact remote parent `4f7b2814953aa77dbaa13af2bffb2eea4a6a7ae4`. The declared
material receipt could distinguish masked, blended and opaque foliage, but it
could not say whether a verified embedded mask actually contains both visible
and discarded texels.

The new local-only `tree_alpha_coverage.py` verifies the six existing Birch 1
and Pine 3 catalog identities, file sizes and SHA-256 values before decoding
embedded PNG/JPEG base-color images with Pillow. It applies base-color alpha
and mask cutoff per material, keeps opaque/mask/blend semantics separate,
decodes a repeated image once and counts every material binding. The output is
aggregate-only: it emits no path, label, index, digest or image bytes. Uniform
mask bindings are surfaced for review. Invalid recovery paths, external image
references, malformed GLBs, broken bindings, unsupported formats and decode
failures fail closed.

```sh
python3 -m py_compile \
  scripts/assets/{tree_alpha_coverage,test_tree_alpha_coverage}.py
python3 -B scripts/assets/test_tree_alpha_coverage.py
node --test scripts/assets/test_tree_lod_audit.mjs
node scripts/assets/tree_lod_audit.mjs
```

The four Python regressions use generated GLBs/PNGs only; the existing nine
tree source tests and catalog audit remain unchanged. No authorized recovery
root was available, so no actual tree alpha receipt, private model read,
rendered-quality result, collision result, runtime sharing, frame pacing,
staging or physical-device evidence is claimed. Next, run both aggregate audits
against the same authorized recovered root and compare declared material state
with decoded coverage before proposing any shared texture or foliage change.

### Cold/warm capture end-state correction

Draft #627, branch `pipeline/asset-lod-tools`, tested from parent
`b9490b1ed2970cd3787b75c11d73ac29acf058af`. A synthetic five-second run
through the existing PerformanceRecorder finished with two pending assets.
The last city observation recorded zero. This reproduced both with a last
observation at 4900 ms and one at 4999.6 ms that exported as 5000 ms.
The previous comparator reported a settled end state in both cases.

`scripts/assets/block_capture_pair.mjs` now reports the pending count at
its recorded time and exposes `settledAtLastObservation`. Schema v1 has no
explicit terminal city observation, so `settledAtEnd` is unknown even when
the rounded timestamp equals the requested duration.

Reproduce with `node --test scripts/assets/test_block_capture_pair.mjs`.
All 36 offline tests passed on Node 24.24.0. The capture operator owns the
next test on the same playable block with paired cold/warm exports and a
matching effective room digest. Staging frame cost and visual quality still
require those observations.

### Cross-sector resource identity at the Coronado landing

On draft #627, parent `be2ef82b38b28269e5aee48167b8236d9d3fb2c4`, a synthetic
two-sector fixture reproduced double counting when each sector contributed
a separate definition record for the same immutable revision. Each placement
and its coverage were individually valid. The transport audit now checks
revision uniqueness within each visual or collider inventory before computing
reader counts or preparing a transition. Shared placements under one definition
continue to use the existing reference-counting path.

Changed tooling and tests are in `scripts/assets/installed_transport_dependencies.mjs`
and `scripts/assets/test_installed_transport_dependencies.mjs`. Reproduce with Node 24:

```sh
node --test scripts/assets/test_installed_transport_dependencies.mjs
node scripts/assets/installed_transport_dependencies.mjs --transition e5538aceb9724de52be45b7444d93a65ec425bff coronado-bridge-landing -1,0 --to 0,0
```

All 39 offline tests passed. The installed source control for `binational_practice`
produced 8 visual definitions, 7 collider definitions and 7 placement pairs
across the two cells. Four visual and three collider definitions survive the
handoff. The route revision pair is
`ec72b78e2b1792a6a76918e38bf780fe0092cdc984b3455549039ae25ee8deca`.
The capture operator owns the measured cold/warm comparison on a matching
effective room and device. Runtime resource lifetime and frame cost remain open.

### Multi-route immutable resource union

Draft #627 continues from exact parent
`e144d4b4673afa24c8067fa14a4fd2be683c42b3`. The existing per-route reader
projection could retain one immutable definition across neighboring sectors,
but it did not provide a world-level union when separate bridge, tunnel or
barrier assemblies referenced the same definition. Adding per-route counts
would overstate the resource lifetime for a sector containing both routes.

`projectTransportRouteResourceUnion` now validates each selected route's
visual/collider pairs, merges immutable definitions by revision, and counts a
sector reader once per definition across route boundaries. Placement pairs and
instance IDs remain distinct. Duplicate route selections, unknown routes and
one placement resolving to conflicting cross-route resource pairs fail closed.
The `--route-union` command exposes the same projection for committed public
source revisions.

The synthetic regression places two independent barrier instances from two
route receipts in one 512 m sector. They retain one visual definition and one
collider definition with one sector reference each, while retaining two
placement pairs. Moving the second instance into the adjacent sector produces
two definition references. These are fixture assertions, not renderer or
native allocation measurements.

The source-bound control used `binational_practice` at
`e5538aceb9724de52be45b7444d93a65ec425bff`, map SHA-256
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`.
Across the five active cells covering Coronado, Matadero, El Soler and the
Internacional deck, the union reports 38 active visual definitions / 54 sector
references, 31 active collider definitions / 41 sector references, and 31
placement pairs / 41 sector references. The currently installed four
assemblies do not share an immutable definition across route IDs; the union
therefore matches the receipt's 38 visual and 31 collider definitions instead
of claiming a saving that is not present. Full union receipt SHA-256:
`dc92f5c97a6d7ff538f993d979c3ea63bdcab7a263d3e819ade522a2728294c9`.

Reproduce from the repository root with Node 24.24.0:

```sh
node --check scripts/assets/installed_transport_dependencies.mjs
node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory,block_capture_pair}.mjs
node scripts/assets/installed_transport_dependencies.mjs --route-union \
  e5538aceb9724de52be45b7444d93a65ec425bff \
  coronado-bridge-landing@-1,0 coronado-bridge-landing@0,0 \
  matadero-bridge@1,4 matadero-bridge@2,4 \
  el-soler-tunnel@1,4 el-soler-tunnel@2,4 \
  internacional-deck@2,4 internacional-deck@3,4
```

All 80 owned offline tests passed with zero failures or skips, and
`git diff --check` passed. This change is source-only audit tooling. It does
not load private bytes, alter a catalog or installed map, allocate renderer or
native resources, measure memory/frame cost, upload, publish, merge or deploy.
The existing capture operator retains the matched cold/warm playable-block
measurement. Assets next applies this union to the first accepted road release
that actually shares a guardrail, tunnel or support definition across routes.

### Revision-bound static transport discovery index

Assets run `asset-discovery-index-20261216T1315PST` continues draft #627 from
parent `de4bc5f1a8c75dd52d59d4fc9fe612dc86810584`. Live road drafts #659 and
#661 remain source-only review candidates rather than an accepted replacement
dependency release, so this batch advances the independent editor-discovery
contract without consuming their geometry.

`transportDependencyDiscoveryIndex` exposes a bounded list of bridge, tunnel
and barrier assembly cards. Each card carries only a generated 96×56 SVG,
dimensions, colors, roles, readiness counts and authored resource counts. It
binds the card to the route visual/collider revision pair and binds its one
on-demand detail request to the selected placement's exact resource-pair
digest. Detailed resource definitions and sector-ownership payloads remain
behind the existing explicit detail command. Unsafe SVG features, stale route
pairs, foreign detail targets, duplicate selections and unknown routes fail
closed.

The index distinguishes world-unique immutable definitions from per-route
definition references. A synthetic two-route regression retains two placement
cards while reporting one shared visual definition and one shared collider
definition. This prevents the discovery list from treating card count or
placement count as decoded-resource cost.

Fresh `main` at `205b3c9ec61989e08e006472a93f0cd6e5892eb8`, installed map SHA-256
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`,
produced four complete cards: Coronado landing, Matadero bridge, El Soler
tunnel and Internacional deck. The index reports 38 unique visual definitions
/ 38 visual instances and 31 unique collider definitions / 31 collider
instances. No cross-route sharing exists in this installed four-card control.
Index revision SHA-256 is
`efcf42ebc316403ae5cdf0cc2750317557b0e7faebf6a18a23f9669fdceeb23b`;
the formatted receipt SHA-256 is
`5d5bd84b2835f8425d51538f5c48c779285f02214832dae0b5477f305e4917ec`.

Reproduce from the repository root with Node 24.24.0:

```sh
node --check scripts/assets/installed_transport_dependencies.mjs
node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory,block_capture_pair}.mjs
node scripts/assets/installed_transport_dependencies.mjs --discovery-index \
  205b3c9ec61989e08e006472a93f0cd6e5892eb8
```

The focused transport suite passed 42 tests. This is offline committed-metadata
evidence only: no private model or texture bytes were read, no renderer/native
resource was allocated, and no catalog, installed map, staging room or live
system changed. Renderer draw calls, decoded sharing, GPU/native memory,
collision contact, visual quality and frame cost remain open. The existing
capture operator retains the matched cold/warm playable-block measurement;
Assets next consumes the first accepted road dependency release.

### Transactional static-card handoff with one selected detail

Assets run `asset-discovery-handoff-20261216T1335PST` continues draft #627
from exact parent `7518b6de29f758427163d1770c261907a8d79688`. Road drafts #659
and #661 remain open review stacks, so this batch does not consume their
geometry or treat either as an accepted dependency release.

`planTransportDiscoveryTransition` validates both discovery-index and every
card revision before producing a three-stage static metadata handoff:
prepare cards, commit the replacement index, then release retired cards. It
classifies route cards as add, update, reuse or remove. At most one selected
detail request is carried through the plan. An unchanged visual/collider pair
is retained even when another placement changes the route thumbnail; a changed
pair is explicitly reloaded after commit, and a removed route releases its
selection after commit. The plan contains no detailed resource definitions,
sector ownership or model/texture bytes.

Fresh `main` at `205b3c9ec61989e08e006472a93f0cd6e5892eb8` supplies the
four-card committed control. A same-revision transition reuses all four cards
and retains the selected Coronado surface request; it is a deterministic
control, not a new road release or a runtime allocation measurement. Its
index revision is
`efcf42ebc316403ae5cdf0cc2750317557b0e7faebf6a18a23f9669fdceeb23b`
and formatted handoff receipt SHA-256 is
`d1dcbc9349ab164f714d4a211ae2dc898c697a1bde337b723819310c356aa0b4`.

```sh
node --check scripts/assets/installed_transport_dependencies.mjs
node --check scripts/assets/test_installed_transport_dependencies.mjs
node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory,block_capture_pair}.mjs
node scripts/assets/installed_transport_dependencies.mjs --discovery-transition \
  205b3c9ec61989e08e006472a93f0cd6e5892eb8 \
  205b3c9ec61989e08e006472a93f0cd6e5892eb8 \
  coronado-bridge-landing
```

This is offline source metadata only. It does not activate a catalog, fetch a
selected model, allocate renderer/native resources, measure memory or frame
cost, upload, publish, merge, deploy or alter an installed world. The existing
capture operator still owns the matched cold/warm playable-block comparison.
Assets next runs this handoff between current main and the first accepted road
dependency release, then checks its selected detail pair before any runtime use.
Node 24.24.0 passed all 85 focused tests with zero failures or skips; both
changed scripts passed syntax checks and `git diff --check` passed.

### Retained bridge detail follows its placement across a sector boundary

On `pipeline/asset-lod-tools` at parent `de23891e4f60b6870fb57c5a8556cb7222503253`,
the discovery handoff retained the selected bridge resource when its surface
moved one 512 m sector. The immutable visual/collider pair still matched, but
the selected detail had different bounds, coverage and reader ownership. The
handoff had no instruction to refresh that metadata after committing the card.

`scripts/assets/installed_transport_dependencies.mjs` now identifies the exact
replacement card in `detail.refreshMetadataFromCard` when a retained detail's
card changes. A consumer can resolve the selected detail against the replacement
receipt after commit and keep the immutable resource. An identical card needs
no refresh. Only one selected detail is involved.

The regression in `scripts/assets/test_installed_transport_dependencies.mjs`
moves the synthetic selected surface by 512 m, verifies changed coverage and
reader ownership with the same resource pair, then checks the revision to
refresh and an unchanged-index control. It failed on the parent and passed
with the updated planner. Node 24.24.0 passed all 86 focused offline checks:

```sh
node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory,block_capture_pair}.mjs
```

Main was inspected at `ee6d3ea82264fd1bf6ee3ff9324c7a223bd90b7b`.
Next owner is Road Integration for an accepted replacement dependency revision,
then Assets checks its selected detail and resource pair. The existing capture
operator owns the cold/warm block measurement. Runtime allocation, rendered
quality, frame pacing and device evidence remain open.

### Reusing the selected resource when a bridge card changes placement

On parent `6eca5b3877ccd3c3118ad7bbbac2843ab1bbd1a3`, replacing a card's
selected surface with a different placement of the same immutable resource
requested a detail reload. The planner included the placement ID in its
resource comparison. It now compares the visual/collider pair and refreshes
placement metadata from the replacement card after commit.

The synthetic regression uses two bridge surfaces in different 512 m cells.
Removing the first surface from the fixture changes the detail target. The
plan retains the resource, resolves the second placement in cell [2, -1] and
reports one remaining instance. Disabling collision on the replacement still
requests a reload. The retention assertion failed on the parent. Node 24.24.0
passed all 87 focused offline tests after the change.

```sh
node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory,block_capture_pair}.mjs
```

For the installed Coronado source control, main at
`ee6d3ea82264fd1bf6ee3ff9324c7a223bd90b7b` selected `bay-bridge-0`.
The audited route has exactly one placement of its resource pair
`4008197f18d697c3864f3003d37039f5dd5ae8ba2c4eb874e6cc230a22428807`.
Only the fixture exercised a target replacement. Assets will check the pair
against Road Integration's accepted replacement revision when available.
The capture operator still owns the playable-block cold/warm comparison.

### Sampled resource changes across cold and warm block visits

On `pipeline/asset-lod-tools` at parent `c27cd8ad2d35c668c274b35d968268e8d03e0c7e`,
two synthetic visits both started and ended with 12 textures and peaked at 20.
One visited the peak twice. The comparator now sums upward and downward
differences between consecutive observations for each sampled count.
The fixture reports 16 up and 16 down for the repeated peak, versus 8 up
and 8 down for the single peak. A single observation leaves both fields null.
Changes within an observation interval can cancel, so these totals are lower
bounds on count movement. Allocation identity and memory cost require separate
evidence.

Changed `scripts/assets/block_capture_pair.mjs`, its test and this checkpoint.
Reproduce on Node 24 from the repository root:

```sh
node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory,block_capture_pair}.mjs
```

All 88 offline tests passed. The capture operator's next step is to run the
comparator on matched cold and warm exports from the same playable block and
effective room document. Frame timing and visual review remain separate.

### Slow frames across matched texture visits

On `pipeline/asset-lod-tools`, parent `16e529bf298f27b9ccd7760b98f4935954e9b8ba`,
the block comparator dropped the Performance recorder's slow-frame count.
The recorder counts intervals above 1000/60 + 0.5 ms before rounding exports
to three decimals. The comparator now reports each visit's `slowFrames`,
validates it against the exported intervals, and leaves it null for older
captures when a rounded interval makes the count ambiguous.

The regression in `scripts/assets/test_block_capture_pair.mjs` feeds the
recorder 17.1666 and 17.1668 ms. Both export as 17.167 ms, yet the two runs
contain 245 and 246 slow frames. The assertion failed before the change to
`scripts/assets/block_capture_pair.mjs`. All 88 offline tests passed on Node
24.24.0 with the following command from the repository root.

```sh
node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory,block_capture_pair}.mjs
```

The capture operator owns the next measurement using cold and warm visits to
the same playable block and effective room. Visual quality requires review
of the paired images.

### Large road-marking batches retain the correct sector readers

On parent `1cf0dde506aaf35adc3f05e5072e1ffe9cfb78a7`, a synthetic
65,536-triangle marking batch failed with a JavaScript stack overflow while
the dependency auditor calculated its bounds. The auditor now expands the
bounds one triangle at a time and reuses the existing triangle/cell test.
The regression retains one immutable paint batch with readers in cells
[-1, 0] and [4, 0]. All four intervening cells remain outside its reader set.

Changed `scripts/assets/installed_transport_dependencies.mjs`, its focused
test and this checkpoint. From the repository root on Node 24.24.0:

```sh
node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory,block_capture_pair}.mjs
node scripts/assets/installed_transport_dependencies.mjs --route 9db7cdfe9ef057d9b876d01690b22fe46ea8bbc9 coronado-bridge-landing
```

All 89 offline tests passed. On that installed map source, the parent and
updated auditors produced byte-identical Coronado receipts, including all 248
yellow paint triangles. Map SHA-256 was
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`
and receipt SHA-256 was
`3205e1c74f742411eb9f949720d6ddf77e5a327986eac84f8f2c85e43f1a8080`.
The capture operator's next measurement still requires cold and warm exports
from the same playable block and effective room. Road Integration owns the
accepted replacement revision for the next Assets dependency comparison.

### Per-sector generated-paint triangle references

Assets run `asset-paint-triangle-residency-20261216T2114PST` continues draft
#627 from exact remote parent `569629106d88ad9bcf42e1a87b333030fcfd0631`.
The sparse paint ownership added in the parent identified the correct reader
cells, but an active-cell projection still exposed only one retained paint
definition. It did not say how much of that authored batch each reader covered.

Generated paint ownership now records the distinct authored triangle count and
a positive triangle-reference count for every exact reader cell. Active-cell
and cross-route union projections expose those references without counting one
shared immutable paint definition twice. A triangle crossing a sector boundary
contributes one reference to each reader, so reference totals are deliberately
not presented as unique authored triangles, decoded geometry, draw calls or
rendered triangles. Malformed counts, missing cells and mixed exact/conservative
ownership fail closed; stored conservative v1 receipts remain readable.

The 65,536-triangle sparse fixture retains 32,768 triangle references in cell
[-1, 0] and 32,768 in [4, 0], with no readers in the four cells between them.
A two-route fixture sharing one immutable paint batch in the same cell reports
one triangle reference rather than two. On fresh `main` revision
`7742d8cfcaacfa901478d6488041ab368ffe3eff`, the installed Coronado landing has
248 authored yellow paint triangles. Cell [-1, 0] retains 52 references and cell
[0, 0] retains 200; their union reports 252 references because boundary-crossing
triangles belong to every touched reader. Map SHA-256 remains
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9` and the
updated complete route receipt SHA-256 is
`f2cdcb38065db7feff51bdd31f6b78db7a65313e648c720fe8def98e3bc1dbd7`.

Changed `scripts/assets/installed_transport_dependencies.mjs`, its focused
test and this checkpoint. Reproduce from the repository root with Node 24:

```sh
node --check scripts/assets/{installed_transport_dependencies,test_installed_transport_dependencies}.mjs
node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory,block_capture_pair}.mjs
node scripts/assets/installed_transport_dependencies.mjs --references \
  7742d8cfcaacfa901478d6488041ab368ffe3eff \
  coronado-bridge-landing -1,0 0,0
```

This is offline committed-metadata accounting only. It does not inspect private
model or texture bytes, allocate renderer/native resources, measure GPU memory
or frame time, verify visual quality/contact, activate a catalog, change an
installed map, upload, publish, merge or deploy. The existing capture operator
still owns the matched cold/warm playable-block measurement. Road Integration
still owns the first accepted replacement revision for the next dependency
comparison.

### Active authored collision source workload

Assets run `asset-collision-source-residency-20261216T2218PST` continued draft
#627 from exact remote parent `e9ad4075f91cf78544c50d117015279754d7969b`.
The active-cell projection previously reported immutable collider definitions,
reader references and placement pairs, but not the amount of authored collision
source retained by those readers. This left a reader count easy to misread as a
native physics workload.

Each collider definition now records source boxes and terrain triangles per
authored placement. Active route and cross-route projections multiply that
measure by distinct retained placement IDs. Several sector readers touching one
boundary placement still count one source instance; two placements sharing one
immutable definition count twice. Stored definitions without the new measure
remain readable and return null complexity rather than fabricating zero. Invalid
new measures and conflicting cross-route measures fail closed.

Against main `7742d8cfcaacfa901478d6488041ab368ffe3eff`, the installed Coronado
landing cells measured as follows. The map SHA-256 remained
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9` and
the route visual/collider pair was
`ec72b78e2b1792a6a76918e38bf780fe0092cdc984b3455549039ae25ee8deca`.

| Active cells | Collider definitions | Reader references | Source instances | Source boxes | Source terrain triangles |
| --- | ---: | ---: | ---: | ---: | ---: |
| `[-1, 0]` | 4 | 4 | 4 | 0 | 122 |
| `[0, 0]` | 6 | 6 | 6 | 0 | 372 |
| Both | 7 | 10 | 7 | 0 | 374 |

The two-cell union does not sum the single-cell rows because three boundary
placements are retained by both readers. Reproduce from the repository root on
Node 24:

```sh
node --check scripts/assets/{installed_transport_dependencies,test_installed_transport_dependencies}.mjs
node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory,block_capture_pair}.mjs
node scripts/assets/installed_transport_dependencies.mjs --references \
  7742d8cfcaacfa901478d6488041ab368ffe3eff \
  coronado-bridge-landing -1,0 0,0
```

All 91 focused offline tests passed with zero failures or skips. This remains
source accounting, not measured Rapier bodies, native colliders, collision
triangles, memory, tick time, wheel contact, rendered quality or frame pacing.
It changes no map, catalog, private asset, runtime activation or publication.
The batch claim is released when this commit reaches the draft branch. Road
Integration still owns an accepted replacement dependency; the existing capture
operator owns the matched cold/warm playable-block measurement.

### Active authored visual source workload

Assets run `asset-visual-source-residency-20261216T2315PST` continued draft
#627 from exact remote parent `a8d17799c07d012443d50544401b3cc52cfb294b`.
The active-cell projection already separated immutable visual definitions,
sector-reader references and generated road-paint triangle references. It did
not report how many authored placement primitives those readers retained, or
distinguish pass-through visual boxes from boxes that also participate in
collision.

Each placement visual definition now records its authored part boxes,
pass-through part boxes and terrain triangles per instance. Active route and
cross-route projections multiply those values by distinct retained placement
IDs. Several readers touching one boundary placement still count one visual
source instance. Generated road paint remains exclusively in
`generatedPaintTriangleReferences`; it is not relabeled as placement workload.
Stored definitions without the new measure remain readable and return null
complexity instead of a fabricated zero. Invalid measures and conflicting
cross-route measures fail closed.

A focused mixed-part fixture retained two visual boxes, including one
pass-through box, while the paired collider definition retained only its one
solid box. Against pinned source revision
`7742d8cfcaacfa901478d6488041ab368ffe3eff`, the installed Coronado landing
measured as follows. The map SHA-256 remained
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9` and
the route visual/collider pair remained
`ec72b78e2b1792a6a76918e38bf780fe0092cdc984b3455549039ae25ee8deca`.

| Active cells | Visual definitions | Reader references | Placement source instances | Visual boxes | Pass-through boxes | Visual terrain triangles | Paint triangle references |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `[-1, 0]` | 5 | 5 | 4 | 0 | 0 | 122 | 52 |
| `[0, 0]` | 7 | 7 | 6 | 0 | 0 | 372 | 200 |
| Both | 8 | 12 | 7 | 0 | 0 | 374 | 252 |

Reproduce from the repository root on Node 24:

```sh
node --check scripts/assets/{installed_transport_dependencies,test_installed_transport_dependencies}.mjs
node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory,block_capture_pair}.mjs
node scripts/assets/installed_transport_dependencies.mjs --references \
  7742d8cfcaacfa901478d6488041ab368ffe3eff \
  coronado-bridge-landing -1,0 0,0
```

All 93 focused offline tests passed with zero failures or skips. This is
authored source accounting, not decoded mesh primitives, renderer draw calls,
GPU/native memory, native collision, frame/tick time, visual quality, wheel
contact, staging or device evidence. It changes no map, catalog, private asset,
runtime activation or publication. The existing capture operator still owns
the matched cold/warm playable-block measurement. Road Integration still owns
the first accepted replacement revision for the paired dependency comparison.

### Pass-through boxes on visual-only placements

Assets reproduced an undercount on `pipeline/asset-lod-tools` at
`898cb198895de7f6c93a09be4588d682780f6ba9`. Two synthetic placements
shared one panel definition across two sector readers. Each panel had one
solid box and one decorative box, and the second placement disabled all
collision. The audit counted two pass-through boxes. Counting each retained
placement against its paired collider gives three pass-through boxes and one
solid box across four visible boxes. The single-route and combined-route
reports now agree. This measures authored source boxes.

Run `node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory,block_capture_pair}.mjs`
from the repository root in Bash. All 94 offline tests passed on Node 24.24.0.
The paired cold/warm playable-block capture remains with its operator.

### Short geometry residency bursts in matched captures

Starting from `926307438d4a73bdd0896c0b82d824e5e0110de0`, the block
comparator preserves the recorder's per-frame p99 texture and geometry counts.
Older exports give null when that percentile is absent. A synthetic paired
recording produced 250 frames per visit at 20 ms each. Geometry rose from
3 to 13 on 10 cold frames between timeline observations. Both geometry p95
values and both sampled peaks were 3. Geometry p99 was 13 cold and 3 warm.

The regression in `scripts/assets/test_block_capture_pair.mjs` failed on the
parent's missing fields and passed with `scripts/assets/block_capture_pair.mjs`
updated. From the repository root, run
`node --test scripts/assets/test_{installed_transport_dependencies,horton_model_inventory,block_capture_pair}.mjs`
in Bash. All 94 tests passed on Node 24.24.0. The capture operator's next
measurement is the same comparison on paired, revision-bound playable-block
exports. Visual quality still requires a separate review.

### Pending assets between timeline samples

On parent `50ecdab864eb286057fb4318b4100010002289d7`, the recorder kept a
one-frame backlog that the comparison discarded. In the five-second synthetic
recording, two assets were pending on one of 250 frames. Both p95 and the
last periodic observation were zero. The comparator now carries the recorder's
mean (0.008 pending assets per sampled frame) into the report. Legacy exports
without a mean omit it. The terminal state remains unknown.

Changed files are this checkpoint, `scripts/assets/block_capture_pair.mjs`
and `scripts/assets/test_block_capture_pair.mjs`. Run
`node --test --test-isolation=none scripts/assets/test_block_capture_pair.mjs`
from the repository root. All 38 offline tests passed on Node 24.24.0.
The capture operator's next input is a cold and warm export from the same
playable block, with matching effective room and content revisions.

### Matching the decoded HTTP texture body across visits

On parent `809b660277dced255dccacc3707efc05e8925740`, the block comparator
accepted two synthetic receipts with equal encoded sizes but decoded HTTP
bodies of 2,048 and 2,047 bytes. It now rejects that mismatch and reports the
decoded byte count for each visit. Legacy receipts mark an absent count as
unknown. This measures HTTP content after content decoding. GPU texture
memory and visual quality require their own measurements.

Changed files are this checkpoint, `scripts/assets/block_capture_pair.mjs`
and `scripts/assets/test_block_capture_pair.mjs`. The regression reproduced
before the fix. All 39 offline checks passed with
`node --test --test-isolation=none scripts/assets/test_block_capture_pair.mjs`.
The capture operator owns the next comparison on matched playable-block exports.

### Pass-through markings and route collider revisions

On branch parent `6e681f7a8647f77ab86c8ea6dac75de576756455`, moving a
synthetic marking by 512 m changed the route collider digest even though its
only box disabled collision. The route digest now uses the same enabled
placements as the collider resource inventory. The regression checks that
moving the marking changes its visual revision and enabling its box adds
one collider instance to the source inventory.

Changed files are this checkpoint and the installed transport dependency
reporter and test under `scripts/assets/`. From the repository root:

~~~sh
node --test scripts/assets/test_installed_transport_dependencies.mjs
node scripts/assets/installed_transport_dependencies.mjs --route \
  7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd coronado-bridge-landing
~~~

All 54 offline tests passed. The complete Coronado Bridge landing receipt on
that main revision was byte-identical before and after the fix for
`binational_practice` (seven placements, seven source collider instances,
receipt SHA-256 `ba843e6c91fa95c3e1daf71c2969b58536d7108b9f619860bbabedc3156ed94b`).
The capture operator's next test is the matched cold/warm visit on one playable
block with the same effective room and content revisions. Frame pacing and
visual quality remain unmeasured in this run.

### Matching the vehicle view for the cold/warm block comparison

At parent `32882586763d0d18fb7629dc0a197094ab65ada4`, a synthetic cold/warm
pair with identical position and heading passed despite a 10° change in vehicle
pitch. That can change which surfaces the driver sees. The block comparator
now checks the recorder's start and end vehicle rotations against the first
available rotation using its existing 1° tolerance. Its report counts endpoints
with rotation evidence (four for complete exports, zero for heading-only
exports). Intermediate samples still carry heading only.

The regression covers pitch, roll, equivalent quaternion signs, a small
orientation change, invalid rotation and legacy exports. Reproduce from the
repository root with `node --test scripts/assets/test_block_capture_pair.mjs`.
All 40 offline tests passed on Node 24.24.0. The reporter, its focused test and
this checkpoint are the changed files.

Main `7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd` identifies the shared
`binational_practice` layout and contains Barrio Logan placements. The test
uses synthetic recorder inputs for that map ID. The capture operator owns the
next measurement on one playable block with matching room, document, build
and texture revisions. Staged frame pacing, visual quality and physical-device
performance remain unmeasured here.
