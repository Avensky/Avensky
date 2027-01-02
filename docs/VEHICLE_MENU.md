# Vehicle menu flow

The garage is a station in the current world. Enter with the main or requested vehicle if it is available. One category header owns the catalog. Concepts, when available, opens its own gallery. The station keeps the character editor separate.

<!-- vehicle-flow:start -->
~~~mermaid
flowchart TD
  Garage["Garage access"] --> Tabs["All · Road · Utility · Law · Air · Water"]
  Tabs --> Results{"Matching vehicles?"}
  Results -->|No| Empty["Clear filters or change category"]
  Empty --> Tabs
  Results -->|Yes| Cards["Vehicle cards"]
  Cards -->|Favorites or page| Results
  Cards --> Refine["Refine"]
  Refine -->|Search or choose a picture| Results
  Cards -->|Focus or tap| Preview["Static vehicle portrait"]
  Preview -->|A · Customize| Studio["Available parts and builds"]
  Studio --> Visual["Visual"]
  Studio --> Performance["Performance"]
  Visual -->|Interior · BRZ| Cabin["Choose a cabin part"]
  Cabin --> Colors["Preview a color or factory finish"]
  Colors -->|Back with preview| Cabin
  Cabin -->|Apply or discard| InteriorFinish["Current car on this device"]
  Visual -->|Factory reset| Reset["Review the selected car number"]
  Reset -->|Reset whole car| Factory["Stock appearance, interior and running gear"]
  Reset -->|Cancel| Visual
  Visual -->|Body kits| Kits["Picture cards"]
  Kits -->|Variants| Builds["Choose a complete build · stay on variants"]
  Builds -->|BRZ · FR-S · GT86| Coast["Base model or Widebody"]
  Coast -->|Back| Builds
  Kits -->|Off-road equipment or another part| Options["Preview one set or part"]
  Options -->|Back with preview| Kits
  Kits -->|My cars| Collection["Select or buy a copy, spend Veyrite"]
  Visual -->|My cars · fleet| Collection
  Kits -->|Saved presets| Learned["Learn a build · preview parts or the set · apply"]
  Visual -->|Compatible pickup, Service SUV or Tactical Transport| Patrol["Border Patrol"]
  Visual -->|Tacoma or F-150 Single Cab| Street["Mexican GTR"]
  Visual -->|Chevrolet crew cab or Lightbody| Trail["Off-road equipment"]
  Visual -->|Silverado Centennial| Bed["Pickup bed"]
  Bed -->|Camper shell or open bed| PickupParts
  Bed --> InspectBed["Preview glass and tailgate"]
  Visual -->|Raptor Crew Cab| Police["Police equipment"]
  Street & Patrol & Trail & Police --> PickupParts["Preview kit or individual parts"]
  PickupParts -->|Apply or discard| Visual
  Performance --> Setup["Stock specifications and compatible upgrades"]
  Studio -->|Back| Cards
  Preview -->|View or eye| Hidden["Preview without interface"]
  Hidden -->|View, eye or Back| Preview
  Preview --> Header["Upper right · available commands"]
  Header -->|Place in bay| Display["Garage display"]
  Header -->|Drive Out| Check{"Saves and world admission valid?"}
  Check -->|No| Preview
  Check -->|Yes| World["Enter current world"]
~~~

The secondary focus cycle is **catalog → zoom → tools → world**. It wraps and skips unavailable controls.

| Controller | Selected vehicle |
| --- | --- |
| A | Customize |
| X | Set main |
| Y | Favorite |
| VIEW | Hide interface |

| Header | Possible Refine tiles |
| --- | --- |
| All | Class, Collection, Access |
| Road | Class, Make, Collection, Access |
| Utility | Class, Collection, Access |
| Law | Class, Collection, Access |
| Air | Class, Size, Collection, Access |
| Water | Class, Size, Collection, Access |

| Upper right | Effect |
| --- | --- |
| Place in bay | Places or returns the display vehicle. Remains in the garage. |
| Fit nitrous | Toggles a compatible trial loadout. |
| Stand up | Toggles the bus passenger posture. |
| Retry 3D | Retries the selected model after loading fails. |
| Reset view | Resets the inspection camera. |
| Open in Garage | Opens the garage from a review link. The garage checks ownership. |
| Drive Out | Requests admission to the active world for this vehicle. |
<!-- vehicle-flow:end -->

