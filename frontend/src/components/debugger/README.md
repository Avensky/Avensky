# Debugger and physics overlays

`DebugMenu.tsx` builds the shared menu tabs. `VehicleScene.tsx` mounts the wheel, spring, anti-roll bar and slip angle visualizers. `DebugColliders` and `ChassisCollider` show collision geometry. `AssetBoundary.tsx` isolates asset errors.

## How to edit

Keep diagnostic request bits in `store/world/debugMasks.ts` aligned with the server's `vehicle_debug.rs`. Request streams only while the corresponding overlays are visible. Use `TabbedMenu` and the shared theme for new panels.
