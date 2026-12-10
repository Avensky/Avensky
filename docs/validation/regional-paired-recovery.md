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
