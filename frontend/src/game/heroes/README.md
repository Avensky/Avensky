# Personal hero collection

The Garage's Vehicle station has two stages. Choose a vehicle tile to preview it, then choose Customize to edit its appearance, performance or abilities. Back from Customize returns to the chooser. Keep the stage on the garage canvas. Other Heroes and Play entry points retain their own roster routing. For the shared input, layout and camera rules, see the [garage customization pipeline](../../../../docs/MENU_DESIGN.md#from-character-creation-to-garage-customization).

The chooser reuses a coherent medium model already loaded by the main garage and requests only the selected vehicle's installed near LOD for 15 supported exteriors. Until one is ready, use a cached reference portrait. The smallest embedded seeds lose too much body detail at showroom distance and are deliberately excluded here. Missing optional near art and the two boats without fleet exteriors remain on their reference portraits until Customize or vehicle Emotes requests full detail. Do not fall back to full GLBs just to browse. Keep the last exterior visible during detail preparation and retain a completed detailed model on Back. A lightweight preview exposes no cockpit or moving-part controls from a previous vehicle. The [December 2 loading audit](../../../../docs/performance/audits/2026-12-02-vehicle-browser/README.md) records request budgets, bundle measurements, visual checks and device limits.

Roster and header portraits are cache-only; an explicit Appearance → Portrait visit renders the edited appearance. Editing paint does not rewrite or enlarge the vehicle GLB. Character and Wardrobe controls load when that editor opens, with pending status inside the UI and Back available throughout.

The Vehicle chooser's Set main action uses the existing 1,200 ms hold of Xbox X, keyboard X, or the touch control. The confirmed main retains its badge while another vehicle is previewed. Releasing early, canceling a pointer, losing focus, disconnecting, navigating away or switching vehicle cancels a pending hold. The existing controller polling loop owns gamepad input. Reduced motion and high contrast keep progress readable.

Appearance changes preview immediately and enter HeroSaveQueue. The queue coalesces rapid edits per vehicle, serializes requests and preserves the latest main choice. Back drains it before leaving. Failed requests retain the edit and show NOT SAVED / Retry. Pending asset work remains visibly labelled rather than presented as complete.

hero_loadout_save always edits the authenticated server actor. The server checks hero policy, body color, appearance enums and skin ownership. Client-supplied profile/player target fields cannot edit another player. Profiles persist vehicle-keyed loadouts; live snapshots carry the equipped appearance to other players. Support heroes currently share their chassis appearance.

useHeroLoadouts is an in-memory cache scoped to the current profile; adopting another profile or signing out clears foreign drafts. It no longer reads the old device-wide persisted hero cache. VehiclePreviewModel consumes the current profile's per-car draft/loadout or FACTORY_APPEARANCE, never legacy Garage paint, global bundle, or interface theme. Paint, finish and metallic strength preview immediately; choosing Current Theme Color in Heroes saves a resolved color for that car only.

The skin picker lists Factory and server-reported owned skins. Equips are saved per car; rare bundles remain locked placeholders until inventory/artwork is ready. Body presets are free alpha paint editing, not rare-item unlocks. Base readable UI themes remain independent of cosmetic ownership.

Live AE86/BRZ/Camaro/Supra body materials use authoritative snapshot colors and instance-owned clones. Seat color requests are saved but not rendered: named BRZ front-seat nodes in this export have no mesh/children. Vehicle Editor → Materials lists the per-car seat, stitching, caliper, stripe and steering-wheel mappings requiring artwork and user visual feedback. No GLBs are renamed here.

The footer's hold action uses ControllerAction and ProgressOrbit. Align the glyph with A and B and reserve its space during the hold so the footer stays steady.

The Vehicle chooser opens directly on a low three-quarter shot of the center
pad. Filters opens search, grouping and access in a drawer. Swapping its side,
loading a new tier and selecting a different thumbnail leave the camera and
live garage in place. Check the framing with the Land Cruiser and Sierra on
both wide and portrait displays, including the first entry from the room.
