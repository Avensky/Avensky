# useHeroLoadouts

Account-scoped local cache of saved hero cosmetics and a garage draft.

Each vehicle stores its own base paint, finish, metallic amount, seat request and owned skin. The independent `wrap`, `rimStyle` and `rimColor` slots carry catalog IDs or a six-digit hex color. Changing cars can reuse the same wrap without sharing any other choice.

`normalizeHeroAppearance` restores absent or unrecognized garage slots as `factory`. The save queue omits factory-valued extension fields to preserve the legacy payload shape. Each save replaces that vehicle's full appearance, so omitting a slot also clears its previous choice. Custom slots require a server that recognizes the new fields. The server validates the catalog IDs and color separately from the owned skin.

**Expected updates** · On profile adoption, local edits and save.

| State fields | Writer and lifetime | Expected update |
| --- | --- | --- |
| `ownerId`, `defaultHero`, `loadouts`, `draft` | Hero workshop adopts the current profile, updates choices on save and clears the draft when the owner changes. | On profile/view change, edit or save. Rendered vehicle appearance can arrive separately in snapshots. |

[Implementation](heroLoadouts.ts) · [All store update rates](../../store/README.md)

Panel colors and artwork are saved per vehicle. The optional `hoodColor` and `trunkColor` fields inherit body paint by default. `hoodArt` and `trunkArt` select the design and `hoodAccent` and `trunkAccent` store the stripe colors. Each defaults to `factory` and is omitted from the wire in that state. See the [workshop and model checks](../../../../docs/VEHICLE_PARTS_INVENTORY.md#panel-paint-and-shared-art).

The optional `trunkProp` is independent from the rear paint keys. The BRZ accepts `blue-bottle` as a workshop cosmetic. The client drops incompatible props and the server validates the selected chassis. Factory and missing values both mean an empty trunk.

### License plates and part colors

**Appearance → License plate** opens a rear close-up. Use up to eight letters,
digits, spaces or hyphens. The garage capitalizes letters. The four palettes
can be customized with separate background and lettering pickers. Custom colors
with empty text display AVENSKY. Reset plate restores the original model. The
game reuses one 512-pixel texture per customized full-detail car, including
cars with front and rear mounts. Reduced traffic meshes keep their authored
surfaces.

**Body paint → Parts** separates the left door, right door, front bumper, rear
bumper, roof and mirror caps on the BRZ/FR-S and Camaro. The BRZ also has a spoiler
override. Its inherited finish comes from the trunk. The 1998 Supra has measured
part bindings but no separate account hero. The shared Apply and Discard actions
operate on one car. A plate reset leaves painted panels alone. The Carbon fiber
swatch (#292e34) adds a close-up twill weave on supported paint shells and retains the selected finish. Existing graphite selections with that exact value also receive the weave.

**Lights → Brake lights** frames the rear on both press and release while the
camera follows edits. The FR-S uses its glass and diffuser lamps, and the Camaro
uses its high center lamp and two lower strips. The brake preview is temporary.

### Illustration framing

Choose a side wrap or use the artwork list on a fitted hood or rear panel.
Original preserves the existing layout. Centerpiece trims the long decorations.
Portrait, Circle and Diamond use each print’s focal point. The three choices
save independently as `wrapCrop`, `hoodCrop` and `trunkCrop`. Original and empty
slots are omitted. Side prints still require measured side geometry. Motorcycles
and unfitted buses remain excluded. The Sierra supports a vertical tailgate.

### Work vehicle artwork

Inspect 3D checks the installed ground trial mesh for a clear side panel on the bus,
van, refuse, freight and dump trucks, trailer and excavator. The Artwork selector
offers cropped prints only when the geometry check succeeds. The placement is
provisional until visually checked on the installed model. Motorcycles, reference
miniatures and unmatched surfaces receive no print. Trial vehicles have no hero
loadout, so choices are device-local, scoped by account and model. They appear
only for the local driver. Select No artwork to clear the choice.
