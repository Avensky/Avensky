# Avensky’s approved garage menus

Use sign-in, character selection, and character creation as the references for new garage menus. Carry their input behavior and visual language into the final game. Profile uses the same header and navigation rules. Selecting a character opens the Garage. Its four stations are the main menu.

For in-world quest details, work apps, texts, voicemail and maps, follow [Quest presentation](QUEST_PRESENTATION.md). Reuse the existing dialogue/mission/navigation areas, keep **Mission Log**, preserve compact presentation, and provide a readable expanded phone surface occupying approximately 50–80% of the visible viewport. Keep the top-left team and bottom-center instrument areas reserved. The canonical guide defines geometry, one-layer input ownership, map returns and Uri's text/voicemail-first contact rule; the in-world Phone now provides an app home screen and the existing Mission Log reader.

Mobile Pause access is an upper-right corner cog with an accessible **Pause menu** label and a safe-area-aware 44 × 44 CSS pixel target. Reserve its space beside the navigation/app area; it must not overlap maps or contextual interactions. Do not restore centered Pause text. Follow [the HUD region contract](QUEST_PRESENTATION.md#hud-regions-and-pause-access) in walking, driving and hidden-HUD layouts.

The world HUD has no persistent Actions toolbar, Actions launcher or attached brake-hint strip. Keep Camera/Pause in the upper-right header, direct Comms beside the physical controls and a compact direct Get out control for supported vehicles. On foot, retain Run, Jump and the nearby interaction action. These controls remain usable with optional instrument groups hidden. The existing keyboard/controller Actions shortcut can still open its overlay; removing its persistent launcher must not remove touch interaction, Mission Log or Map access. See [driving controls](DRIVING_CONTROLS.md).

## Each input has a job

| Intent | Controller | Keyboard | Behavior |
| --- | --- | --- | --- |
| Cycle the primary header | LB / RB | Q / E | Move through reachable header tabs in visual order and wrap at the ends. Content tabs open their preview. Back and account actions take focus and wait for confirmation. |
| Cycle a secondary row | LT / RT | 1 / 3 | In Wardrobe, move focus through the visible toolbars and inspector. In character creation, switch the visible channels, such as Base, Roots, Highlights, and Tips. |
| Browse choices and settings | D-pad | Arrow keys / WASD | Follow the visible rows and columns, including after a phone rotates. The left stick also browses creator choices and Profile settings. Up/Down stays in the Profile settings list. |
| Confirm | A | Enter | Activate the focused control once. A tap activates its target directly. Preview an unselected roster character first, then confirm the selected tile to enter. |
| Back or finish editing | B | Esc | Give the open editor or expanded row the first chance to handle Back. Leaving the creator’s name input keeps the text. Use explicit Log out for ending a session. |

Show useful focus on entry. Sign-in starts on Email with the mobile keyboard put away. The roster starts on the active character, or Create character for an empty roster. Accent the actual control so the selection remains visible after switching from touch to a controller. Hover can give the same reversible preview as focus. Reserve navigation away, saving, submitting, and logging out for activation.

Let real text inputs handle typing, autofill, and password managers. While editing, letters such as Q and E belong to the field. Provide a way to tuck the keyboard away, then restore focus to the row. Every action should be reachable with the game bindings alone.

## Layout by screen

| Screen | Keep |
| --- | --- |
| Sign-in | Signed-in players go to character selection. The signed-out screen keeps the Avensky header at the upper left. Center the standalone emblem in the left half in landscape and the upper half in portrait. Email, password with centered eye control, Sign in, and Forgot password form a compact stack of translucent bars centered vertically on the right in landscape and in the lower half in portrait. Put status and errors in their own space so the form stays put. Show account actions after authentication. |
| Character selection | Branded header on the left, joined Log out and Profile tabs on the right. Give the outer Profile tab the prominent face and Log out the smaller one. Use portrait tiles and short details beside each portrait. Put Manage on the selected character. Keep the selected actor visible while managing it and as the Garage opens. |
| Garage | Keep the selected character in the room. Frame Enter World at the middle of the three overhead doors opposite the 0999 sign, Wardrobe at the mirror and lockers, Vehicle at the service bay, and World Editor at the map table. Focusing a station moves the camera. On touch, the first tap on a different station previews it. A second tap or Continue opens it. In portrait, use a two-by-two tile grid with the character visible above. Keep the Avensky Back tab at the upper left for returning to the roster, Character, Profile, Career, Social and Settings in the joined upper-right header, and Continue at the bottom right. |
| Character creation | The angled Avensky Back control participates in the primary tab cycle. Show visual tiles and swatches, with one caption below Hairstyle, Eyes, and Eyeliner. Keep Continue/Create in a compact bottom-right action with a glyph and open space behind it. Choose the name on Personality. Appearance tabs use quiet emotes. Previewing a personality blends into its gestures and changes the wardrobe while preserving the player’s chosen face, hair, and colors. |
| Profile | Keep the selected character gesturing in the same garage as the roster. Show touch feedback as soon as the player presses the tab, and show loading in the panel while Profile data is pending. Use the branded header for Back. Back closes the open settings row first and then returns to the screen that opened Profile. |

When staging reports this account is active in another tab, focus **Reconnect** first. A deliberate press moves play here and pauses the other tab. Only the same authenticated session may move. Opening a tab, regaining focus or reconnecting after network loss must never take over. **Use another account** opens the existing public sign-in form without sending a logout. Explain that signing in changes the account for the browser profile. For simultaneous play, open the second account in a private window or a separate profile. Keep both actions reachable by touch, keyboard and controller.

Use the shared angled-header scale and theme tokens. Mirror the right-hand cuts, join adjacent tabs edge to edge, and highlight the tab face or accent edge. Keep icons inside the tab free of extra focus boxes. Use the main menu’s 65% row surface, one continuous border around chamfered edges, short labels, and a clear accent for selection. In a joined stack, cut the upper corners on the first bar and the lower corners on the last. Keep text and glyphs fully legible over the scene.

Keep touch targets at least 44 CSS pixels where the player taps. Use the shared game button for new touch controls, with an accessible name, role, and selected or expanded state. Decorative images and labels stay inert. A single touch release should produce a single action. In landscape, protect controls from curved edges. In portrait, clear the status bar once and extend the garage behind the bottom safe area. Keep mobile text entry from displacing the game canvas.

Delete character belongs to the roster. Open it from Manage, keep the actor in the garage, and identify the character by its saved name. Start the confirmation on Cancel. The player must enter the name exactly, including capitalization, and then activate Delete character separately. Finishing text entry only puts the keyboard away. Use the server’s updated roster to pick the next character or focus Create character when the last slot is deleted.

## Shared header and character names

Use `GarageBrandTab` and `GarageEntryHeader` for the garage menus and the shared angled tab system for scene menus. The A-shaped logo is the first letter of **Avensky**. Place **VENSKY** beside it with letter spacing appropriate to a single word. Preserve the full brand name for assistive technology. The public sign-in header and React menus use the same mark, word spacing and geometry.

Each edge has two sizes. The brand or Back tab on the far left and the outer action on the far right use the taller face. Their neighbors toward the middle use the shorter face, currently five-sixths of the outer height. Switching screens or selecting an inner tab must preserve both heights, the common top line and the outer padding. A screen supplies its actions. Change face heights, slants, wordmark spacing and device insets in the [shared header stylesheet](../frontend/public/images/angled-header.css).

Give each branded Back variant one shared width at a given viewport, inset and text scale. The full face contains the back chevron and Avensky wordmark. The compact face contains the chevron and A mark and keeps its accessible Back label. Pin that face to the leading edge. Its section tabs stay on the same top line and scroll horizontally in their own track. Bring the focused tab into view for Q/E and LB/RB. When the right group needs its own line, place it above the entire left group. When the right group is absent, the left group occupies the top line.

Center icons and letters within the painted face. Give touch controls at least 44 CSS pixels of usable height, including when a short face leaves some of the hit target below it. Apply each safe-area inset once. Keep both corner faces flush to the screen and use the shared inline padding to clear the notch. In portrait, clear the status bar at the header level. Compare the same corner on the roster, in Profile and in the creator at the same viewport and text scale.

Draw one continuous top edge across the joined right tabs and a single diagonal divider at each join, using the same theme accent as the left tab. The outer tab stays prominent. Focus and selection use the lower accent edge. Check the top line and dividers in two contrasting themes and compare the brand position with and without Back, including at a 35 px landscape header height.

Display character names with an initial capital for each part, as in **Vesper Vega** or **O’Neil**. Preserve intentionally mixed spelling such as **McKay**. Use the shared formatter when rendering a character name. Keep the original text for editing, saving and the exact-name deletion prompt. Profile’s **Display name** is the account name and keeps its owner’s spelling. [Character name formatter](../frontend/src/game/characters/characterName.ts)

## Mobile-first picture cards

**Show, don’t tell.** This is a required pattern for layered menus at every screen size. A phone in portrait keeps the live subject above the choices. In landscape the subject stays on the left. The inspector scrolls independently. Desktop keeps the same layers.

Every body kit, trim, vehicle variant and interchangeable part uses the roster’s profile-picture card. Start with a cached portrait. For individual parts, crop to the affected area or draw the actual difference on a consistent silhouette. For example, the Rally thumbnail shows four lamps and the Baja thumbnail shows the guard. One live model shows the result. Use a short caption, one useful badge if needed, an accessible name, a theme-colored selection and an installed check. All tap targets must measure at least 44 × 44 CSS pixels. Preserve readable labels at larger text sizes.

A category opens a single grid and replaces the previous choices. Back, Escape and controller B restore the originating card and keep pending edits within Body kits. A tap previews compatible equipment. Apply and Discard finish the edit. Keep claims, paid purchases and Drive Out separate. Put errors and availability feedback where a player needs them. Keep dropdowns, text-only choices, instructions and settings forms out of the grid. Additional background or a second 3D model per tile makes the garage harder to see and costs memory.

Use `KitGrid` and `KitCard` in the workshop. Native transaction buttons reuse `KitFace`. Update the shared navigation registry and exercise both phone orientations, controller focus and Back when adding a route.

## From character creation to garage customization

The creator took the fitting room’s visual choices and gave each decision its own tab. Both starter bodies go from Gender → Looks → Skin tone → Hairstyle → Hair color → Eyebrow color → Eyes → Makeup → Voice → Personality. The last step includes the player’s name. Personality changes starter clothing and gestures while retaining earlier appearance choices. After creation, Character → Style describes the character’s saved gender, personality, starter style and associated gestures. Wardrobe opens on Apparel and keeps Body and Accessories beside it in the left header. Keep outfit try-on and equip operations tied to the active character’s identity. Describe additional career or mission bonuses here when the game actually grants them.

Gender uses two equally sized portrait cards that together fill the creator inspector’s width on desktop. Looks offers three rendered choices for each starter body: the original face, a softer contour and a more defined contour, shown as Look 1–3. These are supported face changes on the existing rigs and retain the character’s saved identity, expression controls and selected colors.

In Character Creation, **Hair** opens **Hairstyle** and **Hair color**. **Eyes** opens **Eye shape**, **Iris type**, **Iris color**, **Eyebrows**, **Eyebrow color** and **Eye effects**. Back returns to the same group and restores focus to the field just edited. Keep the current outfit, hair and face visible throughout these edits. Frame Eyes from outside the head on the character’s forward side, including after an orbit from behind.

### Wardrobe inspectors

Keep Apparel, Body, Accessories, Emotes, Poses and Settings frameless over the garage. Use one compact `AppearanceHeading` above the content with an italic accent title and a 44 px Back target on the left. Use the same one-level navigation and focus restoration as controller Back. Keep the tile grid within 3 px of the heading. Give the collection its own scroll area and reserve space for Equip and Discard. Use three category columns on phones where labels fit. Verify portrait and landscape with the last label fully reachable, safe areas clear and no preview on a scroll gesture.

Male Body category photos are independent of the detailed pigment and eye previews. Use the approved static Rook artwork in a two-by-two grid for Outfits, Middle, Outer and Overwear. Keep labels and frames in the UI. When there is no separate shirt, show the three remaining layers in one row where space permits. For subcategories use the original open shirt, jeans and shoes, and leather jacket. Preserve accurate item and saved outfit previews. Both editors use the same Warm Chestnut porcelain bust for a shared haircut. Keep the current rig’s own fit on the live character.

The creator’s Hairstyle gallery uses a taller, scrollable three-column grid; the live character supplies the preview, so there is no duplicate selected-style portrait beside the choices. Wardrobe keeps its item details and explicit Equip/Discard actions. Back closes the current detail and restores focus before leaving its section.

Creation and Wardrobe Body use the same appearance cards, visible shade labels and option catalog for skin, brows, eyes and makeup. Skin retains the lighter options and uses neutralized medium and dark pigments on both starter rigs to reduce the extra red cast from their authored skin maps. Eyes has separate **Eye type** and **Eye color** controls: choose the original eyes or an authored texture, then color that choice while preserving its iris detail. **Original color** restores the selected type’s authored color. Changing either channel preserves the other; older texture selections still resolve without rewriting the save just by opening the editor. Keep unavailable texture choices visible with an explanation. A body switch retains the active makeup choice in the picker even if it is normally hidden on the other body; visiting a field never rewrites the saved draft.

Voice is a primary creator tab and remains available from the Personality build tiles. Both entry points edit the same voice and pace values, audition through the same controls, and save through the existing character creation payload. Keep Continue reachable from the Voice controls with directional navigation as well as touch. These implemented controls and appearance adjustments do not constitute physical-device acceptance or final visual sign-off; verify both phone orientations and the existing station round trips before making that claim.

Apply the same pattern when adding a garage option.

1. **Start in the room.** Open Wardrobe from the mirror and lockers and Vehicle from the service bay. Frame the selected character or vehicle in the existing garage. Keep the last valid preview visible while a newly selected asset loads. Use cached images for choice tiles.
2. **Give the decision a place.** Put the major task in the primary header. Use a secondary row for related choices, such as garment categories or paint and lights. Reveal detail for the active choice. Use a collapsible row for occasional controls such as fit details and material adjustments. Keep tab navigation separate from moving through the option grid.
3. **Show what changes.** Crop hair tiles to include the crown and ends, eye tiles to the eyes, and garment or vehicle tiles to the relevant silhouette. Put the active name below the choices when the image conveys the difference. Use the current theme for focus, a checkmark for the applied item, and accessible names and states for both. Let the live subject show the result of an edit.
4. **Fit the phone.** In landscape, reserve the stage on the left and put choices in a scrollable inspector on the right. In portrait, place choices below the subject. Scroll the options within their own region. Keep the current feature and the action reachable at once, even with enlarged menu text. Use shared chamfered surfaces, header insets, hit targets, and a compact action glyph in the footer. Leave the surrounding garage visible.
5. **Keep ownership explicit.** A garment try-on or vehicle preview can change the scene immediately. Equip commits the outfit. Set main confirms the vehicle separately from its appearance edits. Keep existing profile and device save destinations, delayed-save feedback, and retry behavior. Back should return focus to the item or station the player came from. If a tile opens another panel under the player’s finger, the original tile owns the entire tap. The newly revealed control takes a fresh press.

Light the Wardrobe actor with the same garage fixtures, indirect light and exposure as the character in the Garage. Compare the same face, hair and fabric on both sides of the handoff. Check a dark dye and a pale dye under a high collar while the head turns. The strands should retain their color and show movement in the loose lengths.

On desktop, center the rotation and playback row below the angle and zoom rails in the live character stage. Each inner Apparel heading has a Back arrow that follows the same one-layer return as controller Back. Selecting a handheld prop or a hairstyle opens an item preview. Equip item saves that choice independently of pending garments. Discard preview or Back restores the previous look. Wardrobe → Body and Character → Body share the hairstyle details.

Anchor the hair heading, active value and actions while browsing styles or swatches. Give vertical scrolling to the collection that overflows. Keep Back and the Wardrobe tabs in the left header. Omit the right header throughout Wardrobe. On landscape phones, dock the rotation and playback controls at the bottom safe edge of the live preview, centered between the angle and zoom rails. Give the right inspector the full available height. Clear each side’s physical safe area once and use a small gutter on the free side. When a hardware footer is visible, place the controls directly above it. On desktop and in phone portrait, keep the turn row directly above the active inspector. Keep the surrounding scene open to camera drags.

On Wardrobe Details, the secondary cycle runs **Camera angles → Rotate and play → Zoom and hide → Details**, then wraps to Camera angles. Reverse follows the same stops backwards. A visit focuses a control and waits for confirmation. Return to the last usable control in that group and skip groups with no available actions. Use the same order for the other Wardrobe inspectors, with their active content as the final stop. Within the inspector, arrows and the D-pad reach category tabs, color channels and choices. Show keyboard and controller hints in a single transparent row at the bottom edge, with zero outside margin and minimal vertical padding. On touch, omit that row and give the space to the inspector. Respect the bottom safe area once in either layout. Keep hardware hints visible during inactivity while the interface is shown.

In Wardrobe, a drag beginning on the character turns the body. A drag beginning in the room orbits the camera. Keep that choice for the whole gesture, even if the pointer crosses the silhouette. A tap on the character can still play a gesture. Center the pose play/pause control between the two body-rotation arrows. The two outer double arrows orbit the garage camera. A tap turns the selected subject by 15 degrees. Holding the arrow turns it continuously until release. Cancel a hold when the controls lose focus or close. The middle button toggles playback once per press. Leave the space around these controls open to the scene.

Browsing Accessories, including preview, Equip, Discard and Back, keeps the
player's current inspection angle while reframing the selected item. Only an
explicit camera choice, Reset, or a change of scene/vehicle context resets
that orbit immediately; the normal inactivity ease-back still applies.
Put **Hands: Auto / Close / Wide** in **Wardrobe → Settings → Outfit fit**.
Keep settings out of the Emotes and Poses inspectors so their space belongs
to the drawn tiles. Close brings lowered arms inward for pants and narrow
dresses, while Wide makes room for fuller skirts. Settings is a shared home
for wardrobe controls, starting with this fit preference. Visiting it retains
the current motion, paused frame, camera, clothing trial and staged hair/prop.
Back returns to the originating tab, its scroll position and focused control;
the underlying editor's Equip/Discard decision stays intact.

Give the left rail camera angles that help with the active task. Apparel includes close-ups of worn items. Body offers the hair, eyes and makeup shots used by its editors. Keep animation choices in Emotes. Use two columns of camera buttons on landscape phones and one in portrait or on desktop. Directional focus follows the visible rows and columns. Check the last preset and the full bottom row on a short landscape phone.

Align the first camera angle and Reset view at the top of the preview. Give angle presets, Reset and Hide 30 px glyphs on 40 px faces. Their faces sit just above the 34 px turn circles in size and all five turn controls and both rails keep 44 px touch targets. Put Reset view above the zoom slider and Hide interface below it. Give the slider a longer travel distance when height permits, preserving both end buttons on short screens. Give both buttons pronounced top-left and bottom-right cuts with a continuous themed edge. Reset returns to the current shot at its default zoom. Hide removes the controls, including the eye itself, and keeps the live preview running. The first deliberate touch, key or controller input restores the interface and its focus. Check that this input cannot also equip an item, change a tab or turn the camera.

Show brief save and action feedback in the shared notice area just below the top safe area and header. Give these notices the fitting-room nameplate’s translucent panel, slim theme accent and optional small heading above the message. Wardrobe announces the character once on entry. A confirmation replaces its own saving message and clears after four seconds. Reserve space in the editing panel only for actions the player still needs, such as Retry or Revert. Test a delayed save, a failure and two consecutive edits while watching the hair panel and its controls stay in place.

| Garage station | Path through the live preview |
| --- | --- |
| Wardrobe | Open Apparel at the mirror. Accessories has its own tiles for headwear, bows, glasses and gear, and handheld props. Body opens illustrated tiles for Hairstyle, Hair color, Eyebrow color, Eyes, Tattoos, Skin tone and Makeup. Frame the Tattoo tile around the twin upper-arm bands and leave the shirt sleeve visible. Give image tiles a prominent cut at the top left and smaller cuts on the other corners. Hair color and Makeup open an illustrated channel picker, then the shade or shape choices. Eyes shares the creator’s Eye type and Eye color controls. Back retraces each level and restores focus to the tile that opened it. In Apparel, keep the player’s outfit visible while the inspector drills from layer to category to garment. |
| Vehicle | Follow the [vehicle menu flow](VEHICLE_MENU.md). The header sets the category. Triggers cycle the lower focus groups. Cards preview, Customize opens the editor, and the upper right holds contextual garage commands. The left stick turns the car and the right orbits the camera. View toggles the interface. X sets main and Y toggles Favorite in the catalog. Keyboard and touch retain the Set main hold. Back returns one layer. |

Vehicle browsing reuses coherent cached medium/near fleet exteriors and requests only the selected vehicle's installed near LOD. Use a cached reference image until that exterior is ready; the smallest embedded seeds are unsuitable for close inspection. Load the full vehicle for Customize or vehicle Emotes, keep its exterior or reference visible during preparation, and reuse the completed full model on Back. A missing optional exterior must not trigger a full-model download during browsing; vehicles without an authored fleet exterior remain on their reference image and explicit Customize action. Keep part and cockpit controls unavailable until the selected vehicle's detailed rig is ready. Roster and header portraits consume their cache; render an edited vehicle portrait only when its Portrait section opens. Unrelated character controls load at their own editor entry, with pending or failed work in the UI and Back still available.

Apparel starts with Outfits and the garment layers available to the rig. On Vesper, Outfits opens Dresses, Sleepwear, Gowns, Travelwear, Sport and Saved outfits directly. Outer → Skirts opens the Classic and Gothic galleries. Each skirt gallery starts with a split action row. Remove skirt previews the removal, and Remove preview restores the equipped look. Keep garment tiles to a name, image, dye and selection mark. Record fit status in the wardrobe catalog README. The layer map assigns individual pieces to Underwear, Inner, Middle, Outer and Overwear. For example, a petticoat belongs under Inner, a corset under Middle and a skirt under Outer. The shared header Back retraces each step and returns focus to its tile. Show the current decision once, with room for the pictures.

Use detailed garment images that show the cut, fastenings and seams. Add a small swatch for the player’s chosen dye so the reference finish and their color are both legible. Saved outfits use tall portraits of the saved character look. Preview on selection, mark the equipped look, and use a compact **Wear outfit** control to confirm. Keep its touch area reachable with enlarged text.

A finger can start scrolling on any garment, including the item currently under preview. Let the list move and keep the current look, camera shot, and page. A deliberate tap opens that garment once. Release after a swipe, a canceled gesture, or a touch that returns to its starting tile must leave the gallery open.

Open **Color** from the garment’s details. Keep the actor visible while the inspector switches to the selected piece’s palette. Give each supported dye channel room for its own swatches. Selecting the same theme again reverses its main and accent colors across linked dye channels. Independent dyes and finishes persist. Back returns to the Color entry on the same garment. Keep Equip and Discard pinned below the scrolling content on both pages. When a touch follows keyboard or controller input, hold the layout steady until the touch finishes so the active button stays under the player’s finger. Test a short drag that stays on one card, a long swipe, a tap, and a dye change followed by both Discard and Equip.

Use one shared hairstyle card in character creation and Wardrobe. Dress Vesper in the fitted Pack 7 Top 05 with its neutral white dye. Rook uses his own fitted outfit. Frame the crown through the longest end with a little space on every edge. Use a front three-quarter angle for fitted cuts, including Braided Ponytail. Use a profile view for the stock braid to show the fringe and braid beside its bonnet. Keep each picture at its natural aspect ratio when the grid scrolls or the phone rotates. Reuse the same cut image across creation, Wardrobe and dye changes. Fetch stock thumbnails when their grid opens. For an installed cut that needs a runtime portrait, schedule visible tiles one at a time after interaction settles. Published catalog images can be reused across visits. Change the portrait cache revision when the framing recipe changes. Give individual garments isolated thumbnails and saved outfits a dressed preview.

Open Wardrobe from the active roster slot’s equipped look. Body edits save to that slot. Clothing try-ons and removals use an outfit draft until Equip succeeds. Reflect each accepted change in the garage immediately, including dyes and fitted hair. Older local presets import their saved hair when the player chooses the preset.

| Reference | Guidance for implementation |
| --- | --- |
| Skin, hair, garments and paint | Reuse the shared swatch and secondary row. Supply the material’s own palette and supported channels. Hair can expose base, roots, highlights and tips. Car paint has separate finish and metallic controls. Use the UI theme accent on the control border and the actual material color inside the swatch. Provide a selected name or check alongside color. |
| Saved outfits and garage vehicles | Give each item one tile. Distinguish the item being inspected from the equipped outfit or main vehicle. Keep the subject large enough to judge the change before committing. |
| Emotes and fit | Use the existing motion search, action/object shortcuts, favorites and playback on the dressed actor. The references also propose Recent, a queue of complete motions and side-by-side outfit-fit comparison. These are design targets. The current keyframe authoring tool edits an individual motion. |
| New wardrobe categories | Organize garments by what the player is dressing. The reference groups Outerwear, Sweaters, Corsets, Base tops and Underwear under Tops. Surface groups as their catalog items become available and keep existing item identities and layer rules. |

Start from [creator options](../frontend/src/game/welcome/CreatorOption.tsx), [creator color channels](../frontend/src/game/welcome/CreatorColors.tsx) and [shared swatches](../frontend/src/components/menus/ColorSwatch.tsx). The [workshop](../frontend/src/game/heroes/HeroWorkshop.tsx) owns station entry and the return path. [CharacterPage](../frontend/src/game/characters/CharacterPage.tsx) and [DressingRoom](../frontend/src/game/characters/DressingRoom.tsx) own character preview and clothing choices. [VehicleStudio](../frontend/src/game/heroes/VehicleStudio.tsx) presents the vehicle controls and [HeroSaveQueue](../frontend/src/game/heroes/HeroSaveQueue.ts) serializes loadout saves.

### Emotes and Poses beside Body

The December 2 direction returns **Emotes** and **Poses** to Wardrobe, beside
**Body**. The December 3 follow-up adds **Settings** after Accessories for
shared fit controls. Keep **Apparel / Body / Emotes / Poses / Accessories /
Settings** in the shared header. This supersedes the older Character-only Emotes placement. Use the
[animation pipeline](ANIMATION_PIPELINE.md) for source organization and review.

Use static drawn body tiles to make posture and motion easy to browse. Only
the selected hero animates; do not introduce live card canvases or regenerate
portraits when an outfit changes. Keep a compact inspector to the right in
landscape and one full-width lower inspector in portrait. Extra desktop space
belongs to the character and garage. Filters and fit-review tools are deliberate
disclosures, not a permanent second column or an automatic large review form.

Opening either tab keeps the exact clothing trial and any staged hair/prop.
Returning restores its controls and the explicit Equip/Discard decision.
Playback, pose selection and fit-setting changes must not equip pending items.
Reuse the shared camera, turn, zoom and pause controls; Back returns one layer
and restores focus. Keep the existing pose-step creator and start/action/end
sequence available, with device-local save wording. Scrubbing, playback rate,
Recent and a queue of complete motions remain proposed until implemented and
checked.

## One garage and one camera

Mount the real 3D garage once. Sign-in, the roster, the creator, Profile, the Garage stations, and views in Play and Heroes change the UI, actor, or camera shot on that scene. On cold entry, show the logo on neutral black, reveal the garage, then fade in the controls. On return or logout, retain the canvas and fade the UI layers. Keep the header’s size steady throughout its fade.

The shared room has a vehicle entrance wall with three roll-up doors and a personnel exit at each end. On first entry the ribbed doors are already in the room. Visiting the Garage stations loads the shared shutter texture. Each door has its own opening height. Keep this detail mounted across subsequent menu changes.

Use the shared warm brown garage as the default. Let the fixtures illuminate the room and the mechanic’s floor catch their reflections. The segmented wall sign reads 0999 with its first zero dark. In the login resting shot the left corner pillar sits near the middle and the right edge meets the middle of the far pillar. Change the environment and its theme at their shared source so the result carries through every garage screen.

Move the camera from its **displayed position and lens**, including during an unfinished move or after a drag. Looks frames the face, Eyes brings both irises close, and Makeup keeps the eyes and lips together. Measure the landmarks on the displayed rig. In the roster the left stick or a background drag orbits the room, while the right stick or dragging the actor turns the character. Use cached portraits for tiles and schedule rendering when something visible changes. Keep the vehicle platform tied to the presence of a vehicle.

Allow repeated full horizontal turns when the player drags the room. Keep the horizon upright and the camera inside the garage as the player looks up and down. Dragging a character or vehicle still rotates the subject independently. When the player releases a manual orbit, hold the inspection angle for **12 seconds of inactivity**, then ease back to the current shot. Browsing the controls restarts that interval. A new drag takes over immediately and selecting a different camera preset takes precedence. Pause the idle timer while the app is hidden and give the player a fresh interval on return. Reduced motion uses the settled frame. While the angle is held, the timer alone should never require continuous frames. [Shared orbit timing](../frontend/src/game/preview/garageOrbitIdle.ts)

## Moving through the Garage

Each direction cycles through every available station and wraps to the beginning. Right reads across rows, Down reads down columns, and the opposite direction retraces the same order. Keep the order stable while the camera travels between stations. Move once per press or deliberate stick deflection. A stationary pointer keeps the player's current selection while the camera moves. LB/RB and Q/E still own the header.

Use the room itself to explain the stations. A short label and a familiar icon sit on a translucent chamfered plate. Keep the footer open and the character visible. Retain the 2×2 station layout on narrow screens and reserve the joined header for Back, Career, Social and Settings.

The Garage is a personal space for the signed-in account. World Editor at the drafting desk opens the choice between arranging the personal garage and editing a world project. Keep the garage visible when editing furniture. The six permanent stations are the desk, lockers, stocked shelf, tool chest, floor jack and engine hoist. Drag a prop in the room or on the World Editor floor plan. Directional input moves a prop in 0.25 m steps, and the rotation controls turn it 15°. A draft updates the physical props, their station markers, and their collision footprints together. Save commits to that account, and Discard restores its saved placement. Preserve the sightline to the lockers and a clear route through the bay doors. The default layout puts the tools at the edges and matching tires on the shelf. Reserve the center for a future turntable and lift.

Edit Garage opens on Overview with a neutral room shot and no selected furnishing. Keep Overview, Objects, Layout and Utilities beside branded Back in the first header row; use the mirrored Undo, Redo and Save faces on the right. The middle section strip scrolls on narrow screens. Show picture tiles on the right, reveal movement and rotation only after choosing an object, and put the floor plan at the upper right in Layout and placement. Confirm keeps an object's draft changes; Back or Cancel restores that placement session's starting draft. Saving establishes a new checkpoint. Leaving a changed layout offers Keep Editing, Save and Leave, or Discard Changes.

Add Object groups the available props into Workshop, Tires & power, Storage, Supplies, Safety & bins, Break area, Gray House and Loft Interior 13. The registered shop catalog contains 128 models; the active asset release controls which choices appear. The [shared interior inventory](ITEM_CATALOG.md#interior-furniture-shared-placement) adds sixteen floor-supported furniture objects and records why six fixtures or layered surfaces remain world-only. Load model previews when their cards become visible. The editor finds a free floor position for each new copy and keeps the six permanent stations available for repositioning. Edit Object lists every copy. Press RB or E during placement to reach the tools, including Remove. Undo and Redo cover additions and removals. The account layout allows up to 32 extra copies in the optional `extras` map. Omit it when empty to retain the original six-station format. Model URLs stay out of account saves.

Floor, Lighting, Neon Sign, Reflections and Garage Theme expose the existing device appearance preferences and save automatically on that device. They do not change the account's saved furniture layout. Use the [offline editor preview](../frontend/previews/garage-editor.html) for reproducible navigation and layout checks; it does not verify server persistence or physical-phone performance.

### The installed Free Drive garage

When the server advertises a physical garage, selecting a saved character continues the career in the installed room. An explicit workshop selection requests that car at home. The menu may preview a car but cannot move it or seat the player. Keep the same room, actor, parked vehicle, normal world controls, camera and collision stream on both sides of the door. An already seated saved driver may resume at rest. Check the walking camera, hero, and nearby surface before revealing an on-foot arrival, including one far from the parked car.

Check one join and one vehicle on a cold login, a repeated workshop visit and a cancelled attempt. Verify no local parking controls, apron animation, second engine, duplicate drive option or second join at the shutter. Keep the last safe career checkpoint until the server validates a new one. Compare scene, active inputs and retained resources across repeated trips.

### Compatibility for rooms without physical garage support

Enter World starts the trip from the Garage. Keep the selected character in view as they walk to the driver’s door, get seated, and roll through the opening. Begin preparing the shared Harbor during boarding. Show errors in the Garage and let the player retry. If boarding is canceled or a spawn fails, release the Harbor seat reserved for that attempt. Preserve any seat the player held before starting. Reveal gameplay when the server has confirmed the player, vehicle, and map and the live world has drawn the local detailed vehicle with its applied player camera. An occupied source-calibrated driver view also waits for the visible seated hero and its measured eye. Hold the last garage frame during the blend, then release its preview. Reduced motion gets a short handoff; both manual and cinematic open-world entry start in first person. Fresh authenticated recovery uses the same presentation gate. See the [world entry audit](WORLD_ENTRY_AUDIT.md) for failure recovery and validation limits.

The parked car loads the same complete GLB and decoded cache used by its world renderer. Leave the bay empty until it is ready; do not expose or pin a coarse fleet seed for departure. Measure the complete car before boarding or manual motion starts, and keep the source geometry and textures shared while the garage owns its materials and door pivots. A vehicle load has a 45-second limit and an explicit retry. Retrying a parked model does not join the world or move a car still inside the bay. If presentation fails after the server has already confirmed the spawn, return to the Garage with a retry message while preserving that confirmed session and career. Other players retain their distance-based fleet LODs.

For both Drive and Enter World, show only a short apron fading into the light beyond the shutters. The actual streets appear with the admitted world. Keep the last car view on screen during loading and show a progress label after 1.2 seconds. Once the first live frame is ready, fade to black over 140 ms, hold for 60 ms, then reveal the driver's view and let the exposure settle over 480 ms. Daylight briefly warms the scene. Night stays neutral. Reduced motion skips the effect.

Pin the confirmed account, career, room, map, player and vehicle for the reveal. A hidden or suspended earlier model does not satisfy readiness. Keep checking through the blend and cancel it if the detailed vehicle disappears. Restore the held garage shot and wait for a new painted frame. The 45-second presentation deadline runs outside the world Suspense boundary so stalled map code or assets cannot strand the handoff.

Carry the starter coupe's steady engine source through that handoff. Finish loading, transfer audio ownership to the confirmed local car, then dispose the garage sequence. Do not restart a second engine or repeat the departure acceleration recording as a loop. The temporary recorded engine is limited to AE86/BRZ/FR-S/GT86; keep other vehicles in their existing sound families. Pause or cancel must respect engine and master volume, game mute, hidden tabs and session freshness. See the [garage audio asset notes](../scripts/assets/README.md#garage-departure-sound) for provenance and private delivery.

Drive is a separate choice for players who want to steer the car out themselves. Tap Drive, press F, or press Xbox X. Steer with the left stick, accelerate with RT, and brake or reverse with LT. On keyboard use the driving bindings or arrow keys. Park with F, controller Y, Esc, or the visible Park action. B applies the preview's low-speed brake; Space remains the normal keyboard brake. Change between Chase and Driver with C, F6, controller View, or Camera. These manual view choices do not change the cinematic Enter World departure. An approaching car opens its bay. Keep the physics clearance in sync with the visible shutter, and wait for the rear of the car to clear before joining the Harbor. Keep the garage on screen until the server confirms the player's vehicle and map. Follow the [driving controls contract](DRIVING_CONTROLS.md) for live-world differences, held-input behavior and device hints.

Introduce assets at the first screen that can use them. Sign-in needs the room itself. The roster adds the selected actor. The Garage stations add the equipped road car and workshop props. The seat and moving driver’s door become active for boarding. Begin warming the admitted map when the player chooses Enter World, using the same asset caches as gameplay. Tie the reveal to a painted frame. Re-entering a menu should reuse the scene and the models already introduced.

The selected hero remains the local driver. Transfer the prepared dressed rig
between the garage, the driving seat and on-foot presentation with one active
scene owner. Stop the outgoing animation controllers before transfer; holding
the garage's last painted frame must not leave a controller able to reset the
live driver's pose later. Use the authored cockpit calibration and retain the
equipped appearance. Driver view may hide obstructing head/hair meshes while
preserving the external driver's identity. Keep other players' seated occupants
on the lightweight fleet path.

Character speech has one foreground playback owner, including pending decoding.
Use the active career's equipped voice; body and personality only suggest a
default when no known voice is saved. A reconnect with cached appearance waits
for the voice identity. Cancel old auditions and garage chatter on boarding, and
keep NPC speech silent while the world is hidden by loading or the held garage
frame. Deliberate NPC conversations retain their own voices after world entry.

## Where to make changes

| Change | Start here |
| --- | --- |
| Entry branding, credentials, header geometry and surfaces | [Shared sign-in markup](../frontend/src/theme/garageEntry.ts), [theme palettes](../frontend/src/theme/palettes.json), [angled header CSS](../frontend/public/images/angled-header.css), [entry CSS](../frontend/public/images/garage-entry.css) |
| Joined header actions, roster, creation, and Profile | [GarageBrandTab](../frontend/src/game/welcome/GarageBrandTab.tsx), [GarageEntryHeader](../frontend/src/game/welcome/GarageEntryHeader.tsx), [CharacterRoster](../frontend/src/game/welcome/CharacterRoster.tsx), [CharacterCreator](../frontend/src/game/welcome/CharacterCreator.tsx), [GarageProfilePanel](../frontend/src/game/characters/GarageProfilePanel.tsx) |
| Tab faces, secondary rows, and activation | [MenuTabButton](../frontend/src/components/menus/MenuTabButton.tsx), [SecondaryTabRow](../frontend/src/components/menus/SecondaryTabRow.tsx), [GameButton](../frontend/src/components/GameButton.tsx), [input routing](../frontend/src/controls/inputRouting.ts) |
| Garage stations | [Station labels](../frontend/src/game/menus/menuItems.ts), [projected controls](../frontend/src/game/menus/MainMenu.tsx), [shared prop and camera coordinates](../frontend/src/game/preview/garageMenuLandmarks.ts), [station camera](../frontend/src/game/preview/garageMenuCamera.ts), [furnishings](../frontend/src/game/preview/GarageMenuFurnishings.tsx) |
| Personal garage editing | [World Editor room controls](../frontend/src/worldBuilder/garage/GarageEditor.tsx), [account layout](../frontend/src/store/social/personalGarage.ts), [server save](../avenlab-server/src/server/garage.rs) |
| Enter World presentation | [Boarding](../frontend/src/game/preview/boardGarageCar.ts), [destination preload](../frontend/src/game/alpha/preloadGarageDestination.ts), [first world frame](../frontend/src/game/preview/GarageWorldReveal.tsx) |
| Parking and drive-out | [Workshop placement](../frontend/src/game/preview/garageServiceLayout.ts), [parking physics](../frontend/src/game/preview/garageParkingPhysics.ts), [shutter movement](../frontend/src/game/preview/garageBayMotion.ts), [Harbor handoff](../frontend/src/game/alpha/driveIntoOpenWorld.ts) |
| Scene lifetime, camera destinations, and interpolation | [LiveGarage](../frontend/src/game/preview/LiveGarage.tsx), [rosterCamera](../frontend/src/game/preview/rosterCamera.ts), [GarageCameraTravel](../frontend/src/game/preview/garageCameraTravel.ts) |

## Before merging a menu change

- Walk sign-in → roster → creator → Back → Profile → Back → main menu. From the main menu, use the branded Back tab to reach the roster and open Profile. Confirm all four stations and all three right header actions are reachable. Check focus after every handoff and verify one live garage canvas through logout.
- At the lockers, try on an outfit, inspect a piece, then back out before equipping. Check the equipped outfit and focus on return. Repeat and equip the trial. Compare both starter rigs. At the service bay, preview another vehicle and change its paint. Confirm that the original main stays marked until the Set main hold completes. Reopen each station and check the saved state.
- Check the settled 3D preview with the inspector open. Measure the standing character from crown to shoes against the uncovered area in each orientation. Both should be visible with a small margin, and the outfit should fill most of the available height. Check Face and Selected item separately. For a vehicle, check that its full footprint stays visible through a turn at the default zoom.
- Use two roster slots with the same base body and different looks. Open and close Wardrobe, then equip a different top, dye and hairstyle in one slot. Check the garage, reopen Wardrobe, sign back in and inspect both slots. Verify the equipped changes belong to the edited character.
- Open Hairstyle in creation and Wardrobe on a narrow phone and in short landscape. Inspect the crown and low tips of each visible cut. Scroll to reveal more cards, then switch to Eyes and Makeup. Check the smooth framing, Back focus and garage canvas. Inspect network activity for unopened pages and offscreen cards.
- In phone portrait and short landscape, orbit to inspect a seam or a body panel. Release, browse a control near the end of the hold, and verify the camera stays put for a fresh interval. Let it return, interrupt it with another drag and change to a specific shot. Repeat with reduced motion and after backgrounding the app. Check that the inspector scrolls without moving the camera and only one garage canvas remains.
- On a landscape phone, tap Profile during a gesture, return to the roster, and reopen it. The same actor should finish the gesture and continue its usual rest and emote cycle. Repeat with a delayed account response. The tab should acknowledge the tap immediately, pending work should be visible, and Back should remain usable. With reduced motion, the loading status should still be readable.
- Starting from any station, press the same direction four times. Visit every station once and return to the start. Reverse one step to retrace it. Repeat for all four directions in portrait and landscape, including while the camera is moving. Drive out with the widest road vehicle. Check shutter clearance, parking and resuming, and retrying a failed world connection.
- Cold-start Enter World. Capture a frame with the character standing, at the door, seated, leaving through the shutter, and in the admitted world. Check that loading overlaps boarding, that repeated confirmation creates one spawn request, and that the final garage frame stays visible until the destination draws. Repeat with delayed assets, a rejected admission, reduced motion and a second account.
- Move and rotate a furnishing in World Editor, save, and revisit from another session on the same account. Confirm that another account and the shared Harbor retain their own layouts. Check that discarding a draft restores its placement, label and collision.
- Try the same route with keyboard, controller, and touch. Cycle across both ends of a header. Move through settings, edit a field, back out, and confirm one press produces one action.
- At 320 px and 390 px in portrait, compare the branded Back width in the creator and workshop. Cycle to the last section and back while watching the pinned face. Check a screen with a right header and a screen without one.
- Check desktop, phone landscape, and phone portrait, including an installed Home Screen launch. Look for obscured corners, a bottom strip, clipped hair, duplicate borders, or a notice that moves a form.
- Switch camera tabs rapidly, interrupt a move with a drag, and repeat with reduced motion. Verify the actor and camera stay continuous. Record which checks used actual hardware and which used browser emulation.

## Character growth

The Character station puts Stats, Traits, Interests, Style, Talents, Voice, Body and Emotes in the top-left header. Keep the branded Back control pinned and let the tab strip scroll on narrow screens. The active tab owns the inspector. Stats, Traits and Interests share a compact rank grid and one pair of rank controls. Talents shows actual dialogue unlock ranks grouped by track. Voice auditions samples and identifies the saved voice.

Character creation keeps its illustrated build tiles, name and submit action. Wardrobe opens Apparel and keeps Body and Accessories in the header. Profile opens account administration. Do not advertise unimplemented skill rewards or bonuses. In the main garage
a deliberate repeated tap on the actor may elicit a local playful reaction;
dragging, hovering, cancelled gestures and UI clicks must not count.
