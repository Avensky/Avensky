# IW1 native collision release identity

Independent Validation checkpoint for World Core draft #626 at exact target
`74bc6a666d237c1f12f793c1c63298189252d680`. This is a source-only,
offline regression. It does not activate regional streaming or modify the
installed world.

The regression pins the World Core implementation, client readiness sources,
and `binational_practice` collision source by SHA-256. It independently
reconstructs the collision release digest contract on an integer-valued
synthetic fixture so JavaScript and Rust JSON number formatting cannot create a
false comparison. The fixture proves that geometry, collider-construction
inputs, durable IDs and original authored slots affect the digest, while
non-solid visuals, vehicle entries and editor-only labels do not enter the
static native collision identity.

The exact road control remains:

| Stable road/collider ID | Original source index |
| --- | ---: |
| `bi-i5-0-1` | 192 |
| `bi-i5-1-0` | 193 |
| `bi-sr905-west-0` | 208 |
| `bi-sr905-0` | 209 |
| `bi-i5-905-ramp-0` | 214 |

The pinned collision blob is
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`.
It contains 2,468 authored objects and 2,037 solid, non-vehicle collision
entries. The test also checks that the server rejects a mismatched release
identity before resolving reader object IDs and that `regional_state`,
`regional_ready`, client scope comparison and the stream-session key carry the
same 64-hex digest.

Reproduce from the validation checkout with Node 24:

```sh
git fetch origin 74bc6a666d237c1f12f793c1c63298189252d680
node --test scripts/validation/iw1-collision-release-identity.test.mjs
```

This evidence validates source identity and protocol binding only. It is not a
native Rapier replay, staged multiplayer, memory/tick measurement, browser
result or physical-device result. World Core still owns native lifecycle and
activation. Independent Validation still has two separate open gates: the
original-input Coronado 4600→4602 stock-BRZ repeat needs the supplied trace
and an authorized native runner; the current Cays return turn on #638 has 29
offline wheel-width samples over sand and remains with Road Integration for a
geometry correction before native driving acceptance.
