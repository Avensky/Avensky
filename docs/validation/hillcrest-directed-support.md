# Hillcrest GPS height on both fitted approaches

Independent Validation tested Road Integration revision
`11dc0663be34743fd18119f43132c88c17a48b00` against current main
`7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd` for `binational_practice`.
This checkpoint and `scripts/validation/hillcrest-directed-support.mjs`
extend validation branch parent `b1cdf2fa185cb2bf0dd14c099e88026dd80165a2`.

The check applies the navigation overlay to the main graph, follows the
actual successor indices from lanes 4878–4881, and checks the terminal
successor list against each original lane. It casts vertical rays against
the two fitted colliders in Rapier WASM. It samples at 10%, 50% and 90%
along each of 71 segments, plus the original 99% plan station in each
direction on each road. The original GPS control uses the same fitted
colliders at the same four plan stations.

All 217 fitted samples passed the 1 mm threshold. Maximum absolute height
error was 0.0095 mm (rounded). At the previous lane-4878 witness the signed
GPS-minus-support error fell from +2.761643 m to +0.00000124 m. Changing
one overlay elevation while retaining the original digest was rejected.

## Reproduce

Use Node 24 and the locked frontend dependencies in the validation checkout.
Run from its root. The temporary worktree supplies only the generators.
The probe verifies the main navigation and collider blobs and both overlay
digests before measuring.

```sh
git fetch origin 11dc0663be34743fd18119f43132c88c17a48b00 7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd f786ff72879b2acc134aae3755ae703cfd0e4f34
probe=$(mktemp -d)
git worktree add --detach "$probe/road" 11dc0663be34743fd18119f43132c88c17a48b00
(cd "$probe/road" && node frontend/scripts/hillcrest-long-transition.mjs --fit-outlet) > "$probe/geometry.json"
(cd "$probe/road" && node frontend/scripts/hillcrest-profiled-navigation.mjs) > "$probe/nav.json"
node scripts/validation/hillcrest-directed-support.mjs "$probe/geometry.json" "$probe/nav.json"
```

**Next owner.** Road Integration owns the supported paths between GPS
endpoints for 4878 → 4880 and 4881 → 4879. This probe ends at each chain
and leaves the intervening pavement, wheel contact and uninterrupted travel
open. Independent Validation can test the connector when its geometry and
navigation are pinned together. Effective-room, native Coronado replay and
device acceptance remain open.
