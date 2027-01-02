# Avensky frontend

Follow the [local setup](../README.md#play-locally) to start the browser client and Rust server together. For UI work with a running server, use `npm --prefix frontend run dev`. The client uses port 9001 on the development host by default. See [deployment environments](../docs/DEPLOYMENT_ENVIRONMENTS.md) for the WebSocket configuration.

## Find the right code

| Task | Start here |
| --- | --- |
| Trace a screen or a frame | [Entry points](src/README.md) and [state owners](src/store/README.md) |
| Change a menu or garage interaction | [Menu guide](../docs/MENU_DESIGN.md) and [vehicle navigation](../docs/VEHICLE_MENU.md) |
| Change controls or dashboard indicators | [Driving controls](../docs/DRIVING_CONTROLS.md), [cockpit](src/ui/Cockpit/README.md) and [input flags](src/store/input/protocol/README.md) |
| Follow the server connection | [Transport](src/net/README.md) and [session state](src/store/session/README.md) |
| Work on game assets | [Public files](public/README.md) and [staging assets](../docs/CLOUD_ASSETS.md) |
| Profile a change | [Performance tools](src/performance/README.md) |

## Verify changes

Run these commands from the repository root with Node 24 and the frontend dependencies installed.

```sh
npm --prefix frontend run typecheck
npm --prefix frontend run lint
node --test frontend/tests/game-boundary.test.mjs frontend/tests/menu-routing.test.mjs frontend/tests/pose-pack-import.test.mjs
```

Use `npm run build` with the local model files installed. The [cloud build](../.github/workflows/cloud-assets.yml) also checks the staging bundle with Git LFS pointers.
