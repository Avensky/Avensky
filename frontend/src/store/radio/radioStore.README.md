# useRadioStore

Owns built-in stations, local audio playback and radio feedback, including temporary weapon-change text.

**Expected updates** · Browser media and equipment events.

| State fields | Writer and lifetime | Expected update |
| --- | --- | --- |
| `track`, `title`, `artist`, `station`, `trackCount`, `trackIndex`, `playing`, `message` | Station or local playlist selection and Audio callbacks. | Per track, playback or status event. |
| `powered`, `volume`, `muted` | Radio and volume controls. Power also updates the corresponding input flag. | Per control change. |
| `equipmentNotice` | Temporary equipment message. | On notice, then once on a 3 s expiry timer. |

[Implementation](radioStore.ts) · [All store update rates](../README.md)


## Stations and credits

Press **Play** to start the saved station, or choose Dance, Pop, Rap, Perreo 99.7, La Desvelada 104.5, or Local files from the radio source control. Stations play full shuffled rotations and hold their place when the player tunes away. Power and pause share the same audio element. The source menu links the current artist and recording to its source and license.

The [station catalog](stations.json) records artist, license, content label, and production disclosures. It includes both independently produced and AI-assisted tracks. The [media manifest](../../../scripts/radio-media.json) pins each original recording by source URL, byte count, and SHA-256. Builds verify the recordings and serve them as same-origin files. Players download audio only on demand. To prepare these files in a local dev checkout, run `npm --prefix frontend run assets:radio`. For a new track, record the source license and the original bytes, then update both manifests in the same change.


## Spanish radio shows

Perreo 99.7 plays reggaetón with Lola and Bebo. La Desvelada 104.5 plays two [original instrumentals](../../../scripts/radio-originals/README.md) with Chayo and Neto. The same media preparation step verifies both local masters and external recordings. To withdraw a track, remove the matching catalog and media entries together, keeping at least one recording per station.

The [DJ text pack](djPack.json) contains station IDs, host exchanges, scripted callers and result reactions. Each call has a follow-up. The show stores the next episode separately per station after the last line. Radio captions use ambient dialogue and subtitle preferences and yield to menus and conversation. Hosts and callers appear as text while music plays.

A new confirmed mission completion interrupts the program briefly. A future race adapter can add `raceResult` to its stable completion notice using `win`, `podium`, `finish` or `dnf`. Race scoring and timed races are still planned. Callers are fictional and use no player messages or relationship data.

## Harbor programming

The K-pop, Japan, Smooth jazz and Talk radio choices each play two [instrumentals](../../../scripts/radio-originals/README.md). Each new station interleaves five recurring English-language shows with five installments each from [harborShows.json](harborShows.json). Keep the same episode count in each series. A station advances only after its last exchange. A separate career-wide rotation visits all 500 [sponsor lines](sponsors.json) before repeating. Each of the 50 fictional businesses has ten spots. Keep the rows equally sized.

Open Line uses shorter breaks. With ambient dialogue and character voices enabled it can read the scripts using installed local English speech synthesis. Without a suitable voice, turn on dialogue subtitles to read along. The other stations use captions. The news and scripts take a break for conversations, menus and muted playback. No microphone input, player messages or relationship details go on air.

Each of the four new stations starts with public news about Sol, Inez, Ren and Dev among its first four segments. See [Contacts](../../game/social/README.md) for calendar behavior. Run the frontend tests with node --test tests/radio-dj.test.mjs tests/character-conversations.test.mjs.
