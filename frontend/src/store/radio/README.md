# Radio playback

Open **Cockpit → Radio → Full tracks** to play songs from the 11 original collections. Choose a collection and Play collection, or select a song to start there. Next and the track dial stay in the same collection. **Stations** keeps the 14 programmed broadcasts, including their crossovers and presenters. **Previews** browses excerpts in staging. Selecting a tab, filter or page leaves playback unchanged.

All three views share one player, volume level, ratings history and track IDs. The preview catalog loads once on demand for mixed broadcasts, preview browsing or expanded ratings that contain excerpts. Full collections work independently of that download.

Import the public API from `store/radio/index.ts`; internal modules use concrete sibling imports to avoid cycles.

`radioStore.ts` owns a primary Audio element with one temporary incoming deck during station transitions, a bounded 100-file queue, playback, volume, mute and power. `ui/Cockpit/RadioPanel.tsx` renders the same owner in the driving HUD and cockpit page.

`setRadioPower(false)` pauses playback, invalidates pending play promises, clears the RADIO input flag and saves power-off locally. It keeps the playlist, current position, volume and mute setting. Explicit power-on resumes the selected source; source selection while off prepares a queue without starting it. Media events cannot restore power. Play/pause and mute remain separate actions.

The player can hear the radio inside a road car or on foot within reach of either door of their own car. The same rotated door anchors used for vehicle entry check 1.65 m horizontal distance and 1.25 m vertical separation. Aiming at another car, orbiting the camera or hiding the HUD has no effect. The garage permits playback during manual driving and after boarding for departure. Passive previews, walking away, world changes, disconnects and recovery silence the radio. No standalone radios are authored yet.

`GameUI` installs the listener once. On range loss, `setRadioInRange(false)` pauses both decks, clears the RADIO input flag, aborts unfinished preview loads and interrupts presenter audio and captions. The current track and listening position stay available. Returning resumes a previously requested track, subject to browser playback permission. Manual pause, switching off and logging out cancel the current playback request.
Boarding with power enabled starts the last station again. Switching power off persists across entries. Mute and volume stay independent. The scene ambience and engine mixers have separate lifetimes.

The 14 station playlists divide 90 full recordings into groups of six or seven.
Staging adds exactly 64 excerpts per station. Automatic rotation prefers full
recordings for the two matching excerpts. Discovery keeps all 896 excerpts
in their original order with the same IDs and attribution. The radio reserves
natural song endings for regular presenter segments. New relationship gossip,
news and dispatch notices can interrupt. The title and artist appear for
5.5 seconds after playback starts.

Run `node --test --test-concurrency=1 tests/radio-*.test.mjs tests/hub-targeting.test.mjs` in `frontend` to exercise the listener, media events, presenters and rotated door checks.

See [all state owners](../README.md).

## Update frequency by store

- [useRadioStore](radioStore.README.md)

## Dashboard ratings and dials

On the detailed native RADIO screen and expanded cockpit panel, the heart and dislike controls toggle a profile vote. Radio source → Listener ratings lists all rated catalog songs and lets the listener undo a vote, even after the song leaves rotation. Local files never enter this list. The current song keeps playing after a rating. Other listeners’ votes affect only the totals.

A heart gets a bonus play when at least three eligible songs remain and some are unhearted. The shuffle avoids consecutive copies and favors another artist. Disliked songs sit out future shuffles unless the entire station is disliked. Turning the left dial skips in either direction even after three seconds. The right dial changes volume by five percentage points, stopping at the limits. Both accept circular motion, vertical drags from the center, wheel and arrow keys, with brief vibration on supported devices. The physical screen keeps its existing NAV, RADIO and CAR regions. Smaller screens still open the full cockpit controls.
