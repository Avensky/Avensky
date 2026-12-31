# Emergency vehicle signals and procedural siren (A04)
Reusable candidate runtime only. No ambulance vehicle registry entry, player input or server state was added. Mount only after the specific vehicle's private asset and lamp mapping are verified, and derive snapshot mode and change epoch from the room's authoritative replicated clock; never use local render elapsed time for remote phase. receivedAtMs is the timestamp of the latest valid snapshot on that same clock, not a per-frame refresh. The caller must reject replayed/out-of-order snapshots before passing them in. Missing/invalid/stale (>1.5 s) state fails off; callers must pass null on loss/despawn. Lights-only never starts the siren. Reduced motion changes visual intensity only; audio preference/visibility gating is independent.

emergencyFrame produces alternating sides, center and silence slots, or steady reduced-motion values. The model-specific optical binder must use verified triangle subsets, keep ordinary brake/turn/headlight roles independent, and preserve mesh/material ownership. mountEmergencySiren accepts the existing unlocked shared AudioContext and master bus; the caller must position the shared listener coherently with world-space emitter positions, pass current audible preference/proximity, and dispose the mount on vehicle removal. The procedural wail/yelp loops are original synthesized warning effects; the recorded option is separately delivered. Use the shared audio owner to handle tab visibility/context suspension. No new AudioContext is created by the module, and the module does not close the given context.

Focused check: node --test frontend/tests/emergency-siren.test.mjs. This does not prove multiplayer synchronization, vehicle input binding, garage integration, or real device/staging behavior. Those remain required integration gates.

## A05/A06 recorded upgrade (private delivery verified)
The recorded bank pins two independently verified, mono 48 kHz PCM16 loops (5.341458 s wail and 4.339271 s yelp). It accepts only exact SHA-256, byte count and canonical PCM format. No recordings are committed. The existing staging gateway adapter checks release membership before downloading and caps the response by the pinned byte count; it does not upload anything. The staging release catalog now registers the two approved optimized recordings only. Prepare the shared-context bank once and pass it as the third argument to mountEmergencySiren. Each vehicle keeps its own spatial voice. Missing or invalid recordings remain on procedural fallback; an asynchronously ready recording crossfades at the authoritative elapsed phase using its actual loop duration. Off, mute, suspension and teardown behavior is unchanged. Reload the bank with a new host audio context/release rather than retrying a missing clip every frame.

Focused checks: `node --test frontend/tests/emergency-siren.test.mjs`. To additionally validate the actual private WAV bytes, set `AVENSKY_PRIVATE_SIREN_DIR` to a private directory containing wail.wav and yelp.wav; do not copy those recordings into the public checkout. Player input, fitted lamps, native multiplayer and physical-device audition remain separate gates.

The verified delivery manifest is `frontend/scripts/staging-silverado-emergency-audio.json`. Both exact immutable staging objects were uploaded with owner-only access and fully read back: 512824 and 416614 bytes, each SHA-256 matching its runtime pin. Anonymous HEAD returned HTTP 403 for both. Only the two optimized loops are registered; the original recording stays in the licensed private source library. The staging release and in-game vehicle/audio binding still require live verification.

## A10 isolated lamp fit and Utility garage preparation

On the private asset host only, run
`python3 scripts/assets/prepare-emergency-lenses.py SOURCE.glb REVIEW.json PRIVATE-OUTPUT.glb RECEIPT.json`.
The review must match the source SHA-256 exactly. The script splits only reviewed
red emergency triangles into tagged materials, preserving existing node
transforms, vertex buffers, source materials and texture bytes. Ordinary lighting
roles are checked for overlap. Never commit the reviewed triangle report or
commercial model. The optional private Three loader test accepts
`AVENSKY_PRIVATE_EMERGENCY_GLB` on the authorized asset host.

The material binder clones each tagged lens material per instance, rejects
incomplete side mappings, and never changes ordinary lamps. Garage inspection
has a silent alternating preview, with reduced-motion steady illumination and
cleanup on exit. The local showroom clock is deliberately not used by driving
vehicles. The Utility directory has a Service/Ambulance descriptor, gated by an
installed authoritative ground/utility profile and the existing garage ownership
filter. No profile, asset release membership, or server admission is added here.

A09 native handling passed its four candidate tests; that test-only profile
still needs production registration after license clearance. Before activation,
confirm player plates and ordinary road lights, wire driver input and authoritative
replicated emergency mode/epoch (including remote vehicles and teardown), connect
the shared sound owner to the recorded bank, and test the normal garage-to-world
round trip. Never publish an uncleared donor or expose the local preview as a
player-entitlement or driving implementation.

## A11 room-controlled emergency mode

The existing cockpit Lights page offers Off, Lights, Wail, Yelp only on a
server-confirmed ambulance. The existing rate-limited command channel binds
requests to the active connection and world. The server owns the mode and
change tick, rejects other vehicles and blocked drivers, resets on model
selection or invalid driver state, and publishes optional visibility-scoped
metadata without widening packed input or compact tuples.

Live vehicle lens instances and the shared vehicle audio mixer use the same
accepted snapshot epoch and receipt-age bound. Siren voices use the existing
unlocked audio graph, recorded bank, master switch, proximity and teardown.
The mixer also positions the shared listener if no engine voice is active.
This branch registers no ambulance profile, storage release or entitlement.
It needs hosted native checks and a real two-client staging drive once the
model's distribution rights are cleared.


## A19 recorded-siren readiness

The shared world audio owner now prepares both pinned recordings when a fresh,
nearby, non-defeated ambulance is present, even before its siren is activated.
This is silent preparation on the existing unlocked audio context, not a voice
or autoplay. Unregistered clips still make no request, and stale or out-of-range
vehicles cannot trigger preparation. If a driver activates a siren before the
download is ready, the existing fallback and phase-aligned crossfade remain.
A real staging drive and listening review remain separate validation gates.
