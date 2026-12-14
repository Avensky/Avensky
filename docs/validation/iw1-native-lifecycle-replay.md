# IW1 native collision lifecycle replay

Independent Validation checkpoint on `pipeline/world-road-regressions`, parent
`6aff4c92d2e78b30b1349ae7934a283ecf771350`. The exact World Core target is
draft PR #626 `83600a390976ff2986257abcc86c723deac5fd30`.

`scripts/validation/iw1-native-lifecycle-replay.mjs` pins the server manifest,
lockfile and three residency source files by SHA-256 before invoking Rust. It
runs only the eight `regional_authored_*` fixtures and requires their native
receipt to report six bodies, six colliders, 32 ticks, separate prepare/commit
times for join, separation and return, and zero failed/ignored/measured tests.
The covered target fixtures include vertical deck separation, authoritative
actor sweeps, shared bridge final-reader retention, two-reader separation and
rejoin, delayed-load abort, damaged preparation rollback and invalid-update
support retention. Installed all-spawn callers remain outside this opt-in gate.

From the validation checkout, create a clean detached checkout of the target
revision and run:

```sh
git worktree add --detach ../iw1-validation-target 83600a390976ff2986257abcc86c723deac5fd30
IW1_CHECKOUT=../iw1-validation-target \
  CARGO_TARGET_DIR=/path/to/writable/cache/iw1-validation \
  node scripts/validation/iw1-native-lifecycle-replay.mjs
node --test scripts/validation/iw1-native-lifecycle-replay.test.mjs
```

The source pin and receipt parser pass locally under Node 24.24.0. Native Rust
execution is not accepted in this checkpoint: this runner had neither `cargo`
nor `rustc`; the official 2026-11-27 stable toolchain (Rust 1.100.1) was fetched
through verified rustup-init SHA-256
`b1c8cb14e30889e7e2999e6b69e62d9e9b9ffc0f4df8180564d306d9680e6c55`,
but extraction failed with `No space left on device`. The partial 142 MiB
toolchain payload was removed; no repository or system toolchain was changed.

World Core's exact-head PR run
[49231885808](https://github.com/Avensky/Avensky/actions/runs/49231885808)
built the server successfully, but job `151457485470` did not execute or emit
the eight residency tests or `IW1_NATIVE_LIFECYCLE` receipt. That green build is
therefore not this independent replay.

Evidence remains source-bound tooling only. Native body/collider counts and
timings, installed-world activation, Coronado 4600→4602 wheel contacts,
multiplayer gameplay, client frames, memory and physical-device results remain
open. Next owner is Independent Validation on an authorized Rust runner with
enough writable space; run the command above unchanged and preserve its JSON
receipt. The original-input Coronado repeat remains separately blocked on its
trace handoff and authorized native runner.
