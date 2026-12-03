# Quest, phone and map presentation

This is the canonical presentation contract for quest details, work apps, text messages, voicemail and expanded maps. Read it before adding or changing those surfaces. It complements [the approved menu guide](MENU_DESIGN.md) and [the quest pipeline](QUEST_PIPELINE.md): menus own presentation and input; the server owns the shared world and quest outcomes.

**Build on the existing dialogue, mission, navigation and HUD areas. Keep the exact label `Mission Log`, retain the compact UI option, and provide a readable expanded phone presentation that occupies approximately 50–80% of the visible game viewport.** Quest UI must respect the bottom-center instrumentation and top-left team-portrait areas. Uri normally communicates by text or voicemail and only answers live calls from close friends.

Status: the compact Harbor work summary and deliberate expanded **Mission Log** reader are implemented. Uri's loan, Inez's delivery, shared availability, pending/error feedback, confirmed AVB rewards and radio history use the existing stores and menu owner. Permanent Harbor job cards have been removed. A family voicemail opens on demand under Mission Log → Messages from the next UTC day after the career's first garage visit on this device. It has a native-language recording and a readable transcript. A durable phone inbox, text threads, close-friend calling and nested map return paths remain proposed. The broader contract below distinguishes those future features from the current reader.

## Existing owners and designated places

| Surface | Current owner and observed behavior | Contract for quest work |
| --- | --- | --- |
| Game UI and expanded overlays | [GameUI](../frontend/src/game/GameUI.tsx) renders the game canvas and one overlay selected by [uiStore](../frontend/src/store/menus/uiStore.ts). The ordinary `DrivingOverlay` is mounted only when no overlay is open. | Reuse this route/input owner. One expanded app or map is active at a time; keep the admitted world behind it. |
| Instrumentation and team portraits | [DrivingHUD](../frontend/src/ui/DrivingHUD.tsx) places [TeammateHUD](../frontend/src/ui/FuturisticHUD/TeammateHUD.tsx) in `.hud-top-left`. [CenterCombatDock](../frontend/src/ui/FuturisticHUD/CenterCombatDock.tsx) lays out the bottom-center resource/instrument and combat area when the futuristic HUD is enabled. The classic [Dashboard](../frontend/src/ui/Dashboard/Dashboard.tsx) is a separate gauge option currently in the top-left cluster. | Reserve the accepted bottom-center instrument area and top-left team area. A quest panel must not occupy them or move their controls to make room. Preserve the player's existing classic/futuristic visibility choices. |
| Compact navigation and apps | [UtilityDock](../frontend/src/ui/hud/UtilityDock.tsx) owns the upper-right map, radio/mission display and climate stack. An open map gets its own row; the widgets below it move together. [hudPanelsStore](../frontend/src/store/hud/hudPanelsStore.ts) owns session collapse state; preferences own saved visibility. | This is the compact entry area for the phone/app presentation. Extend its layout owner rather than positioning unrelated quest cards over its map or radio. |
| Current objective and bulletin | [ConsoleDisplay](../frontend/src/ui/Cockpit/ConsoleDisplay.tsx) contains [MissionApps](../frontend/src/ui/Cockpit/MissionApps.tsx). The mission summary opens the `missions` overlay. [RadioPanel](../frontend/src/ui/Cockpit/RadioPanel.tsx) gives vehicle warnings priority over bulletins. | Show a brief objective, availability or message notice here. Fuel, heat, connection and immediate vehicle status keep priority. Detailed reading belongs in the expanded surface or the retained compact option. |
| Mission Log | [MissionsMenu](../frontend/src/game/menus/MissionsMenu.tsx), including `LiveMissionLog`, displays the current objective and radio history. Its in-game title/tab is **Mission Log**. [Keyboard](../frontend/src/controls/Keyboard.ts) routes `L` here; `missionLogParent` supports returning to the cockpit or pause entry. | Keep this label and entry path. Extend the existing detail/history surface for quest information; do not create a competing journal with the same responsibilities. |
| Contextual Actions | The [Actions menu](../frontend/src/ui/Tactical/TacticalWheel.tsx) reuses the tactical overlay route. Its persistent launcher lives above the physical driving controls and beside nearby interaction controls on foot, outside optional map/radio widgets. It offers the current world interaction, camera, Comms, Map, Mission Log and Controls. | Keep general Actions separate from the direct Comms choice wheel. Use the existing guarded interaction adapters, one foreground owner and a fresh activation; return from Mission Log/Controls to the originating Actions tile. |
| Direct Comms | [WorldCommsDock](../frontend/src/ui/WorldCommsDock.tsx) owns one bottom-center entry in driving, walking and hidden-HUD layouts. It opens the existing tactical categories through the reusable rounded [ChoiceWheel](../frontend/src/components/menus/ChoiceWheel.tsx). | Comms remains a callout/choice surface, separate from quest, equipment or pause logic. Social lines can reach nearby drivers in the Harbor through the existing guarded speech request; other commands retain their local preview. Preserve session and listener checks, the matching audience disclosure and Back/focus restoration. This is not the proposed phone inbox. |
| Maps | [Minimap](../frontend/src/ui/Minimap/Minimap.tsx) owns map range, GPS destination, route and objective display. Its `forceExpanded` form is used by [CockpitPanel](../frontend/src/ui/Cockpit/CockpitPanel.tsx) and the tactical map. [SurveyMap](../frontend/src/ui/Minimap/SurveyMap.tsx) is the separate surveyed-world overlay, opened with `M`. | Reuse these map/render/data owners. Add an intentional expanded map return path from the phone or quest detail; keep personal waypoints separate from quest progress. |
| Harbor quest details and nearby dialogue | [HarborMissionLog](../frontend/src/game/hub/HarborMissionLog.tsx) renders confirmed Uri/Inez work details inside the existing reader. [HubQuestHud](../frontend/src/game/hub/HubQuestHud.tsx) and [HubUriHud](../frontend/src/game/hub/HubUriHud.tsx) retain nearby conversation and bounded subtitles through [HubHud](../frontend/src/game/hub/HubHud.tsx). | Keep routine work information in Mission Log and the compact utility area. Only the current conversation owns the dialogue area; Inez's active nearby turn takes priority over a lingering Uri handoff subtitle. Preserve the existing in-person actions. |
| Dialogue and recorded speech | [GarageDialogueLayer](../frontend/src/game/dialogue/GarageDialogueLayer.tsx) owns garage-only captions and timing, with [shared subtitle styling](../frontend/src/game/dialogue/dialogueSubtitle.css). World NPC speech uses [useWorldDialogueAudio](../frontend/src/game/dialogue/useWorldDialogueAudio.ts). | Reuse the subtitle visual language, catalogue identities and existing audio context. Keep garage and world lifecycles distinct; a garage-only component is not already a general world conversation surface. |

