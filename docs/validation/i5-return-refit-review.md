# Independent review of the I-5 return refit

This standalone validation targets draft #542 at exact road revision
`25485360ae428568c84fa29c84d5a8aec66e3fdb` and its disposable fixture
`south-bay-i5-return-upstream-refit-v1`. The pinned `binational_practice`
source is `e5538aceb9724de52be45b7444d93a65ec425bff`.

The independent reader checks the complete emitted triangle digest, source
navigation and collision digests, directed 4291 → 3608 connection, firm ramp
and receiver identities, triangle plan area, edge manifold count, signed face
normals and three-dimensional face grade. It imports none of Road
Integration's grade or winding helpers.

## Reproduced failure

The refit remains unsuitable for collider release for two independent reasons:

| Gate | Independent result |
| --- | ---: |
| Triangle digest | `80b36baaa375affe845d00af8f9d17fb787108edddffe7f9e7172754a804000e` |
| Upward / downward faces | **0 / 100** |
| Non-manifold edges | 0 |
| Worst 84-face strip grade | **3.561412%**, face 3 |
| Worst 16-face receiver-wing grade | **4.143894%**, face 85 |
| Study limit | 3% |

All 100 faces have negative Y normals. The producer's absolute grade
calculation correctly reports the grade magnitude but cannot reveal reversed
winding. This is offline source geometry, not proof that a particular native
collider configuration will pass through; it is enough to keep this candidate
out of a release-bound collider fixture. Reversing winding alone would still
leave both whole-face grade failures.

## Revision review

Observed on 2026-12-16 before this batch:

| Source | Exact revision and status | Validation use |
| --- | --- | --- |
| current `main` | `205b3c9ec61989e08e006472a93f0cd6e5892eb8` | Contract baseline; no installed-world edit made here |
| #520 | head `492d0f3a6327b0ed848f37ba6d2d097706c14ab4`, merged | Existing regional streaming/road baseline; not modified or replayed |
| #542 | head `25485360ae428568c84fa29c84d5a8aec66e3fdb`, open draft | Exact producer under test |
| #547 | head `850bf066dcc72986ed908dde35e761c3e4f1c545`, open draft on its actual consolidation base | Urban editor work remains separate; not imported |
| #631 | parent `ce29d1f3ef56a9cfd2290f8a391cf3aadb3a6bf6`, open draft | Independent validation branch |

## Reproduction

Use Node 24 with both exact revisions available in the validation checkout:

```sh
road=25485360ae428568c84fa29c84d5a8aec66e3fdb
tmp=$(mktemp -d)
git archive "$road" -- frontend/scripts frontend/src/worldBuilder/document \
  frontend/tests/fixtures/i5-sr905-road-release.json | tar -xf - -C "$tmp"
node "$tmp/frontend/scripts/i5-sr905-return-refit.mjs" > "$tmp/refit.json"
node scripts/validation/i5-return-refit-review.mjs "$tmp/refit.json"
node scripts/validation/i5-return-refit-review.mjs "$tmp/refit.json" --require-release
node --test scripts/validation/i5-return-refit-review.test.mjs
```

The strict command exits 1 with all three release failures. Road Integration
owns an upward-wound, whole-face ≤3% successor on the same directed connection.
Independent Validation should rerun this exact reader on its new named digest
before any native stock-BRZ or truck replay. Original-input Coronado 4600 →
4602, effective-room, staging, multiplayer and physical-device acceptance
remain open and were not rerun by this batch.
