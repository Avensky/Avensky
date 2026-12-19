# Internacional deck to Ysidro Port · 24/32 m candidate

The illustrative turn in #542 at `4c413ee64f6d279996d5a71615c3a32e65ed8f01`
fails the 11.5% descent budget on both lane edges and at the center.
Validation rebuilt the waypoint 19–47 cubic from the #520 route at
`746b99e07df095840efd5a4aa58920160a372abc`. Downward Rapier rays
located the last supported deck sample on each offset path and the port
surface at its endpoint. Each track gets its own remaining arc length.

| Offset (m) | Drop (m) | Remaining run (m) | Additional run required (m) |
| ---: | ---: | ---: | ---: |
| −1.8 | 6.320 | 49.938 | 5.015 |
| 0 | 6.290 | 50.315 | 4.385 |
| +1.8 | 6.261 | 50.597 | 3.850 |

Doubling the uniform cubic subdivisions from 4,096 to 8,192 changed each
margin by less than 0.03 m. The worst shortfall agrees within 0.033 m
with the 4.982 m from #542's independent sampling. This optimistic budget
uses full grade immediately. Easing requires additional distance.

From the validation branch with Node 24 and locked frontend dependencies,
set `CORE` to the #520 checkout at the SHA above and run:

```sh
run=$(mktemp -d)
AVENSKY_GARAGE_TRIP_ROUTE="$run/route.json" node --test "$CORE/frontend/tests/regional-garage-trip-route.test.mjs"
node --test frontend/tests/ysidro-side-budget.test.mjs
node frontend/tests/fixtures/ysidro-side-budget.mjs "$CORE" "$run/route.json"
```

The route export passed with 20 lanes. The synthetic skew-edge control
passed. The last command printed three negative margins and exited 1.
Validation parent was `307f4b8df3dcae01c6463d9dffdcfad9ba5f84ea`.
This batch adds the two validation files in the commands above and this
checkpoint. Road Integration owns the next alignment. Recheck the most
constrained edge on that candidate before chassis or driven tests.