The current source has a vehicle head unit and mission display, not a complete text-message/voicemail phone application. The [mission radio store](../frontend/src/store/missions/missionRadioStore.ts) is a deduplicated, 12-entry presentation history with short messages; it is not a durable inbox or quest authority. The [HUD defaults](../frontend/src/store/preferences/hudVisibility.ts) also still enable classic gauges and disable the futuristic resource HUD by default. This contract records the intended protected screen areas without claiming all existing layouts already match the future presentation.

## HUD regions and Pause access

In compact play, reserve the top-left team portraits, bottom-center instrumentation and upper-right navigation/app stack. Use the shared **mirrored angled upper-right header**: Camera occupies the inner face while driving, and the outer cog has the accessible name **Pause menu**. Keep safe-area-aware hit targets of at least **44 × 44 CSS pixels**, visible focus and one activation per press. The utility layout reserves the whole header, clear of map, radio, quest interaction and Get out controls. There is no top-center Camera/Comms toolbar or centered `Pause` text.

One rounded **Comms** entry stays near bottom center. It yields to the existing
instrumentation and physical hit areas, including the transparent handbrake
target, while the map/app column yields to Comms. Map expansion does not move
the Comms anchor. The same component survives driving/walking, optional HUD
visibility and device changes. Its menu opens only the existing callout wheel;
general Actions, quest progress and equipment authority stay in their current
owners. Check both orientations, enlarged text and hidden HUD.

An expanded reader may hide or cover passive HUD regions under the shared overlay policy, but it must not relocate or duplicate their controls. The expanded layer uses its own Back/Close path; it does not leave a second live Pause control behind it. The corner-cog runtime change is validated separately from the proposed phone expansion.

## Compact to expanded flow

The compact presentation remains available. Receiving a job update, text or voicemail adds a brief notice or unread state in the existing area; it does not automatically take over the screen. The player deliberately opens details or selects **Expand**. Minimize restores the compact layout without forgetting the selected quest, thread, scroll position or playback state.

