# Shared-world driving checks

Run the following native tests from the project root.

```sh
cargo test --locked --release --manifest-path avenlab-server/Cargo.toml --bin avenlab-server -- drift_pad_silver_strand_weather drift_pad_streamed_sr905 drift_pad_brz_approach_joints regional_garage_departure_drives regional_mid_city_seam_drive_parks --nocapture --test-threads=1
```

These runs use the installed `binational_practice` map from
[bb51ae8](https://github.com/Avensky/Avensky/commit/bb51ae8da6b49636cc4b520b43872c07df7bd13b).
The collision source has SHA-256
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`.
The server loads the existing road surfaces. The tests initialize the cars
on the approaches and apply driver inputs after that. Saved room overrides
and physical controls need separate verification.

## Silver Strand near Palm

All nine local server replays entered the bend on `bay-strand-4` at
**42.5 mph** with traction control off. Each used one e-brake tap. The
driver inputs stay fixed across weather for each car. The BRZ uses a
100 ms tap and 13% countersteering. The Camaro and Supra use a 183 ms tap
and 7.5% countersteering. The [dry pad](DRIFT_TRANSITIONS.md) uses a
different line. Applying its early-lift BRZ inputs unchanged to the Camaro
and Supra sent both outside the road in the initial local probe.

| Stock car | Weather | Continuous 10–20° hold | Peak slip | Recovery | Exit speed |
| --- | --- | ---: | ---: | ---: | ---: |
| BRZ | dry | 1.45 s | 16.08° | 96.9 ft | 40.3 mph |
| BRZ | rain | 1.68 s | 17.10° | 82.4 ft | 39.8 mph |
| BRZ | storm | 2.10 s | 19.16° | 54.4 ft | 38.9 mph |
| Camaro | dry | 0.63 s | 10.97° | 70.6 ft | 41.6 mph |
| Camaro | rain | 0.90 s | 12.02° | 69.0 ft | 41.0 mph |
| Camaro | storm | 1.30 s | 13.97° | 63.2 ft | 39.2 mph |
| Supra | dry | 0.53 s | 10.73° | 68.0 ft | 42.2 mph |
| Supra | rain | 0.75 s | 11.57° | 66.5 ft | 41.8 mph |
| Supra | storm | 1.15 s | 13.80° | 62.2 ft | 40.7 mph |

The hold starts after the brake releases. The test requires at least
30 consecutive qualifying ticks and 20 consecutive ticks with
countersteering, drive demand and axle overspeed above 0.5 mph. Every
wheel must remain grounded with its center over the surveyed pavement,
the chassis must avoid contact and the car must keep moving forward.
The test checks rain history and overhead exposure every step.

Recovery measures path length from the downward crossing of 10° until
the car completes half a second within 1° of straight travel and 0.1 rad/s
of yaw. A longer slide can leave a shorter recovery segment. Compare
`slide_end_m` with `recovery_m` in the same STRAND log entry to locate
both points along the road. Exit speed is measured at the fixed finish on
the outgoing straight. These runs establish one repeatable entry speed.

## A slide across a streaming boundary

The Silver Strand bend lies within one sector. A separate BRZ crosses
x = 1024 m on `bi-sr905-west-0` while sliding. The driver subscribes to
streamed terrain and the observer keeps the full map. Compare their
published JSON frames for 275 ticks and reconstruct slip from successive
positions and the car's orientation. Verify against server motion, reject
position jumps and require one terrain update within six ticks. Both
subscriptions must see the car settle. The approach crosses the raised
I-5 deck after the streaming boundary. The 120 mm BRZ floor touches its
edge for about 0.3 seconds. The test requires that contact to stay below
the original body shell on that deck, with four grounded tires, no chassis
jump, and no body contact elsewhere. This covers server publication.
It does not measure network delay or rendered interpolation.

## Moving wheel support at two road joins

Two short stock BRZ runs use the directed lane list in the installed
navigation export. Repeat each at 11.2, 17.9 and 24.6 mph with a 5.5 m
steering lookahead. Cross 184 → 188 from Internacional toward Aeropuerto,
then check 3448 → 3518 from Airport Otay toward Otay Port separately.

All six local passes kept four wheels down with no chassis contact.
The largest horizontal deviation was 0.55 m. A nine-point underside
survey measured at least 0.46 m of vertical clearance on the first join
and 0.52 m on the second. The sampled distances complement the full
chassis contact check. These two segments do not cover the direct
Ysidro turn or the complete route between the garage and Palm.

## Departure and parking

The first BRZ leaves the installed Internacional garage spawn and drives
across the first sector boundary. The Mid-City test starts separately
east of its boundary, drives to a curb bay, saves the reservation and
disconnects with an outstanding control request. The retained connection
must keep the parked body and pose with neutral controls. Explicit quit,
fresh join and return to the saved bay must also have neutral controls.

The full uninterrupted garage-to-Bay Loop drive, I-5/SR-905 connector
support, keyboard, gamepad and phone playtests remain open. The western
SR-905 replay covers a separate road segment.

## Slipstream and clean pass

Two stock BRZs can try this together on a long, unobstructed paved straight.
Both cars must be moving forward at **45 mph or faster**. Follow the other
car in its lane, leaving about **13–33 ft** between bumpers for the strongest
effect. The Drafting bar takes two continuous seconds behind the same car.
When it reads **Pass ready**, pull into the next lane. Clear the lead car
by at least 1.6 ft within five seconds of leaving the wake. Stay close enough
to pass on the same road. The server checks the side-by-side portion too.

A clean pass earns **100 driving points**. Watch for a single award, then
look for the running total when drafting again. Each pair of cars can earn
the bonus once in either direction during their shared vehicle session.
Changing places, resetting in place or reconnecting to a retained car does
not renew it. Despawning ends that car's session. Points do not affect
currency, career progress, team scores or unlocks.

Contact, leaving the pavement, falling below the speed gate, losing the
other car or resetting cancels the attempt. The wake tapers with distance
and sideways movement. The strongest eligible car supplies up to 84% relief
from aerodynamic drag only. Resistance blends over 0.3 s on entry and
0.4 s on a normal exit. Rolling resistance, engine force and tire grip keep
their existing values. The optional assist indicator and wind streaks use
server telemetry. Reduced motion hides the streaks. A full wake halves the
local road wind contribution without changing the engine or storm mix.

### Scripted checks

Run from the repository root, then run the browser checks in `frontend`.

```sh
cargo test --locked --release --manifest-path avenlab-server/Cargo.toml --bin avenlab-server -- drafting --test-threads=1 --nocapture
cd frontend
node --test --test-concurrency=1 tests/drafting-hud.test.mjs tests/combat-notices.test.mjs tests/notice-queue.test.mjs tests/compact-snapshot.test.mjs tests/weather-audio.test.mjs
```

The straight-track comparison starts at 60 mph with an 8 m (26 ft)
bumper gap. Both cars use the same fixed throttle. The reference run
places the following car 4 m to the side. No speed correction is applied
during the five seconds.

| Throttle | Outside wake | Inside wake | Gain |
| --- | ---: | ---: | ---: |
| 24% | 59.86 mph | 62.09 mph | 2.22 mph |
| 50% | 68.16 mph | 70.70 mph | 2.54 mph |
| 80% | 78.98 mph | 81.74 mph | 2.76 mph |
| 100% | 86.63 mph | 89.56 mph | 2.93 mph |

Gains use unrounded speeds. A separate local server replay on the installed
South Bay straight (`south-bay-street-31-0-73`, rows 4–5) starts with a
6 m gap at 60 mph. Both use 42% throttle until the follower starts changing
lanes at full throttle after tick 140. The wake ended on tick 207. The
server awarded 100 points on tick 434, **3.78 s later**. Both cars kept
all wheels grounded. Set `AVENSKY_DRAFT_TRACE=1` to log each recorded frame.

The two-player test checks identical published frames and a single award
on the test track. The road replay, network tests and simulated HUD/audio
checks leave physical controls, real network latency and listening balance
for a live playtest. These checks are independent of the full Bay Loop.
