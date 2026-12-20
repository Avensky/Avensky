# Barrio Logan street label round trip

Urban checkpoint on `world/tijuana-roundabouts`, from
`9b747f04fcf8c41f1e24abd3ef5ca451f7f466c4`. The source input is the
authored layout in main `7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd`,
map `binational_practice`, collider document blob
`003a6a19b591f1a295462153d7d2622f9e6cfb69`. PR #547 still targets
`plan/san-diego-baja-world-consolidation`. Its saved collider blob differs
from main. The immersive integration in #707 carries the main collider blob.

`frontend/scripts/check-barrio-street-roundtrip.mjs` selects the existing
unlocked neighborhood approach `bin-barrio-approach-0`. It exercises the
editor's layout serializer, parser and piece-update function entirely in
memory. The first reopen must preserve the complete source document. A
second reopen must differ only in the selected label. Restoring the label
and reopening must recover the original document, including all 2,468
objects and three spawns. The pinned navigation source assigns lanes 4866
and 4867 to that placement, with successors [4868] and [4853, 4857].

Both main and the #707 editor at
`5df87033d32bc5849672dcbb89c16148a1ec7f32` passed on Node 24.24.0.
The #547 editor at the parent above rejected the same source during the
first serialization with “Prefab asset revision does not match its
collision catalog.” Its roundabout suite passed all 25 records. Focused
ESLint passed for the new script.

From the #547 tools checkout, use separate checkouts of the pinned editor
revisions. The script reads the main map and navigation directly from Git.

```sh
git fetch origin 7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd 5df87033d32bc5849672dcbb89c16148a1ec7f32
node frontend/scripts/check-barrio-street-roundtrip.mjs "$MAIN_CHECKOUT"
node frontend/scripts/check-barrio-street-roundtrip.mjs "$INTEGRATION_707_CHECKOUT"
node frontend/scripts/check-barrio-street-roundtrip.mjs .
```

The last command reproduces the #547 catalog rejection. The #707 editor
integrator owns the next selection and focus test for this placement.
The production sector-save check still needs Road Integration's published
revision and the effective room document. Runtime driving, staged saves,
controller and phone results remain open.

### Retry a street edit after a full local layout store

From parent `10dc2246b2617e58bc24bc1856c28472690fc884`, the round-trip
script now accepts `--storage`. Its companion
`frontend/scripts/check-barrio-street-save.mjs` runs the editor's
select, update, save and initialize actions against isolated jsdom storage.
It saves the pinned main layout, fills the remaining quota with a separate
key, and edits the existing Barrio Logan approach label. The save returns
false while the prior serialized document, retained edit, selected street
and single undo entry are preserved. Freeing the filler and retrying
successfully reopens the edited document with all 2,468 objects and three
spawns. The full-document equality assertion excludes collateral edits.

Main `7cc96f12` and #707 `5df87033` both passed on Node 24.24.0.
Each serialized value grew from 3,438,238 to 3,438,247 UTF-16 code units
in the configured 5,000,000-unit store. The 25 roundabout tests and focused
ESLint passed. Reproduce from the tools checkout with the editor checkout's
frontend development dependencies installed:

~~~sh
node frontend/scripts/check-barrio-street-roundtrip.mjs "$MAIN_CHECKOUT" --storage
node frontend/scripts/check-barrio-street-roundtrip.mjs "$INTEGRATION_707_CHECKOUT" --storage
(cd frontend && node --test tests/geo-roundabouts.test.mjs)
~~~

This exercises the map-keyed local save path. The #547 catalog mismatch
remains separate. The #707 integrator owns the next controller/phone focus
check. Device storage behavior and the effective shared-room save still
require their own evidence.
