# World Builder prototype retirement audit

Scope: the yacht-club navigation milestone following the restaurant-arrival landing (PR #495).

## Current authoring surfaces

- `frontend/src/worldBuilder/panels/LayeredWorldEditor.tsx` is the active layered editor. Its **Generate → Marinas & Beaches** route hosts `WaterfrontGenerator.tsx`.
- `frontend/src/worldBuilder/panels/SanDiegoPlacesPanel.tsx` is the regional place-directory entry point for both yacht clubs and golf courses, not a disposable prototype.
- `frontend/previews/binational-atlas.tsx` provides the geographic reference overlay and exports; it does **not** place editable districts by itself.
- `frontend/src/worldBuilder/panels/WorldBuilderPanel.tsx` and `StandaloneWorldBuilder.tsx` remain part of the editor shell / entry workflow.
- `frontend/src/store/selection/worldCatalogCore.ts` normalizes the retired `harbor_canal_fleet_classic` identifier to `harbor_canal_fleet`; removing that alias would risk old saves. Keep the alias even if its picker entry is retired.

## Safe retirement rule

Only remove a prototype entry point after locating every import, saved `map_id`, project template, deep link, controller navigation target and deployment file reference. Distinguish **not selectable in the world picker** from **safe to delete source or save migrations**.

This milestone changes no persisted layout format, seed, world ID, atlas coordinate, or existing scenery recipe. It groups the existing eight waterfront recipe IDs in the authoring UI and leaves the old layout and chunk-plan parser intact.

## Follow-up inventory before deletion

1. Identify any leftover world-picker entries tagged prototype or superseded, along with their actual user-facing status.
2. Find zero-reference preview pages and old duplicate panels; verify that nothing still links to them from maps, the editor, or tests.
3. Add redirects / aliases for any saved world ID or template being retired, with a load-save-load regression.
4. Remove only verified dead entry points in a separate reviewable PR. Never delete actual saved world data during UI cleanup.

The current yacht-club milestone **does not delete prototypes**; that requires the source-usage inventory and compatibility checks above.
