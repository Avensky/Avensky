# I-5 to SR-905 lane 3600 → 4290

Independent Validation compared Road Integration's disposable
`south-bay-i5-sr905-profiled-navigation-v2` at
`e470fbbe46118f5bbfc899558c74e8a1a222f736` with the installed source control
`f786ff72879b2acc134aae3755ae703cfd0e4f34`. Validation started at
`e8b2fc70d953ea32e8e53b6f4a738f4f6db4bbf6` on
`pipeline/world-road-regressions`.

The new script casts vertical rays at 101 evenly spaced stations along a
straight 2.876 m plan segment between the directed lane endpoints. It uses
the five pinned release supports, retains their source order, and queries
each support independently at both ends. Inputs include the checked base
navigation and collision blob hashes plus both recomputed overlay hashes.

| Candidate location | GPS Y (m) | I-5 pavement Y (m) | Ramp Y (m) | West receiver Y (m) |
| --- | ---: | ---: | ---: | ---: |
| End of 3600 | 4.580844 | 4.580844 | 4.826933 | 4.825061 |
| Start of 4290 | 4.852988 | 4.578507 | 4.852986 | 4.850598 |

All 101 control rays hit the west receiver first. All 101 candidate rays
hit the fitted ramp first. Lane 3600 ends on its own pavement within
0.1 mm, but at that same X/Z the fitted ramp is 246.1 mm higher.
Lane 4290 starts on the fitted ramp within 0.1 mm. Road Integration owns
review of the overlapping pavement and level assignment at the I-5 exit.

From the validation checkout with Node 24 and locked frontend dependencies:

```sh
git fetch --depth=1 origin f786ff72879b2acc134aae3755ae703cfd0e4f34 e470fbbe46118f5bbfc899558c74e8a1a222f736
node --test scripts/validation/i5-sr905-successor-support.test.mjs
```

One local Rapier JS/WASM 0.12.0 fixture passed. It reproduces the overlap on
a newly scripted path. Candidate driving acceptance stays open. The original
Coronado input replay, native wheel contacts, staging, multiplayer and device
measurements require separate evidence.
