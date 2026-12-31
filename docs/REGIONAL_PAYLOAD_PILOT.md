# U4 remote sector payload pilot

This increment gives the existing two-sector [readiness pilot](REGIONAL_READINESS_PILOT.md) real network delivery. A remote sector supplies its render records through an immutable, verified file. A successful download alone does not authorize movement: the committed objects must still be drawn and the current readiness exchange acknowledged.

The published source is the fixed, public primitive fixture. It is not an installed San Diego district or a general editor publication service. Full source/navigation snapshots remain client-resident, and the authoritative server keeps full collision in the same physics world. Maps without a regional manifest keep their existing paths.

## Contract and source of geometry

| Boundary | Behavior |
| --- | --- |
| Manifest v1 | The existing descriptor-free local path remains valid. The original fixture bytes and source fingerprint are unchanged. |
| Manifest v2 | Every sector requires a descriptor: format `avensky-regional-sector`, payload version 1, exact logical URL, SHA-256 and byte length. Partial descriptors, a v1 manifest with descriptors and unknown versions fail closed. |
| Payload | UTF-8 JSON containing world/map/sector identity, full source hash, sector input hash and the sorted owned/borrowed primitive records. Maximum size is 8 MiB. |
| Byte verification | Require a complete successful response, exact decoded byte count and SHA-256 before decoding or caching. Both network and cached bytes go through verification. |
| Semantic verification | Validate identity, exact object membership, supported primitive fields and recomputed sector source hash. An attacker cannot change geometry merely by substituting a matching byte digest. |
| Render records | The residency controller owns objects returned by the loader. Remote v2 never falls back to objects from the full source snapshot. |
| Shared bridge | Canonically equivalent borrowed records share one retained object and geometry allocation. Conflicting records fail preparation before acquiring references. |
| Revision | Payloads contain no final map revision or output descriptor. Source inputs produce bytes, bytes produce descriptors, and the server's full-document revision binds those descriptors without a circular hash. |

The separate [remote fixture](../frontend/tests/fixtures/regional-remote-contract.json) shares its source with the original [v1 fixture](../frontend/tests/fixtures/regional-contract.json). Both use `road_precision` for the existing draft admission path; neither replaces the installed Road Precision map. Importing a v2 fixture into a local environment also requires its cataloged payloads to be served at the declared logical URLs. Staging uses the existing authenticated asset gateway and release resolver.

## Bounded work, cache and recovery

The shared transport permits two active requests and sixteen queued requests by default. Owners of the same immutable request share work. Cancelling one owner preserves another owner's request; losing the final owner aborts it. Work that ignores cancellation retains its active slot until it actually settles. There is no separate transport retry loop: the existing residency controller retains its six-second preparation timeout, three attempts and explicit Retry.

The advisory IndexedDB cache retains at most 16 MiB and 32 entries by default. Raw bytes and LRU metadata change in one transaction, including eviction across multiple cache instances. It retains no decoded object cache. A corrupt hit is removed and fetched once through the current preparation attempt. Missing storage, quota failure, a blocked database or a bounded transaction timeout falls back to network delivery. Cache success never grants draw readiness.

After verification, rendering and readiness follow the existing lifecycle. Accepted, pending and uncertain support remains pinned until release is acknowledged. Retry preserves the admitted room and physical body. Renderer suspension and reconnect require a current draw and current server epoch; delayed work from an old scope cannot install objects or restore readiness. The initial-entry recovery deadline remains 45 seconds.

## Publication and activation

The two small fixture payloads are generated from public synthetic primitives and committed under `frontend/tests/fixtures/regional-payloads/`. The catalog contains only logical URLs, digests and sizes. It adds no private model source to Git.

`publish-regional-payloads.yml` runs only for main through the staging deployment workflow. Before requesting storage authorization, it checks deterministic regeneration and binds local bytes to the fixed fixture/catalog. It reuses the existing staging publisher role with a session restricted to the two exact immutable digest objects. Conditional PUTs cannot overwrite existing keys. Every object, including a pre-existing key, must pass a complete streamed GET, byte-count and SHA-256 comparison.

Staging publication depends on that job. Immediately before the existing receiver is invoked, the publisher checks the nonsecret readback receipt against the same commit, workflow run and packaged asset catalog. A failed or incomplete readback prevents catalog activation. The receipt is retained with `staging-published`; green build status alone is not deployment evidence.

