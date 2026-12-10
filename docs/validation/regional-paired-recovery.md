# Paired regional bridge recovery

Run from the repository root with Node 24. The test uses synthetic time and
the existing regional contract fixture. No server, game mode or downloads
are needed in a source checkout.

```sh
git rev-parse HEAD
node --max-old-space-size=48 --max-semi-space-size=1 --single-threaded --test --test-isolation=none frontend/tests/regional-paired-recovery.test.mjs frontend/tests/regional-residency.test.mjs
```

The existing residency suite exercises individual failure cases. The live
regional-readiness test under deploy/staging-access covers server holds and
reconnects. This offline test interleaves two production residency controllers
at the same bridge. Each owns a separate deck resource. The test simulates
preparation, presentation and receipts. It measures job counts and residency,
without measuring frame times, network latency or vehicle motion.

## December 10, 2026 checkpoint

Verified against pipeline parent `8c074782dc101b9e5ffe00a86ea0653e260d5d11`.
The feature sources match main `38420b5ee913751ba6e0c01e8728171cc805195a`.
Draft #542 at `cdd219922d5fd76f686d43afd8fb7b74d56b4106` shares the
controller, payload, manifest and fixture blobs. The inspected #520
(`82b6ccc67d83a55191a68d3561293b8f5582453f`) and #547
(`ba27d44679b24edaeab860eae4a7ee46e01eef0c`) trees lack this controller
path. No draft execution is implied.

Node 24.22.3 passed all 16 tests twice with no skips. Both starting
directions produced identical counts on each run. Each controller peaked
at eight objects, completed two preparations and released one sector before
disposal. The retreating controller started two jobs. Its peer started five
including three injected failures. The JSON diagnostics report these counts.

- At 100 ms both drivers approach the seam. One loses its receipt. The
  other exhausts retries at 350 and 850 ms and explicitly retries. Its
  prepared sector still needs a presentation signal before publication.
- At 900 ms one retreats and the peer crosses. The peer's original sector
  remains at 2049 ms and releases at 2050 ms, 1200 ms after last demand.
  The uncertain controller keeps both sectors through peer disposal and
  rejects stale sequences and incorrect ready sets independently.
- A matching replacement frees the unused sector. Both controllers must
  release each lease once across pruning and disposal.

Next, test a replacement controller joining while the previous loader still
has unresolved preparation. Live reconnect and wheel support require separate
server evidence. The Gardens steering and braking replay remains independent.

## Replacement during an abandoned fetch · December 10, 2026

Base `4d8be4d531f56143b7c001503fdb274fb93084fb`. The controller, byte
transport, payload transport, manifest, verifier, remote fixture and payload
blobs match main `38420b5ee913751ba6e0c01e8728171cc805195a` and #542
`33866bd3f248e6a2986af44ec172c49793506bb3`. The inspected #520
`6c5f142310785d47e156050e099319a11293264a` and #547
`ef66a1c999b07bb675eddbd67a6ce120a68c12da` lack these controller and
transport paths. Tests ran only on this validation branch.

```bash
node --test --test-concurrency=1 frontend/tests/regional-{byte-transport,payload-transport,residency,paired-recovery,replacement-recovery}.test.mjs
cd frontend
AVENSKY_LOCAL_HUB_PREVIEW=1 node --test --test-concurrency=1 tests/regional-{stream-client,stream-integration}.test.mjs
node_modules/.bin/eslint tests/regional-replacement-recovery.test.mjs
```

Node 24.22.3 passed 30 tests twice with identical new diagnostics. Both
JSDOM tests and ESLint passed. The offline Vite switch avoids the staging
release scan, which failed on missing Git LFS objects in the sparse checkout.

In both directions a retired controller's cancelled fetch occupied the only
slot while two simulated drivers queued two sector loads with four owners.
Late success and late failure each produced three total fetch attempts,
two verified writes totaling 3,357 bytes and zero final owners. Each new
controller mounted eight objects with one bridge deck. The replacement
retained its deck through peer disposal and the acknowledged crossing.

The version 2 payload test uses production decoding with fixture responses,
a simulated cache, draw signals and receipts. Both controllers share one
queue to stress cancellation within a client. No live multiplayer, network,
wheel contact or physical device measurements. Next, inject corrupt shared
payload bytes during replacement and verify independent retry and recovery
without losing already accepted support.

### Corrupted shared response · December 10, 2026

Base `fe5c9a0d454f0738f85e8136b95aaff15e1dc30b`. Repeat the five-file
Node command above. All 32 tests passed twice with identical diagnostics
and zero skips. Changed-file ESLint passed.

A synthetic single-byte change preserves the advertised size. One driver
holds its accepted sector through a second controller's retirement and
replacement. Both remaining owners reject the shared response on digest
verification. Neither publishes the corrupted sector or writes it to cache.
The replacement recovers first and leaves the peer's error and mounted
bridge intact until that peer independently retries and presents its draw.

