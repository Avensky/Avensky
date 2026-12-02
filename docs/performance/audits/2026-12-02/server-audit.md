# Server performance audit — 2 December 2026

Audited source: `049b04e67c25b0d481d6ec82c236ff9f674ff96f`, on
`audit/performance-december-02`. No server product code was changed for this
audit. The executable was built from this checkout; the older workspace debug
executable was not used as current evidence.

## Result and scope

**The optimized server audit is blocked by native compiler termination in this
environment.** Two attempts using the repository's actual release profile were
terminated by `SIGKILL`; the second attempt ran without other team-controlled
heavy work. Neither the time limit nor the disk cutoff triggered. No release
executable or optimized timing result was produced. The available evidence
does not prove the cause was an out-of-memory kill or a source defect.

The useful completed results are a reproducible current-source debug workload,
its packet-size measurements, and an audit of the physics, publication and
scheduler paths. The debug timings below are diagnostic evidence, **not a
measurement of deployed performance**. The most actionable source finding is
an observability gap: the live `total_ms` trace measures scheduler dispatch,
while the room timing fields stop before publication; neither is a complete
live-tick measurement.

The existing [capacity harness](../../../../avenlab-server/src/capacity_bench.rs)
measures a useful but limited workload: inputs already decoded into replaceable
mailboxes, `WorldRuntime::tick`, Rapier simulation, snapshot construction,
encoding and publication into in-process frame mailboxes. It does not create
WebSocket clients, parse network inputs, run the asynchronous room scheduler,
perform social/database writes, enable walkers/NPC quest sessions, or configure
a CTF round. Selecting `harbor_gate` therefore measures that map's vehicle
physics workload, not the complete shared Harbor game. `--combat` would not
turn the harness into a complete competitive match either.

There is no server capacity, network latency, browser FPS or physical-phone
performance claim in this report.

## Environment and reproducibility

[Environment metadata](server-environment.json) records the source and native
binary hash, toolchain, profile and CPU affinity. The container reported Intel
Xeon Platinum 8573C, affinity to logical CPUs 0–8, and Rust/Cargo 1.100.1. Those
facts do not establish dedicated cores or an isolated production host. Team
builds and other measurements were held during the native timing window, but
host scheduling remained uncontrolled. Thread CPU timing helps distinguish
CPU work from descheduling; it is not a cycle-level profile.

The successful debug build used this command from the repository root:

```sh
CARGO_TARGET_DIR=/tmp/avensky-story-rust \
CARGO_INCREMENTAL=0 \
CARGO_PROFILE_DEV_DEBUG=0 \
CARGO_PROFILE_DEV_CODEGEN_UNITS=1 \
cargo build --locked --manifest-path avenlab-server/Cargo.toml \
  --bin avenlab-server -j 1
```

It finished in 22.20 seconds using the existing dependency cache. The profile
was unoptimized with no debug symbols. Build warnings were unrelated naming,
unused-code and unused-import warnings; no product fixes were attempted.

The exact production release profile is defined by
[Cargo.toml](../../../../avenlab-server/Cargo.toml): default release optimization
with `codegen-units = 1`. The audit did not substitute another optimization
level or codegen setting. [Release build metadata](server-release-build.json)
and the [first attempt](server-release-build-attempt-1.json) preserve the bounded
build outcomes. The first attempt was terminated by `SIGKILL` while compiling
`parry3d`; a concurrent frontend compiler also exited 137. A second attempt was
isolated to resolve that concrete contention risk. Disk monitoring used a
350 MiB free-space floor and each attempt had a 300-second limit.

| Exact release build attempt | Elapsed | Terminated compilation | Minimum free space in `/tmp` | Result |
| --- | ---: | --- | ---: | --- |
| Initial | 72.05 s | `parry3d 0.17.6` | 1,479.60 MiB | Cargo 101; rustc `SIGKILL` |
| Isolated retry | 136.04 s | Final `avenlab-server` binary | 1,314.73 MiB | Cargo 101; rustc `SIGKILL` |

The command for both attempts was:

```sh
CARGO_TARGET_DIR=/tmp/avensky-story-rust CARGO_INCREMENTAL=0 \
  cargo build --release --locked --manifest-path avenlab-server/Cargo.toml \
  --bin avenlab-server -j 1
```

