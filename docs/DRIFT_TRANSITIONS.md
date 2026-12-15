# Stock FR-S drift exits and linked turns

Run this dry-pad checkpoint from the repository root.

```sh
cargo test --locked --release --manifest-path avenlab-server/Cargo.toml --bin avenlab-server -- drift_pad_ --nocapture --test-threads=1
```

The stock FR-S uses the BRZ setup. The 60 Hz server starts at 42.5 mph.
It applies steering, throttle and cable requests after warmup. The test
never resets the car between bends. The pad is an isolated server fixture.
Human input, a live road and multiplayer still need separate checks.

## Choosing the exit

Keep the 183 ms tap and 13% countersteering identical. Ease from full
throttle to 32% at tick 104 or 210. After a continuous second in the
10–20° range, measure the first frame back under 10° on the original
side. Integrate horizontal travel along the driven line. Verify stable
recovery separately so a later steering release cannot fake a later exit.

The [first measurement](https://github.com/Avensky/Avensky/actions/runs/49514597262/job/152437849352)
crossed at 48.96 m and 58.12 m in both directions. The pinned targets
are 49 m and 58 m with a 1.5 m tolerance. Inspect `DRIFT_EXIT`.

## Linking turns

The first bend follows the early lift. For the second, reverse the turn
request, tap again five ticks later, and begin opposite countersteering
and full throttle 34 ticks after the change. Ease back to 32% after one
second of power and center steering 200 ticks after the change.

- At 25 m of displacement into each bend, require 1–14 m of movement
  toward its inside relative to the approach velocity.
- Each side needs 30 consecutive ticks at 10–20° with all wheels down,
  brake pressure released and forward speed over 17.9 mph. At least 15
  consecutive ticks within that hold need countersteer, full gas, drive
  demand and over 0.5 mph of measured axle overspeed.
- Require two brake pulses, exactly one change of slide direction past
  a 3° dead band, at most 1.5 s between sustained slides and no settled
  half second between them. Reject a spin, lost wheel contact or a drop
  below 11.2 mph. Finish with at least half a second within 1° of straight
  travel and 0.1 rad/s of yaw.

The first 90-pair sweep passed 36 combinations under its original rules.
Pin the reference transfer at tick 204 with 40% turn input, a seven-tick
second tap and 16% countersteering. Removing only that tap left the
second bend without a qualifying slide. The expanded sweep also tests
shorter taps and stronger countersteering. Score by the shorter of the
mirrored second holds. `DRIFT_LINKED` repeats the winner in six fresh
worlds. `DRIFT_PATH` samples tick index, x and z in meters, signed slip
in degrees and forward mph every six ticks.

## Controls and assists

`DRIFT_POWER` compares 32%, 65% and full throttle without a brake tap
on the same initial steering line. `DRIFT_ASSIST` holds the winning
S-bend commands fixed across normal assists, VSC Sport and traction
control off. Compare ticks to half the requested steering angle, traction
intervention ticks, peak axle overspeed, forward speed just before the
first lift, and final consecutive settled ticks. These are existing
cockpit settings for comparing potential Balanced, Sport and Drift
profiles. The checkpoint leaves all production tuning unchanged.
