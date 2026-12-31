# Canyon T visitor parking entrance

Independent offline replay of #547 at `757324f71170facc411009dca5c4c5c20ecb01a6`.
The subject is the exported synthetic Junction Block. The fixture checks the
target SHA and the exported bytes before building its Rapier collision world.

| Probe across the block | Outbound | Return |
| --- | --- | --- |
| Lowered entrance, Z = 494 m | Clear | Clear |
| Raised sidewalk control, Z = 504 m | Hit sidewalk | Hit sidewalk |

The 4.2 × 1.8 × 1.4 m box moves 16.36 m along X from the two-lane street
to the visitor aisle with its underside 0.10 m above pavement. Both positive
controls hit `scene-street-access-2-1-5`. Along the entrance, 329 downward
rays on each side of a 1.6 m track traversed street, lowered walk, bike
track and aisle, in that order. All 658 surface heights were within 5 mm of
Y = 4 m. Two complete invocations produced identical output.

From `pipeline/world-road-regressions`, use Node 24 and the locked frontend
dependencies in both checkouts. Set TARGET to the #547 checkout at the SHA above.

```sh
node frontend/tests/fixtures/junction-block-entrance-sweep.mjs "$TARGET"
node --test frontend/tests/905-opening-sweep.test.mjs frontend/tests/ysidro-port-wheel-step.test.mjs frontend/tests/ysidro-side-budget.test.mjs
```

Seven existing sweep and seam control tests passed. The target layout SHA-256
is `0633178d1996845aff2a92b248965db5c757e4cec2a4bd5b6af0138ed63696f9`.
Changed files are the standalone entrance sweep and this checkpoint.
Validation parent was `4669a90c49808649fec8e6d8c25042b268b1d889`.

World Core owns the next drive on this fixture, from the east approach
through the south socket (100, 4, 512) to bay N1 (112.01, 4.008, 487.9)
and back. Actual tire contact through the turn, multiplayer recovery and
physical-device behavior remain unverified.
