# Rook accessories and wardrobe transactions

Updated 2026-12-03. Rook keeps the saved character ID `jules-okafor` when using
the native Dorian body. Accessories use the existing shared wardrobe, item dye,
preview and profile-save paths used by the female character.

## Reachable wardrobe items

| Wardrobe category | Choices and saved IDs | Native attachment / behavior |
| --- | --- | --- |
| Glasses | None (`none`), Graphite round (`round`), Gold aviator (`aviator`) | Shared glasses geometry fitted to the native face and attached to the head |
| Handheld props | Empty hands (no `prop`), shop bag (`shop-bag`) | Left-hand native grip with gravity-preserving bag orientation; bag is stowed for driving and incompatible actions |
| Belts | Existing Starter belt | The Accessories → Belts tile uses the starter outfit's existing clothing dye channels |

Selecting glasses or a handheld item opens an item preview. Color changes are
part of that preview. **Equip** saves only the selected accessory and its dye;
**Discard** or Back restores the equipped accessory. A pending clothing trial
keeps its outfit and unrelated appearance choices throughout this operation.
Switching to an emote preview and back also keeps the pending item. Focus returns
to the inspected item card, and the current inspection orbit stays intact.

Glasses dyes remain under `round:glasses` and `aviator:glasses`; bag dyes remain
under `shop-bag:bag`. Legacy outfit-scoped hat dyes are copied to the equipped
outfit's hat key when that supported fallback choice is equipped. Updating one
accessory does not overwrite other saved dyes, skin, eyes, hair, identity or the
equipped outfit. Persisted IDs survive profile acknowledgement and serialization.

Both the garage actor and outfit-thumbnail worker now request the bag carry
preparation for Rook as well as the female character. The existing shared hand
spacing and paused-preview behavior remain in place.

## Action props

All 14 existing action-prop kinds remain reachable through their existing emotes.
These are temporary tools used during a gesture; they are not extra persistent
wardrobe items. Existing emote variants and saved emote IDs remain unchanged.

Emotes → All filters out incompatible two-hand actions while Shop bag is
equipped. Equip Empty hands to browse all of them together, or use Emotes →
Filters → Collections and select Explorer, Tech, Workshop or Starter. Those
collection previews stow the bag when the selected action needs both hands.

| Prop kind | Representative action ID | Attachment |
| --- | --- | --- |
| Lipstick | `redo-lipstick` | Native face landmark and hand |
| Eyeliner | `apply-eyeliner` | Native eye landmark and hand |
| Map | `141` | Both hands; folding panels retain their grip positions |
| Binoculars | `143` | Head and both hands |
| Compass | `144` | Hand |
| Collectible | `146` | Hand |
| Controller | `151` | Both hands |
| Headphones | `155` | Both hands during lift/lower; native ear-height frame while worn |
| Phone | `156` | Hand |
| Tablet | `157` | Hand |
| Keyboard | `158` | Hands |
| Cloth | `163` | Hand |
| Gauge | `164` | Hand |
| Flag | `175` | Hand and animated flag cloth |

The native head joint is below the ears. The shared legacy headphone offset put
the cups at Rook's cheeks and the band forward of his hair. Only the worn section
now uses the native eye/ear fit and head-rotation frame; the authored adjustment
angles and shared lift/lower paths are retained. Legacy actors keep their
existing placement.

## Archived outfit components

The previous imported male model has `ACC_BELT`, `ACC_BELT_DETAILS`, three
`ACC_POUCH_*` meshes, `CLOTH_HANDS_GLOVES`, `CLOTH_NECK_COLLAR` and
`CLOTH_TOP_COAT`. These belonged to its assembled outfit. They were not
independently selectable prop IDs. Neither that model nor the current native
Rook export contains an authored hat mesh. A saved `headwear: "hat"` value is
preserved, but native Rook does not offer an empty or fabricated hat card.
Existing hat support on applicable fallback actors is unchanged.

The seven complete Dorian source looks remain the separate archived candidates
described in [Dorian original looks](DORIAN_ORIGINAL_LOOKS.md). Their coats,
matching cut bodies, collars and related parts need their own wearable admission
and movement review. This accessory work does not register them as interchangeable
props or install their archive GLBs in the wardrobe catalog.

## Verification and limits

Source-safe regressions:

- `frontend/tests/rook-props-wardrobe.test.mjs`: item-only Equip and dye copying,
  serialized IDs, pending outfit/skin/eyes isolation; full CharacterPage preview,
  color, Discard, Equip, profile acknowledgement and tab/motion round trip.
- `frontend/tests/rook-native-props.test.mjs`: articulated synthetic fixture under
  a translated, rotated and scaled parent; worn headphones remain at ear height
  through head turns, both hands maintain cup contact, lift/lower stays identical
  to the legacy path, and the prop is stowed at the end.
- `frontend/tests/prepared-hero-react.test.mjs`: the selected Rook changes from
  empty hands to carrying and back through the committed shared actor lease.
  Both changes prepare the matching arm rest pose; garage/hub transfers reuse
  that actor and restore its rest pose after outgoing animation cleanup. The
  normalized carry flag is part of both the shared look and preparation variant.

Private native-model review used the existing 18,382,468-byte runtime GLB with
SHA-256 `7d861d0898b603142fcb61c706d65895e1226aaff623f2e1bf9c658b414241ed`
and its 209-bone skeleton. No commercial geometry or images are added to Git.
All 14 prop kinds produced finite animation tracks, appeared during their
actions and stowed at completion. Glasses retained their head-relative position
and orientation through the sampled poses. Bag lift/check samples under both
ordinary and transformed parents held the grip within `1e-7` metres and retained
an upright gravity frame. Driving and incompatible tools stowed the bag.

Rendered native-model checks covered round/aviator glasses, head turns,
binoculars, headphones, phone, map, controller and bag rest/check. The corrected
headphone front and side views put the cups at the ears and the band over the
crown. One shared WebGL context and one actor were used; no WebGL or page errors
were reported. These captures preceded the separate shirt and eye refinements.

The bag captures used the existing production fallback geometry. The exact
optional detailed bag payload (`11aeac3ef91ebc37d5bd6513662c273d6d4a5aef495b911ca9f535c16d70d5a0`,
2,944,952 bytes) was not available locally; checkout copies were LFS pointers.
Its detailed surface/handle clearance is not certified by these captures.
Controller grip error reached about 14.1 mm in one sampled native pose; other
sampled prop wrist errors were at most about 2.1 mm. Wrist-target measurements
do not establish complete finger or fabric clearance. Full-world and physical
device review were not performed in this focused accessory check.
