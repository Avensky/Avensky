# Connect street-kit pilot

WBE-M1 starts with Connect → Street Kits on the existing World Editor canvas.
The picker opens on the three-arm roundabout and also exposes the registered
turning bulbs, landscaped roundabouts and street-access kits. Build → Scene
Kits retains the full picker. Both paths use the existing plan preview and
placement transaction.

The change starts from #547 head `83776d9133adef8bc00643ba7e92f2674fb8ce43`.
Its base branch is `plan/san-diego-baja-world-consolidation` at `617515ee`.
The immersive view handoff is #629 at `83058fa6`. The two editor revisions
have different inspector inventories. The next Urban Tools slice needs #629's
staging-gated item inspector and its focus-return behavior for Review.

From `frontend` on Node 24:

```sh
node --test --test-concurrency=1 tests/{world-editor-mobile,geo-roundabouts,geo-street-access,world-scene-kits}.test.mjs
npm run typecheck
```

All 90 offline test records passed. The DOM test opens Connect, uses Back,
checks the original selection, previews a two-lane street with access and
parking, confirms it once, round-trips its group and objects through layout
JSON, and undoes it. TypeScript passed. Integrated canvas, staged room and
physical-device review remain pending.
