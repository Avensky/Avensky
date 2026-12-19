# I-5/SR-905 exit arrow alignment

On the pinned binational_practice graph the sign inventory identified 33 explicit
feeder-to-ramp lane links. Five links at the two ends of bi-i5-905-ramp-0
enter a ramp whose first GPS segment points back along the incoming lane.

| Incoming lanes | Ramp lane | Change in plan heading | Plan distances between lane endpoints |
| --- | ---: | ---: | --- |
| I-5 3600, 3601, 3602 | 4290 | 116.71° | 2.876, 1.929, 5.081 m |
| SR-905 4154, 4155 | 4291 | 179.22° | 5.154, 8.804 m |

The screen uses the angle between directed X/Z lane segments at a common
junction and flags a negative dot product. Distances measure authored GPS
endpoints. Neither measure establishes a break in pavement, a driven steering
angle or sign placement. Road Integration owns the next check against the
intended ramp direction and taper before assigning public lane arrows.
Independent Validation can repeat against a replacement graph. The original
Coronado BRZ trace and native contact repeat remain separate.

Validation branch pipeline/world-road-regressions, parent
8109b14f1483bfde81e67c7a8157b4c36be5831b. The only additions are this
checkpoint and the test below. The world navigation blob at the pinned revision
also matches main b03f2ad44e7f2679d23ff1222a667500e3dfe54b
(blob 60481f2d5d3e3352e373a490b71d61bcf45f4fd7). The effective room
document was not sampled.

```sh
git fetch origin c8201c0fee22c0e0124d9836c99c6bb7fc2524ef f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test scripts/validation/exit-arrow-heading.test.mjs
```

Two offline tests passed on Node 24.24.0. The pinned assertion reproduces the
five witnesses. It does not accept those movements for release.
