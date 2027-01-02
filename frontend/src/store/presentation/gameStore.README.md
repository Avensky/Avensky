# useGameStore

The driving camera, inspection mode and sound share this store. [UI state](../menus/uiStore.ts) owns the current screen. [Selection state](../selection/selectionStore.ts) owns the vehicle and map choices.

| Field | When it changes |
| --- | --- |
| `camera` | The player chooses a view or enters a driving session. |
| `rotatingCamera` | The gallery saves its resume angle on unmount. Keep frame updates in the local ref. |
| `editor` | [Inspection actions](inspectionActions.ts) enter or leave vehicle inspection and restore diagnostics. |
| `sound` | Audio playback checks this switch alongside the mixer settings. |

[Implementation](gameStore.ts) · [All store update rates](../README.md)
