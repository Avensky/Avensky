# Local media playback

Import the public API from `store/radio/index.ts`; internal modules use concrete sibling imports to avoid cycles.

`radioStore.ts` owns a primary Audio element with one temporary incoming deck during station transitions, a bounded 100-file queue, playback, volume, mute and power. `ui/Cockpit/RadioPanel.tsx` renders the same owner in the driving HUD and cockpit page.

`setRadioPower(false)` pauses playback, invalidates pending play promises, clears the RADIO input flag and saves power-off locally. It keeps the playlist, current position, volume and mute setting. Explicit power-on resumes the selected source; source selection while off prepares a queue without starting it. Media events cannot restore power. Play/pause and mute remain separate actions.

Hiding a panel changes visibility only and does not stop audio. Turning the radio off is the playback action. The music transport stays separate from temporary recorded speech. The mixer runs a timer only during gain changes. `startRadio` and `stopRadio` are the single shared paths for transport and power so cancellation stays consistent. Tests exercise normal playback, late events, pending promises and power cycling through the rendered switch.

See [all state owners](../README.md) and the [project guide](../../../../docs/PROJECT_GUIDE.md).

## Update frequency by store

- [useRadioStore](radioStore.README.md)

## Dashboard ratings and dials

On the detailed native RADIO screen and expanded cockpit panel, the heart and dislike controls toggle a profile vote. Radio source → Listener ratings lists all rated catalog songs and lets the listener undo a vote, even after the song leaves rotation. Local files never enter this list. The current song keeps playing after a rating. Other listeners’ votes affect only the totals.

A heart gets a bonus play when at least three eligible songs remain and some are unhearted. The shuffle avoids consecutive copies and favors another artist. Disliked songs sit out future shuffles unless the entire station is disliked. Turning the left dial skips in either direction even after three seconds. The right dial changes volume by five percentage points, stopping at the limits. Both accept circular motion, vertical drags from the center, wheel and arrow keys, with brief vibration on supported devices. The physical screen keeps its existing NAV, RADIO and CAR regions. Smaller screens still open the full cockpit controls.
