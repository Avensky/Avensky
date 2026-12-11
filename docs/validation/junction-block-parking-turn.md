# Canyon T entrance to bay N1

Validation independently swept the synthetic car envelope through the parking
turn exported by #547 at `a447b04c39ad7057e4bd6ed9a7a4257c0c83a2b7`.
The layout SHA-256 was
`0633178d1996845aff2a92b248965db5c757e4cec2a4bd5b6af0138ed63696f9`.
The earlier entrance sweep stops in the aisle. This fixture starts at
(103, 494) in game X/Z, follows the 4.5 m radius turn to N1 at
(112.01, 487.9), then tests the same path in reverse.

The 4.4 × 1.8 × 1.3 m box clears all 62 intervals in each direction with
its underside 0.15 m above pavement. For each interval, the Rapier query
checks the initial overlap and sweeps a box along the chord. It expands
the horizontal half-extents to enclose the corner rotation and the arc's
maximum departure from its chord. Its height stays fixed. A disposable
bar at N1 with underside Y = 5.44 m hit the envelope on entry and return.
Raising the bar to Y = 5.46 m cleared it in both directions.

With Node 24 and locked frontend dependencies in both checkouts, run from
the validation branch with TARGET pointing to the #547 revision above:

```sh
node frontend/tests/fixtures/junction-block-parking-turn.mjs "$TARGET"
node --test frontend/tests/{905-opening-sweep,ysidro-port-wheel-step,ysidro-side-budget}.test.mjs
```

Seven existing regression tests passed. Changed files are this checkpoint
and the standalone parking-turn fixture. Validation parent was
`05fef9520d3871de756c98824ceae733a779a4fd`. This verifies static
body clearance on the saved synthetic block. World Core owns the next
driven entry and reverse exit with suspension and tire contacts recorded.