For each workload, the harness first performs 120 unmeasured warm-up ticks.
The debug window then measured 300 ticks per process, with throttle 0.7,
alternating steering, BRZ vehicles, diagnostics disabled and no injected combat
input. Inputs are prepared before each timed interval. The entire matched
world loop is timed; a multi-world run would be a serial aggregate, not a test
of the live parallel scheduler.

Example command; substitute `--players 6` for the six-vehicle case and omit
`--compact-snapshots` for legacy publication:

```sh
AVENLAB_CONTACT_TRACE=0 \
  /tmp/avensky-story-rust/debug/avenlab-server \
  --capacity-bench --map harbor_gate --players 1 --ticks 300 \
  --compact-snapshots --cpu-timing --output /tmp/server-harbor-1.json
```

[Executed debug commands and process durations](server-runs.json) include every
completed run. Processes were capped at 45 seconds each and the whole debug
window at 90 seconds. The first process took 21.64 seconds, so the originally
planned three repetitions of every case were not feasible; four processes
completed in 88.46 seconds. Setup and warm-up are included in those process
durations, but excluded from the tick percentiles.

## Confirmed execution paths and measurement gaps

### Physics has a substantial fixed per-world workload

The sampled Harbor worlds contained 1,126 rigid bodies and 1,175 colliders for
one player, or 1,131 bodies and 1,180 colliders for six. These are runtime counts
from the recorded slow samples, not counts inferred from visible meshes.

In [PhysicsWorld::step](../../../../avenlab-server/src/physics.rs), the normal
60 Hz tick uses two 120 Hz substeps. Each outer tick explicitly updates the
spatial query pipeline, each substep runs vehicle forces and Rapier integration,
and final wheel snapshot refresh performs ground queries after integration.
[Vehicle forces](../../../../avenlab-server/src/vehicle_forces.rs) include
suspension contact building and a conditional drafting search among eligible
cars. These are confirmed recurring paths; this audit does not establish
which individual function dominates optimized execution.

Several existing guards already avoid unnecessary work: installed map chunks
return immediately after `chunks_ready`; map revision and map JSON are cached;
barrier impacts examine vehicle contacts rather than scanning every city
collider; detailed debug publication is gated. Preserve these when profiling
or changing the physics path.

### Compact snapshots save emitted data, but still do full encoding work

[Frame publication](../../../../avenlab-server/src/state.rs) shares an encoded
room packet among same-format recipients. Compact clients receive motion
publication every second physics tick; legacy clients retain every-tick
publication. Private warm-up teams have separate views. A mixed-format room can
therefore require both encoders on a publication tick.

The [compact encoder](../../../../avenlab-server/src/snapshot_wire.rs) first
serializes a full compact snapshot. The [delta cache](../../../../avenlab-server/src/snapshot_delta.rs)
then compares raw JSON structures to a baseline and emits a smaller update when
beneficial. Delta output size is not evidence that full snapshot construction
or encoding was skipped.

`mean_encoded_bytes_per_world_tick` counts unique encoded room/debug packets
produced by publication. It does **not** include recipient fan-out, separately
encoded driver messages, hub lanes, WebSocket/TCP/TLS framing, map admission
traffic or retries. The [socket writer](../../../../avenlab-server/src/net.rs)
does additional per-recipient work. Do not turn that harness field directly
into a bandwidth allowance or supported-player count.

### Existing timing names do not describe complete live ticks

The [main loop](../../../../avenlab-server/src/main.rs) records its trace
`total_ms` around scheduler dispatch/reaping. The
[scheduler](../../../../avenlab-server/src/world_scheduler.rs) starts blocking
room jobs and does not await the newly started jobs in that interval. That
trace is not the duration of a completed physics tick.

In [WorldRuntime::tick](../../../../avenlab-server/src/world_sessions.rs),
`work_ms` stops before snapshot publication. `physics_ms` also includes several
post-physics gameplay operations, so it is not a Rapier-only timer. Both the
live scheduler and this harness pass `0.0` as `lock_ms`. Busy rooms are skipped
instead of building a catch-up queue, but there is no dedicated counter here
for skipped pulses or time spent unable to acquire a room.

