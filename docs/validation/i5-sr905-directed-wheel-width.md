# I-5 to SR-905 directed landing wheel width

Independent Validation on `pipeline/world-road-regressions`, parent
`0c72ebd937a2f97e22d4345afaf032ce954590b0`. The target is shared-road draft
#638 at `93e5bda927f1e04d0d73fee5bd85e3efe7351b00`. The test binds the complete
collision, navigation and authoritative vehicle-configuration blobs before
measuring.

The prior centerline check ended at #638 revision `426743255bf5d92aee11a289e466a6f7de2d6c39`.
The shared draft has since changed both complete map blobs, but lane 3602,
ramp 4290 and their five named support records remain numerically unchanged.
This new case therefore targets the current shared-draft head rather than
reusing the older blob receipt.

The test reconstructs the stock BRZ front and rear wheel-center rails from the
server configuration. It offsets the 5.081131 m straight landing chord by the
1.68 m front and 1.78 m rear tracks and shifts each rail along the grade by its
authoritative axle position. Exact barycentric intervals measure the upper
physical face without selecting a fixed sample spacing.

| Wheel rail | Uncovered length (m) | Maximum GPS/support error (mm) | Upper support owner |
| --- | ---: | ---: | --- |
| Front left | 0 | 0.341 | `bi-i5-905-ramp-0` |
| Front right | 0 | 0.341 | `bi-sr905-west-0`, `bi-i5-0-1`, `bi-i5-905-ramp-0` |
| Rear left | 0 | 0.361 | `bi-i5-905-ramp-0` |
| Rear right | 0 | 0.361 | `bi-sr905-west-0`, `bi-i5-0-1` |

The transverse negative control provides a supported centerline but leaves
both wheel rails completely unsupported, proving that centerline continuity
alone cannot pass this fixture.

Current comparison heads at inspection were #520 `492d0f3a6327b0ed848f37ba6d2d097706c14ab4`,
#542 `24f464c0c3482643d8214d1c2c7d38f5d072b00b`, #547
`66a114048bd4cb185e6f0950fe552db9629b7fa5`, and main
`750cb15be6949ab64d5ac8a5c7b348f2ad17a4ef`. None is substituted for the
named #638 input.

Run from the validation checkout with Node 24:

```sh
git fetch origin 93e5bda927f1e04d0d73fee5bd85e3efe7351b00
node --check scripts/validation/i5-sr905-directed-wheel-width.test.mjs
node --test \
  scripts/validation/i5-sr905-directed-landing.test.mjs \
  scripts/validation/i5-sr905-directed-wheel-width.test.mjs
```

This is revision-bound offline authored-geometry evidence. It is not a native
suspension or wheel-contact replay, chassis-clearance measurement, effective
room check, staging drive, multiplayer recovery, wet/dry handling or physical
device result. The next owner remains the authorized native replay runner.
Repeat lane 3602 to 4290 with four wheel contact IDs, chassis clearance,
forward progression and reset count before accepting the landing for driving.
The separate original-input Coronado 4600 to 4602 native repeat remains open.
