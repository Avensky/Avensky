# useRadioStore

Owns built-in stations, local audio playback and radio feedback, including temporary weapon-change text.

**Expected updates** · Browser media and equipment events.

| State fields | Writer and lifetime | Expected update |
| --- | --- | --- |
| `track`, `title`, `artist`, `station`, `trackCount`, `trackIndex`, `playing`, `message` | Station or local playlist selection and Audio callbacks. | Per track, playback or status event. |
| `powered`, `volume`, `muted` | Radio and volume controls. Power also updates the corresponding input flag. | Per control change. |
| `inRange` | Game UI listener following the occupied car or reachable parked radio. Never saved. | Only on an audibility boundary. |
| `equipmentNotice` | Temporary equipment message. | On notice, then once on a 3 s expiry timer. |

[Implementation](radioStore.ts) · [All store update rates](../README.md)


## Stations and credits

Press **Play** to start the saved station, or choose Dance, Pop, Rap, Perreo 99.7, La Desvelada 104.5, or Local files from the radio source control. Stations play full shuffled rotations and hold their place when the player tunes away. Power and pause share the same audio element. The source menu links the current artist and recording to its source and license.

The [station catalog](stations.json) records artist, license, content label, and production disclosures. It includes both independently produced and AI-assisted tracks. The [media manifest](../../../scripts/radio-media.json) pins each original recording by source URL, byte count, and SHA-256. Staging streams all 90 recordings through the same-origin private asset gateway. The release contains their sizes and hashes. Both tuning and crossfades support range requests, and local development keeps its own audio cache. To prepare these files in a local dev checkout, run `npm --prefix frontend run assets:radio`. For new recordings, preserve licensing records, update both manifests and the uploader allowlist, then verify the private copies before changing the release pins. [Verify staging radio playback](../../../../.github/workflows/staging-radio-tracks.yml) reads back approved batches on main. Only the manual `publish` option creates missing objects.


## Spanish radio shows

Perreo 99.7 plays reggaetón with Lola and Bebo. La Desvelada 104.5 plays two [original instrumentals](../../../scripts/radio-originals/README.md) with Chayo and Neto. The same media preparation step verifies both local masters and external recordings. To withdraw a track, remove the matching catalog and media entries together, keeping at least one recording per station.

The [DJ text pack](djPack.json) contains station IDs, host exchanges, scripted callers and result reactions. Each call has a follow-up. The show stores the next episode separately per station after the last line. Radio captions use ambient dialogue and subtitle preferences and yield to menus and conversation. Recorded lines and local voice playback follow the same cues as the captions.

A new confirmed mission completion interrupts the program briefly. A future race adapter can add `raceResult` to its stable completion notice using `win`, `podium`, `finish` or `dnf`. Race scoring and timed races are still planned. Callers are fictional. The current listener’s dating status can select an authored call.

## Harbor programming

The K-pop, Japan, Smooth jazz and Talk radio collections each include two [original instrumentals](../../../scripts/radio-originals/README.md). Each new station interleaves five recurring English-language shows with five installments each from [harborShows.json](harborShows.json). Keep the same episode count in each series. A station advances only after its last exchange. A separate career-wide rotation visits all 500 [sponsor lines](sponsors.json) before repeating. Each of the 50 fictional businesses has ten spots. Keep the rows equally sized.

Open Line uses shorter breaks. With ambient dialogue and character voices enabled it can read the scripts using installed local English speech synthesis. Without a suitable voice, turn on dialogue subtitles to read along. Spanish shows use local Spanish voices where available. The news and scripts take a break for conversations, menus and muted playback. No microphone input, player names or private chat go on air.

Each of the four new stations starts with public news about Sol, Inez, Ren and Dev among its first four segments. See [Contacts](../../game/social/README.md) for calendar behavior. Run the frontend tests with node --test tests/radio-dj.test.mjs tests/character-conversations.test.mjs.

## Soft Landing and live calls

Soft Landing shares the four original instrumental masters from Velvet Pier and Open Line with its own queue. Mara rotates eight short reflections and all twelve zodiac signs. Open Line can feature the active career’s partner and local residents. Perreo can receive a Spanish call from Inez. The listening browser chooses authored copy, with no external generation or new server traffic.

Two Perreo sign-ons use the selected synthetic Lola voice. The sources are djPack.json Perreo signOn rows 0 and 2, Kokoro v1.0 int8 with the model hashes in scripts/garage_voice_pack.py, 72% ef_dora and 28% af_heart, es-419 at 1.035 speed, mono 24 kHz, 64 kbps MP3. Other parts use provisional local voices where available. Enable Ambient Dialogue and Character Voices. Captions remain independent.

