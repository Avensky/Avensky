# E01 — Reusable emergency equipment
The ambulance's normalized private GLB and its A15/A16 release gate are not
modified. This is an original modular **preview foundation**, not another
vehicle family or world. The active patrol kits and factory emergency lenses
remain in place until a reviewed migration proves parity.

## Catalog and mounting
| Stable part ID | Mount | Compatible service roles |
| --- | --- | --- |
| led-patrol-bar | roof | Law |
| led-rescue-bar | roof | EMS, Fire |
| led-recovery-bar | roof | Recovery |
| compact-siren-speaker | speaker | Law, EMS, Fire |
| medical-response-case | medical cargo | EMS, Fire |
| folding-stretcher | medical cargo | EMS, Fire |

The original visual mock-ups have bounded geometry in metres. Each measured
socket carries its bottom-centred chassis-local pose and available volume.
The surface is not guessed from a generic model's height. Roof supports use
the measured half-span of their feet. A survey is bound to one normalized
vehicle ID and exact asset SHA-256; an asset revision change invalidates it.
Selection is atomic: reject unknown parts, role mismatches, missing sockets,
insufficient clearance, overlapping volumes, duplicate occupancy and unsupported
roof feet before attaching any visual geometry. This is a fit check, not a
server-owned entitlement or validated crash/collision model.

The two preview pilots are the existing Camry XV70 and Fortuner Sigma4. Their
roof and foot positions are carried from the existing patrol fit, with the
exact normalized donor digest already in the registered fleet manifest.
They accept the law roof bar only. Speaker and cargo sockets are **not**
invented for these donors. The EMS fixture in tests is synthetic; specifically
it does not authorize a second light bar on the normalized Silverado, whose
existing tagged lenses and road lamps must be preserved. Future fire/recovery
donors require their own reviewed sockets.

## Runtime boundary
Visual components own their own geometries and materials. They mount as a
single detachable group and leave donor paint, plates, wheels and doors
untouched. Two cars can show different phases. Off/stale snapshots use the
existing emergency frame's fail-off; reduced motion keeps both sides steady.
No new scene lights, constant network polling or AudioContext. The speaker
only advertises a wail/yelp capability with the supplied authoritative frame;
the existing shared audio owner must mount the actual voice after server
admission. Amber recovery bars do not play sirens. No recorded asset bytes,
new cloud uploads, player ownership, saved vehicle schema, physics changes or
live gameplay admission are part of E01.

## Next gates
1. On authorized private donor geometry, inspect exact roof-foot contact,
   camera/door clearance and light colors in daylight and at night.
2. Survey speaker and medical-cargo volumes in the intended donors; inspect
   baggage/door access along with stretcher loaded and removed. Preserve all
   native lamp roles, player plates and any existing mounted equipment.
3. Attach parts to the existing inventory of a specific owned vehicle, not a
   separate catalog vehicle. Obtain server-approved role, learned part and
   installation entitlement; do not trust client-provided sockets or hashes.
   Add atomic equip/remove, reconnect and independent multiple-owned-copy
   tests. Retain the existing emergency state/epoch, audio owner and wire
   compatibility. Extend server role eligibility only after native tests.
4. Measure collision/weight and center of gravity for each installed item
   before changing handling. Add stretcher/door interaction and patient
   missions only after native state/channel and visual gates.
5. Merge after focused checks and use the existing normal staging world;
   validate two-client mode replication, mute, parking/reconnect, removal,
   device performance and cleanup. Never expose the synthetic preview as
   a completed staging vehicle.

Focused local command: `node --test frontend/tests/emergency-equipment.test.mjs`.
The separate CI workflow also runs the existing siren and patrol-kit tests.

## E02 — Pinned roof contact checks
The headless geometry gate decodes the exact private catalog donor vertex/index
buffers and raycasts the actual preview component footprint (9 samples per pad,
65 across the lower housing). A missing hit, pad floating more than 2 mm, pad
embed greater than 25 mm or housing clearance under 8 mm fails the gate.
It does not assess texture quality, material appearance, unsampled surfaces,
dynamic collisions, or door/camera clearance.

| Private donor | Anchor height | Pad embed range | Minimum sampled housing clearance |
| --- | --- | --- | --- |
| Camry XV70 | 1.405 m (unchanged) | 1.53–14.28 mm | 17.11 mm |
| Fortuner Sigma4 | 1.740 m (7 mm below legacy) | 0.50–12.28 mm | 25.56 mm |

Both have 18/18 pad hits and 65/65 housing hits. Only the preview's Fortuner
socket changes; active patrol kits and the ambulance stay unchanged.
Run privately with `AVENSKY_CAMRY_GLB=/private/camry.glb AVENSKY_SIGMA4_GLB=/private/fortuner.glb node --test frontend/tests/emergency-equipment-roof-fit.test.mjs`.
Without private assets the synthetic seated/floating/penetrating cases still
run in CI; donor-specific tests explicitly skip. Donor files never enter Git.
Visual/day-night and dynamic clearance, server ownership and live installation
remain release gates.