Each direction produced four fetch attempts and three verified writes.
Starting west wrote 4,879 bytes, starting east 5,192 bytes. The test
intentionally forces cache misses on read and a single attempt per owner
before explicit retry. Next, enable the existing in-memory IndexedDB test
fixture and verify a warm retry reads the recovered bytes without another
fetch. Server, browser, physical-device and vehicle replay evidence remain open.

### Warm recovery comparison · December 10, 2026

Base `0607b52a16eda2f78f81bc0a1bb219ec1e320c88`. The payload cache
and IndexedDB fixture match the main and #542 revisions above. Run

```bash
node --test --test-concurrency=1 frontend/tests/regional-{byte-transport,payload-transport,payload-cache,residency,paired-recovery,replacement-recovery}.test.mjs
```

All 38 tests passed twice with identical recovery counters and zero skips.
Changed-file ESLint passed. With the production cache and the project's
in-memory IndexedDB fixture, each peer retry read the exact recovered
digest and byte length after replacement disposal. Fetch attempts fell
from four to three in both directions. Verified writes fell to 3,357 bytes,
saving 1,522 bytes starting west and 1,835 starting east. These are fixture
byte counts. Native browser storage, live multiplayer and handling remain
unmeasured. Next, force cache write failure during replacement and check
that the peer recovers via a fresh verified response without dropping its deck.

### Failed replacement writes and damaged cache hits · December 10, 2026

Parent `49aa50918caf24ae2ec6df8299ecea9db4aeedb5`. The tested residency,
transport, cache, manifest, payload and fixture files match main
`38420b5ee913751ba6e0c01e8728171cc805195a` and #542
`f977e94591bfc6f1ea859c6204ef0d26e3eab2a9` (synthetic terminal heights).
#520 `48ebbbd4ec8a711ab652cc638a1802cfcc2e93c1` changes parking persistence
and #547 `ef66a1c999b07bb675eddbd67a6ce120a68c12da` checks sidewalk bevels.
Neither contains this controller. Draft comparisons were source-only.

The six-file command above passed twice with 42 tests, zero skips and
identical diagnostics. Changed-file ESLint passed. In the one-entry test
cache a quota failure rolls back eviction and preserves the exact initial
digest and index. Separately, flipping one stored byte after replacement
disposal causes eviction before the peer refetches. The first controller's
verified recovery still requires presentation, while its peer keeps the
same accepted bridge object through both faults.

| Cache | Fetches per direction | Bytes offered from west / east | Final stored bytes from west / east |
| --- | ---: | ---: | ---: |
| Disabled | 4 | 4,879 / 5,192 | 0 / 0 |
| Warm | 3 | 3,357 / 3,357 | 1,522 / 1,835 |
| Quota failure or damaged record | 4 | 4,879 / 5,192 | 1,522 / 1,835 |

Offered bytes count verified write attempts including failed commits.
The retained bytes were independently hashed in the IndexedDB fixture.
No browser storage or network session was tested. Next, retire a controller
during a pending cache transaction and check for late commits or lost owners.

### Disconnect during cache commit · December 10, 2026

Verified parent `52e301584aacaaf9920527fe6ad417c1218df25d`. The six-file
command above passed twice on Node 24.22.3 with 46 passes, zero skips,
18 identical JSON diagnostics and a clean changed-file ESLint run.

The fixture holds a verified write after a cache miss in each direction.
When the sole owner leaves, releasing the stalled transaction preserves
the original index and bytes. Reconnecting requires a third fetch including
the initial mount. When a replacement joins before disposal, the same
transaction survives and only two fetches occur. The surviving controller
still needs a draw. The retired controller never publishes. The other peer
retains the same accepted deck and the queue drains in all four cases.

These are offline controller tests with simulated storage and transport.
Next, test cancellation during a pending cache read before wire fallback.
A separate wheel probe rerun remains pending. The offline Rust build
received SIGKILL compiling syn and again compiling simba with one job.
No new wheel or driving measurements were obtained.

### Disconnect during cache read · December 10, 2026

Verified parent `791cb4543ab4b8dca3baccdad7ca81fd04653952`. Cancelling
a warm read with the opposite sector queued releases the single transport
slot and rolls back the recency update. The waiting peer loads first.
The returning controller then uses the original verified entry, 1,835
bytes west or 1,522 east. Both cases required two simulated fetches total
including seeding. No cancelled owner published and no jobs remained.

The same six-file Node command passed twice with 48 passes, zero skips
and 20 identical diagnostics. Changed-file ESLint passed. Next, retry
the isolated viaduct contact probe with sufficient Rust build resources
before comparing moving wheel contact in dry and wet conditions.
