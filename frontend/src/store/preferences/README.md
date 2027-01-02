# Device preferences and accessibility

[preferencesStore.ts](preferencesStore.ts) validates local settings on load and on each edit. Import the public API from `store/preferences/index.ts`. Add fields to `Preferences`, `DEFAULT_PREFERENCES` and `sanitizePreferences` together. Preserve the storage key and test older saved layouts.

## Cockpit controls

Settings and the cockpit share [HUD group IDs and defaults](hudVisibility.ts). Use `setHudGroup` for one widget or `update` for a partial layout. The touch and driving presets set multiple groups at once. Players can then adjust each widget separately.

- Climate, hazard lights and the performance readout have independent switches. All three start hidden. Climate supports single, compact and full layouts. When loading an older layout, the store keeps widgets that were hidden by a previous parent setting hidden.
- Ignition starts visible. Showing the key clears a saved hidden policy. Hiding the key leaves the engine state alone.
- Radio visibility uses `hudGroups.display`. Playback and power have their own state.
- Brightness uses a gain from 0.1 to 1. The preview and instruments share it. The gauges have a separate visibility switch.
- Driving assists use `hudGroups.assists` for visibility and `assistHudLayout` for layout. The server confirms changes to actual driving assists.

Unchanged maps and arrays retain their references. Repeating the same edit must leave subscribers and storage idle. See [update frequency](preferencesStore.README.md) and [all state owners](../README.md).
