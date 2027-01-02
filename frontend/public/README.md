# Public

Vite copies public files into local builds. Keep working renders, source packs and unused media outside this directory. Use the [asset guide](../../docs/CLOUD_ASSETS.md) for streamed models and textures. The map sync script refreshes `world-builder/` from the installed Rust map JSON. The local decoder and its license live in `draco/`. Update consumers before retiring any runtime URL.

The open-art/garage directory contains redistribution-cleared workshop models in standard glTF format with local, content-hashed resources. The main menu requests them from this directory after character selection. Include attribution, license, source, and modifications for each model in its glTF metadata and in the [garage credits](open-art/garage/CREDITS.md). The private model and texture catalog continues to use the staging asset gateway.
