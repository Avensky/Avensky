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
- Convert the model's imported root to the bottom-centered, +Z-forward
  staging rig convention, without changing repaired wheel or door fits.
  Derive named wheel centers and facing from the exact release candidate;
  compare with A09's tested wheelbase, track and tire diameter.
- Move the exact A09 test configuration into the admitted vehicle factory
  rather than accepting default generic truck physics. Re-run its native
  suspension, loaded/wet braking and one-side bump tests using the admitted ID.
- Add the admitted profile and licensed client asset manifest together;
  the existing garage admission gate must remain closed when either is absent.
- Exercise select, inspect, plate personalization, spawn, brake, left/right
  indicators, headlights, emergency modes, mute, park and reconnect in the
  normal staging world. Validate front/rear lamps and doors visually.
- Leave unverified scene lights and reverse lights unpowered until measured.
  No new world or alternate vehicle ID.

The private cache is not a client release manifest. Storage approval is not
redistribution permission; do not bypass this gate for a preview.
