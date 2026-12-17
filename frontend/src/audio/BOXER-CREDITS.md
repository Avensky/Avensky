# BRZ, FR-S and GT86 engine audio

On authenticated staging, the BRZ, FR-S and GT86 load their recordings when the Engine shop opens or the local driver enters the world. The app checks the size and SHA-256 before playback. Rev and driving share the download. If it fails, the existing engine sounds remain available and the next Rev or vehicle entry can retry. The staging download is never saved as a local override.

To use the separately supplied **BRZ-Recordings.wav** instead, choose **Use local WAV** on staging or **Load recordings** elsewhere. The optional override stays in IndexedDB on this device or lasts for this session when storage is unavailable. **Remove recordings** restores automatic staging playback or the default sounds elsewhere. No recording is bundled with the game.

The 24 kHz mono recording contains short adapted excerpts from four Freesound recordings. The first ten segments use crank angle as their time base. Playing the file straight through does not reproduce the in-game sound.

| Original and author | License | Use |
| --- | --- | --- |
| [DynoJet Scion FR-S](https://freesound.org/people/dezoris/sounds/183654/) by dezoris | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Four stock engine bands from the 4–23 second pull |
| [FR-S BRZ GT-86 Vortech Supercharged Dyno Run](https://freesound.org/people/dezoris/sounds/191194/) by dezoris | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Idle at 0.32–2.10 seconds, three loaded bands from 23–34.4 seconds and lift at 35.15–37.75 seconds |
| [Import car revs on Chassis Dyno with Turbo.wav](https://freesound.org/people/editboy23/sounds/496171/) by editboy23 | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Single turbo spool and longer release from a Supra dyno at 24.735–26.195 seconds |
| [Turbo Spooling and Blow Off.WAV](https://freesound.org/people/EwanPenman11/sounds/659544/) by EwanPenman11 | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Twin turbo spool and flutter from a passing car at 0.292–1.405 seconds |

Edits include trimming, mono conversion, filtering, noise reduction, level adjustment, RPM estimation, resampling, phase alignment, loop crossfades, pitch changes and mixing. Retain the source credits, adaptation notice and license links with the audio. No endorsement is implied.

The game assigns the two turbo takes for their different sounds. Their original turbo counts are unconfirmed. The RPM anchors are estimates from the firing pulses. Between idle and the first recorded pull, the player blends pitch-adjusted recordings. A supercharged build crossfades from stock into the actual Vortech take as revs and throttle increase. The boost audio slider controls this blend and the separate turbo effects. Exhaust and intake stages change equalization. No commercial sample library or private prototype bank is included.

## Private staging delivery

The uploader from #677 verified both 253,100-byte objects by downloading them in full before catalog activation. The SHA-256 digest is `a7e3ee4455cc7e8e93dae72266fff30eac8eb1f3b2b63528072270922e176eb4`. The release gateway reads `staging/objects/<sha256>`. The matching library copy is `staging/objects/audio/vehicle-engines/brz--a7e3ee4455cc.wav`.

The **Private boxer audio** workflow runs a separate read-only verification on catalog changes to main. Choose **verify** to repeat the check. For a fresh upload, generate a new recipient key pair outside Git and commit only its public certificate. Keep the key, sealed ticket and original WAV private. The runtime uses the release catalog and never needs an upload ticket.