Focus, filtering and paging use a static portrait. Activate the selected card or Customize to request 3D. Direct vehicle review links also request their named model. Back cancels an unfinished fleet inspection. A finished hero may remain visible until the selection changes. Hiding the interface for a clear view keeps the scene visible.

## Navigation rules

| Intent | Controller | Keyboard | Touch |
| --- | --- | --- | --- |
| Change the top category or studio tab | LB / RB | Q / E | Tap the top tab |
| Cycle available groups below it | LT / RT | 1 / 3 | Tap the visible group |
| Preview | D-pad to card | Arrows to card | Tap a different card |
| Follow the focused choice | A | Enter | Tap once |
| Go back one layer | B | Escape | Back arrow |
| Set main in the catalog | X once | Hold X | Hold Set main |
| Toggle favorite | Y | Y | Tap Favorite |
| Hide or restore the interface | View | Activate the eye | Tap the eye |

Using the fleet hologram changes the camera and the active controls, not the character’s visibility. The equipped actor raises the existing handheld phone, holds it while the device owns controls, and taps once on changed vehicle or inspection selections. The existing projector briefly brightens on a selection and stays steadily lit during use. Repeated selections can coalesce, and a settled hold does not request continuous rendering. Returning to the walking room lowers the phone; walking cancels that cue immediately. An initial full-body Wardrobe entry uses the same short raise/tap/stow gesture and yields to outfit edits or explicit pose/camera choices. Reduced motion settles the hold immediately and skips transitional gestures. Held accessories are temporarily cleared while occupying the device hand, without changing the saved outfit. Keep the selected, dressed character at the last room-space walking pose while browsing, selecting vehicles, customizing or inspecting details. The character is independent of the vehicle turntable and its loading state; close-up shots may naturally frame the character out of view. Only an explicit boarding sequence switches to the vehicle-relative driver. Back restores walking at the same position.

The left stick turns the vehicle on the platform. The right stick orbits the exterior camera. Both work with the interface hidden. Fixed detail and cockpit shots keep their camera constraints. The D-pad alone moves focus between cards. A on the selected vehicle opens the studio. Hero and fleet vehicles share Visual and Performance tabs; additional hero editors stay available for compatible vehicles. Visual owns finish, body kits and equipment; Performance owns stock specifications and supported setup or power upgrades. A reference model still gets both tabs, but never gains an editable part, an entitlement or world admission merely by opening them. On an explicitly focused tool A activates that tool. The editor retains its hold to change the main vehicle.

The upper right is for commands that depend on the vehicle or its location. Use LT from the catalog to reach the last available group, then Left or Right to choose a command. Up or Down from the header returns to the catalog. A review link offers Open in Garage. Reference vehicles only expose supported previews.

Triggers move focus only. Remember usable controls, skip hidden groups and never auto-confirm. In the studio the lower cycle belongs to the active editor. Back first restores hidden controls, then leaves the innermost layer. Return focus to the opener or current tile. Show the hardware hints only for the active input.

### Garage exit and device verification

Run `node --test --test-concurrency=1 tests/garage-parking-drive.test.mjs tests/garage-device-motion.test.mjs` from `frontend/`. The garage admission fixture has a separate bounded cold-start allowance for Vite; the actual duplicate, canceled, failed and changed-driver admission assertions retain their 10-second deadline. No runtime timeout or world admission rule is changed. The Garage parts check runs the physical exit and walking suite separately.

