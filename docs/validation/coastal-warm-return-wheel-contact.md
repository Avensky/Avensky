# Coastal warm-return wheel-contact witness

Independent Validation checkpoint on `pipeline/world-road-regressions`, exact
target `b72e6b8708e50a7c9393523f65fcd36acc0ae1af`. This is a source-bound static
measurement of a failure already produced by an authoritative server replay.
It does not modify road or vehicle implementation.

## Native replay failure

World Builder placement run `49701528253`, job `153099788953`, reached the
`Physical turnarounds and warm return` phase after both outbound traversals,
sector failure/retry and reconnect succeeded. At 2026-12-15 18:38:35 PST the
server assertion observed only three grounded wheels on observer/driver `0/0`:

| Field | Recorded value |
| --- | --- |
| Position | `[250.93913, 7.89989, 37.959663]` m |
| Speed | `12.09` m/s |
| Grounded wheels | `3 / 4` |
| Ready / required sector | `u4-coastal-hillside` / `u4-coastal-hillside` |
| Test location | `deploy/staging-access/regional-coastal.test.mjs:190` |

The preceding 10-second progress sample placed the same car at
`[288.87158, 7.8998833, 37.95152]` at 12.155 m/s. The failing run therefore
provides native server replay evidence, but its assertion did not record the
individual ungrounded wheel, suspension stroke, collider handle or normal.

## Static isolation result

The standalone regression pins the fixture, geometry implementation, server
BRZ configuration and replay test by SHA-256. It places the authoritative BRZ
front/rear axle offsets and half tracks on the westbound guide at the exact
failed chassis position.

| Measurement | Result |
| --- | ---: |
| Guide offset at witness | below 0.001 m |
| Wheel centers with firm road support | 4 / 4 |
| Support surface | `u4-coastal-road-hillside` |
| Support elevation | 7.000 m |
| Minimum outward pavement margin | greater than 1.31 m |
| Negative control | rear outer wheel loses pavement after 1.50 m outward shift |

This rules out a missing static wheel-width footprint at the recorded pose on
the pinned source. It does **not** clear the native failure: a transient
suspension/contact, body attitude, collider-handle or simulation-step cause
remains possible. Road geometry should not be widened solely to conceal this
failure.

Reproduce with Node 24:

```sh
git checkout pipeline/world-road-regressions
node --test scripts/validation/coastal-warm-return-footprint.test.mjs
```

The next bounded native repeat should preserve the same fixture and stock BRZ
and record all four wheel names, grounded state, contact point/normal, collider
ID, suspension compression, chassis rotation and simulation tick from at least
x = 290 m through x = 240 m on the westbound warm return. Vehicle/physics owns
that instrumentation or replay correction. Independent Validation owns the
matched result and will keep it separate from the still-open original-input
Coronado 4600 -> 4602 repeat. This checkpoint is offline plus existing native
CI evidence only; it is not staging gameplay, browser, multiplayer acceptance
outside the fixture, or physical-device evidence.
