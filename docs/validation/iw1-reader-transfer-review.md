# Independent IW1 reader ownership transfer review

This standalone validation targets World Core revision
`a31874417e801475fd973e9dc5fa34c3bad13b5c` on draft PR #626. It reads the
exact U4 `regional-contract.json` fixture and independently derives solid
source indices from the west and east sector memberships. It also binds the
native fixture source by SHA-256. It imports no World Core residency helper.

The original west reader owns solid indices `[0, 1, 6, 7]`; the returned east
reader owns `[3, 4, 6]`. Only source 6, `u4-bridge-deck`, is shared. The locked
`u4-protected-plot` is source 7 and remains west-only. This reproduces the
classification that corrected failed native job 153838332363.

The independently derived bounded transitions are:

| Transition | Added/removed solid sources | Resident union |
| --- | --- | --- |
| Both readers | initial union | `[0, 1, 3, 4, 6, 7]` |
| East reader expires | remove `[3, 4]` | `[0, 1, 6, 7]` |
| East reader returns | add `[3, 4]` | `[0, 1, 3, 4, 6, 7]` |
| West reader leaves | remove `[0, 1, 7]` | `[3, 4, 6]` |

The bridge reference count is expected to fall from two readers to one without
changing its source identity. World Core's exact-head native job 153842094364
passed the ownership-transfer fixture. This validator checks source membership,
stable indices and the corresponding assertions; it does not independently
execute Rapier or establish installed-world activation. Receipt SHA-256:
`617cc7edc36d56f7ab93f0cb28220b7f0f0f2d1697643505e86c19ad0035cb17`.

```sh
git fetch origin a31874417e801475fd973e9dc5fa34c3bad13b5c
node --check scripts/validation/iw1-reader-transfer-review.mjs
node scripts/validation/iw1-reader-transfer-review.mjs --require-match
node --test scripts/validation/iw1-reader-transfer-review.test.mjs
```

Independent Validation next repeats the native receipt if an authorized Rust
runner is assigned. Installed collision eviction, effective-room activation,
staging multiplayer, client frame cost and physical-device acceptance remain
open. The original-input Coronado 4600 → 4602 repeat remains separately blocked
on its supplied trace and authorized native runner; this batch did not rerun it.