Currently, the compact mission summary opens the same Mission Log route used by
`L` and Actions. Its **Clear** control dismisses the current bulletin while retaining
the deduplicated radio history and confirmed quest state. Mission Log also offers
**Dismiss update**; **Actions → Clear popups** additionally clears transient hints
and hit/status messages, and hides the persistent driving-key help strip until
the player restores Driving hints in Controls. Clear never sends an abandon, claim, loan or payment
command. Repeated snapshots do not restore a dismissed bulletin; genuinely new
updates may appear. A completed delivery leaves the active objective while its
details and earned AVB remain readable. Opening and closing the reader preserves
the compact Missions tab and restores its entry focus. The compact widget also
appears on foot when mission HUD visibility is enabled.

On a short screen, a deliberately selected Missions app takes the first row of
the existing utility column so its opener and Clear remain reachable. The map
and radio keep their settings and remain available in that column. Transient
world feedback has a session owner outside the HUD/menu swap; opening a menu
and returning cannot replay an expired or cleared hint.

| Entry or action | Foreground content | Return behavior |
| --- | --- | --- |
| Compact mission summary or existing Mission Log action | Mission Log list/current quest; Expand opens the same information in the large phone presentation | Close returns to the actual entry point and restores its focus. Preserve the existing cockpit/pause return behavior. |
| Work app or job item | Job details, confirmed stage, reward, location, availability and the next valid action | Back returns to that list and its selected item. Minimize keeps the same job selected. |
| Text notification or contact thread | Readable message history and any authored response choices | Back returns to the same contact/list. Dismissing a notice does not delete the message or abandon a quest. |
| Voicemail | Sender, transcript and explicit playback controls | Back leaves the app at its defined previous level. Playback/read state is separate from quest acceptance or completion. |
| Show on map from a job or message | Expanded map focused on the existing destination/anchor | Back restores the originating detail, including focus and scroll. Opening the map must not discard the thread. |
| Close the expanded surface | Prior compact HUD and live scene | Restore prior widget visibility/collapse state; do not open a minimized map or radio merely because a quest updated. |

These nested phone/map return paths are a future extension of the existing UI owner; `missionLogParent` currently only distinguishes its supported entry routes. Do not treat the table as an already implemented route API. Compact and expanded views must use the same selected content, underlying quest identity and command adapters.

## Expanded phone geometry

The 50–80% target refers to the **rendered app panel's area within the visible game viewport**, after browser chrome and safe-area insets. Measure the panel's bounding rectangle against that usable viewport. A dim backdrop covering the whole screen does not count. The reading area must actually become larger; a small portrait phone drawing inside a large empty overlay does not satisfy this contract.

| Orientation | Starting geometry for implementation | Content arrangement |
| --- | --- | --- |
| Landscape phone | Approximately 65–84% of usable width and 82–94% of usable height, giving roughly 53–79% area | A wide reading surface. Use a compact app/list column beside details only when both remain readable; otherwise use one page at a time. Do not force a narrow portrait handset aspect ratio. |
| Portrait phone | Approximately 90–96% of usable width and 70–82% of usable height, giving roughly 63–79% area | One main reading column, with the list or detail occupying the same frame in successive layers. |
| Short viewport or enlarged menu text | Keep the panel within the visible viewport and preserve the 50–80% intent where practical | Reduce decoration, use one column and scroll the content. Keep Back/Close and the current action reachable. Readability and access take precedence over an exact percentage. |

These ranges are layout starting points, not evidence of measured device behavior. Compare actual panel coverage in both orientations, including browser bars, an installed Home Screen launch and the software keyboard. Apply each safe-area inset once. Use the existing menu text scale, theme surfaces, chamfers, angled header and mirrored right tabs; any phone bezel is restrained decoration around the content.

Keep the header and primary action stable while long text scrolls inside the body. Touch targets follow the menu guide's 44 CSS pixel minimum. Focus, selected state and pending confirmation must be visible without relying on color alone. A scroll that starts on a job, message or voicemail row must not activate it on release. Avoid shrinking body text to reproduce a physical phone screen at miniature scale.

This expansion changes the reader's size, not the player's saved HUD configuration. Any future device preference for compact/expanded presentation must preserve existing preference IDs and defaults. A new preference is not a career migration.

## One layer and one input owner

Use [uiStore](../frontend/src/store/menus/uiStore.ts), [inputRouting](../frontend/src/controls/inputRouting.ts) and the shared menu controls. The expanded app, a nested detail and its map are successive states of one foreground owner. They must not each install an independent global Back/Confirm listener or remain interactive behind one another.