Speech start drives a 250 ms fade to 19% of the selected music volume for short inserts. Longer calls fade to zero and pause the transport without clearing the on-air flag. Speech completion starts the authored beat. Adjacent lines share the break, then music returns over 850 ms. A failed voice never takes the music down before it starts. The system follows speech boundaries and does not analyze song BPM or vocal stems.

## Discovery 896

On staging, open Radio source (the title in compact layouts) and select Review 896. These are audition excerpts. Each item links to its full source and license and identifies an MP3 excerpt with fades. The metadata rows in previews.json contain the stable clip ID, title, artist, source, license, category, production note, source offset and clip length in seconds. The approved release manifest supplies the size and SHA-256 for each private object. No preview audio belongs in Git.

The fixed interleaved review order wraps after one pass. Dashboard votes are saved as usual and never rearrange a review pass. The last loaded index is local to this browser and profile. Changing stations, skipping or turning off aborts pending downloads. Run node --test tests/radio-review.test.mjs tests/radio-rotation.test.mjs from frontend.

Tap the center console's RADIO readout to open the catalog, or choose Browse catalog from the driving HUD source menu. All combines unique broadcast tracks and, on staging, Discovery previews. Filter by Full tracks or Previews and search by title, artist, category or preview number. The catalog lists 24 results per page and fetches no audio until selection. Selecting a song powers on the radio, keeps mute and ratings intact, and continues on its station. Preview numbers use the original stable Discovery order.

## Water recovery

When the server reports that the occupied road vehicle has gone into water, the radio keeps playing the current song. A high-shelf filter softens music and recorded DJ audio underwater. Hardware without an active Web Audio route uses the media volume where supported. Both crossfade decks follow the same mix. Returning to land restores the listening level. Power, mute, station selection and track position remain under the player's control.

## Station browsing and overlap

Use **Full tracks** for the original collections and **Stations → All stations** for the broadcast lineup. Browsing leaves playback untouched. Full collections reference the original track objects and reuse the same rotation, player and saved station key. Changing a collection never changes the program of a broadcast station. **Tune in** starts or resumes its rotation. On staging each preview has one editorial station assignment in addition to its permanent Discovery position. Some specialty shows include related styles. Only Discovery keeps sequential order and updates its saved audition number. All 90 full songs stay available outside staging. The 14 regular stations each play six or seven full recordings.

Station playback prepares one upcoming recording in the final ten seconds. When supported it starts at zero gain about three seconds before the end and uses an equal-power curve tied to the outgoing playback clock. The title and vote target switch at handoff. Manual changes cancel the incoming deck. Both decks share volume, mute and presenter ducking. Long calls pause music. Browsers without writable volume or permission for a second stream fall back to ordinary track changes. Local files keep sequential playback. This does not match tempos.

### Daily programming

The catalog shows the selected station's current and upcoming programs using the local cabin clock. With All stations selected it follows the tuned station. The five blocks start at 02:00, 06:00, 12:00, 17:00 and 22:00. Music breaks run 50% longer overnight. Announcements wait for a break in existing shows and leave calls intact. Discovery and local files stay uninterrupted. This schedule changes presenter cues and spacing, preserving each listener's music queue.

The 90 full recordings include 13 new Japanese vocals credited to the singers and 音楽：魔王魂 under [Maou Audio's terms](https://maou.audio/rule/). Neon Seoul has seven full tracks and Ruido has six. Three new K-pop tracks are marked AI-generated in whole or part. Two FMA downloads have a .bin source extension and contain verified MP3 audio. The catalog preserves individual artist, license and source links. Lyrics review is pending. Staging also offers 896 distinct previews.

### Song dedications

During music breaks of at least 26 seconds, the radio checks the listening character's current relationships after 8.5 seconds. Friends (36+ rapport) and current partners alternate, with different lines for a partner missing the player. A heart changes the introduction. Exes, disliked songs, previews, talk and advice stations, and local files are excluded. Each character has a 15-minute session cooldown across stations, and consecutive dedications cannot use the same song.

Dedications use the existing subtitle and local speech path, with Spanish on Ruido, Perreo and La Desvelada. The subtitle identifies the resident and current song. A skip, breakup, character change, interruption or leaving radio range clears the request. Nothing is sent to another listener.
