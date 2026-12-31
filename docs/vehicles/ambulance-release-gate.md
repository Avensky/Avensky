# EMS Ambulance: Utility release gate

The existing `stage-silverado-ambulance` identity remains stable for saved
registrations and search aliases. Its player-facing name is EMS Ambulance.
It belongs to Utility / Service, not Road or Law. The directory must only
expose it on admission of a ground utility profile with an installed asset;
career ownership is independently enforced by the existing garage catalog.

The source-only lamp and badge fit tools require private, exact-hash review
reports. Do not commit donor bytes, textures, private review geometry or
render captures. Keep the last verified private candidate for rollback.

Before enabling the actual vehicle in the normal staging world:

- Verify the model license allows client delivery in the chosen game format.
- A14 prepares the bottom-centered, +Z-forward rig by wrapping the original
  hierarchy only. Private profile generation measures four named hubs, checks
  tire floor, axle and track against A09, and outputs a held profile.
- A14 connects the exact A09 tune to the staging vehicle factory behind the
  Utility profile gate. Native factory tests exercise loaded/wet braking,
  suspension and one-side bumps using the intended ID without adding the
  profile to the active catalog. Hosted checks must pass before admission.
- Add the admitted profile and licensed client asset manifest together;
  the existing garage admission gate must remain closed when either is absent.
- Exercise select, inspect, plate personalization, spawn, brake, left/right
  indicators, headlights, emergency modes, mute, park and reconnect in the
  normal staging world. Validate front/rear lamps and doors visually.
- Leave unverified scene lights and reverse lights unpowered until measured.
  No new world or alternate vehicle ID.

The private cache is not a client release manifest. Storage approval is not
redistribution permission; do not bypass this gate for a preview.

## A15 integration

The project owner confirmed open-source provenance and permission to use the
Silverado, including authorized uploads; no specific license identifier was
supplied. A14's 2,270,028-byte GLB (SHA-256
`34de171c7a52140a6f3e1b58710449340768ba9dcf43025f4520288029cb65fc`)
was uploaded and verified byte-for-byte in both private archive and staging
object storage. Anonymous access was denied. A15 proposes admission of the
measured profile with the digest-only manifest; native CI and normal-world
visual/functional checks remain required before declaring release complete.
The neutral garage profile remains until a private portrait is published.

## A17 non-disruptive staging readback

The existing authenticated fleet inspector supports
`https://staging.avensky.com/?fleet-check=stage-silverado-ambulance` after
publication of A17. It checks the exact released model digest, dimensions,
four preserved door nodes, two plate material tags, grille branding, four
wheel mounts preserving authored transforms, and eight road plus eight
emergency lamp materials using the runtime binders and deterministic phases.
This inspector claims no character or world socket and never changes ownership,
plays audio, or creates another world. It is not a rendered visual or road test.
A missing model or tag, invalid mount or lamp output fails rather than silently
skipping. Native and live driving, rendered visual quality, personalized plate
text and recorded siren listening remain separate release gates.

Private local proof: the exact 2,270,028-byte A14 candidate matched the pin and
passed the A17 check. CI runs a synthetic fixture and rejects missing door/lamp
components; the real donor check runs only when the authorized private path
`AVENSKY_PRIVATE_DRIVING_GLB` is provided. No model files are committed.


## A21 catalog portrait

The existing portrait readback now includes the selected, painted EMS model
in the exterior catalog even before inspection. It uses the same loaded
private asset and renderer, not a second request, and snapshots clean PBR
materials with unpowered road/emergency lenses and a neutral registration surface. No source assets, player
plates or portrait bytes are published; the portrait is cached only in the
current browser session. The neutral illustration remains on cold load
until the vehicle is selected or if readback fails. The actual browser
render still needs staging verification.