- Back/B/Esc first dismisses text entry or the deepest open detail, then returns to the app/list, then restores the originating compact surface. Restore focus to the control that opened each level. Closing a live NPC conversation follows its existing cancellation/release action; closing a transcript does not abandon the quest.
- A/Enter activates the focused action once. D-pad/arrows follow the visible layout. LB/RB and Q/E follow the shared primary-tab convention when tabs are present. Typing stays in the text field. Map controls use the existing map bindings and display the active hints.
- The pointer that opens a page owns its entire gesture. The revealed action requires a fresh press. Touch cancellation, dragging, multi-touch and controller holds must not become duplicate confirmations.
- Expanded reading owns movement, camera and menu input. Release held gameplay inputs through the established routing policy. Keep background controls inert while the expanded layer is active, even if some instruments remain visible. Do not implement another brake or pause policy inside a phone component.
- The multiplayer world continues. Opening a phone or map does not freeze another player, reserve a shipment, renew an NPC turn or create a private room. A new notice updates the existing surface or badge without stacking another modal over the active task.

The current game already withholds the ordinary driving HUD while an overlay is open and gates driving through the input router. Any future design that leaves instruments visible behind the phone must preserve one interactive owner and the existing vehicle/input policy. Passive HUD placement remains the responsibility of its current layout components; the expanded reader must not create duplicate instruments or team portraits.

## Expanded maps

The upper-right minimap remains the glance view. **Show on map** from a quest/message should open a readable map surface using the same navigation, map revision and marker sources. Preserve a larger/full map option: the existing [SurveyMap stylesheet](../frontend/src/ui/Minimap/surveyMap.css) uses a near-full-viewport panel, and the phone's 50–80% reading target should not force it into a small inset.

Retain existing distinctions between the current quest target, personal GPS destination and personal tactical ping. Route selection does not claim an objective or complete a job. Preserve surveyed/unsurveyed areas and the existing contact-disclosure rules described in [the map guide](../frontend/src/ui/Minimap/README.md). An expansion must not reveal hidden contacts or manufacture a road through an unavailable route.

The current `Minimap` supports range controls and destination selection; `SurveyMap` displays the surveyed chart and has a close action. A common phone return path, broader pan/zoom interaction and phone-specific route details are proposed work. Reuse the existing map machinery and one telemetry lifecycle instead of starting another map renderer or polling loop. Returning from the map restores the same quest/thread, and returning to compact mode restores the player's prior minimap state.

## Uri contact rule

**Uri defaults to text messages and voicemail. He only answers live calls from close friends.** Ordinary work introductions, delivery reminders and shop updates should be authored for those asynchronous channels. Give a voicemail a transcript and deliberate playback; unread or unheard content remains available without requiring an interrupting call animation.

The existing [Uri prologue](../frontend/src/game/hub/uriPrologueModel.ts) is an in-person introduction and shop-car loan with recorded lines. It does not implement a remote phone inbox, live-call availability or a close-friend gate. Keep the public shop encounter, physical handoff and existing eligibility/proximity checks intact. A text can point to the job or location; it cannot remotely grant the loan through a UI shortcut unless the server contract explicitly adds that action.

When live calling is implemented, the authored close-friend condition must be explicit and backed by the appropriate career/relationship authority. Do not invent a numerical rapport threshold or infer permission from a device-local contact value. For everyone else, offer the appropriate text/voicemail path and describe availability honestly. This is Uri's content rule; it does not silently impose the same personality on every contact.

Use the current voice/subtitle preferences and shared audio resources. Future voicemail controls need one foreground speech owner, cancellation and replay behavior, readable transcripts, and a useful silent state when audio is unavailable. Playing, skipping or finishing a recording changes presentation only; it never accepts work, grants keys or pays a reward.

## Confirmed state and shared authority

Reuse [HubQuest binding](../frontend/src/game/hub/hubQuestBinding.ts), [Uri binding](../frontend/src/game/hub/uriPrologueBinding.ts) and their existing request adapters. They bind the visible encounter to the current career, room and installed map. [HubQuestStore](../frontend/src/game/hub/hubQuestStore.ts) and [UriStore](../frontend/src/game/hub/uriPrologueStore.ts) already project confirmed changes into mission/navigation presentation; extend that path instead of creating another local quest state machine.

Show `Waiting`, `Unavailable`, `Pending confirmation`, `Retry` and `Completed` as distinct states. A displayed countdown does not respawn a shipment. Another player's claim or an expired conversation turn must update both compact and expanded views. Suppress stale actions after a room, career or map change. Reading a message or changing a layout cannot repeat a reward or alter the job's attempt identity.

