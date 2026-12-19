# I-5/SR-905 receiving seam

Independent Validation checkpoint on `pipeline/world-road-regressions`, parent `2e22544f41082e599e7e2caac7dbbf1986f83a13`. Release `south-bay-i5-sr905-control-v1`, Road Integration fixture at `d9003cfc659ab5a15d43e076b547c76a5a5e51a6`, installed main at `f786ff72879b2acc134aae3755ae703cfd0e4f34`. The fixture's collision input matches the measured map SHA-256 `afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`.

The new standalone test casts vertical rays against three isolated authored terrain colliders. It samples 99 transverse lines in the final 0.5% of the ramp, at 100 interior stations per line. This reaches the narrow part of the ramp covered by the eastern receiver. The test records each surface's height in game metres, even where another surface would mask it in a combined cast.

| Receiver hit under the ramp | Samples |
| --- | ---: |
| West only | 5,575 |
| East only | 600 |
| Both | 3,725 |
| Neither | 0 |

At X 1113.739218, Z 2061.713532 the east ribbon was 6.279915 m high and the west ribbon was 6.239965 m high. Their largest sampled difference was 39.951 mm. The largest sampled offsets above the ramp were 42.570 mm east and 2.357 mm west. All 9,900 sample positions hit the ramp. Unsampled edges, neighboring geometry, wheel loads and chassis movement are outside this fixture.

From the validation branch with frontend dependencies installed and the pinned commits fetched, run:

```sh
git fetch origin main refs/pull/542/head
node --test scripts/validation/i5-sr905-receiving-seam.test.mjs
```

Node 24.24.0 with Rapier JS/WASM 0.12.0 passed both tests, including the synthetic 40 mm height-offset and uncovered-point control. Expected witness ranges preserve this historical measurement. Road Integration owns the disposable elevation-fit candidate. Once it exists, Independent Validation can compare all three surfaces at the same stations before a stock-BRZ run. The separate Coronado 4600→4602 original-input native repeat still awaits its trace and runner.
