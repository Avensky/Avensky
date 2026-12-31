# Selected hero, speech and driving continuity

Baseline: `1191f88dd01559204cb7ecf13b040d0e3394210c`.

This follow-up addresses the selected character disappearing into a generic
driving representation, the garage/world engine change, specific walking and
running defects, and overlapping or incorrectly selected entry speech.

## Behavior

- The selected local hero has one exclusive prepared-model owner. Garage,
  driving and on-foot presentation hand that model to each other after the
  outgoing animation and shader controllers finish. The idle retention budget
  is one local model, and account/career changes retire the old identity.
- The detailed seated hero replaces the local generated driver. Other players
  retain the existing instanced driver representation. First person hides
  head-mounted surfaces and keeps the selected body and hands; leaving that
  view restores the authored visibility.
- BRZ and AE86 starter Driver defaults use the authored seat and the current
  car/hero visual alignment. Saved camera profiles keep their existing position.
- Starter coupes keep the same recorded idle source through the garage apron
  and world reveal. The world vehicle mixer takes ownership without restarting
  it. Tires, boost, remote engines and spatial/echo routing keep their own paths.
- Character speech reserves one foreground channel before loading a take.
  Equipped voice identity wins over body/style defaults. Hidden-world NPC
  speech cannot start behind a garage departure, and late decoding cannot
  revive a canceled or superseded take.
- Garage arm swing now opposes the advancing leg. The run trajectory joins
  support and flight continuously. World gait timing follows displayed actor
  movement rather than the unsmoothed server speed.

## Evidence and scope

| Area | Evidence |
| --- | --- |
| Prepared hero and seated rendering | [local-hero-driving.md](local-hero-driving.md), [renderer measurements](local-hero-driving-browser.json), real-asset captures inspected locally, and focused ownership/React/occupancy tests. |
| Engine lifecycle and source budget | [engine-audio.md](engine-audio.md). |
| Walking/running before and after | [locomotion.md](locomotion.md), [baseline measurements](locomotion-before.json), [candidate measurements](locomotion-after.json). |
| Equipped voice and hidden-world overlap | [speech.md](speech.md), including an intentionally failing historical reproduction and the passing candidate regression. |

The controlled renderer used the unchanged Vesper and Rook assets in BRZ and
AE86. Each hero was prepared once, retained the same Object3D through the tested
garage/driving/walking/re-entry lifecycle, and required zero additional source
loads or preparations at those handoffs. The fixture checks the shared
implementation; it is not an authenticated multiplayer playthrough.

The former local driver was a tiny generated proxy, not a separately downloaded
character GLB. Reusing the selected hero avoids repeated preparation and fixes
visual identity, but increases local drawing cost: in the controlled exterior
scene Vesper adds 11 draws and 39,845 triangles relative to that proxy, and Rook
adds 14 draws and 39,088 triangles. Remote-driver cost is unchanged. These are
renderer counters, not physical-device FPS or frame-time claims.

The installed starter engine is an existing Miata 1.6 recording used temporarily
for the starter coupe family. It is not an authentic BRZ sound bank. Private
audio bytes were unavailable locally, so this pass establishes playback
ownership and graph behavior, not perceptual sound quality or mobile audio
latency. The ambient harbor recording has not been checked for incidental
background speech.

The gait remains procedural. The measured phase discontinuity and arm
coordination defects are resolved; this does not approve every outfit or all
slope/step contact. The stock long skirt still needs further visual work when
running. Licensed assets and rendered character images are not published in
this source-only audit.

Final integration commands and publication evidence are recorded in
[validation.md](validation.md).