Phone messages, transcripts and relationship detail retain their intended career/contact audience. Keeping the NPC and encounter in the shared world does not broadcast private thread content to nearby players.

New persistent message history, delivery/read state, voicemail records and close-friend calling eligibility require an explicit data contract; they do not already exist in the 12-entry radio history. Keep presentation/read state separate from authoritative quest acceptance and completion. Display rewards as AvenBits/AVB while preserving the existing serialized balance and receipts. Follow [the quest pipeline](QUEST_PIPELINE.md) for server validation, deduplication, occupancy and career persistence.

## Implemented migration and remaining phone work

1. **Project existing state into shared areas.** Keep the Inez/Uri models, binding guards, stable IDs, command adapters and mission-radio events. Define the shared detail view from those sources before removing any current action.
2. **Consolidate compact presentation.** Move the permanent `hub-quest-readout` content into the established mission/utility area. Keep only the necessary nearby interaction cue in `HubHud`; do not add another always-visible card for each new NPC or job.
3. **Add the expanded reader.** Extend Mission Log and the shared app entry with Work, Messages and Voicemail as actual implemented content becomes available. Reuse the dialogue styling and recorded-audio boundary for world conversations; retain the compact option and one overlay owner.
4. **Connect the map and return path.** Use existing navigation/map components, preserve the originating selection and respect unavailable routes. Test both an ordinary detail return and entry from the current cockpit/pause path.
5. **Retire duplicate panels after parity.** Remove the bespoke Inez/Uri presentation only after every accept/leave/track/pending/retry action and relevant dialogue line has a reachable replacement. Preserve the public NPC and shared-world behavior throughout.

The Harbor migration now covers shared details, the compact entry, intentional
reader expansion, dismissible updates and removal of duplicate permanent cards.
Accept/leave and key handoff remain at the nearby NPC; Mission Log cannot accept
work remotely. Track uses the existing navigation store and does not claim a
shipment. Full thread/playback restoration, a durable inbox and the nested map
flow above still need their own implementation and evidence; the radio's bounded
history is not a substitute for those systems.

## Acceptance evidence for that implementation

The current Harbor reader and compact migration were checked with the actual
components in headless Chromium at 1440×900, 390×844, 844×390 and 320×568, plus
controller input mode on the portrait phone viewport and 120% menu text. The
reader occupies about 65–74% of those viewports; its content remains inside the
frame, key controls retain 44px targets, the driving view has no permanent quest
card, and Clear preserves history/progress across menu returns. These are local
UI fixtures with simulated confirmed state, not physical-device or live
multiplayer playthrough evidence. Automated quest/input tests separately cover
authority binding, cancellation and updates while the reader is open. The table
below remains the acceptance contract for the broader phone features as they
are implemented.

| Check | Required observation |
| --- | --- |
| Correct places | Team portraits retain the upper-left area; the bottom-center instrument/resource area and physical driving controls remain usable in compact play. Existing gauge/HUD choices survive. No duplicate permanent Inez/Uri cards remain after migration. |
| Pause access | A corner cog with the accessible Pause menu label has a safe-area-aware 44 px target, visible focus and no overlap with the map or contextual interactions. No centered Pause text returns; one tap opens one menu. |
| Real expansion | Capture landscape and portrait on a physical iPhone and in reproducible browser viewports. Record the visible viewport and app-panel bounds; approximately 50–80% is occupied by readable app content, not just a backdrop. Test the shortest supported height and enlarged text. |
| Compact option | Open, expand, minimize, close and reopen each content type. Keep the selected item, scroll position and prior widget collapse/visibility. Receiving another message must not force expansion. |
| Full input path | Complete quest detail, a work thread, voicemail playback and map return with controller alone, keyboard alone and touch. Back returns one level with visible focus. No opening press also selects the new page; swipe/cancel does not activate a row. |
| Shared-world behavior | Two players see the same NPC occupancy and shipment availability while one has the phone open. Expired claims and authoritative results update the reader; opening/closing it never pauses the room or reissues keys/payment. |
| Uri channels | Ordinary contact uses text/voicemail. Live answering remains unavailable without the authored close-friend condition. Existing in-person loan and recorded presentation still work, including silent playback failure. |
| Map continuity | Show on map and Back preserve the originating job/thread. Personal waypoints remain independent; unknown/blocked routes and undisclosed contacts remain accurate. |
| Evidence boundary | Record source/deployment revision, code tests, browser visual inspection, physical-device results and two-client results separately. A mockup or this contract does not establish implemented behavior. |

