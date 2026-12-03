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

Press **Play** to start the saved station, or choose Dance, Pop, Rap, or Local files from the radio source control. Stations play full shuffled rotations and hold their place when the player tunes away. Power and pause share the same audio element. The source menu links the current artist and recording to its source and license.

The [station catalog](stations.json) records artist, license, content label, and production disclosures. It includes both independently produced and AI-assisted tracks. The [media manifest](../../../scripts/radio-media.json) pins each original recording by source URL, byte count, and SHA-256. Builds verify the recordings and serve them as same-origin files. Players download audio only on demand. To prepare these files in a local dev checkout, run `npm --prefix frontend run assets:radio`. For a new track, record the source license and the original bytes, then update both manifests in the same change.
