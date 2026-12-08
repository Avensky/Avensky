# CI feedback tiers and release safety

Avensky PR feedback should not require a full multiplayer mountain lap to inspect every editor or phone change.

## Baseline (2026-12-08)
Observed in PR #520: the Mountain drive, World Builder server, and deployment environment server jobs were queued, while Driving controls and dialogue frontend had succeeded. **Queue time is not compilation time**. The old workflows also repeated cold `cargo build --release` / `cargo test --release` in separate jobs, and World Builder ran server integration on every world-builder panel edit.

## Changes
- Per-workflow, per-PR concurrency cancels superseded PR jobs. Do **not** cancel `main` staging or live publish runs.
- Rust builds use `Swatinem/rust-cache@v2` in the release-mountain, three-cities-server, environment-server, and voice-roster jobs. This is a dependency/target cache, not a cache of test results; all scheduled tests still run. First cold runs may remain slow.
- World Builder frontend placement tests always execute on relevant changes; the server + real driving job skips *only* clearly unrelated UI changes.
- Environment isolation frontend tests stay; its exhaustive Rust environment suite skips only recognized panel/phone changes.
- Mountain multiplayer retains driving, collision, world-generation, map data and server authoring triggers; profile-only schema edits use the World Builder / environment server paths instead.
- Cloud staging **builds and asset pointer checks always run**. Character/wardrobe integration is skipped only when all changed files belong to an audited non-wardrobe allowlist; unknown paths run it.
- Dialogue Rust roster detection compares the entire PR against the base SHA, and compares the voice-related model section, rather than only the newest commit.
- `scripts/ci/changed-scope.mjs` defaults to running expensive checks if it receives no changed paths; `frontend/tests/ci-changed-scope.test.mjs` guards the filter.

## Safety guardrails
- No change to cargo test assertions, integration test scripts, server startup/physics, or production deployment.
- Changes to source world geometry, physics, authoritative social model, or networking must keep a relevant server CI gate.
- Unknown or mixed-scope PRs fail **open to more testing**, not less.
- Tests requiring isolated server fixtures continue serial execution.
- A cancelled PR run is **not** a passing check; wait for the current head commit before merging.
- A skipped job indicates a source-scope decision, not a successful integration test. Protected branch rules and staging release checks must still be respected.

## Measure after rollout
Record Actions `created_at`, job `started_at`, `completed_at`, restore-cache hit, and per-step duration. Compare queue wait and actual execution separately. Measure UI-only, profile/schema, world map, and physics PRs. Do not promise a particular duration: GitHub-hosted runner availability is outside this codebase.

If builds remain bottlenecked, next investigate prebuilt Rust server artifacts, reuse of debug/release profiles, and separating long-driving checks into required mainline validation without dropping safety gates.