The harness retains phase details only for the **first 16 over-budget ticks**.
[Selected debug sample statistics](server-debug-phase-samples.json) report
medians/p95 for precisely that selected subset. They are not whole-run phase
percentiles. Subtracting recorded `work_ms` from full tick wall time also
includes untimed entry/exit overhead, not just serialization.

### Control-plane and network costs remain outside the measurement

[Social publication](../../../../avenlab-server/src/server/views.rs) discovers
and validates installed maps on a blocking worker before building personalized
views. [Persistence](../../../../avenlab-server/src/social/database.rs) serializes
the social document and profiles into a transactional database update. Those
costs require separate workloads; they are not confirmed bottlenecks here.

The transport already uses replaceable frame/input mailboxes, a bounded
[reliable outbox](../../../../avenlab-server/src/outbox.rs), ingress budgets and
send deadlines. Those are source-confirmed safeguards, not evidence of a
successful sustained socket-load test.

## Debug appendix

All values below are milliseconds per **single-world simulation tick**, from
an unoptimized build. All 300 measured ticks in each run exceeded the 16.67 ms
60 Hz interval. This does not establish release behavior.

| Vehicles / format | Repeat | p50 | p95 | p99 | Maximum | Thread CPU p95 | Unique encoded bytes / world tick |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 / compact | 1 | 63.887 | 79.305 | 120.024 | 132.315 | 79.311 | 467.15 |
| 1 / compact | 2 | 62.826 | 70.696 | 81.231 | 101.317 | 69.761 | 467.60 |
| 6 / compact | 1 | 68.485 | 80.599 | 115.447 | 150.719 | 80.605 | 2,385.83 |
| 6 / legacy | 1 | 66.330 | 72.287 | 81.324 | 83.230 | 72.143 | 17,914.72 |

Raw evidence: [one compact, repeat 1](server-harbor-1-compact-r1.json),
[one compact, repeat 2](server-harbor-1-compact-r2.json),
[six compact](server-harbor-6-compact-r1.json), and
[six legacy](server-harbor-6-legacy-r1.json).

The table below describes only the first 16 over-budget samples from each run,
as retained by the existing harness. Values are median / p95 milliseconds;
with just 16 retained samples the harness-style p95 index selects the maximum.
These samples occur early and their medians are lower than the full-run
medians above, so they must not be used as representative phase proportions.

| Debug workload | Physics/gameplay timer | All work before publication | Remaining wall time, including publication and untimed overhead |
| --- | ---: | ---: | ---: |
| 1 compact, repeat 1 | 25.456 / 28.841 | 25.479 / 28.866 | 0.112 / 0.914 |
| 1 compact, repeat 2 | 24.959 / 26.807 | 24.984 / 26.853 | 0.113 / 0.867 |
| 6 compact | 28.585 / 58.168 | 28.654 / 58.479 | 0.465 / 14.226 |
| 6 legacy | 28.944 / 32.739 | 29.015 / 32.818 | 0.653 / 1.114 |

The six-player compact run emitted 2,385.83 unique bytes per world tick against
17,914.72 in the legacy run, an 86.7% reduction for these workloads. That
combines format/delta changes and compact's half-rate publication; it is not a
per-packet compression ratio or a measured network saving. One run of each
format and the unoptimized profile are insufficient to conclude that either
format has a faster optimized tick.

## Follow-up with the highest information value

1. Build the exact release executable in an environment that can complete the
   native optimization step, then measure it on the intended host using real socket
   clients, the live scheduler, active Harbor walking/quests and a separately
   configured CTF workload. Include one busy room beside an otherwise healthy
   room, plus a longer steady-state/memory window.
2. Add narrowly scoped measurement for completed room work through publication,
   skipped scheduler pulses, query-index update, force/contact work, Rapier,
   wheel refresh and snapshot/delta encoding. This would distinguish fixed
   map work from per-vehicle and serialization cost before changing algorithms.
3. Exercise mixed compact/legacy recipients and slow readers; count actual
   per-connection bytes and input-to-published-ack latency. Keep socket work,
   persistence, simulation cadence and browser rendering as separate results.
