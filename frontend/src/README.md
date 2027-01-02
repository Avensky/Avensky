# Frontend entry points

App.tsx mounts controls and starts one socket/input sender. game/GameUI.tsx composes screens and overlays. FullCanvas.tsx owns the WebGL canvas; authoring uses demand rendering. index.css/App.css own global layout.

## How to edit

See the [frontend guide](../README.md) and [state owners](store/README.md). Use a feature index.ts for external imports and concrete sibling files for internals. High-rate snapshots do not belong in screen-wide subscriptions.
