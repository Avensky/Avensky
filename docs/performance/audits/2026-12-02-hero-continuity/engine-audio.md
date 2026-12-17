# Garage-to-world engine continuity

## Cause

At baseline `1191f88`, `garageDepartureAudio.ts` played the installed Miata idle
and acceleration recordings, faded both on the apron, then released them when
the garage sequence ended. `VehicleAudioScene.tsx` separately started a
procedural engine based on the vehicle's sound family. They already shared an
AudioContext; they did not share a running engine source or sound material.
That change of material explains a garage/world timbre change without requiring
a network or model-loading fault.

## Change

`garageAudioClips.ts` owns the optional private clip fetch/decode cache. Keys
include the resolved asset URL and AudioContext, so boarding and gameplay reuse
one decoded buffer while a new release or context gets the correct entry.

`recordedEngineContinuity.ts` owns one continuous recorded idle source. The
garage keeps it running while waiting on the apron. After the live world paints,
`GarageWorldReveal` finishes loading, calls the audio handoff, then aborts the
garage sequence. A successful transfer pins account, career, room, player,
vehicle and respawn identity. The old garage abort no longer owns that source.

On its next eligible 20 Hz tick, the world mixer routes the existing source into
the local vehicle's spatial/echo graph and omits that voice's procedural engine.
It does not fade a newly created world mix from zero under an already audible
engine. Tires, turbo, nitrous, remote engines and tunnel routing remain on their
existing graph. There is one destination for the transferred source and four
active sources per audible car, including the external recorded engine.

Recorded idle pitch/filter/gain follow a bounded RPM/load envelope. The idle
gain at the default engine setting remains 0.68 before shared master gain and
limiting. Transposition stays between 0.8 and 2.6; this is a temporary single-RPM
stand-in, not a realistic multi-RPM sample bank. The acceleration recording
remains a garage-only one-shot and fades on the apron; it is never looped.

Only AE86, BRZ, FR-S and GT86 use the temporary starter recording. Other road
cars use their existing procedural family in the garage and world; tanks,
boats, aircraft, six-cylinder and V8 models never inherit the Miata recording.
The non-starter procedural departure module is lazy-loaded after boarding,
keeping it out of the initial menu import path. Missing optional recordings do
not block joining and keep procedural world audio available.

## Lifecycle checks

The same freshness rule is shared by handoff and world playback: connected,
finite snapshot receipt time, no future receipt, and at most 400 ms old. Handoff
also requires the expected car in the current room, engine on, the same account
and career, a visible loaded world and no overlay. Background world preparation
cannot stop a garage-owned engine or play a competing world engine.

Game mute, engine volume, master volume, hidden tabs, stale/disconnected
sessions, room changes and world cleanup release the owned sources. A late
decode only updates its still-current consumer; it cannot restart canceled or
hidden gameplay. A subsequent eligible world tick is required to start audio.

## Evidence

All commands ran serially in `frontend/` using Node 24.22.3. These are source and
audio-graph fixtures; none use or publish private audio bytes.

| Command | Result | Relevant assertions |
| --- | --- | --- |
| `node --test tests/vehicle-audio.test.mjs` | 15/15 pass, 0.46 s | One recorded source start, zero stops across transfer/old-owner abort; eight sources for a local and remote car; tires/boost/remote engines/echo still connected; 200 driving ticks without new nodes or growing automation; cancellation/mute/suspend cleanup; bounded receipt timing. |
| `node --test tests/garage-audio-continuity.test.mjs` | 8/8 pass, 0.97 s | Executes real departure, bridge, cache and world-engine modules with fake native audio and transport. Confirms apron→handoff→abort continuity, one decode, context/release cache separation, optional missing clips, late-decode cancellation, family fallback, identity/stale/loading rejection, and gain/mute/visibility cleanup. |
| `node --test tests/garage-parking-drive.test.mjs` | 4/4 pass, 1.72 s | Existing admission/drive module still loads; one deployment, cancellation and failed admission continue to release the driver. |

The existing procedural PCM audition test still passes its deterministic,
unclipped stereo and cleanup checks. That test does **not** render the installed
recorded engine and is not evidence of the new recorded mix's sound quality.
Combined TypeScript/build validation is recorded by the integrating agent.

## Provenance and remaining listening work

The existing recipe reads `Mazda Miata MX5 NBFL 1.6 Modded - 02 - ONB - Designed
- on idle gas off.wav`. It makes a steady idle loop from a five-second section
at 52 seconds, with a 0.4-second seam crossfade, and a separate 9.5-second
acceleration one-shot beginning at 41.10 seconds. The staging catalog already
records:

| Clip | Installed bytes | SHA-256 |
| --- | ---: | --- |
| `engine-idle.bin` | 51,990 | `b10b27c0817c63ee894dbec7e5cdc458ecd452ea1504d0ed74fd47c913442759` |
| `engine-pull.bin` | 101,624 | `faee5d8673616613102b1593c5ba9390b83df56393b504759ed1f08fa6f47c8a` |

These are catalog/recipe facts, not new local digest measurements. The private
files were absent in this checkout. No new recordings were acquired, no audio
assets were changed, and no private binaries or rendered samples were added.

Actual listening, level/spectrum measurement, native browser source timing,
mobile device behavior and a live authenticated garage→Harbor run remain
unverified for this change. The final starter pitch curve and interior/exterior
mix need audition with the installed recordings. The harbor ambiance has not
been listened to here, so incidental human voices in that recording are neither
confirmed nor excluded; the separate NPC/character speech diagnosis belongs in
[speech.md](speech.md).
