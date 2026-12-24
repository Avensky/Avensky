# Hillcrest fitted outlet and directed GPS height

Independent Validation added this checkpoint and
`scripts/validation/hillcrest-fitted-outlet.mjs` on
`pipeline/world-road-regressions` from `9b51dcd7d2800cd57b52bcae502cad485e081753`.
The script reads the pinned main collision and navigation blobs at
`7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd` and checks the directed chain
4878 → 4880 → 4882. It constructs two disposable three-body Rapier WASM
worlds, replacing approaches 0 and 1 only in the second world.

The outlet probe repeats the 30 m downward ray at X −170.7, Z −406.8.
Preserve the ray origin: the receiving hull is close to its edge here and
a 40 m ray missed it in this fixture. The separate GPS check samples lane
4878 at 99% of its length, comparing the interpolated GPS elevation with a
vertical hit on its named collider in each world. These are point samples.

Run from the validation checkout with Node 24 and the locked frontend
dependencies. Keep the generated overlay outside the repository.

```bash
git fetch origin 6e59ccece9979e8222ec3423befb1011d0ce40fd f786ff72879b2acc134aae3755ae703cfd0e4f34 7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd
probe=$(mktemp -d)
git worktree add --detach "$probe/road" 6e59ccece9979e8222ec3423befb1011d0ce40fd
(cd "$probe/road" && node frontend/scripts/hillcrest-long-transition.mjs --fit-outlet) > "$probe/fitted.json"
node scripts/validation/hillcrest-fitted-outlet.mjs "$probe/fitted.json"
node scripts/validation/hillcrest-fitted-outlet.mjs "$probe/fitted.json" --require-control-envelope
```

The offline point check passed the 20 mm outlet criterion. The separate
GPS acceptance command exited 1. Road Integration owns the next
geometry/navigation pairing. Independent Validation can repeat these two
rays when its revision changes. Original-trace Coronado replay and staged
driving remain separate gates.
