# IW1 native collision lifecycle replay

Independent Validation checkpoint on `pipeline/world-road-regressions`, parent
`f0361c291d6702c5afc0ca8a06a217e1b5a0b190`. The exact World Core target is
draft PR #626 `d8de3e928ce84002875df9105ef0b1b32b03d1f6`.

`scripts/validation/iw1-native-lifecycle-replay.mjs` pins the server manifest,
lockfile and five residency/session source files by SHA-256 before invoking
Rust. It runs the nine `regional_authored_*` fixtures, the exact named South
Bay road-control fixture and the exact two-vehicle readiness adapter. The
authored lifecycle suite's native
receipt to report six bodies, six colliders, 32 ticks, separate prepare/commit
times for join, separation and return, and zero failed/ignored/measured tests.
The covered target fixtures include vertical deck separation, authoritative
actor sweeps, shared bridge final-reader retention, two-reader separation and
rejoin, delayed-load abort, failed-load retry with late completion rejection,
damaged preparation rollback and invalid-update support retention. The adapter
separately proves two vehicle sweeps become native readers, prewarm approaching
collision independently of presentation claims, retain support across a
rejected release and keep a disconnected leased vehicle until final leave.
Installed all-spawn callers remain outside this opt-in gate.

The road-control filter binds the collision and navigation digests plus stable
IDs `bi-i5-0-1`, `bi-i5-1-0`, `bi-sr905-west-0`, `bi-sr905-0` and
`bi-i5-905-ramp-0`. It requires one native ramp body to remain shared across
two readers, retains it after one reader leaves, creates SR-905 support before
eviction and recreates the same authored attribution on return.

From the validation checkout, create a clean detached checkout of the target
revision and run:

```sh
git worktree add --detach ../iw1-validation-target d8de3e928ce84002875df9105ef0b1b32b03d1f6
IW1_CHECKOUT=../iw1-validation-target \
  CARGO_TARGET_DIR=/path/to/writable/cache/iw1-validation \
  node scripts/validation/iw1-native-lifecycle-replay.mjs
node --test scripts/validation/iw1-native-lifecycle-replay.test.mjs
```

The updated source pin and receipt parser pass locally under Node 24.24.0.
Native Rust execution is not accepted in this checkpoint: this runner had neither `cargo`
nor `rustc`; the official 2026-11-27 stable toolchain (Rust 1.100.1) was fetched
through verified rustup-init SHA-256
`b1c8cb14e30889e7e2999e6b69e62d9e9b9ffc0f4df8180564d306d9680e6c55`,
but extraction failed with `No space left on device`. The partial 142 MiB
toolchain payload was removed; no repository or system toolchain was changed.

The prior World Core PR build did not execute or emit the residency suites or
`IW1_NATIVE_LIFECYCLE` receipt. A regular green build is therefore not this
independent replay; exact-head CI status must be recorded separately.

Evidence remains source-bound tooling only. Native body/collider counts and
timings, installed-world activation, Coronado 4600→4602 wheel contacts,
multiplayer gameplay, client frames, memory and physical-device results remain
open. Next owner is Independent Validation on an authorized Rust runner with
enough writable space; run the command above unchanged and preserve its JSON
receipt. The original-input Coronado repeat remains separately blocked on its
trace handoff and authorized native runner.