## Executed acceptance and limits

The local authenticated HTTP drive passed against the normal debug server in 42.83 seconds. One car remained supported for 370 simulation ticks while the peer advanced 42.20 m. Its furthest sampled chassis/wheel footprint stayed at X = −0.03653 m, west of the unready seam. Both observers sampled four grounded wheels and valid road clearance. The failing client issued five cold requests: one west success, one partial east transfer, two corrupt east completions and one valid east retry. A new controller with the warm cache issued zero HTTP requests, still required a new draw and server epoch, reconnected with `PRESERVED`, and returned west using Reverse. These are fixture observations, not a throughput or device-performance target.

The admitted v2 map revision was `d2f5a047755bce1dd4e03db112d9cf8cca28319752f74edbcb8d811413a8c830`. Its unchanged source hash was `fdbcc837ae81a8487a4fe5042ff4027db677f892859c379ba9398286846e3460`.

| Evidence | What it proves | Limit |
| --- | --- | --- |
| Contract/export suites and Rust regional checks | Deterministic bytes, legacy compatibility, strict descriptors, source/byte/revision separation, complete server collision and invalid admission rejection | The server validates descriptors but does not remotely fetch rendering payloads. |
| Loader/cache regressions | Finite work, shared ownership, cancellation, corrupt cache replacement, bounded transactions and failure fallback | Injected failures are controlled tests. |
| Production HTTP scene integration | Real fetched records reach `AuthoredWorld`, instances and terrain geometry. No bytes means no remote mounts even with a full source snapshot. No draw/offscreen draws deny readiness; acknowledged releases dispose geometry and preserve the bridge | The structural renderer controls draw completion. |
| Two authenticated clients with HTTP payloads | Per-player holds, complete swept footprint, peer independence, finite corrupted-transfer attempts, same-body Retry, warm reconnect and return crossing | The socket harness explicitly supplies the current presented token. It does not independently prove a rendered frame. |
| Existing Chromium WebGL smoke | The production canvas observer runs after a real primitive draw and ignores offscreen targets | Software rendering does not establish phone GPU performance. |
| Publisher tests | Exact-object authority, conditional writes, full readback, safe errors and receipt-to-bundle gating | Live publication is established separately by the successful workflow receipt. |

### Reproduce

From the repository root:

```sh
node scripts/build-regional-contract.mjs --check
python3 -m unittest discover -s scripts/assets -p 'test_regional_payload_delivery.py' -v
cargo test --locked --manifest-path avenlab-server/Cargo.toml regional
cargo build --locked --manifest-path avenlab-server/Cargo.toml
```

From `frontend`, with `CHROME_BIN` set to a working executable if needed:

```sh
node --test tests/regional-*.test.mjs
AVENSKY_TEST_GAME_BIN="$PWD/../avenlab-server/target/debug/avenlab-server" \
  node --test tests/regional-payload-readiness.test.mjs
```

The general frontend glob explicitly skips the live socket drive when its server binary variable is absent. CI runs it once with the already-built release server. The source generator checks both fixtures, the registered catalog and all payload bytes together.

## Remaining pipeline

1. The [measured model dependency pilot](REGIONAL_MODEL_PILOT.md) now versions and verifies one road LOD and café model, including retained production draw resources. Next, author a measured coastal route and expand the bounded asset/LOD coverage. The fixed fixture sender does not publish arbitrary editor or private-world content.
2. Reduce full client snapshot residency and separately design authoritative collision residency; remote primitive rendering does not yet establish whole-city memory savings.
3. Prove boat, aircraft, towing, passenger and moving-deck support envelopes with live transitions. The bridge still lacks an access ramp, so no driven upper-deck claim is made.
4. Add durable saved-location migration and server-owned parcel permissions.
5. Measure phone/controller entry, memory, frame times and visible transitions on staging. Keep this acceptance open until physical-device evidence exists.

Implementation: [payload contract](../frontend/src/world/regionalPayload.ts), [transport](../frontend/src/world/regionalPayloadTransport.ts), [cache](../frontend/src/world/regionalPayloadCache.ts), [residency](../frontend/src/world/regionalResidency.ts), [live HTTP drive](../frontend/tests/regional-payload-readiness.test.mjs), [scene integration](../frontend/tests/regional-payload-render.test.mjs), and [publisher](../scripts/assets/regional_payload_delivery.py).
