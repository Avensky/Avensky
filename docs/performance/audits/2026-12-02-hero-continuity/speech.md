# Equipped voice and entry speech

## Observed defects

The existing garage, NPC and voice-preview players each owned their own audio
source. An explicit preview could therefore overlap the equipped hero's garage
line. `useWorldDialogueAudio` also had no visible-world or garage-handoff gate:
the driving HUD mounts behind the held garage frame, and a valid pending NPC
line could start before the world was revealed. This is a concrete route for a
male NPC voice during the player's garage entry. It does not prove which exact
recording the user heard; no recording of that session was available.

Two identity gaps were addressed at the same boundary. Reconnecting with cached
appearance but no current profile could choose a suggested voice before the
equipped voice arrived. A known saved voice could also be replaced by a default
when its category differed from the current model's category.

## Changed behavior

All character speech now reserves one foreground channel before decoding starts.
An explicit audition interrupts ambient speech; a confirmed NPC line takes
precedence over ambient hero chatter. Lower-priority late downloads cannot
interrupt the active owner. Releasing an old request cannot stop its replacement.
Engine audio and the player's radio remain separate from speech ownership.

The garage waits for the current career's voice identity, uses the known saved
voice ahead of body/style suggestions, and cancels speech on boarding, loading,
account/slot changes or blocked navigation. NPC audio waits for the actual world
surface to be available and the held garage departure to finish. Already consumed
lines do not restart after a menu return or ordinary rerender. The existing
NPC voice remains its own voice during an actual world conversation; it is never
used as the hero's fallback.

## Reproduction and validation

The source-safe fixture uses the real React hooks and stores with fake audio
nodes. Its recordings are URL-tagged buffers; it does not distribute or measure
private audio. Run from `frontend`:

```sh
node --test tests/character-speech-entry.test.mjs
AVENSKY_SPEECH_BASELINE=1 node --test tests/character-speech-entry.test.mjs
```

The normal run passed all five scenarios plus their parent test (6 tests).
It covers saved voice precedence, audition interruption, delayed old voice
decoding, duplicate cue renders, NPC gating during loading/reveal, menu return,
pending account identity and boarding cancellation. At most one speech source
was active throughout those scenarios.

The opt-in baseline replay reads the five historical dialogue modules from
`1191f88` into Vite's in-memory transform. It leaves runtime files unchanged and
intentionally runs only the NPC handoff regression. That historical run failed
at the first hidden-world assertion: **one NPC source started where zero were
expected**. The candidate keeps the source count at zero until both loading and
the garage handoff end, then starts the valid line once.

These are playback-control regressions, not a listening test, speech-quality
rating or physical-device audio-latency measurement. The Sonniss ambient clip
was not locally available for checking incidental recorded background speech.
