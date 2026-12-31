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