Staging revision `88569c83ada5295efbb32faa22c0af2e174e34a2` ([publish run](https://github.com/Avensky/Avensky/actions/runs/52944505290)): a refreshed authenticated female-rig session showed the actor present in the vehicle catalog and customization, the held-device pose and return to idle on Back. The R34 and 1998 Supra both exposed Visual and Performance; the Supra loaded the full 3D model and its tire/suspension options. No purchases or saved upgrades were applied. The fleet trial has fewer compatible options than the hero workshop. Only the existing female character was available in that session; male-rig live review, continuous animation timing, and actual world departure remain unverified.

## Audit and ownership

| Previous failure | Owner and rule |
| --- | --- |
| Law showed a road coupe | VehicleBrowser reconciles against the visible page after category, filter, favorite, page or viewport changes. Keep the selection if present, otherwise preview the first match. Empty results have no vehicle actions. |
| A second category selector competed with the header | Workshop categories appear once. Refine replaces the cards. Search within the category, combine picture filters, clear one filter or reset them. Hide choices with only one possible value. Favorites narrows the same list. Swap changes the catalog side in landscape. Local model import is a development tool. |
| Five actions competed with the footer | Use the footer for direct shortcuts and the upper right for garage commands. The eye and View share one inspection mode. Keep alternate builds under Body kits. |
| Horizontal zoom covered the title | Use the shared vertical zoom, drag track and percent reset. Reserve the side nearest the catalog. |
| Browsing risked applying changes | A preview never buys, equips, changes the main vehicle, moves a physical car or leaves the garage. Keep edits in the existing save and approval flow. A favorite, saved look or build never grants ownership. |

## Vehicle families

Show one card per family after filtering the authorized vehicles, including Favorites. Keep the active build on the card when it matches. Otherwise prefer the factory model if present. Different chassis generations such as the JZA80 and GR Supra keep separate cards.

In **Road → Pickups**, the Tacoma starts with the Single Cab. TRD Pro, Baja Sprint, Baja No. 27 and Strand Rescue use their own rigs, handling and saved favorites. The Sierra starts with the 1500 AT4X and keeps the 2500 HD Double Cab available for work. Searches and Utility filters can land directly on a matching build.

Search for **Mexican GTR** or open **Road → Pickups**. The Tacoma and F-150 single cabs include their matching parts in **Customize → Mexican GTR**. The Tacoma gets **Black Cherry** and the F-150 gets **Canyon Copper**. Neither kit needs a separate purchase. Use **Full kit** as a starting point or choose individual parts. **Factory truck** previews a reset. Apply to keep your choices or discard to restore the last saved truck.

Find the same single cabs in **Law → Patrol** or search for **Border Patrol**. Open **Customize → Border Patrol** for the Tacoma’s **Pacific 14** in gloss white and teal or the F-150’s **Dune 26** in satin sand and green. **Patrol kit** adds the paint and equipment to your current setup. You can also choose the paint, side graphics, roof lightbar and brush guard independently. **Remove gear** keeps the paint. For the original finish, use **Body paint → Restore factory**. Choose **Apply** to save or **Discard** to go back. The lightbar follows the headlights when driving and stays steady with reduced motion enabled. These fictional kits grant no police abilities.

Find **Tactical Transport** under **Utility → Service** or **Law → Patrol**, or search for **SWAT** or **Sentinel 44**. One truck costs **28,000 AVB**. In **Customize → Visual → Border Patrol · Sentinel 44**, choose **Patrol kit** for satin white with green and gold lettering or **SWAT kit** for matte navy. Mix either set of graphics and lightbar colors with the optional grille guard. **Remove gear** keeps the paint and window tint. **Factory truck** resets the look. **Apply** saves it on the selected copy.

Find **Service SUV** under **Road → SUVs & crossovers** or search **Valley 32** in **Law → Patrol**. Each owned SUV has its own **Customize → Visual → Border Patrol · Valley 32** choices. **Patrol kit** applies the white, green and gold finish. **Police kit** applies navy police markings. You can also choose graphics, a lightbar and the front guard individually. **Remove gear** preserves the paint and tint. **Factory SUV** restores the original finish. Apply or discard the preview before changing copies. Both packages keep the base SUV's title, handling and ordinary garage departure.

On the **Silverado Centennial**, open **Customize → Visual → Pickup bed**. Choose **Camper shell** or **Open bed** and apply it to the selected copy. Removing the shell stows the rack, spare and rack lamps. Refitting the shell restores your equipment choices. Use **Lift glass** to reach under the camper or **Lower gate** for the full opening. The truck leaves the garage with both panels latched.

On the **Lightbody Pickup ’85**, choose **Customize → Visual → Off-road equipment**. Tap **Front guard**, **Bed bar + lights** or **Side steps** to remove or refit that part. The five roof lamps stay with the bar. **Apply** keeps the setup on this copy. **Discard** brings back your last setup. Open **Lights** to check low and high beams, brake lights, reverse and indicators.

On the **F-150 Raptor Crew Cab**, open **Customize → Visual → Police equipment**. Tap **Push bar** or **Police lightbar** to fit it. Tap again to remove it. Each part replaces only the matching Ridge 62 part and keeps your paint and side graphics. Choose **Border Patrol → Patrol kit** to restore the complete Ridge 62 package or **Factory truck** to return to stock. Apply saves the preview on the same truck. Police equipment grants no police abilities.

Paint, tint, rim finish and parts stay on this device for the selected character and numbered truck. The same copy keeps its paint and tint in Baja Sprint and No. 27. Switch back to the road truck to restore its street parts. Full-garage review fits last for the session. The twin turbos change the local engine sound. These visual and audio changes leave handling and power unchanged and do not replicate to other players.

On the staging BRZ, open **Customize → Visual → Interior**. Pick a part and try a shade, a custom color or **Factory** for that part. **Back** returns to the part card with the preview intact. **Apply** saves all pending interior colors for this copy on this device. **Clear preview** returns just the selected part to its installed color. **Discard** or leaving Interior cancels unapplied colors. The paint and kit editors can also clear their own preview while keeping edits to other parts. Use **Cockpit** to inspect the preview from the seat.

On a road hero or the 1998 Supra, open **Customize → Visual → Factory reset** and check the car number. **Reset whole car** restores the original paint, tint, fitted parts, wheels, seat layout, cabin colors and cargo, including the BRZ seat and steering wheel colors. It removes fitted tires, suspension changes, gearbox upgrades, engine tuning and nitrous where supported. It also restores the original transmission mode and tuning settings. You keep owned items, saved presets and all other copies. Backing out leaves the car unchanged. **Reset paint** changes only paint. The factory chassis preset still changes only the chassis.

For a hero car, the garage waits for the appearance save to succeed before resetting local equipment. If you change cars or close the workshop first, the same tab finishes that reset for the original character and car when you return. A reopened workshop can also receive a late confirmation. Session storage preserves confirmed resets through a reload. The 1998 Supra uses its existing local paint and tint saves. Both editors use the same equipment reset and running gear writer.

Open **Customize → Body kits**. Tap **Variants** to switch complete builds on supported cars. On the BRZ, **Variants → Base model** selects BRZ, FR-S or GT86. **Variants → Widebody** offers stock and the two Rocket Bunny fits. Back returns to Variants with the preview intact. On a truck or other fleet vehicle the complete builds appear directly under **Body kits**. Switching a build keeps the picker open and moves focus to the selected picture. Each Wrangler uses its complete chassis. The factory GR Supra uses the A91 exterior and shares its slot with the earlier A91 trial when both are installed. Solana Apex keeps its own wide body. Choose a picture to preview a part. Back returns to its card and keeps pending changes. The highlighted card shows the preview and a check marks the installed option. Use **Apply** or **Discard** before leaving Body kits. **Add to garage** is an explicit, free claim for the active character on private staging. Display only installed builds listed in `garage-builds.json` for a base the character already owns. Wait for the server to confirm the inventory change. Keep the current preview and main vehicle unchanged. Full-garage reviewers can compare builds without making claims. Each build retains its own driving eligibility.

## Cars, presets and Veyrite

In a registered character's personal garage, **Customize → Visual → My cars** (fleet), or **Visual → Body kits → My cars** (hero), lists the numbered copies of the current road vehicle. The showroom also offers installed base cars missing from the garage. Confirming a price buys the displayed number. A duplicate starts parked. Select its number to edit or drive it. Switching cars is free. BRZ #1 stays a loaner. Earn the AE86 before buying more. Full-garage review access does not spend a career's resources.

The server records registrations, the active number, hero appearances and finish unlocks per character. An order quotes both inventory and appearance revisions. A repeated confirmation cannot charge twice. Base prices follow `garage-market.json`. Another copy of an acquired road build outside that list costs 16,000 AVB. Existing family claims remain free.

Veyrite is a material earned once per milestone. First Delivery and One More Lap each yield one. A Rookie Cup title yields two. Existing proof counts. Tideglass costs one for a finish. Nightfall costs three for a new car and its fitted finish. Both unlock for owned copies of the selected hero model. Preview a finish and use **Apply** to fit it to another copy. The loaner cannot equip rare paint.

Under **Body kits → Saved presets**, use **Save preset** to learn a setup on this device for this character and chassis. Tap the portrait for a full preview or **Choose parts** to mix compatible pieces. Apply or discard the result. Existing appearance-only presets leave running gear alone. A locked suspension kit still requires its normal unlock. Under **Body kits → Off-road equipment**, apply **Rally set** or **Baja set** to fit all-terrain tires and lifted suspension together. Use **Performance → Suspension → Compounds** to change rubber independently. **Tire tuning** changes width, sidewall and pressure. On a compatible fleet vehicle, use **Customize → Performance → Tires & suspension** for the same controls. Equipment and tread artwork alone leave traction unchanged. Reapply a set to update an older road-tire preset. Installed running gear follows the character and numbered car on a fresh Free Drive departure. Trial finishes and the preset library stay on the device.

## Open world

Use the server garage list for players and preserve authorized full-garage access. Check the exact model, character, connection and destination again after saves flush. Place in bay is a display action. Only Drive Out requests entry from this panel. A regional assignment prevents falling back to a separate marina. Leave unsupported vehicles in preview. The stock road pilot list admits both the clean stock-style Base and the original Modified Miata to the normal regional home departure, with separate saved IDs. Base requires both released model pins. The Civic Marisma R also admits only its released garage source and reviewed selective driving derivative to the normal regional home departure. The clean WRX STI admits only the released garage source and its exact lossless driving transfer, with original-byte fallback on browsers without decompression support. The retired dirt donor does not enter the normal regional road pilot list. The road pilots accept tire and conventional suspension choices. They grant no work jobs, walking or vehicle transport. Private staging also offers the installed EMS Ambulance as a temporary Utility fleet trial when the server advertises the current regional capability for the registered active character. Drive Out reuses the existing home-departure admission; it never creates ownership, a job, or another world. Reuse the normal garage departure and fleet admission handlers. Keep direction, camera, tab and Back input inside the active menu.

## Changing this flow

1. Identify the parent, Back destination, input mapping, access rule and side effects. Reuse an existing route for an equivalent option. Review new routes against [Menu design](MENU_DESIGN.md).
2. Update [the menu registry](../frontend/src/game/heroes/vehicleMenuFlow.ts), the single owning component and its behavioral test together. From frontend run **node scripts/vehicle-menu-flow.mjs --write**. Review the chart and tables with the change.
3. Run **node scripts/vehicle-menu-flow.mjs** and the vehicle navigation tests. The garage checks reject duplicate route labels, missing action outcomes and a stale generated section. Review portrait, landscape, controller and desktop captures before merging. Verify the station round trip and the return from an unsupported departure.

### 1998 Supra source registration (scale candidate)

The existing `stage-supra-1998` donor measured 1.57801 × 1.01408 × 3.62148 m;
the 1.25 source-to-world ratio registers it at approximately 1.97 × 1.27 × 4.53 m
(14.85 ft long), matching the scale of the other JZA80 builds rather than claiming
factory dimensions. The same catalog row supplies physical chassis dimensions,
axles, tracks and wheel radius to native physics and the garage. Its four
`wheels[].center` entries are intentionally still raw GLB coordinates. Keep
mesh, material/shader, fitted part, wheel-well, and lamp anchors local; apply one
common scale to their rendered frame and convert physical wheel samples back to
that frame. The fitted shell collider and its body registration use the same
ratio. Stock vehicle ID, source asset, part saves, mass and speed are unchanged.

The running gear update admits the registered 1998 Supra on a fresh regional garage departure. Keep signed-in checks for the dashboard, material appearance, collision, stock and tuned suspension, and the garage return. The separate marina trial retains its nitrous test. Regional spawns keep the normal power limit.

The measured fixed undertray has 165 samples spanning 186–264 mm above
the fitted tire plane. The continuous collision floor is 195 mm; the
39-section audit keeps the original error budgets (13 mm hull mean error,
9 mm maximum floor gap, 69 mm maximum floor overlap). Actual source-local
mirror and breakaway zones are scaled with the same ratio. The archive cockpit retains the five authored unpowered printed faces in the parked garage. Local driving uses two surface-projected analog mph/rpm faces; unknown or stale values display a dash. The live faces intentionally supersede the static print only while present. Versus, Bomex and Varis
remain separate donor builds pending measured reversible-part fitting.
