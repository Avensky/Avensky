# I-5 lane ends into the SR-905 landing

Independent Validation on `pipeline/world-road-regressions`, parent
`55be2842fec7fa454406792e2107c52ecdbf4693`. Road candidate #638 at
`426743255bf5d92aee11a289e466a6f7de2d6c39` supplies both source documents.
The standalone test verifies the SHA-256 of each blob and the common
`binational_practice` identity before measuring.

Each incoming lane has a directed successor at lane 4290 and shares its
junction ID. Its endpoint is offset from the ramp start. This new scripted
case follows the straight plan chord between the two authored GPS positions.
It clips that chord against the five landing pavement records and measures
the highest available face, including crossings between overlapping planes.

| Incoming lane | Chord length (m) | Uncovered length (m) | Maximum absolute GPS height difference (m) |
| --- | ---: | ---: | ---: |
| 3600 | 2.875509 | 0 | 4.06e-8 |
| 3601 | 1.928918 | 0 | 1.75e-8 |
| 3602 | 5.081131 | 0 | 3.59e-9 |

The bounds on height difference reflect authored numeric precision. They
do not quantify survey accuracy, chassis clearance or suspension travel.
The synthetic control detects a 0.25 m interior gap and a height extremum
where the upper face changes. Both tests passed on Node 24 with zero skips.

Run from the repository root:

```sh
git fetch --depth=1 origin 426743255bf5d92aee11a289e466a6f7de2d6c39
node --test scripts/validation/i5-sr905-directed-landing.test.mjs
```

Road Integration's separate eight-object native landing replay recorded
two successful courses in [job 152614681458](https://github.com/Avensky/Avensky/actions/runs/49564947606/job/152614681458).
This independent result covers centerlines only. Independent Validation's
next test is wheel-width coverage on the longest chord, lane 3602. The
original Coronado 4600→4602 control trace and authorized native repeat
remain pending. Effective-room, staged driving and device evidence remain open.
